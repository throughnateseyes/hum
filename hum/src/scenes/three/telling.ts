/**
 * Telling: what a scene needs to act out its story (three/story.ts) over a song.
 *
 *  - `Telling` boils the story down to one number, `sofar`: 0 at the first bar, 1 at the last. Part of it
 *    goes by with the song, part comes in strides at the strong drops, each landing over a few seconds
 *  - `Journey` works out whatever a scene would otherwise add up frame by frame (how far the camera has
 *    walked, how far the wind has carried the snow) for the whole song at once, so any moment looks the
 *    same however it is reached
 *  - `lastTake` says when the last shot of the directed camera starts, for a scene that ends on its own one
 */
import type { FrameContext, TrackAnalysis } from '../../core/types';
import { approach } from './common';
import { takesFor, type Setup } from './coverage';
import { Story, storyAt } from './story';

export const smooth01 = (x: number) => {
  const u = Math.min(1, Math.max(0, x));
  return u * u * (3 - 2 * u);
};
export const mix = (a: number, b: number, u: number) => a + (b - a) * u;

/** share of the story that waits for the strong drops */
const AT_DROPS = 0.38;

export interface Told {
  /** 0..1: how far the story has come */
  sofar: number;
  /** the song, when it is known from start to end (null for a microphone or tab audio) */
  song: TrackAnalysis | null;
  /** seconds to the end (a big number when that isn't known) */
  left: number;
  /** a clock for slow drifts: the song's own time when there is one */
  clock: number;
}

/** how far a known song's story has come; a drop's stride takes `over` seconds */
export function sofarAt(a: TrackAnalysis, t: number, over = 2.6): number {
  let sum = 0;
  const n = 7;
  for (let k = 0; k < n; k++) {
    const s = storyAt(a, t - (k / (n - 1)) * over);
    sum += s.turnsInAll ? (1 - AT_DROPS) * s.p + (AT_DROPS * s.turns) / s.turnsInAll : s.p;
  }
  // (the last seconds are at the end of it, not on the way there)
  return mix(sum / n, 1, smooth01((t - a.duration + over) / over));
}

export class Telling {
  private readonly story = new Story();
  private live = 0;
  private readonly over: number;
  constructor(over = 2.6) {
    this.over = over;
  }
  at(frame: FrameContext, dt: number): Told {
    const song = frame.analysis?.sections.length ? frame.analysis : null;
    if (song) return { sofar: sofarAt(song, frame.audio.time, this.over), song, left: song.duration - frame.audio.time, clock: frame.audio.time };
    // nobody knows how long this will go on: follow the story a little behind, never quite to the end
    const s = this.story.at(frame);
    const to = mix(s.p, 1, 0.45 * (1 - Math.exp(-s.turns * 0.5)));
    this.live = to < this.live - 0.4 ? to : Math.max(this.live, approach(this.live, to, 2.5 / this.over, dt));
    return { sofar: this.live, song: null, left: 1e3, clock: frame.time };
  }
}

/** what a song is doing at one moment, for `Journey` */
export interface Moment {
  t: number;
  /** seconds to the end */
  left: number;
  /** how big this part is, 0..1 */
  energy: number;
  /** 0..1 through a build */
  build: number;
  /** 1 in a breakdown */
  hush: number;
  /** seconds since the last drop (100 before the first) */
  since: number;
  /** 0..1: the gust of a drop, up in under half a second and gone in ten */
  gust: number;
  /** the tempo against 120 bpm, 0.6..1.6 */
  rate: number;
  /** seconds in a beat */
  beat: number;
}

const PER_SEC = 20;

export class Journey {
  private readonly start: number[];
  private readonly step: (state: number[], now: Moment, dt: number) => void;
  private table: Float32Array | null = null;
  private of: TrackAnalysis | null = null;
  readonly now: number[];

  /** `step` moves the state on by dt; it is run over the whole song once */
  constructor(start: number[], step: (state: number[], now: Moment, dt: number) => void) {
    this.start = start;
    this.step = step;
    this.now = [...start];
  }

  private plan(a: TrackAnalysis) {
    const w = this.start.length;
    const n = Math.ceil(a.duration * PER_SEC) + 2;
    const table = new Float32Array(n * w);
    const state = [...this.start];
    table.set(state, 0);
    const bpm = a.bpm > 0 ? a.bpm : 120;
    const m: Moment = { t: 0, left: 0, energy: 0, build: 0, hush: 0, since: 100, gust: 0, rate: Math.min(1.6, Math.max(0.6, bpm / 120)), beat: 60 / Math.max(50, Math.min(200, bpm)) };
    let sec = 0;
    m.energy = a.sections[0].energy;
    for (let i = 1; i < n; i++) {
      const t = i / PER_SEC;
      while (sec < a.sections.length - 1 && t >= a.sections[sec].end) sec++;
      const s = a.sections[sec];
      m.t = t;
      m.left = a.duration - t;
      m.energy = approach(m.energy, s.energy, 1.5, 1 / PER_SEC);
      m.build = s.label === 'build' ? Math.min(1, Math.max(0, (t - s.start) / Math.max(1, s.end - s.start))) : 0;
      m.hush = s.label === 'break' ? 1 : 0;
      m.since = 100;
      for (const d of a.drops) if (t >= d) m.since = Math.min(m.since, t - d);
      m.gust = Math.min(1, (1 - Math.exp(-m.since * 7)) * Math.exp(-m.since * 0.32) * 1.15);
      this.step(state, m, 1 / PER_SEC);
      table.set(state, i * w);
    }
    this.table = table;
    this.of = a;
  }

  /** the state at one time of the song (also left in `now`) */
  at(a: TrackAnalysis, t: number): number[] {
    if (this.of !== a || !this.table) this.plan(a);
    const j = this.table!;
    const w = this.start.length;
    const last = j.length / w - 1;
    const x = Math.min(last - 1e-3, Math.max(0, t * PER_SEC));
    const i = Math.floor(x);
    for (let k = 0; k < w; k++) this.now[k] = mix(j[i * w + k], j[(i + 1) * w + k], x - i);
    return this.now;
  }
}

/** when the directed camera's last shot of the song begins, no more than `most` seconds from the end */
export function lastTake(song: TrackAnalysis, setups: readonly Setup<string>[], most = 16): number {
  const takes = takesFor(song, setups);
  return Math.max(takes[takes.length - 1]?.start ?? 0, song.duration - most);
}
