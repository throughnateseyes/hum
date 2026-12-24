import type { Cut } from './cuts';

/** One of a clip's own shots, or a stretch of a long one, as measured (nothing here was judged by anyone) */
export interface LoggedTake {
  /** seconds of the clip: a shot that stays inside them never crosses a cut */
  from: number;
  to: number;
  /** 0..1: how usable its best seconds are */
  good: number;
  /** its best stretch, and its sharpest second */
  best: [number, number];
  sharpest: number;
  /** 0..1: how bright it is, how much moves in it, how much the camera shakes */
  bright: number;
  move: number;
  shake: number;
  /** what is wrong with it for most of its length, in plain words */
  flaws: string[];
  /** it carries on from the take before without a cut: one long shot, logged in stretches */
  runsOn?: true;
  /** takes that show nearly the same view share this (set.ts) */
  like?: string;
}

/** What was measured in a clip, kept by its content. Lists have one entry per step; entry i is the second `i * step`. */
export interface ClipLog {
  v: number;
  kind: 'clip';
  duration: number;
  cuts: Cut[];
  takes: LoggedTake[];
  step: number;
  /** 0..1: how good each step is, and how sharp */
  good: number[];
  sharp: number[];
  bright: number;
  shake: number;
  /** the stretches where something passes right in front of the lens (blocks.ts), in seconds */
  blocked?: [number, number][];
  /** tiny pictures of the takes, for telling files apart: which take, and the picture (cuts.ts) */
  prints: { take: number; y: Uint8Array }[];
}

export interface PhotoLog {
  v: number;
  kind: 'photo';
  good: number;
  bright: number;
  flaws: string[];
  print: Uint8Array;
}
