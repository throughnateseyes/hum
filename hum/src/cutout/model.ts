/**
 * Finding people with a cut-out model: MediaPipe's image segmenter running DeepLab v3, on this computer
 * (nothing is sent anywhere). It answers through the same Masker interface as the depth stand-in
 * (mask.ts), which still answers for any moment the model hasn't read yet, and for good if it can't load.
 *
 * Where things come from:
 *   - the segmenter's code and wasm ship inside @mediapipe/tasks-vision and are served with the app
 *   - the model, deeplab_v3.tflite (about 2.7 MB), comes once from MediaPipe's model storage on Google
 *     Cloud and is kept in the browser's Cache Storage ('hum-models'), so it is fetched only once
 *
 * How it reads a clip: a hidden player per clip is moved to a second, the frame drawn small (384 across,
 * the size of the depth maps) and segmented; the "person" confidence is the mask. Seconds are read on a
 * 0.1 s grid, from the one last asked for onward (a couple of seconds ahead, so playback finds them
 * ready), clip by clip as they are asked for. Between two read seconds the masks are blended.
 */
import * as THREE from 'three';
import { ImageSegmenter } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';
import type { Masker, MaskOptions, MaskSource, SubjectMask } from './mask';
import { decodedLike } from '../shot/frameSource';
import { plainFrame, plainPicture } from '../shot/hdr';
import { useStudio } from '../state/store';

export const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/deeplab_v3/float32/1/deeplab_v3.tflite';
const STEP = 0.1;
const WIDE = 384;
/** read this far ahead of the second last asked for */
const AHEAD = 2.5;

/** how the model is doing, for the dev readout and scripted checks */
export const stats = { device: '', frames: 0, segMs: 0, grabMs: 0, worstMs: 0, error: '' };

async function modelBytes(): Promise<Uint8Array> {
  const cache = 'caches' in self ? await caches.open('hum-models').catch(() => null) : null;
  let res = (await cache?.match(MODEL_URL)) ?? null;
  if (!res) {
    res = await fetch(MODEL_URL);
    if (!res.ok) throw new Error(`model ${res.status}`);
    await cache?.put(MODEL_URL, res.clone()).catch(() => undefined);
  }
  return new Uint8Array(await res.arrayBuffer());
}

async function makeSegmenter(): Promise<ImageSegmenter> {
  const bytes = await modelBytes();
  const files = { wasmLoaderPath, wasmBinaryPath };
  for (const delegate of ['GPU', 'CPU'] as const) {
    try {
      const s = await ImageSegmenter.createFromOptions(files, { baseOptions: { modelAssetBuffer: bytes, delegate }, runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false });
      stats.device = delegate;
      return s;
    } catch (err) {
      if (delegate === 'CPU') throw err;
    }
  }
  throw new Error('no segmenter');
}

/** one read second of a clip: the person confidence, 0..255, rows bottom to top */
interface Read {
  m: Uint8Array;
}

interface Cut {
  m: Uint8Array;
  /** where depth may add to the mask: round each person found, stretched down to where their feet are */
  allow: Uint8Array;
  area: number;
  box: [number, number, number, number];
  centre: [number, number];
  sure: number;
}

/** keep what is big enough to be a person (or, `one`, the main person only), and measure it */
function tidy(src: Uint8Array, w: number, h: number, one: boolean): Cut {
  const n = w * h;
  const label = new Int32Array(n).fill(-1);
  const blobs: { px: number[]; score: number }[] = [];
  const stack: number[] = [];
  for (let i = 0; i < n; i++) {
    if (label[i] >= 0 || src[i] < 128) continue;
    const id = blobs.length;
    const px: number[] = [];
    let sx = 0;
    let sy = 0;
    stack.push(i);
    label[i] = id;
    while (stack.length) {
      const p = stack.pop()!;
      px.push(p);
      const x = p % w;
      const y = (p - x) / w;
      sx += x;
      sy += y;
      if (x > 0 && label[p - 1] < 0 && src[p - 1] >= 128) (label[p - 1] = id), stack.push(p - 1);
      if (x < w - 1 && label[p + 1] < 0 && src[p + 1] >= 128) (label[p + 1] = id), stack.push(p + 1);
      if (y > 0 && label[p - w] < 0 && src[p - w] >= 128) (label[p - w] = id), stack.push(p - w);
      if (y < h - 1 && label[p + w] < 0 && src[p + w] >= 128) (label[p + w] = id), stack.push(p + w);
    }
    const cx = sx / px.length / w - 0.5;
    const cy = sy / px.length / h - 0.45;
    blobs.push({ px, score: px.length * Math.max(0.3, 1 - Math.hypot(cx, cy)) });
  }
  blobs.sort((a, b) => b.score - a.score);
  const min = n * 0.0015;
  const kept = blobs.filter((b, i) => b.px.length >= min && (!one || i === 0));
  const keep = new Uint8Array(n);
  for (const b of kept) for (const p of b.px) keep[p] = 1;
  // the model, seeing the frame small, loses legs and thin parts; depth keeps them, but also keeps signs
  // and poles. Depth is let in only round the people the model found: their box, a little wider, and
  // down to half their height again below them
  const allow = new Uint8Array(n);
  for (const b of kept) {
    let bx0 = w;
    let bx1 = 0;
    let by0 = h;
    let by1 = 0;
    for (const p of b.px) {
      const x = p % w;
      const y = (p - x) / w;
      if (x < bx0) bx0 = x;
      if (x > bx1) bx1 = x;
      if (y < by0) by0 = y;
      if (y > by1) by1 = y;
    }
    const bw = bx1 - bx0 + 1;
    const bh = by1 - by0 + 1;
    const ax0 = Math.max(0, Math.floor(bx0 - bw * 0.12));
    const ax1 = Math.min(w - 1, Math.ceil(bx1 + bw * 0.12));
    const ay0 = Math.max(0, Math.floor(by0 - bh * 0.6));
    const ay1 = Math.min(h - 1, Math.ceil(by1 + bh * 0.08));
    for (let y = ay0; y <= ay1; y++) allow.fill(1, y * w + ax0, y * w + ax1 + 1);
  }
  // the soft edge round what is kept stays (the model's confidence), the rest goes
  const m = new Uint8Array(n);
  let x0 = w;
  let x1 = 0;
  let y0 = h;
  let y1 = 0;
  let area = 0;
  let cxs = 0;
  let cys = 0;
  let conf = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let near = keep[i];
      if (!near && src[i] > 24)
        for (let d = 1; d <= 2 && !near; d++)
          near = (x >= d && keep[i - d]) || (x < w - d && keep[i + d]) || (y >= d && keep[i - d * w]) || (y < h - d && keep[i + d * w]) ? 1 : 0;
      if (!near) continue;
      m[i] = src[i];
      if (!keep[i]) continue;
      area++;
      cxs += x;
      cys += y;
      conf += src[i];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  return {
    m,
    allow,
    area: area / n,
    box: area ? [x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h] : [0.4, 0.2, 0.6, 0.8],
    centre: area ? [cxs / area / w, cys / area / h] : [0.5, 0.5],
    sure: area ? conf / area / 255 : 0,
  };
}

class Clip {
  readonly video: HTMLVideoElement;
  readonly reads = new Map<number, Read>();
  readonly cuts = new Map<string, Cut>();
  /** the grid second last asked for, and when it was asked */
  wantAt = 0;
  askedAt = 0;
  failed = false;
  w = WIDE;
  h = 216;
  ready: Promise<void>;
  /** the clip decoded in order, where that shows what the player does: the same picture for a second every time */
  frames: Awaited<ReturnType<typeof decodedLike>> = null;
  constructor(url: string, file?: Blob) {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.crossOrigin = 'anonymous';
    v.src = url;
    this.video = v;
    this.ready = new Promise<void>((res) => {
      v.addEventListener('loadeddata', () => res(), { once: true });
      v.addEventListener('error', () => ((this.failed = true), res()), { once: true });
    }).then(async () => {
      if (file && !this.failed) this.frames = await decodedLike(file, v).catch(() => null);
      if (v.videoWidth) this.h = Math.max(2, Math.round((WIDE * v.videoHeight) / v.videoWidth / 2) * 2);
    });
  }
  get last() {
    return Math.max(0, Math.floor(((this.video.duration || 0) - 0.05) / STEP));
  }
  cut(k: number, one: boolean): Cut | null {
    const r = this.reads.get(k);
    if (!r) return null;
    const key = `${k}:${one ? 1 : 0}`;
    let c = this.cuts.get(key);
    if (!c) {
      c = tidy(r.m, this.w, this.h, one);
      this.cuts.set(key, c);
      if (this.cuts.size > 600) this.cuts.delete(this.cuts.keys().next().value!);
    }
    return c;
  }
}

class ModelMasker implements Masker {
  readonly name = 'deeplab';
  private readonly clips = new Map<string, Clip>();
  private readonly out = new Map<string, { texture: THREE.DataTexture; key: string; from: SubjectMask | null; mask: SubjectMask }>();
  private readonly canvas = document.createElement('canvas');
  private readonly g = this.canvas.getContext('2d', { willReadFrequently: false })!;
  private person = 15;

  constructor(
    private readonly seg: ImageSegmenter,
    private readonly fallback: Masker,
  ) {
    const i = seg.getLabels().findIndex((l) => /person/i.test(l));
    if (i >= 0) this.person = i;
    void this.loop();
  }

  private clipOf(src: MaskSource): Clip | null {
    const id = src.id.replace(/#.*$/, '');
    let c = this.clips.get(id);
    if (!c) {
      const clip = useStudio.getState().clips.find((x) => x.id === id);
      const url = src.url ?? clip?.url;
      if (!url) return null;
      c = new Clip(url, clip?.file);
      this.clips.set(id, c);
    }
    return c.failed ? null : c;
  }

  /** seconds asked for by a render, read before any other */
  private readonly asked: { c: Clip; k: number; done: () => void }[] = [];

  async need(src: MaskSource, t: number): Promise<void> {
    const c = this.clipOf(src);
    await c?.ready;
    if (!c || c.failed) return;
    const a = Math.floor(Math.max(0, t) / STEP);
    const missing = [a, a + 1].filter((k) => !c.reads.has(k));
    if (missing.length && !src.id.includes('#')) {
      c.wantAt = a;
      c.askedAt = performance.now();
    }
    await Promise.all(missing.map((k) => new Promise<void>((done) => this.asked.push({ c, k, done }))));
  }

  maskFor(src: MaskSource, t: number, o: MaskOptions = {}): SubjectMask | null {
    const c = this.clipOf(src);
    if (!c) return this.fallback.maskFor(src, t, o);
    const at = Math.max(0, t) / STEP;
    const a = Math.floor(at);
    // reading follows the latest ask of each clip (a still's fixed second counts once it is read)
    if (!c.reads.has(a) || !c.reads.has(a + 1)) {
      c.wantAt = a;
      c.askedAt = performance.now();
    }
    const one = !!o.one;
    const A = c.cut(a, one) ?? c.cut(a + 1, one);
    const B = c.cut(a + 1, one) ?? A;
    if (!A || !B) return this.fallback.maskFor(src, t, o);
    const f = Math.round((at - a) * 8) / 8;
    const outKey = `${src.id}|${one ? 1 : 0}`;
    const key = `${a}:${f}:${c.reads.has(a)}:${c.reads.has(a + 1)}`;
    // depth fills in what the model lost, where it is allowed to (round the people found)
    const d = this.fallback.maskFor(src, t, o);
    let out = this.out.get(outKey);
    if (out && out.key === key && out.from === d) return out.mask;
    const { w, h } = c;
    if (!out || out.texture.image.width !== w || out.texture.image.height !== h) {
      out?.texture.dispose();
      const texture = new THREE.DataTexture(new Uint8Array(w * h * 4), w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.colorSpace = THREE.NoColorSpace;
      texture.generateMipmaps = false;
      out = { texture, key: '', from: null, mask: null as unknown as SubjectMask };
      this.out.set(outKey, out);
    }
    const data = out.texture.image.data as Uint8Array;
    const dd = d && d.texture.image.width === w && d.texture.image.height === h ? (d.texture.image.data as Uint8Array) : null;
    const allow = f < 0.5 ? A.allow : B.allow;
    for (let i = 0; i < w * h; i++) {
      let v = A.m[i] + (B.m[i] - A.m[i]) * f;
      if (dd && allow[i] && dd[i * 4] > v) v = dd[i * 4];
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = data[i * 4 + 3] = v;
    }
    out.texture.needsUpdate = true;
    const l = (p: number, q: number) => p + (q - p) * f;
    out.key = key;
    out.from = d;
    out.mask = {
      texture: out.texture,
      area: l(A.area, B.area),
      box: [l(A.box[0], B.box[0]), l(A.box[1], B.box[1]), l(A.box[2], B.box[2]), l(A.box[3], B.box[3])],
      centre: [l(A.centre[0], B.centre[0]), l(A.centre[1], B.centre[1])],
      sure: Math.min(A.sure, B.sure),
      by: this.name,
    };
    return out.mask;
  }

  /** the next second to read: of the clip asked for most lately, the first unread from its ask onward */
  private next(): { c: Clip; k: number; done?: () => void } | null {
    const first = this.asked.shift();
    if (first) return first;
    const now = performance.now();
    const clips = [...this.clips.values()].filter((c) => !c.failed && now - c.askedAt < 4000).sort((x, y) => y.askedAt - x.askedAt);
    for (const c of clips) {
      const end = Math.min(c.last, c.wantAt + Math.round(AHEAD / STEP));
      for (let k = Math.max(0, c.wantAt); k <= end; k++) if (!c.reads.has(k)) return { c, k };
    }
    return null;
  }

  private async loop() {
    for (;;) {
      const job = this.next();
      if (!job) {
        await new Promise((r) => setTimeout(r, 60));
        continue;
      }
      try {
        if (!job.c.reads.has(job.k)) await this.read(job.c, job.k);
      } catch (err) {
        stats.error = err instanceof Error ? err.message : String(err);
        job.c.reads.set(job.k, { m: new Uint8Array(job.c.w * job.c.h) });
      }
      job.done?.();
      // let the page draw between reads
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  private async read(c: Clip, k: number) {
    await c.ready;
    if (c.failed) return;
    const t0 = performance.now();
    const v = c.video;
    const t = Math.min(k * STEP, Math.max(0, (v.duration || 0) - 0.05));
    const got = c.frames && (await c.frames.at(t).catch(() => null));
    if (!got && Math.abs(v.currentTime - t) > 1e-3) {
      await new Promise<void>((res) => {
        const done = () => res();
        v.addEventListener('seeked', done, { once: true });
        v.currentTime = t;
        setTimeout(done, 1500);
      });
    }
    const { w, h } = c;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    // (in place of the last picture: drawn over it, that one would show through along the edges)
    this.g.globalCompositeOperation = 'copy';
    const pic = got ? plainFrame(got) : plainPicture(v);
    this.g.drawImage(pic, 0, 0, w, h);
    if (got) (pic as VideoFrame | ImageBitmap).close();
    const t1 = performance.now();
    const res = this.seg.segment(this.canvas);
    const conf = res.confidenceMasks?.[this.person]?.getAsFloat32Array();
    const t2 = performance.now();
    const m = new Uint8Array(w * h);
    if (conf && conf.length === w * h)
      for (let y = 0; y < h; y++) {
        // the model's rows run top to bottom, a mask's bottom to top
        const from = (h - 1 - y) * w;
        for (let x = 0; x < w; x++) m[y * w + x] = Math.round(Math.min(1, Math.max(0, conf[from + x])) * 255);
      }
    res.close();
    c.reads.set(k, { m });
    stats.frames++;
    stats.grabMs += (t1 - t0 - stats.grabMs) / Math.min(stats.frames, 50);
    stats.segMs += (t2 - t1 - stats.segMs) / Math.min(stats.frames, 50);
    stats.worstMs = Math.max(stats.worstMs, t2 - t0);
  }
}

/** one for the whole page */
let segmenter: Promise<ImageSegmenter> | null = null;
function theSegmenter(): Promise<ImageSegmenter> {
  segmenter ??= makeSegmenter().catch((err) => {
    segmenter = null;
    throw err;
  });
  return segmenter;
}

/** how surely each point of a picture is a person, 0..255, rows top to bottom (src/sight finds who to follow with it); throws when the model can't load */
export async function peopleIn(picture: ImageData): Promise<Uint8Array> {
  const seg = await theSegmenter();
  const i = seg.getLabels().findIndex((l) => /person/i.test(l));
  const res = seg.segment(picture);
  const conf = res.confidenceMasks?.[i >= 0 ? i : 15]?.getAsFloat32Array();
  const m = new Uint8Array(picture.width * picture.height);
  if (conf?.length === m.length) for (let k = 0; k < m.length; k++) m[k] = Math.round(Math.min(1, Math.max(0, conf[k])) * 255);
  res.close();
  return m;
}

/** load the model and make a masker of it (null: it could not load; depth answers instead) */
export async function startModel(fallback: Masker): Promise<Masker | null> {
  try {
    const seg = await theSegmenter();
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__cutout = stats;
    return new ModelMasker(seg, fallback);
  } catch (err) {
    stats.error = err instanceof Error ? err.message : String(err);
    console.warn('[hum] the cut-out model could not load', err);
    return null;
  }
}
