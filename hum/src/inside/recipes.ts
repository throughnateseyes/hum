/**
 * What an inside shot is made of, by the moment it plays (src/moments): how much of the picture turns to
 * flat colour and how often that colour changes, where the words go, and what else is in the place. The
 * quiet moments hold nearly everything back, so the loud ones land.
 *
 * As a rule only what is far off (the sky, the end of the street) takes colour, and everything a person
 * filmed is seen as they filmed it. Now and then, on a landing, a shot is `full`: colour takes the rest of
 * the place too, all but the people close by, and lets go of it again.
 */
import type { MomentId } from '../moments';

/** where a word can stand: behind the farthest things, between layers, along a side wall, on the ground */
export type PutId = 'far' | 'between' | 'wall' | 'ground';
export const PUT_IDS: PutId[] = ['far', 'between', 'wall', 'ground'];

export type ExtraId = 'lines' | 'rays' | 'posts' | 'ribbons' | 'streaks';
export const EXTRA_IDS: ExtraId[] = ['lines', 'rays', 'posts', 'ribbons', 'streaks'];

/** what the clip's own lines do (sceneLines.ts) */
export type ActId = 'draw' | 'sweep' | 'hats' | 'run' | 'shoot' | 'lift' | 'knit' | 'scan' | 'gather' | 'floor' | 'trace' | 'fill';
export const ACT_IDS: ActId[] = ['draw', 'sweep', 'hats', 'run', 'shoot', 'lift', 'knit', 'scan', 'gather', 'floor', 'trace', 'fill'];

/** what turns to flat colour: nothing, what is far off, everything but what is close, the close things themselves, everything */
export type PaintId = 'none' | 'far' | 'deep' | 'figure' | 'all';
export const PAINT_IDS: PaintId[] = ['none', 'far', 'deep', 'figure', 'all'];

export interface InsideRecipe {
  paint: PaintId[];
  /** what a full shot is painted with */
  full: PaintId;
  /** beats between colour changes (0: one colour for the shot) */
  step: number;
  /** tint the ground too, in a full shot */
  ground: boolean;
  put: PutId[];
  with: ExtraId[];
  /** what the clip's own lines do, where it has some */
  acts: ActId[];
  /** how far the bare picture is held back, 0..1 */
  grade: number;
  /** the picture jumps on kicks, 0..1 */
  jump: number;
  /** the last beat goes black but for one small word, when the shot runs into a hit */
  black?: boolean;
}

export const INSIDE: Record<MomentId, InsideRecipe> = {
  hush: { paint: ['none'], full: 'deep', step: 0, ground: false, put: ['far', 'between'], with: [], acts: [], grade: 0.3, jump: 0 },
  ache: { paint: ['none'], full: 'deep', step: 0, ground: false, put: ['far', 'between', 'wall'], with: [], acts: ['knit', 'trace'], grade: 0.28, jump: 0 },
  held: { paint: ['none'], full: 'figure', step: 0, ground: false, put: ['far', 'between'], with: ['lines'], acts: ['gather'], grade: 0.35, jump: 0, black: true },
  aftermath: { paint: ['none'], full: 'deep', step: 0, ground: false, put: ['far', 'ground'], with: [], acts: ['scan'], grade: 0.25, jump: 0 },
  float: { paint: ['far'], full: 'deep', step: 16, ground: false, put: ['far', 'between'], with: ['ribbons'], acts: ['scan', 'knit', 'trace'], grade: 0.05, jump: 0 },
  glow: { paint: ['far'], full: 'deep', step: 8, ground: false, put: ['far', 'wall'], with: ['rays'], acts: ['sweep', 'scan', 'fill'], grade: 0, jump: 0.15 },
  drift: { paint: ['far', 'none'], full: 'deep', step: 8, ground: false, put: ['wall', 'ground', 'between', 'far'], with: ['ribbons'], acts: ['run', 'knit', 'draw', 'fill', 'floor'], grade: 0.08, jump: 0.1 },
  reveal: { paint: ['far'], full: 'deep', step: 0, ground: false, put: ['between', 'far'], with: ['lines'], acts: ['draw', 'sweep', 'trace'], grade: 0.1, jump: 0.2 },
  lift: { paint: ['far'], full: 'deep', step: 4, ground: false, put: ['wall', 'between', 'far'], with: ['posts', 'streaks'], acts: ['run', 'scan', 'fill', 'floor'], grade: 0, jump: 0.4 },
  release: { paint: ['far'], full: 'deep', step: 2, ground: true, put: ['wall', 'far', 'between', 'ground'], with: ['ribbons', 'posts', 'rays', 'streaks'], acts: ['sweep', 'fill', 'shoot', 'floor', 'lift', 'run', 'trace'], grade: 0, jump: 0.8 },
  rush: { paint: ['far'], full: 'figure', step: 2, ground: true, put: ['ground', 'wall', 'between'], with: ['streaks', 'ribbons'], acts: ['run', 'fill', 'shoot', 'floor', 'hats'], grade: 0, jump: 0.7 },
  fury: { paint: ['far'], full: 'figure', step: 1, ground: true, put: ['far', 'between', 'wall'], with: ['rays', 'streaks', 'posts'], acts: ['shoot', 'fill', 'hats', 'lift', 'knit'], grade: 0, jump: 1 },
};

/** the recipe for a shot with no moment, from how loud its part is */
export const insideFor = (moment: MomentId | undefined, energy: number): InsideRecipe => INSIDE[moment ?? (energy < 0.25 ? 'hush' : energy < 0.45 ? 'drift' : energy < 0.65 ? 'lift' : 'release')];
