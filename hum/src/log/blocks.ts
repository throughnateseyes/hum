/**
 * When the view is blocked: an umbrella, a passer-by or a bus right in front of the lens, for a moment.
 *
 *   blocksOf    the pictures of one shot, in order → the stretches of it that are blocked
 *
 * What is that near is out of focus, so where it stands the sharpness the shot has there otherwise is gone,
 * over one large joined piece of the frame, and the brightness there is another. And it goes away again: what
 * comes and stays (a face stepping up to the camera) is a subject, whatever it covers, and so is what was
 * there all along. A dark picture has nothing gone from it; a camera that hunts for focus, or turns elsewhere,
 * has nothing in front of it. Pure.
 */
import { MX, MY, type Look } from './look';

const CELLS = MX * MY;
/** the joined piece that counts as in the way, and how small it gets before the view is clear again (shares of the frame) */
const LARGE = 0.14;
const SMALL = 0.09;
/** seconds either side that say what is usual somewhere: anything longer in front than this is part of the shot */
const ROUND = 3.5;
/** seconds after (and before) it in which the view has to be back */
const BACK = 0.8;

const median = (xs: Uint8Array) => xs.sort()[xs.length >> 1];

/** the largest joined piece of the pieces marked: how many, and which */
function joined(on: Uint8Array): number[] {
  let best: number[] = [];
  const seen = new Uint8Array(CELLS);
  for (let c = 0; c < CELLS; c++) {
    if (!on[c] || seen[c]) continue;
    const piece = [c];
    seen[c] = 1;
    for (let k = 0; k < piece.length; k++) {
      const x = piece[k] % MX;
      const near = [x > 0 ? piece[k] - 1 : -1, x < MX - 1 ? piece[k] + 1 : -1, piece[k] - MX, piece[k] + MX];
      for (const n of near) {
        if (n < 0 || n >= CELLS || !on[n] || seen[n]) continue;
        seen[n] = 1;
        piece.push(n);
      }
    }
    if (piece.length > best.length) best = piece;
  }
  return best;
}

export function blocksOf(looks: (Look & { t: number })[], every: number, from: number, to: number): [number, number][] {
  const n = looks.length;
  if (n < 4) return [];
  const r = Math.max(2, Math.round(ROUND / every));
  // what each piece of the frame usually looks like round a picture (it changes slowly: worked out for every third)
  const usual: { sharp: Uint8Array; tone: Uint8Array }[] = [];
  for (let i = 0; i < n; i += 3) {
    const round = looks.slice(Math.max(0, i - r), i + r + 1);
    const xs = new Uint8Array(round.length);
    const of = (get: (l: Look) => Uint8Array) => Uint8Array.from({ length: CELLS }, (_, c) => {
      for (let k = 0; k < xs.length; k++) xs[k] = get(round[k])[c];
      return median(xs);
    });
    usual.push({ sharp: of((l) => l.map), tone: of((l) => l.tone) });
  }
  const usualAt = (i: number) => usual[Math.min(usual.length - 1, Math.round(i / 3))];
  const pieces: number[][] = [];
  // how much the rest of the frame changed as well, next to the piece (0: not at all, 1: as much)
  const rest: number[] = [];
  looks.forEach((l, i) => {
    const u = usualAt(i);
    const piece = joined(u.sharp.map((v, c) => (v >= 90 && l.map[c] < v * 0.6 ? 1 : 0)));
    const isIn = new Uint8Array(CELLS);
    for (const c of piece) isIn[c] = 1;
    let inside = 0;
    let outside = 0;
    for (let c = 0; c < CELLS; c++) {
      const d = Math.abs(l.tone[c] - u.tone[c]);
      if (isIn[c]) inside += d;
      else outside += d;
    }
    inside /= Math.max(1, piece.length);
    outside /= Math.max(1, CELLS - piece.length);
    // (as bright as ever: the camera lost its focus, nothing stands there)
    pieces.push(inside >= 7 ? piece : []);
    rest.push(piece.length > CELLS * 0.8 ? 0 : outside / Math.max(1, inside));
  });
  const share = pieces.map((p) => p.length / CELLS);
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    if (share[i] < LARGE) continue;
    let a = i;
    let b = i;
    let top = i;
    while (a > 0 && share[a - 1] >= SMALL && (!out.length || looks[a - 1].t > out[out.length - 1][1])) a--;
    while (b < n - 1 && share[b + 1] >= SMALL) if (share[++b] > share[top]) top = b;
    // the view was there before, and is there again after: of what it covers at its largest, most is sharp again
    const clear = (k0: number, k1: number) => {
      let best = 0;
      for (let k = Math.max(0, k0); k <= Math.min(n - 1, k1); k++) best = Math.max(best, pieces[top].filter((c) => looks[k].map[c] >= usualAt(top).sharp[c] * 0.6).length / pieces[top].length);
      return best >= 0.6;
    };
    const back = Math.max(1, Math.round(BACK / every));
    const starts = a === 0;
    const ends = b === n - 1;
    // where all of the picture has changed, it is the camera that went elsewhere
    const still = Math.min(...rest.slice(a, b + 1).filter((_, k) => share[a + k] >= LARGE)) < 0.5;
    // (at the very end nobody knows whether it goes away: only something large counts there)
    const passes = still && (starts || clear(a - back, a - 1)) && (ends ? !starts && b > a && share[top] >= 0.25 : clear(b + 1, b + back));
    if (passes) out.push([starts ? from : Math.max(from, looks[a].t - every / 2), ends ? to : Math.min(to, looks[b].t + every / 2)]);
    i = b;
  }
  return out;
}
