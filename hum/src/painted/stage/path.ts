/**
 * SVG path data, read strictly. What Claude writes is text from outside: here it becomes a short list of
 * absolute commands with finite, bounded numbers, and is written out again from those, so nothing of the
 * original text travels on. H V S T and every relative command are resolved to M L C Q A Z.
 */
import type { Box, XY } from '../format';

export type Seg =
  | ['M', number, number]
  | ['L', number, number]
  | ['C', number, number, number, number, number, number]
  | ['Q', number, number, number, number]
  | ['A', number, number, number, number, number, number, number]
  | ['Z'];

const ARGS: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
const NUM = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d{1,2})?/;
/** no drawing needs a point farther out than this */
const FAR = 20000;

/** null when nothing can be drawn from it. `cut`: it broke off at something that isn't path data, and what came before is kept */
export function readPath(d: string): { segs: Seg[]; cut: boolean } | null {
  const segs: Seg[] = [];
  let i = 0;
  let cut = false;
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  // the last control point, for S and T
  let kx = 0;
  let ky = 0;
  let kind = '';
  const skip = () => {
    while (i < d.length && /[\s,]/.test(d[i])) i++;
  };
  const read = (flag: boolean): number | null => {
    skip();
    if (flag) {
      const c = d[i];
      if (c !== '0' && c !== '1') return null;
      i++;
      return c === '1' ? 1 : 0;
    }
    const m = NUM.exec(d.slice(i, i + 32));
    if (!m) return null;
    i += m[0].length;
    const v = Number(m[0]);
    return Number.isFinite(v) ? Math.max(-FAR, Math.min(FAR, v)) : null;
  };
  let cmd = '';
  while (i < d.length) {
    skip();
    if (i >= d.length) break;
    const c = d[i];
    if (/[a-z]/i.test(c) && Object.hasOwn(ARGS, c.toLowerCase())) {
      cmd = c;
      i++;
    } else if (!cmd || cmd.toLowerCase() === 'z') {
      cut = true;
      break;
    }
    const low = cmd.toLowerCase();
    if (!segs.length && low !== 'm') {
      cut = true;
      break;
    }
    const rel = cmd === low;
    const a: number[] = [];
    let bad = false;
    for (let k = 0; k < ARGS[low]; k++) {
      const v = read(low === 'a' && (k === 3 || k === 4));
      if (v === null) {
        bad = true;
        break;
      }
      a.push(v);
    }
    if (bad) {
      cut = true;
      break;
    }
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    switch (low) {
      case 'm':
        x = a[0] + ox;
        y = a[1] + oy;
        sx = x;
        sy = y;
        segs.push(['M', x, y]);
        // more pairs after an M are lines
        cmd = rel ? 'l' : 'L';
        break;
      case 'l':
        x = a[0] + ox;
        y = a[1] + oy;
        segs.push(['L', x, y]);
        break;
      case 'h':
        x = a[0] + ox;
        segs.push(['L', x, y]);
        break;
      case 'v':
        y = a[0] + oy;
        segs.push(['L', x, y]);
        break;
      case 'c':
      case 's': {
        const s = low === 's';
        const c1x = s ? (kind === 'c' ? 2 * x - kx : x) : a[0] + ox;
        const c1y = s ? (kind === 'c' ? 2 * y - ky : y) : a[1] + oy;
        const j = s ? 0 : 2;
        kx = a[j] + ox;
        ky = a[j + 1] + oy;
        x = a[j + 2] + ox;
        y = a[j + 3] + oy;
        segs.push(['C', c1x, c1y, kx, ky, x, y]);
        break;
      }
      case 'q':
      case 't': {
        if (low === 'q') {
          kx = a[0] + ox;
          ky = a[1] + oy;
        } else {
          kx = kind === 'q' ? 2 * x - kx : x;
          ky = kind === 'q' ? 2 * y - ky : y;
        }
        const j = low === 'q' ? 2 : 0;
        x = a[j] + ox;
        y = a[j + 1] + oy;
        segs.push(['Q', kx, ky, x, y]);
        break;
      }
      case 'a':
        x = a[5] + ox;
        y = a[6] + oy;
        if (a[0] === 0 || a[1] === 0) segs.push(['L', x, y]);
        else segs.push(['A', Math.abs(a[0]), Math.abs(a[1]), a[2], a[3], a[4], x, y]);
        break;
      case 'z':
        x = sx;
        y = sy;
        segs.push(['Z']);
        break;
    }
    kind = low === 'c' || low === 's' ? 'c' : low === 'q' || low === 't' ? 'q' : low;
  }
  return segs.length > 1 ? { segs, cut } : null;
}

const r1 = (v: number) => String(Math.round(v * 10) / 10);
export function writePath(segs: Seg[]): string {
  let out = '';
  for (const s of segs) {
    if (s[0] === 'A') out += `A${r1(s[1])} ${r1(s[2])} ${r1(s[3])} ${s[4]} ${s[5]} ${r1(s[6])} ${r1(s[7])}`;
    else out += s[0] + s.slice(1).map((v) => r1(v as number)).join(' ');
  }
  return out;
}

/** a path as runs of points, close enough together for bounds and for travelling along */
export function pointsOf(segs: Seg[], steps = 12): XY[][] {
  const runs: XY[][] = [];
  let run: XY[] = [];
  let x = 0;
  let y = 0;
  const to = (px: number, py: number) => run.push([(x = px), (y = py)]);
  for (const s of segs) {
    if (s[0] === 'M') {
      run = [];
      runs.push(run);
      to(s[1], s[2]);
    } else if (s[0] === 'L') to(s[1], s[2]);
    else if (s[0] === 'Z') {
      if (run.length) {
        const [fx, fy] = run[0];
        to(fx, fy);
        run = [[fx, fy]];
        runs.push(run);
      }
    } else if (s[0] === 'C') {
      const [, ax, ay, bx, by, ex, ey] = s;
      const x0 = x;
      const y0 = y;
      for (let k = 1; k <= steps; k++) {
        const t = k / steps;
        const u = 1 - t;
        to(u * u * u * x0 + 3 * u * u * t * ax + 3 * u * t * t * bx + t * t * t * ex, u * u * u * y0 + 3 * u * u * t * ay + 3 * u * t * t * by + t * t * t * ey);
      }
    } else if (s[0] === 'Q') {
      const [, ax, ay, ex, ey] = s;
      const x0 = x;
      const y0 = y;
      for (let k = 1; k <= steps; k++) {
        const t = k / steps;
        const u = 1 - t;
        to(u * u * x0 + 2 * u * t * ax + t * t * ex, u * u * y0 + 2 * u * t * ay + t * t * ey);
      }
    } else {
      const [, rx, ry, rot, large, sweep, ex, ey] = s;
      for (const [px, py] of arc(x, y, rx, ry, (rot * Math.PI) / 180, large, sweep, ex, ey, Math.max(8, steps * 2))) to(px, py);
    }
  }
  return runs.filter((r) => r.length > 1);
}

/** points along an SVG arc, the first left out (the spec's own way from end points to centre) */
function arc(x1: number, y1: number, rx: number, ry: number, phi: number, large: number, sweep: number, x2: number, y2: number, n: number): XY[] {
  const c = Math.cos(phi);
  const s = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const px = c * dx + s * dy;
  const py = -s * dx + c * dy;
  const grow = (px * px) / (rx * rx) + (py * py) / (ry * ry);
  if (grow > 1) {
    rx *= Math.sqrt(grow);
    ry *= Math.sqrt(grow);
  }
  const den = rx * rx * py * py + ry * ry * px * px;
  if (!den) return [[x2, y2]];
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - den) / den));
  const cx1 = (k * rx * py) / ry;
  const cy1 = (-k * ry * px) / rx;
  const cx = c * cx1 - s * cy1 + (x1 + x2) / 2;
  const cy = s * cx1 + c * cy1 + (y1 + y2) / 2;
  const a0 = Math.atan2((py - cy1) / ry, (px - cx1) / rx);
  let da = Math.atan2((-py - cy1) / ry, (-px - cx1) / rx) - a0;
  if (sweep && da < 0) da += Math.PI * 2;
  if (!sweep && da > 0) da -= Math.PI * 2;
  const out: XY[] = [];
  for (let i = 1; i <= n; i++) {
    const a = a0 + (da * i) / n;
    const u = rx * Math.cos(a);
    const v = ry * Math.sin(a);
    out.push([c * u - s * v + cx, s * u + c * v + cy]);
  }
  return out;
}

const boxes = new Map<string, Box | null>();
/** what a path covers (its line's width and any bleed not counted). Kept, because the same paths are asked about again and again */
export function pathBox(d: string): Box | null {
  let b = boxes.get(d);
  if (b === undefined) {
    if (boxes.size > 6000) boxes.clear();
    const p = readPath(d);
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const run of p ? pointsOf(p.segs, 8) : [])
      for (const [x, y] of run) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    b = x1 >= x0 ? [x0, y0, x1 - x0, y1 - y0] : null;
    boxes.set(d, b);
  }
  return b;
}

/** a path to travel: the point 0..1 along its length */
export class Track {
  private pts: XY[];
  private len: number[] = [0];
  constructor(d: string) {
    const p = readPath(d);
    const parts = p ? pointsOf(p.segs, 24) : [];
    this.pts = parts.flat();
    if (!this.pts.length) this.pts = [[0, 0]];
    // from the end of one line to the start of the next is no way at all: nothing is ever between them
    const starts = new Set<number>();
    let n = 0;
    for (const q of parts) {
      starts.add(n);
      n += q.length;
    }
    for (let i = 1; i < this.pts.length; i++) this.len.push(this.len[i - 1] + (starts.has(i) ? 0 : Math.hypot(this.pts[i][0] - this.pts[i - 1][0], this.pts[i][1] - this.pts[i - 1][1])));
  }
  at(u: number): XY {
    const all = this.len[this.len.length - 1];
    const want = Math.max(0, Math.min(1, u)) * all;
    let lo = 0;
    let hi = this.len.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (this.len[m] <= want) lo = m;
      else hi = m;
    }
    const a = this.pts[lo];
    const b = this.pts[hi];
    const span = this.len[hi] - this.len[lo];
    const f = span > 0 ? (want - this.len[lo]) / span : 0;
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  }
}
