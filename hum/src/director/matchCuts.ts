/**
 * Match cuts: rhymes between two of the person's clips, found here in the browser (nothing is sent but
 * the few lines that name them). A cut from one clip at its second to another at its second "matches"
 * when the two frames share something a viewer feels across the cut:
 *
 *   shape      the frames are laid out alike (light and dark in the same places: a doorway becomes a
 *              doorway, a round thing in the middle becomes a round thing in the middle)
 *   place      the subject (where the picture's contrast gathers) sits in the same spot
 *   colour     the same strong colour fills both
 *   direction  what moves keeps moving the same way across the cut
 *
 * Each clip is looked at once, a small picture every half second (and at its noted good starts), and
 * the frames are compared pair by pair. Claude is given the best few, each with a key (r1, r2, …), and
 * chooses which to cut on in the shots step; code then puts the two seconds either side of a part
 * boundary, which is already on the beat (footageDirector.ts).
 */
import type { ClipAsset } from '../core/types';
import { hiddenIn, logOf } from '../log';
import { motionOf } from '../timing';
import { plainPicture } from '../shot/hdr';
import { notesOf } from './media';

/** the size frames are compared at, and the grid the shape is read on */
const W = 32;
const H = 18;
const GX = 8;
const GY = 4;
/** seconds between frames looked at */
const STEP = 0.5;
/** how many rhymes Claude is shown */
const SHOWN = 6;

interface Frame {
  t: number;
  /** the grid's brightness, made zero-mean and unit-spread (the shape) */
  grid: Float32Array;
  /** where the contrast gathers, 0..1 from the left and the top, and how tightly (0 all over, 1 a point) */
  cx: number;
  cy: number;
  tight: number;
  /** the main colour: hue 0..1, how much of the frame is strongly that colour */
  hue: number;
  vivid: number;
  bright: number;
  /** which way it goes, frame heights a second (from the timing read; 0 when unknown) */
  vx: number;
  vy: number;
}

export type RhymeKind = 'shape' | 'place' | 'colour' | 'direction';

export interface Rhyme {
  key: string;
  /** out of `a` at its second, into `b` at its second */
  a: string;
  at: number;
  b: string;
  bt: number;
  kinds: RhymeKind[];
  score: number;
  /** what they share, in a few plain words */
  saw: string;
}

const looked = new Map<string, Frame[]>();
/** the strongest rhyme out of one clip into another, from the last findRhymes */
const best = new Map<string, Rhyme>();
export const bestRhyme = (a: string, b: string): Rhyme | null => best.get(`${a}>${b}`) ?? null;
const looking = new Map<string, Promise<Frame[]>>();

const wait = (v: HTMLVideoElement, ev: string, ms: number) =>
  new Promise<void>((res, rej) => {
    const t = setTimeout(() => rej(new Error('timed out')), ms);
    v.addEventListener(
      ev,
      () => {
        clearTimeout(t);
        res();
      },
      { once: true },
    );
  });

const HUES = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'violet', 'pink'];
const hueName = (h: number) => HUES[Math.floor(((h * 360 + 15) % 360) / 45)];
const spot = (x: number, y: number) => `${y < 0.36 ? 'top ' : y > 0.64 ? 'bottom ' : ''}${x < 0.36 ? 'left' : x > 0.64 ? 'right' : y < 0.36 || y > 0.64 ? 'middle' : 'centre'}`;
const way = (vx: number, vy: number) => (Math.abs(vx) > Math.abs(vy) ? (vx > 0 ? 'right' : 'left') : vy > 0 ? 'up' : 'down');

function frameOf(d: Uint8ClampedArray, t: number, vx: number, vy: number): Frame {
  const lum = new Float32Array(W * H);
  let mean = 0;
  // hue votes: eight bins, weighted by saturation
  const bins = new Float32Array(8);
  for (let i = 0; i < W * H; i++) {
    const r = d[i * 4] / 255;
    const g = d[i * 4 + 1] / 255;
    const b = d[i * 4 + 2] / 255;
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    lum[i] = l;
    mean += l;
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    const s = mx > 0.08 ? (mx - mn) / mx : 0;
    if (s > 0.35 && mx > 0.2) {
      let h = 0;
      if (mx === r) h = ((g - b) / (mx - mn)) % 6;
      else if (mx === g) h = (b - r) / (mx - mn) + 2;
      else h = (r - g) / (mx - mn) + 4;
      h = ((h / 6) % 1 + 1) % 1;
      bins[Math.floor(((h * 360 + 22.5) % 360) / 45)] += s;
    }
  }
  mean /= W * H;
  const grid = new Float32Array(GX * GY);
  let cx = 0;
  let cy = 0;
  let wsum = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const l = lum[y * W + x];
      grid[Math.floor((y * GY) / H) * GX + Math.floor((x * GX) / W)] += l;
      const w = Math.abs(l - mean) ** 2;
      cx += w * (x + 0.5);
      cy += w * (y + 0.5);
      wsum += w;
    }
  cx = wsum ? cx / wsum / W : 0.5;
  cy = wsum ? cy / wsum / H : 0.5;
  let spread = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const w = Math.abs(lum[y * W + x] - mean) ** 2;
      spread += w * Math.hypot((x + 0.5) / W - cx, (y + 0.5) / H - cy);
    }
  spread = wsum ? spread / wsum : 0.5;
  let gm = 0;
  for (const v of grid) gm += v;
  gm /= grid.length;
  let gs = 0;
  for (let i = 0; i < grid.length; i++) {
    grid[i] -= gm;
    gs += grid[i] * grid[i];
  }
  gs = Math.sqrt(gs / grid.length) || 1;
  for (let i = 0; i < grid.length; i++) grid[i] /= gs;
  let best = 0;
  for (let i = 1; i < 8; i++) if (bins[i] > bins[best]) best = i;
  return { t, grid, cx, cy, tight: Math.max(0, Math.min(1, (0.36 - spread) / 0.14)), hue: best / 8, vivid: bins[best] / (W * H), bright: mean, vx, vy };
}

/** a clip's frames, once */
function lookAt(c: ClipAsset): Promise<Frame[]> {
  const had = looked.get(c.id);
  if (had) return Promise.resolve(had);
  const going = looking.get(c.id);
  if (going) return going;
  const p = (async () => {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const g = cv.getContext('2d', { willReadFrequently: true })!;
    const out: Frame[] = [];
    try {
      const ready = wait(v, 'loadeddata', 10000);
      v.src = c.url;
      await ready;
      const d = Math.max(0.5, v.duration);
      const n = notesOf(c.id);
      const times = new Set<number>();
      for (let t = 0.2; t < d - 0.2; t += STEP) times.add(Math.round(t * 10) / 10);
      for (const x of n?.ins ?? []) times.add(Math.round(x.at * 10) / 10);
      for (const t of [...times].sort((a, b) => a - b)) {
        const seeked = wait(v, 'seeked', 5000);
        v.currentTime = Math.min(d - 0.05, t);
        await seeked;
        g.drawImage(plainPicture(v), 0, 0, W, H);
        // (which way it goes is filled in when the frames are compared: the clip's motion may not be read yet)
        out.push(frameOf(g.getImageData(0, 0, W, H).data, t, 0, 0));
        await new Promise((r) => setTimeout(r, 0));
      }
    } catch (err) {
      console.warn('match cuts: a clip could not be looked at', err);
    } finally {
      v.removeAttribute('src');
      v.load();
    }
    looked.set(c.id, out);
    looking.delete(c.id);
    return out;
  })();
  looking.set(c.id, p);
  return p;
}

/** which way each frame goes, from the clip's motion as read now (src/timing) */
function withMotion(id: string, frames: Frame[]) {
  const m = motionOf(id);
  if (!m) return;
  for (const f of frames) {
    const k = Math.max(0, Math.min(m.act.length - 1, Math.floor(f.t / m.step)));
    f.vx = m.camX[k] + m.goX[k] * 0.7;
    f.vy = m.camY[k] + m.goY[k] * 0.7;
  }
}

/** start looking at every clip now, in the background */
export function beginRhymes(clips: ClipAsset[]) {
  for (const c of clips) void lookAt(c);
}

/** how far a frame's subject sits from the middle */
const off = (f: Frame) => Math.hypot(f.cx - 0.5, f.cy - 0.5);

/** how much two frames rhyme, kind by kind (0..1 each) */
function rhymeOf(a: Frame, b: Frame): Record<RhymeKind, number> {
  let dot = 0;
  for (let i = 0; i < a.grid.length; i++) dot += a.grid[i] * b.grid[i];
  const corr = dot / a.grid.length;
  const near = Math.hypot(a.cx - b.cx, a.cy - b.cy);
  const dh = Math.abs(((a.hue - b.hue + 1.5) % 1) - 0.5);
  const la = Math.hypot(a.vx, a.vy);
  const lb = Math.hypot(b.vx, b.vy);
  const cos = la > 0.1 && lb > 0.1 ? (a.vx * b.vx + a.vy * b.vy) / (la * lb) : 0;
  return {
    shape: Math.max(0, (corr - 0.6) / 0.35),
    // (only a lopsided frame says where its subject is: a mass in the middle is every frame)
    place: Math.min(off(a), off(b)) > 0.07 ? Math.max(0, 1 - near / 0.08) * Math.min(1, Math.min(off(a), off(b)) / 0.14) * (0.6 + 0.4 * Math.min(a.tight, b.tight)) : 0,
    colour: Math.min(a.vivid, b.vivid) > 0.05 ? Math.max(0, 1 - dh / 0.07) * Math.min(1, Math.min(a.vivid, b.vivid) / 0.12) : 0,
    direction: cos > 0.8 ? ((cos - 0.8) / 0.2) * Math.min(1, Math.min(la, lb) / 0.4) : 0,
  };
}

function sayOf(a: Frame, b: Frame, kinds: RhymeKind[]): string {
  return kinds
    .map((k) =>
      k === 'shape'
        ? 'the frames are laid out alike'
        : k === 'place'
          ? `the subject at ${spot((a.cx + b.cx) / 2, (a.cy + b.cy) / 2)} in both`
          : k === 'colour'
            ? `${hueName(a.hue)} fills both`
            : `both move ${way(a.vx + b.vx, a.vy + b.vy)}`,
    )
    .join(', ');
}

/**
 * The best rhymes between the clips, waiting a little for any still being looked at. `ids` are the
 * clips the request may name (with the keys it calls them by).
 */
export async function findRhymes(clips: ClipAsset[], ms = 8000): Promise<Rhyme[]> {
  const all = await Promise.race([Promise.all(clips.map(lookAt)), new Promise<null>((r) => setTimeout(() => r(null), ms))]);
  const frames = all ?? clips.map((c) => looked.get(c.id) ?? []);
  clips.forEach((c, i) => withMotion(c.id, frames[i]));
  const cands: Rhyme[] = [];
  clips.forEach((ca, i) =>
    clips.forEach((cb, j) => {
      if (i === j) return;
      // (two files that show the same thing don't rhyme, they repeat)
      const like = notesOf(ca.id)?.like;
      if (like && notesOf(cb.id)?.like === like) return;
      // (never out of or into an umbrella in front of the lens)
      const hidden = [logOf(ca.id)?.blocked, logOf(cb.id)?.blocked];
      // out of a: late enough that a shot can lead up to it; into b: early enough for a shot after it
      for (const fa of frames[i]) {
        if (fa.t < 1 || fa.t > ca.duration - 0.2 || hiddenIn(hidden[0], fa.t - 0.5, 0.5, true)) continue;
        for (const fb of frames[j]) {
          if (fb.t > cb.duration - 1.6 || hiddenIn(hidden[1], fb.t, 0.8, true)) continue;
          const r = rhymeOf(fa, fb);
          const kinds = (Object.keys(r) as RhymeKind[]).filter((k) => r[k] > 0.35).sort((x, y) => r[y] - r[x]);
          if (!kinds.length) continue;
          // the strongest kind, and something for every other kind that agrees too
          const score = r[kinds[0]] + 0.25 * kinds.slice(1).reduce((s, k) => s + r[k], 0);
          cands.push({ key: '', a: ca.id, at: fa.t, b: cb.id, bt: fb.t, kinds, score: Math.round(score * 100) / 100, saw: sayOf(fa, fb, kinds) });
        }
      }
    }),
  );
  cands.sort((x, y) => y.score - x.score);
  // the best for every ordered pair of clips, for code to cut on where Claude's own neighbouring pictures already rhyme
  best.clear();
  for (const c of cands) if (!best.has(`${c.a}>${c.b}`)) best.set(`${c.a}>${c.b}`, c);
  // a spread of them: one per pair of clips either way, and never the same second twice
  const out: Rhyme[] = [];
  const pairs = new Set<string>();
  const used: { id: string; t: number }[] = [];
  const near = (id: string, t: number) => used.some((u) => u.id === id && Math.abs(u.t - t) < 1.5);
  for (const c of cands) {
    const pk = [c.a, c.b].sort().join('|');
    if (pairs.has(pk) || near(c.a, c.at) || near(c.b, c.bt)) continue;
    pairs.add(pk);
    used.push({ id: c.a, t: c.at }, { id: c.b, t: c.bt });
    out.push({ ...c, key: `r${out.length + 1}` });
    if (out.length >= SHOWN) break;
  }
  return out;
}

/** for looking into it from the console: the best of each kind for every pair of clips, and the frames' colour */
export function rhymeDebug(clips: ClipAsset[]) {
  const out: Record<string, unknown> = {};
  for (const c of clips) withMotion(c.id, looked.get(c.id) ?? []);
  for (const ca of clips)
    for (const cb of clips) {
      if (ca === cb) continue;
      const best: Record<RhymeKind, number> = { shape: 0, place: 0, colour: 0, direction: 0 };
      for (const fa of looked.get(ca.id) ?? []) for (const fb of looked.get(cb.id) ?? []) {
        const r = rhymeOf(fa, fb);
        for (const k of Object.keys(r) as RhymeKind[]) best[k] = Math.max(best[k], r[k]);
      }
      out[`${ca.name}>${cb.name}`] = best;
    }
  for (const c of clips) {
    const f = looked.get(c.id) ?? [];
    out[c.name] = { n: f.length, vivid: Math.max(...f.map((x) => x.vivid)), tight: Math.max(...f.map((x) => x.tight)), v: Math.max(...f.map((x) => Math.hypot(x.vx, x.vy))) };
  }
  return out;
}
