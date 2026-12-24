/// <reference lib="webworker" />
/**
 * Going through a clip frame by frame, away from the page: how its camera moved from each frame to the
 * next, and small pictures of it to find people in. The clip is decoded here; nothing leaves the browser.
 *
 * in:  { type: 'open', id, file, aspect } · { type: 'frames', id, from, to } (the open clip's seconds)
 *      · { type: 'interest', id, looks, w, h, masks, moved, gw, gh } · { type: 'close' }
 * out: { id, type: 'done', ... } · { id, type: 'error', message }
 */
import { corners, fitSlide, followBothWays, pyramid } from '../depth/track';
import { FrameSource } from '../shot/frameSource';
import { gridOf, interestOf } from './interest';
import type { Look } from './types';

type Msg =
  | { type: 'open'; id: number; file: Blob; aspect: number }
  | { type: 'frames'; id: number; from: number; to: number; every: number }
  | { type: 'interest'; id: number; looks: Look[]; w: number; h: number; masks: (Uint8Array | null)[]; moved: (Float32Array | null)[]; gw: number; gh: number }
  | { type: 'close'; id: number }
  | { type: 'cancel'; id: number };

const post = (m: Record<string, unknown>, move: Transferable[] = []) => (self as unknown as Worker).postMessage(m, move);

/** the longer side of the picture the camera's movement is measured on, and of the ones people are looked for in */
const FINE = 400;
const LOOK = 256;
const even = (x: number) => Math.max(2, Math.round(x / 2) * 2);
const sizeOf = (aspect: number, long: number): [number, number] => (aspect >= 1 ? [long, even(long / aspect)] : [even(long * aspect), long]);

let src: FrameSource | null = null;
let shape = 16 / 9;
let fine: OffscreenCanvasRenderingContext2D | null = null;
let look: OffscreenCanvasRenderingContext2D | null = null;
const sheet = (w: number, h: number) => {
  // (kept on the graphics chip: shrinking a frame there and reading back the little that is left is twice as quick)
  const g = new OffscreenCanvas(w, h).getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  return g;
};

interface Seen {
  luma: Float32Array;
  levels: ReturnType<typeof pyramid>;
}

/** the brightness of the picture on the fine sheet, rows bottom to top */
function seen(g: OffscreenCanvasRenderingContext2D): Seen {
  const { width: w, height: h } = g.canvas;
  const d = g.getImageData(0, 0, w, h).data;
  const luma = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let p = (h - 1 - y) * w * 4;
    for (let x = 0, o = y * w; x < w; x++, p += 4) luma[o + x] = 0.2126 * d[p] + 0.7152 * d[p + 1] + 0.0722 * d[p + 2];
  }
  return { luma, levels: pyramid(luma, w, h, 4) };
}

/** how unlike two frames are, 0..255 (their brightness, each less its own average) */
function unlike(a: Seen, b: Seen): number {
  const A = a.levels[a.levels.length - 1].d;
  const B = b.levels[b.levels.length - 1].d;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < A.length; i++) {
    ma += A[i];
    mb += B[i];
  }
  ma /= A.length;
  mb /= B.length;
  let s = 0;
  for (let i = 0; i < A.length; i++) s += Math.abs(A[i] - ma - (B[i] - mb));
  return s / A.length;
}

/** the slide from one frame to the next, in frame heights, and the share of the picture that went with it */
function between(a: Seen, b: Seen, w: number, h: number) {
  const from = corners(a.luma, w, h, 170);
  const n = from.length >> 1;
  if (n < 12) return null;
  const to = Float32Array.from(from);
  const ok = new Uint8Array(n).fill(1);
  followBothWays(a.levels, b.levels, from, to, ok);
  const p: number[] = [];
  const q: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!ok[i]) continue;
    p.push((from[i * 2] + 0.5 - w / 2) / h, (from[i * 2 + 1] + 0.5 - h / 2) / h);
    q.push((to[i * 2] + 0.5 - w / 2) / h, (to[i * 2 + 1] + 0.5 - h / 2) / h);
  }
  const fit = fitSlide(p, q, 0.9 / h);
  if (!fit) return null;
  return { ...fit, found: p.length / 2 / n };
}

/** how much each cell changed by itself between two frames, the camera's own slide taken out */
function movedBy(a: Seen, b: Seen, w: number, h: number, sx: number, sy: number, gw: number, gh: number): Float32Array {
  const out = new Float32Array(gw * gh);
  const count = new Float32Array(gw * gh);
  const ox = Math.round(sx * h);
  const oy = Math.round(sy * h);
  for (let y = 2; y < h - 2; y += 2)
    for (let x = 2; x < w - 2; x += 2) {
      const X = x - ox;
      const Y = y - oy;
      if (X < 1 || Y < 1 || X >= w - 1 || Y >= h - 1) continue;
      const i = y * w + x;
      const j = Y * w + X;
      // (an edge that lies half a point off is no movement)
      const edge = Math.abs(a.luma[j + 1] - a.luma[j - 1]) + Math.abs(a.luma[j + w] - a.luma[j - w]);
      const c = Math.min(gh - 1, Math.floor((y * gh) / h)) * gw + Math.min(gw - 1, Math.floor((x * gw) / w));
      out[c] += Math.max(0, Math.abs(b.luma[i] - a.luma[j]) - edge * 0.5);
      count[c]++;
    }
  for (let c = 0; c < out.length; c++) out[c] /= Math.max(1, count[c]);
  return out;
}

/** what a block of the clip shows. The frame before its first one is looked at too, so blocks join up */
async function frames(from: number, to: number, every: number) {
  const s = src!;
  const [w, h] = sizeOf(shape, FINE);
  const [lw, lh] = sizeOf(shape, LOOK);
  const [gw, gh] = gridOf(shape);
  fine = fine?.canvas.width === w && fine.canvas.height === h ? fine : sheet(w, h);
  look = look?.canvas.width === lw && look.canvas.height === lh ? look : sheet(lw, lh);
  const times: number[] = [];
  const x: number[] = [];
  const y: number[] = [];
  const turn: number[] = [];
  const sure: number[] = [];
  const cuts: number[] = [];
  const looks: Look[] = [];
  const moved: (Float32Array | null)[] = [];
  let prev: Seen | null = null;
  let before = -1;
  let t = Math.max(0, from - 0.02);
  let nextLook = from;
  const off: number[] = [];
  // two frames back, for what moves by itself
  let old: { s: Seen; x: number; y: number } | null = null;
  for (let guard = 0; guard < 4000; guard++) {
    const f = await s.at(t);
    const at = f.timestamp / 1e6;
    const lasts = (f.duration ?? 0) / 1e6 || 1 / 30;
    if (at <= before + 1e-6 || at >= to) {
      f.close();
      // (the last frame of the clip, again)
      if (at >= to || lasts <= 0 || t > at + lasts * 2) break;
      t += lasts;
      continue;
    }
    if (Math.abs(f.displayWidth / f.displayHeight / shape - 1) > 0.03) {
      f.close();
      throw new Error('the picture has another shape here');
    }
    // in two steps: one big step skips points and shimmers
    fine.drawImage(f, 0, 0, w, h);
    const now = seen(fine);
    const mine = at >= from - 1e-6;
    const wants = mine && at >= nextLook - 1e-6;
    if (wants) {
      look.drawImage(f, 0, 0, lw, lh);
      looks.push({ at, rgba: look.getImageData(0, 0, lw, lh).data as Uint8ClampedArray<ArrayBuffer> });
      nextLook = Math.max(nextLook + every, at + every * 0.5);
    }
    f.close();
    let got: ReturnType<typeof between> = null;
    if (prev) {
      const d = unlike(prev, now);
      // the clip itself cuts: nothing carries over, and the picture is far from like the one before
      off.push(d);
      const usual = off.slice(-12, -1).sort((a, b) => a - b)[Math.min(5, off.length >> 1)] ?? 0;
      got = between(prev, now, w, h);
      if (d > 14 && d > usual * 3 && (!got || got.share * got.found < 0.25)) {
        got = null;
        if (mine) cuts.push(times.length);
        old = null;
      }
    }
    if (mine) {
      times.push(at);
      x.push(got?.slide.x ?? 0);
      y.push(got?.slide.y ?? 0);
      turn.push(got?.slide.turn ?? 0);
      sure.push(got ? Math.round(255 * Math.min(1, got.share * got.found * 1.4)) : 0);
      if (wants) moved.push(prev && got ? (old ? movedBy(old.s, now, w, h, old.x + got.slide.x, old.y + got.slide.y, gw, gh) : movedBy(prev, now, w, h, got.slide.x, got.slide.y, gw, gh)) : null);
    }
    old = prev && got ? { s: prev, x: got.slide.x, y: got.slide.y } : null;
    prev = now;
    before = at;
    t = at + lasts + 0.0005;
  }
  return { times: Float32Array.from(times), x: Float32Array.from(x), y: Float32Array.from(y), turn: Float32Array.from(turn), sure: Uint8Array.from(sure), cuts, looks, moved, lw, lh, gw, gh };
}

function interest(m: Extract<Msg, { type: 'interest' }>) {
  const n = m.gw * m.gh;
  const who = new Uint8Array(n * m.looks.length);
  const pull = new Uint8Array(n * m.looks.length);
  const tint = new Uint8Array(n * 3 * m.looks.length);
  const people = new Float32Array(m.looks.length);
  m.looks.forEach((l, i) => {
    const mask = m.masks[i];
    const got = interestOf(l.rgba, m.w, m.h, mask ? { m: mask, w: m.w, h: m.h } : null, m.moved[i], m.gw, m.gh);
    who.set(got.who, i * n);
    pull.set(got.pull, i * n);
    tint.set(got.tint, i * n * 3);
    people[i] = got.people;
  });
  return { who, pull, tint, people };
}

// one thing at a time, in the order it was asked for
let turnOf: Promise<unknown> = Promise.resolve();
self.onmessage = (e: MessageEvent<Msg>) => {
  const m = e.data;
  if (m.type === 'cancel') return;
  turnOf = turnOf.then(async () => {
    try {
      if (m.type === 'open') {
        src?.close();
        src = await FrameSource.open(m.file);
        shape = m.aspect;
        post({ id: m.id, type: 'done', ok: !!src });
      } else if (m.type === 'frames') {
        if (!src) throw new Error('no clip is open');
        const got = await frames(m.from, m.to, m.every);
        post({ id: m.id, type: 'done', ...got }, [...got.looks.map((l) => l.rgba.buffer), got.times.buffer]);
      } else if (m.type === 'interest') {
        post({ id: m.id, type: 'done', ...interest(m) });
      } else {
        src?.close();
        src = null;
        post({ id: m.id, type: 'done' });
      }
    } catch (err) {
      post({ id: m.id, type: 'error', message: err instanceof Error ? err.message : String(err) });
    }
  });
};
