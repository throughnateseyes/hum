/**
 * The scene behind the start screen: one of Hum's own looks, live, chosen by the time of day, playing
 * quietly to nothing. It wakes up when a song is on its way: a pointer on "Choose a song" or a file held
 * over the page brings the light up, and while Hum listens to the song it comes up with the progress
 * (ui/Loading.tsx), so the picture is lit by the time the video starts.
 *
 * There is no song to follow yet, so this makes the AudioFrame the scene follows (startFrame): very soft
 * and slow at rest, full and warm awake, with a gentle beat and one "drop" as it wakes. Stage uses it
 * only when nothing is playing and there's no song, or one is still being read (startPlaying). It never
 * reaches a render.
 */
import { emptyFrame } from '../audio/engine';
import type { AudioFrame, LayerId, ParamValues } from '../core/types';
import { PRESETS } from '../presets';
import { getScene } from '../scenes';
import type { StudioState } from './store';

/** the look for each part of the day, from its hour on; the nights take turns */
const DAY: { from: number; looks: string[] }[] = [
  { from: 5, looks: ['canopy'] },
  { from: 11, looks: ['golden-avenue-dusk'] },
  { from: 17, looks: ['above-the-clouds'] },
  { from: 20, looks: ['night-windows-blue-hour', 'rain-window'] },
];

export function startLook(now = new Date()) {
  const h = now.getHours();
  // before the morning starts it is still last night
  const slot = [...DAY].reverse().find((d) => h >= d.from) ?? DAY[DAY.length - 1];
  // one night runs over midnight: count it by the evening it began on
  const night = Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000 - 5 * 3_600_000) / 86_400_000);
  const id = slot.looks[night % slot.looks.length];
  const p = PRESETS.find((x) => x.id === id);
  return p && getScene(p.sceneId) ? p : undefined;
}

/** true while the picture has no sound of its own to follow: before a song, and while one is being read */
export function startPlaying(s: StudioState, playing: boolean): boolean {
  if (playing) return false;
  return !s.track || (s.track.source !== 'mic' && (s.analyzing || !!s.startup));
}

/** people who asked for less motion get the scene as a picture (Stage stops drawing it once it's settled) */
export const stillScene = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ── how awake it is ── */

let want = 0;
let awake = 0;
/** when the picture last had a reason to change (for the still version) */
let stirred = 0;

/** 0 asleep .. 1 fully awake; the scene eases there */
export function wakeScene(v: number) {
  const x = Math.min(1, Math.max(0, v));
  if (Math.abs(x - want) > 0.01) stirred = performance.now();
  want = x;
}
export const lastStirred = () => stirred;

/**
 * Most of the looks light up from the sound alone. The leaves don't (their light is the sky, whatever
 * the music does), so for them waking is the sun coming out: at rest a cloudy, softer morning, awake
 * a clear one with the light streaming through. Null for a look that needs no help.
 */
export function startSun(sceneId: string | null | undefined): { params: ParamValues; sky: number; sun: number } | null {
  if (sceneId !== 'canopy') return null;
  const w = awake;
  return {
    params: { clouds: 0.72 - 0.37 * w, rays: 0.3 + 1.7 * w, flare: 0.3 + 1.5 * w },
    sky: 0.84 + 0.16 * w,
    sun: 0.62 + 0.48 * w,
  };
}

/* ── the sound it follows ── */

const frame = emptyFrame();
const LAYERS = ['level', 'sub', 'bass', 'lowMid', 'mid', 'highMid', 'air', 'kick', 'snare', 'hat', 'energy', 'brightness', 'flux', 'beatPhase', 'build', 'drop', 'sway'] as const satisfies readonly LayerId[];
/** a slow walking beat: the scene nods rather than jumps */
const BPM = 76;
const BEAT = 60 / BPM;
let t = 0;
let drop = 0;
let armed = true;

/** the next moment of the start scene, `dt` seconds on */
export function startFrame(dt: number): AudioFrame {
  const prev = t;
  t += dt;
  awake += (want - awake) * (1 - Math.exp(-dt * (want > awake ? 1.9 : 0.8)));
  const w = awake;
  // it opens up once on its way awake; sleeping again gets it ready for the next time
  if (armed && w > 0.4) {
    armed = false;
    drop = 1;
  } else drop *= Math.exp(-dt * 0.9);
  if (w < 0.12) armed = true;

  const beats = t / BEAT;
  const phase = beats - Math.floor(beats);
  const beat = Math.floor(prev / BEAT) !== Math.floor(beats);
  const second = Math.floor(beats) % 2 === 1;
  const half = Math.floor((prev / BEAT) * 2) !== Math.floor(beats * 2);
  const kick = Math.exp(-phase * BEAT * 5) * 0.55 * w;
  const snare = second ? Math.exp(-phase * BEAT * 7) * 0.45 * w : 0;
  const hat = Math.exp(-((beats * 2) % 1) * (BEAT / 2) * 12) * (0.12 + 0.4 * w);
  // two slow swells that never line up, so the quiet scene breathes
  const swell = 0.5 + 0.3 * Math.sin(t * 0.43) + 0.2 * Math.sin(t * 0.27 + 1.3);

  const f = frame;
  f.playing = true;
  f.time = t;
  f.duration = 0;
  f.bpm = BPM;
  f.beatPhase = phase;
  f.beatCount = Math.floor(beats);
  f.beat = beat;
  f.kickHit = beat && w > 0.3;
  f.snareHit = beat && second && w > 0.3;
  f.hatHit = half && w > 0.15;
  f.onset = f.kickHit || f.snareHit;
  f.kick = kick;
  f.snare = snare;
  f.hat = hat;
  f.energy = 0.15 + 0.03 * swell + 0.7 * w;
  f.sub = 0.06 + 0.3 * w + 0.35 * kick;
  f.bass = 0.14 + 0.08 * swell + 0.3 * w + 0.3 * kick;
  f.lowMid = 0.16 + 0.12 * swell + 0.25 * w;
  f.mid = 0.12 + 0.14 * swell + 0.3 * w;
  f.highMid = 0.1 + 0.05 * swell + 0.25 * w + 0.2 * snare;
  f.air = 0.06 + 0.2 * w + 0.3 * hat;
  f.level = 0.18 + 0.05 * swell + 0.45 * w;
  f.brightness = 0.32 + 0.3 * w;
  f.flux = 0.08 + 0.4 * Math.max(kick, snare);
  f.build = 0;
  f.drop = drop > 0.01 ? drop : 0;
  f.sway = Math.sin((beats / 4) * Math.PI * 2);
  for (let i = 0; i < f.spectrum.length; i++) {
    const x = i / (f.spectrum.length - 1);
    const ripple = 0.6 + 0.4 * Math.sin(i * 0.41 + t * 1.1) * Math.sin(i * 0.13 - t * 0.7);
    f.spectrum[i] = Math.min(1, (0.22 + 0.5 * w) * (1 - x) ** 1.3 * ripple + kick * Math.exp(-(x * x) / 0.004));
  }
  for (let i = 0; i < f.waveform.length; i++) {
    const x = i / f.waveform.length;
    f.waveform[i] = (Math.sin(x * 18 + t * 5) * 0.6 + Math.sin(x * 41 - t * 7) * 0.25) * f.level;
  }
  for (const k of LAYERS) f.layers[k] = f[k];
  return f;
}
