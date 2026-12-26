/**
 * How far apart letters stand. Nobody measures: the hand leaves the same amount of paper between any two, and never
 * lets them touch. So that is what is worked out here, from the outlines, for every pair.
 */
import { parsePath } from '../../paint/path';
import type { Glyph } from '../../format';

/** rows of this many units, from FROM down to the foot */
const ROW = 5;
const FROM = -140;
const ROWS = 40;
/** paper farther in than this isn't seen as being between two letters */
const DEEP = 20;

export interface Side {
  /** the leftmost and rightmost ink in each row, or null */
  l: (number | null)[];
  r: (number | null)[];
  left: number;
  right: number;
}

/** `lean`: how far the hand slopes per unit up. Set upright first, or every slope would count as paper */
export function sidesOf(g: Glyph, lean = 0): Side {
  const l: (number | null)[] = Array(ROWS).fill(null);
  const r: (number | null)[] = Array(ROWS).fill(null);
  for (const s of g.shapes) {
    if (s.cut || s.inside) continue;
    for (const sub of parsePath(s.d, 0.5)) {
      const p = sub.pts;
      for (let i = 0; i < p.length; i += 2) {
        const j = (i + 2) % p.length;
        const steps = Math.max(1, Math.ceil(Math.abs(p[j + 1] - p[i + 1]) / (ROW * 0.6)));
        for (let k = 0; k <= steps; k++) {
          const y = p[i + 1] + ((p[j + 1] - p[i + 1]) * k) / steps;
          const x = p[i] + ((p[j] - p[i]) * k) / steps + y * lean;
          const row = Math.floor((y - FROM) / ROW);
          if (row < 0 || row >= ROWS) continue;
          l[row] = Math.min(l[row] ?? Infinity, x);
          r[row] = Math.max(r[row] ?? -Infinity, x);
        }
      }
    }
  }
  const nums = (a: (number | null)[]) => a.filter((v): v is number => v !== null);
  return { l, r, left: Math.min(...nums(l), Infinity), right: Math.max(...nums(r), -Infinity) };
}

const row = (y: number) => Math.floor((-y - FROM) / ROW);

/** the leftmost (or rightmost) ink between two rows: a tail under the line doesn't set where a letter begins */
function within(a: (number | null)[], from: number, to: number, most: boolean, or: number): number {
  let v: number | null = null;
  for (let i = from; i <= to; i++) {
    const x = a[i];
    if (x !== null && x !== undefined) v = v === null ? x : most ? Math.max(v, x) : Math.min(v, x);
  }
  return v ?? or;
}

/**
 * How far b's space has to start after a's (their own x 0s) for `paper` units to lie between them on the average,
 * looked at from the baseline up to `high`, and `least` at the closest,
 * `round` rows up and down counting as the same place.
 */
export function apart(a: Side, b: Side, high: number, paper: number, least: number, round = 1): number {
  const from = row(high - 1);
  const to = row(1);
  // the closest two rows come, a row either side counting too
  let near = -Infinity;
  for (let i = 0; i < ROWS; i++) {
    const r = a.r[i];
    if (r === null) continue;
    for (let k = -round; k <= round; k++) {
      const l = b.l[i + k];
      if (l !== null && l !== undefined) near = Math.max(near, r - l);
    }
  }
  const right = within(a.r, from, to, true, a.right);
  const left = within(b.l, from, to, false, b.left);
  const wide = Math.max(30, a.right - a.left);
  const base = right - left;
  const mean = (d: number) => {
    let sum = 0;
    for (let i = from; i <= to; i++) {
      const r = Math.min(DEEP, right - (a.r[i] ?? -1e3));
      const l = Math.min(DEEP, (b.l[i] ?? 1e3) - left);
      // two hollows that face each other hold less paper than they add up to
      sum += Math.min(DEEP + 6, r + l) * 0.86 + d;
    }
    return sum / (to - from + 1);
  };
  const d = base + paper - mean(0);
  // never so far under that they change places
  return Math.max(d, near + least, base - wide * 0.6);
}
