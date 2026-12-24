import { LinearMipmapNearestFilter } from 'three';
import type { PhotoAsset } from '../../core/types';
import { useStudio } from '../../state/store';
import { makePhotoTexture, photoId } from './common';
import { isHeic, openHeic } from './heic';

/** a wide photo cropped into a tall 1080 x 1920 frame needs 2560 across to be drawn pixel for pixel */
const MAX_SIDE = 2560;

interface Decoded {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}

async function decode(file: File): Promise<Decoded> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { source: bmp, width: bmp.width, height: bmp.height, release: () => bmp.close() };
    } catch {
      /* fall through to <img> (some formats only decode there) */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, release: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    if (!file.size) throw new Error(`“${file.name}” is empty. Copy it over again.`);
    if (await isHeic(file).catch(() => false)) {
      const c = await openHeic(file).catch(() => null);
      if (c) return { source: c, width: c.width, height: c.height, release: () => (c.width = c.height = 1) };
      throw new Error(`“${file.name}” is an iPhone photo (HEIC) that couldn’t be opened here. Export it from Photos as a JPEG and add that.`);
    }
    throw new Error(`Couldn’t open “${file.name}” as a photo. Try a JPEG, PNG or WebP.`);
  }
}

/** Decode a dropped image file, downscale it to ≤2560 px on the long side, and make a texture. */
export async function loadPhoto(file: File): Promise<PhotoAsset> {
  try {
    return await inTurn(() => open(file));
  } catch (err) {
    // (said here: whoever asked for a whole set of photos carries on with the rest)
    if (err instanceof Error) useStudio.getState().flash(err.message);
    throw err;
  }
}

/** a few at a time: fifty large photos opened at once would fill the memory */
let running = 0;
const waiting: (() => void)[] = [];
async function inTurn<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= 3) await new Promise<void>((go) => waiting.push(go));
  running++;
  try {
    return await fn();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

async function open(file: File): Promise<PhotoAsset> {
  if (file.type && !file.type.startsWith('image/')) {
    throw new Error(`“${file.name}” isn’t a photo.`);
  }
  const d = await decode(file);
  try {
    if (!d.width || !d.height) throw new Error(`“${file.name}” has no picture in it.`);
    const s = Math.min(1, MAX_SIDE / Math.max(d.width, d.height));
    const w = Math.max(1, Math.round(d.width * s));
    const h = Math.max(1, Math.round(d.height * s));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    // (kept in plain memory: on the graphics chip each photo holds on to its full-size original too, about 90 MB
    // for one from a phone, and thirty of them filled it)
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('2D canvas unavailable');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(d.source, 0, 0, w, h);
    // (cut out small, in a collage, it is read from a smaller copy, or its fine lines would sparkle)
    const texture = makePhotoTexture(canvas);
    texture.minFilter = LinearMipmapNearestFilter;
    texture.generateMipmaps = true;
    return {
      id: photoId(),
      name: file.name.replace(/\.[^.]+$/, '') || 'photo',
      texture,
      image: canvas,
      width: w,
      height: h,
    };
  } finally {
    d.release();
  }
}
