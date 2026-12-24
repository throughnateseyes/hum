/**
 * What both ways of going through a clip share (log.worker.ts decodes it whole, seek.ts asks a player for
 * seconds of it): collecting what the pictures say, and turning it into the clip's log and motion.
 *
 *   Pass        fed the clip's pictures in order
 *   finishPass  → its log, how it moves, and the moments in it, still to be put on their exact second
 */
import { eventsOfClip, frameOf, motionOfSteps, pinPoint, stepOf, type Frame, type Step } from '../timing/events';
import type { ClipEvent, ClipMotion } from '../timing/types';
import type { Cut, Small } from './cuts';
import type { Look } from './look';
import { makeLog, type Seen } from './takes';
import type { ClipLog } from './types';

/** raised when the reading of movement changes: clips are then gone through again */
export const MOTION_VERSION = 2;

/** seconds between the pictures movement is read from, and between those judged; a long clip has at most MOST of each */
const STEP = 0.1;
const LOOK = 0.2;
const MOST_STEPS = 4000;
const MOST_LOOKS = 3000;
/** seconds between the tiny pictures that are kept */
const SMALLS = 0.5;

export const stepFor = (duration: number) => Math.max(STEP, duration / MOST_STEPS);
export const lookFor = (duration: number) => Math.max(LOOK, duration / MOST_LOOKS);

/** round a moment, how far either side its exact second is looked for */
export const reachOf = (step: number) => Math.max(0.2, step * 0.8) + 0.05;

export class Pass {
  readonly steps: Step[] = [];
  readonly looks: (Look & { t: number })[] = [];
  readonly smalls: Small[] = [];
  private prev: Frame | null = null;

  constructor(
    readonly duration: number,
    readonly step: number,
    readonly every: number,
  ) {}

  /** the next picture movement is read from, `luma` rows bottom to top. Pictures `step` apart */
  moves(luma: Float32Array, w: number, h: number, t: number) {
    const f = frameOf(luma, w, h, t);
    if (this.prev) {
      // a phone that drops its rate while nothing moves leaves gaps: the steps in them stand still, so that
      // step i is always the same second
      if ((this.steps.length + 1.6) * this.step < t) {
        const still = stepOf(this.prev, this.prev);
        while ((this.steps.length + 1.6) * this.step < t) this.steps.push({ ...still, t: (this.steps.length + 0.5) * this.step });
      }
      this.pair(this.prev, f);
    }
    this.prev = f;
  }

  /** two pictures a moment apart, for a clip that isn't seen all through */
  pair(a: Frame, b: Frame) {
    const before = this.steps[this.steps.length - 1];
    const s = b.t > a.t + 0.01 ? stepOf(a, b) : { ...(before ?? stepOf(a, b)), lit: 0, torn: 0 };
    this.steps.push({ ...s, t: (this.steps.length + 0.5) * this.step });
  }

  look(l: Look, t: number) {
    this.looks.push({ ...l, t });
  }

  small(s: Small) {
    if (!this.smalls.length || s.t - this.smalls[this.smalls.length - 1].t >= SMALLS - 0.01) this.smalls.push(s);
  }
}

export interface Through {
  log: ClipLog;
  steps: Step[];
  events: ClipEvent[];
}

export function finishPass(p: Pass, cuts: Cut[], opens = 0): Through {
  // across a cut nothing moved: what the two pictures differ by is the cut
  const steps = p.steps.map((s) => ({ ...s, torn: 0 }));
  steps.forEach((s, i) => {
    const a = s.t - p.step / 2 - 0.02;
    const b = s.t + p.step / 2 + 0.02;
    if (!cuts.some((c) => c.in > a && c.out < b)) return;
    const near = steps[i - 1] ?? s;
    steps[i] = { ...near, t: s.t, bright: s.bright, lit: 0, torn: 1 };
  });
  const seen: Seen = { duration: p.duration, every: p.every, looks: p.looks, steps, smalls: p.smalls, cuts, opens };
  return { log: makeLog(seen), steps, events: eventsOfClip(steps, p.duration, cuts) };
}

/** put a moment on its exact second, from pictures a thirtieth apart round it */
export function pin(e: ClipEvent, fine: Frame[]) {
  const back = e.kind === 'flash' ? 1 : 3;
  if (fine.length > back) e.at = pinPoint(e, fine.slice(back).map((b, k) => stepOf(fine[k], b)));
}

export const motionFrom = (t: Through, p: Pass, fps: number): ClipMotion => motionOfSteps(MOTION_VERSION, t.steps, p.step, p.duration, fps, t.events);
