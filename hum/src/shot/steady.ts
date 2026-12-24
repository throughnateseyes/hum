/**
 * Taking the shake out of a clip. The clip's own camera is known frame by frame (src/sight): its path is
 * smoothed, and the picture is moved by the difference. Only a shake is taken out: a pan, a slow sway and a
 * hand that holds a phone well are how the clip was shot, and stay. The frame goes in no more than what is
 * needed for the picture's edge never to show. Pure.
 */
import type { Sight } from '../sight/types';

export interface Steady {
  /** each frame's second, and how far the picture is off the smooth path there (frame heights, radians) */
  times: Float32Array;
  x: Float32Array;
  y: Float32Array;
  turn: Float32Array;
  /** 0..1: how much of the shake is taken out (0: the clip is left as it is) */
  strength: number;
  /** the push-in that leaves room for it, and that room on either side (picture widths and heights) */
  room: number;
  mx: number;
  my: number;
}

/** what is slower than about this (s) is meant, or at least looks it */
const SLOW = 0.42;
/** a shake: how far it goes between moments a fifth of a second apart (frame heights, typically); below the first the clip is steady, past the second it shakes in earnest */
const CALM = 0.0024;
const SHAKY = 0.006;
/** never go in further than this for it */
const MOST = 1.14;

/** smoothed over `width` seconds either way; a path's ends carry on the way they were going */
function smoothed(v: Float64Array, times: ArrayLike<number>, a: number, b: number, width: number): Float64Array {
  const out = new Float64Array(v.length);
  const at = (i: number) => (i < a ? 2 * v[a] - v[Math.min(b - 1, 2 * a - i)] : i >= b ? 2 * v[b - 1] - v[Math.max(a, 2 * (b - 1) - i)] : v[i]);
  const time = (i: number) => (i < a ? 2 * times[a] - times[Math.min(b - 1, 2 * a - i)] : i >= b ? 2 * times[b - 1] - times[Math.max(a, 2 * (b - 1) - i)] : times[i]);
  const reach = Math.min(b - a - 1, Math.ceil((width * 3) / Math.max(1e-3, (times[b - 1] - times[a]) / Math.max(1, b - a - 1))));
  for (let i = a; i < b; i++) {
    let s = 0;
    let w = 0;
    for (let j = i - reach; j <= i + reach; j++) {
      const d = (time(j) - times[i]) / width;
      const k = Math.exp((-d * d) / 2);
      s += k * at(j);
      w += k;
    }
    out[i] = s / w;
  }
  return out;
}

/** eased into a limit, so a jolt past it doesn't stop dead */
const within = (v: number, most: number) => (Math.abs(v) <= most * 0.7 ? v : Math.sign(v) * most * (0.7 + 0.3 * Math.tanh((Math.abs(v) / most - 0.7) / 0.3)));

export interface Shake {
  /** the typical shake (frame heights) and how much of the clip could be followed (0..1) */
  size: number;
  sure: number;
}

/** what a clip's camera did besides moving slowly, over a stretch of it */
function shakeOf(s: Sight, from: number, to: number) {
  const n = s.times.length;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const turn = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    const cut = s.cuts.includes(i);
    // (a frame that could not be followed is taken to have moved like nothing: better than a guess)
    const k = cut || s.sure[i] < 60 ? 0 : 1;
    x[i] = x[i - 1] + s.x[i] * k;
    y[i] = y[i - 1] + s.y[i] * k;
    turn[i] = turn[i - 1] + s.turn[i] * k;
  }
  const off = { x: new Float32Array(n), y: new Float32Array(n), turn: new Float32Array(n) };
  const quick = new Float32Array(n);
  const ends = [0, ...s.cuts.filter((c) => c > 0 && c < n), n];
  for (let e = 0; e + 1 < ends.length; e++) {
    const [a, b] = [ends[e], ends[e + 1]];
    if (b - a < 3) continue;
    const [sx, sy, st] = [x, y, turn].map((v) => smoothed(v, s.times, a, b, SLOW));
    const [qx, qy] = [x, y].map((v) => smoothed(v, s.times, a, b, 0.12));
    for (let i = a; i < b; i++) {
      off.x[i] = x[i] - sx[i];
      off.y[i] = y[i] - sy[i];
      off.turn[i] = turn[i] - st[i];
      quick[i] = Math.hypot(x[i] - qx[i], y[i] - qy[i]);
    }
  }
  let sum = 0;
  let count = 0;
  let sure = 0;
  for (let i = 0; i < n; i++) {
    if (s.times[i] < from - 0.5 || s.times[i] > to + 0.5) continue;
    sum += quick[i] ** 2;
    sure += s.sure[i] >= 60 ? 1 : 0;
    count++;
  }
  return { off, size: Math.sqrt(sum / Math.max(1, count)), sure: sure / Math.max(1, count) };
}

/** how a stretch of a clip shakes */
export function shakeOver(s: Sight, from: number, to: number): Shake {
  const { size, sure } = shakeOf(s, from, to);
  return { size, sure };
}

/** how to hold a stretch of a clip steady (null: nothing is known, or it needs nothing) */
export function steadyOver(s: Sight, from: number, to: number): Steady | null {
  if (s.times.length < 8) return null;
  const { off, size, sure } = shakeOf(s, from, to);
  if (sure < 0.6) return null;
  const k = Math.min(1, Math.max(0, (size - CALM) / (SHAKY - CALM)));
  const strength = k * k * (3 - 2 * k);
  if (strength < 0.05) return null;
  const inside: number[] = [];
  for (let i = 0; i < s.times.length; i++) if (s.times[i] >= from - 0.05 && s.times[i] <= to + 0.05) inside.push(i);
  if (!inside.length) return null;
  // the room it takes: what all but the wildest few frames need, and never more than MOST allows
  const need = (v: (i: number) => number) => {
    const all = inside.map((i) => Math.abs(v(i)) * strength).sort((a, b) => a - b);
    return all[Math.min(all.length - 1, Math.floor(all.length * 0.98))];
  };
  const roll = need((i) => off.turn[i]);
  const limit = (1 - 1 / MOST) / 2;
  const my = Math.min(limit, need((i) => off.y[i]) * 1.06 + (roll * s.aspect) / 2 + 0.001);
  const mx = Math.min(limit, (need((i) => off.x[i]) * 1.06 + roll / 2) / s.aspect + 0.001);
  const n = s.times.length;
  const out: Steady = { times: s.times, x: new Float32Array(n), y: new Float32Array(n), turn: new Float32Array(n), strength, room: 1, mx, my };
  for (let i = 0; i < n; i++) {
    out.x[i] = within(off.x[i] * strength, mx * s.aspect);
    out.y[i] = within(off.y[i] * strength, my);
    out.turn[i] = within(off.turn[i] * strength, Math.max(0.0005, roll * 1.1));
  }
  return out;
}

/**
 * The push-in a window of this size (shares of the picture's sides) needs for the steadying to have its
 * room: none along a side that is cut anyway.
 */
export function roomFor(s: Steady, w: number, h: number): number {
  return Math.max(1, w / Math.max(0.5, 1 - 2 * s.mx), h / Math.max(0.5, 1 - 2 * s.my));
}

/** how far off the smooth path the picture is at a second of the clip: of the frame showing then, or (`between`) of the moment between two frames */
export function steadyAt(s: Steady, t: number, between: boolean): { x: number; y: number; turn: number } {
  let lo = 0;
  let hi = s.times.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (s.times[mid] <= t + 1e-4) lo = mid;
    else hi = mid - 1;
  }
  const j = Math.min(s.times.length - 1, lo + 1);
  const k = between && j > lo ? Math.min(1, Math.max(0, (t - s.times[lo]) / Math.max(1e-4, s.times[j] - s.times[lo]))) : 0;
  const of = (v: Float32Array) => v[lo] + (v[j] - v[lo]) * k;
  return { x: of(s.x), y: of(s.y), turn: of(s.turn) };
}
