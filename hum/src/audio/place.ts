/**
 * When each word of a line is sung. The listener hears about half of a song's words; the rest used to be spread
 * over the line by their length. Here every line is laid out as a whole: its words in order, each where it was
 * heard if it was, on a beginning in the voice (voice.ts) if there is one near, and at a pace that suits the
 * line. Line times come in good (state/words.ts has them moved onto the singing first); this fills them in.
 */
import type { LyricLine } from '../core/types';
import { cleanHeard, HEARD_LAG, similarity, tokens, type HeardWord } from './align';
import type { LineTime } from './ctc';
import { onsetAt, type Voice } from './voice';

const STEP = 0.02;
/** seconds a syllable takes when nothing else is known */
const USUAL = 0.26;

export interface PlaceWeights {
  heard: number;
  onset: number;
  pace: number;
  start: number;
  rate: number;
}
/**
 * Set by trying them on a song whose words were timed by hand: with these the middle word is 0.08 s off (0.13 before
 * this file), and 72 in 100 are within 0.2 s (66 before). The voice's beginnings do a little of that, the pace and
 * the line's own start most of it; a heavier hand for the beginnings pulls words onto drums.
 */
export const WEIGHTS: PlaceWeights = { heard: 3, onset: 0.25, pace: 1.5, start: 1.5, rate: 2 };

/** how long a word takes to sing next to others: by its syllables, near enough */
function size(w: string): number {
  const tk = tokens(w);
  if (tk.length > 1) return tk.length; // written without spaces: a character is a syllable
  const vowels = w.toLowerCase().normalize('NFKD').match(/[aeiouyаеёиоуыэюя]+/g)?.length ?? 1;
  return 0.55 + 0.45 * Math.max(1, vowels - (/[^aeiouyl]e$/i.test(w) && vowels > 1 ? 1 : 0)) + w.length * 0.03;
}

/**
 * A line laid out with nothing heard: at the pace of ordinary singing, or quicker where the line has less room.
 * (Its end is often only where the next line starts, so spreading the words up to it puts them late.)
 */
export function layOut(l: LyricLine, ws: string[]): { t: number; end: number }[] {
  if (l.words?.length === ws.length) return l.words.map((w) => ({ t: w.t, end: w.end }));
  const sizes = ws.map(size);
  const pace = Math.min(USUAL, (Math.max(0.4, l.end - l.t) * 0.85) / Math.max(1, sizes.reduce((a, b) => a + b, 0)));
  let t = l.t;
  return sizes.map((s) => ({ t, end: (t += s * pace) }));
}

/** the lines with a time for every word; `keep(i)` lines are left as they are */
export function placeWords(lines: LyricLine[], heard: HeardWord[], voice: Voice, opts: { keep?: (i: number) => boolean; weights?: PlaceWeights } = {}): LyricLine[] {
  const W = opts.weights ?? WEIGHTS;
  const H = cleanHeard(heard).flatMap((h) => tokens(h.text).slice(0, 1).map((tok) => ({ tok, t: h.t - HEARD_LAG })));
  return lines.map((l, i) => {
    const ws = l.text.split(/\s+/).filter(Boolean);
    if (!ws.length || opts.keep?.(i)) return l;
    const next = lines.slice(i + 1).find((x) => x.t > l.t + 0.3)?.t ?? voice.duration;
    const sizes = ws.map(size);
    const all = sizes.reduce((a, b) => a + b, 0);
    // the room it has: until the next line, or its own end where that is given
    const room = Math.max(0.4, Math.min(next, Math.max(l.end, l.t + all * 0.22)) - l.t);
    const from = Math.max(0, l.t - 0.5);
    const n = Math.max(8, Math.round((room + 0.9) / STEP));
    // what speaks for each word starting at each step
    const here = ws.map((w) => {
      const tok = tokens(w)[0];
      const near = tok ? H.filter((h) => h.t > from - 0.4 && h.t < from + n * STEP + 0.4 && similarity(tok, h.tok) > 0) : [];
      return Float32Array.from({ length: n }, (_, k) => {
        const t = from + k * STEP;
        let s = 0;
        for (const h of near) s = Math.max(s, (similarity(tok, h.tok) / 2) * Math.exp(-(((t - h.t) / 0.14) ** 2) / 2));
        return W.heard * s + W.onset * Math.min(3, Math.max(-0.5, onsetAt(voice, t)));
      });
    });
    let best = { score: -Infinity, at: [] as number[] };
    // a line may be rushed or drawn out: try a few paces and keep the one that fits
    const usual = Math.min(USUAL, (room * 0.85) / all);
    for (const pace of [0.12, 0.15, 0.19, 0.24, 0.3, 0.38, 0.48, 0.6]) {
      if (pace * all > room * 1.5 && pace > 0.12) continue;
      let score = Float32Array.from({ length: n }, (_, k) => here[0][k] - W.start * (((from + k * STEP - l.t) / 0.25) ** 2) / 2);
      const back: Int16Array[] = [];
      for (let w = 1; w < ws.length; w++) {
        const want = (pace * sizes[w - 1]) / STEP;
        const lo = Math.max(2, Math.floor(want * 0.3));
        const hi = Math.ceil(want * 5);
        const price = Float32Array.from({ length: hi + 1 }, (_, d) => (d < lo ? 99 : W.pace * Math.log(d / want) ** 2));
        const s = new Float32Array(n).fill(-1e6);
        const b = new Int16Array(n);
        for (let k = lo; k < n; k++)
          for (let d = lo; d <= hi && d <= k; d++) {
            const x = score[k - d] - price[d];
            if (x > s[k]) [s[k], b[k]] = [x, k - d];
          }
        for (let k = 0; k < n; k++) s[k] += here[w][k];
        score = s;
        back.push(b);
      }
      let k = 0;
      for (let q = 1; q < n; q++) if (score[q] > score[k]) k = q;
      const fits = score[k] - W.rate * Math.log(pace / usual) ** 2;
      if (fits <= best.score) continue;
      const at = [k];
      for (let w = back.length - 1; w >= 0; w--) at.unshift(back[w][at[0]]);
      best = { score: fits, at };
    }
    if (!best.at.length) return l;
    const t = best.at.map((k) => from + k * STEP);
    const tail = Math.min(1.2, Math.max(0.3, ((t[t.length - 1] - t[0]) / Math.max(1, all - sizes[sizes.length - 1])) * sizes[sizes.length - 1] || 0.4));
    const words = ws.map((text, w) => ({ text, t: t[w], end: t[w + 1] ?? t[w] + tail }));
    return { ...l, t: t[0], end: Math.max(words[words.length - 1].end, Math.min(l.end, words[words.length - 1].end + 0.6)), words };
  });
}

/** how long the last word of a line may be shown for when nothing says when it ends */
const LAST = 1.2;

/**
 * Lines whose letters were heard (`level` above 0) get their words where those are, as measured: nothing is pulled onto
 * a beat. A line between them that wasn't heard goes along with its neighbours, and stays between them.
 */
export function placeByLetters(lines: LyricLine[], sung: LineTime[], level: number[], keep: (i: number) => boolean = () => false): LyricLine[] {
  const given = (i: number) => !keep(i) && level[i] > 0 && !!sung[i].words;
  const out = lines.map((l, i): LyricLine => {
    if (!given(i)) return l;
    const at = sung[i].words!;
    const words = l.text.split(/\s+/).filter(Boolean).map((text, k) => ({ text, t: at[k].t, end: at[k].end }));
    const n = words.length;
    // a word lasts until the next one, and the last one about as long as the others did
    for (let k = 0; k < n; k++) words[k].end = words[k + 1]?.t ?? Math.max(words[k].end + 0.15, words[k].t + Math.min(LAST, n > 1 ? Math.max(0.3, (words[k].t - words[0].t) / (n - 1)) : 0.4));
    return { ...l, t: words[0].t, end: words[n - 1].end, words };
  });
  for (let i = 0; i < out.length; i++) {
    if (given(i) || keep(i)) continue;
    const l = lines[i];
    const ws = l.text.split(/\s+/).filter(Boolean);
    if (!ws.length) continue;
    // as far as the nearest lines on either side were moved
    const moves: number[] = [];
    for (const d of [-1, 1]) {
      let k = i + d;
      while (k >= 0 && k < out.length && Math.abs(k - i) <= 3 && !given(k)) k += d;
      if (k >= 0 && k < out.length && given(k)) moves.push(out[k].t - lines[k].t);
    }
    const by = moves.length === 2 ? (Math.abs(moves[0] - moves[1]) < 0.6 ? (moves[0] + moves[1]) / 2 : 0) : (moves[0] ?? 0);
    const words = layOut(l, ws).map((w, k) => ({ text: ws[k], t: w.t + by, end: w.end + by }));
    const before = i ? (out[i - 1].words?.at(-1)?.t ?? out[i - 1].t) + 0.15 : 0;
    const after = (out[i + 1]?.t ?? Infinity) - 0.15;
    const [a, b] = [words[0].t, words[words.length - 1].t];
    // no room where it is: made to fit between them
    if (after > before && (a < before || b > after)) {
      const lo = Math.min(Math.max(a, before), Math.max(before, after - (b - a)));
      const f = b > a ? Math.min(1, (after - lo) / (b - a)) : 1;
      for (const w of words) [w.t, w.end] = [lo + (w.t - a) * f, lo + (w.end - a) * f];
    }
    const last = words[words.length - 1];
    out[i] = { ...l, t: words[0].t, end: Math.max(last.end, last.t + 0.2), words };
  }
  // (a line's end is never past the beginning of the next)
  return out.map((l, i) => {
    const next = out[i + 1]?.t ?? Infinity;
    const last = l.words?.at(-1);
    if (keep(i) || !last || l.end <= next || next <= last.t + 0.05) return l;
    return { ...l, end: next, words: [...l.words!.slice(0, -1), { ...last, end: Math.min(last.end, next) }] };
  });
}

/**
 * Words that people timed keep the spacing those gave them. What the letters add is how far they are off in this very
 * file: a stretch of lines together, and a single line where all of it says so.
 */
export function shiftByLetters(lines: LyricLine[], sung: LineTime[], level: number[], keep: (i: number) => boolean = () => false): LyricLine[] {
  const middle = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
  const offs = lines.map((l, i) => (level[i] === 2 && l.words?.length === sung[i].words?.length ? sung[i].words!.flatMap((w, k) => (w.apart <= 0.15 ? [w.t - l.words![k].t] : [])) : []));
  return lines.map((l, i) => {
    if (keep(i)) return l;
    const near = offs.slice(Math.max(0, i - 4), i + 5).flat();
    let by = near.length >= 8 ? middle(near) : 0;
    const own = offs[i];
    if (own.length >= 3) {
      const m = middle(own);
      if (Math.abs(m - by) > 0.2 && own.filter((x) => Math.abs(x - m) <= 0.15).length >= own.length * 0.7) by = m;
    }
    if (Math.abs(by) < 0.05) return l;
    return { ...l, t: l.t + by, end: l.end + by, words: l.words?.map((w) => ({ ...w, t: w.t + by, end: w.end + by })) };
  });
}
