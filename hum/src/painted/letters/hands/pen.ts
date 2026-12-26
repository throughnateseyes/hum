/**
 * The pen: what a stroke's middle line looks like once a brush, a nib or a pair of scissors has been along it.
 * Everything here is an outline. The paint in it is the painter's business.
 */
import type { Run, Stroke, XYy } from './bones';

/** how a free end is made */
export type Tip =
  /** cut straight: at `angle` degrees (0 level, 90 upright) or square across the stroke; `cup` hollows it, as a chisel or a full brush does */
  | { as: 'cut'; angle?: number; cup?: number }
  /** the round end of a pen, `flat` 0..1 pressed */
  | { as: 'round'; flat?: number }
  /** lifted while still moving: it narrows over `over` stem widths to `to` of itself */
  | { as: 'lift'; over: number; to: number };

export interface Pen {
  /** how thick a stroke is that runs down, and one that runs across */
  stem: number;
  hair: number;
  /** degrees: the way the nib's edge points. A stroke across it is thick, along it thin */
  nib: number;
  /** a pointed brush instead: 0..1 how much lighter it is pressed on the way up than on the way down */
  press?: number;
  /** the end of a stroke that runs `deg` (0 right, 90 up) out of its end */
  tip: (deg: number, start: boolean) => Tip;
  /** how the thickness changes along a free stroke: t 0..1, near each free end */
  swell?: (t: number, length: number) => number;
  /** strokes widen toward free ends by this much, over so many stems */
  flare?: [number, number];
  /** thinnest an arch is where it leaves its stem, 0..1 of itself */
  spring: number;
  corner: 'sharp' | 'round';
  /** cut with scissors: curves become a few straight snips, this far off */
  snip?: number;
  dot: 'round' | 'square' | 'diamond' | 'dab';
  dotSize: number;
  /** -1..1 along the stroke, for each edge: how unevenly it is pressed */
  shake: (side: number, s: number) => number;
  shakeBy: number;
}

const rad = Math.PI / 180;

/** the thickness of a stroke going (x, y) */
export function thick(p: Pen, x: number, y: number): number {
  if (p.press !== undefined) {
    // down is pressed, up is let go, across is in between
    const down = 0.5 - 0.5 * (y * Math.cos(p.nib * rad) - x * Math.sin(p.nib * rad));
    const e = Math.min(1, Math.max(0, (down - 0.12) / 0.72));
    const s = e * e * (3 - 2 * e);
    return p.stem + (p.hair - p.stem) * p.press * (1 - s);
  }
  const a = Math.atan2(y, x) - p.nib * rad;
  return Math.hypot(p.stem * Math.sin(a), p.hair * Math.cos(a));
}

interface Side {
  l: XYy[];
  r: XYy[];
}
const add = (a: XYy, b: XYy, k: number): XYy => [a[0] + b[0] * k, a[1] + b[1] * k];

function tangents(run: Run): XYy[] {
  return run.map((_, i) => {
    const a = run[Math.max(0, i - 1)];
    const b = run[Math.min(run.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  });
}

/** one stroke's outline, closed, y up */
export function outline(s: Stroke, p: Pen): XYy[] {
  if (s.kind === 'dot') return dot(s.runs[0][0], p.dotSize * s.k[0], p);
  if (s.kind === 'comma') return comma(s.runs[0][0], p.dotSize * s.k[0], p);
  const runs = s.runs.map((r) => (r.length > 1 ? r : [r[0], add(r[0], [0, -0.5], 1)]));
  const tan = runs.map(tangents);
  const lens = runs.map((r) => r.reduce((t, q, i) => t + (i ? Math.hypot(q[0] - r[i - 1][0], q[1] - r[i - 1][1]) : 0), 0));
  const whole = lens.reduce((a, b) => a + b, 0) || 1;
  const first = tan[0][0];
  const lastRun = tan[tan.length - 1];
  const final = lastRun[lastRun.length - 1];
  const deg = (t: XYy) => Math.atan2(t[1], t[0]) / rad;
  const tips: [Tip | null, Tip | null] = [s.start.joined ? null : p.tip(deg([-first[0], -first[1]]), true), s.end.joined ? null : p.tip(deg(final), false)];

  const stem = p.stem * s.k[0];
  const spring = Math.min(stem * 1.7 + 4, whole * 0.45);
  const half = (d: number, t: XYy): number => {
    let h = (thick(p, t[0], t[1]) * (s.k[0] + ((s.k[1] - s.k[0]) * d) / whole)) / 2;
    const ends: [number, Stroke['start'], Tip | null][] = [[d, s.start, tips[0]], [whole - d, s.end, tips[1]]];
    for (const [far, e, tip] of ends) {
      if (e.thin && far < spring) {
        const u = Math.max(0, far) / spring;
        h *= p.spring + (1 - p.spring) * u * u * (3 - 2 * u);
      }
      if (tip?.as === 'lift') {
        const over = Math.min(stem * tip.over, whole * 0.6);
        if (far < over) h *= tip.to + (1 - tip.to) * Math.sin((Math.max(0, far) / over) * Math.PI * 0.5) ** 0.9;
      } else if (tip && p.flare) {
        const over = Math.min(stem * p.flare[1], whole * 0.42);
        if (far < over) h *= 1 + p.flare[0] * (1 - Math.max(0, far) / over) ** 2.4;
      }
    }
    if (p.swell) h *= p.swell(d / whole, whole);
    return h;
  };

  const out: Side = { l: [], r: [] };
  let gone = 0;
  const put = (q: XYy, t: XYy, d: number, side?: 'l' | 'r', bend = 0) => {
    const n: XYy = [-t[1], t[0]];
    const h = half(d, t);
    // a turn tighter than the brush is wide has no hole: its inner edge stops at the middle of the turn
    const most = bend ? 0.96 / Math.abs(bend) : 1e9;
    if (side !== 'r') out.l.push(add(q, n, Math.min(h * (1 + p.shakeBy * p.shake(0, d)), bend > 0 ? most : 1e9)));
    if (side !== 'l') out.r.push(add(q, n, -Math.min(h * (1 + p.shakeBy * p.shake(1, d)), bend < 0 ? most : 1e9)));
  };
  /** how fast it turns there: 1 over the radius, to the left positive */
  const bendAt = (i: number, j: number): number => {
    const [r, t] = [runs[i], tan[i]];
    const [a, b] = [Math.max(0, j - 1), Math.min(r.length - 1, j + 1)];
    const l = Math.hypot(r[b][0] - r[a][0], r[b][1] - r[a][1]) || 1;
    return Math.atan2(t[a][0] * t[b][1] - t[a][1] * t[b][0], t[a][0] * t[b][0] + t[a][1] * t[b][1]) / l;
  };
  runs.forEach((run, i) => {
    let d = gone;
    run.forEach((q, j) => {
      if (j) d += Math.hypot(q[0] - run[j - 1][0], q[1] - run[j - 1][1]);
      const inner = i > 0 && j === 0;
      if (!inner) put(q, tan[i][j], d, undefined, bendAt(i, j));
      else {
        // a corner: the outside is carried to a point (or turned round), the inside just crosses over
        const t1 = tan[i - 1][tan[i - 1].length - 1];
        const t2 = tan[i][0];
        const cross = t1[0] * t2[1] - t1[1] * t2[0];
        const dot2 = t1[0] * t2[0] + t1[1] * t2[1];
        const outer = cross > 0 ? 'r' : 'l';
        const sign = cross > 0 ? -1 : 1;
        const h1 = half(d, t1) * sign;
        const h2 = half(d, t2) * sign;
        const a = add(q, [-t1[1], t1[0]], h1);
        const b = add(q, [-t2[1], t2[0]], h2);
        if (p.corner === 'sharp' && dot2 > -0.62) {
          // where the two edges meet
          const k = ((b[0] - a[0]) * t2[1] - (b[1] - a[1]) * t2[0]) / (cross || 1e-6);
          out[outer].push(add(a, t1, k));
        } else {
          const a1 = Math.atan2(a[1] - q[1], a[0] - q[0]);
          // round the outside, the way the stroke turns
          const da = Math.atan2(cross, dot2);
          for (let k = 0; k <= 6; k++) {
            const h = Math.abs(h1) + ((Math.abs(h2) - Math.abs(h1)) * k) / 6;
            out[outer].push([q[0] + Math.cos(a1 + (da * k) / 6) * h, q[1] + Math.sin(a1 + (da * k) / 6) * h]);
          }
        }
        put(q, t2, d, outer === 'l' ? 'r' : 'l');
      }
    });
    gone += lens[i];
  });

  if (p.snip) {
    out.l = snipped(out.l, p.snip);
    out.r = snipped(out.r, p.snip);
  }
  const r0 = runs[runs.length - 1];
  const lead = finish(out.l, out.r, r0[r0.length - 1], final, half(whole, final), s.end.on, tips[1], stem);
  const back: XYy = [-first[0], -first[1]];
  // the start is an end seen from the other side: its left is our right, and it is walked from the end inward
  out.l.reverse();
  out.r.reverse();
  const tail = finish(out.r, out.l, runs[0][0], back, half(0, first), s.start.on, tips[0], stem);
  out.l.reverse();
  out.r.reverse();
  return [...out.l, ...lead, ...out.r.reverse(), ...tail];
}

/** the end of a stroke: trims or lengthens both edges and returns what goes between them, from left to right */
function finish(l: XYy[], r: XYy[], at: XYy, t: XYy, h: number, on: number, tip: Tip | null, stem: number): XYy[] {
  const n: XYy = [-t[1], t[0]];
  if (!tip) {
    // inside another stroke: a little farther, so no light shows between them
    const o = Math.min(2, h);
    return [add(add(at, n, h), t, o), add(add(at, n, -h), t, o)];
  }
  if (tip.as === 'round') {
    const k = 1 - (tip.flat ?? 0);
    return Array.from({ length: 9 }, (_, i) => {
      const a = ((i + 1) / 10) * Math.PI;
      return add(add(at, n, Math.cos(a) * h), t, Math.sin(a) * h * k);
    });
  }
  // an edge that comes down on the line slantwise reaches it farther along
  const steep = Math.max(Math.abs(t[0]), Math.abs(t[1]));
  const far = Math.min(on / steep, stem);
  if (tip.as === 'lift') {
    const q = add(at, t, far + h * 0.9);
    return [add(add(at, n, h * 0.8), t, far * 0.7 + h * 0.3), q, add(add(at, n, -h * 0.8), t, far * 0.7 + h * 0.3)];
  }
  const q = add(at, t, far);
  let c: XYy = tip.angle === undefined ? n : [Math.cos(tip.angle * rad), Math.sin(tip.angle * rad)];
  // m: square to the cut, pointing out of the stroke
  let m: XYy = [c[1], -c[0]];
  let out = m[0] * t[0] + m[1] * t[1];
  if (Math.abs(out) < 0.42) {
    c = n;
    m = t;
    out = 1;
  }
  if (out < 0) {
    m = [-m[0], -m[1]];
    out = -out;
  }
  const past = (a: XYy) => (a[0] - q[0]) * m[0] + (a[1] - q[1]) * m[1];
  const trim = (side: XYy[], sign: number): XYy => {
    const near = (a: XYy) => Math.hypot(a[0] - at[0], a[1] - at[1]) < h * 3.2 + far;
    while (side.length > 1 && near(side[side.length - 1]) && past(side[side.length - 1]) > -0.4) side.pop();
    const a = add(at, n, h * sign);
    return add(a, t, -past(a) / out);
  };
  const a = trim(l, 1);
  const b = trim(r, -1);
  if (!tip.cup) return [a, b];
  const w = Math.hypot(a[0] - b[0], a[1] - b[1]);
  return [a, ...[0.25, 0.5, 0.75].map((k) => add([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], m, -tip.cup! * w * Math.sin(k * Math.PI))), b];
}

/** a curve as a few straight cuts: the points that matter are kept (Douglas and Peucker) */
function snipped(p: XYy[], by: number): XYy[] {
  if (p.length < 3) return p;
  const keep = new Uint8Array(p.length);
  keep[0] = keep[p.length - 1] = 1;
  const go = (a: number, b: number) => {
    let worst = by;
    let k = -1;
    const dx = p[b][0] - p[a][0];
    const dy = p[b][1] - p[a][1];
    const l = Math.hypot(dx, dy) || 1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((p[i][0] - p[a][0]) * dy - (p[i][1] - p[a][1]) * dx) / l;
      if (d > worst) [worst, k] = [d, i];
    }
    if (k < 0) return;
    keep[k] = 1;
    go(a, k);
    go(k, b);
  };
  go(0, p.length - 1);
  return p.filter((_, i) => keep[i]);
}

function dot(c: XYy, size: number, p: Pen): XYy[] {
  const h = size / 2;
  const w = (i: number) => 1 + p.shakeBy * 1.5 * p.shake(0, i * 40 + c[1]);
  if (p.dot === 'square') return ([[-1, 1], [1, 1], [1, -1], [-1, -1]] as XYy[]).map(([x, y], i) => [c[0] + x * h * w(i), c[1] + y * h * w(i + 5)]);
  if (p.dot === 'diamond') return ([[-0.62, 0.98], [1.08, 0.36], [0.62, -0.98], [-1.08, -0.36]] as XYy[]).map(([x, y], i) => [c[0] + x * h * w(i), c[1] + y * h * w(i + 5)]);
  const dab = p.dot === 'dab';
  return Array.from({ length: 16 }, (_, i) => {
    const a = (-i / 16) * 2 * Math.PI;
    // a brush set down and lifted leaves a leaning drop
    const r = h * (dab ? 1 + 0.16 * Math.cos(2 * (a - 0.7)) : 1) * w(i / 6);
    return [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r];
  });
}

function comma(c: XYy, size: number, p: Pen): XYy[] {
  const h = size / 2;
  const at = (q: XYy[]): XYy[] => q.map(([x, y]) => [c[0] + x * h, c[1] + y * h]);
  if (p.dot === 'square') return at([[-0.95, 1], [1, 1], [1, -0.55], [-0.15, -2.7], [-1.05, -2.7], [-0.45, -1], [-0.95, -1]]);
  if (p.dot === 'diamond') return at([[-0.55, 0.98], [0.9, 0.5], [0.98, -0.5], [0.35, -1.7], [-0.75, -2.9], [-0.35, -1.6], [-0.3, -0.7], [-0.95, -0.2]]);
  return at([[-0.95, 0.2], [-0.62, 0.82], [0.05, 1.02], [0.72, 0.74], [1, 0.1], [0.92, -0.7], [0.5, -1.6], [-0.15, -2.35], [-0.85, -2.8], [-0.98, -2.6], [-0.4, -2.0], [-0.05, -1.4], [0.02, -0.86], [-0.5, -0.72], [-0.88, -0.34]]);
}
