/**
 * Where the camera is, for any shape of frame.
 *
 * THE RULE: half way through its travel a shot shows the page exactly as it was drawn, every depth cropped
 * alike, so the box a shot names holds what was drawn in that box. Only what differs from that middle
 * (from → to, and `into`) is the camera really moving, with full parallax. The travel is measured on the
 * depth of what the box holds: the camera follows ITS layer, what is nearer slides by faster, what is
 * farther slower.
 *
 * A shot is fitted to a frame once (it depends on the set and the aspect only): the box fits, its middle
 * sits where `sit` asks as far as the room round it allows, and the whole move is pushed back inside what
 * was painted, layer by layer, so no edge ever shows.
 *
 * Where the song's words are written in the place (docs/LETTERING.md) the edit follows them: letters/edit.ts
 * takes over the stretches in which a line is sung, with shots of the set that can read it or made ones.
 * `shotNow` is the one question the stage asks: which shot, and how far through it.
 */
import type { TrackAnalysis } from '../core/types';
import { takesFor, type Setup, type Take } from '../scenes/three/coverage';
import type { Box, CameraShot, Framing, Item, PaintedSet, XY } from './format';
import { followWords } from './letters/edit';
import type { Read } from './letters/reads';
import { pointsOf, readPath } from './stage/path';
import { boxOf as onto, treesOf, type Leaf } from './stage/tree';

/** half the painted page */
export const PAGE: XY = [1600, 800];
/** a frame is never closer than this many page units high */
const CLOSEST = 70;
/** nearer layers never slide faster than this many times what the camera follows */
const SLIDE = 3.5;
/** room for the hand that holds the camera, as a share of the frame's height */
const HAND = 0.02;

/** a camera at one moment */
export interface View {
  /** page point the crop is centred on (the shot's own middle), and where the camera has got to from there */
  rx: number;
  ry: number;
  cx: number;
  cy: number;
  /** page units the frame is high, on the depth it follows */
  h: number;
  /** that depth */
  z: number;
  into: number;
  /** degrees */
  tilt: number;
}
export interface Fitted {
  from: View;
  to: View;
}

const mix = (a: number, b: number, u: number) => a + (b - a) * u;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** what a depth sees of a view: the middle of the frame and its half height, in that depth's page units */
export function seenAt(v: View, z: number): { x: number; y: number; hh: number } {
  const d = 1 + z;
  const df = 1 + v.z;
  const slide = Math.min(SLIDE, df / d);
  const near = Math.max(0.02, d - v.into);
  // the picture's height at the camera's own scale, then on this depth
  const img = (v.h * df) / Math.max(0.02, df - v.into);
  return { x: v.rx + (v.cx - v.rx) * slide, y: v.ry + (v.cy - v.ry) * slide, hh: (img * near) / d / 2 };
}

export const between = (f: Fitted, u: number): View => ({
  rx: f.from.rx,
  ry: f.from.ry,
  cx: mix(f.from.cx, f.to.cx, u),
  cy: mix(f.from.cy, f.to.cy, u),
  // zooming by equal shares looks even
  h: f.from.h * Math.pow(f.to.h / f.from.h, u),
  z: f.from.z,
  into: mix(f.from.into, f.to.into, u),
  tilt: mix(f.from.tilt, f.to.tilt, u),
});

/* ───────── what was painted ───────── */

interface Reach {
  z: number;
  x0: number;
  x1: number;
}
interface Painted {
  /** layers that fill the frame from side to side, and how far each goes */
  sides: Reach[];
  /** the lowest and highest a full-width shape goes, at its depth */
  top: { z: number; y: number } | null;
  bottom: { z: number; y: number } | null;
  /** something behind everything has no edge (a shader) */
  endless: boolean;
  leaves: Leaf[];
}
const reaches = new WeakMap<PaintedSet, Painted>();

export function paintedReach(set: PaintedSet, cast?: Record<string, Item>): Painted {
  const had = reaches.get(set);
  if (had) return had;
  const g = treesOf(set, cast);
  const out: Painted = { sides: [], top: null, bottom: null, endless: set.layers.some((l) => l.kind === 'shader' && l.z >= 1), leaves: g.leaves };
  const drawn = new Set<number>();
  set.layers.forEach((l, i) => {
    if (l.kind === 'drawn') for (const n of g.trees[i]) collect(n, drawn);
  });
  const wide: { z: number; b: Box }[] = [];
  for (const leaf of g.leaves) {
    if (!drawn.has(leaf.n) || leaf.covers[2] < 1700) continue;
    // piece by piece: a row of houses down both sides of a street is not one wide thing
    for (const s of leaf.shapes) {
      if (!s.fill) continue;
      for (const piece of piecesOf(s.d)) {
        const b = onto(leaf.rest, piece);
        if (b[0] <= -850 && b[0] + b[2] >= 850) wide.push({ z: leaf.z, b });
      }
    }
  }
  wide.forEach(({ z, b: [x, y, w, h] }, i) => {
    if (y <= -480 && (!out.top || y < out.top.y)) out.top = { z, y };
    if (y + h >= 480 && (!out.bottom || y + h > out.bottom.y)) out.bottom = { z, y: y + h };
    // it crosses the whole wide frame, so its ends are ends of the world; unless it lies on something about as far
    // off that goes on (trodden snow on the snow), where it may end as it likes
    const end = Math.min(y + h, 800);
    const lies = wide.slice(0, i).some((o) => Math.abs(o.z - z) <= 0.35 * (1 + z) && o.b[0] <= Math.min(x, -1500) && o.b[0] + o.b[2] >= Math.max(x + w, 1500) && Math.min(end, o.b[1] + o.b[3]) - Math.max(y, o.b[1]) > (end - y) * 0.7);
    if (!lies) out.sides.push({ z, x0: x, x1: x + w });
  });
  reaches.set(set, out);
  return out;
}
/** the box of every separate piece of a path */
function piecesOf(d: string): Box[] {
  const p = readPath(d);
  if (!p) return [];
  return pointsOf(p.segs, 10).filter((q) => q.length > 2).map((q) => {
    const xs = q.map((v) => v[0]);
    const ys = q.map((v) => v[1]);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return [x, y, Math.max(...xs) - x, Math.max(...ys) - y];
  });
}
type Tree = ReturnType<typeof treesOf>['trees'][number][number];
function collect(n: Tree, into: Set<number>) {
  for (const l of n.leaves) into.add(l.n);
  for (const k of n.kids) collect(k, into);
}

/** the depth of what a box holds: of the pictures mostly inside it, the one that fills it best */
function depthOf(box: Box, reach: Painted): number {
  let best = 0;
  let top = 0.06;
  for (const l of reach.leaves) {
    const [x, y, w, h] = l.covers;
    const ix = Math.min(x + w, box[0] + box[2]) - Math.max(x, box[0]);
    const iy = Math.min(y + h, box[1] + box[3]) - Math.max(y, box[1]);
    if (ix <= 0 || iy <= 0) continue;
    const shared = ix * iy;
    const inside = shared / Math.max(1, w * h);
    const fills = shared / Math.max(1, box[2] * box[3]);
    if (inside < 0.5) continue;
    // of two that fill it alike, the nearer
    const v = inside * Math.min(1, fills * 1.2) - Math.max(0, l.z) * 0.002;
    if (v > top) {
      top = v;
      best = l.z;
    }
  }
  return clamp(best, -0.6, 40);
}

/* ───────── fitting ───────── */

const lies = (f: Framing): Box => f.hold;

function fitOne(f: Framing, aspect: number, z: number, tallest: number): View & { box: Box } {
  const [bx, by, bw, bh] = lies(f);
  const h = clamp(Math.max(bh, bw / aspect), CLOSEST, tallest);
  const w = h * aspect;
  const mx = bx + bw / 2;
  const my = by + bh / 2;
  const [sx, sy] = f.sit ?? [0.5, 0.5];
  // only as far off the middle as there is room round the box; one that doesn't fit is held by its middle
  const cx = mx - clamp((sx - 0.5) * w, -Math.max(0, w - bw) / 2, Math.max(0, w - bw) / 2);
  const cy = my - clamp((sy - 0.5) * h, -Math.max(0, h - bh) / 2, Math.max(0, h - bh) / 2);
  return { rx: 0, ry: 0, cx, cy, h, z, into: clamp(f.into ?? 0, -0.6, (1 + z) * 0.85), tilt: clamp(f.tilt ?? 0, -20, 20), box: f.hold };
}

/** how far a shot has to be moved to stay inside a span: [from, to] of the shift allowed on this axis */
function room(views: View[], aspect: number, reach: Painted): { x: [number, number]; y: [number, number] } {
  const x: [number, number] = [-Infinity, Infinity];
  const y: [number, number] = [-Infinity, Infinity];
  const need = (z: number, x0: number, x1: number, y0: number, y1: number) => {
    for (const v of views) {
      const s = seenAt(v, z);
      const a = Math.abs(v.tilt * Math.PI) / 180;
      const hh = s.hh * (1 + HAND);
      const hx = hh * (aspect * Math.cos(a) + Math.sin(a));
      const hy = hh * (Math.cos(a) + aspect * Math.sin(a));
      x[0] = Math.max(x[0], x0 + hx - s.x);
      x[1] = Math.min(x[1], x1 - hx - s.x);
      y[0] = Math.max(y[0], y0 + hy - s.y);
      y[1] = Math.min(y[1], y1 - hy - s.y);
    }
  };
  // the page itself, on the depth it follows
  need(views[0].z, -PAGE[0], PAGE[0], -PAGE[1], PAGE[1]);
  for (const r of reach.sides) need(r.z, r.x0, r.x1, -Infinity, Infinity);
  if (reach.top && !reach.endless) need(reach.top.z, -Infinity, Infinity, reach.top.y, Infinity);
  if (reach.bottom && !reach.endless) need(reach.bottom.z, -Infinity, Infinity, -Infinity, reach.bottom.y);
  return { x, y };
}

/** a shot made here so that a line can be read, and the depth of what it is written on */
interface Made {
  shot: CameraShot;
  z: number;
}
const madeFor = new WeakMap<PaintedSet, Made[]>();
/** put a made shot with the set's own. The same shot always gets the same place, after the last of them */
export function addShot(set: PaintedSet, shot: CameraShot, z: number): number {
  let list = madeFor.get(set);
  if (!list) madeFor.set(set, (list = []));
  let k = list.findIndex((m) => m.shot.id === shot.id);
  if (k < 0) k = list.push({ shot, z }) - 1;
  return set.shots.length + k;
}
/** a shot by its place: the set's own first, then those made to read by */
export const shotOf = (set: PaintedSet, index: number): CameraShot => set.shots[index] ?? madeFor.get(set)?.[index - set.shots.length]?.shot ?? set.shots[0];

const kept = new WeakMap<PaintedSet, Map<string, Fitted>>();

export function fitShot(set: PaintedSet, index: number, aspect: number, cast?: Record<string, Item>): Fitted {
  let all = kept.get(set);
  if (!all) kept.set(set, (all = new Map()));
  const key = `${index}:${aspect.toFixed(3)}`;
  const had = all.get(key);
  if (had) return had;
  const out = fitted(set, shotOf(set, index), aspect, cast, madeFor.get(set)?.[index - set.shots.length]?.z);
  all.set(key, out);
  return out;
}

/** a shot fitted to a frame. `depth`: what the camera follows, when that is known better than by looking */
export function fitted(set: PaintedSet, shot: CameraShot, aspect: number, cast?: Record<string, Item>, depth?: number): Fitted {
  const reach = paintedReach(set, cast);
  const { from, to } = framesOf(shot, aspect);
  const f = from.hold;
  const g = to.hold;
  const both: Box = [Math.min(f[0], g[0]), Math.min(f[1], g[1]), 0, 0];
  both[2] = Math.max(f[0] + f[2], g[0] + g[2]) - both[0];
  both[3] = Math.max(f[1] + f[3], g[1] + g[3]) - both[1];
  // the closer of the two says best what it is about
  const z = depth ?? (depthOf(f[2] * f[3] < g[2] * g[3] ? f : g, reach) || depthOf(both, reach));
  let tallest = PAGE[1] * 2 * 0.94;
  let views: View[] = [];
  for (let k = 0; k < 14; k++) {
    const a = fitOne(from, aspect, z, tallest);
    const b = fitOne(to, aspect, z, tallest);
    const rx = (a.cx + b.cx) / 2;
    const ry = (a.cy + b.cy) / 2;
    views = [a, b].map(({ cx, cy, h, z: at, into, tilt }) => ({ rx, ry, cx, cy, h, z: at, into, tilt }));
    // first move the whole shot; if there is no place for all of it, travel less; if even that is too big, come closer
    let ok = false;
    for (const share of [1, 0.75, 0.5, 0.25, 0]) {
      const tried = views.map((v) => ({ ...v, cx: rx + (v.cx - rx) * share, cy: ry + (v.cy - ry) * share, into: v.into * (share < 0.5 ? 0.5 : 1) }));
      const r = room(tried, aspect, reach);
      if (r.x[0] > r.x[1] || r.y[0] > r.y[1]) continue;
      const dx = clamp(0, r.x[0], r.x[1]);
      const dy = clamp(0, r.y[0], r.y[1]);
      views = tried.map((v) => ({ ...v, rx: v.rx + dx, ry: v.ry + dy, cx: v.cx + dx, cy: v.cy + dy }));
      ok = true;
      break;
    }
    if (ok) break;
    tallest = Math.min(tallest, Math.max(a.h, b.h)) * 0.9;
  }
  return { from: views[0], to: views[1] };
}

/** the framings a shot uses in a frame of this shape */
export const framesOf = (s: CameraShot, aspect: number): { from: Framing; to: Framing } => (aspect < 0.9 && s.tall ? s.tall : { from: s.from, to: s.to });

/** the piece of the page a shot shows at the main plane (z 0) */
export function frameBox(set: PaintedSet, index: number, through: number, aspect: number, cast?: Record<string, Item>): Box {
  const v = between(fitShot(set, index, aspect, cast), clamp(through, 0, 1));
  const s = seenAt(v, 0);
  return [s.x - s.hh * aspect, s.y - s.hh, s.hh * 2 * aspect, s.hh * 2];
}

/** how much of the box a shot has to hold is in the frame, 0..1 */
export function fitOf(set: PaintedSet, index: number, through: number, aspect: number, cast?: Record<string, Item>): { held: number } {
  const v = between(fitShot(set, index, aspect, cast), clamp(through, 0, 1));
  const f = framesOf(shotOf(set, index), aspect);
  const [x, y, w, h] = f.from.hold.map((a, i) => mix(a, f.to.hold[i], through));
  // both measured where the camera follows
  const hw = (v.h * aspect) / 2;
  const iw = Math.min(x + w, v.cx + hw) - Math.max(x, v.cx - hw);
  const ih = Math.min(y + h, v.cy + v.h / 2) - Math.max(y, v.cy - v.h / 2);
  return { held: clamp((Math.max(0, iw) * Math.max(0, ih)) / Math.max(1, w * h), 0, 1) };
}

/* ───────── the hand that holds it ───────── */

/** a little life in the camera: slow, never repeating soon, and the same at the same song time */
export function inHand(v: View, t: number, much: number): View {
  if (much <= 0) return v;
  const a = v.h * 0.0035 * much;
  const x = Math.sin(t * 0.73 + 0.4) * 0.6 + Math.sin(t * 1.31 + 2.1) * 0.3 + Math.sin(t * 2.17 + 4.4) * 0.12;
  const y = Math.sin(t * 0.61 + 3.3) * 0.6 + Math.sin(t * 1.13 + 1.2) * 0.3 + Math.sin(t * 2.39 + 0.7) * 0.14;
  const r = Math.sin(t * 0.47 + 1.9) * 0.7 + Math.sin(t * 0.97 + 5.2) * 0.3;
  return { ...v, cx: v.cx + x * a, cy: v.cy + y * a, tilt: v.tilt + r * 0.09 * much };
}

/* ───────── the edit ───────── */

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** how a shot travels: the same three ways as the 3D scenes (scenes/three/coverage.ts) */
const TRAVEL = {
  even: (u: number) => u,
  creep: (u: number) => Math.pow(Math.max(0, u), 1.7),
  settle: (u: number) => (u <= 0 ? 0 : 0.82 * (1 - Math.pow(1 - Math.min(1, u), 4)) + 0.18 * u),
};
/** how far along its travel a shot is, `u` of the way through its `len` seconds. A short one goes less far */
export const travelled = (move: CameraShot['move'], u: number, len: number) => TRAVEL[move ?? 'even'](Math.max(-0.3, Math.min(1, u))) * clamp01(0.45 + (0.55 * len) / 8);

/** the setups the song's edit chooses from (what is in them doesn't matter to it) */
export const setupsOf = (set: PaintedSet): Setup<'u'>[] => set.shots.map((s) => ({ id: s.id, size: s.size, serves: s.serves as Setup<'u'>['serves'], from: { u: 0 }, to: { u: 1 }, move: s.move }));

/** may a shot be on now? One that names its stretch of the song only when most of the take is in it */
export function inItsTime(shot: CameraShot | undefined, k: { start: number; end: number }, total: number): boolean {
  const d = shot?.during;
  if (!d) return true;
  const from = d[0] * total;
  const to = d[1] * total;
  return Math.min(to, k.end) - Math.max(from, k.start) >= (k.end - k.start) * 0.6;
}

/** a shot held longer than this is cut in two, unless the song holds its breath there */
const LONG = 11;
const HOLDS: Take['moment'][] = ['hush', 'held', 'ache'];

/**
 * The song's edit, made to follow the story too. The music alone picks by mood, so it can look at a bare wall
 * while the thing the video is about happens: a shot that names its stretch of the song (`during`) is taken
 * only there. The video opens on the place as a whole, and no shot stays up for a quarter of a minute.
 */
function toldBy(a: TrackAnalysis, set: PaintedSet, takes: Take[]): Take[] {
  const shots = set.shots;
  const total = Math.max(1, a.duration);
  const bar = 240 / Math.max(50, Math.min(200, a.bpm || 120));
  const cut: Take[] = [];
  for (const k of takes) {
    const len = k.end - k.start;
    const mid = k.start + Math.max(1, Math.round(len / 2 / bar)) * bar;
    if (len > LONG && !HOLDS.includes(k.moment) && mid < k.end - 2) cut.push({ ...k, end: mid }, { ...k, start: mid, lands: false });
    else cut.push({ ...k });
  }
  const fits = (i: number, k: Take) => inItsTime(shots[i], k, total);
  const widest = shots.reduce((b, s, i) => (s.size < shots[b].size ? i : b), 0);
  cut.forEach((k, n) => {
    const before = cut[n - 1]?.setup;
    const twice = n > 0 && before === k.setup;
    if (n === 0 && k.start < 0.5 && fits(widest, k)) k.setup = widest;
    else if (!fits(k.setup, k) || twice) {
      const after = cut[n + 1]?.setup;
      const worth = (i: number) => (shots[i].serves[k.moment] ?? 0) + (i === before ? -4 : 0) + (i === after ? -1 : 0) - Math.abs(shots[i].size - shots[k.setup].size) * 0.1;
      const may = shots.map((_, i) => i).filter((i) => fits(i, k));
      if (may.length) k.setup = may.reduce((b, i) => (worth(i) > worth(b) ? i : b));
    }
  });
  // (the same shot still, where there is no other: it goes on as one, or the camera would jump back to its start)
  return cut.reduce<Take[]>((out, k) => {
    const last = out[out.length - 1];
    if (last && last.setup === k.setup && Math.abs(last.end - k.start) < 0.01 && k.end - last.start <= LONG * 1.5) last.end = k.end;
    else out.push(k);
    return out;
  }, []);
}

/** one shot of the edit. `by`: it holds words, and goes only from here to there of its travel, evenly */
export interface Cut extends Take {
  by?: XY;
  /** the lines sung in it, by their place in the lyrics */
  lines?: number[];
}

const edits = new WeakMap<TrackAnalysis, WeakMap<PaintedSet, Cut[]>>();
const worded = new WeakMap<TrackAnalysis, WeakMap<PaintedSet, WeakMap<readonly Read[], Map<string, Cut[]>>>>();
/**
 * The edit of the song in this place. With `reads` (letters/reads.ts: when which line has to be read, and
 * where it is written) it follows the words, and depends on the shape of the frame.
 */
export function takesOf(a: TrackAnalysis, set: PaintedSet, reads?: readonly Read[] | null, aspect = 16 / 9): Cut[] {
  let of = edits.get(a);
  if (!of) edits.set(a, (of = new WeakMap()));
  let takes = of.get(set);
  if (!takes) of.set(set, (takes = toldBy(a, set, takesFor(a, setupsOf(set)))));
  if (!reads?.length) return takes;
  const by = into(into(into(worded, a, () => new WeakMap()), set, () => new WeakMap()), reads, () => new Map<string, Cut[]>());
  const key = aspect.toFixed(3);
  let cut = by.get(key);
  if (!cut) by.set(key, (cut = followWords(a, set, takes, reads, aspect)));
  return cut;
}
function into<K extends object, V>(m: WeakMap<K, V>, k: K, fresh: () => V): V {
  let v = m.get(k);
  if (!v) m.set(k, (v = fresh()));
  return v;
}

/** the shot the song is in at a time, and how far it has travelled */
export interface ShotNow {
  /** its place: shotOf, fitShot */
  index: number;
  u: number;
  start: number;
  end: number;
}
/** `on`: the stretch of the song the place is on for, when it isn't all of it */
export function shotNow(a: TrackAnalysis, set: PaintedSet, t: number, aspect: number, reads?: readonly Read[] | null, on?: { start: number; end: number } | null): ShotNow {
  const tc = on ? Math.max(on.start, Math.min(on.end - 0.001, t)) : t;
  const takes = takesOf(a, set, reads, aspect);
  let k = takes.length - 1;
  while (k > 0 && tc < takes[k].start - 1e-3) k--;
  const take = takes[k];
  // a set that comes on or goes in the middle of a take only has that much of it
  const start = on ? Math.max(take.start, on.start) : take.start;
  const end = on ? Math.min(take.end, on.end) : take.end;
  const len = Math.max(0.1, end - start);
  if (take.by) {
    // (over words the pace is the one that was found good for them, whatever is cut off its ends)
    const w = clamp((t - take.start) / Math.max(0.1, take.end - take.start), 0, 1);
    return { index: take.setup, u: mix(take.by[0], take.by[1], w), start, end };
  }
  return { index: take.setup, u: travelled(shotOf(set, take.setup).move, (t - start) / len, len), start, end };
}
