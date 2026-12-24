/**
 * Where in a picture to look: people first (their heads most of all), else what stands out. On a coarse
 * grid: a camera only needs to know roughly. Pure.
 */

/** cells along the longer side */
export const CELLS = 40;

export function gridOf(aspect: number): [number, number] {
  return aspect >= 1 ? [CELLS, Math.max(8, Math.round(CELLS / aspect))] : [Math.max(8, Math.round(CELLS * aspect)), CELLS];
}

/** each cell's colour (three numbers: light, red to green, yellow to blue) and how sharp it is */
function cellsOf(rgba: ArrayLike<number>, w: number, h: number, gw: number, gh: number) {
  const n = gw * gh;
  const colour = new Float32Array(n * 3);
  const sharp = new Float32Array(n);
  const count = new Float32Array(n);
  const luma = (i: number) => 0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2];
  for (let y = 0; y < h; y++) {
    const gy = Math.min(gh - 1, Math.floor(((h - 1 - y) * gh) / h));
    for (let x = 0; x < w; x++) {
      const c = gy * gw + Math.min(gw - 1, Math.floor((x * gw) / w));
      const i = (y * w + x) * 4;
      const r = rgba[i];
      const g = rgba[i + 1];
      const b = rgba[i + 2];
      const l = luma(i);
      colour[c * 3] += l;
      colour[c * 3 + 1] += r - g;
      colour[c * 3 + 2] += (r + g) / 2 - b;
      if (x + 1 < w && y + 1 < h) sharp[c] += Math.abs(luma(i + 4) - l) + Math.abs(luma(i + w * 4) - l);
      count[c]++;
    }
  }
  for (let c = 0; c < n; c++) {
    const k = 1 / Math.max(1, count[c]);
    colour[c * 3] *= k;
    colour[c * 3 + 1] *= k;
    colour[c * 3 + 2] *= k;
    sharp[c] *= k;
  }
  return { colour, sharp };
}

/** a share (0..1) of the way through the sorted values */
function level(v: Float32Array, share: number): number {
  const s = Float32Array.from(v).sort();
  return s[Math.min(s.length - 1, Math.floor(share * s.length))] ?? 0;
}

/** stretched so its middle is 0 and its highest few cells are 1 */
function stretched(v: Float32Array, low = 0.5, high = 0.985): Float32Array {
  const lo = level(v, low);
  const hi = Math.max(lo + 1e-3, level(v, high));
  return v.map((x) => Math.min(1, Math.max(0, (x - lo) / (hi - lo))));
}

/** the colour of the people in each cell (summed, with how many points that is) */
function tintOf(rgba: ArrayLike<number>, w: number, h: number, mask: { m: ArrayLike<number>; w: number; h: number }, gw: number, gh: number): Float32Array {
  const out = new Float32Array(gw * gh * 4);
  for (let y = 0; y < h; y++) {
    const gy = Math.min(gh - 1, Math.floor(((h - 1 - y) * gh) / h));
    const my = Math.min(mask.h - 1, Math.floor((y * mask.h) / h)) * mask.w;
    for (let x = 0; x < w; x++) {
      if (mask.m[my + Math.min(mask.w - 1, Math.floor((x * mask.w) / w))] < 128) continue;
      const c = (gy * gw + Math.min(gw - 1, Math.floor((x * gw) / w))) * 4;
      const i = (y * w + x) * 4;
      out[c] += 0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2];
      out[c + 1] += rgba[i] - rgba[i + 1];
      out[c + 2] += (rgba[i] + rgba[i + 1]) / 2 - rgba[i + 2];
      out[c + 3]++;
    }
  }
  return out;
}

export interface Interest {
  who: Uint8Array;
  pull: Uint8Array;
  tint: Uint8Array;
  people: number;
}

/**
 * `mask`: how surely each point is a person (0..255, rows top to bottom, mw x mh), or null when nobody could
 * be looked for. `moved`: how much each cell moved by itself (null: a photo, or not known).
 */
export function interestOf(rgba: ArrayLike<number>, w: number, h: number, mask: { m: ArrayLike<number>; w: number; h: number } | null, moved: Float32Array | null, gw: number, gh: number): Interest {
  const n = gw * gh;
  const { colour, sharp } = cellsOf(rgba, w, h, gw, gh);
  // how unlike the rest of the picture a cell's colour is, what is close to it counting most
  const odd = new Float32Array(n);
  const reach = 2 / (0.35 * Math.max(gw, gh)) ** 2;
  for (let a = 0; a < n; a++) {
    const ax = a % gw;
    const ay = (a - ax) / gw;
    let sum = 0;
    let weight = 0;
    for (let b = 0; b < n; b++) {
      const dx = (b % gw) - ax;
      const dy = Math.floor(b / gw) - ay;
      const k = Math.exp(-(dx * dx + dy * dy) * reach) + 0.15;
      const l = (colour[a * 3] - colour[b * 3]) * 0.5;
      const p = colour[a * 3 + 1] - colour[b * 3 + 1];
      const q = colour[a * 3 + 2] - colour[b * 3 + 2];
      sum += k * Math.sqrt(l * l + p * p + q * q);
      weight += k;
    }
    odd[a] = sum / weight;
  }
  const o = stretched(odd);
  const s = stretched(sharp, 0.3, 0.95);
  const m = moved ? stretched(moved, 0.6, 0.98) : null;
  const pull = new Uint8Array(n);
  for (let c = 0; c < n; c++) pull[c] = Math.round(255 * Math.min(1, o[c] * (0.4 + 0.6 * s[c]) + (m ? 0.5 * m[c] * (0.3 + 0.7 * s[c]) : 0)));

  const who = new Uint8Array(n);
  let people = 0;
  if (mask) {
    const sum = new Float32Array(n);
    const count = new Float32Array(n);
    // down each column from the top of whoever stands there: the first third is the head and shoulders
    const run = new Int32Array(mask.w).fill(-1);
    const length = new Int32Array(mask.w * mask.h);
    for (let y = mask.h - 1; y >= 0; y--) for (let x = 0; x < mask.w; x++) {
      const i = y * mask.w + x;
      length[i] = mask.m[i] >= 128 ? 1 + (y + 1 < mask.h ? length[i + mask.w] : 0) : 0;
    }
    let on = 0;
    for (let y = 0; y < mask.h; y++) {
      const gy = Math.min(gh - 1, Math.floor(((mask.h - 1 - y) * gh) / mask.h));
      for (let x = 0; x < mask.w; x++) {
        const i = y * mask.w + x;
        const c = gy * gw + Math.min(gw - 1, Math.floor((x * gw) / mask.w));
        count[c]++;
        if (mask.m[i] < 128) {
          run[x] = -1;
          continue;
        }
        on++;
        if (run[x] < 0) run[x] = length[i];
        const down = 1 - length[i] / Math.max(1, run[x]);
        sum[c] += (down < 0.35 ? 1 : 0.4) * (mask.m[i] / 255);
      }
    }
    people = on / (mask.w * mask.h);
    // whoever stands out by their colours leads
    for (let c = 0; c < n; c++) who[c] = Math.round(255 * Math.min(1, (sum[c] / Math.max(1, count[c])) * (0.35 + 0.65 * o[c])));
  }
  // of the people in a cell where there are any, else of the cell
  const tint = new Uint8Array(n * 3);
  const theirs = mask && people > 0 ? tintOf(rgba, w, h, mask, gw, gh) : null;
  for (let c = 0; c < n; c++) {
    const from = theirs && theirs[c * 4 + 3] > 0 ? [theirs[c * 4], theirs[c * 4 + 1], theirs[c * 4 + 2]].map((v) => v / theirs[c * 4 + 3]) : [colour[c * 3], colour[c * 3 + 1], colour[c * 3 + 2]];
    tint[c * 3] = Math.round(from[0]);
    tint[c * 3 + 1] = Math.round(from[1] / 2 + 128);
    tint[c * 3 + 2] = Math.round(from[2] / 2 + 128);
  }
  return { who, pull, tint, people };
}
