/**
 * A drawn layer as a tree that can be asked where everything is at a song time.
 *
 * `growTree` works out once what never changes: the cast put in, copies dealt out, which pictures have to
 * be painted. `Walker` then goes through it for one moment and says, picture by picture in painting order,
 * where it stands, how solid it is and how far it has been drawn. It keeps nothing from one moment to the next.
 */
import { CAST, LIMITS, type Box, type Item, type Move, type PaintedSet, type Shape, type Surface, type XY } from '../format';
import { lasts, signalAt, thereAt, type Ears, type Place } from '../signals';
import { pathBox, Track } from './path';
import type { Pen, Pens } from './pen';
import { atPoint, backTo, bentTo, carried, reached, turned } from './reach';

/** x' = a x + c y + e, y' = b x + d y + f */
export type Mat = [number, number, number, number, number, number];
export const ONE: Mat = [1, 0, 0, 1, 0, 0];
export const times = (m: Mat, n: Mat): Mat => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
export const scaleOf = (m: Mat) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (u: number) => u * u * (3 - 2 * u);

export function hashText(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
export function dice(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** one picture to paint */
export interface Leaf {
  /** its place in the set's list of pictures */
  n: number;
  shapes: Shape[];
  colour?: string;
  seed: number;
  /** what its shapes cover, in its own space (line and bleed not counted) */
  box: Box;
  /** where it stands at rest, for the light it is painted under and for how sharp it has to be */
  rest: Mat;
  /** the most a move or a copy makes it grow */
  grows: number;
  z: number;
  /** where on the page it can be, moves not counted */
  covers: Box;
  /** its own light somewhere in it */
  glows: boolean;
  /** it follows what is written: where that can take it, and how much bigger */
  goes?: { covers: Box; grows: number };
}

export interface Copy {
  x: number;
  y: number;
  size: number;
  turn: number;
  /** which of the node's pictures it shows */
  look: number;
  /** its own luck, 0..1 */
  luck: number;
  /** how far downwind it stands, 0..1, and its turn when things happen one by one */
  wind: number;
  order: number;
}

export interface Node {
  item: Item;
  /** where it stands on the page at rest */
  rest: Mat;
  /** it follows what is written: the middle of where that is, in its own space */
  toward?: XY;
  leaves: Leaf[];
  kids: Node[];
  track: Track | null;
  copies: Copy[] | null;
  /** pictures in it, itself included, and how much of the painting it is */
  size: number;
  weight: number;
}

const own = (item: Item, at: XY, turn = 0, wide = 1, high = 1, lean = 0): Mat => {
  const [px, py] = item.pivot ?? [0, 0];
  const r = (((item.turn ?? 0) + turn) * Math.PI) / 180;
  const s = item.size ?? 1;
  const c = Math.cos(r);
  const n = Math.sin(r);
  const sx = s * wide * (item.flip ? -1 : 1);
  const sy = s * high;
  // what is above the pivot leans to the right
  const a = sx;
  const k = -lean * sy;
  // turn · lean · size
  const m0 = c * a;
  const m1 = n * a;
  const m2 = c * k - n * sy;
  const m3 = n * k + c * sy;
  return [m0, m1, m2, m3, at[0] + px - (m0 * px + m2 * py), at[1] + py - (m1 * px + m3 * py)];
};

export function boxOf(m: Mat, b: Box): Box {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of [[b[0], b[1]], [b[0] + b[2], b[1]], [b[0], b[1] + b[3]], [b[0] + b[2], b[1] + b[3]]]) {
    const u = m[0] * x + m[2] * y + m[4];
    const v = m[1] * x + m[3] * y + m[5];
    x0 = Math.min(x0, u);
    x1 = Math.max(x1, u);
    y0 = Math.min(y0, v);
    y1 = Math.max(y1, v);
  }
  return [x0, y0, x1 - x0, y1 - y0];
}
export const join = (a: Box | null, b: Box): Box => {
  if (!a) return b;
  const x = Math.min(a[0], b[0]);
  const y = Math.min(a[1], b[1]);
  return [x, y, Math.max(a[0] + a[2], b[0] + b[2]) - x, Math.max(a[1] + a[3], b[1] + b[3]) - y];
};

/** where the copies stand. The same item and seed always give the same ones */
function copiesOf(item: Item, looks: number): Copy[] {
  const many = item.many!;
  const n = Math.max(1, Math.min(LIMITS.many, Math.round(many.n)));
  const rnd = dice(hashText(item.id) + (many.seed ?? 0) * 7919);
  const at = item.at ?? [0, 0];
  const out: Copy[] = [];
  const vary = (deep: number) => (1 + (rnd() * 2 - 1) * (many.size ?? 0.15)) * deep;
  if (many.along) {
    const track = new Track(many.along);
    for (let i = 0; i < n; i++) {
      const u = n > 1 ? (i + (many.spread ? (rnd() - 0.5) * 0.4 : 0)) / (n - 1) : 0.5;
      const [x, y] = track.at(u);
      const far = many.spread ?? 0;
      const ox = (rnd() * 2 - 1) * far;
      const oy = (rnd() * 2 - 1) * far;
      out.push({ x: at[0] + x + ox, y: at[1] + y + oy, size: vary(1), turn: (rnd() * 2 - 1) * (many.turn ?? 0), look: 0, luck: rnd(), wind: 0, order: n > 1 ? i / (n - 1) : 0 });
    }
  } else {
    const [bx, by, bw, bh] = many.in ?? [-1600, -500, 3200, 1000];
    const deep = clamp01(many.deep ?? 0);
    const put: XY[] = [];
    for (let i = 0; i < n; i++) {
      // of a few places, the one farthest from the others: scattered by hand, not by dice
      let best: XY = [0.5, 0.5];
      let top = -1;
      for (let k = 0; k < 7; k++) {
        let u = rnd();
        // in a ground seen from above, more of them are far off
        let v = Math.pow(rnd(), 1 + deep);
        if (many.round) {
          const a = u * Math.PI * 2;
          const r = Math.pow(rnd(), 0.8) / 2;
          u = 0.5 + Math.cos(a) * r;
          v = 0.5 + Math.sin(a) * r;
        }
        let near = Infinity;
        for (const p of put) near = Math.min(near, ((p[0] - u) * bw) ** 2 + ((p[1] - v) * bh) ** 2);
        // (in an oval the rim would win every time)
        const score = many.round ? Math.min(near, (bw * bh) / n / 3) + rnd() : near;
        if (score > top) {
          top = score;
          best = [u, v];
        }
      }
      put.push(best);
      const [u, v] = best;
      out.push({ x: at[0] + bx + u * bw, y: at[1] + by + v * bh, size: vary(1 - deep * (1 - v)), turn: (rnd() * 2 - 1) * (many.turn ?? 0), look: 0, luck: rnd(), wind: 0, order: rnd() });
    }
    // the nearer ones over the others
    out.sort((p, q) => p.y - q.y);
  }
  const x0 = Math.min(...out.map((c) => c.x));
  const x1 = Math.max(...out.map((c) => c.x));
  for (const c of out) {
    c.look = Math.floor(rnd() * looks) % Math.max(1, looks);
    c.wind = clamp01(((c.x - x0) / Math.max(1, x1 - x0)) * 0.8 + c.luck * 0.2);
  }
  return out;
}

const growthOf = (moves: Move[] | undefined) => (moves ?? []).reduce((g, m) => ((m.do === 'size' || m.do === 'wide' || m.do === 'high') && m.by > 0 ? g * (1 + m.by) : g), 1);

/** the cast member an item stands for, put in its place */
export function played(item: Item, cast: Record<string, Item>, depth = 0): Item {
  const id = item.id.startsWith(CAST) && !item.shapes?.length && !item.items?.length ? item.id.slice(CAST.length).split(/[:/]/)[0] : '';
  const who = id && Object.hasOwn(cast, id) && depth < 3 ? cast[id] : null;
  if (who) return { ...item, items: [played({ ...who, at: undefined }, cast, depth + 1)] };
  return item.items ? { ...item, items: item.items.map((k) => played(k, cast, depth)) } : item;
}

/** what a tree of items needs painted, added to `leaves` */
export function growTree(items: Item[], z: number, leaves: Leaf[], path: string): Node[] {
  const grow = (item: Item, up: Mat, spots: Mat[], grows: number, name: string): Node => {
    const rest = times(up, own(item, item.at ?? [0, 0]));
    const many = item.many;
    const looks = many?.colours?.length ? Math.min(6, many.colours.length) : many && many.n > 5 ? 2 : 1;
    const copies = many ? copiesOf(item, looks) : null;
    let g = grows * growthOf(item.moves);
    let here = spots.map((s) => times(s, own(item, item.at ?? [0, 0])));
    if (copies) {
      g *= Math.max(...copies.map((c) => c.size));
      const some = copies.length > 40 ? copies.filter((_, i) => i % Math.ceil(copies.length / 40) === 0 || i === copies.length - 1) : copies;
      here = spots.slice(0, 8).flatMap((s) => some.map((c) => times(s, own({ ...item, size: (item.size ?? 1) * c.size }, [c.x, c.y], c.turn))));
    }
    const node: Node = { item, rest, leaves: [], kids: [], track: item.path ? new Track(item.path) : null, copies, size: 0, weight: 0 };
    const shapes = item.shapes ?? [];
    let box: Box | null = null;
    for (const s of shapes) {
      const b = s.cut ? null : pathBox(s.d);
      if (b) box = join(box, b);
    }
    if (box) {
      let covers: Box | null = null;
      for (const m of here) covers = join(covers, boxOf(m, box));
      for (let k = 0; k < looks; k++) {
        const leaf: Leaf = {
          n: leaves.length,
          shapes,
          colour: many?.colours?.length ? many.colours[k] : undefined,
          seed: (hashText(name) + k * 101) % 100000,
          box,
          rest: copies ? here[0] : rest,
          grows: g,
          z,
          covers: covers!,
          glows: shapes.some((s) => (s.glow ?? 0) > 0) || !!item.moves?.some((m) => m.do === 'light'),
        };
        leaves.push(leaf);
        node.leaves.push(leaf);
      }
      node.size = 1;
      node.weight = shapes.length;
    }
    node.kids = (item.items ?? []).map((k) => grow(k, rest, here, g, `${name}/${k.id}`));
    for (const k of node.kids) {
      node.size += k.size;
      node.weight += k.weight;
    }
    return node;
  };
  return items.map((i) => grow(i, ONE, [ONE], 1, `${path}/${i.id}`));
}

/** every picture a set needs, and its trees by layer */
export interface Grown {
  leaves: Leaf[];
  /** by layer, in the set's order (empty for layers that aren't drawn) */
  trees: Node[][];
}
const grown = new WeakMap<PaintedSet, { cast: Record<string, Item>; g: Grown }>();
const NOBODY: Record<string, Item> = {};
/** without a cast: with the one the set was grown with before, if it was */
export function treesOf(set: PaintedSet, cast?: Record<string, Item>): Grown {
  const had = grown.get(set);
  if (had && (!cast || had.cast === cast)) return had.g;
  cast ??= NOBODY;
  const leaves: Leaf[] = [];
  const trees = set.layers.map((l) => {
    if (l.kind === 'drawn') return growTree(l.items.map((i) => played(i, cast)), l.z, leaves, `${set.id}/${l.id}`);
    // (what falls through the air is given its places by the air)
    if (l.kind === 'air') return growTree([played({ ...l.item, at: undefined, many: undefined }, cast)], l.near, leaves, `${set.id}/${l.id}`);
    return [];
  });
  for (const s of set.surfaces ?? []) for (const nodes of trees) for (const n of nodes) goesTo(n, s);
  const g = { leaves, trees };
  grown.set(set, { cast, g });
  return g;
}

/** is this the surface something follows by that name, or a part made from it? (The one rule for it, everywhere) */
export const partOf = (s: Surface, name: string) => s.id === name || s.of === name;

/** the item in `n` (not `n` itself) that writes on this surface with an arm */
export function armIn(n: Node, surface: string): Node | null {
  for (const k of n.kids) {
    const f = k.item.follows;
    if (f?.how === 'touch' && f.surface === surface) return k;
    const in1 = armIn(k, surface);
    if (in1) return in1;
  }
  return null;
}

/** the way down to an item inside another, or null */
export function downTo(n: Node, id: string | undefined): Node[] | null {
  if (!id) return null;
  for (const k of n.kids) {
    if (k.item.id === id) return [k];
    const on = downTo(k, id);
    if (on) return [k, ...on];
  }
  return null;
}

/** the surfaces something in the set follows */
export function followed(nodes: Node[], into = new Set<string>()): Set<string> {
  for (const n of nodes) {
    if (n.item.follows) into.add(n.item.follows.surface);
    followed(n.kids, into);
  }
  return into;
}

/** what follows a surface can be anywhere on it, and is as sharp there as at rest */
function goesTo(n: Node, s: Surface) {
  const { follows } = n.item;
  if (!follows || !partOf(s, follows.surface)) return n.kids.forEach((k) => goesTo(k, s));
  const corners = [...s.quad, ...(s.tall ?? s.quad)];
  const mid: XY = [0, 1].map((k) => corners.reduce((v, p) => v + p[k] / corners.length, 0)) as XY;
  const arm = follows.how === 'carry' ? armIn(n, follows.surface) : null;
  if (follows.how !== 'carry' && (s.id === follows.surface || !n.toward)) n.toward = backTo(n.rest, mid);
  // (to who walks along, it is always where they like to hold the pen)
  if (arm) arm.toward = backTo(arm.rest, atPoint(n.rest, follows.tip));
  let covers: Box | null = null;
  const high = [s.quad, s.tall ?? s.quad].map((q) => {
    for (const [x, y] of q) covers = join(covers, [x, y, 0, 0]);
    return [Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]), Math.hypot(q[2][0] - q[1][0], q[2][1] - q[1][1])];
  });
  // (who walks along a wall that comes toward us grows as it does)
  const grows = arm ? Math.max(1, ...high.map(([a, b]) => Math.max(a, b) / Math.max(1, Math.min(a, b)))) : 1;
  const all = (k: Node) => {
    for (const l of k.leaves) l.goes = { covers: join(l.goes?.covers ?? l.covers, covers!), grows: Math.max(l.goes?.grows ?? 1, Math.min(2.5, grows)) };
    k.kids.forEach(all);
  };
  all(n);
}

/** told picture by picture, in painting order, where everything is */
export interface Sink {
  draw(leaf: Leaf, m: Mat, alpha: number, light: number, drawn: number, luck: number): void;
  /** what comes until `close` fades as one picture */
  open(alpha: number): void;
  close(): void;
}

const COPY: Copy = { x: 0, y: 0, size: 1, turn: 0, look: 0, luck: 0, wind: 0, order: 0 };

export class Walker {
  private readonly ears: Ears;
  private readonly t: number;
  private readonly place: Place;
  private readonly sink: Sink;
  private inGroup = false;
  /** told just before a thing is painted, once a walk (words written behind it). Whoever is never come to is still in here afterwards */
  ahead: Map<Node, () => void> | null = null;
  /** where the pen of a surface is, as seen from the layer that is being walked; and all of them, for who carries one. Null: nothing is written */
  pen: ((surface: string) => Pen | null) | null = null;
  pens: Pens | null = null;
  /** joints bent by what holds them, until they are come to: radians */
  private readonly bent = new Map<Node, number>();

  constructor(ears: Ears, t: number, place: Place, sink: Sink) {
    this.ears = ears;
    this.t = t;
    this.place = place;
    this.sink = sink;
  }

  /** what a list of moves comes to right now */
  private sum(item: { moves?: Move[]; faint?: number }, c: Copy | null) {
    const r = { x: 0, y: 0, turn: 0, wide: 1, high: 1, lean: 0, alpha: item.faint ?? 1, light: 0, drawn: 1, along: -1 };
    for (const m of item.moves ?? []) {
      const id = m.on.of;
      const apart = !c ? 0 : id === 'wind' || id === 'gust' || id === 'sway' ? c.wind : lasts(id) || id === 'here' || id === 'shot' ? c.order : c.luck;
      const v = signalAt(this.ears, m.on, this.t, this.place, apart);
      const by = m.by * v;
      switch (m.do) {
        case 'x':
          r.x += by;
          break;
        case 'y':
          r.y += by;
          break;
        case 'turn':
          r.turn += by;
          break;
        case 'size':
          r.wide *= 1 + by;
          r.high *= 1 + by;
          break;
        case 'wide':
          r.wide *= 1 + by;
          break;
        case 'high':
          r.high *= 1 + by;
          break;
        case 'lean':
          r.lean += by;
          break;
        case 'fade':
          r.alpha += by;
          break;
        case 'light':
          r.light += by;
          break;
        case 'drawn':
          r.drawn *= clamp01(m.by < 0 ? 1 + by : by);
          break;
        case 'along': {
          // round and round, when a clock drives it (a sine would send it back the way it came)
          const u = id === 'clock' && m.on.every ? m.by * (this.t / m.on.every - (m.on.phase ?? 0) - apart) : by;
          r.along = u > 1 || id === 'clock' ? u - Math.floor(u) : Math.max(0, u);
          break;
        }
      }
    }
    r.alpha = clamp01(r.alpha);
    return r;
  }

  /** the same for one of many that aren't items: `order` (0..1) is how far behind the first it follows (a line's letters) */
  apart(moves: Move[], order: number) {
    COPY.luck = COPY.wind = COPY.order = order;
    return this.sum({ moves }, COPY);
  }

  /** a layer's own moves, the parts of them that make sense for a whole layer */
  layer(l: { moves?: Move[]; when?: Item['when'] }) {
    const r = this.sum(l, null);
    let there = 1;
    if (l.when) there = smooth(Math.abs(thereAt(this.ears, l.when, 'fade', this.t, this.place)));
    return { m: own({ id: '' }, [r.x, r.y], r.turn, r.wide, r.high, r.lean), alpha: r.alpha * there, light: r.light, drawn: r.drawn };
  }

  /** `as`: the whole of it is one copy among many (things in the air) */
  walk(nodes: Node[], up: Mat, alpha: number, light: number, drawn: number, as: Copy | null = null) {
    this.seq(nodes, up, alpha, light, drawn, 0, 1, as);
  }

  /** nodes painted one after another while the whole is being drawn */
  private seq(nodes: Node[], up: Mat, alpha: number, light: number, drawn: number, before: number, all: number, c: Copy | null) {
    if (drawn >= 1) {
      for (const n of nodes) this.node(n, up, alpha, light, 1, c);
      return;
    }
    const lap = 0.3;
    let at = before;
    const sum = all > 1 || before ? all : nodes.reduce((s, n) => s + n.weight, 0) || 1;
    for (const n of nodes) {
      const from = (at / sum) * (1 - lap);
      const len = (n.weight / sum) * (1 - lap) + lap;
      at += n.weight;
      this.node(n, up, alpha, light, clamp01((drawn - from) / len), c);
    }
  }

  private node(n: Node, up: Mat, alpha: number, light: number, drawn: number, c: Copy | null) {
    const first = this.ahead?.get(n);
    if (first) {
      this.ahead!.delete(n);
      first();
    }
    if (alpha <= 0.003 || drawn <= 0) return;
    if (n.copies) for (const k of n.copies) this.one(n, up, alpha, light, drawn, k, true);
    else this.one(n, up, alpha, light, drawn, c, false);
  }

  /** where an item is that follows the words, instead of `m`. `off`: how far one of many stands from the middle of them */
  private follow(n: Node, m: Mat, off: XY | null, up: Mat): Mat {
    const { surface, tip, how, joint } = n.item.follows!;
    const arm = how === 'carry' && !off ? armIn(n, surface) : null;
    // somebody with an arm walks along, and the arm does the rest
    if (arm) {
      const gone = this.pens!.stand(n, arm, this.t);
      return gone ? times(gone, m) : m;
    }
    const p = this.pen?.(surface);
    if (!p) return m;
    if (how === 'carry') return carried(m, tip, p, off ? [up[0] * off[0] + up[2] * off[1], up[1] * off[0] + up[3] * off[1]] : [0, 0]);
    const down = how === 'touch' ? downTo(n, joint) : null;
    if (!down) return turned(m, n.item.pivot, reached(m, n.item.pivot, tip, p, n.toward ?? tip));
    // the joint as it is now, with its own moves, and as it rests: that says which way it bends
    let now = ONE;
    let rest = ONE;
    for (const k of down) {
      const r = this.sum(k.item, null);
      const at = k.item.at ?? [0, 0];
      now = times(now, own(k.item, [at[0] + r.x, at[1] + r.y], r.turn, r.wide, r.high, r.lean));
      rest = times(rest, own(k.item, at));
    }
    const k = down[down.length - 1];
    const bend = bentTo(m, n.item.pivot, tip, now, rest, k.item.pivot, p, n.toward ?? tip);
    this.bent.set(k, bend.joint);
    return turned(m, n.item.pivot, bend.whole);
  }

  private one(n: Node, up: Mat, alpha: number, light: number, drawn: number, c: Copy | null, copied: boolean) {
    const item = n.item;
    const r = this.sum(item, c);
    let grow = 1;
    if (item.when) {
      const enter = item.enter ?? 'fade';
      const p = thereAt(this.ears, item.when, enter, this.t, this.place, c ? c.order : 0);
      if (p === 0) return;
      if (p < 0) r.alpha *= smooth(-p);
      else if (enter === 'drawn') r.drawn *= p;
      else if (enter === 'grow') {
        grow = p >= 1 ? 1 : Math.max(0.001, 1 - Math.exp(-6 * p) * Math.cos(p * 8) * (1 - p));
        r.alpha *= clamp01(p * 5);
      } else r.alpha *= smooth(p);
    }
    if (r.alpha <= 0.003) return;
    const at: XY = copied && c ? [c.x, c.y] : r.along >= 0 && n.track ? n.track.at(r.along) : (item.at ?? [0, 0]);
    let own1 = own(item, [at[0] + r.x, at[1] + r.y], r.turn + (copied && c ? c.turn : 0), r.wide * grow, r.high * grow, r.lean);
    if (copied && c && c.size !== 1) {
      const [px, py] = item.pivot ?? [0, 0];
      own1 = times(own1, [c.size, 0, 0, c.size, px * (1 - c.size), py * (1 - c.size)]);
    }
    const by = this.bent.get(n);
    if (by) own1 = turned(own1, item.pivot, by);
    let m = times(up, own1);
    if (item.follows && this.pens) m = this.follow(n, m, copied && c ? [c.x - (item.at?.[0] ?? 0), c.y - (item.at?.[1] ?? 0)] : null, up);
    const d = drawn * r.drawn;
    // a figure fades as one picture, not limb by limb
    const group = !this.inGroup && !c && n.size > 1 && r.alpha < 0.995;
    if (group) {
      this.inGroup = true;
      this.sink.open(alpha * r.alpha);
    }
    const a = group ? 1 : alpha * r.alpha;
    const l = light + r.light;
    const leaf = n.leaves[copied && c ? c.look % Math.max(1, n.leaves.length) : 0];
    if (d >= 1) {
      if (leaf) this.sink.draw(leaf, m, a, l, 1, c ? c.luck : 0);
      for (const k of n.kids) this.node(k, m, a, l, 1, c);
    } else if (d > 0) {
      const w = n.weight || 1;
      const mine = leaf ? leaf.shapes.length : 0;
      if (leaf) this.sink.draw(leaf, m, a, l, n.kids.length ? clamp01(d / ((mine / w) * 0.7 + 0.3)) : d, c ? c.luck : 0);
      if (n.kids.length) this.seq(n.kids, m, a, l, d, mine, w, c);
    }
    if (group) {
      this.sink.close();
      this.inGroup = false;
    }
  }
}
