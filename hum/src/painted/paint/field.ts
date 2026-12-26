/**
 * What a shape is like from the inside, worked out once on a small grid: how far every point is from the edge,
 * how it would swell if it were a solid (so light can turn round it), and which way a brush would run along it.
 */
import type { Box } from '../format';
import type { Sub } from './path';

export interface Field {
  box: Box;
  w: number;
  h: number;
  /** page units a cell */
  cell: number;
  /** page units to the edge, inside positive */
  dist: Float32Array;
  /** the swelling's normal, x and y (page: y down); 0,0 faces us */
  nx: Float32Array;
  ny: Float32Array;
  /** 0 at the edge .. 1 at the fullest */
  high: Float32Array;
  /** the way along the form, as a doubled angle (cos 2a, sin 2a), weighted by how sure it is */
  ax: Float32Array;
  ay: Float32Array;
  /** the farthest any point is from the edge */
  deep: number;
  /** page units squared */
  area: number;
}

let canvas: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;

/** the polylines as one filled path, in the canvas's own pixels */
export function trace(c: CanvasRenderingContext2D, subs: Sub[], box: Box, sx: number, sy: number): void {
  c.beginPath();
  for (const s of subs) {
    const p = s.pts;
    c.moveTo((p[0] - box[0]) * sx, (p[1] - box[1]) * sy);
    for (let i = 2; i < p.length; i += 2) c.lineTo((p[i] - box[0]) * sx, (p[i + 1] - box[1]) * sy);
    c.closePath();
  }
}

/** one line of the exact distance transform (Felzenszwalb and Huttenlocher) */
function edt1(f: Float32Array, at: number, stride: number, n: number, v: Int16Array, z: Float32Array, g: Float32Array): void {
  for (let q = 0; q < n; q++) g[q] = f[at + q * stride];
  v[0] = 0;
  z[0] = -1e20;
  z[1] = 1e20;
  let k = 0;
  for (let q = 1; q < n; q++) {
    let s: number;
    do {
      const r = v[k];
      s = (g[q] - g[r] + q * q - r * r) / (q - r) / 2;
    } while (s <= z[k] && --k > -1);
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = 1e20;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const r = v[k];
    f[at + q * stride] = g[r] + (q - r) * (q - r);
  }
}
function edt(f: Float32Array, w: number, h: number): void {
  const m = Math.max(w, h);
  const v = new Int16Array(m + 1);
  const z = new Float32Array(m + 2);
  const g = new Float32Array(m);
  for (let x = 0; x < w; x++) edt1(f, x, w, h, v, z, g);
  for (let y = 0; y < h; y++) edt1(f, y * w, 1, w, v, z, g);
}

/** running mean along rows then columns */
function blur(a: Float32Array, w: number, h: number, r: number): void {
  const line = new Float32Array(Math.max(w, h));
  const pass = (at: number, stride: number, n: number) => {
    let sum = 0;
    for (let i = -r; i <= r; i++) sum += i >= 0 && i < n ? a[at + i * stride] : 0;
    for (let i = 0; i < n; i++) {
      line[i] = sum / (2 * r + 1);
      const out = i - r;
      const into = i + r + 1;
      if (out >= 0) sum -= a[at + out * stride];
      if (into < n) sum += a[at + into * stride];
    }
    for (let i = 0; i < n; i++) a[at + i * stride] = line[i];
  };
  for (let y = 0; y < h; y++) pass(y * w, 1, w);
  for (let x = 0; x < w; x++) pass(x, w, h);
}

/** left, top, right, bottom: where the shape is cut off straight along most of a long side (0: it isn't) */
function cropped(subs: Sub[]): number[] {
  let x0 = 1e9;
  let y0 = 1e9;
  let x1 = -1e9;
  let y1 = -1e9;
  for (const s of subs)
    for (let i = 0; i < s.pts.length; i += 2) {
      x0 = Math.min(x0, s.pts[i]);
      x1 = Math.max(x1, s.pts[i]);
      y0 = Math.min(y0, s.pts[i + 1]);
      y1 = Math.max(y1, s.pts[i + 1]);
    }
  const run = [0, 0, 0, 0];
  for (const s of subs) {
    const p = s.pts;
    for (let i = 0; i < p.length; i += 2) {
      const j = (i + 2) % p.length;
      const near = (a: number, b: number, v: number) => Math.abs(a - v) < 1 && Math.abs(b - v) < 1;
      if (near(p[i], p[j], x0)) run[0] += Math.abs(p[j + 1] - p[i + 1]);
      if (near(p[i + 1], p[j + 1], y0)) run[1] += Math.abs(p[j] - p[i]);
      if (near(p[i], p[j], x1)) run[2] += Math.abs(p[j + 1] - p[i + 1]);
      if (near(p[i + 1], p[j + 1], y1)) run[3] += Math.abs(p[j] - p[i]);
    }
  }
  // only things as wide as the frame run off it: a small box has real edges
  const wide = x1 - x0 > 850;
  const tall = y1 - y0 > 850;
  return [
    wide && run[0] > 8 ? x0 : 0,
    (tall && run[1] > 8) || (wide && run[1] > (x1 - x0) * 0.6) ? y0 : 0,
    wide && run[2] > 8 ? x1 : 0,
    (tall && run[3] > 8) || (wide && run[3] > (x1 - x0) * 0.6) ? y1 : 0,
  ];
}

/** its grid depends on the shape alone, never on the resolution, so the same strokes land in the same places at any size */
export function makeField(subs: Sub[], box: Box, o: { solid: boolean; flow: boolean }): Field {
  const long = Math.max(box[2], box[3], 1);
  const cells = Math.min(o.solid || o.flow ? 150 : 96, Math.max(28, Math.ceil(long * 0.8)));
  const cell = long / cells;
  const w = Math.max(4, Math.round(box[2] / cell));
  const h = Math.max(4, Math.round(box[3] / cell));
  const n = w * h;
  if (!canvas || !ctx) {
    canvas = document.createElement('canvas');
    canvas.width = canvas.height = 160;
    ctx = canvas.getContext('2d', { willReadFrequently: true });
  }
  const dist = new Float32Array(n);
  const nx = new Float32Array(n);
  const ny = new Float32Array(n);
  const high = new Float32Array(n);
  const ax = new Float32Array(n);
  const ay = new Float32Array(n);
  const f: Field = { box, w, h, cell, dist, nx, ny, high, ax, ay, deep: 0, area: 0 };
  if (!ctx) return f;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#fff';
  trace(ctx, subs, box, w / box[2], h / box[3]);
  ctx.fill();
  const im = ctx.getImageData(0, 0, w, h).data;
  const m = new Float32Array(n);
  const inn = new Float32Array(n);
  const out = new Float32Array(n);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const a = im[i * 4 + 3] / 255;
    m[i] = a;
    sum += a;
    const d = 0.5 - a;
    out[i] = a >= 1 ? 0 : a <= 0 ? 1e9 : Math.max(0, d) ** 2;
    inn[i] = a <= 0 ? 0 : a >= 1 ? 1e9 : Math.max(0, -d) ** 2;
  }
  f.area = sum * cell * cell;
  edt(inn, w, h);
  edt(out, w, h);
  for (let i = 0; i < n; i++) {
    dist[i] = Math.max(-1e4, Math.min(1e4, (Math.sqrt(inn[i]) - Math.sqrt(out[i])) * cell));
    if (dist[i] > f.deep) f.deep = dist[i];
  }

  // a side that is one long straight cut is where the shape runs off the page, not where it turns away
  const off = cropped(subs);
  const [l0, t0, r0, b0] = off.map((v, k) => (v ? Math.round(k % 2 ? ((v - box[1]) / box[3]) * h : ((v - box[0]) / box[2]) * w) : k < 2 ? -9 : 1e6));

  if (o.solid) {
    // a sheet blown up from inside: its square root is a ball for a disc and a tube for a limb
    const u = high;
    const big = f.deep / cell;
    for (let i = 0; i < n; i++) {
      const d = Math.max(0, dist[i] / cell);
      u[i] = m[i] > 0.4 ? (d * (2 * big - d)) / 3 : 0;
    }
    const over = 2 / (1 + Math.PI / Math.max(8, Math.min(w, h)));
    const rounds = Math.min(60, 14 + Math.round(big * 1.1));
    for (let r = 0; r < rounds * 2; r++)
      for (let y = 1; y < h - 1; y++)
        for (let x = 1 + ((y + r) & 1); x < w - 1; x += 2) {
          const i = y * w + x;
          if (m[i] <= 0.4) continue;
          const here = u[i];
          const l = x <= l0 + 1 ? here : u[i - 1];
          const rr = x >= r0 - 2 ? here : u[i + 1];
          const t = y <= t0 + 1 ? here : u[i - w];
          const b = y >= b0 - 2 ? here : u[i + w];
          u[i] += over * ((l + rr + t + b + 1) * 0.25 - here);
        }
    let top = 0;
    for (let i = 0; i < n; i++) {
      u[i] = 2 * Math.sqrt(Math.max(0, u[i]));
      if (u[i] > top) top = u[i];
    }
    const lift = 1 / (top || 1);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const l = x <= l0 + 1 ? u[i] : x > 0 ? u[i - 1] : 0;
        const r = x >= r0 - 2 ? u[i] : x < w - 1 ? u[i + 1] : 0;
        const t = y <= t0 + 1 ? u[i] : y > 0 ? u[i - w] : 0;
        const b = y >= b0 - 2 ? u[i] : y < h - 1 ? u[i + w] : 0;
        const gx = (l - r) * 0.5;
        const gy = (t - b) * 0.5;
        const s = 1 / Math.sqrt(1 + gx * gx + gy * gy);
        nx[i] = gx * s;
        ny[i] = gy * s;
      }
    for (let i = 0; i < n; i++) u[i] *= lift;
    blur(nx, w, h, 1);
    blur(ny, w, h, 1);
  }

  if (o.flow) {
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        if (x <= l0 + 1 || y <= t0 + 1 || x >= r0 - 2 || y >= b0 - 2) continue;
        const i = y * w + x;
        const gx = m[i + 1] - m[i - 1];
        const gy = m[i + w] - m[i - w];
        // along the edge is across the gradient: the doubled angle turned half round
        ax[i] = gy * gy - gx * gx;
        ay[i] = -2 * gx * gy;
      }
    const r = Math.max(1, Math.round(Math.min(w, h) / 9));
    for (let k = 0; k < 3; k++) {
      blur(ax, w, h, r);
      blur(ay, w, h, r);
    }
  }
  return f;
}

/** a value of the grid at a page point, smoothly */
export function at(f: Field, a: Float32Array, x: number, y: number): number {
  const u = Math.max(0, Math.min(f.w - 1.001, ((x - f.box[0]) / f.box[2]) * f.w - 0.5));
  const v = Math.max(0, Math.min(f.h - 1.001, ((y - f.box[1]) / f.box[3]) * f.h - 0.5));
  const i = Math.floor(u);
  const j = Math.floor(v);
  const s = u - i;
  const t = v - j;
  const k = j * f.w + i;
  return (a[k] * (1 - s) + a[k + 1] * s) * (1 - t) + (a[k + f.w] * (1 - s) + a[k + f.w + 1] * s) * t;
}
