/**
 * The hand: where strokes go. Fills are made of strokes that run along the form (or one way), start and stop
 * inside the shape, and each carry one colour picked up from the picture underneath; lines press, taper, shake,
 * lift and are gone over again.
 */
import type { LineStyle } from '../format';
import { at, type Field } from './field';
import { clamp, drift, mixLight, type Rand, type RGB } from './mix';
import { resample, type Sub } from './path';

/** ribbons gathered into one buffer. 12 numbers a corner: place, run, hand, paint (see RIBBON_VERT) */
export class Ribbons {
  data = new Float32Array(12 * 4096);
  index = new Uint32Array(6 * 4096);
  corners = 0;
  count = 0;

  private room(points: number) {
    if ((this.corners + points * 2) * 12 > this.data.length) {
      const d = new Float32Array(Math.max(this.data.length * 2, (this.corners + points * 2) * 12));
      d.set(this.data);
      this.data = d;
    }
    if (this.count + points * 6 > this.index.length) {
      const d = new Uint32Array(Math.max(this.index.length * 2, this.count + points * 6));
      d.set(this.index);
      this.index = d;
    }
  }

  /** `wide` is half the width at each point */
  add(pts: number[], wide: (t: number) => number, seed: number, when: (t: number) => number, col: RGB | ((t: number) => RGB), load: (t: number) => number): void {
    const n = pts.length / 2;
    if (n < 2) return;
    this.room(n);
    let len = 0;
    const run = new Float32Array(n);
    for (let i = 1; i < n; i++) {
      len += Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]);
      run[i] = len;
    }
    if (len < 1e-3) return;
    const first = this.corners;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1);
      const b = Math.min(n - 1, i + 1);
      let tx = pts[b * 2] - pts[a * 2];
      let ty = pts[b * 2 + 1] - pts[a * 2 + 1];
      const l = Math.hypot(tx, ty) || 1;
      tx /= l;
      ty /= l;
      const t = run[i] / len;
      const w = wide(t);
      const c = typeof col === 'function' ? col(t) : col;
      // a hair wider than asked, so the edge has room to be soft
      const e = 1.25;
      for (const side of [-e, e]) {
        const o = this.corners++ * 12;
        const d = this.data;
        d[o] = pts[i * 2] - ty * w * side;
        d[o + 1] = pts[i * 2 + 1] + tx * w * side;
        d[o + 2] = run[i];
        d[o + 3] = side;
        d[o + 4] = len;
        d[o + 5] = w;
        d[o + 6] = seed;
        d[o + 7] = when(t);
        d[o + 8] = c[0];
        d[o + 9] = c[1];
        d[o + 10] = c[2];
        d[o + 11] = load(t);
      }
      if (i > 0) {
        const k = first + i * 2;
        this.index.set([k - 2, k - 1, k, k, k - 1, k + 1], this.count);
        this.count += 6;
      }
    }
  }
}

/** how one stroke differs from what it should have been, each -0.5..0.5 */
export interface Jitter {
  along: number;
  nx: number;
  ny: number;
  light: number;
  warm: number;
}

export interface DabOptions {
  length: number;
  width: number;
  /** radians */
  angle: number;
  /** 0: all one way .. 1: along the form */
  follow: number;
  /** how many strokes deep everywhere */
  layers: number;
  /** 0..1: how unlike each other they are */
  loose: number;
  /** a straight, even hand (crayon, pencil, marker) instead of loose dabs */
  rows: boolean;
  /** may start this far outside the edge, page units */
  over: number;
  /** the picture they pick their colour from, and how this stroke gets it a little wrong */
  tone: (x: number, y: number, j: Jitter) => { col: RGB; press: number };
  load: [number, number];
  start: number;
  span: number;
}

const MOST = 5200;

/** the way the brush runs at a point */
function way(f: Field, x: number, y: number, o: DabOptions): number {
  if (o.follow <= 0) return o.angle;
  const ax = at(f, f.ax, x, y);
  const ay = at(f, f.ay, x, y);
  // where the form says little (the middle of something wide) the hand keeps its own angle
  const base = 0.03 * (2 - o.follow);
  const c = ax + Math.cos(o.angle * 2) * base;
  const s = ay + Math.sin(o.angle * 2) * base;
  const formed = Math.atan2(s, c) / 2;
  if (o.follow >= 1) return formed;
  return Math.atan2(Math.sin(o.angle * 2) * (1 - o.follow) + Math.sin(formed * 2) * o.follow, Math.cos(o.angle * 2) * (1 - o.follow) + Math.cos(formed * 2) * o.follow) / 2;
}

/** fill a shape with strokes */
export function dabs(out: Ribbons, f: Field, rand: Rand, o: DabOptions): void {
  let { length, width } = o;
  const each = length * width * (o.rows ? 0.9 : 0.42);
  const need = (f.area * o.layers) / each;
  if (need > MOST) {
    // too many to be worth it: a bigger brush
    const k = Math.sqrt(need / MOST);
    length *= k;
    width *= k;
  }
  const half = width / 2;
  const inside = Math.min(half * 0.55, f.deep * 0.55) - o.over;
  const list: { pts: number[]; key: number; w: number; seed: number; col: [RGB, RGB, RGB]; load: number }[] = [];
  const dir = [Math.cos(o.angle), Math.sin(o.angle)];
  const shake = drift(rand);

  const walk = (x: number, y: number, len: number, key: number, w: number) => {
    const steps = Math.max(2, Math.min(14, Math.ceil(len / Math.max(width * 0.5, 3))));
    const step = len / steps;
    const go = (sign: number, n: number) => {
      const pts: number[] = [];
      let px = x;
      let py = y;
      let a = way(f, x, y, o) + (sign < 0 ? Math.PI : 0) + (rand() - 0.5) * 0.35 * o.loose;
      const curl = (rand() - 0.5) * 0.22 * o.loose * (o.rows ? 0.4 : 1);
      for (let i = 0; i < n; i++) {
        let b = way(f, px, py, o);
        while (b - a > Math.PI / 2) b -= Math.PI;
        while (a - b > Math.PI / 2) b += Math.PI;
        a += (b - a) * 0.6 + curl;
        px += Math.cos(a) * step;
        py += Math.sin(a) * step;
        if (at(f, f.dist, px, py) < Math.min(inside, half * 0.2) - o.over * rand()) break;
        pts.push(px, py);
      }
      return pts;
    };
    const back = go(-1, Math.floor(steps / 2));
    const fore = go(1, steps - Math.floor(steps / 2));
    const pts: number[] = [];
    for (let i = back.length - 2; i >= 0; i -= 2) pts.push(back[i], back[i + 1]);
    pts.push(x, y, ...fore);
    if (pts.length < 4) {
      // a dab too short to travel: press the brush down where it stands
      const a = way(f, x, y, o);
      const r = Math.min(half, f.deep);
      pts.length = 0;
      pts.push(x - Math.cos(a) * r, y - Math.sin(a) * r, x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    // half of them are pulled the other way
    if (!o.rows && rand() < 0.35) {
      const q: number[] = [];
      for (let i = pts.length - 2; i >= 0; i -= 2) q.push(pts[i], pts[i + 1]);
      pts.splice(0, pts.length, ...q);
    }
    const mid = Math.floor(pts.length / 4) * 2;
    const j: Jitter = { along: rand() - 0.5, nx: rand() - 0.5, ny: rand() - 0.5, light: rand() - 0.5, warm: rand() - 0.5 };
    const t = o.tone(pts[mid], pts[mid + 1], j);
    // mostly the one colour it was loaded with, turning a little with the form it passes over
    const a = mixLight(t.col, o.tone(pts[0], pts[1], j).col, 0.5);
    const b = mixLight(t.col, o.tone(pts[pts.length - 2], pts[pts.length - 1], j).col, 0.5);
    list.push({ pts, key, w, seed: rand(), col: [a, t.col, b], load: clamp(o.load[0] + (o.load[1] - o.load[0]) * rand()) * t.press });
  };

  if (o.rows) {
    // side by side across the shape, as one colours in: each row broken where the hand is moved along
    const [bx, by, bw, bh] = f.box;
    const cx = bx + bw / 2;
    const cy = by + bh / 2;
    const reach = Math.hypot(bw, bh) / 2;
    const gap = (width * 0.86) / Math.max(0.3, o.layers);
    let row = 0;
    for (let r = -reach; r < reach; r += gap * (0.8 + 0.4 * rand())) {
      row++;
      for (let q = -reach - rand() * length; q < reach; ) {
        const l = length * (0.6 + 0.8 * rand());
        const mid = q + l / 2;
        const lean = shake(row * 0.13 + 7) * 2 * o.loose * width;
        const x = cx + dir[0] * mid - dir[1] * (r + lean);
        const y = cy + dir[1] * mid + dir[0] * (r + lean);
        // a stroke is kept if any of it is over the shape: walk to the nearest bit that is
        for (const back of [0, -0.3, 0.3]) {
          const sx = x + dir[0] * l * back;
          const sy = y + dir[1] * l * back;
          if (at(f, f.dist, sx, sy) > inside) {
            walk(sx, sy, l, (r + reach) / (2 * reach) + 0.03 * rand(), half * (0.85 + 0.3 * rand()));
            break;
          }
        }
        q += l * (0.94 - 0.1 * o.loose * rand());
      }
    }
  } else {
    // anywhere not yet covered, until everywhere is
    const cover = new Uint8Array(f.w * f.h);
    const cells: number[] = [];
    for (let i = 0; i < f.dist.length; i++) if (f.dist[i] > inside) cells.push(i);
    const tries = Math.min(cells.length * 2, Math.ceil(need * 6) + 40);
    const deepEnough = Math.max(1, Math.round(o.layers));
    const mark = Math.max(0.3, (width * 0.36) / f.cell);
    for (let k = 0; k < tries && list.length < MOST; k++) {
      const c = cells[Math.floor(rand() * cells.length)];
      if (c === undefined) break;
      const jx = (c % f.w) + rand();
      const jy = Math.floor(c / f.w) + rand();
      if (cover[c] >= deepEnough) continue;
      const x = f.box[0] + (jx / f.w) * f.box[2];
      const y = f.box[1] + (jy / f.h) * f.box[3];
      const len = length * (0.5 + rand() + 0.6 * rand() * rand());
      const key = (jx / f.w) * 0.3 + (jy / f.h) * 0.5 + rand() * 0.45;
      walk(x, y, len, key, half * (0.75 + 0.5 * rand()));
      const s = list[list.length - 1].pts;
      for (let i = 0; i < s.length; i += 2) {
        const gx = ((s[i] - f.box[0]) / f.box[2]) * f.w;
        const gy = ((s[i + 1] - f.box[1]) / f.box[3]) * f.h;
        for (let yy = Math.floor(gy - mark); yy <= gy + mark; yy++)
          for (let xx = Math.floor(gx - mark); xx <= gx + mark; xx++) if (xx >= 0 && yy >= 0 && xx < f.w && yy < f.h && cover[yy * f.w + xx] < 250) cover[yy * f.w + xx]++;
      }
    }
  }
  list.sort((a, b) => a.key - b.key);
  list.forEach((s, i) => {
    const t0 = o.start + (o.span * i) / list.length;
    const dt = o.span / Math.max(6, list.length);
    out.add(
      s.pts,
      o.rows ? () => s.w : (t) => s.w * (0.82 + 0.18 * Math.sin(Math.PI * Math.min(1, t * 1.4))),
      s.seed,
      (t) => t0 + dt * t,
      (t) => (t < 0.5 ? mixLight(s.col[0], s.col[1], t * 2) : mixLight(s.col[1], s.col[2], t * 2 - 1)),
      () => s.load,
    );
  });
}

export interface LineOptions {
  style: LineStyle;
  weight: number;
  gaps: number;
  col: RGB;
  /** the way to the light, on the page: the far side of a form gets the heavier line */
  light: [number, number];
  /** the thinnest a line may be, page units (under a pixel it only shimmers) */
  least: number;
  start: number;
  span: number;
}

/** a drawn line along the shape's own path */
export function lines(out: Ribbons, subs: Sub[], rand: Rand, o: LineOptions): void {
  const { style } = o;
  const wide = Math.max(0.15, style.width * o.weight);
  const step = clamp(wide * 0.8, 1.2, 6);
  const pieces: Sub[] = [];
  for (const s of subs) pieces.push(...resample(s, step));
  let total = 0;
  const lens = pieces.map((p) => {
    const l = (p.pts.length / 2 - 1) * step;
    total += l;
    return l;
  });
  let done = 0;
  const passes = 1 + (style.again ? (style.again > 0.66 ? 2 : 1) : 0);
  pieces.forEach((piece, k) => {
    const len = lens[k];
    for (let pass = 0; pass < passes; pass++) {
      if (pass > 0 && rand() > (style.again ?? 0) * 1.3) continue;
      const wob = drift(rand);
      const wob2 = drift(rand);
      const press = drift(rand);
      const amp = style.wobble * clamp(1.4 + wide * 0.35, 1.2, 5) * clamp(len / 60, 0.15, 1);
      const off = pass === 0 ? 0 : (0.6 + 1.2 * rand()) * (style.again ?? 0) * clamp(wide, 1, 4);
      let src = piece.pts;
      if (piece.closed) {
        // begin somewhere along it and run past the start a little, as a hand does
        const n = src.length / 2 - 1;
        const from = Math.floor(rand() * n);
        const more = Math.min(n - 1, Math.ceil((wide * (1.5 + 3 * style.taper)) / step) + 1);
        const q: number[] = [];
        for (let i = 0; i <= n + more; i++) {
          const j = (from + i) % n;
          q.push(src[j * 2], src[j * 2 + 1]);
        }
        src = q;
      }
      const n = src.length / 2;
      const pts: number[] = [];
      const thick: number[] = [];
      for (let i = 0; i < n; i++) {
        const a = Math.max(0, i - 1);
        const b = Math.min(n - 1, i + 1);
        let tx = src[b * 2] - src[a * 2];
        let ty = src[b * 2 + 1] - src[a * 2 + 1];
        const l = Math.hypot(tx, ty) || 1;
        tx /= l;
        ty /= l;
        const s = i * step;
        // the ends stay where they were put, so joins hold
        const free = Math.min(1, Math.min(i, n - 1 - i) / 4);
        const w = (wob(s / 38) * 0.7 + wob2(s / 11) * 0.3) * amp * free + off * (0.4 + 0.6 * free) * (wob2(s / 90 + 9) + 0.4);
        pts.push(src[i * 2] - ty * w, src[i * 2 + 1] + tx * w);
        // a line is heavier where it runs down and across the light, thinner where the light falls on it
        const across = Math.abs(-ty * o.light[0] + tx * o.light[1]);
        thick.push((0.80 + 0.32 * press(s / 55 + 3)) * (0.84 + 0.3 * (1 - across)));
      }
      // lifting the pen: runs of line with holes between
      const runs: [number, number][] = [];
      if (o.gaps > 0.01 && n > 8) {
        let i = 0;
        const run = clamp(len / 4, 14, 90) / step;
        while (i < n - 1) {
          const on = Math.max(3, run * (0.5 + rand()) * (1.15 - o.gaps * 0.8));
          runs.push([i, Math.min(n - 1, Math.round(i + on))]);
          i = Math.round(i + on + Math.max(2, run * o.gaps * (0.4 + 0.9 * rand())));
        }
      } else runs.push([0, n - 1]);
      for (const [a, b] of runs) {
        if (b - a < 1) continue;
        const p = pts.slice(a * 2, b * 2 + 2);
        const m = b - a;
        const l = m * step;
        const tail = clamp((wide * (2 + 5 * style.taper) + l * 0.3 * style.taper) / l, 0, 0.5);
        const w0 = 0.35 + 0.65 * (1 - style.taper);
        const half = (t: number) => {
          const e = clamp(Math.min(t, 1 - t) / Math.max(tail, 1e-3));
          const taper = 1 - style.taper * (1 - e * (2 - e)) * (0.55 + 0.45 * (1 - w0));
          const i = a + Math.round(t * m);
          return Math.max(o.least, (wide / 2) * thick[Math.min(thick.length - 1, i)] * taper * (pass ? 0.8 : 1));
        };
        const faint = clamp(wide / 2 / o.least, 0.35, 1);
        const t0 = o.start + (o.span * (done + a * step)) / (total || 1);
        const dt = (o.span * l) / (total || 1);
        out.add(p, half, rand(), (t) => Math.min(1, t0 + dt * t), o.col, (t) => clamp((0.86 + 0.14 * press(t * 5 + 20)) * faint * (pass ? 0.85 : 1)));
      }
    }
    done += len;
  });
}

/** hatching that bends round the form, darker where it turns away. `dark` 0..1 is asked at every step */
export function hatch(
  out: Ribbons,
  f: Field,
  rand: Rand,
  o: { angle: number; gap: number; width: number; least: number; col: RGB; from: number; dark: (x: number, y: number) => number; dots?: boolean; start: number; span: number },
): void {
  const [bx, by, bw, bh] = f.box;
  const cx = bx + bw / 2;
  const cy = by + bh / 2;
  const reach = Math.hypot(bw, bh) / 2;
  const c = Math.cos(o.angle);
  const s = Math.sin(o.angle);
  const gap = Math.max(o.gap, reach / 260);
  const when = (r: number) => o.start + o.span * clamp((r + reach) / (2 * reach));
  if (o.dots) {
    for (let y = by; y < by + bh; y += gap)
      for (let x = bx; x < bx + bw; x += gap) {
        const px = x + (rand() - 0.5) * gap * 1.1;
        const py = y + (rand() - 0.5) * gap * 1.1;
        const d = at(f, f.dist, px, py) > gap * 0.2 ? o.dark(px, py) : 0;
        if (rand() > d * 1.15) continue;
        const r = Math.max(o.least, o.width * (0.35 + 0.45 * rand() + 0.3 * d));
        out.add([px - r * 0.8, py, px + r * 0.8, py + r * 0.3], () => r, rand(), () => when(py - cy), o.col, () => 1);
      }
    return;
  }
  const step = Math.max(3, gap * 0.7);
  const wob = drift(rand);
  const lift = f.deep * 0.35;
  for (let r = -reach; r < reach; r += gap * (0.8 + 0.4 * rand())) {
    let pts: number[] = [];
    let press: number[] = [];
    const limit = o.from + (rand() - 0.5) * 0.22;
    const end = () => {
      if (pts.length >= 6) {
        const w = press;
        out.add(
          pts,
          (t) => Math.max(o.least, o.width * 0.5 * (0.45 + 0.75 * w[Math.min(w.length - 1, Math.round(t * (w.length - 1)))]) * (1 - 0.55 * Math.abs(t * 2 - 1) ** 4)),
          rand(),
          () => when(r),
          o.col,
          () => 0.92,
        );
      }
      pts = [];
      press = [];
    };
    for (let q = -reach + rand() * step; q < reach; q += step) {
      let x = cx + c * q - s * r;
      let y = cy + s * q + c * r;
      if (x < bx || y < by || x > bx + bw || y > by + bh) {
        end();
        continue;
      }
      // bowed over the form's height, like a string round a jar
      const h = at(f, f.high, x, y);
      const bow = (h - 0.5) * lift + wob(q / 60 + r * 0.02) * gap * 0.22;
      x -= -s * bow;
      y -= c * bow;
      const d = at(f, f.dist, x, y) > 0 ? o.dark(x, y) : 0;
      if (d > limit) {
        pts.push(x, y);
        press.push(d);
      } else end();
    }
    end();
  }
}
