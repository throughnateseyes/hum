/**
 * Letters, and what stands in front of them, as flat masks at a small size: no painting and no graphics card,
 * only where things are at a song time (stage/tree.ts) filled in as silhouettes. Quick enough to ask for every
 * line at many moments, so somebody who walks past the words for a second is found.
 *
 * Not seen by it: written layers (GLSL), reflections and light laid over the words, and small things in the
 * air. The pixels of the finished frame tell about those (check.ts).
 */
import type { Glyph, Item, PaintedSet, Shape, Style } from '../format';
import { seenAt, type View } from '../shots';
import type { Ears, Place } from '../signals';
import { Pens } from '../stage/pen';
import { armIn, followed, partOf, treesOf, Walker, type Mat, type Node, type Sink } from '../stage/tree';
import { writtenWith } from './lines';
import type { LaidLine, Letters, Surface, Writing } from './types';

const paths = new WeakMap<Shape, Path2D>();
const pathOf = (s: Shape) => {
  let p = paths.get(s);
  if (!p) paths.set(s, (p = new Path2D(s.d)));
  return p;
};

/** `alpha`: how solid each point is, 0..255 */
export interface Mask {
  w: number;
  h: number;
  alpha: Uint8ClampedArray;
}

export class Flat {
  private readonly g: CanvasRenderingContext2D;
  private readonly set: PaintedSet;
  private readonly style: Style;
  private readonly trees;
  /** letters as they are painted (the colour doesn't matter here) */
  private readonly written = new WeakMap<Glyph, Shape[]>();
  private W = 0;
  private H = 0;
  /** the surfaces something here follows, and the pens for what was asked about last */
  private readonly after: ReadonlySet<string>;
  private by: { writing: Writing; tall: boolean; pens: Pens } | null = null;

  constructor(set: PaintedSet, cast: Record<string, Item>, style: Style) {
    this.set = set;
    this.style = style;
    this.trees = treesOf(set, cast).trees;
    this.after = followed(this.trees.flat());
    this.g = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  }

  private open(aspect: number, short: number) {
    this.W = Math.round(short * Math.max(1, aspect));
    this.H = Math.round(short * Math.max(1, 1 / aspect));
    const { canvas } = this.g;
    if (canvas.width !== this.W || canvas.height !== this.H) {
      canvas.width = this.W;
      canvas.height = this.H;
    }
    this.g.setTransform(1, 0, 0, 1, 0, 0);
    this.g.globalAlpha = 1;
    this.g.globalCompositeOperation = 'source-over';
    this.g.clearRect(0, 0, this.W, this.H);
  }
  private read(): Mask {
    const { data } = this.g.getImageData(0, 0, this.W, this.H);
    const alpha = new Uint8ClampedArray(this.W * this.H);
    for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];
    return { w: this.W, h: this.H, alpha };
  }

  /** the canvas put where a thing at `z` stands */
  private place(v: View, z: number, m: Mat) {
    const s = seenAt(v, z);
    const k = this.H / 2 / s.hh;
    const a = (v.tilt * Math.PI) / 180;
    this.g.setTransform(1, 0, 0, 1, this.W / 2, this.H / 2);
    this.g.rotate(-a);
    this.g.scale(k, k);
    this.g.translate(-s.x, -s.y);
    this.g.transform(...m);
  }

  private fill(shapes: Shape[], alpha: number, solid: boolean) {
    const { g } = this;
    let clipped = false;
    for (const s of shapes) {
      const path = pathOf(s);
      if (s.inside === 'end' && clipped) {
        g.restore();
        clipped = false;
      }
      // (what is cut out shows what is behind: it takes the rest of its own item away too, never another's by much)
      g.globalCompositeOperation = s.cut ? 'destination-out' : 'source-over';
      g.globalAlpha = 1;
      if (s.cut) {
        g.fill(path);
        continue;
      }
      if (s.fill) {
        g.globalAlpha = solid ? 1 : Math.min(1, alpha * (s.fill.opacity ?? 1) * (this.style.paints[s.fill.paint]?.opacity ?? 1));
        g.fill(path);
      }
      if (s.line && (solid || this.style.line.kind !== 'none')) {
        g.globalAlpha = solid ? 1 : alpha;
        g.lineWidth = this.style.line.width * (s.line.weight ?? 1);
        g.lineJoin = g.lineCap = 'round';
        g.stroke(path);
      }
      if (s.inside === 'start') {
        if (clipped) g.restore();
        g.save();
        g.clip(path);
        clipped = true;
      }
    }
    if (clipped) g.restore();
    g.globalCompositeOperation = 'source-over';
  }

  /** the letters of a line that are there at `t`, solid */
  letters(l: LaidLine, hand: Letters, z: number, v: View, aspect: number, t: number, short: number): Mask {
    this.open(aspect, short);
    // who writes it is where it is written
    const writing = this.after.size ? writtenWith(l) : undefined;
    const tall = aspect < 0.9;
    if (!writing) this.by = null;
    else if (this.by?.writing !== writing || this.by.tall !== tall) this.by = { writing, tall, pens: new Pens(this.set, writing, hand, tall, this.after) };
    for (const k of l.letters) {
      if (k.whole > t + 1e-3) continue;
      const g = hand.glyph(k.ch, k.look);
      if (!g) continue;
      this.place(v, z, k.m);
      let shapes = this.written.get(g);
      if (!shapes) this.written.set(g, (shapes = hand.shapes(g, k.colour, hand.hand.paint)));
      this.fill(shapes, 1, true);
    }
    return this.read();
  }

  /**
   * Everything drawn that stands in front of a surface at `t`, when the letters of a line on it have been asked for.
   * Not the hand and the brush that write there: they are over a letter only while it is made
   */
  front(s: Surface, v: View, aspect: number, t: number, place: Place, ears: Ears, short: number): Mask {
    this.open(aspect, short);
    const { set } = this;
    const at = set.layers.findIndex((l) => l.id === s.layer);
    // things move a few times a second, as on stage
    const { steps } = this.style;
    const moved = steps > 0 ? (Math.floor(t * steps + 1e-6) + 0.5) / steps : t;
    let z = 0;
    let group = 1;
    // the first picture that is painted after the words: pictures are numbered in the order they are painted
    let first = 0;
    const sink: Sink = {
      draw: (leaf, m, alpha, _light, drawn) => {
        if (leaf.n < first || hand.has(leaf.n) || alpha * group < 0.12 || drawn < 0.15) return;
        this.place(v, z, m);
        this.fill(leaf.shapes, alpha * group, false);
      },
      open: (alpha) => (group = alpha),
      close: () => (group = 1),
    };
    const hand = new Set<number>();
    for (const n of this.trees.flat()) writers(n, s, hand);
    const walker = new Walker(ears, moved, place, sink);
    const pens = this.by?.pens;
    if (pens) {
      walker.pens = pens;
      walker.pen = (id) => pens.at(id, moved, v, z, walker);
    }
    set.layers.forEach((l, i) => {
      if (i < at || l.kind !== 'drawn') return;
      const nodes = this.trees[i];
      first = 0;
      if (i === at) {
        first = s.behind ? firstOf(nodes, s.behind) : Infinity;
        if (first === Infinity) return;
      }
      // (what the camera is about to walk through is let through on stage too)
      if (1 + l.z - v.into < 0.3 && v.into > 0) return;
      const own = walker.layer(l);
      if (own.alpha <= 0.05) return;
      z = l.z;
      walker.walk(nodes, own.m, own.alpha, own.light, own.drawn);
    });
    return this.read();
  }
}

/** the pictures of what is held to a surface to write on it */
function writers(n: Node, s: Surface, into: Set<number>, held = false) {
  const f = n.item.follows;
  const own = held || (!!f && partOf(s, f.surface) && (f.how === 'touch' || (f.how === 'carry' && !armIn(n, f.surface))));
  if (own) for (const l of n.leaves) into.add(l.n);
  for (const k of n.kids) writers(k, s, into, own);
}

/** the first picture of the item called `id` */
function firstOf(nodes: Node[], id: string): number {
  const lowest = (n: Node): number => Math.min(n.leaves[0]?.n ?? Infinity, ...n.kids.map(lowest));
  for (const n of nodes) {
    const k = n.item.id === id ? lowest(n) : firstOf(n.kids, id);
    if (k < Infinity) return k;
  }
  return Infinity;
}

/** how much of one mask lies under another, 0..1 */
export function under(letters: Mask, front: Mask): number {
  let all = 0;
  let hid = 0;
  for (let i = 0; i < letters.alpha.length; i++) {
    const a = letters.alpha[i];
    if (a < 40) continue;
    all += a;
    hid += (a * front.alpha[i]) / 255;
  }
  return all ? hid / all : 0;
}
