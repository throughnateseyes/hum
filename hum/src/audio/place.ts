/**
 * When each word of a line is sung. The listener hears about half of a song's words; the rest used to be spread
 * over the line by their length. Here every line is laid out as a whole: its words in order, each where it was
 * heard if it was, on a beginning in the voice (voice.ts) if there is one near, and at a pace that suits the
 * line. Line times come in good (state/words.ts has them moved onto the singing first); this fills them in.
 */
import type { LyricLine } from '../core/types';
import { cleanHeard, HEARD_LAG, similarity, tokens, type HeardWord } from './align';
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
