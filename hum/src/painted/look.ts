/**
 * A place painted off to the side, to be looked at before it goes on stage: one labelled sheet that makes
 * problems visible, and what could be measured on it.
 *
 *   const room = await LookRoom.open(signal)    the song's moments, heard once; a picture of its own
 *   await room.look(style, set, cast)           → the sheet and the notes, or why it doesn't draw
 *   await room.still(style, set, cast)          → one wide frame of it (a direction's key picture)
 *   await room.visit(what, stops, see)          → it as it plays, words and all, at any times: small, to read points from (letters/check.ts)
 *   room.close()
 *
 * It has its own WebGL context, so the stage is never touched, and works a few milliseconds at a time.
 * The sheet: the whole place at five times of the song (first and last among them), every shot of its
 * camera, then the main shots in an upright and a square frame.
 */
import * as THREE from 'three';
import { createNoiseTexture } from '../core/noise';
import { FULLSCREEN_VERT } from '../core/glsl';
import { resolvePalette } from '../core/palettes';
import { createFullscreenQuad, makeRenderTarget } from '../core/sceneHelpers';
import type { FrameContext, SceneDef, SceneInstance, SharedResources, TrackAnalysis } from '../core/types';
import { letGo, toJpeg } from '../director/mediaSample';
import { listenTo, type Heard, type HeardFrame } from '../director/songMoments';
import { paletteOf } from './direct';
import { engine, type Engine } from './engine';
import type { CameraShot, Item, PaintedSet, Staging, Style } from './format';
import { putStaging } from './letters/lines';
import { worldIn } from './looks';
import type { View } from './shots';
import type { PaintedInstance } from './stage';

export type Looked =
  | {
      ok: true;
      /** base64 JPEG */
      sheet: string;
      /** the measurements in words, for Claude */
      notes: string;
      /** ms a frame at 1440x900 (0: couldn't be measured) */
      cost: number;
      /** how much is plainly wrong, by the numbers: a later version may not have more */
      trouble: number;
      /** one wide frame of it */
      still: Blob;
    }
  | { ok: false; errors: string };

const COLS = 4;
const CELL = 392;
const CELL_H = Math.round((CELL * 9) / 16);
const TALL_H = 440;
const BAR = 22;
const GAP = 6;
/** measured on this many points */
const PW = 96;
const PH = 54;
const FULL = { w: 1280, h: 720 };
const PIXELS_LIVE = 1440 * 900;
/** ms a frame at 1440x900 there is room for: the words, the panels and the join of two places come on top */
export const HEAVY = 9;
const SLICE = 5;

/** it can't go on stage as it is; the message is for Claude */
class DoesNotDraw extends Error {}

const stopped = () => new DOMException('Cancelled', 'AbortError');
const nextFrame = () =>
  new Promise<void>((r) => {
    if (document.hidden) setTimeout(r, 16);
    else requestAnimationFrame(() => setTimeout(r, 0));
  });

function slicer(signal: AbortSignal) {
  let began = performance.now();
  return async () => {
    if (signal.aborted) throw stopped();
    if (performance.now() - began < SLICE) return;
    await nextFrame();
    began = performance.now();
    if (signal.aborted) throw stopped();
  };
}

interface Measured {
  mean: number;
  spread: number;
  black: number;
  white: number;
  /** share of the frame where nothing at all is drawn: flat to the last point */
  empty: number;
  rgb: Uint8Array;
}

export const SHAPES = { wide: 16 / 9, tall: 9 / 16, square: 1 } as const;
export type FrameShape = keyof typeof SHAPES;
/** a frame to look at: what the song's own edit shows at that time, in that shape */
export interface Stop {
  t: number;
  shape: FrameShape;
}
/** a frame that was drawn. Valid until the next one */
export interface Frame {
  w: number;
  h: number;
  /** where the camera was */
  view: View;
  /** its points, row by row from the TOP, rgba. `box`: only this part of it (x, y, w, h) */
  points(box?: [number, number, number, number]): Promise<Uint8Array>;
  picture(w: number, h: number): Promise<ImageBitmap>;
}

/** where in the song it is looked at */
interface At {
  what: string;
  f: HeardFrame;
}

const ID = 'painted-look-';
let nth = 0;

export class LookRoom {
  private error = '';
  private source = '';
  private lost = false;
  private small = makeRenderTarget(PW, PH, { type: THREE.UnsignedByteType });
  private blitMat: THREE.ShaderMaterial;
  private quad: ReturnType<typeof createFullscreenQuad>;
  private shared: SharedResources;
  private timer: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private frames = 0;
  /** the song as it is cut now, when that is what counts (null: as it was heard) */
  private song: TrackAnalysis | null = null;

  private constructor(
    private E: Engine,
    private renderer: THREE.WebGLRenderer,
    private heard: Heard,
    private signal: AbortSignal,
  ) {
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.setPixelRatio(1);
    renderer.setSize(FULL.w, FULL.h, false);
    renderer.domElement.addEventListener('webglcontextlost', () => (this.lost = true));
    renderer.debug.onShaderError = (gl, program, vs, fs) => {
      if (this.error) return;
      this.error = gl.getShaderInfoLog(fs) || gl.getShaderInfoLog(vs) || gl.getProgramInfoLog(program) || 'The shader failed to link.';
      this.source = gl.getShaderSource(fs) ?? '';
    };
    this.timer = renderer.getContext().getExtension('EXT_disjoint_timer_query_webgl2') as typeof this.timer;
    this.blitMat = new THREE.ShaderMaterial({
      uniforms: { tMap: { value: null } },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: 'precision highp float; varying vec2 vUv; uniform sampler2D tMap; void main() { gl_FragColor = vec4(texture2D(tMap, vUv).rgb, 1.0); }',
      depthTest: false,
      depthWrite: false,
    });
    this.quad = createFullscreenQuad(this.blitMat);
    const data = (n: number) => {
      const t = new THREE.DataTexture(new Float32Array(n * 4), n, 1, THREE.RGBAFormat, THREE.FloatType);
      t.magFilter = t.minFilter = THREE.LinearFilter;
      t.needsUpdate = true;
      return t;
    };
    this.shared = {
      spectrumTex: data(128),
      waveformTex: data(512),
      noiseTex: createNoiseTexture(),
      blit: (texture, target) => {
        this.blitMat.uniforms.tMap.value = texture;
        this.quad.render(renderer, target);
      },
    };
  }

  /** null when this browser won't give a second picture */
  static async open(signal: AbortSignal): Promise<LookRoom | null> {
    const E = await engine();
    const heard = await listenTo(slicer(signal));
    try {
      const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
      return new LookRoom(E, renderer, heard, signal);
    } catch {
      return null;
    }
  }

  /** the work this room does is for this run now */
  use(signal: AbortSignal) {
    this.signal = signal;
  }

  get broken() {
    return this.lost;
  }

  private stills() {
    return this.heard.runs.flatMap((r) => r.stills.map((s) => ({ f: r.frames[s.frame], what: s.moment.what, lands: !!s.moment.lands })));
  }
  /** a song time, with the sound heard nearest to it */
  private at(t: number): HeardFrame {
    const f = this.stills().reduce((x, y) => (Math.abs(y.f.t - t) < Math.abs(x.f.t - t) ? y : x)).f;
    return { ...f, t, audio: { ...f.audio, time: t } };
  }
  /** the first seconds, three times on the way, and the last seconds: with the sound heard nearest to each */
  private times(): At[] {
    const a = this.heard.analysis;
    const all = this.stills();
    const at = (t: number) => this.at(t);
    const hit = all.find((x) => x.lands) ?? all[Math.floor(all.length / 2)];
    const mids = [0.3, 0.55, 0.78].map((k) => k * a.duration).filter((t) => Math.abs(t - hit.f.t) > a.duration * 0.09).slice(0, 2);
    return [
      { what: 'the first seconds', f: at(Math.min(1.5, a.duration * 0.05)) },
      ...[...mids.map((t): At => ({ what: `on the way`, f: at(t) })), { what: hit.what, f: hit.f }].sort((x, y) => x.f.t - y.f.t),
      { what: 'the last seconds', f: at(Math.max(a.duration * 0.95, a.duration - 2)) },
    ];
  }

  private async make<T>(style: Style, set: PaintedSet, cast: Record<string, Item>, then: (o: { def: SceneDef; inst: SceneInstance; draw: Draw }) => Promise<T>, size: { w: number; h: number; hurry?: boolean } = FULL): Promise<T> {
    const { E, renderer } = this;
    const id = `${ID}${++nth}`;
    this.error = '';
    const def = E.paintedScene({ id, name: set.name, style, set, cast });
    let inst: SceneInstance | null = null;
    try {
      inst = def.create({ renderer, width: size.w, height: size.h, shared: this.shared });
      const palette = resolvePalette(paletteOf(style, set, id));
      const defaults = Object.fromEntries(def.params.map((p) => [p.id, p.default]));
      const draw: Draw = (f, shot, through, rt) => {
        const sd = this.shared.spectrumTex.image.data as Float32Array;
        for (let i = 0; i < 128; i++) sd[i * 4] = f.audio.spectrum[i];
        this.shared.spectrumTex.needsUpdate = true;
        const wd = this.shared.waveformTex.image.data as Float32Array;
        for (let i = 0; i < 512; i++) wd[i * 4] = f.audio.waveform[i] * 0.5 + 0.5;
        this.shared.waveformTex.needsUpdate = true;
        const frame: FrameContext = {
          renderer,
          time: f.t,
          dt: f.dt,
          frame: this.frames++,
          width: rt.width,
          height: rt.height,
          aspect: rt.width / rt.height,
          audio: f.audio,
          feel: f.feel,
          params: { ...defaults, shot, through },
          palette,
          photos: [],
          shared: this.shared,
          analysis: this.song ?? this.heard.analysis,
          text: '',
        };
        inst!.resize?.(rt.width, rt.height);
        renderer.setRenderTarget(rt);
        renderer.setClearColor(palette.c.bg, 1);
        renderer.clear(true, true, false);
        inst!.render(frame, rt);
      };
      await race(E.warm(id, renderer, size), this.signal);
      // (its GLSL is compiled by itself: a layer that doesn't is left out quietly on stage, but not here)
      const at = this.times()[0].f;
      await race(inst.prepare?.(at.t, { params: { ...defaults, shot: 1 }, analysis: this.heard.analysis, photos: [], hold: (p) => p.then(() => undefined) }) ?? Promise.resolve(), this.signal);
      const wrong = E.isPaintedInstance(inst) ? inst.player().errors : [];
      if (wrong.length) throw new DoesNotDraw(wrong.join('\n'));
      return await then({ def, inst, draw });
    } finally {
      inst?.dispose();
      E.forget(id);
      renderer.renderLists.dispose();
    }
  }

  /** one wide frame, a third of the way into the song (`ok: false`: it doesn't draw) */
  async still(style: Style, set: PaintedSet, cast: Record<string, Item>): Promise<{ ok: true; still: Blob } | { ok: false; errors: string }> {
    const rt = makeRenderTarget(FULL.w, FULL.h);
    try {
      return await this.make(style, set, cast, async ({ draw }) => {
        const at = this.times();
        draw(at[Math.min(2, at.length - 1)].f, widest(set) + 1, 0.5, rt);
        const m = await this.measure(rt.texture);
        const errors = this.wrong([m]);
        return errors ? { ok: false as const, errors } : { ok: true as const, still: await this.photo(rt) };
      });
    } catch (e) {
      if (this.signal.aborted) throw e;
      return { ok: false, errors: e instanceof DoesNotDraw ? e.message : this.explain() || `It could not be drawn: ${e instanceof Error ? e.message : String(e)}` };
    } finally {
      rt.dispose();
    }
  }

  /**
   * Draw a set as the song has it at these stops, one after another, and let `see` read each. With `words` they
   * are written in it (those of the lyrics that are loaded). `short`: points on the frame's short side (small is
   * quick). A set that can't be drawn throws with the reason.
   */
  async visit(what: { style: Style; set: PaintedSet; cast: Record<string, Item>; words?: readonly Staging[]; analysis?: TrackAnalysis }, stops: readonly Stop[], see: (i: number, f: Frame) => Promise<void>, short = 480): Promise<void> {
    const { style, set, cast, words } = what;
    const rest = slicer(this.signal);
    const size = (s: FrameShape) => ({ w: Math.round((short * Math.max(1, SHAPES[s])) / 2) * 2, h: Math.round((short * Math.max(1, 1 / SHAPES[s])) / 2) * 2 });
    // (the stage finds what is staged by the scene's id, and the scenes of this room are all of one world)
    const world = worldIn(ID);
    if (words) putStaging(world, { words, sets: [set], style });
    this.song = what.analysis ?? null;
    try {
      await this.make(style, set, cast, async ({ inst, draw }) => {
        // a frame of another shape means new buffers and other letters, so all of one shape together
        for (const shape of [...new Set(stops.map((s) => s.shape))]) {
          const { w, h } = size(shape);
          const rt = makeRenderTarget(w, h, { type: THREE.UnsignedByteType });
          try {
            const own = stops.map((s, i) => ({ ...s, i })).filter((s) => s.shape === shape);
            draw(this.at(own[0].t), 0, 0, rt);
            await race(inst.prepare?.(own[0].t, { params: {}, analysis: this.song ?? this.heard.analysis, photos: [], hold: (p) => p.then(() => undefined) }) ?? Promise.resolve(), this.signal);
            for (const { t, i } of own) {
              draw(this.at(t), 0, 0, rt);
              if (this.lost || this.error) throw new DoesNotDraw(this.explain() || 'The graphics driver gave up on it.');
              await see(i, {
                w,
                h,
                view: this.viewOf(inst),
                points: async (box = [0, 0, w, h]) => {
                  const [x, y, bw, bh] = box;
                  const up = new Uint8Array(bw * bh * 4);
                  await this.renderer.readRenderTargetPixelsAsync(rt, x, h - y - bh, bw, bh, up);
                  const out = new Uint8Array(up.length);
                  for (let r = 0; r < bh; r++) out.set(up.subarray((bh - 1 - r) * bw * 4, (bh - r) * bw * 4), r * bw * 4);
                  return out;
                },
                picture: (pw, ph) => this.picture(rt, pw, ph),
              });
              await rest();
            }
          } finally {
            rt.dispose();
          }
        }
      }, { ...size('wide'), hurry: true });
    } finally {
      if (words) putStaging(world, null);
      this.song = null;
    }
  }
  private viewOf(inst: SceneInstance): View {
    return (inst as unknown as PaintedInstance).player().now.view!;
  }

  async look(style: Style, set: PaintedSet, cast: Record<string, Item>): Promise<Looked> {
    const wide = makeRenderTarget(FULL.w, FULL.h);
    const tall = makeRenderTarget(Math.round((TALL_H * 2 * 9) / 16), TALL_H * 2);
    const square = makeRenderTarget(TALL_H * 2, TALL_H * 2);
    const rest = slicer(this.signal);
    const cells: { label: string; bitmap: ImageBitmap }[] = [];
    const low: { label: string; bitmap: ImageBitmap }[] = [];
    let sheet: HTMLCanvasElement | null = null;
    try {
      return await this.make(style, set, cast, async ({ draw }): Promise<Looked> => {
        const at = this.times();
        const w = widest(set);
        const seen: { at: At; m: Measured; moved: number }[] = [];
        let still: Blob | null = null;
        for (const [i, x] of at.entries()) {
          draw(x.f, w + 1, 0.5, wide);
          const m = await this.measure(wide.texture);
          if (i === 0) {
            const errors = this.wrong([m]);
            if (errors) return { ok: false, errors };
          }
          cells.push({ label: `${cells.length + 1}  ${clock(x.f.t)}  whole place, ${x.what}`, bitmap: await this.picture(wide, CELL, CELL_H) });
          if (i === Math.min(2, at.length - 1)) still = await this.photo(wide);
          // a quarter of a second on, the camera held: what moves by itself
          const later = { ...x.f, t: x.f.t + 0.25, audio: { ...x.f.audio, time: x.f.t + 0.25 } };
          draw(later, w + 1, 0.5, wide);
          seen.push({ at: x, m, moved: apart(m, await this.measure(wide.texture)) });
          await rest();
        }
        const cost = await this.timed(() => draw(at[2 % at.length].f, w + 1, 0.5, wide));
        const mid = at[Math.min(3, at.length - 1)].f;
        const shots: { s: CameraShot; m: Measured }[] = [];
        for (const [i, s] of set.shots.entries()) {
          draw(mid, i + 1, 0.5, wide);
          shots.push({ s, m: await this.measure(wide.texture) });
          cells.push({ label: `${cells.length + 1}  shot "${s.id}", ${SIZES[s.size]}`, bitmap: await this.picture(wide, CELL, CELL_H) });
          await rest();
        }
        // the frame shapes that get into trouble: the widest shot, and the one that matters most up close
        const close = closest(set);
        for (const [rt, name] of [[tall, 'upright'], [square, 'square']] as const)
          for (const i of w === close ? [w] : [w, close]) {
            draw(mid, i + 1, 0.5, rt);
            low.push({ label: `${cells.length + low.length + 1}  ${name}, "${set.shots[i].id}"`, bitmap: await this.picture(rt, Math.round((TALL_H * rt.width) / rt.height), TALL_H) });
            await rest();
          }
        const errors = this.wrong(seen.map((x) => x.m));
        if (errors) return { ok: false, errors };
        const told = this.tell(set, cast, seen, shots, cost);
        sheet = layOut(cells, low);
        return { ok: true, sheet: await toJpeg(sheet), notes: told.notes, trouble: told.trouble, cost, still: still! };
      });
    } catch (e) {
      if (this.signal.aborted) throw e;
      return { ok: false, errors: e instanceof DoesNotDraw ? e.message : this.explain() || `It could not be drawn: ${e instanceof Error ? e.message : String(e)}` };
    } finally {
      for (const c of [...cells, ...low]) c.bitmap.close();
      for (const rt of [wide, tall, square]) rt.dispose();
      if (sheet) letGo(sheet);
    }
  }

  /** why it can't go on stage, or '' */
  private wrong(all: Measured[]): string {
    if (this.lost) return 'It was so heavy that the graphics driver gave up on it. Draw it with far fewer copies and simpler GLSL.';
    if (this.error) return this.explain();
    if (all.every((m) => m.spread < 0.006)) {
      const [r, g, b] = all[0].rgb;
      return `It draws, but every picture is one flat colour (about rgb ${r}, ${g}, ${b}). A layer in front covers everything, or its GLSL gives NaN or alpha 1 everywhere.`;
    }
    return '';
  }

  /** the compiler's words, each with the line of code it is about */
  private explain(): string {
    if (!this.error) return '';
    const all = this.source.split('\n');
    const out: string[] = [];
    for (const l of this.error.replace(/\0/g, '').split('\n')) {
      const m = /^ERROR: \d+:(\d+): (.*)$/.exec(l.trim());
      if (m) out.push(`${m[2]}\n    in: ${(all[Number(m[1]) - 1] ?? '').trim().slice(0, 200)}`);
      if (out.length >= 10) break;
    }
    return `Its GLSL does not compile. The compiler says:\n${out.join('\n') || this.error.slice(0, 1200)}`;
  }

  private tell(set: PaintedSet, cast: Record<string, Item>, seen: { at: At; m: Measured; moved: number }[], shots: { s: CameraShot; m: Measured }[], cost: number): { notes: string; trouble: number } {
    const pc = (x: number) => `${Math.round(x * 100)}%`;
    const bad: string[] = [];
    const lines = seen.map(({ at, m, moved }, i) => `${i + 1} (${clock(at.f.t)}): brightness ${m.mean.toFixed(2)}, contrast ${m.spread.toFixed(2)}, near black ${pc(m.black)}, burnt out ${pc(m.white)}, nothing drawn on ${pc(m.empty)}, moves ${(moved * 100).toFixed(1)}% in a quarter of a second`);
    const change = apart(seen[0].m, seen[seen.length - 1].m);
    const flat = seen.reduce((s, x) => s + x.m.spread, 0) / seen.length;
    const empty = seen.reduce((s, x) => s + x.m.empty, 0) / seen.length;
    const still = seen.every((x) => x.moved < 0.0015);
    if (change < 0.03) bad.push(`almost nothing changes from the start of the song to the end (${(change * 100).toFixed(1)}%)`);
    if (flat < 0.08) bad.push(`very little contrast (${flat.toFixed(2)}): it needs real darks and lights`);
    if (empty > 0.55) bad.push(`more than half of the frame is empty (${pc(empty)})`);
    if (still) bad.push('nothing in it moves by itself');
    if (seen.some((x) => x.m.white > 0.35)) bad.push('large parts are burnt out to white');
    if (seen.some((x) => x.m.black > 0.6)) bad.push('most of a frame is black');
    if (cost > HEAVY) bad.push(`it is heavy: about ${cost} ms a frame at 1440x900, and ${HEAVY} is the most it may take. Fewer copies, simpler GLSL`);
    for (const { s, m } of shots) {
      if (m.empty > 0.7) bad.push(`shot "${s.id}" shows nearly nothing (${pc(m.empty)} of it is empty)`);
      const i = set.shots.indexOf(s);
      for (const [name, aspect] of [['wide', 16 / 9], ['upright', 9 / 16], ['square', 1]] as const) {
        const held = Math.min(this.E.fitOf(set, i, 0, aspect, cast).held, this.E.fitOf(set, i, 1, aspect, cast).held);
        if (held < 0.93) bad.push(`shot "${s.id}" cuts off ${pc(1 - held)} of what it must hold in ${name === 'upright' ? 'an upright' : `a ${name}`} frame`);
        for (const k of [0, 1]) {
          const [x, y, bw, bh] = this.E.frameBox(set, i, k, aspect, cast);
          const over = Math.max(-1600 - x, x + bw - 1600, -800 - y, y + bh - 800);
          if (over > 12) {
            bad.push(`shot "${s.id}" looks ${Math.round(over)} units past the edge of the page in ${name === 'upright' ? 'an upright' : `a ${name}`} frame`);
            break;
          }
        }
      }
    }
    const same = shots.flatMap((x, i) => shots.slice(i + 1).filter((y) => apart(x.m, y.m) < 0.02).map((y) => `"${x.s.id}" and "${y.s.id}"`));
    if (same.length) bad.push(`shots that look the same: ${same.slice(0, 3).join(', ')}`);
    const notes = `${lines.join('\n')}\nStart against end: ${pc(change)} different (under 3% nobody sees, over 12% is a big change). Cost: ${cost ? `about ${cost} ms a frame at 1440x900` : 'not measured'}.\n${bad.length ? `Measured problems:\n- ${bad.slice(0, 14).join('\n- ')}` : 'No measured problems.'}`;
    return { notes, trouble: bad.length };
  }

  private async measure(tex: THREE.Texture): Promise<Measured> {
    this.shared.blit(tex, this.small);
    const rgb = new Uint8Array(PW * PH * 4);
    await this.renderer.readRenderTargetPixelsAsync(this.small, 0, 0, PW, PH, rgb);
    if (this.signal.aborted) throw stopped();
    const n = PW * PH;
    const l = new Float32Array(n);
    let mean = 0;
    let black = 0;
    let white = 0;
    for (let i = 0; i < n; i++) {
      const [r, g, b] = [rgb[i * 4], rgb[i * 4 + 1], rgb[i * 4 + 2]];
      l[i] = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      mean += l[i];
      if (l[i] < 0.04) black++;
      if (r > 250 && g > 250 && b > 250) white++;
    }
    mean /= n;
    let v = 0;
    for (let i = 0; i < n; i++) v += (l[i] - mean) ** 2;
    // in little squares of 6 by 6 points: one with no lights and darks in it at all has nothing drawn in it
    let bare = 0;
    for (let y = 0; y < PH; y += 6)
      for (let x = 0; x < PW; x += 6) {
        let lo = 1;
        let hi = 0;
        for (let j = 0; j < 6; j++)
          for (let i = 0; i < 6; i++) {
            const q = l[(y + j) * PW + x + i];
            if (q < lo) lo = q;
            if (q > hi) hi = q;
          }
        if (hi - lo < 0.03) bare++;
      }
    return { mean, spread: Math.sqrt(v / n), black: black / n, white: white / n, empty: bare / ((PW / 6) * (PH / 6)), rgb };
  }

  private show(rt: THREE.WebGLRenderTarget) {
    const c = this.renderer.domElement;
    if (c.width !== rt.width || c.height !== rt.height) this.renderer.setSize(rt.width, rt.height, false);
    this.shared.blit(rt.texture, null);
    return c;
  }
  private picture(rt: THREE.WebGLRenderTarget, w: number, h: number): Promise<ImageBitmap> {
    return createImageBitmap(this.show(rt), { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
  }
  private photo(rt: THREE.WebGLRenderTarget): Promise<Blob> {
    const c = this.show(rt);
    return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('no picture came out'))), 'image/jpeg', 0.88));
  }

  /** ms the GPU spends on one frame at 1440x900, the best of a few */
  private async timed(draw: () => void): Promise<number> {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const ext = this.timer;
    if (!ext) return 0;
    let best = Infinity;
    for (let n = 0; n < 4 && !this.lost; n++) {
      const q = gl.createQuery()!;
      gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
      // (one small draw finds the GPU half asleep and looks slower than it is)
      for (let i = 0; i < 3; i++) draw();
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      gl.flush();
      for (let i = 0; i < 120; i++) {
        await nextFrame();
        if (this.signal.aborted) throw stopped();
        if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) continue;
        if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) best = Math.min(best, Number(gl.getQueryParameter(q, gl.QUERY_RESULT)) / 3e6);
        break;
      }
      gl.deleteQuery(q);
    }
    return Number.isFinite(best) ? Math.round(((best * PIXELS_LIVE) / (FULL.w * FULL.h)) * 10) / 10 : 0;
  }

  close() {
    this.small.dispose();
    this.blitMat.dispose();
    this.quad.dispose();
    this.shared.spectrumTex.dispose();
    this.shared.waveformTex.dispose();
    this.shared.noiseTex.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.width = this.renderer.domElement.height = 1;
  }
}

type Draw = (f: HeardFrame, shot: number, through: number, rt: THREE.WebGLRenderTarget) => void;

function race<T>(p: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((ok, no) => {
    const stop = () => no(stopped());
    if (signal.aborted) return stop();
    signal.addEventListener('abort', stop, { once: true });
    p.then(ok, no).finally(() => signal.removeEventListener('abort', stop));
  });
}

const SIZES: Record<number, string> = { 1: 'the widest', 2: 'wide', 3: 'middle', 4: 'close', 5: 'a detail' };
const widest = (set: PaintedSet) => set.shots.reduce((b, s, i) => (s.size < set.shots[b].size ? i : b), 0);
/** the close shot the song asks for most (a detail only when there is nothing else) */
const closest = (set: PaintedSet) => {
  const worth = (s: CameraShot) => (s.size === 4 ? 10 : s.size === 3 ? 8 : s.size) + Object.values(s.serves).reduce((a, b) => a + b, 0) * 0.1;
  return set.shots.reduce((b, s, i) => (worth(s) > worth(set.shots[b]) ? i : b), 0);
};
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

function apart(a: Measured, b: Measured): number {
  let d = 0;
  for (let i = 0; i < a.rgb.length; i += 4) d += Math.abs(a.rgb[i] - b.rgb[i]) + Math.abs(a.rgb[i + 1] - b.rgb[i + 1]) + Math.abs(a.rgb[i + 2] - b.rgb[i + 2]);
  return d / ((a.rgb.length / 4) * 3 * 255);
}

function layOut(cells: { label: string; bitmap: ImageBitmap }[], low: { label: string; bitmap: ImageBitmap }[]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const rows = Math.ceil(cells.length / COLS);
  c.width = CELL * COLS + GAP * (COLS - 1);
  c.height = rows * (CELL_H + BAR + GAP) + TALL_H + BAR;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1b1b1b';
  g.fillRect(0, 0, c.width, c.height);
  g.font = '600 13px ui-monospace, Menlo, monospace';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff';
  cells.forEach(({ label, bitmap }, i) => {
    const x = (i % COLS) * (CELL + GAP);
    const y = Math.floor(i / COLS) * (CELL_H + BAR + GAP);
    g.fillText(label, x + 4, y + BAR / 2 + 1, CELL - 8);
    g.drawImage(bitmap, x, y + BAR);
  });
  let x = 0;
  const y = rows * (CELL_H + BAR + GAP);
  for (const { label, bitmap } of low) {
    g.fillText(label, x + 4, y + BAR / 2 + 1, bitmap.width - 8);
    g.drawImage(bitmap, x, y + BAR);
    x += bitmap.width + GAP;
  }
  return c;
}

/** a place looked at once, in a room of its own (scripted checks) */
export async function lookAtSet(o: { style: Style; set: PaintedSet; cast: Record<string, Item>; signal?: AbortSignal }): Promise<Looked> {
  const room = await LookRoom.open(o.signal ?? new AbortController().signal);
  if (!room) return { ok: false, errors: 'This browser gives no second picture to draw in.' };
  try {
    return await room.look(o.style, o.set, o.cast);
  } finally {
    room.close();
  }
}
