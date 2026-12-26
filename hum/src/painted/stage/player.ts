/**
 * Draws one painted set for one graphics context: where everything is (tree.ts), as seen by the shot the
 * song is in (shots.ts), out of the painted pictures (shelf.ts), layer over layer, then the light, the paper
 * and the style's own finish over the whole.
 *
 * Every number comes from the song time, the set and the size of the frame. What is kept between frames is
 * only memory: pictures, buffers, compiled shaders.
 */
import * as THREE from 'three';
import { emptyFrame } from '../../audio/engine';
import type { FrameContext, SharedResources } from '../../core/types';
import { createBaseUniforms, updateBaseUniforms, type UniformMap } from '../../core/uniforms';
import { resolvePalette } from '../../core/palettes';
import { Coverage } from '../../scenes/three/coverage';
import { Story } from '../../scenes/three/story';
import { useStudio } from '../../state/store';
import type { Item, Layer, PaintedSet, Style } from '../format';
import { stretchAt } from '../looks';
import { noteCut } from '../../render/typeRoom';
import { readsIn } from '../letters/reads';
import { between, fitShot, inHand, seenAt, setupsOf, shotNow, shotOf, type View } from '../shots';
import { earsFor, LiveEars, signalAt, type Ears, type Place } from '../signals';
import { FILL_FRAG, FULL_VERT, GROUP_FRAG, ITEM_FRAG, ITEM_VERT, lastFrag, layerFrag, LIGHT_FRAG, MIRROR_FRAG, ROW, SPREAD_FRAG, TABLE_W, type Written } from './glsl';
import { pathBox } from './path';
import type { Shelf } from './shelf';
import { dice, hashText, scaleOf, times, treesOf, Walker, type Leaf, type Mat, type Node, type Sink } from './tree';
import { saying, write, type Lettered, type Lettering, type Sheet } from './words';

/** rows in the table: every copy of every picture in a frame */
const ROWS = 4096;
/** groups that can fade as one picture in the same frame; past that they fade part by part */
const GROUPS = 6;
/** copies are drawn in their own order (each in front of the last) up to this many runs in a set */
const RUNS = 700;

const rgb = (hex: string) => new THREE.Vector3(parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** a colour's name as GLSL can say it */
export const colourName = (n: string) => n.replace(/[^A-Za-z0-9_]/g, '_');

/** how much of the air is over a depth, when the set doesn't say: the sky itself is mostly spared */
export const airAt = (z: number, amount: number) => amount * (z >= 20 ? 0.2 : 0.78 * (1 - Math.exp(-Math.max(0, z) * 0.22)));

type Op =
  /** `words`: letters, which keep their place when a crowd is gathered up */
  | { do: 'run'; leaf: Leaf; row: number; count: number; words?: true }
  | { do: 'full'; mesh: THREE.Mesh }
  | { do: 'mirror'; mesh: THREE.Mesh; layer: Extract<Layer, { kind: 'mirror' }>; line: number; quiet: number }
  | { do: 'open'; alpha: number }
  | { do: 'close' };

const OVER = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor } as const;
const SCREEN = { ...OVER, blendDst: THREE.OneMinusSrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;

/** a picture and the light in it */
function twoTargets(w: number, h: number) {
  const rt = new THREE.WebGLRenderTarget(w, h, { count: 2, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  rt.textures[1].type = THREE.UnsignedByteType;
  return rt;
}

/** compile a written shader by itself first, so its mistakes can be told in its own words. null: it is fine */
async function mistakesIn(gl: WebGL2RenderingContext, w: Written): Promise<string | null> {
  const s = gl.createShader(gl.FRAGMENT_SHADER);
  if (!s) return null;
  gl.shaderSource(s, `#version 300 es\n${w.source}`);
  gl.compileShader(s);
  // (asking straight away would wait for the compiler, and so would the song)
  await new Promise((r) => setTimeout(r, 0));
  const ok = gl.getShaderParameter(s, gl.COMPILE_STATUS) || gl.isContextLost();
  const log = ok ? null : (gl.getShaderInfoLog(s) ?? 'it does not compile').replace(/\0/g, '').trim();
  gl.deleteShader(s);
  if (log === null) return null;
  const all = log.split('\n').map((l) => {
    const m = /^ERROR: \d+:(\d+):\s*(.*)$/.exec(l.trim());
    return m ? { line: Number(m[1]) - w.before - 1, says: m[2] } : { line: 0, says: l.trim() };
  });
  // what breaks after its own last line is only because of what broke in it
  const own = all.filter((l) => l.line >= 1 && l.line <= w.lines);
  return (own.length ? own.map((l) => `line ${l.line}: ${l.says}`) : all.map((l) => l.says)).slice(0, 6).join('\n');
}

export interface PlayOptions {
  /** 1..n: that shot, held at `through`. 0: the song's own edit */
  shot: number;
  through: number;
  /** life in the camera, 0..1 */
  hand: number;
}

export class Player {
  readonly set: PaintedSet;
  readonly shelf: Shelf;
  private readonly lettering: Lettering;
  /** what the compiler said about written GLSL, in plain sentences */
  readonly errors: string[] = [];
  private readonly style: Style;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly trees: Node[][];
  private readonly live = new LiveEars();
  private readonly story = new Story();
  private readonly coverage;
  private readonly base: UniformMap;
  private readonly sound = emptyFrame();
  private readonly palette;

  private table: THREE.DataTexture;
  private cells = new Float32Array(ROWS * ROW);
  private rows = 0;
  private ops: Op[] = [];

  private readonly corner: THREE.BufferAttribute;
  private readonly index: THREE.BufferAttribute;
  private readonly full: THREE.BufferGeometry;
  private readonly itemMat: THREE.RawShaderMaterial;
  private readonly pool: { mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry }[] = [];
  private readonly room = new THREE.Scene();
  private readonly eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly mats: THREE.Material[] = [];
  /** the mesh of each layer that isn't drawn, by its place in the set (null: its code doesn't compile) */
  private readonly sheets: (THREE.Mesh | null)[];
  private readonly masks: THREE.Texture[] = [];
  private readonly airs: (Float32Array | null)[];
  private readonly fill: THREE.Mesh;
  private readonly group: THREE.Mesh;
  private readonly spread: THREE.Mesh;
  private last: THREE.Mesh;
  private pic: THREE.WebGLRenderTarget | null = null;
  private under: THREE.WebGLRenderTarget | null = null;
  private mirrored: THREE.WebGLRenderTarget | null = null;
  private glow: THREE.WebGLRenderTarget[] = [];

  private readonly cam = {
    uView: { value: new THREE.Vector4() },
    uLens: { value: new THREE.Vector4(1, 0, 500, 1) },
    uTilt: { value: new THREE.Vector2(1, 0) },
    uFlip: { value: new THREE.Vector2(1, 0) },
  };
  private readonly paper = { value: null as THREE.Texture | null };
  private readonly boil = { value: new THREE.Vector3() };
  private readonly all = { value: 1 };
  /** for the notes */
  readonly counts = { runs: 0, rows: 0, passes: 0 };
  readonly now = { shot: '', view: null as View | null };
  private checked: Promise<void> | null = null;

  constructor(set: PaintedSet, cast: Record<string, Item>, style: Style, shelf: Shelf, lettering: Lettering, renderer: THREE.WebGLRenderer, shared: SharedResources) {
    this.set = set;
    this.style = style;
    this.shelf = shelf;
    this.lettering = lettering;
    this.renderer = renderer;
    this.trees = treesOf(set, cast).trees;
    this.coverage = new Coverage(setupsOf(set));
    this.base = createBaseUniforms(shared, []);
    const c = Object.values(style.colours);
    this.palette = resolvePalette({ id: 'painted', name: style.name, bg: style.paper.colour, fg: c[0] ?? '#222222', accent: c[1] ?? '#884422', accent2: c[2] ?? '#224488', muted: c[3] ?? '#888888' });
    this.paper.value = shelf.painter.paper;

    this.table = this.tableOf(ROWS);
    this.room.matrixWorldAutoUpdate = false;
    this.corner = new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3);
    this.index = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 2, 1, 3]), 1);
    this.full = new THREE.BufferGeometry();
    this.full.setAttribute('position', this.corner);
    this.full.setIndex(this.index);

    this.itemMat = this.keep(
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: ITEM_VERT,
        fragmentShader: ITEM_FRAG,
        ...OVER,
        side: THREE.DoubleSide,
        uniforms: {
          ...this.cam,
          uTable: { value: this.table },
          uPaper: this.paper,
          uBoil: this.boil,
          uAll: this.all,
          uRow: { value: 0 },
          uBox: { value: new THREE.Vector4() },
          uPic: { value: null },
          uInfo: { value: null },
          uPx: { value: 1 },
          uRake: { value: 0 },
          uLamp: { value: new THREE.Vector2(...set.light.from) },
          uAir: { value: rgb(this.hex(set.air.colour)) },
        },
      }),
    );
    this.fill = this.quad(FILL_FRAG, { uColour: { value: rgb(style.paper.colour) } }, { blending: THREE.NoBlending });
    this.group = this.quad(GROUP_FRAG, { uPic: { value: null }, uLit: { value: null }, uAll: { value: 1 } }, OVER);
    this.spread = this.quad(SPREAD_FRAG, { uPic: { value: null }, uStep: { value: new THREE.Vector2() } }, { blending: THREE.NoBlending });
    this.last = this.lastMesh(undefined);
    this.sheets = set.layers.map((l) => this.sheet(l));
    this.airs = set.layers.map((l) => (l.kind === 'air' ? this.scatter(l) : null));
  }

  private tableOf(rows: number) {
    this.cells = new Float32Array(rows * ROW);
    return new THREE.DataTexture(this.cells, TABLE_W, (rows * 4) / TABLE_W, THREE.RGBAFormat, THREE.FloatType);
  }
  /** the colour of a name in the style (or a plain hex) */
  private hex(name: string): string {
    if (Object.hasOwn(this.style.colours, name)) return this.style.colours[name];
    return /^#[0-9a-f]{6}$/i.test(name) ? name : '#888888';
  }
  private keep<M extends THREE.Material>(m: M): M {
    this.mats.push(m);
    return m;
  }
  private quad(fragment: string, uniforms: UniformMap, blend: Partial<THREE.MaterialParameters>): THREE.Mesh {
    const mat = this.keep(new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FULL_VERT, fragmentShader: fragment, depthTest: false, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...this.cam, ...uniforms }, ...blend }));
    const mesh = new THREE.Mesh(this.full, mat);
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
  private colours() {
    const names: string[] = [];
    const uniforms: UniformMap = {};
    for (const [n, hex] of Object.entries(this.style.colours)) {
      const id = colourName(n);
      if (names.includes(id)) continue;
      names.push(id);
      uniforms[`c_${id}`] = { value: rgb(hex) };
    }
    return { names, uniforms };
  }
  private lastMesh(finish: string | undefined): THREE.Mesh {
    const c = this.colours();
    const s = this.set.light;
    return this.quad(
      lastFrag(finish, c.names).source,
      {
        ...this.base,
        ...c.uniforms,
        uPaper: this.paper,
        uPic: { value: null },
        uNear: { value: null },
        uWide: { value: null },
        uGrain: { value: this.style.paper.grain },
        uZoom: { value: 1 },
        uLamp: { value: new THREE.Vector2(...s.from) },
        uLampAmount: { value: s.strength },
        uLampCol: { value: rgb(this.hex(s.colour)) },
        uDarkCol: { value: rgb(this.hex(s.dark)) },
      },
      { blending: THREE.NoBlending },
    );
  }

  private sheet(l: Layer): THREE.Mesh | null {
    const own = { uDepth: { value: 1 + l.z }, uAll: { value: 1 }, uShift: { value: new THREE.Vector4(0, 0, 1, 1) } };
    if (l.kind === 'light') {
      return this.quad(
        LIGHT_FRAG,
        { ...own, uPaper: this.paper, uTime: { value: 0 }, uBeam: { value: new THREE.Vector4(...l.at, ...(l.to ?? l.at)) }, uRadius: { value: Math.max(1, l.radius) }, uIsBeam: { value: l.to ? 1 : 0 }, uColour: { value: rgb(this.hex(l.colour)) } },
        SCREEN,
      );
    }
    if (l.kind === 'mirror') {
      const mask = l.in ? this.maskOf(l.in) : null;
      return this.quad(
        MIRROR_FRAG,
        {
          ...own,
          uPaper: this.paper,
          uPic: { value: null },
          uLit: { value: null },
          uTime: { value: 0 },
          uLine: { value: l.y },
          uRipple: { value: l.ripple },
          uTint: { value: rgb(this.hex(l.tint)) },
          uTint2: { value: 0.28 },
          uHasMask: { value: mask ? 1 : 0 },
          uMask: { value: mask?.tex ?? null },
          uMaskBox: { value: mask ? new THREE.Vector4(...mask.box) : new THREE.Vector4(0, 0, 1, 1) },
        },
        OVER,
      );
    }
    // (a written layer joins once it is known to compile, see check)
    return null;
  }

  private maskOf(d: string) {
    const b = pathBox(d);
    if (!b) return null;
    const box: [number, number, number, number] = [b[0] - 8, b[1] - 8, b[2] + 16, b[3] + 16];
    const k = Math.min(1024 / Math.max(box[2], box[3]), 1);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(2, Math.ceil(box[2] * k));
    canvas.height = Math.max(2, Math.ceil(box[3] * k));
    const g = canvas.getContext('2d')!;
    g.filter = 'blur(1.5px)';
    g.setTransform(canvas.width / box[2], 0, 0, canvas.height / box[3], (-box[0] * canvas.width) / box[2], (-box[1] * canvas.height) / box[3]);
    g.fill(new Path2D(d));
    const tex = new THREE.CanvasTexture(canvas);
    tex.flipY = false;
    tex.colorSpace = THREE.NoColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    this.masks.push(tex);
    return { tex, box };
  }

  /** compile the written GLSL, leaving out what doesn't. Once; the same promise every time */
  check(): Promise<void> {
    return (this.checked ??= this.compile());
  }
  private async compile() {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const c = this.colours();
    const jobs: Promise<unknown>[] = [];
    const ahead = (mesh: THREE.Mesh) => {
      const was = this.renderer.getRenderTarget();
      this.renderer.setRenderTarget(this.targets(16, 16).pic);
      const scene = new THREE.Scene();
      scene.children = [mesh];
      jobs.push(this.renderer.compileAsync(scene, this.eye).catch(() => undefined));
      this.renderer.setRenderTarget(was);
    };
    for (const [i, l] of this.set.layers.entries()) {
      if (l.kind !== 'shader') continue;
      const w = layerFrag(l.code, c.names);
      const wrong = await mistakesIn(gl, w);
      if (this.over) return;
      if (wrong) {
        this.errors.push(`The GLSL of layer "${l.id}" doesn't compile, so it is left out. ${wrong}`);
        continue;
      }
      const mesh = this.quad(
        w.source,
        { ...this.base, ...c.uniforms, uPaper: this.paper, uDepth: { value: 1 + l.z }, uAll: { value: 1 }, uShift: { value: new THREE.Vector4(0, 0, 1, 1) }, uVeil: { value: rgb(this.hex(this.set.air.colour)) }, uVeilAmount: { value: l.air ?? 0 }, uBright: { value: 0 } },
        OVER,
      );
      ahead(mesh);
      this.sheets[i] = mesh;
    }
    if (this.style.finish) {
      const w = lastFrag(this.style.finish, c.names);
      const wrong = await mistakesIn(gl, w);
      if (this.over) return;
      if (wrong) this.errors.push(`The GLSL of the style's finish doesn't compile, so the picture is shown without it. ${wrong}`);
      else this.last = this.lastMesh(this.style.finish);
    }
    ahead(new THREE.Mesh(this.full, this.itemMat));
    await Promise.all(jobs);
  }

  /** where each thing in the air is, in shares of the space it falls through: x, y, depth, luck */
  private scatter(l: Extract<Layer, { kind: 'air' }>): Float32Array {
    const rnd = dice(hashText(`${this.set.id}/${l.id}`));
    const list = Array.from({ length: l.n }, () => [rnd(), rnd(), rnd(), rnd()]);
    const lo = Math.max(-0.8, Math.min(l.near, l.far));
    const hi = Math.max(lo + 0.01, Math.max(l.near, l.far));
    for (const p of list) p[2] = lo + (hi - lo) * Math.pow(p[2], 0.8);
    // far to near
    list.sort((a, b) => b[2] - a[2]);
    return Float32Array.from(list.flat());
  }

  /* ───────── a moment ───────── */

  private readonly timeNow: Place = { shot: 0, here: 0, cut: 0, from: 0 };

  /** which shot, how far through it, and the camera */
  private film(frame: FrameContext, o: PlayOptions, sceneId: string, aspect: number, lettered: Lettered | null): { view: View; index: number; place: Place; t: number; mid: View } {
    const a = frame.analysis;
    const t = frame.audio.time;
    const place = this.timeNow;
    const set = this.set;
    let index: number;
    let u: number;
    if (a?.sections.length) {
      const on = stretchAt(sceneId, t);
      // while a line is sung, only what can read it is on
      const n = shotNow(a, set, t, aspect, lettered ? readsIn(set, lettered.writing) : null, on);
      index = n.index;
      u = n.u;
      place.shot = clamp01((t - n.start) / Math.max(0.1, n.end - n.start));
      place.cut = n.start;
      const sec = on ?? a.sections.find((s) => t < s.end) ?? a.sections[a.sections.length - 1];
      place.here = clamp01((t - sec.start) / Math.max(0.1, sec.end - sec.start));
      place.from = sec.start;
    } else {
      const c = this.coverage.at(frame);
      index = Math.max(0, set.shots.findIndex((s) => s.id === c.id));
      u = c.pose.u;
      place.shot = clamp01(c.tau / 8);
      place.cut = t - c.tau;
      place.here = frame.feel.sectionT;
      place.from = 0;
    }
    if (o.shot >= 1) {
      index = Math.min(set.shots.length, Math.round(o.shot)) - 1;
      u = clamp01(o.through);
      place.shot = u;
      place.cut = t - u * 6;
    }
    const f = fitShot(set, index, aspect);
    return { view: inHand(between(f, u), t, o.hand), index, place, t, mid: between(f, 0.5) };
  }

  /** the shot the last frame was drawn from */
  private wasAt: number | null = null;

  render(frame: FrameContext, target: THREE.WebGLRenderTarget | null, o: PlayOptions, sceneId: string) {
    const r = this.renderer;
    const w = Math.max(2, frame.width);
    const h = Math.max(2, frame.height);
    const aspect = w / h;
    const a = frame.analysis;
    let ears: Ears;
    if (a?.sections.length) ears = earsFor(a, useStudio.getState().lyrics);
    else {
      this.live.frame = frame;
      this.live.story = this.story.at(frame);
      ears = this.live;
    }
    const { lyrics, lyricStyle } = useStudio.getState();
    const lettered = lyricStyle === 'off' ? null : this.lettering.now(sceneId, lyrics, w, h);
    const { view, index, place, t, mid } = this.film(frame, o, sceneId, aspect, lettered);
    // the words are read against the new picture at once
    if (this.wasAt !== null && this.wasAt !== index) noteCut(r);
    this.wasAt = index;
    this.now.shot = shotOf(this.set, index)?.id ?? '';
    this.now.view = view;
    // things are drawn a few times a second (the middle of each drawing's time, so a hit is never late by much)
    const steps = this.style.steps;
    const moved = steps > 0 ? (Math.floor(t * steps + 1e-6) + 0.5) / steps : t;

    const c = this.cam;
    c.uView.value.set(view.rx, view.ry, view.cx - view.rx, view.cy - view.ry);
    c.uLens.value.set(1 + view.z, view.into, ((view.h * (1 + view.z)) / Math.max(0.02, 1 + view.z - view.into)) / 2, aspect);
    const tilt = (view.tilt * Math.PI) / 180;
    c.uTilt.value.set(Math.cos(tilt), Math.sin(tilt));
    c.uFlip.value.set(1, 0);
    const { rate, amount } = this.style.boil;
    this.boil.value.set(rate > 0 ? Math.floor(t * rate + 1e-6) % 997 : 0, rate > 0 ? amount : 0, 0);

    ears.hear(this.sound, moved);
    updateBaseUniforms(this.base, { width: w, height: h, time: moved, audio: this.sound, palette: this.palette, feel: ears.feelAt(moved) });
    const s = ears.storyAt(moved);
    this.base.uStory.value = s.p;
    this.base.uRise.value = s.rise;
    this.base.uPeak.value = s.peak;
    this.base.uFall.value = s.fall;
    this.base.uTurns.value = s.turns;

    this.lay(ears, moved, place, view, mid, aspect, lettered, t);
    this.table.needsUpdate = true;

    const was = { auto: r.autoClear, colour: r.getClearColor(new THREE.Color()), alpha: r.getClearAlpha(), target: r.getRenderTarget() };
    r.autoClear = false;
    const { pic } = this.targets(w, h);
    this.run(pic, w, h, false, this.ops.length);
    this.finishTo(target, pic, w, h, view);
    r.autoClear = was.auto;
    r.setClearColor(was.colour, was.alpha);
    r.setRenderTarget(was.target);
  }

  /* ───────── laying it out ───────── */

  /** `sung`: the song's own time, which the words keep to (`t` goes in steps, when the style draws so many pictures a second) */
  private lay(ears: Ears, t: number, place: Place, view: View, mid: View, aspect: number, lettered: Lettered | null, sung: number) {
    // a wall full of words has rows of its own: what stands nearest is laid down last, and must not go short
    if (lettered && ROWS + lettered.rows > this.cells.length / ROW) {
      this.table.dispose();
      this.table = this.tableOf(ROWS + Math.ceil(lettered.rows / 512) * 512);
      this.itemMat.uniforms.uTable.value = this.table;
    }
    this.rows = 0;
    const ops: Op[] = (this.ops = []);
    const set = this.set;
    let groups = 0;
    let open = false;
    let z = 0;
    let soft = 0;
    let air = 0;
    let solid = 1;
    let words = false;
    const cells = this.cells;
    const most = cells.length / ROW;
    const put = (leaf: Leaf, m: Mat, depth: number, alpha: number, light: number, drawn: number, luck: number) => {
      if (this.rows >= most || !this.shelf.picture(leaf.n)) return;
      const n = this.rows * ROW;
      // (edge on there is nothing to see. A wing on its way through flat is as long as ever: its longer side counts)
      if (scaleOf(m) < 1e-3) return;
      const size = Math.max(Math.hypot(m[0], m[1]), Math.hypot(m[2], m[3]));
      cells[n] = m[0];
      cells[n + 1] = m[1];
      cells[n + 2] = m[2];
      cells[n + 3] = m[3];
      cells[n + 4] = m[4];
      cells[n + 5] = m[5];
      cells[n + 6] = depth;
      cells[n + 7] = 0;
      cells[n + 8] = alpha;
      cells[n + 9] = light;
      cells[n + 10] = drawn;
      cells[n + 11] = air;
      // what the camera has all but reached goes out of focus on its way past
      const near = 1 + depth - view.into;
      const blur = Math.max(soft, near < 0.45 && view.into > 0 ? (0.45 - near) * 1.6 : 0);
      cells[n + 12] = blur > 0.01 ? (blur * 15) / size : 0;
      cells[n + 13] = luck;
      cells[n + 15] = size;
      const last = ops[ops.length - 1];
      if (last?.do === 'run' && last.leaf === leaf && last.row + last.count === this.rows) last.count++;
      else ops.push(words ? { do: 'run', leaf, row: this.rows, count: 1, words } : { do: 'run', leaf, row: this.rows, count: 1 });
      this.rows++;
    };
    const passing = (depth: number) => {
      const near = 1 + depth - view.into;
      return near >= 0.3 || view.into <= 0 ? 1 : clamp01((near - 0.1) / 0.2);
    };
    const sink: Sink = {
      draw: (leaf, m, alpha, light, drawn, luck) => put(leaf, m, z, alpha * solid, light, drawn, luck),
      open: (alpha) => {
        open = groups < GROUPS;
        groups++;
        if (open) ops.push({ do: 'open', alpha: alpha * passing(z) });
        else solid *= alpha;
      },
      close: () => {
        if (open) ops.push({ do: 'close' });
        else solid = passing(z);
        open = false;
      },
    };
    const walker = new Walker(ears, t, place, sink);
    const pens = lettered?.pens;
    if (pens) {
      walker.pens = pens;
      walker.pen = (surface) => pens.at(surface, t, view, z, walker);
    }
    // what is written on a layer goes in its own depth and air, like the things painted on it
    const inscribe = (sheets: Sheet[], own: ReturnType<Walker['layer']>, dull: number) => {
      const was = soft;
      words = true;
      write(sheets, walker, sung, own.m, own.alpha, own.light, (leaf, m, alpha, light, drawn, blur, luck) => {
        soft = Math.max(dull, blur);
        put(leaf, m, z, alpha * solid, light, drawn, luck);
      });
      words = false;
      soft = was;
    };
    let spare = 0;
    const layer = (l: Layer, i: number, own: ReturnType<Walker['layer']>) => {
      const near = passing(l.z);
      if (own.alpha * near <= 0.003) return;
      z = l.z;
      soft = l.soft ?? 0;
      air = l.air ?? airAt(l.z, set.air.amount);
      if (l.kind === 'drawn') {
        solid = near;
        const from = ops.length;
        const on = lettered?.layers[i];
        if (on) {
          const dull = soft;
          const left = new Map([...on].map(([n, sheets]) => [n, () => inscribe(sheets, own, dull)] as const));
          const top = left.get(null);
          left.delete(null);
          walker.ahead = left as Map<Node, () => void>;
          walker.walk(this.trees[i], own.m, own.alpha, own.light, own.drawn);
          walker.ahead = null;
          // (what they stand behind isn't there now: nothing is in front of them)
          for (const f of left.values()) f();
          top?.();
          for (let k = from; k < ops.length; k++) if ((ops[k] as { words?: true }).words) spare++;
        } else walker.walk(this.trees[i], own.m, own.alpha, own.light, own.drawn);
        // a crowd of many-part copies would be thousands of calls: past the limit each part goes down for all copies at once
        if (ops.length - spare > RUNS) this.gather(ops, from);
        return;
      }
      if (l.kind === 'air') {
        this.blow(l, i, ears, t, place, view, mid, aspect, own.m, own.alpha * near, own.light, (leaf, m, depth, alpha, light, drawn, luck) => {
          air = l.air ?? airAt(depth, set.air.amount);
          // what falls right in front of the lens is out of focus, unless the set says how it is
          soft = l.soft ?? Math.max(0, Math.min(0.7, (-0.2 - depth) * 1.6));
          put(leaf, m, depth, alpha * passing(depth), light, drawn, luck);
        });
        return;
      }
      const mesh = this.sheets[i];
      if (!mesh) return;
      const u = (mesh.material as THREE.RawShaderMaterial).uniforms;
      u.uShift.value.set(own.m[4], own.m[5], own.m[0] || 1, own.m[3] || 1);
      if (l.kind === 'light') {
        u.uAll.value = clamp01(l.strength * own.alpha * near * (1 + own.light));
        u.uTime.value = t;
        ops.push({ do: 'full', mesh });
      } else if (l.kind === 'shader') {
        u.uAll.value = own.alpha * near;
        u.uBright.value = own.light;
        ops.push({ do: 'full', mesh });
      } else {
        u.uAll.value = clamp01(l.amount * own.alpha * near);
        u.uTime.value = t;
        u.uRipple.value = l.ripple * (1 + own.light);
        ops.push({ do: 'mirror', mesh, layer: l, line: l.y + own.m[5], quiet: 1 - 0.88 * (lettered?.layers[i] ? saying(lettered.layers[i]!.values(), sung) : 0) });
      }
    };
    set.layers.forEach((l, i) => {
      const own = walker.layer(l);
      layer(l, i, own);
      // on water, light or a written sky: over it
      const on = l.kind === 'drawn' ? null : lettered?.layers[i];
      const near = passing(l.z);
      if (!on || own.alpha * near <= 0.003) return;
      solid = near;
      z = l.z;
      soft = l.soft ?? 0;
      air = l.air ?? airAt(l.z, set.air.amount);
      for (const sheets of on.values()) inscribe(sheets, own, soft);
    });
    this.counts.rows = this.rows;
    this.counts.runs = ops.length;
  }

  /** one run for every picture in a stretch of runs, its rows put side by side. What was painted before words stays before them */
  private gather(ops: Op[], from: number) {
    const tail = ops.slice(from);
    if (tail.some((o) => o.do !== 'run')) return;
    ops.length = from;
    for (let a = 0; a < tail.length; ) {
      const words = (tail[a] as { words?: true }).words;
      let b = a + 1;
      while (b < tail.length && (tail[b] as { words?: true }).words === words) b++;
      const some = tail.slice(a, b);
      if (words) ops.push(...some);
      else this.gathered(ops, some);
      a = b;
    }
  }
  private gathered(ops: Op[], some: Op[]) {
    const by = new Map<Leaf, number[]>();
    let end = 0;
    for (const o of some) {
      if (o.do !== 'run') continue;
      const rows = by.get(o.leaf) ?? [];
      for (let k = 0; k < o.count; k++) rows.push(o.row + k);
      by.set(o.leaf, rows);
      end = o.row + o.count;
    }
    const first = some[0].do === 'run' ? some[0].row : 0;
    const copy = this.cells.slice(first * ROW, end * ROW);
    let at = first;
    for (const [leaf, rows] of by) {
      ops.push({ do: 'run', leaf, row: at, count: rows.length });
      for (const r of rows) {
        this.cells.set(copy.subarray((r - first) * ROW, (r - first + 1) * ROW), at * ROW);
        at++;
      }
    }
  }

  /** things in the air: each keeps its own depth and goes round in a space a little larger than what the camera sees */
  private blow(l: Extract<Layer, { kind: 'air' }>, i: number, ears: Ears, t: number, place: Place, view: View, mid: View, aspect: number, m: Mat, alpha: number, light: number, put: (leaf: Leaf, m: Mat, depth: number, alpha: number, light: number, drawn: number, luck: number) => void) {
    const spots = this.airs[i]!;
    const n = l.n;
    const much = l.amount ? clamp01(signalAt(ears, l.amount, t, place)) : 1;
    if (much <= 0) return;
    const blown = ears.feelAt(t).windPhase;
    const gust = ears.raw('gust', t, place, 0, 0);
    const TAU = Math.PI * 2;
    const to = { depth: 0, luck: 0 };
    const walk = new Walker(ears, t, place, { draw: (leaf, mm, a, li, dr) => put(leaf, mm, to.depth, a, li, dr, to.luck), open: () => {}, close: () => {} });
    for (let k = 0; k < n; k++) {
      // more of it: more of them, each coming in softly
      const here = clamp01((much * n - ((k * 7919) % n)) / Math.max(1, n * 0.08));
      if (here <= 0) continue;
      const [px, py, depth, luck] = [spots[k * 4], spots[k * 4 + 1], spots[k * 4 + 2], spots[k * 4 + 3]];
      const d = 1 + depth;
      const s = seenAt(view, depth);
      // close up the space is smaller, so there is still something in it, but not as many. (The same all through a shot)
      const hh = seenAt(mid, depth).hh;
      const W = Math.pow(3 * hh * aspect, 0.62) * Math.pow(3400, 0.38);
      const H = Math.pow(3 * hh, 0.62) * Math.pow(1700, 0.38);
      const v = (l.speed * (0.75 + 0.5 * luck)) / d;
      let x = px * W;
      let y = py * H;
      const wob = Math.sin(t * (0.5 + luck) + luck * 40);
      const drift = ((blown * 26 + t * 6) * Math.min(1.5, l.speed / 80 + 0.2)) / d;
      if (l.go === 'fall') {
        y += v * t;
        x += drift * (0.7 + 0.6 * luck) + (wob * Math.min(26, l.speed * 0.25)) / d;
      } else if (l.go === 'rise') {
        y -= v * t;
        x += drift * 0.5 + (wob * Math.min(30, l.speed * 0.35)) / d;
      } else if (l.go === 'drift') {
        x += v * t + drift * 0.3;
        y += (wob * 14 + Math.sin(t * 0.31 + luck * 9) * 20) / d;
      } else {
        const a = (t * l.speed) / 260 + luck * TAU;
        const rad = (60 + 220 * luck) / d;
        x += Math.cos(a) * rad + drift * 0.2;
        y += Math.sin(a) * rad * 0.6 - v * t * 0.15;
      }
      const mod = (q: number, by: number) => q - Math.floor(q / by) * by;
      // the space stands still on the page: which of its repeats a thing is in follows the camera
      const x1 = s.x + mod(x - s.x + W / 2, W) - W / 2;
      const y1 = s.y + mod(y - s.y + H / 2, H) - H / 2;
      // and nothing pops at its rim
      const rim = Math.min(1, (0.5 - Math.abs((x1 - s.x) / W)) * 20, (0.5 - Math.abs((y1 - s.y) / H)) * 20);
      const size = (0.7 + 0.6 * luck) / d;
      const lean = l.go === 'fall' ? (gust * 0.12 + wob * 0.1) * Math.min(1, 200 / Math.max(60, l.speed)) : wob * 0.06;
      const at = times(m, [Math.cos(lean) * size, Math.sin(lean) * size, -Math.sin(lean) * size, Math.cos(lean) * size, x1, y1]);
      to.depth = depth;
      to.luck = luck;
      walk.walk(this.trees[i], at, alpha * here * Math.max(0, rim), light, 1, { x: 0, y: 0, size: 1, turn: 0, look: 0, luck, wind: luck, order: luck });
    }
  }

  /* ───────── drawing it ───────── */

  private targets(w: number, h: number) {
    if (!this.pic || this.pic.width !== w || this.pic.height !== h) {
      // (compiling ahead asks for any target of the right kind; it mustn't throw away the real ones)
      if (this.pic && w === 16 && h === 16) return { pic: this.pic };
      this.pic?.dispose();
      this.under?.dispose();
      this.mirrored?.dispose();
      this.under = this.mirrored = null;
      this.pic = twoTargets(w, h);
    }
    return { pic: this.pic };
  }

  private meshFor(k: number) {
    let p = this.pool[k];
    if (!p) {
      const geo = new THREE.InstancedBufferGeometry();
      geo.setAttribute('position', this.corner);
      geo.setIndex(this.index);
      const mesh = new THREE.Mesh(geo, this.itemMat);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      this.pool[k] = p = { mesh, geo };
    }
    return p;
  }

  /** the ops up to `until`, into a picture. `flipped`: for a reflection (groups are laid down part by part).
   *  `quiet`: how much of written words comes back. Over words that lie on the water, others upside down can't be read past */
  private run(into: THREE.WebGLRenderTarget, w: number, h: number, flipped: boolean, until: number, quiet = 1) {
    const r = this.renderer;
    const kids = this.room.children;
    const flush = (rt: THREE.WebGLRenderTarget) => {
      if (!kids.length) return;
      r.setRenderTarget(rt);
      r.render(this.room, this.eye);
      this.counts.passes++;
      kids.length = 0;
    };
    const add = (mesh: THREE.Mesh) => {
      mesh.renderOrder = kids.length;
      kids.push(mesh);
    };
    if (!flipped) this.counts.passes = 0;
    kids.length = 0;
    const uAll = this.itemMat.uniforms.uAll;
    let to = into;
    let used = 0;
    add(this.fill);
    let groupAlpha = 1;
    for (let k = 0; k < until; k++) {
      const op = this.ops[k];
      if (op.do === 'run') {
        const p = this.shelf.picture(op.leaf.n);
        if (!p) continue;
        const { mesh, geo } = this.meshFor(used++);
        geo.instanceCount = op.count;
        const fade = op.words ? groupAlpha * quiet : groupAlpha;
        const sharp = this.shelf.sharp(op.leaf.n);
        mesh.onBeforeRender = () => {
          const u = this.itemMat.uniforms;
          u.uRow.value = op.row;
          u.uBox.value.set(...p.box);
          u.uPic.value = p.colour;
          u.uInfo.value = p.info;
          u.uPx.value = sharp;
          uAll.value = fade;
          u.uRake.value = 0.9 * this.set.light.strength;
          this.itemMat.uniformsNeedUpdate = true;
        };
        add(mesh);
      } else if (op.do === 'full') add(op.mesh);
      else if (op.do === 'open') {
        if (flipped) groupAlpha = op.alpha;
        else {
          flush(to);
          this.under ??= twoTargets(w, h);
          to = this.under;
          r.setRenderTarget(to);
          r.setClearColor(0x000000, 0);
          r.clear(true, false, false);
          (this.group.material as THREE.RawShaderMaterial).uniforms.uAll.value = op.alpha;
        }
      } else if (op.do === 'close') {
        groupAlpha = 1;
        if (!flipped) {
          flush(to);
          to = into;
          const u = (this.group.material as THREE.RawShaderMaterial).uniforms;
          u.uPic.value = this.under!.textures[0];
          u.uLit.value = this.under!.textures[1];
          add(this.group);
          flush(to);
        }
      } else if (!flipped) {
        flush(to);
        // everything behind it once more, upside down about the waterline, at half the size
        const mw = Math.max(2, Math.ceil(w / 2));
        const mh = Math.max(2, Math.ceil(h / 2));
        if (!this.mirrored) this.mirrored = twoTargets(mw, mh);
        const d = 1 + op.layer.z;
        const v = this.cam.uView.value;
        const lens = this.cam.uLens.value;
        const shrink = (lens.z * Math.max(0.02, d - lens.y)) / d;
        const line = -(op.line - v.y - v.w * Math.min(3.5, lens.x / d)) / shrink;
        this.cam.uFlip.value.set(-1, 2 * line);
        this.run(this.mirrored, mw, mh, true, k, op.quiet);
        this.cam.uFlip.value.set(1, 0);
        const u = (op.mesh.material as THREE.RawShaderMaterial).uniforms;
        u.uPic.value = this.mirrored.textures[0];
        u.uLit.value = this.mirrored.textures[1];
        u.uLine.value = op.line;
        add(op.mesh);
        // the pool is used from its start again: what the reflection borrowed is done with
        flush(to);
      }
    }
    flush(to);
    uAll.value = 1;
  }

  /** the light spreads, then paper and finish over everything */
  private finishTo(target: THREE.WebGLRenderTarget | null, pic: THREE.WebGLRenderTarget, w: number, h: number, view: View) {
    const r = this.renderer;
    const kids = this.room.children;
    const pass = (mesh: THREE.Mesh, to: THREE.WebGLRenderTarget | null) => {
      kids.length = 0;
      kids.push(mesh);
      r.setRenderTarget(to);
      r.render(this.room, this.eye);
      kids.length = 0;
    };
    // the same heights whatever the frame's size, so light spreads as far in a phone preview as in 4K
    const sizes = [270, 270, 90, 90];
    const gw = (gh: number) => Math.max(2, Math.round((gh * w) / h));
    if (!this.glow.length || this.glow[0].width !== gw(270)) {
      for (const g of this.glow) g.dispose();
      this.glow = sizes.map((gh) => new THREE.WebGLRenderTarget(gw(gh), gh, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }));
    }
    const u = (this.spread.material as THREE.RawShaderMaterial).uniforms;
    const blur = (from: THREE.Texture, to: number, x: number, y: number) => {
      u.uPic.value = from;
      u.uStep.value.set(x / this.glow[to].width, y / this.glow[to].height);
      pass(this.spread, this.glow[to]);
    };
    blur(pic.textures[1], 0, 1, 0);
    blur(this.glow[0].texture, 1, 0, 1);
    blur(this.glow[1].texture, 2, 1.4, 0);
    blur(this.glow[2].texture, 3, 0, 1.4);
    blur(this.glow[3].texture, 2, 2.6, 0);
    blur(this.glow[2].texture, 3, 0, 2.6);
    const f = (this.last.material as THREE.RawShaderMaterial).uniforms;
    f.uPic.value = pic.textures[0];
    f.uNear.value = this.glow[1].texture;
    f.uWide.value = this.glow[3].texture;
    f.uZoom.value = 1000 / (seenAt(view, 0).hh * 2);
    pass(this.last, target);
  }

  private over = false;
  dispose() {
    this.over = true;
    this.table.dispose();
    this.full.dispose();
    for (const p of this.pool) p.geo.dispose();
    for (const m of this.mats) m.dispose();
    for (const m of this.masks) m.dispose();
    this.pic?.dispose();
    this.under?.dispose();
    this.mirrored?.dispose();
    for (const g of this.glow) g.dispose();
    this.glow = [];
  }
}
