/// <reference lib="webworker" />
/**
 * Hears a song as letters: for every 20 ms how likely each letter of the alphabet is, and puts known words onto them
 * (ctc.ts). The model is HuBERT large fine-tuned on English speech (a CTC letter model), run on this computer through
 * transformers.js: the audio never leaves it. It downloads once (~197 MB) and the browser keeps it.
 *
 * The song is heard twice: as it is, and with the middle of the stereo picture (where a lead voice sits) brought
 * forward. That finds more words, and where the two disagree nobody has to be told a time is certain.
 *
 * in:  { type: 'hear', id, left, right: Float32Array (16 kHz) } · { type: 'time', id, ems, lines, starts } · { type: 'cancel', id }
 * out: { id, type: 'download', frac } · { id, type: 'listening', frac } · { id, type: 'done', ems | lines }
 *      · { id, type: 'cancelled' } · { id, type: 'error', message }
 */
import { AutoModelForCTC, env, Tensor } from '@huggingface/transformers';
import { timeLines, VOCAB } from './ctc';
import { FFT, hann } from './dsp';

const MODEL = 'Xenova/hubert-large-ls960-ft';
/** (this very copy, whatever is uploaded there later) */
const REVISION = '51ae75ea609cbcf2e9e6d3af4abac7a102f28656';
const RATE = 16000;
/** samples from one answer of the model to the next */
const HOP = 320;
/** seconds heard at a time, and how much of what is beside them is heard along with them */
const WIN = 20;
const SIDE = 2;

env.allowLocalModels = false;

type Model = (x: { input_values: Tensor }) => Promise<{ logits: Tensor }>;
let model: Promise<Model> | null = null;
type Msg = { type: 'hear'; id: number; left: Float32Array; right: Float32Array } | { type: 'time'; id: number; ems: Float32Array[]; lines: string[][]; starts: number[] } | { type: 'cancel'; id: number };
const cancelled = new Set<number>();
class Cancelled extends Error {}
/** let a waiting cancel message in, then stop if it was for this job */
async function checkpoint(id: number) {
  await new Promise((r) => setTimeout(r, 0));
  if (cancelled.has(id)) throw new Cancelled();
}

function load(say: (frac: number) => void): Promise<Model> {
  return (model ??= (async () => {
    const files = new Map<string, { loaded: number; total: number }>();
    const progress_callback = (p: { status: string; file?: string; loaded?: number; total?: number }) => {
      if (p.status !== 'progress' || !p.file) return;
      files.set(p.file, { loaded: p.loaded ?? 0, total: p.total ?? 0 });
      const all = [...files.values()];
      const t = all.reduce((s, f) => s + f.total, 0);
      if (t) say(all.reduce((s, f) => s + f.loaded, 0) / t);
    };
    // (on the graphics card only, see canHearLetters)
    return (await AutoModelForCTC.from_pretrained(MODEL, { revision: REVISION, device: 'webgpu', dtype: 'q4f16', progress_callback } as Parameters<typeof AutoModelForCTC.from_pretrained>[1])) as unknown as Model;
  })().catch((e) => {
    // (no network the first time: the next song tries again)
    model = null;
    throw e;
  }));
}

/** the sound with what is the same on both sides brought forward; null when both sides are the same anyway */
function middle(l: Float32Array, r: Float32Array): Float32Array | null {
  let side = 0;
  let mid = 0;
  for (let i = 0; i < l.length; i += 7) {
    side += (l[i] - r[i]) ** 2;
    mid += (l[i] + r[i]) ** 2;
  }
  if (side < mid * 1e-4) return null;
  const N = 1024;
  const step = N / 4;
  const win = hann(N);
  const fft = new FFT(N);
  const out = new Float32Array(l.length);
  const sum = new Float32Array(l.length);
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  for (let at = -N + step; at < l.length; at += step) {
    // both sides in one go: the left one as the real part, the right one as the imaginary
    for (let k = 0; k < N; k++) {
      const q = at + k;
      const inside = q >= 0 && q < l.length;
      fft.re[k] = inside ? l[q] * win[k] : 0;
      fft.im[k] = inside ? r[q] * win[k] : 0;
    }
    fft.run();
    for (let k = 0; k < N; k++) {
      const j = (N - k) % N;
      const lr = (fft.re[k] + fft.re[j]) / 2;
      const li = (fft.im[k] - fft.im[j]) / 2;
      const rr = (fft.im[k] + fft.im[j]) / 2;
      const ri = (fft.re[j] - fft.re[k]) / 2;
      // 1 where both sides have the same at the same time, 0 where only one has it or they are opposed
      const same = Math.max(0, (2 * (lr * rr + li * ri)) / (lr * lr + li * li + rr * rr + ri * ri + 1e-12));
      const g = (0.3 + 0.7 * same ** 4) / 2;
      re[k] = g * (lr + rr);
      im[k] = g * (li + ri);
    }
    // back again: the same transform on the mirrored values
    for (let k = 0; k < N; k++) {
      fft.re[k] = re[k];
      fft.im[k] = -im[k];
    }
    fft.run();
    for (let k = 0; k < N; k++) {
      const q = at + k;
      if (q < 0 || q >= l.length) continue;
      out[q] += (fft.re[k] / N) * win[k];
      sum[q] += win[k] * win[k];
    }
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum[i] + 1e-6;
  return out;
}

/** log probabilities, frames × VOCAB; heard in windows that overlap, of which only the middles are kept. `off`: where the first one begins */
async function letters(run: Model, audio: Float32Array, id: number, off: number, say: (frac: number) => void): Promise<Float32Array> {
  const frames = Math.floor(audio.length / HOP);
  const em = new Float32Array(frames * VOCAB);
  const per = (WIN * RATE) / HOP;
  for (let s = 0; s < frames; ) {
    const to = Math.min(frames, s === 0 && off ? off : s + per);
    const a = Math.max(0, s * HOP - SIDE * RATE);
    const x = audio.slice(a, Math.min(audio.length, to * HOP + SIDE * RATE));
    // as the model was trained: around zero, as loud as any other
    let mean = 0;
    for (let i = 0; i < x.length; i++) mean += x[i];
    mean /= x.length;
    let v = 0;
    for (let i = 0; i < x.length; i++) v += (x[i] - mean) ** 2;
    const sd = Math.sqrt(v / x.length + 1e-7);
    for (let i = 0; i < x.length; i++) x[i] = (x[i] - mean) / sd;
    const { logits } = await run({ input_values: new Tensor('float32', x, [1, x.length]) });
    await checkpoint(id);
    const got = logits.data as Float32Array;
    const n = logits.dims[1];
    const from = s - a / HOP;
    for (let k = 0; k < to - s; k++) {
      const q = Math.min(n - 1, from + k) * VOCAB;
      let top = -Infinity;
      for (let c = 0; c < VOCAB; c++) top = Math.max(top, got[q + c]);
      let sum = 0;
      for (let c = 0; c < VOCAB; c++) sum += Math.exp(got[q + c] - top);
      const base = top + Math.log(sum);
      for (let c = 0; c < VOCAB; c++) em[(s + k) * VOCAB + c] = got[q + c] - base;
    }
    s = to;
    say(s / frames);
  }
  return em;
}

let queue: Promise<void> = Promise.resolve();
self.onmessage = (e: MessageEvent<Msg>) => {
  const m = e.data;
  if (m.type === 'cancel') cancelled.add(m.id);
  else queue = queue.then(() => work(m));
};

async function work(m: Exclude<Msg, { type: 'cancel' }>) {
  const post = (x: Record<string, unknown>, move: Transferable[] = []) => (self as unknown as Worker).postMessage({ id: m.id, ...x }, move);
  try {
    if (m.type === 'time') return post({ type: 'done', lines: timeLines(m.ems, m.lines, m.starts) });
    await checkpoint(m.id);
    const run = await load((frac) => post({ type: 'download', frac }));
    await checkpoint(m.id);
    post({ type: 'listening', frac: 0 });
    const plain = m.left.map((x, i) => (x + m.right[i]) / 2);
    const one = await letters(run, plain, m.id, 0, (f) => post({ type: 'listening', frac: f / 2 }));
    // (one and the same sound on both sides, an old recording: heard again from other beginnings instead)
    const mid = middle(m.left, m.right);
    const two = await letters(run, mid ?? plain, m.id, mid ? 0 : (WIN * RATE) / HOP / 2, (f) => post({ type: 'listening', frac: 0.5 + f / 2 }));
    post({ type: 'done', ems: [one, two] }, [one.buffer, two.buffer]);
  } catch (err) {
    if (err instanceof Cancelled) post({ type: 'cancelled' });
    else post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  } finally {
    cancelled.delete(m.id);
  }
}
