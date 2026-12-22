/**
 * Coverage: a directed camera for the 3D scenes.
 *
 * On a film set a scene is "covered": the same action is shot from several camera setups, and the edit
 * picks between them. Here a scene names its setups (a wide, a close-up, a low angle …), each with
 * where its camera starts and ends and the moments it is good for (the same twelve that direct
 * footage, src/moments). The song does the edit:
 *
 *  - every section asks for a moment, and the moment says how many bars go by between cuts
 *  - cuts fall on bar lines, always on a strong drop, and never in the last bars before one: what leads
 *    into a drop is one unbroken shot
 *  - the setup is the one that serves the moment best, never the one just seen, preferring a clear
 *    change of size (two shots of nearly the same size look like a mistake)
 *
 * With an analysis the whole list of shots is a pure function of the song, so a scrub, a loop and an
 * export all show the same frame. Without one (microphone, tab audio) it is picked as the song goes.
 *
 * A pose is whatever numbers the scene's camera needs; this file only moves between them.
 */
import type { FrameContext, TrackAnalysis } from '../../core/types';
import { RECIPES, dropAt, momentOfPart, momentsFor, type MomentId, type Serves } from '../../moments';
import { originalOf } from '../../state/planCache';

export type Pose<K extends string> = Record<K, number>;

export interface Setup<K extends string> {
  id: string;
  /** the moments it is good for: 3 made for it, 2 good, 1 now and then */
  serves: Serves;
  /** how close it is: 1 the widest wide .. 5 a detail */
  size: 1 | 2 | 3 | 4 | 5;
  from: Pose<K>;
  /** what has changed by the end of the shot (the rest stays as it was) */
  to: Partial<Pose<K>>;
  /** even: steady · creep: starts still and closes in · settle: arrives fast, then all but stops */
  move?: 'even' | 'creep' | 'settle';
}

/** one shot of the edit: a setup, held from one song time to another */
export interface Take {
  start: number;
  end: number;
  setup: number;
  moment: MomentId;
  /** it lands on a strong drop */
  lands: boolean;
}

const STRONG = 0.35;
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const barOf = (bpm: number) => 240 / Math.max(50, Math.min(200, bpm || 120));

/** a steady 0..1 for a pair of whole numbers */
function hash(a: number, b: number) {
  let t = (Math.imul(a + 11, 0x9e3779b1) ^ Math.imul(b + 7, 0x85ebca6b)) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** the setup for a shot: how well it serves the moments asked for, and how well it cuts from the shots before (and into `next`, when that is settled) */
function choose(setups: readonly Setup<string>[], want: MomentId[], before: number[], dice: (i: number) => number, next = -1): number {
  let best = 0;
  let top = -Infinity;
  const last = before[before.length - 1];
  setups.forEach((s, i) => {
    if ((i === last || i === next) && setups.length > 2) return;
    let v = 0;
    for (const m of want) v += (s.serves[m] ?? -1) / want.length;
    if (last !== undefined) v += 0.3 * Math.min(2, Math.abs(s.size - setups[last].size)) - (s.size === setups[last].size ? 0.5 : 0);
    // one seen a moment ago waits its turn
    const ago = before.length - before.lastIndexOf(i);
    if (before.includes(i)) v -= 3 / ago;
    v += 0.35 * dice(i);
    if (v > top) {
      top = v;
      best = i;
    }
  });
  return best;
}

/** the edit of a whole song: every shot, in order. `pace` stretches the time between cuts */
export function takesFor(analysis: TrackAnalysis, setups: readonly Setup<string>[], pace = 1): Take[] {
  // the song as it was heard: splitting a part in the timeline must not re-cut the camera
  const a = originalOf(analysis);
  const bar = barOf(a.bpm);
  const moments = momentsFor(a);
  const out: (Take & { want: MomentId[]; seed: number })[] = [];
  a.sections.forEach((sec, i) => {
    const m = moments[i];
    const len = sec.end - sec.start;
    const leads = dropAt(a, sec.end) >= STRONG;
    const step = Math.max(1.8, RECIPES[m].bars * bar * pace);
    const cuts = new Set<number>([sec.start]);
    const n = Math.max(1, Math.round(len / step));
    for (let k = 1; k < n; k++) cuts.add(sec.start + Math.round((k * len) / n / bar) * bar);
    // a strong drop inside the section is a cut of its own, and nothing cuts close to it
    const hits = a.drops.filter((t) => t > sec.start + bar * 0.5 && t < sec.end - bar * 0.5 && dropAt(a, t) >= STRONG);
    for (const h of hits) {
      for (const c of cuts) if (c !== sec.start && Math.abs(c - h) < bar * 1.5) cuts.delete(c);
      cuts.add(h);
    }
    // what leads into a drop is one shot: the whole build, or the last four bars of anything else
    if (leads) {
      const quietFrom = sec.label === 'build' && len <= bar * 8.5 ? sec.start : sec.end - bar * 4;
      for (const c of cuts) if (c > quietFrom + 0.01 && !hits.includes(c)) cuts.delete(c);
    }
    const at = [...cuts].filter((t) => t < sec.end - bar * 0.5 || t === sec.start).sort((x, y) => x - y);
    at.forEach((start, k) => {
      const end = at[k + 1] ?? sec.end;
      const last = k === at.length - 1;
      const lands = dropAt(a, start) >= STRONG && start > 0;
      const moment = lands ? 'release' : momentOfPart(m, { start, end, k, last }, a);
      const want: MomentId[] = lands ? ['release'] : last && leads ? ['held', 'lift'] : [moment];
      out.push({ start, end, setup: -1, moment, lands, want, seed: sec.group * 31 + k });
    });
  });
  // the shots a song is built round are settled first (what leads into a drop, and the drop), so an
  // ordinary shot never uses up the setup made for them; the rest are picked to cut well between those
  const key = (t: (typeof out)[number]) => t.lands || t.want.length > 1;
  out.forEach((t, i) => {
    if (key(t)) t.setup = choose(setups, t.want, i && out[i - 1].setup >= 0 ? [out[i - 1].setup] : [], (s) => hash(t.seed, s));
  });
  out.forEach((t, i) => {
    if (t.setup >= 0) return;
    const before = out.slice(Math.max(0, i - 4), i).map((x) => x.setup);
    t.setup = choose(setups, t.want, before, (s) => hash(t.seed, s), out[i + 1]?.setup);
  });
  return out.map(({ start, end, setup, moment, lands }) => ({ start, end, setup, moment, lands }));
}

const MOVE = {
  even: (u: number) => u,
  creep: (u: number) => Math.pow(u, 1.7),
  // never quite still: a camera that stops dead reads as a freeze
  settle: (u: number) => 0.82 * (1 - Math.pow(1 - u, 4)) + 0.18 * u,
};

/** the moment a song with no analysis seems to be in, from how it feels right now */
function liveMoment(f: FrameContext['feel']): MomentId {
  if (f.sinceDrop < 1) return 'release';
  if (f.tension > 0.45) return 'held';
  if (f.intensity < 0.22) return 'hush';
  if (f.intensity < 0.42) return 'ache';
  if (f.intensity < 0.6) return 'drift';
  return f.intensity < 0.78 ? 'glow' : 'fury';
}

export class Coverage<K extends string> {
  private readonly setups: readonly Setup<K>[];
  private readonly pace: number;
  private readonly keys: K[];
  private takes: Take[] = [];
  private takesOf: TrackAnalysis | null = null;
  /** without an analysis: the shot on now, and the ones before it */
  private live: { start: number; len: number; setup: number; moment: MomentId } | null = null;
  private seen: number[] = [];
  private count = 0;
  readonly pose: Pose<K>;

  constructor(setups: readonly Setup<K>[], pace = 1) {
    this.setups = setups;
    this.pace = pace;
    this.keys = Object.keys(setups[0].from) as K[];
    this.pose = { ...setups[0].from };
  }

  /** the camera now; `lands` is true through a shot that a drop cut to */
  at(frame: FrameContext): { pose: Pose<K>; id: string; tau: number; lands: boolean } {
    const a = frame.analysis;
    const t = frame.audio.time;
    if (a?.sections.length) {
      if (this.takesOf !== a) {
        this.takes = takesFor(a, this.setups, this.pace);
        this.takesOf = a;
      }
      let k = this.takes.length - 1;
      while (k > 0 && t < this.takes[k].start - 1e-3) k--;
      const s = this.takes[k];
      return this.move(s.setup, t - s.start, s.end - s.start, s.lands);
    }
    return this.follow(frame);
  }

  private follow(frame: FrameContext) {
    const f = frame.feel;
    const now = frame.time;
    const bar = barOf(frame.audio.bpm);
    const on = this.live;
    const m = liveMoment(f);
    const hit = f.sinceDrop < 0.1 && (!on || now - on.start > 1);
    // a build is not cut, however long it takes
    const over = !!on && now - on.start >= on.len && m !== 'held' && frame.audio.beatPhase < 0.25;
    const builds = !!on && m === 'held' && on.moment !== 'held' && now - on.start > bar && frame.audio.beatPhase < 0.25;
    if (!on || hit || over || builds || now < on.start) {
      const setup = choose(this.setups, [m], this.seen, (i) => hash(this.count, i));
      this.count++;
      this.seen = [...this.seen.slice(-3), setup];
      this.live = { start: now, len: Math.max(1.8, RECIPES[m].bars * bar * this.pace), setup, moment: m };
    }
    const s = this.live!;
    return this.move(s.setup, now - s.start, s.len, s.moment === 'release');
  }

  private move(setup: number, tau: number, len: number, lands: boolean) {
    const s = this.setups[setup];
    // a short shot travels less far, but still faster
    const far = clamp01(0.45 + (0.55 * len) / 8);
    const u = MOVE[s.move ?? 'even'](clamp01(tau / Math.max(0.1, len))) * far;
    for (const k of this.keys) {
      const from = s.from[k];
      this.pose[k] = from + ((s.to[k] ?? from) - from) * u;
    }
    return { pose: this.pose, id: s.id, tau, lands };
  }
}
