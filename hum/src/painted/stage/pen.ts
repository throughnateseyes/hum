/**
 * Where the pen is while a surface is written on, and where the one who holds it stands (Item.follows).
 *
 * The way of the pen over the whole song is worked out once from the letters and their times: along the strokes
 * of a letter in the order a hand makes them, on to the next, a little off the wall between words, back to the
 * start of the next row in a swing. What is asked for is always the mean over a moment of it: a slow letter is
 * followed stroke by stroke, and in fast singing the same mean goes along the word by itself. So nothing jumps,
 * nothing jitters, and a song time always has the same answer.
 */
import type { Glyph, PaintedSet, Surface, XY } from '../format';
import type { LaidLine, Letter, Letters, Writing } from '../letters/types';
import { seenAt, type View } from '../shots';
import { pathBox, pointsOf, readPath, Track } from './path';
import { atPoint } from './reach';
import { downTo, partOf, type Mat, type Node, type Walker } from './tree';

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const smooth = (u: number) => u * u * (3 - 2 * u);

/** `there` 0: at rest .. 1: at the letter */
export interface Pen {
  x: number;
  y: number;
  there: number;
}

/* ───────── the way of the pen ───────── */

/** what is written without lifting the hand: a letter, or a word that isn't written stroke by stroke */
interface Bit {
  from: number;
  to: number;
  /** [how far through it, x, y] */
  way: [number, number, number][];
  word: number;
  small: number;
}

/** s either side that the pen is the mean of */
const CALM = 0.075;
/** a letter slower than the second is followed stroke by stroke, one faster than the first not at all */
const QUICK = [0.1, 0.24];
/** s it takes to go to rest and to come from it */
const REST = 0.9;

const glyphs = new WeakMap<Glyph, [number, number, number][]>();
/** the middle of every stroke of a letter, first to last: [how far through the letter, x, y] */
function strokesIn(g: Glyph): [number, number, number][] {
  let way = glyphs.get(g);
  if (way) return way;
  glyphs.set(g, (way = []));
  const strokes = g.shapes.flatMap((s) => {
    const p = s.cut ? null : readPath(s.d);
    const b = s.cut ? null : pathBox(s.d);
    return p && b ? [{ d: s.d, runs: pointsOf(p.segs, 6), effort: 12 + Math.sqrt(b[2] * b[3]) }] : [];
  });
  // (the painter gives each stroke its time in the same way, so brush and paint are at the same one)
  const all = strokes.reduce((n, s) => n + s.effort, 0) || 1;
  let spent = 0;
  for (const s of strokes) {
    // an outline goes up one side of its stroke and comes back on the other: between the two is the way of the brush
    const round = new Track(s.d);
    for (const u of [0.06, 0.3, 0.53, 0.76, 0.94]) {
      const a = round.at(u / 2);
      const b = round.at(1 - u / 2);
      // the paint is down in the first part of a stroke's time; then the hand goes over to the next
      way.push([(spent + s.effort * u * 0.7) / all, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
    }
    spent += s.effort;
  }
  return way;
}

function bitsOf(l: LaidLine, s: Surface, letters: Letters): Bit[] {
  const mid = letters.hand.case === 'caps' ? -50 : -letters.x / 2;
  const list = l.letters.flatMap((k) => {
    const g = letters.glyph(k.ch, k.look);
    return g ? [{ k, g }] : [];
  });
  if (s.arrive === 'written') {
    let done = -Infinity;
    return list.map(({ k, g }, i) => {
      const next = list[i + 1]?.k;
      // (one letter is still drying while the next begins: the brush is between the two)
      const from = list[i - 1]?.k.word === k.word ? Math.max(k.from, done) : k.from;
      const to = Math.max(from + 1e-3, next && next.word === k.word ? Math.min(k.whole, (k.whole + Math.max(k.from, next.from)) / 2) : k.whole);
      done = to;
      const [x0, y0] = atPoint(k.m, [0, mid]);
      const [x1, y1] = atPoint(k.m, [g.wide, mid]);
      const slow = smooth(clamp((k.whole - k.from - QUICK[0]) / (QUICK[1] - QUICK[0]), 0, 1));
      const way = strokesIn(g).map(([u, x, y]): [number, number, number] => {
        const p = atPoint(k.m, [x, y]);
        return [u, x0 + (x1 - x0) * u + (p[0] - x0 - (x1 - x0) * u) * slow, y0 + (y1 - y0) * u + (p[1] - y0 - (y1 - y0) * u) * slow];
      });
      return { from, to, way: way.length ? way : [[0, x0, y0], [1, x1, y1]], word: k.word, small: l.small };
    });
  }
  // a sign that lights up, rain that soaks in: along the word while it comes
  const words = new Map<number, { k: Letter; g: Glyph }[]>();
  for (const x of list) words.set(x.k.word, [...(words.get(x.k.word) ?? []), x]);
  const all = [...words.values()];
  return all.map((w, i) => {
    const from = w[0].k.from;
    const next = all[i + 1]?.[0].k.from ?? Infinity;
    const to = clamp(Math.max(...w.map(({ k }) => k.whole)), from + 0.05, Math.max(from + 0.05, Math.min(next, from + 0.6)));
    return { from, to, way: w.map(({ k, g }, n) => [w.length > 1 ? n / (w.length - 1) : 0, ...atPoint(k.m, [g.wide / 2, mid])]), word: w[0].k.word, small: l.small };
  });
}

/** the pen of one surface, and of the parts made from it, over the whole song */
class Way {
  /** for every place on the way: when, x and y times how much it is there, how much it is there; then what these add up to until then */
  private readonly t: number[] = [];
  private readonly v: number[] = [];
  private readonly sum: number[] = [];
  /** [from, to] of every line */
  readonly lines: [number, number][] = [];

  private put(t: number, x: number, y: number, w: number) {
    const n = this.t.length;
    const at = n ? Math.max(t, this.t[n - 1] + 1e-5) : t;
    const now = [x * w, y * w, w];
    for (let k = 0; k < 3; k++) {
      this.sum.push(n ? this.sum[(n - 1) * 3 + k] + ((this.v[(n - 1) * 3 + k] + now[k]) / 2) * (at - this.t[n - 1]) : 0);
      this.v.push(now[k]);
    }
    this.t.push(at);
  }

  constructor(lines: { l: LaidLine; s: Surface }[], letters: Letters) {
    const all = lines.map(({ l, s }) => bitsOf(l, s, letters)).filter((b) => b.length).sort((a, b) => a[0].from - b[0].from);
    const first = (b: Bit): XY => [b.way[0][1], b.way[0][2]];
    const last = (b: Bit): XY => [b.way[b.way.length - 1][1], b.way[b.way.length - 1][2]];
    let was: Bit | null = null;
    for (const bits of all) {
      const own = bits.map((b) => ({ ...b }));
      // between two words, and most of all between two rows, the hand needs time: it takes it from the end of one and the start of the other
      own.forEach((b, i) => {
        const a = i ? own[i - 1] : was;
        if (!a || (i && a.word === b.word)) return;
        const need = this.need(last(a), first(b), b.small) - (b.from - a.to);
        if (need <= 0) return;
        if (i) a.to -= Math.min(need * 0.65, (a.to - a.from) * 0.5);
        b.from += Math.min(need * 0.35, (b.to - b.from) * 0.4);
      });
      own.forEach((b, i) => {
        if (i) this.over(own[i - 1], b, own[i - 1].word !== b.word);
        else this.between(was, b, first(b));
        for (const [u, x, y] of b.way) this.put(b.from + (b.to - b.from) * u, x, y, 1);
        this.put(b.to, ...last(b), 1);
      });
      was = own[own.length - 1];
      this.lines.push([own[0].from, was.to]);
    }
    if (was) this.rest(last(was), was.to + 0.12, REST, -1);
  }

  /** s from one place to another */
  private need(a: XY, b: XY, small: number) {
    return clamp(0.05 + 0.055 * Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1]) / Math.max(1, small)), 0.06, 0.42);
  }
  /** from one bit to the next, off the wall when it is another word */
  private over(a: Bit, b: Bit, lift: boolean) {
    if (!lift) return;
    const [ax, ay] = [a.way[a.way.length - 1][1], a.way[a.way.length - 1][2]];
    const [, bx, by] = b.way[0];
    const far = Math.hypot(bx - ax, by - ay);
    const time = Math.min(b.from - a.to, this.need([ax, ay], [bx, by], b.small) * 2.2);
    const up = Math.min(b.small * 0.45, far * 0.25);
    for (let k = 1; k < 8; k++) {
      const u = k / 8;
      this.put(a.to + time * u, ax + (bx - ax) * smooth(u), ay + (by - ay) * smooth(u) - Math.sin(Math.PI * u) * up, 1);
    }
    // there before it is time: it waits just off the wall
    if (b.from - a.to > time + 0.05) this.put(a.to + time, bx, by - up * 0.2, 1);
  }
  private rest([x, y]: XY, from: number, time: number, way: 1 | -1) {
    for (let k = 0; k <= 8; k++) this.put(from + (time * k) / 8, x, y, smooth(way > 0 ? k / 8 : 1 - k / 8));
  }
  private between(a: Bit | null, b: Bit, to: XY) {
    const gap = a ? b.from - a.to : Infinity;
    // too soon to put the arm down: it goes straight on to the next line
    if (a && gap < 1.5) return this.over(a, b, true);
    if (a) this.rest([a.way[a.way.length - 1][1], a.way[a.way.length - 1][2]], a.to + 0.12, Math.min(REST, gap * 0.45), -1);
    const come = Math.min(REST, gap * 0.45);
    this.rest(to, b.from - 0.04 - come, come, 1);
  }

  /** what the way adds up to until `t` */
  private until(t: number, k: number): number {
    const { v, sum } = this;
    const n = this.t.length;
    if (!n || t <= this.t[0]) return 0;
    let lo = 0;
    let hi = n;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (this.t[m] <= t) lo = m;
      else hi = m;
    }
    if (lo === n - 1) return sum[lo * 3 + k];
    const d = t - this.t[lo];
    const f = d / (this.t[lo + 1] - this.t[lo]);
    const a = v[lo * 3 + k];
    return sum[lo * 3 + k] + d * (a + ((v[lo * 3 + 3 + k] - a) * f) / 2);
  }
  at(t: number): Pen | null {
    const mean = (k: number) => (this.until(t + CALM, k) - this.until(t - CALM, k)) / (2 * CALM);
    const there = mean(2);
    return there > 1e-3 ? { x: mean(0) / there, y: mean(1) / there, there: Math.min(1, there) } : null;
  }
}

/* ───────── where the one who writes stands ───────── */

/** times a second a place to stand is looked for */
const RATE = 20;

/**
 * Somebody who writes along a wall stays where they are as long as the arm reaches, and then takes a step or two.
 * They go along the surface as its picture does: smaller toward the point its edges run to.
 */
class Stand {
  /** how far along the page the item's `tip` has gone from where it rests, and the way walked until then */
  private readonly by: Float32Array;
  private readonly way: Float32Array;
  private readonly start: number;
  private readonly tip: XY;
  /** the point the edges run to, or null: they run side by side, this steep */
  private readonly gone: XY | null;
  private readonly slope: number;
  private readonly reach: number;

  constructor(pen: Way, s: Surface, tall: boolean, body: Node, arm: Node) {
    const q = (tall && s.tall) || s.quad;
    const [ax, ay] = [q[1][0] - q[0][0], q[1][1] - q[0][1]];
    const [bx, by] = [q[2][0] - q[3][0], q[2][1] - q[3][1]];
    const cross = ax * by - ay * bx;
    this.slope = clamp((ay + by) / (Math.abs(ax + bx) < 1 ? 1 : ax + bx), -1, 1);
    const u = cross ? ((q[3][0] - q[0][0]) * by - (q[3][1] - q[0][1]) * bx) / cross : Infinity;
    const gone: XY = [q[0][0] + ax * u, q[0][1] + ay * u];
    this.tip = atPoint(body.rest, body.item.follows!.tip);
    const [tx] = this.tip;
    this.gone = Math.abs(u) < 25 && Math.abs(gone[0] - tx) > 200 ? gone : null;

    const { shoulder, long, near } = armOf(arm);
    const reach = (this.reach = long * 0.93);
    const [sx, sy] = shoulder;
    const side = tx < sx ? -1 : 1;
    const t0 = (pen.lines[0]?.[0] ?? 0) - 12;
    const n = Math.max(2, Math.ceil(((pen.lines[pen.lines.length - 1]?.[1] ?? 0) + 14 - t0) * RATE));
    this.start = t0;
    const by1 = new Float32Array(n);
    const most1 = new Float32Array(n).fill(NaN);
    let now = 0;
    let line = 0;
    /** how near to them the brush can be, of its way along */
    const nearest = (py: number) => Math.max(long * 0.16, Math.sqrt(Math.max(0, near ** 2 - (py - sy) ** 2)));
    /** as far as they may go toward the brush, and past it: who stands ahead of the writing reaches across over their head */
    const across = (p: Pen, py: number) => {
      const over = side < 0 ? Math.max(0, sy - py - near) : 0;
      return this.along(p, sx + side * (nearest(py) - Math.min(over * 1.6, nearest(py) + reach * 0.5)));
    };
    for (let i = 0; i < n; i++) {
      const t = t0 + i / RATE;
      while (line < pen.lines.length && pen.lines[line][1] < t) line++;
      const next = pen.lines[line]?.[0] ?? Infinity;
      const p = t >= next - 0.45 ? pen.at(t) : null;
      if (p) {
        // the pen as they see it from where they stand
        const [px, py] = this.back([p.x, p.y], now);
        const wide = Math.sqrt(Math.max(reach ** 2 - (py - sy) ** 2, (reach * 0.35) ** 2));
        const off = (px - sx) * side;
        // too far: to where it is as far off as they like it
        const far = Math.min(Math.abs(tx - sx), wide * 0.97);
        const least = nearest(py);
        const soon = pen.at(t + 0.4);
        // (when the writing goes away from them they get ahead of it as far as the arm bends)
        if (off > wide) now = this.along(p, sx + side * (soon && (soon.x - p.x) * side > long * 0.1 ? Math.min(far, least + long * 0.14) : far));
        else if (off < least + long * 0.12) {
          // so near that they'd stand in front of it: a step aside, only as big as the rest of the row asks for
          let end = p;
          for (let k = i + 1; k < i + RATE * 3; k++) {
            const q = pen.at(t0 + k / RATE);
            if (!q || (q.x - end.x) * side > long * 0.12) break;
            if ((q.x - end.x) * side < 0) end = q;
          }
          const [a, b] = [this.along(end, sx + side * (least + long * 0.16)), this.along(p, sx + side * far)];
          now = side < 0 ? Math.min(a, b) : Math.max(a, b);
        }
        most1[i] = across(p, py);
      } else {
        // the line is done: first the arm comes down, then they go
        const q = pen.at(t);
        if (q && q.there > 0.5) most1[i] = across(q, this.back([q.x, q.y], now)[1]);
      }
      if (!p && next - t > 3.2) {
        const last = pen.lines[line - 1]?.[1] ?? -Infinity;
        // nothing to write for a while
        if (t > last + 1) now -= clamp(now, (-long * 1.3) / RATE, (long * 1.3) / RATE);
      }
      by1[i] = now;
    }
    // they are there in time, so they set out before
    const most = (long * 2.6) / RATE;
    for (let i = n - 2; i >= 0; i--) by1[i] = clamp(by1[i], by1[i + 1] - most, by1[i + 1] + most);
    // (no walk starts or stops at once, see below: so they are back at the start of a row that much before)
    const calm = Math.round(RATE * 0.15);
    for (let i = 0; i < n; i++) for (let k = 1; k <= calm && i + k < n; k++) by1[i] = Math.min(by1[i], by1[i + k]);
    // but not over what they are still writing: then they come a little late, and the arm is already on its way
    for (let i = 0; i < n; i++) if (most1[i] === most1[i]) by1[i] = side < 0 ? Math.max(by1[i], most1[i]) : Math.min(by1[i], most1[i]);
    for (let i = 1; i < n; i++) by1[i] = clamp(by1[i], by1[i - 1] - most * 1.7, by1[i - 1] + most * 1.7);
    this.by = by1.map((_, i) => {
      let sum = 0;
      for (let k = -calm; k <= calm; k++) sum += by1[clamp(i + k, 0, n - 1)];
      return sum / (2 * calm + 1);
    });
    this.way = new Float32Array(n);
    for (let i = 1; i < n; i++) this.way[i] = this.way[i - 1] + Math.abs(this.by[i] - this.by[i - 1]) / this.grown(this.by[i]);
  }

  /** how much bigger they are there than at rest */
  private grown(by: number): number {
    return this.gone ? clamp((this.tip[0] + by - this.gone[0]) / (this.tip[0] - this.gone[0]), 0.25, 4) : 1;
  }
  /** a point of the page as it would be if they had stayed at rest */
  private back([x, y]: XY, by: number): XY {
    if (!this.gone) return [x - by, y - by * this.slope];
    const k = this.grown(by);
    return [this.gone[0] + (x - this.gone[0]) / k, this.gone[1] + (y - this.gone[1]) / k];
  }
  /** how far they have to go for the pen to be at `x` as they see it */
  private along(p: Pen, x: number): number {
    if (!this.gone) return p.x - x;
    const k = clamp((p.x - this.gone[0]) / (x - this.gone[0] || 1), 0.25, 4);
    return (k - 1) * (this.tip[0] - this.gone[0]);
  }

  /** what is done to the whole of them, on the page */
  at(t: number): Mat | null {
    const f = clamp((t - this.start) * RATE, 0, this.by.length - 1.001);
    const i = Math.floor(f);
    const mix = (a: Float32Array) => a[i] + (a[i + 1] - a[i]) * (f - i);
    const by = mix(this.by);
    if (Math.abs(by) < 0.05) return null;
    const k = this.grown(by);
    // up and down a little with every step
    const pace = clamp((Math.abs(this.by[i + 1] - this.by[i]) * RATE) / (this.reach * k), 0, 1);
    const step = -Math.abs(Math.sin((Math.PI * mix(this.way)) / (this.reach * 0.42))) * this.reach * 0.035 * k * pace;
    return this.gone ? [k, 0, 0, k, this.gone[0] * (1 - k), this.gone[1] * (1 - k) + step] : [1, 0, 0, 1, by, by * this.slope + step];
  }
}

/** an arm at rest, on the page: how long it is, and how near to its own shoulder it can get */
function armOf(n: Node): { shoulder: XY; long: number; near: number } {
  const { item, rest } = n;
  const shoulder = atPoint(rest, item.pivot ?? [0, 0]);
  const tip = atPoint(rest, item.follows!.tip);
  const j = downTo(n, item.follows!.joint)?.pop();
  const elbow = j ? atPoint(j.rest, j.item.pivot ?? [0, 0]) : shoulder;
  const upper = Math.hypot(elbow[0] - shoulder[0], elbow[1] - shoulder[1]);
  const fore = Math.hypot(tip[0] - elbow[0], tip[1] - elbow[1]);
  const long = Math.max(20, upper + fore);
  return { shoulder, long, near: j ? Math.abs(upper - fore) * 1.05 + long * 0.05 : 0 };
}

/* ───────── all the pens of a set ───────── */

export class Pens {
  private readonly set: PaintedSet;
  private readonly tall: boolean;
  private readonly ways = new Map<string, Way>();
  private readonly stands = new Map<Node, Stand>();

  constructor(set: PaintedSet, writing: Writing, letters: Letters, tall: boolean, only: ReadonlySet<string>) {
    this.set = set;
    this.tall = tall;
    for (const name of only) {
      const on = (set.surfaces ?? []).filter((s) => partOf(s, name));
      const lines = writing.lines.flatMap((l) => on.filter((s) => s.id === l.surface && l.letters.length).map((s) => ({ l, s })));
      if (lines.length) this.ways.set(name, new Way(lines, letters));
    }
  }

  /** the surface something follows by name, or the first part of it when it is gone itself */
  private surface(name: string): Surface | undefined {
    const all = this.set.surfaces ?? [];
    return all.find((s) => s.id === name) ?? all.find((s) => partOf(s, name));
  }

  /** the pen of a surface as it is seen from a thing at depth `z`, on the page (null: nothing is written now) */
  at(surface: string, t: number, view: View, z: number, walker: Walker): Pen | null {
    const p = this.ways.get(surface)?.at(t);
    if (!p) return null;
    const layer = this.set.layers.find((l) => l.id === this.surface(surface)?.layer);
    if (!layer) return p;
    let [x, y] = atPoint(walker.layer(layer).m, [p.x, p.y]);
    if (layer.z !== z) {
      // another depth: the point there that the lens has over the letter
      const a = seenAt(view, layer.z);
      const b = seenAt(view, z);
      x = b.x + ((x - a.x) * b.hh) / a.hh;
      y = b.y + ((y - a.y) * b.hh) / a.hh;
    }
    return { x, y, there: p.there };
  }

  /** where the one who carries the arm that writes has gone (null: they stand where they rest) */
  stand(body: Node, arm: Node, t: number): Mat | null {
    const id = body.item.follows!.surface;
    const way = this.ways.get(id);
    if (!way) return null;
    let s = this.stands.get(body);
    if (!s) this.stands.set(body, (s = new Stand(way, this.surface(id)!, this.tall, body, arm)));
    return s.at(t);
  }
}
