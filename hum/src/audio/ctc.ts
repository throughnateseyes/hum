/**
 * Known words onto what a letter model heard: for every 20 ms of the song the model says how likely each letter is
 * (letters.worker.ts), and this finds the one way through the whole song that sings all the words in order and fits
 * those letters best (CTC forced alignment, Viterbi). Nothing here knows about drums or beats: a word starts where its
 * first letter was heard.
 *
 * Between two lines anything may be going on (a solo, an ad-lib, a line the lyrics don't have), at a small price; and
 * a line may be left out altogether, at a larger one, so one that isn't sung doesn't push the others about.
 *
 * No imports: the tests (tools/word-times) run this very file.
 */

/** the model's letters, by their place in its answer (vocab.json of wav2vec2-*-960h) */
export const LETTERS: Record<string, number> = { E: 5, T: 6, A: 7, O: 8, N: 9, I: 10, H: 11, S: 12, R: 13, D: 14, L: 15, U: 16, M: 17, W: 18, C: 19, F: 20, G: 21, Y: 22, P: 23, B: 24, V: 25, K: 26, "'": 27, X: 28, J: 29, Q: 30, Z: 31 };
export const BLANK = 0;
export const SPACE = 4;
export const VOCAB = 32;
/** seconds from one answer to the next */
export const FRAME = 0.02;

export interface WordFit {
  /** seconds: its first letter, and the end of its last */
  t: number;
  end: number;
  /** 0…1: how clearly its letters were heard there (0: the word has no letters to hear, "24") */
  clear: number;
}
export interface LineFit {
  /** null: it is not sung, as far as the letters say */
  words: WordFit[] | null;
  /** 0…1: how clearly its letters were heard, the whole line together */
  clear: number;
}

/** a line to be found: its words, spelled in the model's letters ('' for a word that has none) */
export interface LineToFit {
  words: string[];
  /** about when each of them is sung, where that is known */
  at?: number[];
}

export interface FitPrices {
  /** per frame, for sound between the lines that isn't in the lyrics */
  other: number;
  /** for leaving a line out: so much, and so much for each of its letters */
  skip: number;
  skipLetter: number;
  /** for each second a line begins further than `near` seconds from where it was thought to, or a word in it `loose` */
  far: number;
  near: number;
  loose: number;
  /** …but no more than this for one word: a line whose letters are plainly somewhere else belongs there */
  most: number;
  /** per frame, for a rest between two words of a line, and for one between two letters of a word */
  hold: number;
  drawl: number;
}
/** `WIDE` finds a line that is seconds from where it was thought to be; `TIGHT`, asked next, keeps the hard ones in place */
export const WIDE: FitPrices = { other: 4, skip: 20, skipLetter: 3, far: 2, near: 1, loose: 2, most: 4, hold: 0.1, drawl: 0.1 };
export const TIGHT: FitPrices = { ...WIDE, far: 8, near: 0.6, loose: 1.5, most: Infinity };

const NO = -1e15;

/**
 * `em`: frames × VOCAB, log probabilities. The memory it takes grows with the root of the song's length, not with the song: scores are kept at
 * every so many frames, and the way back is worked out again from there, one stretch at a time.
 */
export function fitLines(em: Float32Array, lines: LineToFit[], prices: FitPrices = WIDE): LineFit[] {
  const T = Math.floor(em.length / VOCAB);
  // ── the states, in the order they are sung: a gap, then a line's letters with a rest after each, a gap, … ──
  const label: number[] = []; // a letter, or REST (blank), WORD (between words) or GAP (between lines)
  const line: number[] = [];
  const word: number[] = [];
  const skipFrom: number[] = []; // for a gap: the gap before it, and what leaving out the line between costs
  const skipCost: number[] = [];
  const first: number[] = []; // the first letter of each word, about when it is sung, and how sure that is
  const firstAt: number[] = [];
  const firstNear: number[] = [];
  const add = (l: number, i: number, w: number, from = -1, cost = 0) => {
    label.push(l);
    line.push(i);
    word.push(w);
    skipFrom.push(from);
    skipCost.push(cost);
  };
  const [REST, WORD, GAP] = [BLANK, -1, -2];
  add(GAP, -1, -1);
  let gap = 0;
  lines.forEach(({ words: ws, at }, i) => {
    const spelled = ws.map((w, k) => ({ k, ids: [...w].map((c) => LETTERS[c]).filter((x) => x !== undefined) })).filter((w) => w.ids.length);
    if (!spelled.length) return;
    let n = 0;
    spelled.forEach((w, q) => {
      if (q) add(WORD, i, -1);
      if (at) {
        first.push(label.length);
        firstAt.push(at[w.k]);
        firstNear.push(q ? prices.loose : prices.near);
      }
      w.ids.forEach((id, c) => {
        if (c) add(REST, i, w.k);
        add(id, i, w.k);
        n++;
      });
    });
    add(GAP, -1, -1, gap, prices.skip + prices.skipLetter * n);
    gap = label.length - 1;
  });
  const S = label.length;
  const none = (): LineFit[] => lines.map(() => ({ words: null, clear: 0 }));
  if (S < 2 || T < 2) return none();

  const lab = Int16Array.from(label);
  const from = Int32Array.from(skipFrom);
  const cost = Float64Array.from(skipCost);
  // a letter may follow the letter before it without a rest, unless it is the same letter
  const over = Uint8Array.from(label, (l, s) => (l > 0 && s >= 2 && label[s - 1] === REST && label[s - 2] !== l ? 1 : 0));

  /** what it costs to go on to this state now (only for a word that begins away from its time) */
  const wait = new Float64Array(S);

  /** one frame on: the scores after it, and (where asked for) how each state was reached: 0 stayed, 1 from the one before, 2 over a rest, 3 a line left out */
  const step = (t: number, was: Float64Array, now: Float64Array, back: Uint8Array | null, at: number) => {
    const o = t * VOCAB;
    const rest = em[o + BLANK];
    const between = Math.max(rest, em[o + SPACE]);
    let loud = between;
    for (let v = 5; v < VOCAB; v++) if (em[o + v] > loud) loud = em[o + v];
    const open = Math.max(between, loud - prices.other);
    for (let k = 0; k < first.length; k++) wait[first[k]] = Math.min(prices.most, prices.far * Math.max(0, Math.abs(t * FRAME - firstAt[k]) - firstNear[k]));
    for (let s = 0; s < S; s++) {
      let best = was[s];
      let how = 0;
      if (s && was[s - 1] - wait[s] > best) {
        best = was[s - 1] - wait[s];
        how = 1;
      }
      if (over[s] && was[s - 2] > best) {
        best = was[s - 2];
        how = 2;
      }
      const l = lab[s];
      if (l === GAP && from[s] >= 0 && was[from[s]] - cost[s] > best) {
        best = was[from[s]] - cost[s];
        how = 3;
      }
      now[s] = best + (l > 0 ? em[o + l] : l === REST ? rest - prices.drawl : l === WORD ? between - prices.hold : open);
      if (back) back[at + s] = how;
    }
  };

  const every = Math.max(16, Math.ceil(Math.sqrt(T)));
  const marks: Float64Array[] = [];
  // (before the first frame only the first gap is there; a line can begin on frame 0)
  let was = new Float64Array(S).fill(NO);
  let now = new Float64Array(S);
  was[0] = 0;
  for (let t = 0; t < T; t++) {
    if (t % every === 0) marks.push(was.slice());
    step(t, was, now, null, 0);
    [was, now] = [now, was];
  }
  // it may end in the last gap, or on the very last letter
  let s = was[S - 2] > was[S - 1] ? S - 2 : S - 1;
  const path = new Int32Array(T);
  const back = new Uint8Array(every * S);
  for (let m = marks.length - 1; m >= 0; m--) {
    const a = m * every;
    const b = Math.min(T, a + every);
    was.set(marks[m]);
    for (let t = a; t < b; t++) {
      step(t, was, now, back, (t - a) * S);
      [was, now] = [now, was];
    }
    for (let t = b - 1; t >= a; t--) {
      path[t] = s;
      const how = back[(t - a) * S + s];
      s = how === 3 ? from[s] : s - how;
    }
  }

  // ── what each word got ──
  const out = none();
  const heard = new Map<number, { a: number; b: number; best: number }>(); // per letter state
  for (let t = 0; t < T; t++) {
    const q = path[t];
    if (lab[q] <= 0) continue;
    const p = em[t * VOCAB + lab[q]];
    const h = heard.get(q);
    if (!h) heard.set(q, { a: t, b: t, best: p });
    else {
      h.b = t;
      h.best = Math.max(h.best, p);
    }
  }
  const sums = lines.map((l) => l.words.map(() => ({ p: 0, n: 0 })));
  for (const [q, h] of heard) {
    const [i, k] = [line[q], word[q]];
    const f = (out[i].words ??= lines[i].words.map(() => ({ t: NaN, end: NaN, clear: 0 })));
    if (!(f[k].t <= h.a * FRAME)) f[k].t = h.a * FRAME;
    if (!(f[k].end >= (h.b + 1) * FRAME)) f[k].end = (h.b + 1) * FRAME;
    sums[i][k].p += Math.exp(h.best);
    sums[i][k].n++;
  }
  out.forEach((l, i) => {
    let p = 0;
    let n = 0;
    l.words?.forEach((w, k) => {
      w.clear = sums[i][k].n ? sums[i][k].p / sums[i][k].n : 0;
      p += sums[i][k].p;
      n += sums[i][k].n;
    });
    l.clear = n ? p / n : 0;
  });
  return out;
}

/* ───────────────────────── two hearings, one time for each word ───────────────────────── */

export interface WordTime {
  t: number;
  end: number;
  clear: number;
  /** seconds between the places the hearings gave it: near 0 when they agree */
  apart: number;
}
export interface LineTime {
  /** null: not heard as sung at all */
  words: WordTime[] | null;
  /** 0…1: how clearly its letters were heard */
  clear: number;
  /** share of its words that the hearings put in the same place */
  agree: number;
}

/** a letter is answered a little after it begins (measured against word times read off the separated voice: 0.05 s on two songs, 0.02 on a third) */
export const LAG = 0.04;
/** two hearings within this mean the same place */
const SAME = 0.15;

/** the mean of the hearings' probabilities */
function together(ems: Float32Array[]): Float32Array {
  if (ems.length === 1) return ems[0];
  const out = new Float32Array(Math.min(...ems.map((e) => e.length)));
  for (let i = 0; i < out.length; i++) {
    let s = 0;
    for (const e of ems) s += Math.exp(e[i]);
    out[i] = Math.log(s / ems.length);
  }
  return out;
}

/** where each word would come if the line began at `t` and went at an even pace, no further than the next line */
function paced(words: string[], t: number, next: number): number[] {
  const all = words.reduce((n, w) => n + w.length + 1, 0);
  const pace = Math.min(0.09, Math.max(0.03, ((next - t) * 0.8) / Math.max(1, all)));
  let at = t;
  return words.map((w) => {
    const x = at;
    at += (w.length + 1) * pace;
    return x;
  });
}

/**
 * The time of every word, from the same song heard in two ways (as it is, and with its middle brought forward). Each
 * hearing puts the words where it thinks they are, and so do both together: the middle one of the three counts, and
 * how far they are apart says how much it is worth. Measured on 507 words of three songs: where they agree within 0.06 s
 * two in a hundred words are more than 0.2 s off, where they don't one in three.
 *
 * `starts`: about when each line begins.
 */
export function timeLines(ems: Float32Array[], lines: string[][], starts: number[]): LineTime[] {
  const at = (from: number[]) => lines.map((words, i) => ({ words, at: paced(words, from[i], from[i + 1] ?? Infinity) }));
  const all = together(ems);
  const rough = fitLines(all, at(starts), WIDE);
  const near = at(rough.map((l, i) => (l.words && l.clear >= 0.2 ? l.words.find((w) => Number.isFinite(w.t))!.t : starts[i])));
  const main = fitLines(all, near, TIGHT);
  const each = ems.length > 1 ? ems.map((e) => fitLines(e, near, TIGHT)) : [];
  return main.map((l, i) => {
    if (!l.words) return { words: null, clear: 0, agree: 0 };
    const words = l.words.map((w, k): WordTime => {
      const ts = [w.t, ...each.flatMap((f) => f[i].words?.[k].t ?? [])].filter(Number.isFinite).sort((a, b) => a - b);
      const t = ts.length === 3 ? ts[1] : w.t;
      // (a hearing that left the line out doesn't agree with anything)
      const apart = ts.length ? (ts.length <= each.length ? 9 : ts[ts.length - 1] - ts[0]) : 0;
      return { t: Math.max(0, t - LAG), end: Math.max(t, w.end - LAG), clear: w.clear, apart };
    });
    // a word that has no letters to hear goes evenly between the ones beside it
    words.forEach((w, k) => {
      if (Number.isFinite(w.t)) return;
      const a = words.slice(0, k).findLast((x) => Number.isFinite(x.t));
      const b = words.slice(k + 1).find((x) => Number.isFinite(x.t));
      w.t = a && b ? (a.end + b.t) / 2 : a ? a.end + 0.1 : Math.max(0, (b?.t ?? 0) - 0.3);
      w.end = b ? Math.max(w.t, b.t) : w.t + 0.3;
      w.apart = 9;
    });
    const real = words.filter((_, k) => lines[i][k]);
    return { words, clear: l.clear, agree: each.length ? real.filter((w) => w.apart <= SAME).length / Math.max(1, real.length) : 0 };
  });
}

/* ───────────────────────── spelling ───────────────────────── */

/** a word as the model would spell it: A to Z and the apostrophe, accents taken off, small numbers written out */
export function spell(word: string): string {
  return word
    .replace(/[’‘`´]/g, "'")
    .replace(/&/g, ' and ')
    .replace(/\d+/g, (d) => ` ${said(d)} `)
    .replace(/ß/g, 'ss')
    .replace(/æ/gi, 'ae')
    .replace(/œ/gi, 'oe')
    .replace(/ø/gi, 'o')
    .replace(/ł/gi, 'l')
    .replace(/đ|ð/gi, 'd')
    .replace(/þ/gi, 'th')
    .normalize('NFKD')
    .toUpperCase()
    .replace(/[^A-Z']/g, '')
    // (quotation marks, not apostrophes: nothing is sung there)
    .replace(/^'+(?=.*')|'+$/g, '');
}

const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = 'zero ten twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
/** a number as it is usually sung: 24, 911 (nine one one), 1999 (nineteen ninety nine), 2000 */
function said(d: string): string {
  const n = Number(d);
  const two = (x: number) => (x < 20 ? ONES[x] : `${TENS[Math.floor(x / 10)]}${x % 10 ? ` ${ONES[x % 10]}` : ''}`);
  if (d.length <= 2 && d[0] !== '0') return two(n);
  if (n === 100) return 'a hundred';
  if (n === 1000) return 'a thousand';
  if (d.length === 4 && n % 1000 === 0) return `${ONES[n / 1000]} thousand`;
  if (d.length === 3 && n % 100 === 0) return `${ONES[n / 100]} hundred`;
  if (d.length === 4 && n >= 1100 && n < 2000) return `${two(Math.floor(n / 100))} ${n % 100 === 0 ? 'hundred' : n % 100 < 10 ? `o ${ONES[n % 10]}` : two(n % 100)}`;
  if (d.length === 4 && n > 2000 && n < 2010) return `two thousand ${ONES[n % 10]}`;
  if (d.length === 4 && n >= 2010 && n < 2100) return `twenty ${two(n % 100)}`;
  return [...d].map((c) => ONES[Number(c)]).join(' ');
}

/** share of a text's letters that this can hear at all: 1 for English, 0 for Japanese */
export function latin(text: string): number {
  const all = text.normalize('NFKD').match(/\p{L}/gu) ?? [];
  return all.length ? all.filter((c) => /[A-Za-zßæœøłđðþÆŒØŁĐÐÞ]/.test(c)).length / all.length : 0;
}
