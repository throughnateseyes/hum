/**
 * The painted pictures of a set, for one graphics context (the stage on screen, an export and the look room
 * each have their own). Painted once, in slices of a few ms so a playing song plays on, at the sharpness the
 * closest shot asks for, inside a memory budget. The same picture used twice (two versions of a set, a set
 * drawn again with one thing changed) is painted once.
 */
import * as THREE from 'three';
import type { Box, Item, PaintedSet, Shape, Style } from '../format';
import { boundsOf, Painter, type Painted } from '../paint';
import { between, fitShot, seenAt } from '../shots';
import { quickPaint } from './quick';
import { join, scaleOf, treesOf, type Leaf, type Mat } from './tree';

/** bytes for a texel of a picture: its colour, its info at half the size, and the smaller copies of both */
const TEXEL = 4 * 1.25 * (4 / 3);
/** what one set may take: on screen, and in a 4K export */
const BUDGET = 260e6;
const BUDGET_BIG = 900e6;
/** of that, kept for the letters of a set that has places for words, whatever the words are: so new words never change how sharp the set is */
const WORDS = 45e6;
const WORDS_BIG = 150e6;
/** the longest side, and the most texels of one picture (the painter's own limit) */
const SIDE = 4096;
const TEXELS = 11.5e6;
/** a little finer than the screen, so turning and sliding stay crisp */
const FINE = 1.12;

/* ───────── shared between the sets on one renderer ───────── */

interface Shared {
  painters: Map<string, { painter: Painter; used: number }>;
  pictures: Map<string, { p: Painted; used: number }>;
  blank: THREE.DataTexture;
  /** one picture is painted at a time: two sets share a painter, and its scratch pages */
  turn: Promise<void>;
}
const contexts = new WeakMap<THREE.WebGLRenderer, Shared>();
function sharedOf(r: THREE.WebGLRenderer): Shared {
  let s = contexts.get(r);
  if (!s) {
    // nothing glows, no paint stands up, everything is laid at the same moment
    const blank = new THREE.DataTexture(new Uint8Array([128, 0, 128, 128]), 1, 1);
    blank.needsUpdate = true;
    contexts.set(r, (s = { painters: new Map(), pictures: new Map(), blank, turn: Promise.resolve() }));
  }
  return s;
}

/* ───────── handing the time back ───────── */

const channel = typeof MessageChannel !== 'undefined' ? new MessageChannel() : null;
const waiting: (() => void)[] = [];
if (channel) channel.port1.onmessage = () => waiting.shift()?.();
const soon = () =>
  new Promise<void>((r) => {
    if (!channel) return void setTimeout(r, 0);
    waiting.push(r);
    channel.port2.postMessage(0);
  });
/** the next frame, or soon after when the page isn't being shown */
const nextFrame = () =>
  new Promise<void>((r) => {
    const timer = setTimeout(done, 60);
    const raf = requestAnimationFrame(done);
    function done() {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      r();
    }
  });

/* ───────── how sharp each picture has to be ───────── */

const area = (l: Leaf, bounds: number[]) => bounds[l.n * 2] * bounds[l.n * 2 + 1];

/** texels a unit of its own space for every picture, for an output of this size. `more`: shots made to read by, besides the set's own */
export function sharpness(set: PaintedSet, leaves: Leaf[], style: Style, w: number, h: number, budget: number, more: number[] = []): Float64Array {
  const aspect = w / h;
  const want = new Float64Array(leaves.length).fill(0.12);
  const bounds: number[] = [];
  for (const l of leaves) {
    const b = boundsOf(l.shapes, style);
    bounds.push(b[2], b[3]);
  }
  const soft = new Map(set.layers.map((l) => [l.z, l.soft ?? 0]));
  const air = new Set(set.layers.filter((l) => l.kind === 'air').map((l) => l.near));
  for (const i of [...set.shots.keys(), ...more]) {
    const f = fitShot(set, i, aspect);
    for (const u of [0, 0.5, 1]) {
      const v = between(f, u);
      for (const l of leaves) {
        const s = seenAt(v, l.z);
        const px = h / (2 * s.hh);
        if (air.has(l.z) && l.covers[2] < 1200) {
          // falling things can be anywhere, at their biggest where they are nearest
          want[l.n] = Math.max(want[l.n], (px / (1 + l.z)) * scaleOf(l.rest) * l.grows);
          continue;
        }
        const room = s.hh * 0.25 + 30;
        const [x, y, cw, ch] = l.goes?.covers ?? l.covers;
        if (x > s.x + s.hh * aspect + room || x + cw < s.x - s.hh * aspect - room || y > s.y + s.hh + room || y + ch < s.y - s.hh - room) continue;
        want[l.n] = Math.max(want[l.n], px * scaleOf(l.rest) * l.grows * (l.goes?.grows ?? 1));
      }
    }
  }
  for (const l of leaves) {
    const [bw, bh] = [bounds[l.n * 2], bounds[l.n * 2 + 1]];
    // out of focus needs no detail
    const k = (want[l.n] * FINE) / (1 + 5 * (soft.get(l.z) ?? 0));
    want[l.n] = Math.min(k, SIDE / Math.max(bw, bh, 1), Math.sqrt(TEXELS / Math.max(1, bw * bh)), 14);
  }
  // over budget: the biggest give way first, down to a common size
  const bytes = (cap: number) => leaves.reduce((s, l) => s + Math.min(cap, area(l, bounds) * want[l.n] ** 2 * TEXEL), 0);
  if (bytes(Infinity) > budget) {
    let lo = 0;
    let hi = TEXELS * TEXEL;
    for (let k = 0; k < 30; k++) {
      const m = (lo + hi) / 2;
      if (bytes(m) > budget) hi = m;
      else lo = m;
    }
    for (const l of leaves) want[l.n] = Math.min(want[l.n], Math.sqrt(lo / Math.max(1, area(l, bounds) * TEXEL)));
  }
  return want;
}

/* ───────── one set on one renderer ───────── */

/** a picture the words need (words.ts): a letter, or paint over old ones */
export interface Wanted {
  /** what it is: the same key is the same picture */
  key: string;
  shapes: Shape[];
  box: Box;
  /** where it is used at its biggest, and everywhere it is used */
  rest: Mat;
  covers: Box;
  z: number;
  /** the way to the light */
  lamp: [number, number];
  seed: number;
}

interface Held {
  key: string;
  px: number;
  p: Painted;
}

export class Shelf {
  /** the set's own pictures, then those of the words, as they were asked for */
  readonly leaves: Leaf[];
  /** how many of them are the set's own */
  private readonly own: number;
  private readonly words = new Map<string, { leaf: Leaf; lamp: [number, number]; box: Box; uses: Map<boolean, Wanted> }>();
  private readonly lamps = new Map<number, [number, number]>();
  private readonly set: PaintedSet;
  private readonly style: Style;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly shared: Shared;
  private readonly styleKey: string;
  private readonly held: (Held | null)[];
  private readonly quick: (Painted | null)[];
  private readonly names: string[];
  private painterNow: Painter | null = null;
  private px: number[] | null = null;
  private size = { w: 0, h: 0 };
  private job: Promise<void> | null = null;
  private hurried = false;
  private gone = false;
  /** it is being shown, painted or not */
  seen = false;
  /** ms spent painting on this thread, and how many pictures were painted, for the notes */
  readonly spent = { ms: 0, pictures: 0, longest: 0 };

  constructor(set: PaintedSet, cast: Record<string, Item>, style: Style, renderer: THREE.WebGLRenderer) {
    this.set = set;
    this.style = style;
    this.renderer = renderer;
    this.shared = sharedOf(renderer);
    // (the finish and the words about the style change nothing that is painted)
    const { finish: _f, manner: _m, people: _p, name: _n, ...paints } = style;
    this.styleKey = JSON.stringify(paints);
    this.leaves = [...treesOf(set, cast).leaves];
    this.own = this.leaves.length;
    this.held = this.leaves.map(() => null);
    this.quick = this.leaves.map(() => null);
    this.names = this.leaves.map((l) => this.nameOf(l));
  }

  private nameOf(l: Leaf): string {
    const { light } = this.set;
    return `${this.styleKey}|${JSON.stringify([l.shapes, l.colour ?? '', l.seed, this.lampOf(l).map(Math.round), light.colour, light.dark, light.strength])}`;
  }

  /**
   * The pictures the words need now, for one shape of frame (`tall`). Those it has stay as they are, new ones
   * join and are painted with the next `want`; nothing of the set itself is touched.
   */
  letters(list: Wanted[], tall: boolean): Map<string, Leaf> {
    for (const w of this.words.values()) w.uses.delete(tall);
    const out = new Map<string, Leaf>();
    for (const w of list) {
      let had = this.words.get(w.key);
      if (!had) {
        const leaf: Leaf = { n: this.leaves.length, shapes: w.shapes, seed: w.seed, box: w.box, rest: w.rest, grows: 1, z: w.z, covers: w.covers, glows: w.shapes.some((s) => (s.glow ?? 0) > 0) };
        this.words.set(w.key, (had = { leaf, lamp: w.lamp, box: w.box, uses: new Map() }));
        this.lamps.set(leaf.n, w.lamp);
        this.leaves.push(leaf);
        this.held.push(null);
        this.quick.push(null);
        this.names.push(this.nameOf(leaf));
        this.px?.push(0);
      }
      had.uses.set(tall, w);
      out.set(w.key, had.leaf);
    }
    for (const w of this.words.values()) {
      const uses = [...w.uses.values()];
      if (!uses.length) continue;
      // (a phone's frame and a wide one on the same stage: sharp enough for both)
      w.leaf.rest = uses.reduce((m, u) => (scaleOf(u.rest) > scaleOf(m) ? u.rest : m), uses[0].rest);
      w.leaf.covers = uses.reduce((b, u) => join(b, u.covers), uses[0].covers);
    }
    // letters nothing is written with any more go once they are many
    const idle = [...this.words.values()].filter((w) => !w.uses.size && this.held[w.leaf.n]);
    if (idle.length > 80) {
      for (const w of idle) {
        this.drop(this.held[w.leaf.n]!);
        this.held[w.leaf.n] = null;
      }
    }
    if (this.px) this.sizeWords();
    return out;
  }

  /** frames the words are seen in, by shape, and the shots made for reading them there */
  private readonly frames = new Map<string, { w: number; h: number; made: number[] }>();
  shown(w: number, h: number, made: number[]) {
    const key = (w / h).toFixed(1);
    const had = this.frames.get(key);
    if (had && had.w >= w && made.every((k) => had.made.includes(k))) return;
    this.frames.set(key, { w: Math.max(w, had?.w ?? 0), h: Math.max(h, had?.h ?? 0), made: [...new Set([...(had?.made ?? []), ...made])] });
    if (this.px) this.sizeWords();
  }

  /** how sharp the letters have to be, inside what is kept for them */
  private sizeWords() {
    const used = [...this.words.values()].filter((x) => x.uses.size).map((x) => x.leaf);
    if (!used.length || !this.px) return;
    const list = used.map((l, n) => ({ ...l, n }));
    for (const l of used) this.px[l.n] = 0;
    for (const { w, h, made } of this.frames.values()) {
      const px = sharpness(this.set, list, this.style, w, h, w * h > 4e6 ? WORDS_BIG : WORDS, made);
      used.forEach((l, i) => (this.px![l.n] = Math.max(this.px![l.n], px[i])));
    }
  }

  get painter(): Painter {
    if (!this.painterNow) {
      let had = this.shared.painters.get(this.styleKey);
      if (!had) this.shared.painters.set(this.styleKey, (had = { painter: new Painter(this.renderer, this.style), used: 0 }));
      had.used++;
      this.painterNow = had.painter;
    }
    return this.painterNow;
  }

  private lampOf(l: Leaf): [number, number] {
    return this.lamps.get(l.n) ?? this.lampFor(l.rest);
  }
  /** the light, moved into a picture's own space */
  private lampFor(m: Mat): [number, number] {
    const [a, b, c, d, e, f] = m;
    const det = a * d - b * c || 1e-6;
    const x = this.set.light.from[0] - e;
    const y = this.set.light.from[1] - f;
    // (a picture far smaller than the page would put it absurdly far off: only the way there counts)
    const p: [number, number] = [(d * x - c * y) / det, (a * y - b * x) / det];
    const far = Math.hypot(...p);
    const k = far > 4000 ? 4000 / far : 1;
    return [p[0] * k, p[1] * k];
  }

  /** the picture as it is now: painted, or a flat stand-in, or nothing yet */
  picture(n: number): Painted | null {
    return this.held[n]?.p ?? this.quick[n];
  }
  get ready() {
    return this.leaves.every((l) => this.held[l.n] || !this.asked(l.n));
  }
  /** is it in use: the set's own always, a letter as long as something is written with it */
  private asked(n: number) {
    if (n < this.own) return true;
    for (const w of this.words.values()) if (w.leaf.n === n) return w.uses.size > 0;
    return false;
  }
  get bytes() {
    return this.held.reduce((s, h) => s + (h?.p.bytes ?? 0), 0) + this.quick.reduce((s, q) => s + (q?.bytes ?? 0), 0);
  }
  /** texels a unit, for the notes and the shader */
  sharp(n: number) {
    return this.held[n]?.px ?? 0.2;
  }

  /**
   * Paint what is missing (or not sharp enough) for an output of this size. The same promise while it is at it.
   * `hurry`: nothing is playing, so take bigger bites.
   */
  want(w: number, h: number, hurry = false): Promise<void> {
    if (hurry) this.hurried = true;
    w = Math.max(16, w);
    h = Math.max(16, h);
    const bigger = !this.px || w > this.size.w * 1.12 || h > this.size.h * 1.12;
    if (bigger) {
      // sharp enough for both the size it had and the new one (a window that is dragged tall and wide)
      const big = w * h > 4e6;
      const kept = this.set.surfaces?.length ? (big ? WORDS_BIG : WORDS) : 0;
      const next = [...sharpness(this.set, this.leaves.slice(0, this.own), this.style, w, h, (big ? BUDGET_BIG : BUDGET) - kept, [...this.frames.values()].flatMap((f) => f.made))];
      const was = this.px;
      if (was) for (let i = 0; i < next.length; i++) next[i] = Math.max(next[i], Math.min(was[i], this.held[i]?.px ?? 0));
      for (let i = next.length; i < this.leaves.length; i++) next.push(was?.[i] ?? 0);
      this.px = next;
      this.size = { w: Math.max(w, this.size.w), h: Math.max(h, this.size.h) };
      this.sizeWords();
    }
    if (!this.job && this.missing().length) {
      this.job = this.paint().finally(() => {
        this.job = null;
      });
    }
    return this.job ?? Promise.resolve();
  }

  private missing(): number[] {
    const px = this.px!;
    const out: number[] = [];
    const short = (n: number) => (this.held[n]?.px ?? -1) < px[n] / 1.2;
    for (let n = 0; n < this.own; n++) if (short(n)) out.push(n);
    for (const { leaf, uses } of this.words.values()) if (uses.size && short(leaf.n)) out.push(leaf.n);
    return out;
  }

  private async paint(): Promise<void> {
    // never inside the frame that asked for it
    await soon();
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const rest = async () => {
      if (this.hurried) return soon();
      // let the graphics card finish this bite before giving it the next, or the picture on screen waits for it
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      await nextFrame();
      let late = 0;
      for (; sync && late < 12 && gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED; late++) await nextFrame();
      if (sync) gl.deleteSync(sync);
      // a step that is quick to ask for can be slow to draw: fewer at a time when the last lot took over a frame
      bite = late ? Math.max(1, Math.floor(bite / (1 + late))) : Math.min(48, bite + 1 + Math.floor(bite / 3));
      steps = 0;
    };
    let bite = 2;
    let steps = 0;
    let began = performance.now();
    const over = () => performance.now() - began > (this.hurried ? 45 : 4) || (!this.hurried && ++steps >= bite);
    const pause = async () => {
      this.spent.longest = Math.max(this.spent.longest, performance.now() - began);
      this.spent.ms += performance.now() - began;
      await rest();
      began = performance.now();
    };
    // if it is on screen already, first something to see: what isn't painted yet in flat colour
    let stood = false;
    const standIn = async () => {
      if (stood || !this.seen || this.hurried) return;
      stood = true;
      for (const l of this.leaves) {
        if (this.gone) return;
        if (!this.held[l.n] && !this.quick[l.n] && this.asked(l.n)) this.quick[l.n] = quickPaint(l.shapes, this.style, l.colour, (l.n < this.own ? 0.25 : 1) * scaleOf(l.rest), this.shared.blank);
        if (over()) await pause();
      }
    };
    await standIn();
    // the shaders this style paints with, compiled out of the way
    await this.painter.ready();
    if (this.gone) return;
    began = performance.now();
    // what covers most of the frame first
    for (let round = 0; round < 4; round++) {
      const todo = this.missing().sort((a, b) => this.leaves[b].covers[2] * this.leaves[b].covers[3] - this.leaves[a].covers[2] * this.leaves[a].covers[3]);
      if (!todo.length) break;
      for (const n of todo) {
        await standIn();
        if (this.gone || gl.isContextLost()) return;
        const px = this.px![n];
        // (sharpness in steps, so two sets that want nearly the same share it)
        const step = Math.pow(2, Math.ceil(Math.log2(px) * 4) / 4);
        const fine = Math.min(step, px * 1.12);
        const key = `${this.names[n]}|${fine.toFixed(3)}`;
        const had = this.shared.pictures.get(key);
        if (had) {
          this.take(n, key, fine, had.p);
          continue;
        }
        const leaf = this.leaves[n];
        const from = this.lampOf(leaf);
        const before = this.shared.turn;
        let release = () => {};
        this.shared.turn = new Promise((r) => (release = r));
        await before;
        began = performance.now();
        try {
          if (this.gone) return;
          // (another set may have painted it while this one waited)
          const since = this.shared.pictures.get(key);
          if (since) {
            this.take(n, key, fine, since.p);
            continue;
          }
          // a big one starts carefully
          if (leaf.covers[2] * leaf.covers[3] * (fine / Math.max(1e-3, scaleOf(leaf.rest))) ** 2 > 1.5e6) bite = Math.min(bite, 2);
          const done = await this.one(leaf, from, fine, over, pause);
          if (!done) return;
          this.spent.pictures++;
          this.take(n, key, fine, done);
        } finally {
          release();
        }
      }
    }
    this.spent.ms += performance.now() - began;
    for (let i = 0; i < this.quick.length; i++) {
      if (!this.held[i]) continue;
      this.quick[i]?.dispose();
      this.quick[i] = null;
    }
  }

  /** paint one picture, handing back in between. Null when the set was put away meanwhile */
  private async one(leaf: Leaf, from: [number, number], px: number, over: () => boolean, pause: () => Promise<void>): Promise<Painted | null> {
    const was = this.renderer.getRenderTarget();
    const it = this.painter.paintSteps(leaf.shapes, { ...this.set.light, from }, { px, seed: leaf.seed, colour: leaf.colour });
    for (;;) {
      if (this.gone) {
        it.return(undefined as never);
        return null;
      }
      const r = it.next();
      this.renderer.setRenderTarget(was);
      if (r.done) {
        if (!this.gone) return r.value;
        r.value.dispose();
        return null;
      }
      if (over()) await pause();
    }
  }

  private take(n: number, key: string, px: number, p: Painted) {
    const s = this.shared.pictures.get(key);
    if (s) s.used++;
    else this.shared.pictures.set(key, { p, used: 1 });
    const old = this.held[n];
    this.held[n] = { key, px, p };
    if (old) this.drop(old);
  }
  private drop(h: Held) {
    const s = this.shared.pictures.get(h.key);
    if (!s || --s.used > 0) return;
    this.shared.pictures.delete(h.key);
    s.p.dispose();
  }

  dispose() {
    if (this.gone) return;
    this.gone = true;
    for (const h of this.held) if (h) this.drop(h);
    this.held.fill(null);
    for (const q of this.quick) q?.dispose();
    this.quick.fill(null);
    if (this.painterNow) {
      const p = this.shared.painters.get(this.styleKey);
      if (p && --p.used <= 0) {
        this.shared.painters.delete(this.styleKey);
        p.painter.dispose();
      }
      this.painterNow = null;
    }
  }
}
