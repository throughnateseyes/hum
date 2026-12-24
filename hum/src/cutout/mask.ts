/**
 * The subject of a clip, as a mask: 1 where the person (or the main thing) is, 0 where the place behind
 * them is. Everything that lifts the subject out of a clip (src/shot/treatments/subject.ts) asks here,
 * through one small interface, so the way the mask is found can be swapped for a real cut-out model
 * without touching the effects.
 *
 *   maskFor(clip, t)   the subject at second t of a clip, or null when nothing is known yet
 *   useMasker(m)       put another way of finding it behind maskFor
 *
 * The one here for now finds the subject from depth alone (src/depth, already read for Inside shots):
 * whatever stands clearly nearer than the rest of its own row of the picture. A person in a street is
 * nearer than the road and the buildings level with them, while the road at the bottom of the frame,
 * near as it is, is no nearer than the rest of its row. Of what stands out, the biggest, clearest
 * blobs near the middle are kept. It is a stand-in: edges follow the depth map (384 pixels across,
 * ten a second), so hair, hands and fast feet are soft or missing, and a person far away is lost.
 *
 * Masks are in the clip's own picture coordinates (u right, v up, the depth map's layout), so they line
 * up with the clip as it plays wherever a shot crops or pushes in on it.
 */
import * as THREE from 'three';
import type { ClipScene } from '../depth/types';
import { momentAt } from '../depth/read';

/** what a masker is handed: the clip's id, its depth reading (null: none yet) and its file (a model reads the picture) */
export interface MaskSource {
  id: string;
  scene: ClipScene | null;
  url?: string;
}

export interface MaskOptions {
  /** keep only the one main person (a sticker), not everyone found */
  one?: boolean;
}

export interface SubjectMask {
  /** the mask, one byte a pixel in every channel, rows bottom to top; linear filtering */
  texture: THREE.DataTexture;
  /** how much of the picture is subject, 0..1 */
  area: number;
  /** the subject's box and middle in clip uv (v up): u0, v0, u1, v1 */
  box: [number, number, number, number];
  centre: [number, number];
  /** how clearly the subject stands apart, 0..1 */
  sure: number;
  /** which masker made it */
  by: string;
}

export interface Masker {
  readonly name: string;
  maskFor(clip: MaskSource, t: number, o?: MaskOptions): SubjectMask | null;
  /** find what second t of a clip is cut out with, and settle once it is known */
  need?(clip: MaskSource, t: number): Promise<void>;
}

/* ───────── the depth stand-in ───────── */

interface Cut {
  /** 0..255 a pixel */
  m: Uint8Array;
  area: number;
  box: [number, number, number, number];
  centre: [number, number];
  sure: number;
}

/** find the subject in one depth map (nearness bytes, rows bottom to top) */
export function cutFromDepth(map: Uint8Array, w: number, h: number, one = false): Cut {
  const n = w * h;
  // what each row's background is: its median nearness, smoothed a little up and down
  const med = new Float32Array(h);
  const hist = new Uint32Array(256);
  for (let y = 0; y < h; y++) {
    hist.fill(0);
    const row = y * w;
    for (let x = 0; x < w; x++) hist[map[row + x]]++;
    let acc = 0;
    let b = 0;
    for (; b < 256; b++) {
      acc += hist[b];
      if (acc * 2 >= w) break;
    }
    med[y] = b;
  }
  const bg = new Float32Array(h);
  const R = Math.max(2, Math.round(h * 0.03));
  for (let y = 0; y < h; y++) {
    let s = 0;
    let c = 0;
    for (let k = -R; k <= R; k++) {
      const yy = y + k;
      if (yy < 0 || yy >= h) continue;
      s += med[yy];
      c++;
    }
    bg[y] = s / c;
  }
  // how much nearer than its row each pixel is
  const e = new Float32Array(n);
  const sorted: number[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = map[y * w + x] - bg[y];
      e[y * w + x] = v;
      if (v > 0 && (x + y) % 3 === 0) sorted.push(v);
    }
  sorted.sort((a, b) => a - b);
  const p99 = sorted.length ? sorted[Math.floor(sorted.length * 0.99)] : 0;
  // the near layer: a split of the whole picture's nearness in two (Otsu), so the far buildings that
  // stand out of a row of sky are not the subject
  hist.fill(0);
  for (let i = 0; i < n; i++) hist[map[i]]++;
  const near = otsu(hist, n);
  // upright, not ground: the ground gets nearer toward the bottom of the frame, a standing person keeps
  // one distance from head to foot. The ground's slope is read from the bottom fifth of the picture
  const D = Math.max(2, Math.round(h * 0.02));
  const slope = new Float32Array(n);
  const low: number[] = [];
  for (let y = D; y < h - D; y++)
    for (let x = 0; x < w; x++) {
      const g = map[(y - D) * w + x] - map[(y + D) * w + x];
      slope[y * w + x] = g;
      if (y < h * 0.2 && x % 2 === 0) low.push(g);
    }
  low.sort((a, b) => a - b);
  const ground = Math.max(3, low.length ? low[Math.floor(low.length * 0.5)] : 3);
  for (let i = 0; i < n; i++) {
    const b = map[i];
    const upright = slope[i] < ground * 0.45;
    // what is in the near layer and upright stands out; so does what is clearly nearer than its row, if near-ish
    const v = b >= near && upright ? Math.max(e[i], 0) + 24 : b >= near * 0.75 ? e[i] : -1;
    e[i] = v;
  }
  const hi = Math.max(16, Math.min(24, p99 * 0.38));
  const lo = hi * 0.5;

  // blobs of what stands out (at the low threshold), scored by what in them stands out clearly
  const label = new Int32Array(n).fill(-1);
  const blobs: { score: number; px: number[]; x0: number; x1: number; y0: number; y1: number; strong: number }[] = [];
  const stack: number[] = [];
  for (let i = 0; i < n; i++) {
    if (label[i] >= 0 || e[i] < lo) continue;
    const id = blobs.length;
    const px: number[] = [];
    let strong = 0;
    let sum = 0;
    let x0 = w;
    let x1 = 0;
    let y0 = h;
    let y1 = 0;
    stack.push(i);
    label[i] = id;
    while (stack.length) {
      const p = stack.pop()!;
      px.push(p);
      const x = p % w;
      const y = (p - x) / w;
      if (e[p] >= hi) {
        strong++;
        sum += e[p];
      }
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x > 0 && label[p - 1] < 0 && e[p - 1] >= lo) (label[p - 1] = id), stack.push(p - 1);
      if (x < w - 1 && label[p + 1] < 0 && e[p + 1] >= lo) (label[p + 1] = id), stack.push(p + 1);
      if (y > 0 && label[p - w] < 0 && e[p - w] >= lo) (label[p - w] = id), stack.push(p - w);
      if (y < h - 1 && label[p + w] < 0 && e[p + w] >= lo) (label[p + w] = id), stack.push(p + w);
    }
    if (strong < n * 0.002) continue;
    const bw = (x1 - x0 + 1) / w;
    const bh = (y1 - y0 + 1) / h;
    // a wide flat band is the ground or a wall, not a subject; people are taller than they are wide
    const shape = bw > 0.7 && bh < 0.3 ? 0.15 : Math.min(1.4, 0.6 + bh / Math.max(0.05, bw) * 0.3);
    const cx = (x0 + x1) / 2 / w - 0.5;
    const cy = (y0 + y1) / 2 / h - 0.45;
    const middle = Math.max(0.25, 1 - Math.hypot(cx * 1.2, cy) * 1.1);
    blobs.push({ score: sum * shape * middle, px, x0, x1, y0, y1, strong });
  }
  blobs.sort((a, b) => b.score - a.score);
  const kept = blobs.filter((b, i) => i === 0 || (!one && i < 5 && b.score > blobs[0].score * 0.3));

  const bin = new Uint8Array(n);
  let x0 = w;
  let x1 = 0;
  let y0 = h;
  let y1 = 0;
  for (const b of kept) {
    for (const p of b.px) bin[p] = 1;
    x0 = Math.min(x0, b.x0);
    x1 = Math.max(x1, b.x1);
    y0 = Math.min(y0, b.y0);
    y1 = Math.max(y1, b.y1);
  }
  // close small holes (grow by one, shrink by one), then soften the edge by a pixel
  const grown = morph(bin, w, h, true);
  const closed = morph(grown, w, h, false);
  const m = new Uint8Array(n);
  let area = 0;
  let cxs = 0;
  let cys = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = Math.min(w - 1, Math.max(0, x + dx));
          const yy = Math.min(h - 1, Math.max(0, y + dy));
          s += closed[yy * w + xx];
        }
      const v = Math.round((s / 9) * 255);
      m[y * w + x] = v;
      if (closed[y * w + x]) {
        area++;
        cxs += x;
        cys += y;
      }
    }
  const strongest = kept.reduce((s, b) => s + b.strong, 0);
  return {
    m,
    area: area / n,
    box: kept.length ? [x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h] : [0.4, 0.2, 0.6, 0.8],
    centre: area ? [cxs / area / w, cys / area / h] : [0.5, 0.5],
    sure: kept.length ? Math.min(1, (p99 / 60) * Math.min(1, strongest / (n * 0.01))) : 0,
  };
}

function otsu(hist: Uint32Array, n: number): number {
  let all = 0;
  for (let i = 0; i < 256; i++) all += i * hist[i];
  let wB = 0;
  let sB = 0;
  let best = 0;
  let at = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = n - wB;
    if (!wF) break;
    sB += t * hist[t];
    const mB = sB / wB;
    const mF = (all - sB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) {
      best = between;
      at = t;
    }
  }
  return at;
}

function morph(src: Uint8Array, w: number, h: number, grow: boolean): Uint8Array {
  const out = new Uint8Array(src.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let v = src[i];
      const l = x > 0 ? src[i - 1] : src[i];
      const r = x < w - 1 ? src[i + 1] : src[i];
      const d = y > 0 ? src[i - w] : src[i];
      const u = y < h - 1 ? src[i + w] : src[i];
      v = grow ? v | l | r | d | u : v & l & r & d & u;
      out[i] = v;
    }
  return out;
}

class DepthMasker implements Masker {
  readonly name = 'depth';
  /** cuts by clip id and depth sample, the latest few hundred */
  private readonly cuts = new Map<string, { of: Uint8Array; cut: Cut }>();
  /** one texture per clip, filled with the cut at the moment last asked for */
  private readonly out = new Map<string, { texture: THREE.DataTexture; key: string; of: Cut; mask: SubjectMask }>();

  private cut(scene: ClipScene, i: number, one: boolean): Cut | null {
    const map = scene.maps[i];
    if (!map) return null;
    const key = `${scene.id}:${i}:${one ? 1 : 0}`;
    let c = this.cuts.get(key);
    // (a sample's map is put on another scale once more of the clip is read)
    if (c?.of !== map) {
      c = { of: map, cut: cutFromDepth(map, scene.width, scene.height, one) };
      this.cuts.set(key, c);
      if (this.cuts.size > 400) this.cuts.delete(this.cuts.keys().next().value!);
    }
    return c.cut;
  }

  maskFor(clip: MaskSource, t: number, opts: MaskOptions = {}): SubjectMask | null {
    const s = clip.scene;
    const one = !!opts.one;
    if (!s || !s.maps.some((m) => m)) return null;
    const mo = momentAt(s, Math.max(0, t));
    const A = this.cut(s, mo.a, one);
    const B = this.cut(s, mo.b, one) ?? A;
    if (!A || !B) return null;
    const f = Math.round(mo.mix * 8) / 8;
    const key = `${s.id}:${mo.a}:${mo.b}:${f}:${one ? 1 : 0}`;
    let o = this.out.get(`${clip.id}|${one ? 1 : 0}`);
    if (o && o.key === key && o.of === A) return o.mask;
    const w = s.width;
    const h = s.height;
    if (!o || o.texture.image.width !== w || o.texture.image.height !== h) {
      o?.texture.dispose();
      const texture = new THREE.DataTexture(new Uint8Array(w * h * 4), w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.colorSpace = THREE.NoColorSpace;
      texture.generateMipmaps = false;
      o = { texture, key: '', of: A, mask: null as unknown as SubjectMask };
      this.out.set(`${clip.id}|${one ? 1 : 0}`, o);
    }
    const data = o.texture.image.data as Uint8Array;
    for (let i = 0; i < w * h; i++) {
      const v = A.m[i] + (B.m[i] - A.m[i]) * f;
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = data[i * 4 + 3] = v;
    }
    o.texture.needsUpdate = true;
    const lerp = (a: number, b: number) => a + (b - a) * f;
    o.key = key;
    o.of = A;
    o.mask = {
      texture: o.texture,
      area: lerp(A.area, B.area),
      box: [lerp(A.box[0], B.box[0]), lerp(A.box[1], B.box[1]), lerp(A.box[2], B.box[2]), lerp(A.box[3], B.box[3])],
      centre: [lerp(A.centre[0], B.centre[0]), lerp(A.centre[1], B.centre[1])],
      sure: Math.min(A.sure, B.sure),
      by: this.name,
    };
    return o.mask;
  }
}

const depth = new DepthMasker();
let masker: Masker = depth;
/** the cut-out model is loaded the first time a subject is asked for; until it is in (or if it can't
 *  load) the depth stand-in answers */
let modelAsked: Promise<void> | null = null;
function askModel(): Promise<void> {
  modelAsked ??= import('./model')
    .then((m) => m.startModel(depth))
    .then((model) => {
      if (model && masker === depth) masker = model;
    })
    .catch((err) => console.warn('[hum] the cut-out model could not load; finding people from depth instead', err));
  return modelAsked;
}

/** the subject of a clip at its second t (null: nothing known yet, e.g. its depth isn't read) */
export function maskFor(clip: MaskSource, t: number, o?: MaskOptions): SubjectMask | null {
  askModel();
  return masker.maskFor(clip, t, o);
}

/** a render waits for the masks it draws with: maskFor answers with what it has, which is not the same every time */
export async function needMask(clip: MaskSource, t: number): Promise<void> {
  await askModel();
  await masker.need?.(clip, t);
}

/** put another way of finding the subject behind maskFor (a cut-out model, say) */
export function useMasker(m: Masker) {
  modelAsked = Promise.resolve();
  masker = m;
}

export const maskerName = () => masker.name;

/** a fresh depth masker (for comparing, or trying a change to it in a running page) */
export const depthMasker = (): Masker => new DepthMasker();
