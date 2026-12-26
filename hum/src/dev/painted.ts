/**
 * Dev helper (served at /painted.html by `npm run dev`, not part of the build): plays a painted set
 * (src/painted) against the scripted 64 s test song and hands back sheets of pictures, so a set can be looked
 * at while it is being drawn.
 *
 *   /painted.html?set=/src/dev/paintedPlaces/index.ts&export=PLACES&n=0
 *       the export: { style, set, cast } or an array of them (&n=), a PaintedSet or an Item (then &style= names
 *       the export its style is in, default `style`), or a function that returns one
 *       &raw=1   don't clean it first (clean.ts), to see what the stage does with it as it is
 *       &play=1  plays by itself, to watch (space: pause, arrows: shot by shot)   &w=1280&h=720
 *
 *   await __painted.ready                      → { ok, faults, errors, set, shots: [ids], bytes, pictures, paintMs }
 *   await __painted.sheet({ times: [4, 20, 34, 60] })                 the song's own edit at those song times
 *   await __painted.sheet({ shots: 'all', through: [0, 1] })          every shot, at its start and its end
 *   await __painted.sheet({ shots: ['wide', 2], times: [34], aspects: ['16:9', '9:16', '1:1', '4:5'] })
 *       cols, cell (px wide), height (px the frames are drawn at, default 720)
 *                                              → { sheet: png data url, faults, errors, ms, bytes, held }
 *       ms: { cpu, frame } for a frame at 1440x900; held: shots that can't hold their box in a shape, and how much they do
 *   await __painted.hash({ times, aspect })    → a number for every frame, for checking that they repeat
 */
import '../index.css';
import * as THREE from 'three';
// (first, the store, the scenes and the effects know each other, and this is the way in that works)
import '../scenes';
import { emptyFrame } from '../audio/engine';
import { FeelTracker } from '../core/feel';
import { FULLSCREEN_VERT } from '../core/glsl';
import { createNoiseTexture } from '../core/noise';
import { getPalette, resolvePalette } from '../core/palettes';
import { createFullscreenQuad, makeRenderTarget } from '../core/sceneHelpers';
import type { FrameContext, ParamValues, SharedResources } from '../core/types';
import type { Item, PaintedSet, Style } from '../painted/format';
import { fitOf } from '../painted/shots';
import { isPaintedInstance, paintedScene, type PaintedInstance } from '../painted/stage';
import { createPlaceholderPhoto } from '../scenes/photo/placeholder';
import { useStudio } from '../state/store';
import { TEST_SONG, sectionAt, testAnalysis, testFrame, testLyricsSung } from './testSong';

THREE.ColorManagement.enabled = false;

type Kit = { style: Style; set: PaintedSet; cast: Record<string, Item> };
interface SheetOptions {
  times?: number[];
  shots?: 'all' | (string | number)[];
  through?: number[];
  aspects?: string[];
  cols?: number;
  cell?: number;
  height?: number;
}

const errors: string[] = [];
const note = (m: string) => {
  if (errors.length < 20 && !errors.includes(m)) errors.push(m);
};
window.addEventListener('error', (e) => note(`error: ${e.message}`));
window.addEventListener('unhandledrejection', (e) => note(`rejection: ${String(e.reason)}`));

const q = new URLSearchParams(location.search);
const isItem = (v: object): v is Item => 'shapes' in v || 'items' in v;

/** something to stand a lone item on, so it can be looked at */
const plinth = (item: Item, style: Style): PaintedSet => {
  const [first] = Object.keys(style.colours);
  return {
    id: 'plinth',
    name: item.id,
    what: item.id,
    changes: '',
    light: { from: [-500, -600], colour: first, dark: first, strength: 0.4 },
    air: { colour: first, amount: 0 },
    layers: [{ kind: 'drawn', id: 'item', z: 0, items: [item] }],
    shots: [{ id: 'all', size: 2, serves: { drift: 3 }, from: { hold: [-500, -500, 1000, 1000] }, to: { hold: [-480, -480, 960, 960] } }],
  };
};

async function load(): Promise<Kit & { faults: string[] }> {
  const path = q.get('set');
  if (!path) throw new Error('no ?set=');
  const m = (await import(/* @vite-ignore */ path)) as Record<string, unknown>;
  const name = q.get('export') ?? 'default';
  let v: unknown = m[name];
  if (typeof v === 'function') v = await (v as () => unknown)();
  if (Array.isArray(v)) v = v[Number(q.get('n')) || 0];
  if (!v || typeof v !== 'object') throw new Error(`nothing called "${name}" in ${path} (it has: ${Object.keys(m).join(', ')})`);
  let kit: Kit;
  const style = () => {
    const s = m[q.get('style') ?? 'style'];
    if (!s || typeof s !== 'object') throw new Error('it has no style: export one as `style`, or name it with &style=');
    return s as Style;
  };
  if ('set' in v && 'style' in v) kit = { ...(v as Kit), cast: (v as Partial<Kit>).cast ?? {} };
  else if ('layers' in v) kit = { set: v as PaintedSet, style: style(), cast: (m.cast as Kit['cast']) ?? {} };
  else if (isItem(v)) kit = { set: plinth(v, style()), style: style(), cast: (m.cast as Kit['cast']) ?? {} };
  else throw new Error(`"${name}" is not a set, an item, or { style, set, cast }`);
  if (q.get('raw') === '1') return { ...kit, faults: [] };
  const clean = await import('../painted/clean');
  const st = clean.cleanStyle(JSON.parse(JSON.stringify(kit.style)));
  if (!st) throw new Error('the style is not usable');
  const faults = [...st.faults];
  const cast: Record<string, Item> = {};
  for (const [id, item] of Object.entries(kit.cast)) {
    const c = clean.cleanItem(JSON.parse(JSON.stringify(item)), st.style);
    if (c) cast[id] = c.item;
    faults.push(...(c ? c.faults : [`cast "${id}" is not usable`]));
  }
  const s = clean.cleanSet(JSON.parse(JSON.stringify(kit.set)), st.style, cast);
  if (!s) throw new Error('the set is not usable');
  return { style: st.style, set: s.set, cast, faults: [...faults, ...s.faults] };
}

async function boot() {
  const kit = await load();
  const canvas = document.getElementById('painted') as HTMLCanvasElement;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setPixelRatio(1);
  renderer.debug.onShaderError = (gl, program, vs, fs) => note(`shader: ${(gl.getShaderInfoLog(fs) || gl.getShaderInfoLog(vs) || gl.getProgramInfoLog(program) || 'failed').trim().slice(0, 900)}`);

  const dataTex = (n: number) => {
    const t = new THREE.DataTexture(new Float32Array(n * 4), n, 1, THREE.RGBAFormat, THREE.FloatType);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  };
  const blitMat = new THREE.ShaderMaterial({
    uniforms: { tMap: { value: null } },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: `precision highp float; varying vec2 vUv; uniform sampler2D tMap; void main(){ gl_FragColor = vec4(texture2D(tMap, vUv).rgb, 1.0); }`,
    depthTest: false,
    depthWrite: false,
  });
  const blitQuad = createFullscreenQuad(blitMat);
  const shared: SharedResources = {
    spectrumTex: dataTex(128),
    waveformTex: dataTex(512),
    noiseTex: createNoiseTexture(),
    blit: (texture, target) => {
      blitMat.uniforms.tMap.value = texture;
      blitQuad.render(renderer, target);
    },
  };
  const analysis = testAnalysis();
  useStudio.setState({ track: { name: `${TEST_SONG.artist} - ${TEST_SONG.title}`, source: 'file' }, lyrics: testLyricsSung(), analysis });

  const def = paintedScene({ id: 'painted-dev', name: kit.set.name, style: kit.style, set: kit.set, cast: kit.cast });
  const palette = resolvePalette(getPalette('midnight'));
  const audio = emptyFrame();
  const feel = new FeelTracker();
  const photos = [createPlaceholderPhoto()];
  let W = 0;
  let H = 0;
  let rt: THREE.WebGLRenderTarget | null = null;
  const size = (w: number, h: number) => {
    if (w === W && h === H && rt) return;
    W = w;
    H = h;
    renderer.setSize(w, h, false);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    rt?.dispose();
    rt = makeRenderTarget(w, h, { depthBuffer: true, samples: 4 });
  };
  size(Number(q.get('w')) || 1280, Number(q.get('h')) || 720);
  const inst = def.create({ renderer, width: W, height: H, shared }) as PaintedInstance;
  if (!isPaintedInstance(inst)) throw new Error('not a painted scene');

  const ctx = (t: number, params: ParamValues): FrameContext => {
    testFrame(audio, t, t - 1 / 60);
    return { renderer, time: t, dt: 1 / 60, frame: Math.round(t * 60), width: W, height: H, aspect: W / H, audio, feel: feel.update(audio, analysis, 1 / 60), params, palette, photos, shared, analysis, text: '' };
  };
  const draw = (t: number, params: ParamValues = {}) => {
    try {
      inst.render(ctx(t, params), rt!);
    } catch (e) {
      note(`render threw: ${e instanceof Error ? `${e.message}\n${(e.stack ?? '').split('\n').slice(1, 4).join('\n')}` : String(e)}`);
    }
    shared.blit(rt!.texture, null);
  };
  const ready = () => inst.prepare!(0, { params: {}, analysis, photos, hold: (p) => p.then(() => undefined) });
  const px = new Uint8Array(4);
  const drain = () => {
    const gl = renderer.getContext();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  };

  const t0 = performance.now();
  draw(0);
  await ready();
  drain();
  const paintMs = Math.round(performance.now() - t0);
  const shelf = inst.shelf();
  const all = () => [...errors, ...inst.player().errors];
  const ids = kit.set.shots.map((s) => s.id);
  const facts = () => ({ set: kit.set.id, shots: ids, bytes: shelf.bytes, pictures: shelf.leaves.length, paintMs });
  document.getElementById('note')!.textContent = [`${kit.set.name}: ${shelf.leaves.length} pictures, ${(shelf.bytes / 1e6).toFixed(0)} MB, painted in ${paintMs} ms`, ...kit.faults, ...all()].join('\n');

  const shape = (a: string, height: number): [number, number] => {
    const [x, y] = a.split(':').map(Number);
    const r = x / y || 16 / 9;
    // the same number of pixels as a wide frame that high
    const h = Math.round(Math.sqrt((height * height * (16 / 9)) / r) / 2) * 2;
    return [Math.round((h * r) / 2) * 2, h];
  };
  const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

  async function sheet(o: SheetOptions = {}) {
    const aspects = o.aspects ?? ['16:9'];
    const height = o.height ?? 720;
    const through = o.through ?? [0.5];
    const picks = o.shots === 'all' ? ids.map((_, i) => i) : o.shots?.map((s) => (typeof s === 'number' ? s : ids.indexOf(s))).filter((i) => i >= 0 && i < ids.length);
    const times = o.times ?? (picks ? [34] : [2, 12, 22, 31, 33, 44, 52, 62]);
    const list: { t: number; shot: number; u: number; aspect: string }[] = [];
    for (const aspect of aspects) for (const t of times) if (picks) for (const shot of picks) for (const u of through) list.push({ t, shot, u, aspect });
    else list.push({ t, shot: -1, u: 0, aspect });
    const cols = o.cols ?? (picks && through.length > 1 ? through.length * (picks.length > 4 ? 2 : 1) : Math.min(3, list.length));
    const cw = o.cell ?? 560;
    const rows: { h: number }[] = [];
    list.forEach((c, i) => {
      const [w, h] = shape(c.aspect, height);
      const r = Math.floor(i / cols);
      rows[r] = { h: Math.max(rows[r]?.h ?? 0, Math.round((cw * h) / w)) };
    });
    const out = document.createElement('canvas');
    out.width = cols * cw;
    out.height = rows.reduce((s, r) => s + r.h + 22, 0);
    const g = out.getContext('2d')!;
    g.fillStyle = '#111';
    g.fillRect(0, 0, out.width, out.height);
    g.font = '13px ui-monospace, Menlo, monospace';
    g.textBaseline = 'middle';
    g.imageSmoothingQuality = 'high';
    const held: string[] = [];
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      const [w, h] = shape(c.aspect, height);
      size(w, h);
      const p: ParamValues = c.shot >= 0 ? { shot: c.shot + 1, through: c.u } : {};
      draw(c.t, p);
      await ready();
      draw(c.t, p);
      const x = (i % cols) * cw;
      const y = rows.slice(0, Math.floor(i / cols)).reduce((s, r) => s + r.h + 22, 0);
      g.drawImage(canvas, 0, 0, w, h, x, y + 22, cw, Math.round((cw * h) / w));
      g.fillStyle = '#ddd';
      g.fillText(`${c.aspect}  ${fmt(c.t)} ${sectionAt(c.t).label}${c.shot >= 0 ? `  ${ids[c.shot]} (${Math.round(c.u * 100)}%)` : `  ${inst.player().now.shot}`}`, x + 6, y + 11);
    }
    for (const a of ['16:9', '9:16', '1:1', '4:5'])
      ids.forEach((id, i) => {
        const [w, h] = shape(a, 720);
        const f = Math.min(...[0, 1].map((u) => fitOf(kit.set, i, u, w / h).held));
        if (f < 0.9) held.push(`${id} in ${a}: ${Math.round(f * 100)}% of its box`);
      });
    // what a frame costs at 1440x900
    size(1440, 900);
    draw(33);
    await ready();
    for (let i = 0; i < 10; i++) draw(33 + i / 60);
    drain();
    const a = performance.now();
    let cpu = 0;
    for (let i = 0; i < 60; i++) {
      const s = performance.now();
      draw(33 + i / 15);
      cpu += performance.now() - s;
    }
    drain();
    const ms = { cpu: Math.round((cpu / 60) * 100) / 100, frame: Math.round(((performance.now() - a) / 60) * 100) / 100, ...inst.player().counts };
    return { sheet: out.toDataURL('image/png'), faults: kit.faults, errors: all(), ms, held, ...facts() };
  }

  /** a number for every frame, so runs can be compared */
  async function hash(o: { times: number[]; aspect?: string; height?: number; params?: ParamValues }) {
    const [w, h] = shape(o.aspect ?? '16:9', o.height ?? 360);
    size(w, h);
    draw(0);
    await ready();
    const buf = new Uint8Array(w * h * 4);
    const gl = renderer.getContext();
    return o.times.map((t) => {
      draw(t, o.params);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      let x = 0x811c9dc5;
      for (let i = 0; i < buf.length; i++) x = Math.imul(x ^ buf[i], 0x01000193);
      return x >>> 0;
    });
  }

  if (q.get('play') === '1') {
    let t = Number(q.get('t')) || 0;
    let on = true;
    let shot = 0;
    let last = performance.now();
    window.addEventListener('keydown', (e) => {
      if (e.key === ' ') on = !on;
      if (e.key === 'ArrowRight') shot = (shot + 1) % (ids.length + 1);
      if (e.key === 'ArrowLeft') shot = (shot + ids.length) % (ids.length + 1);
    });
    const loop = () => {
      const now = performance.now();
      if (on) t = (t + (now - last) / 1000) % TEST_SONG.duration;
      last = now;
      draw(t, shot ? { shot, through: (t / 8) % 1 } : {});
      requestAnimationFrame(loop);
    };
    loop();
  }
  return { sheet, hash, draw, inst, renderer, shared, ctx, target: () => rt!, facts, faults: kit.faults, all };
}

const booted = boot();
(window as unknown as Record<string, unknown>).__painted = {
  ready: booted.then(
    (b) => ({ ok: true, faults: b.faults, errors: b.all(), ...b.facts() }),
    (e) => {
      const m = `boot failed: ${e instanceof Error ? `${e.message}` : String(e)}`;
      note(m);
      document.getElementById('note')!.textContent = m;
      return { ok: false, faults: [], errors };
    },
  ),
  booted,
  sheet: async (o?: SheetOptions) => (await booted).sheet(o),
  hash: async (o: { times: number[]; aspect?: string; height?: number }) => (await booted).hash(o),
};
