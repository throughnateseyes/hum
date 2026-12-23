/**
 * Story: how far a song has come, for scenes that change for good as it plays.
 *
 * Most of what a scene does answers the sound right now and is gone a moment later. A story is the other
 * kind of change: the leaves that have fallen stay fallen, the window that was lit stays lit. A scene
 * reads a few numbers here and draws the world they describe:
 *
 *   p      0..1 across the whole song. It never goes back, moves faster where the song is loud, and takes
 *          a stride at every strong drop
 *   rise   0..1 from the first bar to the song's peak, then stays 1
 *   peak   0..1 through the part the song was building to
 *   fall   0 until that part is over, then 0..1 to the last bar
 *   turns  how many strong drops have landed; it goes up by one over about a beat, from the drop on
 *
 * With an analysis all of it is a pure function of the song and the time, so a scrub, a loop and an export
 * agree, and a scene that comes back later in a video has moved on. A scene must therefore draw its world
 * from these numbers alone and never add it up frame by frame. Without an analysis (microphone, tab audio)
 * nobody knows how long the song is: p and rise close in on 1 and never reach it, and fall stays 0.
 */
import type { FrameContext, TrackAnalysis, TrackSection } from '../../core/types';
import { dropAt } from '../../moments';
import { originalOf } from '../../state/planCache';

export interface StoryNow {
  p: number;
  rise: number;
  peak: number;
  fall: number;
  turns: number;
  /** strong drops in the whole song (0 when that isn't known) */
  turnsInAll: number;
}

interface Arc {
  duration: number;
  /** p at even steps through the song */
  curve: Float32Array;
  peakFrom: number;
  peakTo: number;
  turns: number[];
  beat: number;
}

const STRONG = 0.35;
const STEPS = 1024;
/** how much of p is given out at the strong drops, all together at most */
const STRIDES = 0.3;
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => {
  const u = clamp01(x);
  return u * u * (3 - 2 * u);
};
const beatOf = (bpm: number) => 60 / Math.max(50, Math.min(200, bpm || 120));

/**
 * The part the song builds to, from its first bar to the end of the last one as loud: the loudest, where a
 * strong drop into it and coming late both count for it, and of parts that are nearly as good the last.
 */
function peakOf(a: TrackAnalysis): { from: number; to: number } | null {
  const worth = (s: TrackSection) => s.energy + 0.25 * dropAt(a, s.start) + 0.25 * (s.start / Math.max(1, a.duration));
  const top = Math.max(...a.sections.map(worth));
  const at = a.sections.findLastIndex((s) => worth(s) >= top - 0.06);
  if (at < 0) return null;
  // the ending can't begin while the song is still that loud
  const loud = a.sections[at].energy * 0.85;
  const last = a.sections.findLastIndex((s) => s.energy >= loud);
  return { from: a.sections[at].start, to: a.sections[Math.max(at, last)].end };
}

function arcOf(analysis: TrackAnalysis): Arc {
  // the song as it was heard: splitting a part in the timeline must not change the story
  const a = originalOf(analysis);
  const duration = Math.max(1, a.duration);
  const beat = beatOf(a.bpm);
  const turns = a.drops.filter((t) => t > beat && t < duration - beat && dropAt(a, t) >= STRONG).sort((x, y) => x - y);
  const energy = a.energyCurve;
  const curve = new Float32Array(STEPS + 1);
  let sum = 0;
  for (let i = 1; i <= STEPS; i++) {
    const e = energy?.length ? energy[Math.min(energy.length - 1, Math.floor(((i - 0.5) / STEPS) * energy.length))] : 0.5;
    sum += 0.4 + e;
    curve[i] = sum;
  }
  const strides = turns.length ? Math.min(STRIDES, 0.12 * turns.length) : 0;
  for (let i = 0; i <= STEPS; i++) {
    const t = (i / STEPS) * duration;
    let s = 0;
    for (const d of turns) s += smooth((t - d) / (beat * 2)) / turns.length;
    curve[i] = (curve[i] / sum) * (1 - strides) + s * strides;
  }
  const peak = peakOf(a);
  // with no parts to go by, or one that opens the song, the peak is taken to be two thirds in
  const known = peak && peak.from > beat;
  const peakFrom = known ? peak.from : duration * 0.62;
  // a song that stops at its loudest still gets an ending: its last bars, four of them or so
  const tail = Math.min(beat * 16, (duration - peakFrom) * 0.4);
  return { duration, curve, peakFrom, peakTo: Math.min(known ? peak.to : duration * 0.8, duration - tail), turns, beat };
}

const arcs = new WeakMap<TrackAnalysis, Arc>();

/** the story of a song at one time */
export function storyAt(analysis: TrackAnalysis, t: number): StoryNow {
  let arc = arcs.get(analysis);
  if (!arc) arcs.set(analysis, (arc = arcOf(analysis)));
  const x = clamp01(t / arc.duration) * STEPS;
  const i = Math.min(STEPS - 1, Math.floor(x));
  let turns = 0;
  for (const d of arc.turns) turns += smooth((t - d) / arc.beat);
  return {
    p: arc.curve[i] + (arc.curve[i + 1] - arc.curve[i]) * (x - i),
    rise: clamp01(t / Math.max(0.01, arc.peakFrom)),
    peak: clamp01((t - arc.peakFrom) / Math.max(0.01, arc.peakTo - arc.peakFrom)),
    fall: clamp01((t - arc.peakTo) / Math.max(0.01, arc.duration - arc.peakTo)),
    turns,
    turnsInAll: arc.turns.length,
  };
}

/** one per scene instance: `at(frame)` is the story now, with an analysis or without */
export class Story {
  private began = -1;
  private drops = 0;
  private lastDrop = -Infinity;

  at(frame: FrameContext): StoryNow {
    const a = frame.analysis;
    if (a?.sections.length) return storyAt(a, frame.audio.time);
    const now = frame.time;
    if (this.began < 0 || now < this.began) {
      this.began = now;
      this.drops = 0;
      this.lastDrop = -Infinity;
    }
    if (frame.feel.sinceDrop < 0.1 && now - this.lastDrop > 4) {
      this.drops++;
      this.lastDrop = now;
    }
    const p = 1 - Math.exp(-(now - this.began) / 110);
    const beat = beatOf(frame.audio.bpm);
    const turns = this.drops ? this.drops - 1 + smooth((now - this.lastDrop) / beat) : 0;
    return { p, rise: p, peak: 0, fall: 0, turns, turnsInAll: 0 };
  }
}
