/**
 * A written scene (GLSL) compiled and drawn off to the side, to be looked at before and while it is on
 * stage (director/sceneLoop.ts).
 *
 *   const room = await SceneRoom.open(signal)   the song's moments, heard once; a small picture of its own
 *   await room.look(spec)                       → what the compiler said, or one sheet of stills and what
 *                                                 could be measured on them
 *   room.close()                                everything is let go of
 *
 * It has its own WebGL context, so the stage is never touched. Shaders are compiled in the background, the
 * sound and the frames are worked out a few milliseconds at a time with the page's own frames in between,
 * and pixels are read back without waiting for them, so a song that is playing plays on.
 */
import * as THREE from 'three';
import { FULLSCREEN_VERT } from '../core/glsl';
import { createNoiseTexture } from '../core/noise';
import { resolvePalette } from '../core/palettes';
import { buildSceneFragment, createFullscreenQuad, makeRenderTarget } from '../core/sceneHelpers';
import type { CustomShaderSpec, FrameContext, Modulation, PhotoAsset, SceneInstance, SharedResources } from '../core/types';
import { dryRun } from '../render/warmup';
import { plainShaderScene } from '../scenes/custom';
import { createPlaceholderPhoto } from '../scenes/photo/placeholder';
import { resolveParams } from '../state/modulation';
import { useStudio } from '../state/store';
import { frameAspect } from './footageStills';
import { letGo, toJpeg } from './mediaSample';
import { listenTo, type Heard, type HeardFrame } from './songMoments';

/** what came of drawing a scene */
export type Look =
  | {
      ok: true;
      /** base64 JPEG */
      sheet: string;
      /** the measurements, a line per picture */
      numbers: string;
      /** ms a frame at 1280x720 (0: couldn't be measured) */
      cost: number;
    }
  | {
      ok: false;
      /** for Claude: the compiler's errors with their lines, or what came out */
      why: string;
      /** it does draw something, it is only far too slow */
      slow?: boolean;
    };

/** the sheet: three pictures across */
const COLS = 3;
const CELL = 480;
const BAR = 24;
const GAP = 4;
/** what is measured is measured on this many points */
const PW = 96;
const PH = 54;
/** ms a frame at 1280x720 past which a scene can't go on stage */
export const TOO_SLOW = 30;
/** past which it can't keep up 60 frames a second: sent back to be made lighter while there are tries left */
export const HEAVY = 16;
const PIXELS_720 = 1280 * 720;

/** ms of work between two of the page's own frames */
const SLICE = 4;

/** the page's next frame (a page that isn't shown has none) */
const nextFrame = () =>
  new Promise<void>((r) => {
    if (document.hidden) setTimeout(r, 16);
    else requestAnimationFrame(() => setTimeout(r, 0));
  });

export const cancelled = () => new DOMException('Cancelled', 'AbortError');

/** `rest()` often: it lets the page draw whenever this slice is used up */
function slicer(signal: AbortSignal) {
  let began = performance.now();
  return async () => {
    if (signal.aborted) throw cancelled();
    if (performance.now() - began < SLICE) return;
    await nextFrame();
    began = performance.now();
    if (signal.aborted) throw cancelled();
  };
}

function greyDot(): PhotoAsset {
  const texture = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
  texture.needsUpdate = true;
  return { id: 'dot', name: '', texture, image: document.createElement('canvas'), width: 1, height: 1 };
}

interface Measured {
  /** mean brightness, and how far the picture spreads round it */
  mean: number;
  spread: number;
  /** shares of the frame: near black, burnt out, left as bare background */
  black: number;
  white: number;
  bare: number;
  luma: Float32Array;
  rgb: Uint8Array;
}

export class SceneRoom {
  private lost = false;
  private error = '';
  private photos: PhotoAsset[] = [];
  private small = makeRenderTarget(PW, PH, { type: THREE.UnsignedByteType });
  private blitMat: THREE.ShaderMaterial;
  private blitQuad: ReturnType<typeof createFullscreenQuad>;
  private shared: SharedResources;
  private timer: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;

  private constructor(
    private renderer: THREE.WebGLRenderer,
    readonly heard: Heard,
    private signal: AbortSignal,
  ) {
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.setPixelRatio(1);
    renderer.domElement.addEventListener('webglcontextlost', () => (this.lost = true));
    renderer.debug.onShaderError = (gl, program, vs, fs) => {
      this.error ||= gl.getShaderInfoLog(fs) || gl.getShaderInfoLog(vs) || gl.getProgramInfoLog(program) || 'The shader failed to link.';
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
    this.blitQuad = createFullscreenQuad(this.blitMat);
    const dataTex = (n: number) => {
      const t = new THREE.DataTexture(new Float32Array(n * 4), n, 1, THREE.RGBAFormat, THREE.FloatType);
      t.magFilter = t.minFilter = THREE.LinearFilter;
      t.needsUpdate = true;
      return t;
    };
    this.shared = {
      spectrumTex: dataTex(128),
      waveformTex: dataTex(512),
      noiseTex: createNoiseTexture(),
      blit: (texture, target) => {
        this.blitMat.uniforms.tMap.value = texture;
        this.blitQuad.render(renderer, target);
      },
    };
    // textures of its own, so nothing is left hanging on the person's photos
    this.photos = useStudio.getState().photos.slice(0, 2).map((p) => ({ ...p, texture: p.texture.clone() }));
    for (const p of this.photos) p.texture.needsUpdate = true;
  }

  /** null when this browser won't give a second picture: the scene is then shown as it came */
  static async open(signal: AbortSignal): Promise<SceneRoom | null> {
    const heard = await listenTo(slicer(signal));
    try {
      const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'low-power' });
      return new SceneRoom(renderer, heard, signal);
    } catch {
      return null;
    }
  }

  private source = '';

  async look(spec: CustomShaderSpec, limit = TOO_SLOW): Promise<Look> {
    const wide = frameAspect();
    const cellW = Math.round(wide >= 1 ? CELL : CELL * wide);
    const cellH = Math.round(wide >= 1 ? CELL / wide : CELL);
    // drawn at twice the size of its picture on the sheet, so edges and grain look like the real thing
    const main = { w: cellW * 2, h: cellH * 2 };
    const otherH = wide >= 1 ? cellH * 2 : Math.round((cellW * 2 * 9) / 16);
    const other = { w: wide >= 1 ? Math.round((otherH * 9) / 16) : cellW * 2, h: otherH };

    const def = plainShaderScene(spec);
    const palette = resolvePalette(useStudio.getState().palette);
    const remembers = /\btPrev\b/.test(spec.fragment);
    const mods: Modulation[] = (spec.modulations ?? []).map((m, i) => ({ id: `m${i}`, source: m.source, target: `scene.${m.param}`, amount: m.amount, enabled: true }));
    const { renderer, heard } = this;
    const rest = slicer(this.signal);
    // (drawing the stand-in photo holds the page for a moment: a scene that shows no photos gets a grey dot)
    if (!this.photos.length || (this.photos[0].id === 'dot' && /\buImage/.test(spec.fragment))) {
      for (const p of this.photos) p.texture.dispose();
      this.photos = [/\buImage/.test(spec.fragment) ? createPlaceholderPhoto() : greyDot()];
    }
    this.error = '';
    let frameNo = 0;

    const draw = (inst: SceneInstance, f: HeardFrame, rt: THREE.WebGLRenderTarget) => {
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
        frame: frameNo++,
        width: rt.width,
        height: rt.height,
        aspect: rt.width / rt.height,
        audio: f.audio,
        feel: f.feel,
        params: resolveParams(def.params, {}, mods, 'scene', f.audio.layers),
        palette,
        photos: this.photos,
        shared: this.shared,
        analysis: heard.analysis,
        text: '',
      };
      renderer.setRenderTarget(rt);
      renderer.setClearColor(palette.c.bg, 1);
      renderer.clear(true, true, false);
      inst.render(frame, rt);
    };

    const rt = makeRenderTarget(main.w, main.h);
    const rtOther = makeRenderTarget(other.w, other.h);
    const born: SceneInstance[] = [];
    const create = (w: number, h: number) => {
      const inst = def.create({ renderer, width: w, height: h, shared: this.shared });
      born.push(inst);
      return inst;
    };
    const cells: { label: string; bitmap: ImageBitmap }[] = [];
    let sheet: HTMLCanvasElement | null = null;
    try {
      // compiled in the background first, then drawn once to hear what the compiler has to say
      // (this first one is kept to the end: the program is let go of when nothing uses it)
      const first = create(main.w, main.h);
      const probe = heard.runs[0].frames[0];
      await Promise.race([dryRun(renderer, () => draw(first, probe, rt)), new Promise((r) => setTimeout(r, 8000))]);
      await rest();
      draw(first, probe, rt);
      if (this.error) return { ok: false, why: this.explain(spec) };
      if (this.lost) return { ok: false, why: 'The scene was so slow that the graphics driver gave up on it. Use far fewer steps and samples.' };

      // what a frame costs decides how gently the rest is drawn
      let ms = await this.timed(() => draw(first, probe, rt));
      // (one small draw finds the GPU half asleep, and looks slower than it is: a few in a row tell the truth)
      if (ms < 12) {
        const per: number[] = [];
        for (let i = 0; i < 3; i++) per.push((await this.timed(() => { for (let j = 0; j < 4; j++) draw(first, probe, rt); })) / 4);
        ms = Math.min(...per);
      } else if (ms < 200) {
        // one reading of a heavier scene can be half as much again: the best of three
        for (let i = 0; i < 2; i++) ms = Math.min(ms, await this.timed(() => draw(first, probe, rt)));
      }
      const cost = Math.round(((ms * PIXELS_720) / (main.w * main.h)) * 10) / 10;
      const tooSlow = cost > limit;

      const got: { what: string; t: number; m: Measured; moved: number; f: HeardFrame; lands: boolean }[] = [];
      for (const run of heard.runs) {
        const last = run.stills[run.stills.length - 1].frame;
        const inst = remembers ? create(main.w, main.h) : first;
        let k = 0;
        for (let i = 0; i <= last + 1 && i < run.frames.length; i++) {
          const still = run.stills[k]?.frame === i ? run.stills[k] : null;
          // a scene that remembers has to be played up to the moment; any other is just drawn there
          if (!still) {
            if (remembers && !tooSlow) {
              draw(inst, run.frames[i], rt);
              if (i % Math.max(1, Math.floor(5 / Math.max(0.5, ms))) === 0) await this.settled();
            }
            continue;
          }
          k++;
          const f = run.frames[i];
          draw(inst, f, rt);
          const m = await this.measure(rt.texture, palette);
          const bitmap = await this.picture(rt.texture, main.w, main.h, cellW, cellH);
          // the very next frame, to see what moves
          const next = run.frames[i + 1];
          let moved = 0;
          if (next) {
            draw(inst, next, rt);
            moved = apart(m, await this.measure(rt.texture, palette));
            if (remembers) i++;
          }
          got.push({ what: still.moment.what, t: still.moment.t, m, moved, f, lands: !!still.moment.lands });
          cells.push({ label: `${got.length}  ${clock(still.moment.t)}  ${still.moment.what}`, bitmap });
          await rest();
        }
        if (remembers) {
          inst.dispose();
          born.splice(born.indexOf(inst), 1);
        }
      }
      // the same scene in a frame of the other shape, as the drop lands
      const land = got.find((g) => g.lands) ?? got[Math.floor(got.length / 2)];
      const inOther = create(other.w, other.h);
      for (let i = 0; i < (remembers ? 20 : 1); i++) draw(inOther, land.f, rtOther);
      const k = Math.min(cellW / other.w, cellH / other.h);
      cells.push({ label: `${got.length + 1}  ${clock(land.t)}  ${wide >= 1 ? 'upright' : 'wide'} frame, ${land.lands ? 'the drop' : land.what}`, bitmap: await this.picture(rtOther.texture, other.w, other.h, Math.round(other.w * k), Math.round(other.h * k)) });
      if (this.lost) return { ok: false, why: 'The scene was so slow that the graphics driver gave up on it. Use far fewer steps and samples.' };
      if (this.error) return { ok: false, why: this.explain(spec) };

      if (got.every((g) => g.m.spread < 0.006)) {
        const c = got[0].m.rgb;
        return { ok: false, why: `It compiles, but every picture is one flat colour (about rgb ${c[0]}, ${c[1]}, ${c[2]}) at all ${got.length} moments of the song. Look for a division by zero, a NaN (pow or sqrt of a negative number, normalize of a zero vector), a mask that is inverted, or a last mix that covers everything.` };
      }
      if (tooSlow) return { ok: false, slow: true, why: `It compiles and draws, but one frame takes about ${cost} ms at 1280x720, and it has to be under 6 ms. Take out loop steps, octaves and texture reads until it costs a fraction of this, and keep the picture.` };

      sheet = document.createElement('canvas');
      sheet.width = cellW * COLS + GAP * (COLS - 1);
      sheet.height = (cellH + BAR + GAP) * Math.ceil(cells.length / COLS) - GAP;
      const g = sheet.getContext('2d')!;
      g.fillStyle = '#1b1b1b';
      g.fillRect(0, 0, sheet.width, sheet.height);
      g.font = '600 15px ui-monospace, Menlo, monospace';
      g.textBaseline = 'middle';
      cells.forEach(({ label, bitmap }, i) => {
        const x = (i % COLS) * (cellW + GAP);
        const y = Math.floor(i / COLS) * (cellH + BAR + GAP);
        g.fillStyle = '#fff';
        g.fillText(label, x + 6, y + BAR / 2 + 1, cellW - 12);
        g.drawImage(bitmap, x + (cellW - bitmap.width) / 2, y + BAR + (cellH - bitmap.height) / 2);
      });
      return { ok: true, sheet: await toJpeg(sheet), numbers: tell(got, cost, (t) => (heard.analysis.sections.find((s) => t < s.end) ?? heard.analysis.sections[heard.analysis.sections.length - 1])?.energy ?? 0.5), cost };
    } finally {
      for (const c of cells) c.bitmap.close();
      for (const inst of born) inst.dispose();
      rt.dispose();
      rtOther.dispose();
      if (sheet) letGo(sheet);
    }
  }

  /** the GPU has caught up with what it was given (polled, so nothing waits on it) */
  private async settled(): Promise<void> {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (sync) {
      for (let i = 0; i < 240 && !this.lost; i++) {
        await nextFrame();
        if (this.signal.aborted) break;
        const s = gl.clientWaitSync(sync, 0, 0);
        if (s === gl.ALREADY_SIGNALED || s === gl.CONDITION_SATISFIED || s === gl.WAIT_FAILED) break;
      }
      gl.deleteSync(sync);
    }
    if (this.signal.aborted) throw cancelled();
  }

  /** ms the GPU spends on one draw (by its own clock where it has one, else by ours) */
  private async timed(draw: () => void): Promise<number> {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const ext = this.timer;
    if (!ext) {
      await this.settled();
      const t0 = performance.now();
      draw();
      const px = new Uint8Array(4);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return performance.now() - t0;
    }
    const q = gl.createQuery()!;
    gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
    draw();
    gl.endQuery(ext.TIME_ELAPSED_EXT);
    await this.settled();
    let ms = 0;
    for (let i = 0; i < 60; i++) {
      if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) {
        if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) ms = Number(gl.getQueryParameter(q, gl.QUERY_RESULT)) / 1e6;
        break;
      }
      await nextFrame();
    }
    gl.deleteQuery(q);
    return ms;
  }

  /** a picture of what was drawn, at the size it has on the sheet */
  private async picture(tex: THREE.Texture, w: number, h: number, outW: number, outH: number): Promise<ImageBitmap> {
    const c = this.renderer.domElement;
    if (c.width !== w || c.height !== h) this.renderer.setSize(w, h, false);
    this.shared.blit(tex, null);
    return createImageBitmap(c, { resizeWidth: outW, resizeHeight: outH, resizeQuality: 'high' });
  }

  private async measure(tex: THREE.Texture, palette: { c: { bg: THREE.Color } }): Promise<Measured> {
    this.shared.blit(tex, this.small);
    const rgb = new Uint8Array(PW * PH * 4);
    await this.renderer.readRenderTargetPixelsAsync(this.small, 0, 0, PW, PH, rgb);
    if (this.signal.aborted) throw cancelled();
    const n = PW * PH;
    const luma = new Float32Array(n);
    const bg = [palette.c.bg.r * 255, palette.c.bg.g * 255, palette.c.bg.b * 255];
    let mean = 0;
    let black = 0;
    let white = 0;
    let bare = 0;
    for (let i = 0; i < n; i++) {
      const r = rgb[i * 4];
      const g = rgb[i * 4 + 1];
      const b = rgb[i * 4 + 2];
      const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      luma[i] = l;
      mean += l;
      if (l < 0.04) black++;
      if (r > 250 && g > 250 && b > 250) white++;
      if (Math.max(Math.abs(r - bg[0]), Math.abs(g - bg[1]), Math.abs(b - bg[2])) < 10) bare++;
    }
    mean /= n;
    let v = 0;
    for (let i = 0; i < n; i++) v += (luma[i] - mean) ** 2;
    return { mean, spread: Math.sqrt(v / n), black: black / n, white: white / n, bare: bare / n, luma, rgb };
  }

  /** the compiler's errors with the lines they are about, numbered as in the scene's own code */
  private explain(spec: CustomShaderSpec): string {
    const all = this.source.split('\n');
    const own = spec.fragment.split('\n');
    // the scene's code is the end of what was compiled: header, params and library come before it
    const before = Math.max(0, all.length - own.length);
    const lib = buildSceneFragment('', spec.params).split('\n').length;
    const out: string[] = [];
    for (const l of this.error.split('\n')) {
      const m = /^(ERROR|WARNING): \d+:(\d+): (.*)$/.exec(l.trim());
      if (!m) {
        if (l.trim() && l.trim() !== '\0') out.push(l.trim().replace(/\0/g, ''));
        continue;
      }
      if (m[1] === 'WARNING') continue;
      const n = Number(m[2]);
      const at = n - before;
      out.push(at > 0 ? `line ${at}: ${m[3]}\n    ${(own[at - 1] ?? '').trim().slice(0, 200)}` : `in the shared header or library (${lib} lines before yours; you probably declared one of its names again): ${m[3]}\n    ${(all[n - 1] ?? '').trim().slice(0, 200)}`);
      if (out.length >= 12) break;
    }
    return `It does not compile. The compiler says:\n${out.join('\n') || this.error.slice(0, 1500)}`;
  }

  close() {
    this.small.dispose();
    this.blitMat.dispose();
    this.blitQuad.dispose();
    this.shared.spectrumTex.dispose();
    this.shared.waveformTex.dispose();
    this.shared.noiseTex.dispose();
    for (const p of this.photos) p.texture.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    // (a canvas keeps its picture until it is collected)
    this.renderer.domElement.width = this.renderer.domElement.height = 1;
  }
}

/* ───────────────────────── the measurements in words ───────────────────────── */

/** how different two pictures are, 0 the same .. 1 */
function apart(a: Measured, b: Measured): number {
  let d = 0;
  for (let i = 0; i < a.rgb.length; i += 4) d += Math.abs(a.rgb[i] - b.rgb[i]) + Math.abs(a.rgb[i + 1] - b.rgb[i + 1]) + Math.abs(a.rgb[i + 2] - b.rgb[i + 2]);
  return d / ((a.rgb.length / 4) * 3 * 255);
}

const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

function tell(got: { what: string; t: number; m: Measured; moved: number; f: HeardFrame; lands: boolean }[], cost: number, loudAt: (t: number) => number): string {
  const pc = (x: number) => `${Math.round(x * 100)}%`;
  const lines = got.map((g, i) => {
    const a = g.f.audio;
    return [
      `${i + 1} (${g.what}; this part's loudness ${loudAt(g.t).toFixed(2)}, kick ${a.kick.toFixed(2)}, tension ${g.f.feel.tension.toFixed(2)})`,
      `brightness ${g.m.mean.toFixed(2)}, contrast ${g.m.spread.toFixed(2)}, near black ${pc(g.m.black)}, burnt out ${pc(g.m.white)}, bare background ${pc(g.m.bare)}`,
      i ? `differs from ${i} by ${pc(apart(got[i - 1].m, g.m))}` : '',
      `moves ${(g.moved * 100).toFixed(1)}% in one frame`,
    ]
      .filter(Boolean)
      .join('; ');
  });
  // (how loud the part is over the whole song: the engine's own level adapts, and calls every part loud)
  const byLoud = [...got].sort((x, y) => loudAt(x.t) - loudAt(y.t));
  const quiet = byLoud[0];
  const loud = byLoud[byLoud.length - 1];
  const at = got.findIndex((g) => g.lands);
  const notes = [
    `quietest (${got.indexOf(quiet) + 1}) against loudest (${got.indexOf(loud) + 1}): ${pc(apart(quiet.m, loud.m))} different`,
    at > 0 ? `the drop landing changes the picture by ${pc(apart(got[at - 1].m, got[at].m))}${got[at + 1] ? `, and just after it is ${pc(apart(got[at - 1].m, got[at + 1].m))} from what it was before` : ''}` : '',
    `first picture against last: ${pc(apart(got[0].m, got[got.length - 1].m))} different`,
    cost ? `cost: about ${cost} ms a frame at 1280x720 (6 is the most it should be)` : '',
  ].filter(Boolean);
  return `${lines.join('\n')}\nOver the song: ${notes.join('; ')}. (Under about 3% is hard to see; over 12% is a big change.)`;
}
