/**
 * How good one picture is, from its brightness alone.
 *
 *   lookAt    how sharp the sharpest part of it is, how much is in it, how bright it is, and a small map
 *             of where it is sharp
 *
 * Sharpness here is how suddenly brightness changes where it changes, measured against how much it changes
 * there. So it says the same about a night street, a silhouette and a white wall in the sun: a dark
 * picture isn't a blurred one, and neither is a face against a soft background, since only the sharpest
 * part of the picture counts.
 *
 * Pure: the same every run.
 */

/** the map: pieces across and down */
export const MX = 16;
export const MY = 9;

export interface Look {
  /** 0..1: how sharp the sharpest quarter of the picture is (0.5 and up looks crisp) */
  sharp: number;
  /** 0..1: how much of the picture has anything in it */
  full: number;
  /** 0..1: the whole picture's brightness, its darkest and brightest parts, and how much is burnt out to white */
  mean: number;
  low: number;
  high: number;
  burnt: number;
  /** per piece, 0 nothing in it, 1 soft .. 255 sharp; rows as they come */
  map: Uint8Array;
  /** per piece, how bright it is (0..255) */
  tone: Uint8Array;
}

/** half the distance a change of brightness is looked at over (pixels, of a picture about 640 wide) */
const REACH = 4;

/** `luma` 0..255, w x h, the longest side about 640 */
export function lookAt(luma: ArrayLike<number>, w: number, h: number): Look {
  const hist = new Uint32Array(256);
  let sum = 0;
  let n = 0;
  for (let i = 0; i < w * h; i += 3) {
    const v = luma[i];
    hist[v < 0 ? 0 : v > 255 ? 255 : v | 0]++;
    sum += v;
    n++;
  }
  const at = (p: number) => {
    let left = p * n;
    for (let v = 0; v < 256; v++) if ((left -= hist[v]) <= 0) return v;
    return 255;
  };
  const low = at(0.02);
  const high = at(0.98);
  let burnt = 0;
  for (let v = 250; v < 256; v++) burnt += hist[v];

  // grain: how much neighbours differ where nothing else goes on
  const grain = new Uint32Array(64);
  let gn = 0;
  for (let y = 2; y < h - 2; y += 5)
    for (let x = 2; x < w - 2; x += 5) {
      const i = y * w + x;
      grain[Math.min(63, Math.abs(luma[i - 1] - 2 * luma[i] + luma[i + 1]) | 0)]++;
      gn++;
    }
  let g = 0;
  let under = 0;
  while (g < 63 && (under += grain[g]) < gn * 0.3) g++;
  // what counts as a change of brightness: well over the grain, and not a trifle next to the picture's own range
  const least = Math.max(7, g * 4, (high - low) * 0.1);

  // per piece and direction, how sudden the changes are (in 32 steps)
  const STEPS = 32;
  const hx = new Uint32Array(MX * MY * STEPS);
  const hy = new Uint32Array(MX * MY * STEPS);
  const seen = new Uint32Array(MX * MY);
  const light = new Float32Array(MX * MY);
  for (let y = REACH; y < h - REACH; y += 2) {
    const my = Math.min(MY - 1, Math.floor((y * MY) / h));
    for (let x = REACH; x < w - REACH; x += 2) {
      const i = y * w + x;
      const c = my * MX + Math.min(MX - 1, Math.floor((x * MX) / w));
      seen[c]++;
      light[c] += luma[i];
      for (let d = 0; d < 2; d++) {
        const o = d ? w : 1;
        const near = Math.abs(luma[i + o] - luma[i - o]);
        if (near < least * 0.22) continue;
        let lo = luma[i];
        let hi = lo;
        for (let k = -REACH; k <= REACH; k++) {
          const v = luma[i + k * o];
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
        const range = hi - lo;
        if (range < least) continue;
        // 0.25 is an even slope from end to end, 1 a clean edge
        const s = Math.min(STEPS - 1, Math.max(0, ((near / range - 0.22) / 0.7) * STEPS)) | 0;
        (d ? hy : hx)[c * STEPS + s]++;
      }
    }
  }
  const map = new Uint8Array(MX * MY);
  const top = (hh: Uint32Array, c: number, of: number): number => {
    let k = 0;
    for (let s = 0; s < STEPS; s++) k += hh[c * STEPS + s];
    if (k < of * 0.02) return -1;
    let left = k * 0.15;
    for (let s = STEPS - 1; s >= 0; s--) if ((left -= hh[c * STEPS + s]) <= 0) return (s + 0.5) / STEPS;
    return 0;
  };
  const vals: number[] = [];
  let has = 0;
  for (let c = 0; c < map.length; c++) {
    const a = top(hx, c, seen[c]);
    const b = top(hy, c, seen[c]);
    if (a < 0 && b < 0) continue;
    // smeared one way by movement, a picture is still sharp the other way: both count
    const v = a < 0 ? b : b < 0 ? a : 0.5 * Math.min(a, b) + 0.5 * ((a + b) / 2);
    has++;
    vals.push(v);
    map[c] = Math.max(1, Math.round(v * 255));
  }
  vals.sort((x, y) => y - x);
  const q = vals.slice(0, Math.max(1, Math.round(vals.length * 0.25)));
  return {
    sharp: vals.length ? q.reduce((s, v) => s + v, 0) / q.length : 0,
    full: has / map.length,
    mean: sum / n / 255,
    low: low / 255,
    high: high / 255,
    burnt: burnt / n,
    map,
    tone: Uint8Array.from(light, (v, c) => v / Math.max(1, seen[c])),
  };
}
