/**
 * Small pictures of the person's media for Claude to look at, and what can be measured without Claude.
 *
 *   sheetOf       which frames of a clip are worth showing: six of a short one (twelve when it has moments worth
 *                 landing on, each shown just before and as it happens), and of a clip with several shots, or a
 *                 long one, a few of each shot, 28 at the most. Each is the best second round there, by the
 *                 clip's log (src/log), never one that is blurred or covered when a better one is near
 *   sampleClip    that contact sheet, its seconds written on, and how much the clip moves, how bright it is
 *                 and how much the camera shakes
 *   photoSheet    one sheet with up to six photos on it
 *   toJpeg        a canvas as a JPEG that fits in a request
 *
 * Only these small sheets ever leave the browser, never a file. A clip is opened on one player of its
 * own, one clip at a time, and closed again, so the players the video uses are left alone; the page
 * gets to breathe between frames.
 */
import type { ClipAsset, MediaMeasure, PhotoAsset } from '../core/types';
import { bestSeconds, clipLogOf, type ClipLog } from '../log';
import { plainPicture } from '../shot/hdr';
import { sawOf, type ClipEvent, type ClipMotion } from '../timing';

/** the longest side of a sheet, and the most base64 text one picture may be (the server allows 400k) */
const SHEET_EDGE = 1280;
const MAX_CHARS = 380_000;
/** frames on a clip's sheet; twice as many when it has moments to look at */
const FRAMES = 6;
/** the moments of a clip Claude is shown: each the frame just before it, and the frame itself */
const SHOWN = 4;
/** how long before a moment the frame before it is, and after one that begins (s) */
const BEFORE = 0.4;
/** the most frames on a sheet, and the most shots of a clip that are shown */
const MOST_FRAMES = 28;
const MOST_SHOTS = 16;
/** a shot shown by itself gets this many at the most */
const PER_SHOT = 4;
/** photos on one sheet */
export const PHOTOS_PER_SHEET = 6;
/** the size pictures are measured at */
const MW = 48;
const MH = 27;
/** seconds between the frames that are compared */
const STEP = 0.1;

/** one of a clip's shots as Claude is told about it (numbered from 1 in this order) */
export interface ShownShot {
  /** its place in the clip's log */
  take: number;
  from: number;
  to: number;
  good: number;
  move: number;
  flaws: string[];
  /** the one before runs into it without a cut */
  runsOn?: true;
}

export interface ClipSample {
  jpeg: string;
  /** the seconds of the frames on the sheet, in order */
  times: number[];
  measure: MediaMeasure;
  /** the clip's moments on the sheet, in order: the second, and what was measured there */
  moments: { at: number; saw: string }[];
  /** its shots on the sheet, in order (none: it is one short shot) */
  shots: ShownShot[];
}

export const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

const stopIf = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
};

/** a canvas as base64 JPEG (no prefix), squeezed until it fits in a request */
export async function toJpeg(c: HTMLCanvasElement): Promise<string> {
  for (const q of [0.74, 0.6, 0.45, 0.3]) {
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', q));
    if (!blob) break;
    if (blob.size * 1.34 > MAX_CHARS) continue;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    // in pieces: one call with every byte overflows the stack
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  throw new Error('a picture could not be made small enough');
}

/** let go of a canvas's memory now rather than when the browser gets to it */
export function letGo(c: HTMLCanvasElement) {
  c.width = 0;
  c.height = 0;
}

/** a label in the corner of a frame, readable on any picture */
export function label(g: CanvasRenderingContext2D, text: string, x: number, y: number, size = 20) {
  g.font = `600 ${size}px ui-monospace, Menlo, monospace`;
  const w = g.measureText(text).width + size * 0.7;
  g.fillStyle = '#000';
  g.fillRect(x, y, w, size * 1.4);
  g.fillStyle = '#fff';
  g.textBaseline = 'middle';
  g.fillText(text, x + size * 0.35, y + size * 0.75);
}

const waitFor = (v: HTMLVideoElement, event: string, signal: AbortSignal | undefined, ms: number) =>
  new Promise<void>((resolve, reject) => {
    const end = (fn: () => void) => {
      clearTimeout(timer);
      v.removeEventListener(event, ok);
      v.removeEventListener('error', bad);
      signal?.removeEventListener('abort', stop);
      fn();
    };
    const ok = () => end(resolve);
    const bad = () => end(() => reject(new Error('could not be opened')));
    const stop = () => end(() => reject(new DOMException('Cancelled', 'AbortError')));
    const timer = setTimeout(() => end(() => reject(new Error('timed out'))), ms);
    v.addEventListener(event, ok);
    v.addEventListener('error', bad);
    signal?.addEventListener('abort', stop);
  });

async function seek(v: HTMLVideoElement, t: number, signal?: AbortSignal) {
  if (Math.abs(v.currentTime - t) < 1e-3 && !v.seeking) return;
  const done = waitFor(v, 'seeked', signal, 5000);
  v.currentTime = t;
  await done;
}

/** the picture on the player as brightness, small */
function grey(v: HTMLVideoElement, g: CanvasRenderingContext2D): Float32Array {
  g.drawImage(plainPicture(v), 0, 0, MW, MH);
  const d = g.getImageData(0, 0, MW, MH).data;
  const out = new Float32Array(MW * MH);
  for (let i = 0; i < out.length; i++) out[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
  return out;
}

const diff = (a: Float32Array, b: Float32Array) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / a.length;
};

/** how far the whole picture slid from a to b (in small pixels), by trying small slides */
function slide(a: Float32Array, b: Float32Array): [number, number] {
  let best = Infinity;
  let at: [number, number] = [0, 0];
  for (let dy = -3; dy <= 3; dy++)
    for (let dx = -4; dx <= 4; dx++) {
      let s = 0;
      for (let y = 4; y < MH - 4; y += 2) for (let x = 5; x < MW - 5; x += 2) s += Math.abs(a[y * MW + x] - b[(y + dy) * MW + x + dx]);
      // standing still wins a tie
      s += (Math.abs(dx) + Math.abs(dy)) * 0.02;
      if (s < best) {
        best = s;
        at = [dx, dy];
      }
    }
  return at;
}

const r2 = (x: number) => Math.round(x * 100) / 100;

/** the frames a clip's sheet shows, in order, with what is written on each */
export function sheetOf(d: number, key: string, log: ClipLog | undefined, moments: ClipEvent[]): { frames: { t: number; say: string }[]; shots: ShownShot[] } {
  const end = Math.max(0, d - 0.1);
  const takes = log?.takes ?? [];
  const several = takes.length > 1;
  // a moment's two frames side by side: what begins is seen a little after it, the rest a little before
  // (never past a cut of the clip's own, where it would show another shot)
  const inShot = (at: number, t: number) => {
    const k = takes.find((x) => at >= x.from - 0.05 && at < x.to);
    return k ? Math.max(k.from + 0.03, Math.min(k.to - 0.05, t)) : t;
  };
  const groups = moments.map((e, i) =>
    e.kind === 'start'
      ? [
          { t: e.at, say: `${key} m${i + 1}` },
          { t: Math.min(end, inShot(e.at, e.at + BEFORE)), say: `${key} m${i + 1} after` },
        ]
      : [
          { t: Math.max(0, inShot(e.at, e.at - BEFORE)), say: `${key} m${i + 1} before` },
          { t: e.at, say: `${key} m${i + 1}` },
        ],
  );
  const best = (a: number, b: number) => (log ? bestSeconds(log, a, b) : (a + b) / 2);
  const shots: ShownShot[] = [];
  if (several) {
    // more shots than fit: the best of them, and of ones that look alike only the best
    const order = takes.map((t, take) => ({ t, take })).sort((x, y) => y.t.good - x.t.good || x.take - y.take);
    const seen = new Set<string>();
    const pick: number[] = [];
    for (const again of [false, true])
      for (const { t, take } of order) {
        if (pick.length >= MOST_SHOTS || pick.includes(take) || (!again && t.like && seen.has(t.like))) continue;
        if (t.like) seen.add(t.like);
        pick.push(take);
      }
    pick.sort((x, y) => x - y);
    const each = Math.max(1, Math.min(PER_SHOT, Math.floor((MOST_FRAMES - groups.length * 2) / pick.length)));
    pick.forEach((take, i) => {
      const { from, to, good, move, flaws, runsOn } = takes[take];
      shots.push({ take, from, to, good, move, flaws, ...(runsOn ? { runsOn } : {}) });
      const n = Math.max(1, Math.min(each, Math.round((to - from) / 0.7)));
      for (let q = 0; q < n; q++) {
        const t = best(from + ((to - from) * q) / n, from + ((to - from) * (q + 1)) / n);
        groups.push([{ t: Math.max(from + 0.03, Math.min(end, to - 0.05, t)), say: `${key} shot ${i + 1} ${t.toFixed(1)}s` }]);
      }
    });
  } else {
    const plain = (moments.length ? FRAMES * 2 : FRAMES) - groups.length * 2;
    for (let i = 0; i < plain; i++) {
      const t = Math.max(0, Math.min(end, log ? best((d * i) / plain, (d * (i + 1)) / plain) : d * (0.03 + (0.92 * i) / Math.max(1, plain - 1))));
      groups.push([{ t, say: `${key} ${t.toFixed(1)}s` }]);
    }
  }
  return { frames: groups.sort((x, y) => x[0].t - y[0].t).flat(), shots };
}

/** how much a clip moves here and there, how bright it is and how much it shakes, from its log */
function measureOf(log: ClipLog, motion: ClipMotion, d: number): MediaMeasure {
  const n = Math.max(FRAMES, Math.min(9, Math.round(d)));
  const at: number[] = [];
  const moved: number[] = [];
  for (let i = 0; i < n; i++) {
    const from = Math.floor(((d * i) / n) / motion.step);
    const to = Math.max(from + 1, Math.floor(((d * (i + 1)) / n) / motion.step));
    let s = 0;
    let k = 0;
    for (let q = from; q < to && q < motion.act.length; q++) {
      s += Math.min(1, motion.act[q] * 0.75 + Math.hypot(motion.camX[q], motion.camY[q]) * 0.35 + Math.abs(motion.push[q]) * 0.3);
      k++;
    }
    at.push(r2((d * (i + 0.5)) / n));
    moved.push(r2(k ? s / k : 0));
  }
  return { at, motion: moved, bright: log.bright, shake: log.shake };
}

/** A clip's contact sheet and measures. `key` is what the sheet calls it (A, B, …). */
export async function sampleClip(c: Pick<ClipAsset, 'id' | 'url'>, key: string, motion: ClipMotion | null = null, signal?: AbortSignal): Promise<ClipSample> {
  stopIf(signal);
  const moments = (motion?.events ?? [])
    .filter((e) => e.kind !== 'cut' && e.strength >= 0.22)
    .sort((x, y) => y.strength - x.strength)
    .slice(0, SHOWN)
    .sort((x, y) => x.at - y.at);
  const log = clipLogOf(c.id);
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  const small = document.createElement('canvas');
  const sheet = document.createElement('canvas');
  try {
    const ready = waitFor(v, 'loadeddata', signal, 10000);
    v.src = c.url;
    await ready;
    const d = Math.max(0.2, v.duration);
    const aspect = v.videoWidth / Math.max(1, v.videoHeight);
    const { frames, shots } = sheetOf(d, key, log, moments);
    // a wide clip's frames go in rows of three, a tall one's in rows of six; smaller when there are many
    const many = frames.length > FRAMES * 2;
    const cols = aspect > 1 ? (many ? 4 : 3) : many ? 8 : 6;
    const rows = Math.ceil(frames.length / cols);
    const cw = Math.floor(SHEET_EDGE / cols);
    const ch = Math.min(Math.floor(SHEET_EDGE / rows), Math.round(cw / aspect));
    sheet.width = cw * cols;
    sheet.height = ch * rows;
    const g = sheet.getContext('2d')!;
    const times: number[] = [];
    // (measured here only when the clip has no log)
    const measure = log && motion ? measureOf(log, motion, d) : await measureHere(v, d, small, signal);
    for (const [k, { t, say }] of frames.entries()) {
      await seek(v, Math.min(d - 0.05, t), signal);
      const x = (k % cols) * cw;
      const y = Math.floor(k / cols) * ch;
      g.drawImage(plainPicture(v), x, y, cw, ch);
      label(g, say, x, y, many ? 16 : 20);
      times.push(r2(t));
      await breathe();
    }
    return { jpeg: await toJpeg(sheet), times, shots, moments: moments.map((e) => ({ at: r2(e.at), saw: sawOf(e) })), measure };
  } finally {
    v.removeAttribute('src');
    v.load();
    letGo(small);
    letGo(sheet);
  }
}

async function measureHere(v: HTMLVideoElement, d: number, small: HTMLCanvasElement, signal?: AbortSignal): Promise<MediaMeasure> {
  small.width = MW;
  small.height = MH;
  const sg = small.getContext('2d', { willReadFrequently: true })!;
  const n = Math.max(FRAMES, Math.min(9, Math.round(d)));
  const at: number[] = [];
  const motion: number[] = [];
  let bright = 0;
  let shake = 0;
  for (let i = 0; i < n; i++) {
    const t = Math.max(0, Math.min(d - 0.3, d * (0.03 + (0.92 * i) / (n - 1))));
    await seek(v, t, signal);
    const f0 = grey(v, sg);
    await seek(v, t + STEP, signal);
    const f1 = grey(v, sg);
    await seek(v, t + STEP * 2, signal);
    const f2 = grey(v, sg);
    at.push(r2(t));
    // a tenth of a second that changes the picture by 6% on average is a lot of movement
    motion.push(r2(Math.min(1, (diff(f0, f1) + diff(f1, f2)) / 2 / 0.06)));
    const a = slide(f0, f1);
    const b = slide(f1, f2);
    shake += Math.hypot(b[0] - a[0], b[1] - a[1]);
    bright += f0.reduce((s, x) => s + x, 0) / f0.length;
    await breathe();
  }
  return { at, motion, bright: r2(bright / n), shake: r2(Math.min(1, shake / n / 2.5)) };
}

/** Up to six photos on one sheet, each whole, with its key in the corner, and how bright each is */
export async function photoSheet(photos: { photo: PhotoAsset; key: string }[], signal?: AbortSignal): Promise<{ jpeg: string; bright: number[] }> {
  stopIf(signal);
  const cols = Math.min(3, photos.length);
  const rows = Math.ceil(photos.length / cols);
  const cw = Math.floor(Math.min(SHEET_EDGE / cols, 640));
  const ch = Math.floor(Math.min(SHEET_EDGE / rows, cw * 0.8));
  const c = document.createElement('canvas');
  const small = document.createElement('canvas');
  try {
    c.width = cw * cols;
    c.height = ch * rows;
    small.width = 16;
    small.height = 16;
    const g = c.getContext('2d')!;
    const sg = small.getContext('2d', { willReadFrequently: true })!;
    g.fillStyle = '#777';
    g.fillRect(0, 0, c.width, c.height);
    const bright: number[] = [];
    for (const [i, { photo, key }] of photos.entries()) {
      const x = (i % cols) * cw;
      const y = Math.floor(i / cols) * ch;
      const k = Math.min(cw / photo.width, ch / photo.height);
      const w = photo.width * k;
      const h = photo.height * k;
      g.drawImage(photo.image, x + (cw - w) / 2, y + (ch - h) / 2, w, h);
      label(g, key, x + (cw - w) / 2, y + (ch - h) / 2);
      sg.drawImage(photo.image, 0, 0, 16, 16);
      const d = sg.getImageData(0, 0, 16, 16).data;
      let s = 0;
      for (let p = 0; p < d.length; p += 4) s += (0.2126 * d[p] + 0.7152 * d[p + 1] + 0.0722 * d[p + 2]) / 255;
      bright.push(r2(s / 256));
      await breathe();
      stopIf(signal);
    }
    return { jpeg: await toJpeg(c), bright };
  } finally {
    letGo(c);
    letGo(small);
  }
}
