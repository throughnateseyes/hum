/**
 * Bringing a video clip into Hum: read its size and length, take its colours from three frames across
 * it, and keep a small still for the library. The clip itself stays a file; looks open their own
 * player on it when they need one (see ClipAsset in core/types.ts).
 */
import type { ClipAsset } from '../core/types';
import { plainPicture } from './hdr';
import { paletteFromPixels } from './palette';

const isVideo = (f: File) => f.type.startsWith('video/') || /\.(mp4|m4v|mov|webm)$/i.test(f.name);
export const looksLikeVideo = isVideo;

function waitFor(v: HTMLVideoElement, event: string, ms = 15000): Promise<void> {
  return new Promise((resolve, reject) => {
    const over = (then: () => void) => () => {
      clearTimeout(timer);
      v.removeEventListener(event, ok);
      v.removeEventListener('error', no);
      then();
    };
    const ok = over(resolve);
    const no = over(() => reject(new Error('could not be opened')));
    const timer = setTimeout(over(() => reject(new Error('timed out'))), ms);
    v.addEventListener(event, ok);
    v.addEventListener('error', no);
  });
}

/** a few at a time: a dozen players opening at once hold each other up until all of them seem stuck */
const AT_ONCE = 3;
let running = 0;
const waiting: (() => void)[] = [];
async function inTurn<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= AT_ONCE) await new Promise<void>((go) => waiting.push(go));
  running++;
  try {
    return await fn();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

/** a clip recorded by a web page often doesn't say how long it is until its end has been looked for */
async function findLength(v: HTMLVideoElement): Promise<void> {
  if (v.duration !== Infinity) return;
  const known = waitFor(v, 'durationchange', 8000).catch(() => undefined);
  v.currentTime = 1e7;
  await known;
}

/**
 * A file that was only copied in part: it says there is more of it than there is. A player opens it and stops
 * where it ends, in the middle of a video made with it, so it isn't taken.
 */
async function isPart(file: Blob): Promise<boolean> {
  for (let at = 0, n = 0; at + 16 <= file.size && n < 64; n++) {
    const d = new DataView(await file.slice(at, at + 16).arrayBuffer());
    let len = d.getUint32(0);
    if (len === 1) len = Number(d.getBigUint64(8));
    if (len < 8) return false;
    if (d.getUint32(4) === 0x6d646174 && at + len > file.size) return true;
    at += len;
  }
  return false;
}
const PART = 'It stops before its end, so it was probably not copied whole. Copy it over again.';

/** what is wrong with a file that won't open and what to do about it, in a sentence or two; '' when nothing can be told */
async function whatsWrong(file: Blob): Promise<string> {
  if (!file.size) return 'It is empty: copy it over again.';
  // the file's own list of what is in it (mp4 and mov): somewhere near the top level, start or end
  let codecs = '';
  let index = false;
  let body = false;
  for (let at = 0, n = 0; at + 16 <= file.size && n < 200; n++) {
    const d = new DataView(await file.slice(at, at + 16).arrayBuffer());
    const type = String.fromCharCode(d.getUint8(4), d.getUint8(5), d.getUint8(6), d.getUint8(7));
    if (!at && !/ftyp|moov|mdat|wide|free|skip/.test(type)) return /\.webm$/i.test(file instanceof File ? file.name : '') ? '' : 'It isn’t a video file inside, whatever its name says. Export it again as an MP4.';
    let len = d.getUint32(0);
    if (len === 1) len = Number(d.getBigUint64(8));
    if (len === 0) len = file.size - at;
    if (type === 'mdat') body = true;
    if (len < 8) break;
    if (type === 'moov' && at + len <= file.size) {
      index = true;
      const b = new Uint8Array(await file.slice(at, at + Math.min(len, 32 << 20)).arrayBuffer());
      for (let i = 0; i + 24 < b.length; i++) if (b[i] === 0x73 && b[i + 1] === 0x74 && b[i + 2] === 0x73 && b[i + 3] === 0x64) codecs += ` ${String.fromCharCode(...b.subarray(i + 16, i + 20))}`;
    }
    at += len;
  }
  if (!index) return body || file.size > 1000 ? PART : '';
  if (/hvc1|hev1|dvh1|dvhe/.test(codecs)) return 'It is in HEVC, the iPhone’s “High Efficiency” format, which this browser can’t play. Export it as H.264, or on the iPhone choose Settings, Camera, Formats, Most Compatible.';
  if (/ ap(c[nshoc]|4[hx])/.test(codecs)) return 'It is in ProRes, which browsers can’t play. Export it as an H.264 MP4.';
  if (codecs && !/avc1|avc3|av01|vp09|mp4v|encv/.test(codecs)) return /mp4a|lpcm|sowt|twos|ac-3|alac/.test(codecs) ? 'It has sound but no picture.' : 'It is in a format this browser can’t play. Export it as an H.264 MP4.';
  return 'Something in it is damaged. Export it again as an H.264 MP4.';
}

/** `file` is a video (or a Blob of one, with a name to show) */
export const loadClip = (file: File | Blob, name = file instanceof File ? file.name : 'clip'): Promise<ClipAsset> => inTurn(() => open(file, name));

async function open(file: File | Blob, name: string): Promise<ClipAsset> {
  const url = URL.createObjectURL(file);
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  try {
    v.src = url;
    // (a very long file, or one on a slow disk, takes its time)
    await waitFor(v, 'loadeddata', 30000);
    await findLength(v);
    if (!v.videoWidth || !Number.isFinite(v.duration) || v.duration <= 0) throw new Error('no picture');
    if (await isPart(file)) throw new Error('only a part');
    // three frames across the clip, stacked: its colours and its brightness bands come from all of them
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 36 * 3;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    for (const [i, at] of [0.2, 0.5, 0.8].entries()) {
      const there = waitFor(v, 'seeked');
      v.currentTime = Math.max(0, Math.min(v.duration - 0.05, v.duration * at));
      await there;
      g.drawImage(plainPicture(v), 0, i * 36, 64, 36);
      if (i === 1) {
        // the middle frame is also the library's still
        const t = document.createElement('canvas');
        t.width = 240;
        t.height = Math.max(1, Math.round((240 * v.videoHeight) / v.videoWidth));
        t.getContext('2d')!.drawImage(plainPicture(v), 0, 0, t.width, t.height);
        c.dataset.thumb = t.toDataURL('image/jpeg', 0.72);
      }
    }
    return {
      id: `clip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      name: name.replace(/\.[^.]+$/, '') || 'clip',
      url,
      file,
      duration: v.duration,
      width: v.videoWidth,
      height: v.videoHeight,
      thumb: c.dataset.thumb ?? '',
      palette: paletteFromPixels(g.getImageData(0, 0, 64, 36 * 3).data),
    };
  } catch (err) {
    URL.revokeObjectURL(url);
const slow = err instanceof Error && err.message === 'timed out';
    const why = await whatsWrong(file).catch(() => '');
    throw new Error(`Couldn’t open “${name}”. ${err instanceof Error && err.message === 'only a part' ? PART : slow ? 'It took too long to answer: try adding it again by itself.' : why || 'Try an MP4 or MOV.'}`);
  } finally {
    v.removeAttribute('src');
    v.load();
  }
}
