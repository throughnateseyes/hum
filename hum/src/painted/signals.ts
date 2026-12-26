/**
 * What the drawing listens to, as numbers.
 *
 * With an analysis every signal is a pure function of the song and a song time: hits come from the lists
 * the analysis made, slow things (how big the part is, how far the wind has blown) from tables worked out
 * once for the whole song. So the same second gives the same picture live, after a scrub and in an export,
 * and a signal can be asked about a moment ago (things that answer late, things that spring). Nothing is
 * ever added up from frame to frame. With live sound (no analysis) the numbers of the moment are used.
 */
import { beatOffset } from '../audio/frameDsp';
import { emptyFeel, type Feel } from '../core/feel';
import type { AudioFrame, FrameContext, Lyrics, TrackAnalysis, TrackNote } from '../core/types';
import { dropAt } from '../moments';
import { wordsOf } from '../render/lyricTiming';
import { storyAt, type StoryNow } from '../scenes/three/story';
import type { Signal, SignalId } from './format';

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => {
  const u = clamp01(x);
  return u * u * (3 - 2 * u);
};
const fract = (x: number) => x - Math.floor(x);
const TAU = Math.PI * 2;
const STRONG = 0.35;
/** slow things are worked out this often (per second) and read in between */
const RATE = 20;

/** go from -1 to 1 (the others 0 to 1) */
export const SIGNED: ReadonlySet<SignalId> = new Set<SignalId>(['wind', 'sway', 'step']);
const HITS: ReadonlySet<SignalId> = new Set<SignalId>(['beat', 'bar', 'kick', 'snare', 'hat', 'word', 'bass']);
const LASTING: ReadonlySet<SignalId> = new Set<SignalId>(['story', 'rise', 'peak', 'fall', 'turns', 'chorus']);
export const lasts = (id: SignalId) => LASTING.has(id);
export const isHit = (id: SignalId) => HITS.has(id);

/** where a moment is in its shot and in its part of the song, and since when they have been on */
export interface Place {
  shot: number;
  here: number;
  /** song time the shot started */
  cut: number;
  /** song time the part started */
  from: number;
}

/** a song that can be asked for any signal at any time */
export interface Ears {
  /** the signal as it is, `turn` = 0..1 of a turn later */
  raw(id: SignalId, t: number, place: Place, turn: number, every: number): number;
  /** the same for something that swings after a hit instead of only falling (null: not a hit) */
  swing(id: SignalId, t: number, turn: number): number | null;
  feelAt(t: number): Feel;
  storyAt(t: number): StoryNow;
  /** fills the numbers shaders read */
  hear(f: AudioFrame, t: number): void;
}

/** index of the last entry at or before t, -1 for none */
function lastAt(list: ArrayLike<number>, t: number): number {
  let lo = 0;
  let hi = list.length - 1;
  let at = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (list[m] <= t) {
      at = m;
      lo = m + 1;
    } else hi = m - 1;
  }
  return at;
}

/** a hit as it is seen: up over the last few hundredths before it (so nothing jumps), then falling */
function ring(times: ArrayLike<number>, t: number, fall: number): number {
  const i = lastAt(times, t);
  const since = i >= 0 ? t - times[i] : 99;
  const next = i + 1 < times.length ? times[i + 1] - t : 99;
  return Math.max(Math.exp(-since * fall), next < 0.04 ? smooth(1 - next / 0.04) : 0);
}
/** the same, swinging: out, back past rest, and still again */
function swinging(times: ArrayLike<number>, t: number): number {
  const i = lastAt(times, t);
  let v = 0;
  for (let k = i; k >= 0 && k > i - 4; k--) {
    const s = t - times[k];
    if (s > 2) break;
    v += 1.75 * Math.exp(-4.6 * s) * Math.sin(TAU * 2.1 * s);
  }
  return Math.max(-1.2, Math.min(1.2, v));
}
/** 1 at the start of a turn, falling; the last bit of the turn is already on its way up */
function falling(u: number, rate: number, up: number) {
  return Math.max(Math.exp(-rate * u), u > 1 - up ? smooth((u - 1 + up) / up) : 0);
}
/** the wind where a thing stands: `w` how far it has blown, `g` how hard it blows */
const windOf = (w: number, g: number) => (0.3 + 0.7 * g) * (0.62 * Math.sin(w) + 0.28 * Math.sin(w * 2.3 + 1.7) + 0.1 * Math.sin(w * 5.1 + 0.4));
/** -1..1 over two beats, eased twice so each side is held for a moment */
const stepOf = (beats: number, turn: number) => Math.sin((Math.PI / 2) * Math.cos(TAU * (beats / 2 - turn)));

class SongEars implements Ears {
  private readonly a: TrackAnalysis;
  private readonly bps: number;
  private readonly off: number;
  private readonly n: number;
  private readonly big: Float32Array;
  private readonly tense: Float32Array;
  private readonly gust: Float32Array;
  /** how far the wind has blown */
  private readonly blown: Float32Array;
  private readonly strong: number[];
  private readonly choruses: number[];
  private readonly kick: number[];
  private readonly snare: number[];
  private readonly hat: number[];
  private readonly words: number[];
  private readonly lines: { t: number; end: number }[];
  private readonly bass: { t: number[]; notes: TrackNote[] } | null;
  private readonly feelNow = emptyFeel();

  constructor(a: TrackAnalysis, lyrics: Lyrics | null) {
    this.a = a;
    const bpm = Math.max(40, Math.min(220, a.bpm || 120));
    this.bps = bpm / 60;
    this.off = beatOffset(a, bpm);
    const dur = Math.max(1, a.duration);
    this.strong = a.drops.filter((t) => dropAt(a, t) >= STRONG).sort((x, y) => x - y);
    const loud = (i: number) => a.sections[i]?.label === 'chorus' || a.sections[i]?.label === 'drop';
    this.choruses = a.sections.filter((_, i) => loud(i) && !loud(i - 1)).map((s) => s.start);

    // hits: what was heard, or the beats themselves when the song was never taken apart
    const beats: number[] = [];
    for (let b = 0; b / this.bps + this.off < dur; b++) beats.push(b / this.bps + this.off);
    const L = a.layers;
    this.kick = L?.kick.length ? L.kick : beats;
    this.snare = L?.snare.length ? L.snare : beats.filter((_, i) => i % 2 === 1);
    this.hat = L?.hat.length ? L.hat : beats.map((t) => t + 0.5 / this.bps);
    this.bass = L?.bass.length ? { t: L.bass.map((n) => n.t), notes: L.bass } : null;

    const sung = lyrics?.synced ? lyrics.lines : [];
    this.lines = sung.map((l) => ({ t: l.t, end: l.end }));
    let words = sung.flatMap((l) => wordsOf(l).map((w) => w.t));
    // no words known: a voice still has a rhythm, taken from the notes heard while it sings
    if (!words.length && L?.vocal.length) words = L.lead.filter((n) => L.vocal.some(([s, e]) => n.t >= s - 0.05 && n.t < e)).map((n) => n.t);
    this.words = words.sort((x, y) => x - y);

    this.n = Math.ceil(dur * RATE) + 2;
    this.big = new Float32Array(this.n);
    this.tense = new Float32Array(this.n);
    this.gust = new Float32Array(this.n);
    this.blown = new Float32Array(this.n);
    const dt = 1 / RATE;
    let e = this.loud(0);
    let q = 0;
    let g = 0.2;
    let w = 0;
    for (let i = 0; i < this.n; i++) {
      const t = i * dt;
      const d = this.sinceDrop(t);
      // a part comes in over about a second; a drop lands at once
      e += (this.loud(t) - e) * (1 - Math.exp(-dt * (d < 0.5 ? 16 : 1.3)));
      const wound = this.wound(t);
      q += (wound - q) * (1 - Math.exp(-dt * (wound > q ? 6 : 14)));
      const blow = clamp01(0.12 + 0.35 * e + 0.45 * q + 0.55 * Math.exp(-d * 0.9));
      g += (blow - g) * (1 - Math.exp(-dt * 2.2));
      this.big[i] = e;
      this.tense[i] = q;
      this.gust[i] = g;
      this.blown[i] = w;
      w += dt * (0.25 + 1.6 * g);
    }
  }

  private part(t: number) {
    const s = this.a.sections;
    let i = s.length - 1;
    while (i > 0 && t < s[i].start) i--;
    return i;
  }
  private curve(c: Float32Array | undefined, t: number): number {
    if (!c?.length) return 0.5;
    if (c.length < 2) return c[0];
    const x = clamp01(t / Math.max(1, this.a.duration)) * (c.length - 1);
    const i = Math.min(c.length - 2, Math.floor(x));
    return c[i] + (c[i + 1] - c[i]) * (x - i);
  }
  private loud(t: number) {
    const s = this.a.sections[this.part(t)];
    const c = this.curve(this.a.energyCurve, t);
    return clamp01(s ? 0.5 * s.energy + 0.5 * c : c);
  }
  private sinceDrop(t: number) {
    const i = lastAt(this.strong, t);
    return i < 0 ? 99 : t - this.strong[i];
  }
  private toDrop(t: number) {
    const i = lastAt(this.strong, t) + 1;
    return i < this.strong.length ? this.strong[i] - t : 99;
  }
  /** how wound up the song is: the last seconds before a drop, or a build on its way up */
  private wound(t: number) {
    if (this.sinceDrop(t) < 0.4) return 0;
    const to = this.toDrop(t);
    const near = to < 6 ? Math.pow(1 - to / 6, 1.6) * (0.5 + 0.5 * dropAt(this.a, t + to)) : 0;
    const s = this.a.sections[this.part(t)];
    const build = s?.label === 'build' ? 0.85 * clamp01((t - s.start) / Math.max(1, s.end - s.start)) : 0;
    return clamp01(Math.max(near, build));
  }
  private table(c: Float32Array, t: number) {
    const x = Math.max(0, Math.min(this.n - 1.001, t * RATE));
    const i = Math.floor(x);
    return c[i] + (c[i + 1] - c[i]) * (x - i);
  }
  /** beats since the first */
  private beats(t: number) {
    return (t - this.off) * this.bps;
  }

  raw(id: SignalId, t: number, place: Place, turn: number, every: number): number {
    const a = this.a;
    switch (id) {
      case 'wind':
        return windOf(this.table(this.blown, t) * 1.5 - turn * TAU, this.table(this.gust, t));
      case 'gust':
        return this.table(this.gust, t - turn * 1.5);
      case 'beat':
        return falling(fract(this.beats(t) - turn), 4.5, 0.08);
      case 'bar':
        return falling(fract(this.beats(t) / 4 - turn), 5, 0.02);
      case 'sway':
        return Math.sin(TAU * (this.beats(t) / 4 - turn));
      case 'step':
        return stepOf(this.beats(t), turn);
      case 'kick':
        return ring(this.kick, t - turn, 7);
      case 'snare':
        return ring(this.snare, t - turn, 9);
      case 'hat':
        return ring(this.hat, t - turn, 16);
      case 'bass': {
        const q = t - turn;
        const low = this.curve(a.lowCurve, q);
        if (!this.bass) return low;
        const n = this.bass.notes[lastAt(this.bass.t, q)];
        if (!n) return 0.3 * low;
        const s = q - n.t;
        return clamp01(0.3 * low + 0.8 * n.v * Math.min(1, s / 0.03) * Math.exp(-1.6 * s) * (q > n.end ? Math.exp(-8 * (q - n.end)) : 1));
      }
      case 'level':
        return this.curve(a.overview?.length ? a.overview : a.energyCurve, t - turn);
      case 'intensity':
        return this.table(this.big, t - turn);
      case 'tension':
        return this.table(this.tense, t - turn);
      case 'release':
        return Math.exp(-this.sinceDrop(t - turn) / 7);
      case 'story':
        return this.storyAt(t).p;
      case 'rise':
        return storyAt(a, t).rise;
      case 'peak':
        return storyAt(a, t).peak;
      case 'fall':
        return storyAt(a, t).fall;
      case 'turns': {
        const s = this.storyAt(t);
        // a song without a strong drop still turns once, in its middle
        return s.turnsInAll ? s.turns / s.turnsInAll : smooth((s.p - 0.5) * 10);
      }
      case 'chorus': {
        if (!this.choruses.length) return this.storyAt(t).p;
        let v = 0;
        for (const c of this.choruses) v += smooth((t - c) * this.bps);
        return v / this.choruses.length;
      }
      case 'shot':
        return place.shot;
      case 'here':
        return place.here;
      case 'clock':
        return every > 0 ? Math.sin(TAU * (t / every - turn)) : t;
      case 'word':
        return ring(this.words, t - turn, 5);
      case 'line': {
        let i = this.lines.length - 1;
        while (i >= 0 && this.lines[i].t > t) i--;
        const l = this.lines[i];
        return l ? clamp01((t - l.t) / Math.max(0.2, l.end - l.t)) : 0;
      }
    }
  }

  swing(id: SignalId, t: number, turn: number): number | null {
    switch (id) {
      case 'beat':
      case 'bar': {
        const len = (id === 'beat' ? 1 : 4) / this.bps;
        const first = this.off + turn * len;
        const k = Math.floor((t - first) / len);
        return swinging([first + (k - 2) * len, first + (k - 1) * len, first + k * len], t);
      }
      case 'kick':
        return swinging(this.kick, t - turn);
      case 'snare':
        return swinging(this.snare, t - turn);
      case 'hat':
        return swinging(this.hat, t - turn);
      case 'word':
        return swinging(this.words, t - turn);
      default:
        return null;
    }
  }

  /**
   * `p` is plainly the share of the song gone by here, not the one that hurries with the energy: a drawing is
   * told at which share each part begins, and what happens in it has to happen in that part.
   */
  storyAt(t: number): StoryNow {
    return { ...storyAt(this.a, t), p: clamp01(t / Math.max(1, this.a.duration)) };
  }

  feelAt(t: number): Feel {
    const f = this.feelNow;
    const a = this.a;
    const i = this.part(t);
    const s = a.sections[i];
    f.intensity = this.table(this.big, t);
    f.tension = this.table(this.tense, t);
    f.sinceDrop = this.sinceDrop(t);
    f.toDrop = this.toDrop(t);
    f.release = Math.exp(-f.sinceDrop / 7);
    f.warmth = clamp01(0.2 + 0.55 * (a.mood?.valence ?? 0.5) + 0.15 * f.release + 0.1 * (f.intensity - 0.5));
    f.section = s?.label ?? null;
    f.sectionIndex = i;
    f.sectionT = s ? clamp01((t - s.start) / Math.max(0.01, s.end - s.start)) : 0;
    f.toSection = s && i < a.sections.length - 1 ? Math.max(0, s.end - t) : 99;
    f.songT = clamp01(t / Math.max(1, a.duration));
    f.windX = 1;
    f.windY = 0;
    f.gust = this.table(this.gust, t);
    f.windPhase = this.table(this.blown, t);
    f.day = 0.24 + 0.52 * f.songT;
    f.light = Math.PI * (1 - clamp01((f.day - 0.2) / 0.6));
    return f;
  }

  hear(f: AudioFrame, t: number) {
    const a = this.a;
    const nowhere: Place = { shot: 0, here: 0, cut: 0, from: 0 };
    const get = (id: SignalId) => this.raw(id, t, nowhere, 0, 0);
    f.playing = true;
    f.time = t;
    f.duration = a.duration;
    f.bpm = this.bps * 60;
    f.kick = get('kick');
    f.snare = get('snare');
    f.hat = get('hat');
    f.bass = get('bass');
    f.level = get('level');
    f.energy = get('intensity');
    f.sub = f.bass * 0.8;
    f.lowMid = clamp01(0.6 * this.curve(a.midCurve, t) + 0.2 * f.bass);
    f.mid = this.curve(a.midCurve, t);
    f.highMid = clamp01(0.7 * this.curve(a.highCurve, t) + 0.3 * f.snare);
    f.air = clamp01(0.6 * this.curve(a.highCurve, t) + 0.4 * f.hat);
    f.brightness = clamp01(0.3 + 0.5 * this.curve(a.highCurve, t));
    f.flux = Math.max(f.kick, f.snare) * 0.7;
    f.build = get('tension');
    f.drop = Math.exp(-1.2 * this.sinceDrop(t));
    f.sway = get('sway');
    const b = Math.max(0, this.beats(t));
    f.beatPhase = fract(b);
    f.beatCount = Math.floor(b);
    f.beat = false;
  }
}

/** live sound: only now is known */
export class LiveEars implements Ears {
  frame: FrameContext | null = null;
  story: StoryNow = { p: 0, rise: 0, peak: 0, fall: 0, turns: 0, turnsInAll: 0 };

  raw(id: SignalId, t: number, place: Place, turn: number, every: number): number {
    const f = this.frame;
    if (!f) return 0;
    const a = f.audio;
    const beats = a.beatCount + a.beatPhase;
    switch (id) {
      case 'wind':
        return windOf(f.feel.windPhase * 1.5 - turn * TAU, f.feel.gust);
      case 'gust':
        return f.feel.gust;
      case 'beat':
        return falling(fract(beats - turn), 4.5, 0.08);
      case 'bar':
        return falling(fract(beats / 4 - turn), 5, 0.02);
      case 'sway':
        return Math.sin(TAU * (beats / 4 - turn));
      case 'step':
        return stepOf(beats, turn);
      case 'kick':
      case 'snare':
      case 'hat':
      case 'bass':
      case 'level':
        return a[id];
      case 'intensity':
      case 'tension':
      case 'release':
        return f.feel[id];
      case 'story':
        return this.story.p;
      case 'rise':
        return this.story.rise;
      case 'peak':
      case 'fall':
      case 'line':
        return 0;
      case 'turns':
      case 'chorus':
        return clamp01(this.story.turns / 4);
      case 'shot':
        return place.shot;
      case 'here':
        return place.here;
      case 'clock':
        return every > 0 ? Math.sin(TAU * (t / every - turn)) : t;
      case 'word':
        return clamp01(a.mid * 1.4 - 0.2);
    }
  }
  swing() {
    return null;
  }
  storyAt() {
    return this.story;
  }
  feelAt(): Feel {
    return this.frame?.feel ?? emptyFeel();
  }
  hear(f: AudioFrame) {
    const a = this.frame?.audio;
    if (a) Object.assign(f, a);
  }
}

const known = new WeakMap<TrackAnalysis, { lyrics: Lyrics | null; ears: SongEars }>();
/** the ears for a song. The same song and words give the same object */
export function earsFor(a: TrackAnalysis, lyrics: Lyrics | null): Ears {
  const had = known.get(a);
  if (had && had.lyrics === lyrics) return had.ears;
  const ears = new SongEars(a, lyrics);
  known.set(a, { lyrics, ears });
  return ears;
}

/* ───────── a Signal, as the format has it ───────── */

function eased(u: number, ease: Signal['ease']): number {
  const m = Math.abs(u);
  const s = u < 0 ? -1 : 1;
  switch (ease) {
    case 'soft':
      return s * smooth(m);
    case 'in':
      return s * m * m;
    case 'out':
      return m >= 1 ? s : s * (1 - (1 - m) * (1 - m));
    case 'spring':
      // over it, back under, and there
      return m >= 1 ? s : s * (1 - Math.exp(-5.2 * m) * Math.cos(m * TAU * 1.5) * (1 - m));
    default:
      return u;
  }
}

/**
 * The value of a signal. `apart`: for one of many copies, how far behind the others it is, 0..1 (periodic
 * things answer later, lasting things take their turn one after another).
 */
export function signalAt(ears: Ears, s: Signal, t: number, place: Place, apart = 0): number {
  const id = s.of;
  const progress = LASTING.has(id) || id === 'shot' || id === 'here' || id === 'line';
  const behind = progress ? 0 : id === 'clock' ? 1 : id === 'wind' || id === 'gust' || id === 'sway' ? 0.35 : HITS.has(id) || id === 'step' ? 0.08 : 0;
  const turn = (s.phase ?? 0) + apart * behind;
  if (s.ease === 'spring' && HITS.has(id)) {
    const v = ears.swing(id, t, turn);
    if (v !== null) return v;
  }
  let v = ears.raw(id, t, place, turn, s.every ?? 0);
  if (s.from !== undefined || s.to !== undefined) {
    const from = s.from ?? (SIGNED.has(id) || (id === 'clock' && s.every) ? -1 : 0);
    const to = s.to ?? 1;
    v = to === from ? (v >= to ? 1 : 0) : clamp01((v - from) / (to - from));
  }
  if (progress && apart > 0) v = clamp01(v * 1.7 - apart * 0.7);
  return s.ease ? eased(v, s.ease) : v;
}

/** how long an item takes to come (s), by how it enters */
const COME = { fade: 0.8, drawn: 2.4, grow: 0.7, cut: 0 } as const;
export type Enter = keyof typeof COME;

/**
 * How much of a thing that is only there `when` something is over a half is there now: 0..1, or on its way
 * out the same below zero. Looks back for the moment it last changed, so nothing has to be remembered.
 */
export function thereAt(ears: Ears, s: Signal, enter: Enter, t: number, place: Place, apart = 0): number {
  const ofShot = s.of === 'shot';
  const ofPart = s.of === 'here';
  const at = (q: number) => {
    if (!ofShot && !ofPart) return signalAt(ears, s, q, place, apart) > 0.5;
    // earlier in the same shot: its share of the way runs back with the time
    const from = ofShot ? place.cut : place.from;
    const now = ofShot ? place.shot : place.here;
    const u = t > from ? (now * (q - from)) / (t - from) : now;
    return signalAt(ears, s, q, ofShot ? { ...place, shot: u } : { ...place, here: u }, apart) > 0.5;
  };
  const on = at(t);
  const dur = HITS.has(s.of) ? 0.12 : on ? COME[enter] : enter === 'cut' ? 0 : 0.6;
  if (dur <= 0) return on ? 1 : 0;
  // a cut hides a change that belongs to the shot itself; what is there when the song starts was there before
  const floor = ofShot ? place.cut : ofPart ? place.from : 0;
  const n = apart > 0 ? 6 : 12;
  let hi = t;
  for (let k = 1; k <= n; k++) {
    const q = t - (dur * k) / n;
    if (q < floor) break;
    if (at(q) !== on) {
      let lo = q;
      for (let j = 0; j < 7; j++) {
        const m = (lo + hi) / 2;
        if (at(m) === on) hi = m;
        else lo = m;
      }
      const u = clamp01((t - hi) / dur);
      return on ? u : u - 1;
    }
    hi = q;
  }
  return on ? 1 : 0;
}
