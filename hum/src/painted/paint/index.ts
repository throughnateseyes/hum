/**
 * The painter: shapes in, a painted picture out.
 *
 * An item is painted once, shape after shape in the order they are listed, the way a person would: the ground,
 * strokes that run along the form and turn darker away from the light, hatching, then the line. Each shape gets
 * a tile of its own (its edge, its distance field, its strokes), and the tile is laid on the picture as paint
 * (covers), as a stain (wash and marker: darkens what is under it), or as cut paper (throws a shadow).
 * Everything is measured in page units, so the same picture comes out at any resolution.
 *
 * Textures: v grows down the page, colour is premultiplied, the outermost texels are empty. `info` is half as
 * big: r when the last paint here is laid (0..1), g glow, b how thick the paint stands, a when the first is.
 */
import * as THREE from 'three';
import type { Box, Paint, PaintedSet, PaintKind, Shape, Style } from '../format';
import { at, makeField, trace, type Field } from './field';
import { PAPER_SPAN, SHARED_GLSL } from './glsl';
import { Bench, type Region } from './gpu';
import { clamp, lift, luma, mixLight, mixPaint, random, rgb, shadeOf, soft, type Rand, type RGB } from './mix';
import { parsePath, subsBox, type Sub } from './path';
import { dabs, hatch, lines, Ribbons, type Jitter } from './strokes';

export { parsePath, subsBox } from './path';

export interface Painted {
  colour: THREE.Texture;
  info: THREE.Texture;
  /** what the picture covers, in the item's own space (bleed included) */
  box: Box;
  bytes: number;
  dispose(): void;
}
export type Light = PaintedSet['light'];
export interface PaintOptions {
  /** texture pixels per page unit */
  px: number;
  seed: number;
  /** a name in style.colours: takes the place of the first shape's fill colour */
  colour?: string;
}

const FILL: Partial<Record<PaintKind, number>> = { gouache: 0, oil: 0, wash: 1, ink: 2, paper: 3, spray: 4, flat: 5, pencil: 6, crayon: 6, marker: 7 };
const MEDIA: Partial<Record<PaintKind, number>> = { gouache: 0, oil: 1, crayon: 2, pencil: 3, marker: 4, ink: 5 };
const LINE_MEDIA = { ink: 6, pencil: 3, crayon: 2, brush: 5, none: 3 } as const;
const PAPERS = { smooth: 0, cold: 1, rough: 2, canvas: 3, newsprint: 4, card: 5 } as const;
/** what a paint does when it isn't told */
const HABIT: Record<PaintKind, { grain: number; rough: number; edge: number; bleed: number; vary: number; show: number }> = {
  wash: { grain: 0.5, rough: 0.2, edge: 0.5, bleed: 0, vary: 0.5, show: 0 },
  gouache: { grain: 0.35, rough: 0.25, edge: 0.2, bleed: 0, vary: 0.4, show: 0.6 },
  oil: { grain: 0.3, rough: 0.35, edge: 0.4, bleed: 0, vary: 0.5, show: 0.8 },
  ink: { grain: 0.35, rough: 0.15, edge: 0, bleed: 0, vary: 0.2, show: 0.5 },
  pencil: { grain: 0.5, rough: 0.2, edge: 0, bleed: 0, vary: 0.3, show: 0.7 },
  crayon: { grain: 0.55, rough: 0.3, edge: 0, bleed: 0, vary: 0.4, show: 0.8 },
  marker: { grain: 0.15, rough: 0.1, edge: 0.4, bleed: 0, vary: 0.2, show: 0.7 },
  paper: { grain: 0.4, rough: 0.15, edge: 0.4, bleed: 0, vary: 0.2, show: 0 },
  spray: { grain: 0.7, rough: 0.3, edge: 0, bleed: 0.25, vary: 0.4, show: 0 },
  flat: { grain: 0.15, rough: 0.05, edge: 0, bleed: 0, vary: 0.15, show: 0 },
};
const habit = (p: Paint) => {
  const h = HABIT[p.kind] ?? HABIT.flat;
  return { grain: p.grain ?? h.grain, rough: p.rough ?? h.rough, edge: p.edge ?? h.edge, bleed: p.bleed ?? h.bleed, vary: p.vary ?? h.vary, show: p.stroke?.show ?? h.show };
};

/** a shape, read */
interface Plan {
  shape: Shape;
  subs: Sub[];
  fillBox: Box | null;
  box: Box | null;
  paint: Paint | null;
}

const grow = (b: Box, m: number): Box => [b[0] - m, b[1] - m, b[2] + 2 * m, b[3] + 2 * m];
const join = (a: Box | null, b: Box | null): Box | null => {
  if (!a || !b) return a ?? b;
  const x = Math.min(a[0], b[0]);
  const y = Math.min(a[1], b[1]);
  return [x, y, Math.max(a[0] + a[2], b[0] + b[2]) - x, Math.max(a[1] + a[3], b[1] + b[3]) - y];
};
const meet = (a: Box, b: Box): Box | null => {
  const x = Math.max(a[0], b[0]);
  const y = Math.max(a[1], b[1]);
  const w = Math.min(a[0] + a[2], b[0] + b[2]) - x;
  const h = Math.min(a[1] + a[3], b[1] + b[3]) - y;
  return w > 0 && h > 0 ? [x, y, w, h] : null;
};

function plan(shapes: Shape[], style: Style): { plans: Plan[]; box: Box | null } {
  let box: Box | null = null;
  let clip: Box | null = null;
  const plans = shapes.map((shape): Plan => {
    if (shape.inside) clip = null;
    const subs = parsePath(typeof shape.d === 'string' ? shape.d : '');
    const bare = subsBox(subs);
    const paint = shape.fill ? (style.paints[shape.fill.paint] ?? { kind: 'flat' as const }) : null;
    let own: Box | null = null;
    let fillBox: Box | null = null;
    if (bare) {
      if (paint || shape.cut || shape.inside === 'start') {
        const h = paint ? habit(paint) : HABIT.flat;
        const past = 3 + h.rough * 9 + h.bleed * 60 + (paint?.kind === 'paper' ? 14 : 0) + (paint?.kind === 'spray' ? 14 : 0) + h.show * 5;
        fillBox = grow(bare, past);
        if (clip) fillBox = meet(fillBox, clip);
        own = fillBox;
      }
      if (shape.line && style.line.kind !== 'none') {
        const w = style.line.width * (shape.line.weight ?? 1);
        let b: Box | null = grow(bare, w * 0.9 + style.line.wobble * 6 + (style.line.again ?? 0) * 5 + 3);
        if (clip) b = meet(b, clip);
        own = join(own, b);
      }
    }
    if (shape.inside === 'start') clip = fillBox;
    if (!shape.cut) box = join(box, own);
    return { shape, subs, fillBox, box: own, paint };
  });
  return { plans, box };
}

/** what an item's picture will cover, before it is painted */
export function boundsOf(shapes: Shape[], style: Style): Box {
  return plan(shapes, style).box ?? [0, 0, 1, 1];
}

/** the light on one shape, ready for sums */
interface Lit {
  dir: [number, number, number];
  shade: (nx: number, ny: number) => { dark: number; bright: number };
}
function lightOn(light: Light, x: number, y: number, block: boolean): Lit {
  let dx = light.from[0] - x;
  let dy = light.from[1] - y;
  const l = Math.hypot(dx, dy);
  if (l < 1) [dx, dy] = [-0.5, -0.86];
  else [dx, dy] = [dx / l, dy / l];
  const up = 0.5;
  const flat = Math.sqrt(1 - up * up);
  const dir: [number, number, number] = [dx * flat, dy * flat, up];
  return {
    dir,
    // the same sums as formAt in glsl.ts
    shade: (nx, ny) => {
      const d = nx * dir[0] + ny * dir[1] + Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)) * dir[2];
      const s = 0.5 - 0.5 * d;
      return { dark: block ? soft(0.5, 0.545, s) : soft(0.27, 0.86, s), bright: soft(0.84, 1, d) };
    },
  };
}

/** a region in strips of under a megapixel */
function bands(r: Region): Region[] {
  const n = Math.max(1, Math.ceil((r.w * r.h) / 9e5));
  return Array.from({ length: n }, (_, i) => {
    const y = Math.floor((r.h * i) / n);
    return { x: r.x, y: r.y + y, w: r.w, h: Math.floor((r.h * (i + 1)) / n) - y };
  });
}

export class Painter {
  readonly paper: THREE.Texture;
  /** GLSL the stage shares. Reads `uniform sampler2D uPaper`, which whoever includes it declares */
  readonly glsl = SHARED_GLSL;
  private readonly style: Style;
  private readonly bench: Bench;
  private readonly paperTarget: THREE.WebGLRenderTarget;
  /** scratch, grown as needed: the tile being painted, and its mask softened */
  private tile: THREE.WebGLRenderTarget | null = null;
  private soft: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget] | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private readonly nothing = new THREE.DataTexture(new Uint8Array(4), 1, 1);

  constructor(renderer: THREE.WebGLRenderer, style: Style) {
    this.style = style;
    const b = (this.bench = new Bench(renderer));
    this.nothing.needsUpdate = true;
    const size = PAPER_SPAN * 2;
    this.paperTarget = b.target(size, size, { mips: true });
    this.paper = this.paperTarget.texture;
    this.paper.wrapS = this.paper.wrapT = THREE.RepeatWrapping;
    this.paper.anisotropy = 4;
    b.set({ uPaperKind: PAPERS[style.paper.kind] ?? 0, uPaperGrain: clamp(style.paper.grain ?? 0.5), uSize: size, uRect: new THREE.Vector4(0, 0, 1, 1), uView: new THREE.Vector4(0, 0, 1, 1) });
    b.begin();
    b.draw('paper', 'write', this.paperTarget);
    b.end();
    b.set({ uPaper: this.paper });
  }

  private hatchMedia(): number {
    return this.style.shade.kind === 'stipple' ? 6 : (LINE_MEDIA[this.style.line.kind] ?? 6);
  }

  /**
   * Builds the shaders this style needs without holding anything up (the first use of one costs 50 to 500 ms
   * otherwise). Worth waiting for before the first item is painted while a song plays.
   */
  ready(): Promise<void> {
    const list: Parameters<Bench['ready']>[0] = [['soften', 'write'], ['lay', 'over'], ['lay', 'cut'], ['info', 'info'], ['info', 'least'], ['clip', 'write'], ['out', 'write'], ['fill', 'write', FILL.flat]];
    const kinds = new Set(Object.values(this.style.paints).map((p) => p.kind));
    for (const k of kinds) {
      const stain = k === 'wash' || k === 'marker';
      if (stain) list.push(['lay', 'multiply'], ['lay', 'under']);
      if (FILL[k] !== undefined) list.push(['fill', 'write', FILL[k]]);
      if (MEDIA[k] !== undefined) list.push(['stroke', stain ? 'add' : 'over', MEDIA[k]]);
    }
    if (this.style.line.kind !== 'none') list.push(['stroke', 'over', LINE_MEDIA[this.style.line.kind]]);
    if (['hatch', 'cross', 'stipple'].includes(this.style.shade.kind)) list.push(['stroke', 'over', this.hatchMedia()]);
    return this.bench.ready(list);
  }

  /** paint it all now */
  paint(shapes: Shape[], light: Light, o: PaintOptions): Painted {
    const it = this.paintSteps(shapes, light, o);
    for (;;) {
      const r = it.next();
      if (r.done) return r.value;
    }
  }

  /**
   * The same, handing back often so a playing song plays on: between shapes, and inside big ones. The renderer is
   * as it was at every pause. One picture at a time: they share a bench.
   */
  *paintSteps(shapes: Shape[], light: Light, o: PaintOptions): Generator<void, Painted> {
    const b = this.bench;
    const { plans, box: whole } = plan(shapes, this.style);
    let box: Box = whole ?? [0, 0, 1, 1];
    // no more than the machine (or good sense) allows
    let px = clamp(o.px, 0.02, 16);
    px = Math.min(px, (b.most - 4) / Math.max(box[2], box[3]), Math.sqrt(12e6 / (box[2] * box[3])));
    box = grow(box, 1.5 / px);
    const W = Math.max(4, Math.ceil((box[2] * px) / 2) * 2);
    const H = Math.max(4, Math.ceil((box[3] * px) / 2) * 2);
    box = [box[0], box[1], W / px, H / px];

    const picture = b.target(W, H, { type: b.deep });
    const info = b.target(W / 2, H / 2);
    let clip: THREE.WebGLRenderTarget | null = null;
    let done = false;
    try {
      b.begin();
      b.clear(picture);
      b.clear(info, null, 1);
      b.end();
      // how long each shape takes to lay down: big ones longer, but not in proportion
      const effort = plans.map((p) => (p.box ? 12 + Math.sqrt(p.box[2] * p.box[3]) * (p.paint ? 1 : 0.5) : 0));
      const all = effort.reduce((s, v) => s + v, 0) || 1;
      let spent = 0;
      let clipped = false;
      // the outline of a shape that holds others goes on after them, or they would paint over half of it
      let late: (() => void) | null = null;
      const job: Job = { picture, info, W, H, box, px, clip: null, light };
      for (let i = 0; i < plans.length; i++) {
        const p = plans[i];
        const start = spent / all;
        const span = effort[i] / all;
        spent += effort[i];
        if (p.shape.inside) {
          if (late) {
            b.begin();
            job.clip = null;
            late();
            b.end();
            late = null;
          }
          clipped = false;
          job.clip = null;
        }
        if (!p.box && p.shape.inside !== 'start') continue;
        const rand = random(o.seed * 7.31 + i * 13.7 + 1);
        const colour = i === plans.findIndex((q) => q.paint) && o.colour ? o.colour : p.shape.fill?.colour;
        b.begin();
        const body = yield* this.body(job, p, colour, rand, start, p.shape.line ? span * 0.7 : span);
        if (p.shape.inside === 'start') {
          if (!clip) clip = b.target(W, H);
          b.clear(clip);
          if (body) {
            b.set({ uClip: this.nothing, uHasClip: 0, uFrag: 1 });
            b.draw('clip', 'write', clip, null, body);
          }
          clipped = true;
        }
        if (p.shape.line && !(p.shape.cut && !p.shape.line.weight)) {
          const draw = () => this.line(job, p, random(o.seed * 3.77 + i * 5.1 + 2), start + span * 0.7, span * 0.3);
          if (clipped && p.shape.inside === 'start') late = draw;
          else draw();
        }
        job.clip = clipped ? clip : null;
        b.end();
        yield;
      }
      if (late) {
        b.begin();
        job.clip = null;
        (late as () => void)();
        b.end();
      }

      b.begin();
      const colourOut = b.target(W, H, { mips: true });
      const infoOut = b.target(W / 2, H / 2, { mips: true });
      b.set({ uRect: new THREE.Vector4(0, 0, 1, 1), uView: new THREE.Vector4(0, 0, 1, 1) });
      b.set({ uA: picture.texture, uWhole: new THREE.Vector2(1 / W, 1 / H), uIsInfo: 0 });
      b.draw('out', 'write', colourOut);
      b.set({ uA: info.texture, uWhole: new THREE.Vector2(2 / W, 2 / H), uIsInfo: 1 });
      b.draw('out', 'write', infoOut);
      b.end();
      done = true;
      this.trim();
      return {
        colour: colourOut.texture,
        info: infoOut.texture,
        box,
        bytes: Math.round(W * H * 4 * 1.25 * (4 / 3)),
        dispose: () => {
          colourOut.dispose();
          infoOut.dispose();
        },
      };
    } finally {
      if (!done) b.end();
      picture.dispose();
      info.dispose();
      clip?.dispose();
    }
  }

  dispose(): void {
    this.tile?.dispose();
    for (const t of this.soft ?? []) t.dispose();
    this.tile = null;
    this.soft = null;
    this.paperTarget.dispose();
    this.nothing.dispose();
    this.bench.dispose();
  }

  /** hand the renderer back for a moment */
  private *rest(): Generator<void, void> {
    this.bench.end();
    yield;
    this.bench.begin();
  }

  /** a very big scratch canvas is not kept for the next small thing */
  private trim(): void {
    if (this.tile && this.tile.width * this.tile.height > 3e6) {
      this.tile.dispose();
      for (const t of this.soft ?? []) t.dispose();
      this.tile = null;
      this.soft = null;
    }
  }

  private scratch(w: number, h: number): void {
    if (this.tile && this.tile.width >= w && this.tile.height >= h) return;
    const W = Math.min(this.bench.most + 8, Math.max(this.tile?.width ?? 256, Math.ceil(w / 64) * 64));
    const H = Math.min(this.bench.most + 8, Math.max(this.tile?.height ?? 256, Math.ceil(h / 64) * 64));
    this.tile?.dispose();
    for (const t of this.soft ?? []) t.dispose();
    this.tile = this.bench.target(W, H, { type: this.bench.deep, count: 2 });
    this.soft = [this.bench.target(W, H), this.bench.target(W, H)];
  }

  /** the tile a box of the page takes up on the picture, on whole pixels */
  private region(job: Job, box: Box): { r: Region; box: Box } | null {
    const x = Math.max(0, Math.floor((box[0] - job.box[0]) * job.px));
    const y = Math.max(0, Math.floor((box[1] - job.box[1]) * job.px));
    const w = Math.min(job.W, Math.ceil((box[0] + box[2] - job.box[0]) * job.px)) - x;
    const h = Math.min(job.H, Math.ceil((box[1] + box[3] - job.box[1]) * job.px)) - y;
    if (w < 1 || h < 1) return null;
    return { r: { x, y, w, h }, box: [job.box[0] + x / job.px, job.box[1] + y / job.px, w / job.px, h / job.px] };
  }

  /** make ready to paint a tile, and tell the shaders where it is */
  private aim(job: Job, r: Region, box: Box): void {
    this.scratch(r.w, r.h);
    const t = this.tile!;
    const v = new THREE.Vector4(...box);
    this.bench.clear(t, { x: 0, y: 0, w: r.w, h: r.h });
    this.bench.set({
      uRect: v,
      uView: v,
      uBox: v,
      uPx: job.px,
      uFit: new THREE.Vector4(r.w / t.width, r.h / t.height, (r.w - 0.5) / t.width, (r.h - 0.5) / t.height),
      uPaperCol: new THREE.Vector3(...rgb(this.style.paper.colour, [0.96, 0.94, 0.9])),
    });
  }

  /** the shape's own mask, and the mask softened by a little and a lot */
  private mask(p: Plan, r: Region, box: Box, near: number, far: number): void {
    const b = this.bench;
    const t = this.tile!;
    const c = (this.canvas ??= document.createElement('canvas'));
    // the edge of something huge is soft and unsteady anyway: half the numbers will do
    const k = Math.min(1, 2048 / Math.max(r.w, r.h));
    c.width = Math.max(1, Math.round(r.w * k));
    c.height = Math.max(1, Math.round(r.h * k));
    const g = c.getContext('2d')!;
    g.fillStyle = '#000';
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#fff';
    trace(g, p.subs, box, c.width / box[2], c.height / box[3]);
    g.fill();
    const tex = new THREE.CanvasTexture(c);
    tex.flipY = false;
    tex.generateMipmaps = false;
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.format = THREE.RedFormat;
    tex.unpackAlignment = 1;
    const at0 = { x: 0, y: 0, w: r.w, h: r.h };
    const wide = new THREE.Vector2(near, far);
    b.set({ uA: tex, uPix: new THREE.Vector2(1 / r.w, 1 / r.h), uGo: new THREE.Vector2(1 / r.w, 0), uWide: wide, uMost: new THREE.Vector2(1, 1), uFirst: 1 });
    b.draw('soften', 'write', this.soft![0], at0);
    const [W, H] = [t.width, t.height];
    b.set({ uA: this.soft![0].texture, uPix: new THREE.Vector2(1 / W, 1 / H), uGo: new THREE.Vector2(0, 1 / H), uMost: new THREE.Vector2((r.w - 0.5) / W, (r.h - 0.5) / H), uFirst: 0 });
    b.draw('soften', 'write', this.soft![1], at0);
    b.set({ uMask: this.soft![1].texture });
    tex.dispose();
  }

  /** lay the tile on the picture */
  private lay(job: Job, r: Region, o: { stain?: boolean; cut?: boolean; opacity: number; hold: boolean; relief?: number; gloss?: number; glow?: number; ground?: boolean; soften?: number }): void {
    const b = this.bench;
    const t = this.tile!;
    b.set({
      uView: new THREE.Vector4(...job.box),
      uTile: t.textures[0],
      uMore: t.textures[1],
      uClip: job.clip?.texture ?? this.nothing,
      uHasClip: job.clip ? 1 : 0,
      uTileUv: new THREE.Vector4(r.x, r.y, 1 / t.width, 1 / t.height),
      uWhole: new THREE.Vector2(1 / job.W, 1 / job.H),
      uFrag: 1,
      uHold: o.hold ? 1 : 0,
      uSoften: o.soften ?? 0,
      uOpacity: o.opacity,
      uRelief: o.relief ?? 0,
      uGloss: o.gloss ?? 0,
      uGlow: o.glow ?? 0,
      uGround: o.ground ? 1 : 0,
    });
    const go = (mode: number, blend: 'over' | 'multiply' | 'under' | 'cut') => {
      b.set({ uMode: mode });
      b.draw('lay', blend, job.picture, null, r);
    };
    if (o.cut) {
      go(4, 'cut');
      return;
    }
    if (o.stain) {
      if (o.opacity > 0.78) go(3, 'over');
      go(1, 'multiply');
      go(2, 'under');
    } else go(0, 'over');
    const half: Region = { x: Math.floor(r.x / 2), y: Math.floor(r.y / 2), w: Math.ceil(r.w / 2) + 1, h: Math.ceil(r.h / 2) + 1 };
    b.set({ uFrag: 2, uMode: 0 });
    b.draw('info', 'info', job.info, null, half);
    b.set({ uMode: 1 });
    b.draw('info', 'least', job.info, null, half);
  }

  /** the fill, its strokes and its shading. Returns the tile it used */
  private *body(job: Job, p: Plan, colour: string | undefined, rand: Rand, start: number, span: number): Generator<void, Region | null> {
    const { shape, paint, subs } = p;
    if (!p.fillBox || !subs.length) return null;
    const tile = this.region(job, p.fillBox);
    if (!tile) return null;
    const { r, box } = tile;
    const b = this.bench;
    const { style } = this;
    const fill = shape.fill;
    const kind: PaintKind = paint?.kind ?? 'flat';
    const h = paint ? habit(paint) : { ...HABIT.flat, rough: 0, grain: 0, vary: 0 };
    const strength = clamp(fill?.shade ?? 0) * clamp(style.shade.strength ?? 0.5) * (style.shade.kind === 'none' ? 0 : 1);
    const drawn = style.shade.kind === 'hatch' || style.shade.kind === 'cross' || style.shade.kind === 'stipple';
    const media = MEDIA[kind];
    const stroked = media !== undefined && (kind !== 'ink' || !!paint?.stroke) && !shape.cut;
    const field = makeField(subs, p.fillBox, { solid: strength > 0, flow: stroked });
    const deep = Math.max(field.deep, 0.5);
    const roomy = r.w * r.h > 1.5e5;
    if (roomy) yield* this.rest();
    this.aim(job, r, box);
    // a big shape is painted in bands, so no one step holds a playing song up
    const strips = bands(r);
    this.mask(p, r, box, clamp(deep * 0.35, 0.4, 2.6) * job.px, clamp(deep * (0.7 + 0.4 * h.bleed), 0.8, 11 + 34 * h.bleed) * job.px);

    const col = rgb(style.colours[colour ?? ''] ?? (colour?.startsWith('#') ? colour : undefined));
    const into = fill?.into;
    const intoCol = into ? rgb(style.colours[into.colour], col) : col;
    const deg = Math.PI / 180;
    const shadeName = style.colours[style.shade.colour] ?? job.light.dark;
    const shadeRaw = rgb(shadeName, [0.2, 0.18, 0.3]);
    const shadeCol = shadeOf(col, shadeRaw);
    const lightCol = rgb(job.light.colour, [1, 0.96, 0.88]);
    const lit = lightOn(job.light, box[0] + box[2] / 2, box[1] + box[3] / 2, style.shade.kind === 'block');
    // the run of `into` across the shape
    const bare = subsBox(subs)!;
    const ia = (into?.angle ?? 90) * deg;
    const dir = [Math.cos(ia), Math.sin(ia)];
    const mid = (bare[0] + bare[2] / 2) * dir[0] + (bare[1] + bare[3] / 2) * dir[1];
    const reach = (Math.abs(dir[0]) * bare[2] + Math.abs(dir[1]) * bare[3]) / 2 || 1;
    const i0 = mid - reach + 2 * reach * clamp(into?.from ?? 0, -1, 1.98);
    const i1 = Math.max(i0 + 1, mid - reach + 2 * reach * clamp(into?.to ?? 1, -1, 2));

    const stain = kind === 'wash' || kind === 'marker';
    const tone = strength * (drawn ? (luma(shadeRaw) > luma(col) + 0.15 ? 0 : 0.35) : 1);
    // under a wash the shade is a second glaze: never heavier than one good brushful
    const thick = shadeRaw.map((v) => -Math.log(Math.max(v, 0.03))) as RGB;
    const heavy = Math.min(1, 1.0 / ((thick[0] + thick[1] + thick[2]) / 3 || 1));
    const glaze = thick.map((v) => Math.exp(-v * heavy)) as RGB;
    const fieldTex = this.fieldTexture(field);
    const angle = (paint?.stroke?.angle ?? (into ? into.angle + 90 : (style.shade.angle ?? (kind === 'oil' || kind === 'gouache' ? 8 : -38)))) * deg;
    b.set({
      uField: fieldTex,
      uFieldBox: new THREE.Vector4(...field.box),
      uSeed: rand() * 40,
      uCol: new THREE.Vector3(...col),
      uInto: new THREE.Vector3(...intoCol),
      uShade: new THREE.Vector3(...(stain ? glaze : shadeCol)),
      uLightCol: new THREE.Vector3(...lightCol),
      uIntoWay: new THREE.Vector4(dir[0], dir[1], i0, i1),
      uHasInto: into ? 1 : 0,
      uLight: new THREE.Vector3(...lit.dir),
      uShadeAmt: tone,
      uBlock: style.shade.kind === 'block' ? 1 : 0,
      uGrain: h.grain,
      uRough: h.rough,
      uEdge: h.edge,
      uBleed: h.bleed,
      uVary: h.vary,
      uLit: clamp(job.light.strength ?? 0.6),
      uShow: h.show,
      uTime: new THREE.Vector2(start, stroked ? span * 0.35 : span),
      uDeep: deep,
      uSolid: soft(0.85, 1, (paint?.opacity ?? 1) * (fill?.opacity ?? 1)),
      uStroke: new THREE.Vector4(angle, paint?.stroke?.length ?? 100, Math.max(4, paint?.stroke?.width ?? 30), kind === 'wash' && !paint?.stroke ? 0 : h.show),
      uOver: 0,
    });
    const at0 = { x: 0, y: 0, w: r.w, h: r.h };
    const base = shape.cut || !paint ? 5 : FILL[kind];
    if (base !== undefined && !(kind === 'ink' && stroked)) {
      for (const s of strips) {
        if (roomy) yield* this.rest();
        b.fill(base, this.tile!, at0, { ...s, x: 0, y: s.y - r.y });
      }
    }

    if (stroked && paint) {
      const dry = media === 2 || media === 3 || media === 4;
      const ask = paint.stroke;
      const size = Math.sqrt(field.area);
      // a brush that suits the shape, and never one wider than it
      let width = ask?.width ?? (dry ? (media === 2 ? 6.5 : media === 3 ? 2.6 : 20) : clamp(size * 0.09, 5, 44));
      width = Math.min(width, Math.max(1.4, deep * (dry ? 1.6 : 1.25)));
      let length = ask?.length ?? (dry ? media === 4 ? clamp(size * 1.6, 60, 900) : clamp(size * 0.6, 30, 150) : width * 5);
      length = Math.min(length, Math.max(width * 2, Math.hypot(box[2], box[3])));
      const loose1 = 0.6 + h.vary;
      const tone1 = (x: number, y: number, j: Jitter) => {
        const s = x * dir[0] + y * dir[1];
        const t = into ? clamp(soft(i0, i1, s + j.along * loose1 * Math.min((i1 - i0) * 0.45, Math.max(50, width * 4.5)))) : 0;
        let c = into ? mixPaint(col, intoCol, t) : col;
        let press = 1;
        if (strength > 0) {
          const nx = at(field, field.nx, x, y) + j.nx * 0.24 * loose1;
          const ny = at(field, field.ny, x, y) + j.ny * 0.24 * loose1;
          const { dark, bright } = lit.shade(nx, ny);
          if (stain) c = mixPaint(c, c.map((v, k) => v * glaze[k]) as RGB, dark * tone);
          else {
            c = mixPaint(c, shadeCol, dark * tone);
            c = mixLight(c, lift(c, lightCol), bright * tone * clamp(job.light.strength ?? 0.6));
          }
          press = 1 + (dark - 0.4) * 0.35 * strength;
        }
        const k = 1 + j.light * 0.22 * h.vary;
        const warm = j.warm * 0.12 * h.vary;
        return { col: [clamp(c[0] * (k + warm)), clamp(c[1] * k), clamp(c[2] * (k - warm))] as RGB, press };
      };
      const follow = ask?.follow === true ? 1 : ask?.follow === false || ask?.angle !== undefined || into ? 0.12 : dry ? 0 : 0.85;
      const loose = media === 4 ? 0.25 : 0.4 + 0.6 * h.rough;
      const out = new Ribbons();
      const sort = { angle, follow, loose, rows: dry, tone: tone1 };
      if (dry) {
        dabs(out, field, rand, { ...sort, length, width, layers: media === 4 ? 1 : 1.15, over: h.rough * 3, load: media === 4 ? [0.95, 1] : [0.62, 0.92], start: start + span * 0.1, span: span * 0.6 });
        if (roomy) yield* this.rest();
        if (media !== 4) dabs(out, field, rand, { ...sort, angle: angle + 0.32, length: length * 0.7, width, layers: 0.7, over: h.rough * 2, load: [0.4, 0.75], start: start + span * 0.65, span: span * 0.35 });
      } else {
        dabs(out, field, rand, { ...sort, length, width, layers: 1, over: h.rough * 2.5, load: [0.78, 1], start: start + span * 0.25, span: span * 0.45 });
        if (roomy) yield* this.rest();
        // then smaller ones, cutting in and breaking up the big shapes
        dabs(out, field, rand, { ...sort, length: length * 0.62, width: width * 0.5, layers: 0.6 + 0.6 * h.show, over: 0, load: [0.6, 0.95], start: start + span * 0.7, span: span * 0.3 });
      }
      b.set({ uDry: dry ? h.grain : 0.25 + 0.75 * h.grain, uView: new THREE.Vector4(...box) });
      const parts = Math.min(24, strips.length * 2 - 1);
      for (let k = 0; k < parts; k++) {
        if (roomy) yield* this.rest();
        b.strokes(media, out, stain ? 'add' : 'over', this.tile!, at0, k, parts);
      }
      b.set({ uOver: 0.06 + h.rough * 0.3 });
    }

    const opacity = clamp((paint?.opacity ?? 1) * (fill?.opacity ?? 1));
    if (kind === 'paper' && !shape.cut) {
      // the sheet stands a little off the page
      const d = 3.2 + h.edge * 4;
      // (a see-through or melting piece is tissue, not card)
      this.shadow(job, r, [-lit.dir[0] * d, -lit.dir[1] * d], shadeRaw, 0.42 * opacity ** 3 * (1 - soft(0, 0.3, h.bleed)));
    }
    if (shape.cut || paint) {
      if (strips.length > 1) yield* this.rest();
      this.lay(job, r, {
        cut: shape.cut,
        stain,
        opacity,
        hold: stroked || (h.bleed > 0 && !stain && kind !== 'spray'),
        soften: stain && !stroked ? 0 : h.bleed,
        relief: kind === 'oil' ? 0.8 + 1.4 * h.edge + h.show * 0.6 : kind === 'gouache' ? 0.25 + 0.5 * h.edge : 0,
        gloss: kind === 'oil' ? 0.20 : 0,
        glow: clamp(shape.glow ?? 0),
        ground: base === 0 && stroked,
      });
    }

    if (drawn && strength > 0 && !shape.cut) this.hatching(job, r, box, field, lit, col, shadeRaw, strength, rand, start + span * 0.8, span * 0.2, opacity);
    // for the clip: hold to the shape itself
    b.set({ uHold: 1, uOver: 0, uMask: this.soft![1].texture, uView: new THREE.Vector4(...job.box), uRect: new THREE.Vector4(...box), uWhole: new THREE.Vector2(1 / job.W, 1 / job.H) });
    fieldTex.dispose();
    return r;
  }

  private shadow(job: Job, r: Region, by: [number, number], col: RGB, opacity: number): void {
    const b = this.bench;
    b.set({
      uView: new THREE.Vector4(...job.box),
      uClip: job.clip?.texture ?? this.nothing,
      uHasClip: job.clip ? 1 : 0,
      uWhole: new THREE.Vector2(1 / job.W, 1 / job.H),
      uFrag: 1,
      uThrow: new THREE.Vector2(...by),
      uShade: new THREE.Vector3(...col),
      uOpacity: opacity,
      uMode: 5,
    });
    b.draw('lay', 'over', job.picture, null, r);
  }

  private hatching(job: Job, r: Region, box: Box, f: Field, lit: Lit, fill: RGB, raw: RGB, strength: number, rand: Rand, start: number, span: number, opacity: number): void {
    const { shade, line } = this.style;
    const b = this.bench;
    const out = new Ribbons();
    // lines paler than what they are on are scraped out of it, and light falls where the light is
    const pale = luma(raw) > luma(fill) + 0.15;
    const dark = (x: number, y: number) => {
      const s = lit.shade(at(f, f.nx, x, y), at(f, f.ny, x, y)).dark;
      return pale ? 1 - s : s;
    };
    const gap = clamp(shade.gap ?? 8, 2.5, 60);
    const base = {
      gap,
      width: Math.max(0.9, Math.min(line.width || 2, gap * 0.4) * (0.55 + 0.6 * strength)),
      least: 0.45 / job.px,
      // a line has to be seen: on a light fill it is darker than an even shade would be
      col: pale ? raw : mixPaint(shadeOf(fill, raw), raw, 0.5),
      dark,
      start,
      span,
    };
    const angle = ((shade.angle ?? -45) * Math.PI) / 180;
    if (shade.kind === 'stipple') hatch(out, f, rand, { ...base, angle: 0, from: 0, dots: true });
    else {
      hatch(out, f, rand, { ...base, angle, from: 0.42 - 0.25 * strength });
      if (shade.kind === 'cross') hatch(out, f, rand, { ...base, angle: angle + 1.15, from: 0.78 - 0.25 * strength });
    }
    this.aim(job, r, box);
    b.set({ uGrain: 0.4, uDry: line.dry * 0.6, uOver: 0.02 });
    b.strokes(this.hatchMedia(), out, 'over', this.tile!, { x: 0, y: 0, w: r.w, h: r.h });
    this.lay(job, r, { opacity: clamp(0.5 + 0.5 * strength) * opacity, hold: true });
  }

  private line(job: Job, p: Plan, rand: Rand, start: number, span: number): void {
    const { style } = this;
    const ask = p.shape.line;
    if (!ask || style.line.kind === 'none' || !p.box) return;
    const tile = this.region(job, p.box);
    if (!tile) return;
    const b = this.bench;
    const weight = clamp(ask.weight ?? 1, 0.05, 40);
    const c = subsBox(p.subs)!;
    const lit = lightOn(job.light, c[0] + c[2] / 2, c[1] + c[3] / 2, false);
    const out = new Ribbons();
    lines(out, p.subs, rand, {
      style: style.line,
      weight,
      gaps: clamp(ask.gaps ?? 0),
      col: rgb(style.colours[ask.colour], [0.12, 0.11, 0.13]),
      light: [lit.dir[0], lit.dir[1]],
      least: 0.42 / job.px,
      start,
      span,
    });
    this.aim(job, tile.r, tile.box);
    b.set({ uGrain: 0.25 + 0.6 * style.line.dry, uDry: style.line.dry, uVary: 0.2, uShow: 0.5, uSeed: rand() * 40 });
    b.strokes(LINE_MEDIA[style.line.kind] ?? 6, out, 'over', this.tile!, { x: 0, y: 0, w: tile.r.w, h: tile.r.h });
    this.lay(job, tile.r, { opacity: 1, hold: false });
  }

  private fieldTexture(f: Field): THREE.DataTexture {
    const n = f.w * f.h;
    const d = new Uint16Array(n * 4);
    const half = THREE.DataUtils.toHalfFloat;
    for (let i = 0; i < n; i++) {
      d[i * 4] = half(f.dist[i]);
      d[i * 4 + 1] = half(f.nx[i]);
      d[i * 4 + 2] = half(f.ny[i]);
      d[i * 4 + 3] = half(f.high[i]);
    }
    const t = new THREE.DataTexture(d, f.w, f.h, THREE.RGBAFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  }
}

interface Job {
  picture: THREE.WebGLRenderTarget;
  info: THREE.WebGLRenderTarget;
  W: number;
  H: number;
  box: Box;
  px: number;
  clip: THREE.WebGLRenderTarget | null;
  light: Light;
}
