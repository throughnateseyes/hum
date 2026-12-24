/// <reference lib="webworker" />
/**
 * Looking at one moment of a clip or photo away from the page (developMeasure.ts does the sums).
 *
 * in:  { id, frame, t, fine } the picture (a VideoFrame or an ImageBitmap; it is closed here), its second,
 *      and whether its grain and edges are wanted too (they take pieces at its own size)
 * out: { id, type: 'done', sample } · { id, type: 'error', message }
 */
import { sampleOf, type Looked } from './developMeasure';

interface Msg {
  id: number;
  type?: 'cancel';
  frame: VideoFrame | ImageBitmap;
  t: number;
  fine: boolean;
}

/** the longest side of the small copy, and the side of a piece */
const SMALL = 192;
const PIECE = 192;
/** where the pieces are taken: the middle, and half way to each corner */
const SPOTS = [
  [0.5, 0.5],
  [0.22, 0.3],
  [0.78, 0.3],
  [0.22, 0.72],
  [0.78, 0.72],
];

const sheet = new OffscreenCanvas(1, 1);
const g = sheet.getContext('2d', { willReadFrequently: true })!;

function look(src: VideoFrame | ImageBitmap, fine: boolean): Looked {
  const W = 'displayWidth' in src ? src.displayWidth : src.width;
  const H = 'displayHeight' in src ? src.displayHeight : src.height;
  const k = Math.min(1, SMALL / Math.max(W, H));
  const w = Math.max(8, Math.round(W * k));
  const h = Math.max(8, Math.round(H * k));
  // (halved on the way down: one big step skips pixels, and what it skips changes from frame to frame)
  let from: CanvasImageSource = src;
  let fw = W;
  let fh = H;
  while (fw > w * 2.5) {
    const half = new OffscreenCanvas(Math.max(w, Math.round(fw / 2)), Math.max(h, Math.round(fh / 2)));
    half.getContext('2d', { willReadFrequently: true })!.drawImage(from, 0, 0, half.width, half.height);
    from = half;
    fw = half.width;
    fh = half.height;
  }
  sheet.width = w;
  sheet.height = h;
  g.drawImage(from, 0, 0, w, h);
  const small = { data: g.getImageData(0, 0, w, h).data, w, h };
  const pieces: Looked['pieces'] = [];
  if (fine) {
    const p = Math.min(PIECE, W, H);
    sheet.width = sheet.height = p;
    for (const [x, y] of SPOTS) {
      const x0 = Math.round(Math.max(0, Math.min(W - p, x * W - p / 2)));
      const y0 = Math.round(Math.max(0, Math.min(H - p, y * H - p / 2)));
      g.drawImage(src, x0, y0, p, p, 0, 0, p, p);
      pieces.push({ data: g.getImageData(0, 0, p, p).data, w: p, h: p });
    }
  }
  return { small, pieces };
}

self.onmessage = (e: MessageEvent<Msg>) => {
  const m = e.data;
  if (m.type === 'cancel') return;
  const post = (x: Record<string, unknown>) => (self as unknown as Worker).postMessage({ id: m.id, ...x });
  try {
    post({ type: 'done', sample: sampleOf(m.t, look(m.frame, m.fine)) });
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  } finally {
    m.frame.close();
  }
};
