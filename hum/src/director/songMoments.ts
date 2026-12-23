/**
 * The moments of a song a new scene is looked at in (director/sceneSheet.ts), and the sound there.
 *
 *   momentsOf    which times are worth a still, and what the song is doing at each, in a few words
 *   listenTo     those moments heard frame by frame: the song's own sound when there is one, else a
 *                made-up minute (nothing loaded, a microphone), so a scene can always be looked at
 *
 * Nothing plays: the song is heard from its samples, on a copy of the engine's ears, the way a render does.
 */
import { audioEngine } from '../audio/engine';
import { emptyFrame } from '../audio/frameDsp';
import { downmix, OfflineAudioFrames } from '../audio/offlineFrames';
import { FeelTracker, type Feel } from '../core/feel';
import { LAYERS } from '../core/palettes';
import type { AudioFrame, TrackAnalysis, TrackSection } from '../core/types';
import { originalOf } from '../state/planCache';
import { useStudio } from '../state/store';
import { songBuffer } from '../state/tracks';

export interface Moment {
  /** song time (s) */
  t: number;
  /** what the song is doing, a few words */
  what: string;
  /** the instant the drop lands (or the loudest part begins) */
  lands?: boolean;
}

/** one frame of sound, kept so every version of a scene is drawn to exactly the same song */
export interface HeardFrame {
  t: number;
  dt: number;
  audio: AudioFrame;
  feel: Feel;
}
/** a stretch heard without a break: `stills` are the frames that are looked at */
export interface HeardRun {
  frames: HeardFrame[];
  stills: { frame: number; moment: Moment }[];
}
export interface Heard {
  runs: HeardRun[];
  moments: Moment[];
  analysis: TrackAnalysis;
  /** a line on the song for Claude */
  about: string;
}

/* ───────────────────────── which moments ───────────────────────── */

const clampT = (t: number, a: TrackAnalysis) => Math.max(0.5, Math.min(a.duration - 0.5, t));
const mid = (s: TrackSection, at = 0.5) => s.start + (s.end - s.start) * at;

/** eight moments at the most, in the song's order */
export function momentsOf(a: TrackAnalysis): Moment[] {
  const secs = a.sections.length ? a.sections : [{ start: 0, end: a.duration, energy: 0.5, label: 'verse' as const, group: 0 }];
  // the hit everything turns on: the biggest drop, else the start of the loudest part
  let hit = -1;
  let top = 0.3;
  a.drops.forEach((t, i) => {
    const strength = a.dropInfo?.[i]?.strength ?? 1;
    if (strength > top && t > 1 && t < a.duration - 2) {
      top = strength;
      hit = t;
    }
  });
  const isDrop = hit >= 0;
  const loudest = [...secs].filter((s) => s.start > 2).sort((x, y) => y.energy - x.energy)[0] ?? secs[0];
  if (!isDrop) hit = Math.max(1, loudest.start);
  const into = isDrop ? 'the drop' : `the loudest part (${loudest.label})`;
  const beat = 60 / Math.max(50, Math.min(200, a.bpm || 120));

  const before = secs.filter((s) => s.end <= hit + 0.5);
  const after = secs.filter((s) => s.start >= hit - 0.5);
  const quietOf = (list: TrackSection[]) => [...list].sort((x, y) => x.energy - y.energy)[0];
  const say = (s: TrackSection) => `${s.label}, ${s.energy < 0.35 ? 'quiet' : s.energy < 0.65 ? 'middling' : 'loud'}`;

  const out: Moment[] = [];
  const add = (t: number, what: string, lands = false) => {
    const at = clampT(t, a);
    // two stills of nearly the same moment tell nothing (round the hit is where they do)
    if (out.some((m) => Math.abs(m.t - at) < (lands || /^just/.test(what) ? 0.05 : 2))) return;
    out.push({ t: at, what, ...(lands ? { lands } : {}) });
  };
  add(hit - 0.12, `just before ${into}`);
  add(hit + 0.07, isDrop ? 'THE DROP LANDS' : `into ${into}`, true);
  add(hit + beat * 3.1, `just after ${into}`);
  const q = quietOf(before) ?? secs[0];
  add(mid(q), say(q));
  const verse = before.filter((s) => s !== q).sort((x, y) => (y.label === 'verse' ? 1 : 0) - (x.label === 'verse' ? 1 : 0) || y.end - y.start - (x.end - x.start))[0];
  if (verse) add(mid(verse, 0.6), say(verse));
  const full = after[0];
  if (full) add(mid(full, 0.7) + beat * 0.1, `${full.label}, full`);
  const lull = quietOf(after.slice(1, -1));
  if (lull) add(mid(lull), say(lull));
  add(a.duration - Math.max(2, a.duration * 0.03), 'the ending');
  out.sort((x, y) => x.t - y.t);
  // what is left goes to the longest stretches nobody has looked at
  while (out.length < 8) {
    let gap = 0;
    let at = 0;
    for (let i = 0; i <= out.length; i++) {
      const from = i ? out[i - 1].t : 0;
      const d = (i < out.length ? out[i].t : a.duration) - from;
      if (d > gap) [gap, at] = [d, from + d / 2];
    }
    if (gap < 8) break;
    const s = secs.find((x) => at < x.end) ?? secs[secs.length - 1];
    out.push({ t: at, what: say(s) });
    out.sort((x, y) => x.t - y.t);
  }
  return out;
}

/* ───────────────────────── the sound there ───────────────────────── */

/** seconds drawn before a still, for scenes that remember their last frame */
const LEAD = 1.5;
/** seconds listened to before that, so the levels have settled */
const SETTLE = 10;
const FPS = 60;

interface Ears {
  start(t: number): void;
  advanceTo(t: number): AudioFrame;
}

const copyOf = (f: AudioFrame): AudioFrame => ({ ...f, spectrum: f.spectrum.slice(), waveform: f.waveform.slice(), layers: { ...f.layers } });

/** hear every moment, a few milliseconds of work at a time (`rest` is called in between) */
export async function listenTo(rest: () => Promise<void>): Promise<Heard> {
  const s = useStudio.getState();
  const buf = songBuffer();
  let ears: Ears;
  let analysis: TrackAnalysis;
  let about: string;
  if (buf && s.analysis && s.track && s.track.source !== 'mic') {
    // the song as it was heard: a made video cuts every part into its shots
    analysis = originalOf(s.analysis);
    const pcm = { channels: Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c)), sampleRate: buf.sampleRate };
    ears = new OfflineAudioFrames(pcm, analysis, { sensitivity: s.sensitivity, bpmOverride: audioEngine.bpmOverride, mono: await mono(pcm.channels, rest) });
    about = analysis.summary;
  } else {
    analysis = madeUpAnalysis();
    ears = new MadeUpSong();
    about = `No song is loaded: the pictures are drawn to ${analysis.summary}`;
  }
  const moments = momentsOf(analysis);
  const runs: HeardRun[] = [];
  let i = 0;
  while (i < moments.length) {
    // moments close together are one stretch
    let j = i;
    while (j + 1 < moments.length && moments[j + 1].t - moments[j].t < LEAD + 1) j++;
    const from = Math.max(0, moments[i].t - LEAD);
    const settle = Math.max(0, from - SETTLE);
    const feel = new FeelTracker();
    ears.start(settle);
    let t = settle;
    let n = 0;
    while (t < from - 1e-6) {
      t = Math.min(from, t + 1 / FPS);
      const f = ears.advanceTo(t);
      // (Feel eases over seconds as well, so it hears the run-up too)
      feel.update(f, analysis, 1 / FPS);
      if (++n % 12 === 0) await rest();
    }
    const run: HeardRun = { frames: [], stills: [] };
    let k = i;
    // one frame past the last still, to see what moves
    const until = moments[j].t + 1 / FPS;
    while (t < until - 1e-6) {
      const next = k <= j && moments[k].t > t + 1e-6 && moments[k].t <= t + 1 / FPS + 1e-6 ? moments[k].t : t + 1 / FPS;
      const dt = next - t;
      t = next;
      const audio = copyOf(ears.advanceTo(t));
      run.frames.push({ t, dt, audio, feel: { ...feel.update(audio, analysis, dt) } });
      if (k <= j && Math.abs(t - moments[k].t) < 1e-6) run.stills.push({ frame: run.frames.length - 1, moment: moments[k++] });
      if (++n % 12 === 0) await rest();
    }
    runs.push(run);
    i = j + 1;
  }
  return { runs, moments, analysis, about };
}

/** the song folded to mono (audio/offlineFrames.ts, downmix), in pieces: a whole song at once holds the page */
async function mono(ch: Float32Array[], rest: () => Promise<void>): Promise<Float32Array> {
  if (ch.length !== 2) return downmix({ channels: ch, sampleRate: 1 });
  const [l, r] = ch;
  const out = new Float32Array(l.length);
  for (let i = 0; i < out.length; ) {
    const to = Math.min(out.length, i + 400_000);
    for (; i < to; i++) out[i] = 0.5 * (l[i] + r[i]);
    await rest();
  }
  return out;
}

/* ───────────────────────── a made-up minute ───────────────────────── */

const BPM = 112;
const BEAT = 60 / BPM;
const PARTS: TrackSection[] = [
  { label: 'intro', bars: 4, energy: 0.15, group: 0 },
  { label: 'verse', bars: 8, energy: 0.45, group: 1 },
  { label: 'build', bars: 4, energy: 0.65, group: 2 },
  { label: 'drop', bars: 8, energy: 0.92, group: 3 },
  { label: 'break', bars: 4, energy: 0.2, group: 4 },
  { label: 'outro', bars: 4, energy: 0.35, group: 0 },
].reduce<TrackSection[]>((all, p) => {
  const start = all.length ? all[all.length - 1].end : 0;
  return [...all, { label: p.label as TrackSection['label'], energy: p.energy, group: p.group, start, end: start + p.bars * 4 * BEAT }];
}, []);
const LENGTH = PARTS[PARTS.length - 1].end;
const DROP = PARTS[3].start;

const partAt = (t: number) => PARTS.find((p) => t < p.end) ?? PARTS[PARTS.length - 1];
/** seconds since the last of a steady beat that falls every `every` beats, `off` beats in */
const since = (t: number, every: number, off = 0) => {
  const x = (t / BEAT - off) % every;
  return (x < 0 ? x + every : x) * BEAT;
};

function madeUpAnalysis(): TrackAnalysis {
  const curve = (gain: number) => Float32Array.from({ length: 400 }, (_, i) => partAt((i / 400) * LENGTH).energy * gain);
  return {
    duration: LENGTH,
    bpm: BPM,
    overview: curve(1),
    energyCurve: curve(1),
    lowCurve: curve(0.9),
    midCurve: curve(0.7),
    highCurve: curve(0.6),
    sections: PARTS,
    drops: [DROP],
    dropInfo: [{ t: DROP, strength: 0.9, why: 'made up' }],
    mood: { arousal: 0.6, valence: 0.5, brightness: 0.5, density: 0.5, lowEnd: 0.5, dynamics: 0.7 },
    tags: [],
    suggestedPresets: [],
    summary: `a made-up song at ${BPM} bpm: a quiet intro, a verse, a build, a drop, a break and an outro.`,
  };
}

/** the same numbers the engine would hear, from a formula of the time */
class MadeUpSong implements Ears {
  private f = emptyFrame();
  start() {
    this.f = emptyFrame();
  }
  advanceTo(t: number): AudioFrame {
    const f = this.f;
    const prev = f.time;
    const p = partAt(t);
    const drums = p.label === 'verse' || p.label === 'drop' || p.label === 'outro';
    const e = p.label === 'build' ? p.energy + (0.2 * (t - p.start)) / (p.end - p.start) : p.energy;
    f.playing = true;
    f.time = t;
    f.duration = LENGTH;
    f.bpm = BPM;
    f.beatCount = Math.floor(t / BEAT);
    f.beatPhase = t / BEAT - f.beatCount;
    f.beat = Math.floor(prev / BEAT) !== f.beatCount;
    f.kick = drums ? Math.exp(-since(t, 1) * 7) * (0.5 + 0.5 * e) : 0;
    f.snare = p.label === 'build' ? Math.exp(-since(t, 0.5) * 9) * e : drums ? Math.exp(-since(t, 2, 1) * 9) * (0.5 + 0.5 * e) : 0;
    f.hat = drums ? Math.exp(-since(t, 0.5, 0.25) * 16) * (0.3 + 0.6 * e) : 0;
    f.kickHit = f.onset = drums && f.beat;
    f.energy = e;
    f.sub = Math.min(1, 0.1 + 0.5 * e * (0.5 + 0.5 * f.kick));
    f.bass = Math.min(1, 0.12 + 0.45 * e + 0.35 * f.kick);
    f.lowMid = 0.15 + 0.35 * e;
    f.mid = 0.12 + 0.4 * e + 0.1 * Math.sin(t * 2.1);
    f.highMid = Math.min(1, 0.08 + 0.35 * e + 0.3 * f.snare);
    f.air = Math.min(1, 0.05 + 0.3 * e + 0.4 * f.hat);
    f.level = Math.min(1, 0.1 + 0.65 * e + 0.15 * f.kick);
    f.brightness = 0.3 + 0.35 * e;
    f.flux = Math.min(1, 0.1 + 0.6 * Math.max(f.kick, f.snare));
    f.build = p.label === 'build' ? (t - p.start) / (p.end - p.start) : 0;
    f.drop = t >= DROP && t < DROP + 5 ? Math.exp(-(t - DROP) * 1.2) : 0;
    f.sway = Math.sin((t / (BEAT * 4)) * Math.PI * 2);
    for (let i = 0; i < f.spectrum.length; i++) {
      const x = i / (f.spectrum.length - 1);
      const v = (0.25 + 0.6 * e) * (1 - x) ** 1.4 * (0.6 + 0.4 * Math.sin(i * 1.7 + t * 3)) + 0.6 * f.kick * Math.exp(-x * x * 250) + 0.5 * f.hat * Math.max(0, x - 0.7);
      f.spectrum[i] = Math.min(1, Math.max(0, v));
    }
    for (let i = 0; i < f.waveform.length; i++) f.waveform[i] = f.level * (0.6 * Math.sin(i * 0.05 + t * 9) + 0.25 * Math.sin(i * 0.21 + t * 31));
    for (const l of LAYERS) f.layers[l.id] = f[l.id];
    return f;
  }
}
