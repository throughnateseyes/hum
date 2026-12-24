/**
 * What the places that show a person's footage read of the song: where it turns, how loud it is and what
 * has just been struck, all worked out from the analysis, so a scrub, a loop and an export draw the same
 * picture. Without an analysis (microphone, tab audio) the same numbers come from the sound as it goes.
 */
import type { FrameContext, TrackAnalysis } from '../../core/types';
import { dropAt } from '../../moments';
import { originalOf } from '../../state/planCache';
import { Story, storyAt } from '../three/story';

export const STRONG = 0.35;
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const mix = (a: number, b: number, u: number) => a + (b - a) * u;
export const smooth = (a: number, b: number, x: number) => {
  const u = clamp01((x - a) / (b - a || 1e-6));
  return u * u * (3 - 2 * u);
};
/** a steady 0..1 for a few whole numbers */
export function dice(...n: number[]): number {
  let h = 2166136261;
  for (const x of n) h = Math.imul(h ^ (Math.round(x) + 0x9e37), 16777619) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** the index of the last time at or before t (-1: none yet) */
export function lastBefore(times: readonly number[], t: number): number {
  let lo = 0;
  let hi = times.length - 1;
  let at = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (times[m] <= t) {
      at = m;
      lo = m + 1;
    } else hi = m - 1;
  }
  return at;
}

const turnsOf = new WeakMap<TrackAnalysis, number[]>();
/** the times a place changes for good: the strong drops, or, in a song without one, where its peak begins */
export function turnsIn(analysis: TrackAnalysis): number[] {
  const a = originalOf(analysis);
  let turns = turnsOf.get(a);
  if (turns) return turns;
  const beat = 60 / Math.max(50, Math.min(200, a.bpm || 120));
  turns = a.drops.filter((t) => t > beat && t < a.duration - beat && dropAt(a, t) >= STRONG).sort((x, y) => x - y);
  if (!turns.length) {
    // (storyAt knows where the peak begins: `rise` is its share of the way there)
    const s = storyAt(a, a.duration * 0.01);
    turns = [Math.min(a.duration * 0.8, s.rise > 0 ? (a.duration * 0.01) / s.rise : a.duration * 0.6)];
  }
  turnsOf.set(a, turns);
  return turns;
}

export interface SongNow {
  /** the song's time, or the scene's own clock when there is no song to read ahead in */
  t: number;
  a: TrackAnalysis | null;
  /** turns landed so far (whole), how many there are in all (0: nobody knows), and the seconds since the last one (99: none yet) */
  turns: number;
  all: number;
  since: number;
  /** seconds to the next turn (99: none, or nobody knows) */
  until: number;
  /** how loud it is just now, 0..1, smoothed over a second or two */
  level: number;
  /** envelopes: 1 as it is struck, then falling */
  kick: number;
  snare: number;
  /** seconds in a beat, and seconds to the end (a big number when nobody knows) */
  beat: number;
  left: number;
}

export class SongReader {
  private readonly story = new Story();
  private lastTurn = -99;
  private had = 0;

  at(f: FrameContext): SongNow {
    const a = f.analysis?.sections.length ? f.analysis : null;
    const beat = 60 / Math.max(50, Math.min(200, f.audio.bpm || a?.bpm || 120));
    if (!a) {
      const s = this.story.at(f);
      const turns = Math.ceil(s.turns);
      if (turns > this.had) this.lastTurn = f.time;
      this.had = turns;
      return { t: f.time, a: null, turns, all: 0, since: turns ? f.time - this.lastTurn : 99, until: 99, level: f.feel.intensity, kick: f.audio.kick, snare: f.audio.snare, beat, left: 1e3 };
    }
    const t = f.audio.time;
    const list = turnsIn(a);
    // (a frame that falls on the drop belongs to it)
    const k = lastBefore(list, t + 1e-3);
    return {
      t,
      a,
      turns: k + 1,
      all: list.length,
      since: k < 0 ? 99 : t - list[k],
      until: k + 1 < list.length ? list[k + 1] - t : 99,
      level: levelAt(a, t),
      kick: a.layers?.kick.length ? struck(a.layers.kick, t, 7) : f.audio.kick,
      snare: a.layers?.snare.length ? struck(a.layers.snare, t, 9) : f.audio.snare,
      beat,
      left: a.duration - t,
    };
  }
}

const struck = (times: number[], t: number, die: number) => {
  const k = lastBefore(times, t);
  return k < 0 ? 0 : Math.exp(-(t - times[k]) * die);
};

/** how loud the song is round a time, 0..1 */
export function levelAt(a: TrackAnalysis, t: number): number {
  const c = a.energyCurve;
  const sec = a.sections.find((s) => t < s.end) ?? a.sections[a.sections.length - 1];
  if (!c?.length) return sec?.energy ?? 0.5;
  let sum = 0;
  for (let i = -4; i <= 4; i++) sum += c[Math.max(0, Math.min(c.length - 1, Math.round(((t + i * 0.3) / a.duration) * c.length)))];
  return clamp01(0.6 * (sum / 9) + 0.4 * (sec?.energy ?? 0.5));
}
