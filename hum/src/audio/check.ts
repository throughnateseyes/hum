/**
 * Are these the right words, and are they in time with this very file? Asked before anything dear is drawn,
 * answered on this computer from two things that go wrong in different ways:
 *
 * - the words the listener heard (align.ts): which word, and when to about a tenth of a second. It misses half
 *   of the words of a song, so a line is judged together with its neighbours;
 * - where the voice begins its words (voice.ts): no idea which word, but the time to a few hundredths. Only many
 *   lines at once mean anything there, so it settles how far a whole part is off, never a single line.
 *
 * Hearing the song a second time is no second opinion on *when*: the listener is late in the same places again
 * (0.77 to 0.93 correlated over three other cuts of one song). It is worth it for *which*: slower, it hears words
 * it missed. `hearMore` in hear.ts does that when lines are left over.
 *
 * Where the letters of the words were heard too (letters.ts: when each word is sung, to a few hundredths, but not
 * whether it is the right word), those settle the time of a line, and one whose letters were not heard is never called
 * sure on the strength of the listener alone: that is how a song once passed whose words came 0.9 s late.
 */
import type { LyricLine, Lyrics } from '../core/types';
import type { LineTime } from './ctc';
import { cleanHeard, HEARD_LAG, lev, listenForWords, shift, similarity, tokens, type HeardWord } from './align';
import { layOut } from './place';
import { fitToVoice, listenToVoice, type Voice } from './voice';

export type Doubt = 'early' | 'late' | 'elsewhere' | 'words' | 'unheard' | 'guessed' | 'after';

export interface LineCheck {
  /** 0 no idea … 1 certain that this line is right where it is */
  sure: number;
  /** seconds to add to the line for it to be on the singing, where that can be told */
  off: number | null;
  /** share of the line's words that were heard in their place */
  heard: number;
  why?: Doubt;
  /** the same for a person, in a few words */
  say?: string;
}

/** a mend the check is sure of */
export type Repair =
  /** move lines `from`…`to` (inclusive) */
  | { kind: 'shift'; from: number; to: number; by: number; say: string }
  /** this one line belongs somewhere else */
  | { kind: 'move'; line: number; by: number; say: string };

export interface WordCheck {
  verdict: 'good' | 'listen' | 'wrong';
  /** the verdict in one sentence */
  say: string;
  lines: LineCheck[];
  /** the lines a person should listen to, in order (not those after the end: there is nothing to hear) */
  unsure: number[];
  /** lines nobody heard, that only the lines beside them speak for: worth another listen by Hum itself */
  vouched: number[];
  repairs: Repair[];
  /** singing heard where the lyrics have no line */
  extra: { t: number; end: number }[];
  words: { total: number; heard: number; guessed: number };
  /**
   * how the words were timed: 'letters', to a few hundredths; else only by the listener, to some tenths, and why:
   * these letters can't be heard ('alphabet'), this device isn't up to it ('device'), the model didn't start ('failed')
   */
  timing?: Timing;
  /** what it rests on, for a log: how much of the lyrics was heard, and what the voice's beginnings say */
  from: { fit: number; voice: { by: number; stands: number; here: number } };
}

export type Timing = 'letters' | 'alphabet' | 'device' | 'failed';

/** why the times are only good to some tenths of a second, for a person */
export const ROUGHLY: Record<Exclude<Timing, 'letters'>, string> = {
  alphabet: 'Hum can only time single words exactly in the Latin alphabet, so here some words can be half a second off or more.',
  device: 'This device can’t time single words exactly (that takes a graphics card), so some words can be half a second off or more.',
  failed: 'The model that times single words exactly couldn’t be loaded, so some words can be half a second off or more.',
};

export interface CheckOptions {
  /** where the letters of each line were heard, or why nobody listened for them */
  letters?: LineTime[] | Exclude<Timing, 'letters'>;
  /** the line times were made by people for this song (LRCLIB, the file): a line nobody heard still counts for something */
  timed?: boolean;
  /** so were the word times */
  worded?: boolean;
  /** lines at the edge of a stretch that was moved: which side they go with is a guess, so nobody speaks for them */
  seams?: ReadonlySet<number>;
  /** lines a person has listened to and set */
  settled?: ReadonlySet<number>;
}

/* how it is weighed (measured on real singing, see the notes at each) */
const REACH = 45; // seconds a part may be off by
const STEP = 0.1;
const NEAR = 0.6; // a heard word this close to where the part expects it is that word
const JUMP = 0.55; // what it takes to believe that the offset changes from one line to the next
/**
 * How a line's letters have to be heard. Measured on three songs (75 lines that are right, 180 with another song's words
 * put in their place): as clear as PLAIN and with half of the words in the same place both times, none of the right ones
 * was off and one in 150 of the wrong ones passed. Down to FAINT one in five passes, so there the listener has to have heard the
 * same words as well.
 */
const PLAIN = 0.3;
const FAINT = 0.15;
const AGREE = 0.5;
/** nobody notices this much on screen */
export const FINE = 0.25;
export const SURE = 0.5;

interface Tok {
  tok: string;
  t: number;
  word: number;
}
interface Heard {
  tok: string;
  t: number;
}

/**
 * In a long instrumental the listener makes words up, dozens on one instant. Nobody sings twelve words in a
 * second: what was heard there is left out.
 */
function real(heard: HeardWord[]): HeardWord[] {
  const s = [...heard].sort((a, b) => a.t - b.t);
  const out: HeardWord[] = [];
  for (let i = 0, a = 0, b = 0; i < s.length; i++) {
    while (s[a].t < s[i].t - 0.5) a++;
    while (b < s.length && s[b].t <= s[i].t + 0.5) b++;
    if (b - a <= 12) out.push(s[i]);
  }
  return out;
}

const heardTokens = (heard: HeardWord[]): Heard[] =>
  cleanHeard(real(heard)).flatMap((h) => {
    const tk = tokens(h.text);
    return tk.map((tok, i) => ({ tok, t: h.t - HEARD_LAG + ((h.end - h.t) * i) / tk.length }));
  });

/** each line's words with the time they are given */
function lineTokens(l: LyricLine): Tok[] {
  const ws = l.text.split(/\s+/).filter(Boolean);
  const at = layOut(l, ws);
  return ws.flatMap((w, word) => {
    const tk = tokens(w);
    return tk.map((tok, k) => ({ tok, word, t: at[word].t + ((at[word].end - at[word].t) * k) / tk.length }));
  });
}

const median = (a: number[]) => {
  const b = [...a].sort((x, y) => x - y);
  return b.length ? (b[(b.length - 1) >> 1] + b[b.length >> 1]) / 2 : NaN;
};

/** 0…1: how much a line's words sound like what was heard, letter by letter (a misheard line still shares most of its sounds) */
export function sounds(line: string, heard: string): number {
  if (!line || !heard) return 0;
  return Math.max(0, 1 - lev(line, heard) / Math.max(line.length, heard.length));
}

/**
 * Where each line really is: for every line, how well what was heard fits it at each offset; then the one run of
 * offsets through the song that fits best, where changing the offset has a price. So a part moved by an edit is
 * found, and a chance match on "you" in the wrong place is not.
 */
function offsets(lines: Tok[][], H: Heard[]): { path: number[]; votes: Float32Array[]; fit: number[] } {
  const bins = Math.round((2 * REACH) / STEP) + 1;
  const often = new Map<string, number>();
  for (const h of H) often.set(h.tok, (often.get(h.tok) ?? 0) + 1);
  const votes = lines.map((tk) => {
    const v = new Float32Array(bins);
    let all = 0;
    for (const w of tk) {
      // a word that is everywhere says little about where
      const weight = 1 / (1 + Math.log2(Math.max(1, often.get(w.tok) ?? 1)));
      all += weight;
      const best = new Map<number, number>();
      for (const h of H) {
        const o = (h.t - w.t + REACH) / STEP;
        if (o < 0 || o > bins - 1) continue;
        const s = similarity(w.tok, h.tok);
        if (s <= 0) continue;
        for (let b = Math.max(0, Math.ceil(o - 5)); b <= Math.min(bins - 1, Math.floor(o + 5)); b++) {
          const k = (s / 2) * Math.exp(-(((b - o) / 2.2) ** 2));
          if (k > (best.get(b) ?? 0)) best.set(b, k);
        }
      }
      for (const [b, k] of best) v[b] += weight * k;
    }
    // two words that fit are less than six that do
    const much = Math.min(1, tk.length / 4);
    return v.map((x) => (all ? (x / all) * much : 0));
  });
  // the best run through them
  let score = new Float32Array(bins);
  const from: Int16Array[] = [];
  votes.forEach((v, i) => {
    const next = new Float32Array(bins);
    const back = new Int16Array(bins);
    let top = 0;
    for (let b = 1; b < bins; b++) if (score[b] > score[top]) top = b;
    for (let b = 0; b < bins; b++) {
      let s = score[b];
      let p = b;
      for (const [d, price] of [[1, 0.05], [2, 0.12], [3, 0.25]] as const)
        for (const q of [b - d, b + d]) if (q >= 0 && q < bins && score[q] - price > s) [s, p] = [score[q] - price, q];
      if (i && score[top] - JUMP > s) [s, p] = [score[top] - JUMP, top];
      next[b] = s + v[b];
      back[b] = p;
    }
    score = next;
    from.push(back);
  });
  let b = 0;
  // of equals, the one nearest to where they are
  const mid = Math.round(REACH / STEP);
  for (let k = 0; k < bins; k++) if (score[k] > score[b] + 1e-6 || (Math.abs(score[k] - score[b]) <= 1e-6 && Math.abs(k - mid) < Math.abs(b - mid))) b = k;
  const path = new Array<number>(lines.length).fill(0);
  const fit = new Array<number>(lines.length).fill(0);
  for (let i = lines.length - 1; i >= 0; i--) {
    path[i] = b * STEP - REACH;
    fit[i] = votes[i][b];
    b = from[i][b];
  }
  return { path, votes, fit };
}


const letters = (s: string) => tokens(s).join('');
const firm = (x: number) => Math.min(1, Math.max(0, x));
export const secs = (x: number) => `${Math.abs(x).toFixed(1)} s`;

/** the last word's start, or near the end of a line that has no word times */
const lastStart = (tk: Tok[]) => tk[tk.length - 1]?.t ?? 0;

interface Part {
  from: number;
  to: number;
  /** how far its words are off, by the words heard (and the voice, where that agrees) */
  by: number;
  /** how many heard words say so */
  words: number;
}

/** the runs of lines that are off by the same amount */
function partsOf(path: number[], fit: number[], toks: Tok[][], bare: boolean[], H: Heard[], voice: Voice): Part[] {
  const parts: Part[] = [];
  for (let i = 0; i < path.length; i++) {
    const last = parts[parts.length - 1];
    if (last && Math.abs(path[i] - median(path.slice(last.from, i))) <= 0.3) last.to = i;
    else parts.push({ from: i, to: i, by: 0, words: 0 });
  }
  for (const p of parts) {
    const off: number[] = [];
    for (let i = p.from; i <= p.to; i++) for (const w of toks[i]) {
      // where the words have no times of their own, only a line's first ones are near enough to go by
      if (bare[i] && w.word > 2) continue;
      const h = nearest(w, H, w.t + path[i], NEAR);
      if (h) off.push(h.t - w.t);
    }
    p.words = off.length;
    p.by = off.length ? median(off) : median(path.slice(p.from, p.to + 1));
    // enough words to ask the voice too: it is the finer of the two, as long as it says the same
    const starts = toks.slice(p.from, p.to + 1).flat().map((w) => w.t);
    if (starts.length >= 25 && off.length >= 6) {
      const f = fitToVoice(voice, starts, 0.24, p.by);
      if (f.stands > 1.5 && Math.abs(f.by - p.by) <= 0.12) p.by = (p.by + f.by) / 2;
    }
  }
  // a stretch that hardly anything was heard in has no offset of its own: it goes with the part beside it
  const firmly = (p: Part) => p.words >= 6 && p.to - p.from >= 1 && fit.slice(p.from, p.to + 1).reduce((a, b) => a + b, 0) / (p.to - p.from + 1) > 0.1;
  if (!parts.some(firmly)) return [{ from: 0, to: path.length - 1, by: median(path), words: parts.reduce((n, p) => n + p.words, 0) }];
  for (let k = 0; k < parts.length; ) {
    const p = parts[k];
    if (firmly(p)) {
      k++;
      continue;
    }
    const near = [parts[k - 1], parts[k + 1]].filter((x) => x && firmly(x)).sort((a, b) => b.words - a.words)[0] ?? parts[k - 1] ?? parts[k + 1];
    near.from = Math.min(near.from, p.from);
    near.to = Math.max(near.to, p.to);
    parts.splice(k, 1);
    k = 0;
  }
  // neighbours that say the same after all
  for (let k = 1; k < parts.length; ) {
    const [a, b] = [parts[k - 1], parts[k]];
    if (Math.abs(a.by - b.by) > 0.15) {
      k++;
      continue;
    }
    a.by = (a.by * a.words + b.by * b.words) / (a.words + b.words);
    a.words += b.words;
    a.to = b.to;
    parts.splice(k, 1);
  }
  return parts;
}

/** the heard word that this one is, near where it should be */
function nearest(w: Tok, H: Heard[], at: number, reach: number): Heard | null {
  let best: Heard | null = null;
  let d = reach;
  for (const h of H) {
    const x = Math.abs(h.t - at);
    if (x < d && similarity(w.tok, h.tok) > 0) [best, d] = [h, x];
  }
  return best;
}

/** 0: these letters say nothing about when the line is sung · 1: they do, if the words are the right ones · 2: and they are */
export function byLetters(l: LyricLine, at: LineTime | undefined, heard: HeardWord[]): 0 | 1 | 2 {
  if (!at?.words || at.clear < FAINT) return 0;
  if (at.agree >= AGREE) return at.clear >= PLAIN ? 2 : 1;
  // the two hearings don't agree, but the listener heard the same words there
  const ws = l.text.split(/\s+/).filter(Boolean);
  const H = heardTokens(heard);
  const same = ws.filter((w, k) => {
    const tok = tokens(w)[0];
    return tok && nearest({ tok, t: 0, word: k }, H, at.words![k].t, 0.3);
  }).length;
  return same >= 2 && same / ws.length >= 0.5 ? 1 : 0;
}

/** the check itself, on what was already heard: pure, so the same words and sound always give the same answer */
export function judge(all: LyricLine[], heard: HeardWord[], voice: Voice, opts: CheckOptions = {}): WordCheck {
  const H = heardTokens(heard);
  const timing: Timing = Array.isArray(opts.letters) ? 'letters' : (opts.letters ?? 'device');
  const sung = Array.isArray(opts.letters) ? opts.letters : null;
  const level = all.map((l, i) => (sung ? byLetters(l, sung[i], heard) : 0));
  const toks = all.map(lineTokens);
  const total = all.reduce((n, l) => n + l.text.split(/\s+/).filter(Boolean).length, 0);
  const starts = toks.flat().map((w) => w.t);
  const nothing = { by: 0, stands: 0, here: 0 };
  if (!all.length) return { verdict: 'listen', say: 'There are no lyrics to check yet.', lines: [], unsure: [], vouched: [], repairs: [], extra: [], words: { total: 0, heard: 0, guessed: 0 }, timing, from: { fit: 0, voice: nothing } };

  const { path, votes, fit } = offsets(toks, H);
  const often = new Map<string, number>();
  for (const h of H) often.set(h.tok, (often.get(h.tok) ?? 0) + 1);
  const parts = partsOf(path, fit, toks, all.map((l) => !l.words?.length), H, voice);
  const partOf = all.map((_, i) => parts.find((p) => i >= p.from && i <= p.to)!);
  const overall = fitToVoice(voice, starts);

  // ── each line, where it is now ──
  const off = new Array<number>(all.length).fill(0); // what would put it right
  const share = new Array<number>(all.length).fill(0);
  const known = new Array<number>(all.length).fill(0); // 0…1, that its words were heard at `off`
  const placed = new Array<boolean>(all.length).fill(false); // off by its own heard words, not its neighbours'
  const others = new Array<boolean>(all.length).fill(false); // other words heard in its place
  const against = new Array<number>(all.length).fill(0); // 0…1, that what was heard in its place isn't it
  const elsewhere = new Map<number, number>();
  all.forEach((_, i) => {
    const part = partOf[i];
    const tk = toks[i];
    const found = tk.flatMap((w) => {
      const h = nearest(w, H, w.t + part.by, 0.9);
      return h ? [{ off: h.t - w.t, weight: Math.min(1, 1.6 / (1 + Math.log2(often.get(w.tok) ?? 1))) }] : [];
    });
    // the words that agree with each other
    const mid = median(found.map((f) => f.off));
    const agree = found.filter((f) => Math.abs(f.off - mid) <= 0.4);
    share[i] = agree.length / Math.max(1, tk.length);
    // lyrics that were timed by these same heard words can't be vouched for by one or two of them
    const ev = (1 - Math.exp(-agree.reduce((a, f) => a + f.weight, 0) / 0.8)) * (opts.timed ? 1 : firm(share[i] / 0.4));
    off[i] = part.by;
    // three words that agree on another time than the rest of the part: the line itself is early or late
    // (without word times the words' places in the line are only spread, so it takes more)
    if (agree.length >= 3 && share[i] >= 0.4 && Math.abs(mid - part.by) > (all[i].words?.length ? 0.4 : 1.2)) {
      off[i] = mid;
      placed[i] = true;
    }
    const a = tk.length ? tk[0].t + off[i] - 0.35 : 0;
    const b = lastStart(tk) + off[i] + 0.35;
    const there = H.filter((h) => h.t > a && h.t < b);
    const like = sounds(letters(all[i].text), there.map((h) => h.tok).join(''));
    // measured: a right line's letters are 0.8 like what was heard (median), another line's 0.3 at the most in 95 of 100
    known[i] = 1 - (1 - ev) * (1 - firm((like - 0.28) / 0.3));
    against[i] = firm((there.length / Math.max(1, tk.length) - 0.4) / 0.4) * firm((0.5 - like) / 0.15);
    others[i] = known[i] < 0.3 && there.length >= Math.max(3, tk.length * 0.5) && like < 0.3;
  });

  // two lines on top of each other, and too few words heard there for both: one of them doesn't belong (or it is
  // sung over the other, which nobody can hear apart from here)
  const span = (i: number) => [(toks[i][0]?.t ?? 0) + off[i], lastStart(toks[i]) + off[i] + 0.3];
  const under = new Set<number>();
  all.forEach((_, i) => {
    for (let k = 0; k < all.length; k++) {
      if (k === i || !toks[i].length || !toks[k].length) continue;
      const [a, b] = span(i);
      const [c, d] = span(k);
      if (Math.min(b, d) - Math.max(a, c) < 0.6 * Math.min(b - a, d - c)) continue;
      const there = H.filter((h) => h.t > Math.min(a, c) - 0.3 && h.t < Math.max(b, d) + 0.3).length;
      const mine = share[i] * toks[i].length;
      const theirs = share[k] * toks[k].length;
      if (there >= 0.8 * (toks[i].length + toks[k].length) || mine > theirs || (mine === theirs && i < k)) continue;
      under.add(i);
      if (share[i] < 0.6) known[i] = Math.min(known[i], 0.3);
      others[i] = false;
    }
  });

  // a line that isn't where it should be but is plainly heard somewhere else (two lines swapped)
  all.forEach((_, i) => {
    if (known[i] >= SURE || toks[i].length < 3) return;
    const v = votes[i];
    let b = 0;
    for (let k = 1; k < v.length; k++) if (v[k] > v[b]) b = k;
    const by = b * STEP - REACH;
    if (v[b] < 0.45 || v[b] < fit[i] + 0.3 || Math.abs(by - off[i]) < 1 || Math.abs(by) > 25) return;
    // not when the lyrics already have the same words there (a chorus that comes back)
    const at = all[i].t + by;
    if (all.some((l, k) => k !== i && Math.abs(l.t + partOf[k].by - at) < 1.5 && sounds(letters(l.text), letters(all[i].text)) > 0.6)) return;
    elsewhere.set(i, by);
  });

  // lyrics timed to a longer version run on after this one has ended. Nothing vouches for those, and nobody sees them
  const after = all.map((l, i) => !opts.settled?.has(i) && !elsewhere.has(i) && l.t + off[i] > voice.duration - 0.3);
  const inside = fit.filter((_, i) => !after[i]);
  const mean = inside.reduce((a, b) => a + b, 0) / Math.max(1, inside.length);

  // ── lines that weren't heard: what their neighbours and the voice say for them ──
  const sure = known.slice();
  const silent = known.filter((k, i) => k < 0.75 && !after[i]).length - 1;
  all.forEach((_, i) => {
    if (known[i] >= 0.75 || opts.seams?.has(i) || after[i] || elsewhere.has(i) || others[i] || under.has(i)) return;
    const heardNear = (d: 1 | -1) => {
      for (let k = i + d, n = 0; k >= partOf[i].from && k <= partOf[i].to && n < 3; k += d, n++) if (known[k] >= 0.75) return true;
      return false;
    };
    const sides = Number(heardNear(-1)) + Number(heardNear(1));
    // times that people made keep their spacing between two lines that are right; spread ones are a guess
    let by = opts.timed ? [0, 0.35, 0.6][sides] : [0, 0.05, 0.2][sides];
    // where every other line was heard, one that wasn't is odd
    if (opts.timed && partOf[i].words >= 12) {
      const a = Math.max(partOf[i].from, i - 3);
      const b = Math.min(partOf[i].to, i + 3);
      const near = toks.slice(a, b + 1).flat().map((w) => w.t);
      if (near.length >= 25) {
        const f = fitToVoice(voice, near, 1, partOf[i].by);
        if (f.stands >= 2.4 && Math.abs(f.by - partOf[i].by) <= 0.1) by = 1 - (1 - by) * 0.45;
      }
    }
    // and other words heard in its place speak against it. (Not where people timed every word: whoever did that had the
    // right words. Measured: it finds two more of the three wrong lines that were missed, and there only false alarms)
    by *= Math.min(1, silent / 3) * (opts.worded ? 1 : 1 - 0.7 * against[i]);
    sure[i] = 1 - (1 - sure[i]) * (1 - by);
  });

  const lines: LineCheck[] = all.map((_, i) => {
    if (opts.settled?.has(i)) return { sure: 1, off: 0, heard: share[i] };
    if (after[i]) return { sure: 0, off: null, heard: 0, why: 'after', say: 'After the song has ended' };
    // its letters were heard: they say when, and (plain enough, or with the listener) that it is this line
    if (level[i] && (level[i] === 2 || known[i] >= SURE)) {
      const at = sung![i].words!;
      const now = layOut(all[i], all[i].text.split(/\s+/).filter(Boolean));
      const by = at.flatMap((w, k) => (w.apart < 0.3 && now[k] ? [w.t - now[k].t] : []));
      const e = by.length ? median(by) : at[0].t - now[0].t;
      const astray = by.filter((x) => Math.abs(x) > FINE).length / Math.max(1, by.length);
      const s = Math.max(known[i], 0.6 + 0.4 * Math.min(1, sung![i].clear / 0.6));
      sure[i] = Math.max(sure[i], s);
      if (Math.abs(e) <= FINE && astray <= 0.34) return { sure: s, off: e, heard: Math.max(share[i], sung![i].agree) };
      const d = Math.abs(e) > FINE ? e : median(by.filter((x) => Math.abs(x) > FINE));
      return { sure: 0.2, off: d, heard: share[i], why: d > 0 ? 'early' : 'late', say: `Comes ${secs(d)} too ${d > 0 ? 'early' : 'late'}` };
    }
    if (elsewhere.has(i)) {
      const by = elsewhere.get(i)!;
      return { sure: 0.1, off: by, heard: 0, why: 'elsewhere', say: `Heard ${secs(by)} ${by > 0 ? 'later' : 'earlier'} than this` };
    }
    // they were not, and its words were put where they are by Hum: nobody can say that this is right but a person
    if (sung && !opts.worded) {
      sure[i] = Math.min(sure[i], 0.4);
      return others[i] ? { sure: sure[i], off: null, heard: share[i], why: 'words', say: 'Other words were heard here' } : { sure: sure[i], off: null, heard: share[i], why: 'guessed', say: 'Not heard clearly, so its time is a guess' };
    }
    const e = off[i];
    const right = firm(1 - (Math.abs(e) - FINE) / 0.2);
    const s = sure[i] * right;
    if (s >= SURE) return { sure: s, off: e, heard: share[i] };
    if (right < 0.6 && sure[i] >= SURE) return { sure: s, off: e, heard: share[i], why: e > 0 ? 'early' : 'late', say: `Comes ${secs(e)} too ${e > 0 ? 'early' : 'late'}` };
    if (under.has(i)) return { sure: s, off: null, heard: share[i], why: 'unheard', say: 'Two lines at once here' };
    if (others[i]) return { sure: s, off: null, heard: share[i], why: 'words', say: 'Other words were heard here' };
    if (!opts.timed) return { sure: s, off: null, heard: share[i], why: 'guessed', say: 'Not heard, so its time is a guess' };
    return { sure: s, off: sure[i] > 0.3 ? e : null, heard: share[i], why: 'unheard', say: 'Couldn’t be made out' };
  });

  // ── what can be mended without anybody ──
  const repairs: Repair[] = [];
  const whole = parts.length === 1;
  for (const p of parts) {
    const enough = p.words >= (whole ? 10 : 8) && p.to - p.from >= 2 && fit.slice(p.from, p.to + 1).reduce((a, b) => a + b, 0) / (p.to - p.from + 1) > 0.12;
    if (!enough || Math.abs(p.by) < 0.12) continue;
    // (the listener is the coarser of the two)
    if (level.slice(p.from, p.to + 1).filter(Boolean).length > (p.to - p.from + 1) / 2) continue;
    const by = Math.round(p.by * 100) / 100;
    const what = whole ? 'All the words were' : `Lines ${p.from + 1} to ${p.to + 1} were`;
    repairs.push({ kind: 'shift', from: p.from, to: p.to, by, say: `${what} ${secs(by)} too ${by > 0 ? 'early' : 'late'}` });
  }
  lines.forEach((l, i) => {
    if (opts.settled?.has(i) || (l.sure >= SURE && level[i])) return;
    const by = elsewhere.get(i) ?? (placed[i] && known[i] >= 0.8 ? off[i] : null);
    if (by !== null && Math.abs(by) > FINE) repairs.push({ kind: 'move', line: i, by: Math.round(by * 100) / 100, say: `Line ${i + 1} was ${secs(by)} too ${by > 0 ? 'early' : 'late'}` });
  });

  // ── singing that has no line ──
  const covered = all.map((_, i) => ({ a: toks[i][0]?.t + off[i] - 0.4, b: lastStart(toks[i]) + off[i] + 0.7, i })).filter((c) => Number.isFinite(c.a));
  for (const [i, by] of elsewhere) covered.push({ a: toks[i][0].t + by - 0.4, b: lastStart(toks[i]) + by + 0.7, i });
  const extra: WordCheck['extra'] = [];
  let run: Heard[] = [];
  const close = () => {
    if (run.length >= 4 && new Set(run.map((h) => h.tok)).size >= 3 && run[run.length - 1].t - run[0].t >= 1) extra.push({ t: run[0].t, end: run[run.length - 1].t + 0.4 });
    run = [];
  };
  for (const h of H) {
    if (covered.some((c) => h.t >= c.a && h.t <= c.b)) continue;
    if (run.length && h.t - run[run.length - 1].t > 1.5) close();
    run.push(h);
  }
  close();

  // ── word by word ──
  let there = 0;
  let guessed = 0;
  all.forEach((l, i) => {
    const seen = new Set<number>();
    for (const w of toks[i]) if (nearest(w, H, w.t, 0.4)) seen.add(w.word);
    if (level[i]) sung![i].words!.forEach((w, k) => w.apart <= 0.15 && w.clear >= 0.1 && seen.add(k));
    if (after[i]) return;
    there += seen.size;
    const n = l.text.split(/\s+/).filter(Boolean).length;
    if (!(l.words?.length && (opts.settled?.has(i) || (opts.worded && lines[i].sure >= SURE)))) guessed += n - seen.size;
  });

  const unsure = lines.flatMap((l, i) => (l.sure < SURE && !after[i] ? [i] : []));
  const vouched = lines.flatMap((l, i) => (l.sure >= SURE && known[i] < SURE && level[i] !== 2 && !opts.settled?.has(i) ? [i] : []));
  const words = { total, heard: there, guessed };
  const from = { fit: mean, voice: { by: overall.by, stands: overall.stands, here: overall.here } };
  const out = { lines, unsure, vouched, repairs, extra, words, timing, from };
  const late = after.filter(Boolean).length;
  // (a line that is only early or late has the right words)
  const lost = sure.filter((s, i) => s < SURE && !after[i] && !opts.settled?.has(i)).length;
  const settledAll = all.every((_, i) => opts.settled?.has(i));
  if (late === all.length) return { ...out, verdict: 'wrong', say: 'All of these come after the song has ended. They are for another version of it.' };
  if (settledAll) return { ...out, verdict: 'good', say: 'You listened to every line.' };
  // (most of it was plainly sung as written, whatever the listener made of it)
  const plainly = level.filter((x) => x === 2).length >= Math.max(3, inside.length * 0.5);
  if (!plainly && H.length < Math.max(6, total * 0.12)) return { ...out, verdict: 'listen', say: 'Hum couldn’t make out enough of the singing to check these.' };
  if (!plainly && (mean < 0.08 || (mean < 0.16 && lost > inside.length * 0.6))) return { ...out, verdict: 'wrong', say: 'These don’t match what Hum hears. They may be another song’s words, or the singing is hard to make out.' };
  const shiftAll = repairs.find((r) => r.kind === 'shift' && r.from === 0 && r.to === all.length - 1);
  if (shiftAll && Math.abs(shiftAll.by) > FINE) return { ...out, verdict: 'listen', say: `${shiftAll.say}.` };
  if (!unsure.length && !extra.length && !sung && !opts.worded) return { ...out, verdict: 'good', say: `The words are right and about in time. ${ROUGHLY[timing as keyof typeof ROUGHLY]}` };
  if (!unsure.length && !extra.length) return { ...out, verdict: 'good', say: late ? `The words are right and in time. ${late === 1 ? 'The last line comes' : `The last ${late} lines come`} after this version of the song has ended.` : 'The words are right and in time.' };
  const bits = [
    unsure.length ? `${unsure.length} ${unsure.length === 1 ? 'line needs' : 'lines need'} a listen` : '',
    extra.length ? `there may be ${extra.length === 1 ? 'a line' : `${extra.length} lines`} missing` : '',
  ].filter(Boolean);
  const say = bits.join(', and ');
  return { ...out, verdict: 'listen', say: `${say[0].toUpperCase()}${say.slice(1)}.` };
}

/** the lyrics with every mend made that the check is sure of */
export function repaired(lines: LyricLine[], repairs: Repair[]): LyricLine[] {
  const out = lines.map((l) => ({ ...l, words: l.words?.map((w) => ({ ...w })) }));
  const moved = new Set(repairs.flatMap((r) => (r.kind === 'move' ? [r.line] : [])));
  for (const r of repairs) {
    if (r.kind === 'move') shift(out[r.line], r.by);
    else for (let i = r.from; i <= r.to; i++) if (!moved.has(i)) shift(out[i], r.by);
  }
  for (const l of out) {
    const d = Math.max(0, -l.t);
    if (d) shift(l, d);
  }
  return out.sort((a, b) => a.t - b.t);
}

/**
 * Check a song's lyrics against its sound. `heard` is what the listener already heard (state/tracks.ts keeps it);
 * without it the song is listened to first, about 15 s for a song on a computer.
 */
export async function checkTiming(buf: AudioBuffer, lyrics: Pick<Lyrics, 'lines'>, heard?: HeardWord[], opts: CheckOptions = {}): Promise<WordCheck> {
  const [words, voice] = [heard ?? (await listenForWords(buf, () => {})), await listenToVoice(buf)];
  return judge(lyrics.lines, words, voice, opts);
}
