/**
 * Where the voice starts its words, read from the sound itself: no model, no words, about a second for a
 * song. It is the second opinion on lyric timing. The listener (listen.worker.ts) says which word it heard
 * and roughly when; this says only that something voiced began here, but to within a few hundredths, and it
 * is wrong in other places than the listener is. One word is too little to judge by (drums and guitars begin
 * things too); thirty words that all sit on beginnings are not chance.
 */
import { FFT, hann } from './dsp';

/** one value every 10 ms */
export const HOP = 0.01;
const RATE = 16000;
const N = 1024;
const WIN = 640;
/** the bands of a voice, on the ear's scale: under them the bass and the kick, over them the hats */
const BANDS = 20;
const LO = 300;
const HI = 4000;
/** a beginning is a rise over this many steps */
const LAG = 3;

export interface Voice {
  /** how strongly something voiced begins at each step, against the few seconds around it (0 usual, 1 strong) */
  onset: Float32Array;
  /** how loud the voice's bands are at each step (log), for telling sung from silent */
  level: Float32Array;
  duration: number;
}

/** 16 kHz stereo */
async function small(buf: AudioBuffer): Promise<[Float32Array, Float32Array]> {
  const ctx = new OfflineAudioContext(2, Math.ceil(buf.duration * RATE), RATE);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.start();
  const out = await ctx.startRendering();
  return [out.getChannelData(0), out.getChannelData(1)];
}

/** the middle of the stereo picture (where a lead voice sits) in the voice's bands, and where it begins things */
export async function listenToVoice(buf: AudioBuffer): Promise<Voice> {
  const [l, r] = await small(buf);
  return voiceOf(l, r, buf.duration);
}

const breathe = () => new Promise((r) => setTimeout(r, 0));

export async function voiceOf(l: Float32Array, r: Float32Array, duration: number): Promise<Voice> {
  const hop = Math.round(RATE * HOP);
  const n = Math.floor(l.length / hop);
  const fft = new FFT(N);
  const win = hann(WIN);
  // triangles evenly spaced in mels
  const mel = (h: number) => 2595 * Math.log10(1 + h / 700);
  const edge = Array.from({ length: BANDS + 2 }, (_, i) => 700 * (10 ** ((mel(LO) + ((mel(HI) - mel(LO)) * i) / (BANDS + 1)) / 2595) - 1));
  const weight: [number, number, number][] = []; // band, bin, weight
  for (let b = 0; b < BANDS; b++)
    for (let k = 0; k < N / 2; k++) {
      const f = (k * RATE) / N;
      const w = Math.min((f - edge[b]) / (edge[b + 1] - edge[b]), (edge[b + 2] - f) / (edge[b + 2] - edge[b + 1]));
      if (w > 0) weight.push([b, k, w]);
    }
  const pow = new Float32Array(n * BANDS);
  let mean = 0;
  for (let i = 0; i < n; i++) {
    const at = i * hop - WIN / 2;
    fft.im.fill(0);
    fft.re.fill(0);
    for (let k = 0; k < WIN; k++) {
      const q = at + k;
      if (q >= 0 && q < l.length) fft.re[k] = (l[q] + r[q]) * 0.5 * win[k];
    }
    fft.run();
    for (const [b, k, w] of weight) pow[i * BANDS + b] += w * (fft.re[k] ** 2 + fft.im[k] ** 2);
    for (let b = 0; b < BANDS; b++) mean += pow[i * BANDS + b];
    if (i % 2000 === 1999) await breathe();
  }
  // a floor well under the song's own level, so silence has no beginnings in it
  const floor = (mean / Math.max(1, n * BANDS)) * 1e-3 + 1e-12;
  const level = new Float32Array(n);
  for (let i = 0; i < pow.length; i++) {
    pow[i] = Math.log(pow[i] + floor);
    level[(i / BANDS) | 0] += pow[i] / BANDS;
  }
  const rise = new Float32Array(n);
  for (let i = LAG; i < n; i++) {
    let s = 0;
    for (let b = 0; b < BANDS; b++) s += Math.max(0, pow[i * BANDS + b] - pow[(i - LAG) * BANDS + b]);
    rise[i] = s / BANDS;
  }
  return { onset: smooth(against(rise, 150), 2), level, duration };
}

/** each value against the mean and spread of the `w` steps either side of it */
function against(v: Float32Array, w: number): Float32Array {
  const n = v.length;
  const a = new Float64Array(n + 1);
  const b = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    a[i + 1] = a[i] + v[i];
    b[i + 1] = b[i] + v[i] * v[i];
  }
  return v.map((x, i) => {
    const p = Math.max(0, i - w);
    const q = Math.min(n, i + w + 1);
    const m = (a[q] - a[p]) / (q - p);
    return (x - m) / (Math.sqrt(Math.max(0, (b[q] - b[p]) / (q - p) - m * m)) + 0.02);
  });
}

function smooth(v: Float32Array, w: number): Float32Array {
  return v.map((_, i) => {
    let s = 0;
    let c = 0;
    for (let k = Math.max(0, i - w); k <= Math.min(v.length - 1, i + w); k++) {
      s += v[k];
      c++;
    }
    return s / c;
  });
}

/** the strength of a beginning at time t */
export function onsetAt(v: Voice, t: number): number {
  const x = t / HOP;
  const i = Math.floor(x);
  if (i < 0 || i + 1 >= v.onset.length) return 0;
  return v.onset[i] + (v.onset[i + 1] - v.onset[i]) * (x - i);
}

export interface Fit {
  /** move the words by this much and they sit on the most beginnings */
  by: number;
  /** how far that place stands out from the others tried, in their own spread (over 2.6 is hardly chance) */
  stands: number;
  /** and how far the place they are at now does */
  here: number;
  words: number;
}

/**
 * Slide word starts along the song and see where they sit on beginnings. A song is full of beginnings a beat
 * apart, so the wrong place a beat away scores too: only the best of a good many words means anything (measured:
 * all words of a song find the right place; six lines do in five of six; one line does not).
 */
export function fitToVoice(v: Voice, starts: number[], reach = 1.5, around = 0): Fit {
  const by: number[] = [];
  const score: number[] = [];
  for (let k = -Math.round(reach * 50); k <= Math.round(reach * 50); k++) {
    const o = around + k / 50;
    let s = 0;
    for (const t of starts) s += onsetAt(v, t + o);
    by.push(o);
    score.push(s / Math.max(1, starts.length));
  }
  const m = score.reduce((a, b) => a + b, 0) / score.length;
  const sd = Math.sqrt(score.reduce((a, b) => a + (b - m) ** 2, 0) / score.length) || 1;
  let best = 0;
  score.forEach((s, i) => s > score[best] && (best = i));
  const z = (i: number) => (score[i] - m) / sd;
  // where they are now, give or take what nobody would notice
  const mid = Math.round(-around * 50) + Math.round(reach * 50);
  let here = -9;
  for (let i = Math.max(0, mid - 2); i <= Math.min(score.length - 1, mid + 2); i++) here = Math.max(here, z(i));
  return { by: by[best], stands: z(best), here, words: starts.length };
}
