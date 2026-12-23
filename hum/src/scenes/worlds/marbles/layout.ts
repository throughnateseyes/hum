/**
 * The marble machine's plan: where every part of it stands, in world units (a part a hand could hold is
 * about 1). x runs along the machine, y is up from the top of the plinth, z comes toward the camera.
 *
 * Two arches stand over the plinth. Marbles climb the inside of an arch and hang under its beam as if
 * held by a magnet, until the beam lets go. Under the front arch: the drum (kicks), the board (snares)
 * and the steps (hats). Under the back arch: the tuned bars (melody), low notes on the left. A heavy
 * ball rolls on a rail along the front (bass). Marbles that are done hop into the wells in the plinth,
 * and one in every few comes back up to queue in the groove on the front edge.
 *
 * A tall frame gets its own plan: narrower and taller, with the parts stacked instead of side by side.
 */
export type V3 = [number, number, number];

export interface Arch {
  /** half the width between the inner faces of its posts */
  half: number;
  /** height of the beam's underside */
  top: number;
  z: number;
  /** radius of the bend from post to beam */
  bend: number;
}

export interface Plan {
  tall: boolean;
  /** half width, back z, front z, thickness */
  plinth: { half: number; back: number; front: number; thick: number };
  front: Arch;
  back: Arch;
  drum: { x: number; y: number; z: number; r: number };
  /** where across the drum the drop's big ball hangs, and where the kicks come down beside it meanwhile */
  drop: { x: number; beside: number };
  /** the snare's board: centre of its top face, and its size */
  board: { x: number; y: number; z: number; w: number; d: number; h: number };
  steps: { at: V3[]; w: number; d: number };
  bars: { at: V3[]; w: number; len: number[]; h: number };
  bass: { half: number; y: number; z: number; r: number };
  /** wells in the plinth, left to right */
  wells: V3[];
  wellR: number;
  groove: { half: number; z: number; r: number; n: number };
}

const row = (n: number, f: (u: number, i: number) => V3): V3[] => Array.from({ length: n }, (_, i) => f(n > 1 ? i / (n - 1) : 0.5, i));

function wide(): Plan {
  const bars = 9;
  return {
    tall: false,
    plinth: { half: 6.2, back: -3, front: 3, thick: 0.72 },
    front: { half: 5.35, top: 6.1, z: 0, bend: 1.5 },
    back: { half: 5.75, top: 7.15, z: -1.75, bend: 1.7 },
    drum: { x: 0, y: 1.12, z: 0, r: 1.5 },
    drop: { x: 0, beside: -0.92 },
    board: { x: 3.3, y: 1.72, z: 0, w: 1.5, d: 0.95, h: 0.13 },
    // the last step stops short of the balls that climb inside the post
    steps: { at: row(12, (_, i) => [-2.1 - i * 0.225, 2.3 - i * 0.1, 0]), w: 0.17, d: 0.62 },
    bars: { at: row(bars, (u) => [-3.88 + 7.76 * u, 3.05 + 1.05 * u, -1.75]), w: 0.74, len: Array.from({ length: bars }, (_, i) => 2.05 - 0.115 * i), h: 0.13 },
    bass: { half: 3.75, y: 0.2, z: 1.98, r: 0.36 },
    wells: [
      [-4.35, 0, 1.0],
      [-2.4, 0, 1.1],
      [2.4, 0, 1.1],
      [4.35, 0, 1.0],
    ],
    wellR: 0.4,
    groove: { half: 5.5, z: 2.66, r: 0.15, n: 34 },
  };
}

function tall(): Plan {
  const bars = 7;
  return {
    tall: true,
    plinth: { half: 3.18, back: -2.8, front: 2.8, thick: 0.72 },
    front: { half: 2.75, top: 8.9, z: 0, bend: 0.68 },
    back: { half: 2.99, top: 9.9, z: -1.6, bend: 0.8 },
    drum: { x: 0, y: 1.12, z: 0, r: 1.32 },
    drop: { x: 0.2, beside: -0.65 },
    // board and steps keep clear of the balls that climb inside the posts, the drop's big one too
    board: { x: 1.22, y: 3.25, z: 0, w: 0.98, d: 0.9, h: 0.13 },
    steps: { at: row(12, (_, i) => [-1 - i * 0.085, 5.1 - i * 0.26, 0]), w: 0.09, d: 0.56 },
    bars: { at: row(bars, (u) => [-2.04 + 4.08 * u, 5.65 + 0.95 * u, -1.6]), w: 0.52, len: Array.from({ length: bars }, (_, i) => 1.75 - 0.12 * i), h: 0.12 },
    bass: { half: 2.05, y: 0.2, z: 1.86, r: 0.34 },
    wells: [
      [-1.95, 0, 0.98],
      [-1.95, 0, 0.98],
      [1.95, 0, 0.98],
      [1.95, 0, 0.98],
    ],
    wellR: 0.4,
    groove: { half: 2.6, z: 2.48, r: 0.13, n: 19 },
  };
}

export const PLANS = { wide: wide(), tall: tall() };

/** how far along an arch a marble starts (it comes up out of the plinth) */
const DEEP = 0.5;

/** the way along an arch from the foot of one post (side -1 left, 1 right) to x under its beam */
export function archLength(a: Arch, side: number, x: number) {
  return DEEP + (a.top - a.bend) + (a.bend * Math.PI) / 2 + (a.half - a.bend + side * -x);
}

/** where a marble of radius r is after rolling s along the inside of an arch */
export function archPoint(a: Arch, side: number, s: number, r: number, out: V3): V3 {
  const up = DEEP + a.top - a.bend;
  const turn = (a.bend * Math.PI) / 2;
  out[2] = a.z;
  if (s < up) {
    out[0] = side * (a.half - r);
    out[1] = s - DEEP;
  } else if (s < up + turn) {
    const w = (s - up) / a.bend;
    out[0] = side * (a.half - a.bend + (a.bend - r) * Math.cos(w));
    out[1] = a.top - a.bend + (a.bend - r) * Math.sin(w);
  } else {
    out[0] = side * (a.half - a.bend - (s - up - turn));
    out[1] = a.top - r;
  }
  return out;
}
