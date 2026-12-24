/**
 * How a clip or photo is lit and coloured, read from a few small copies of it (develop.ts says what is done
 * about it).
 *
 *   sampleOf   one moment: its tones, the cast over it, how colourful, noisy and sharp it is
 *   apartness  how differently two moments are lit (a cut to another place, a light switched on)
 *   pooled     several moments as one measure
 *
 * Values are as the file has them (0..1, not linear light). Pure maths, so it runs in a worker.
 */

/** a moment of a picture: the whole of it small, and a few pieces of it at its own size */
export interface Looked {
  small: { data: Uint8ClampedArray; w: number; h: number };
  pieces: { data: Uint8ClampedArray; w: number; h: number }[];
}

export interface Sample {
  /** the second of the clip */
  t: number;
  /** how many pixels of the small copy have each of 256 brightnesses (shares, adding up to 1) */
  hist: Float32Array;
  /** share of the picture with nothing left in it: a channel at the very top, or all of them at the bottom */
  white: number;
  black: number;
  /** the colour of the light: ln(red/green), ln(blue/green) of what should be grey, and how sure that is (0..1) */
  cast: [number, number];
  sure: number;
  /** the same for all of its colour, sure or not (for telling moments apart) */
  mean: [number, number];
  /** how colourful: the average, and the most colourful tenth */
  sat: number;
  vivid: number;
  /** grain in what should be smooth, in dark and in lighter parts, and in the colour (-1: nowhere to tell) */
  noise: [number, number, number];
  /** how many pixels its sharpest edges take (-1: no edges) */
  edge: number;
  /** a tiny copy, for its palette */
  tiny: Uint8Array;
}

export interface Measure {
  /** brightness that 0.5, 5, 10, 25, 50, 75, 90, 95 and 99.5 % of the picture lies under */
  p: [number, number, number, number, number, number, number, number, number];
  white: number;
  black: number;
  cast: [number, number];
  sure: number;
  sat: number;
  vivid: number;
  noise: [number, number, number];
  edge: number;
}

export const TINY_W = 32;
export const TINY_H = 18;

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (a: number, b: number, x: number) => {
  const u = clamp01((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};
const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/* ───────── the colour of the light ───────── */

const BINS = 41;
const REACH = 1.0;

/**
 * What colour the light is, told by three witnesses that go wrong in different ways: the colour most of the
 * picture shares (grey roads, walls and skies under it), the brightest thing in it, and its edges. A cast
 * tints all three alike. A blue sky, a sunset or a neon sign tints one or two, so only what all three agree on
 * counts, and hardly further than the shyest of them goes.
 */
function castOf(d: Uint8ClampedArray, w: number, h: number): { cast: [number, number]; sure: number; mean: [number, number] } {
  const grid = new Float32Array(BINS * BINS);
  const n = w * h;
  const U = new Float32Array(n).fill(NaN);
  const V = new Float32Array(n);
  let all = 0;
  let mu = 0;
  let mv = 0;
  for (let i = 0, k = 0; k < n; k++, i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const top = Math.max(r, g, b);
    if (top > 250 || lum(r, g, b) < 26) continue;
    const u = Math.log((r + 2) / (g + 2));
    const v = Math.log((b + 2) / (g + 2));
    U[k] = u;
    V[k] = v;
    // a strong colour is a thing's own, more likely than the light's
    const own = Math.exp(-(u * u + v * v) / 0.45);
    all++;
    mu += u;
    mv += v;
    const x = Math.round(((u + REACH) / (2 * REACH)) * (BINS - 1));
    const y = Math.round(((v + REACH) / (2 * REACH)) * (BINS - 1));
    if (x >= 0 && y >= 0 && x < BINS && y < BINS) grid[y * BINS + x] += own;
  }
  if (all < n * 0.06) return { cast: [0, 0], sure: 0, mean: [0, 0] };
  // the colour most of it shares
  let best = -1;
  let at = 0;
  for (let y = 1; y < BINS - 1; y++)
    for (let x = 1; x < BINS - 1; x++) {
      let s = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += grid[(y + j) * BINS + x + i];
      if (s > best) {
        best = s;
        at = y * BINS + x;
      }
    }
  let cu = ((at % BINS) / (BINS - 1)) * 2 * REACH - REACH;
  let cv = (Math.floor(at / BINS) / (BINS - 1)) * 2 * REACH - REACH;
  const near = 0.11;
  let share = 0;
  for (let round = 0; round < 3; round++) {
    let s = 0;
    let su = 0;
    let sv = 0;
    for (let k = 0; k < n; k++) {
      if (Number.isNaN(U[k])) continue;
      const du = U[k] - cu;
      const dv = V[k] - cv;
      if (du * du + dv * dv > near * near) continue;
      s++;
      su += U[k];
      sv += V[k];
    }
    if (!s) break;
    cu = su / s;
    cv = sv / s;
    share = s / all;
  }
  // is that colour found all over the picture, and in the dark of it as in the light?
  const TX = 4;
  const TY = 3;
  const inTile = new Float32Array(TX * TY);
  const ofTile = new Float32Array(TX * TY);
  const band = [0, 0, 0].map(() => [0, 0, 0]);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = y * w + x;
      if (Number.isNaN(U[k])) continue;
      const tile = Math.floor((y * TY) / h) * TX + Math.floor((x * TX) / w);
      ofTile[tile]++;
      const du = U[k] - cu;
      const dv = V[k] - cv;
      if (du * du + dv * dv < near * near) inTile[tile]++;
      if (du * du + dv * dv > 0.09) continue;
      const l = lum(d[k * 4], d[k * 4 + 1], d[k * 4 + 2]) / 255;
      const e = band[l < 0.28 ? 0 : l < 0.55 ? 1 : 2];
      e[0]++;
      e[1] += U[k];
      e[2] += V[k];
    }
  let tiles = 0;
  let seen = 0;
  for (let i = 0; i < TX * TY; i++) {
    if (ofTile[i] < (n / (TX * TY)) * 0.08) continue;
    seen++;
    if (inTile[i] / ofTile[i] > 0.12) tiles++;
  }
  let part = 0;
  const bands = band.filter((e) => e[0] > all * 0.06).map((e) => [e[1] / e[0], e[2] / e[0]]);
  for (const a of bands) for (const b of bands) part = Math.max(part, Math.hypot(a[0] - b[0], a[1] - b[1]));
  const sure = smooth(0.12, 0.38, share) * smooth(0.35, 0.75, seen ? tiles / seen : 0) * (1 - smooth(0.12, 0.3, part)) * (bands.length > 1 ? 1 : 0.5);

  // the brightest thing: each channel's own top
  const top = [0, 1, 2].map((c) => {
    const hist = new Uint32Array(256);
    for (let i = c; i < n * 4; i += 4) hist[d[i]]++;
    let s = 0;
    let v = 255;
    for (; v > 0; v--) {
      s += hist[v];
      if (s > n * 0.015) break;
    }
    return v + 2;
  });
  const wu = Math.log(top[0] / top[1]);
  const wv = Math.log(top[2] / top[1]);
  // its edges
  const e = [0, 0, 0];
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      if (Math.max(d[i], d[i + 1], d[i + 2]) > 250) continue;
      const step = [0, 1, 2].map((c) => Math.abs(d[i + 4 + c] - d[i - 4 + c]) + Math.abs(d[i + w * 4 + c] - d[i - w * 4 + c]));
      // (one hard edge counts for no more than a clear one)
      const k = Math.min(1, 60 / Math.max(1, ...step));
      for (let c = 0; c < 3; c++) e[c] += step[c] * k;
    }
  const eu = Math.log((e[0] + 1) / (e[1] + 1));
  const ev = Math.log((e[2] + 1) / (e[1] + 1));
  const agree = (a: number, b: number, c: number) => (a > 0 && b > 0 && c > 0 ? Math.min(a, b * 1.6, c * 1.6) : a < 0 && b < 0 && c < 0 ? Math.max(a, b * 1.6, c * 1.6) : 0);
  return { cast: [agree(cu, wu, eu), agree(cv, wv, ev)], sure, mean: [mu / all, mv / all] };
}

/* ───────── grain and sharpness, from pieces at the picture's own size ───────── */

/** grain (the smoothest blocks have nothing else in them), and the widths of the sharpest edges */
function finely(pieces: Looked['pieces']): { noise: [number, number, number]; edge: number } {
  const dark: number[] = [];
  const light: number[] = [];
  const colour: number[] = [];
  const widths: number[] = [];
  for (const { data: d, w, h } of pieces) {
    const n = w * h;
    const L = new Float32Array(n);
    const C = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      L[i] = lum(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
      C[i] = d[i * 4] - L[i];
    }
    const B = 8;
    for (let y = 1; y + B < h; y += B)
      for (let x = 1; x + B < w; x += B) {
        let m = 0;
        let sl = 0;
        let sc = 0;
        for (let j = 0; j < B; j++)
          for (let i = 0; i < B; i++) {
            const k = (y + j) * w + x + i;
            m += L[k];
            const lap = (A: Float32Array) => A[k - w - 1] - 2 * A[k - w] + A[k - w + 1] - 2 * A[k - 1] + 4 * A[k] - 2 * A[k + 1] + A[k + w - 1] - 2 * A[k + w] + A[k + w + 1];
            sl += Math.abs(lap(L));
            sc += Math.abs(lap(C));
          }
        m /= B * B;
        // (what is pressed against black or white has lost its grain)
        if (m < 5 || m > 235) continue;
        const k = Math.sqrt(Math.PI / 2) / 6 / (B * B) / 255;
        (m < 70 ? dark : light).push(sl * k);
        colour.push(sc * k);
      }
    // an edge: how far it takes from its dark side to its light side, against how steep it is at the middle
    const R = 7;
    const scan = (step: number, x0: number, x1: number, y0: number, y1: number) => {
      for (let y = y0; y < y1; y += 2)
        for (let x = x0; x < x1; x++) {
          const k = y * w + x;
          const g = Math.abs(L[k + step] - L[k - step]) / 2;
          if (g < 7) continue;
          if (g < Math.abs(L[k + 2 * step] - L[k]) / 2 || g < Math.abs(L[k] - L[k - 2 * step]) / 2) continue;
          let lo = 999;
          let hi = -1;
          for (let j = -R; j <= R; j++) {
            const v = L[k + j * step];
            if (v < lo) lo = v;
            if (v > hi) hi = v;
          }
          if (hi - lo > 38) widths.push((hi - lo) / g);
        }
    };
    scan(1, R + 1, w - R - 1, 1, h - 1);
    scan(w, 1, w - 1, R + 1, h - R - 1);
  }
  const low = (a: number[], q: number) => {
    if (a.length < 12) return -1;
    a.sort((x, y) => x - y);
    return a[Math.floor(a.length * q)];
  };
  return { noise: [low(dark, 0.3), low(light, 0.2), low(colour, 0.3)], edge: widths.length < 60 ? -1 : low(widths, 0.2) };
}

/* ───────── a moment ───────── */

export function sampleOf(t: number, o: Looked): Sample {
  const { data: d, w, h } = o.small;
  const n = w * h;
  const hist = new Float32Array(256);
  const chroma = new Uint32Array(256);
  let white = 0;
  let black = 0;
  let sat = 0;
  for (let i = 0; i < n * 4; i += 4) {
    const hi = Math.max(d[i], d[i + 1], d[i + 2]);
    const c = hi - Math.min(d[i], d[i + 1], d[i + 2]);
    hist[Math.min(255, Math.round(lum(d[i], d[i + 1], d[i + 2])))] += 1 / n;
    chroma[c]++;
    sat += c;
    if (Math.min(d[i], d[i + 1], d[i + 2]) >= 250) white++;
    if (hi <= 4) black++;
  }
  let v = 255;
  for (let s = 0; v > 0 && s < n * 0.1; v--) s += chroma[v];
  const tiny = new Uint8Array(TINY_W * TINY_H * 3);
  for (let y = 0; y < TINY_H; y++)
    for (let x = 0; x < TINY_W; x++) {
      const i = (Math.floor(((y + 0.5) * h) / TINY_H) * w + Math.floor(((x + 0.5) * w) / TINY_W)) * 4;
      tiny.set([d[i], d[i + 1], d[i + 2]], (y * TINY_W + x) * 3);
    }
  return { t, hist, white: white / n, black: black / n, ...castOf(d, w, h), sat: sat / n / 255, vivid: v / 255, ...finely(o.pieces), tiny };
}

/** 0 the same light and place .. 1 nothing in common */
export function apartness(a: Sample, b: Sample): number {
  let run = 0;
  let d = 0;
  for (let i = 0; i < 256; i++) {
    run += a.hist[i] - b.hist[i];
    d += Math.abs(run);
  }
  return Math.min(1, (d / 256) * 2.4 + Math.hypot(a.mean[0] - b.mean[0], a.mean[1] - b.mean[1]) * 0.9 + Math.abs(a.sat - b.sat) * 1.2);
}

const SHARES = [0.005, 0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.95, 0.995];
const r4 = (x: number) => Math.round(x * 1e4) / 1e4;

export function pooled(all: Sample[]): Measure {
  const n = Math.max(1, all.length);
  const mean = (f: (s: Sample) => number) => all.reduce((s, x) => s + f(x), 0) / n;
  const hist = new Float32Array(256);
  for (const s of all) for (let i = 0; i < 256; i++) hist[i] += s.hist[i] / n;
  const p = SHARES.map((q) => {
    let s = 0;
    for (let i = 0; i < 256; i++) {
      if (s + hist[i] >= q) return r4((i + (q - s) / Math.max(1e-6, hist[i]) - 0.5) / 255);
      s += hist[i];
    }
    return 1;
  }) as Measure['p'];
  // a cast the moments don't agree on isn't the light's
  const sure = mean((s) => s.sure);
  const w = Math.max(1e-6, sure * n);
  const cast: [number, number] = [all.reduce((s, x) => s + x.cast[0] * x.sure, 0) / w, all.reduce((s, x) => s + x.cast[1] * x.sure, 0) / w];
  const off = Math.sqrt(all.reduce((s, x) => s + x.sure * ((x.cast[0] - cast[0]) ** 2 + (x.cast[1] - cast[1]) ** 2), 0) / w);
  const some = (get: (s: Sample) => number, q: number) => {
    const v = all.map(get).filter((x) => x >= 0).sort((x, y) => x - y);
    return v.length ? r4(v[Math.floor((v.length - 1) * q)]) : -1;
  };
  return {
    p: p.map(clamp01) as Measure['p'],
    white: r4(mean((s) => s.white)),
    black: r4(mean((s) => s.black)),
    cast: [r4(cast[0]), r4(cast[1])],
    sure: r4(sure * (1 - smooth(0.06, 0.2, off))),
    sat: r4(mean((s) => s.sat)),
    vivid: r4(mean((s) => s.vivid)),
    noise: [some((s) => s.noise[0], 0.5), some((s) => s.noise[1], 0.5), some((s) => s.noise[2], 0.5)],
    edge: some((s) => s.edge, 0.3),
  };
}
