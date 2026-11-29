/**
 * How the camera moves through the place an inside shot shows. The clip is flat, but its depth is read, so
 * the camera can go into it: what is near grows and slides past what is far, and the words and drawings
 * standing in the place go with it (place.ts `lens`, the warp in pass.ts). No drawing code here.
 *
 *   still   the clip's own camera only
 *   push    a slow dolly in that gathers pace: a build
 *   snap    a fast push on the shot's first beat that lands and settles: a drop
 *   drift   a slow slide sideways and up: the place breathes
 *   orbit   round the people in front: they hold their place while everything behind them swings
 */
import type { MomentId } from '../moments';

export const CAMERA_IDS = ['still', 'push', 'snap', 'drift', 'orbit'] as const;
export type CameraId = (typeof CAMERA_IDS)[number];
export const isCamera = (v: unknown): v is CameraId => (CAMERA_IDS as readonly unknown[]).includes(v);

export const CAMERAS: Record<CameraId, { label: string; tip: string }> = {
  still: { label: 'Still', tip: "Only the clip's own camera" },
  push: { label: 'Push in', tip: 'A slow dolly into the place: what is near grows past what is far' },
  snap: { label: 'Snap', tip: 'A fast push on the first beat that lands and settles, for a drop' },
  drift: { label: 'Drift', tip: 'A slow slide sideways: near and far part, as if the clip were 3D' },
  orbit: { label: 'Orbit', tip: 'Round the people in front: they hold still while the place behind them swings' },
};

/** the camera a moment asks for when nobody picked one */
const BY_MOMENT: Record<MomentId, CameraId> = {
  hush: 'drift',
  ache: 'drift',
  held: 'push',
  aftermath: 'drift',
  float: 'drift',
  glow: 'orbit',
  drift: 'drift',
  reveal: 'orbit',
  lift: 'push',
  release: 'snap',
  rush: 'push',
  fury: 'snap',
};
/** how far each moment takes it, 0..1 */
const REACH: Record<MomentId, number> = { hush: 0.45, ache: 0.55, held: 0.8, aftermath: 0.5, float: 0.7, glow: 0.8, drift: 0.75, reveal: 0.9, lift: 0.9, release: 1, rush: 0.85, fury: 1 };

export const cameraOfMoment = (m: MomentId | undefined): CameraId => (m ? BY_MOMENT[m] : 'drift');
export const reachOfMoment = (m: MomentId | undefined): number => (m ? REACH[m] : 0.6);

/** the camera's offset from the clip's own at one moment of a shot, in units of the nearest thing's distance */
export interface CameraStep {
  x: number;
  y: number;
  /** forward */
  z: number;
  /** how much of the sideways move is turned back, so what is this near (0..1) holds its place in the frame */
  hold: number;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const easeInOut = (x: number) => {
  const k = clamp01(x);
  return k * k * (3 - 2 * k);
};
const backOut = (x: number) => {
  const k = clamp01(x) - 1;
  return 1 + 2.2 * k * k * k + 1.2 * k * k;
};

/**
 * Where the camera is at `tau` seconds into a shot of `length` seconds. `side` (±1) is which way it goes,
 * `reach` how far (0..1), `subject` the nearness of what an orbit turns round.
 */
export function cameraStep(id: CameraId, o: { tau: number; length: number; beat: number; side: number; reach: number; subject: number }): CameraStep {
  const u = clamp01(o.tau / Math.max(0.5, o.length));
  const r = o.reach;
  switch (id) {
    case 'push':
      // gathers pace, as a build does
      return { x: 0, y: 0, z: r * 0.26 * (0.3 * u + 0.7 * u * u), hold: 0 };
    case 'snap': {
      // in on the first beat, a small overshoot, then it keeps creeping
      const hit = backOut(o.tau / Math.max(0.12, o.beat * 0.55));
      return { x: 0, y: 0, z: r * (0.2 * hit + 0.06 * u), hold: 0 };
    }
    case 'drift': {
      const k = easeInOut(u) - 0.5;
      return { x: o.side * r * 0.2 * k, y: r * 0.04 * k, z: r * 0.05 * u, hold: 0.25 };
    }
    case 'orbit': {
      const k = easeInOut(u) - 0.5;
      return { x: o.side * r * 0.34 * k, y: 0, z: r * 0.08 * (1 - 4 * k * k), hold: o.subject };
    }
    default:
      return { x: 0, y: 0, z: 0, hold: 0 };
  }
}
