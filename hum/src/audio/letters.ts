/**
 * When each word of known lyrics is sung, to a few hundredths of a second: the song is heard letter by letter
 * (letters.worker.ts) and the words are put onto the letters (ctc.ts). It can't say whether they are the right words,
 * only where they fit best and how well: that is the listener's part (align.ts, check.ts).
 *
 * The model knows English letters. Other languages in the same alphabet are spelled without their accents and do less
 * well, which their confidence shows; other alphabets it can't hear at all, and they are timed as before.
 */
import type { LyricLine } from '../core/types';
import { ListenCancelled, onStop, type ListenProgress } from './align';
import { latin, spell, timeLines, type LineTime } from './ctc';

export type Letters = Float32Array[];

let worker: Worker | null = null;
let nextId = 1;
type Answer = { id: number; type: string; frac: number; message: string; ems: Letters; lines: LineTime[] };
const jobs = new Map<number, { got: (m: Answer) => void; no: (e: Error) => void; say: (p: ListenProgress) => void }>();

function getWorker(): Worker {
  if (worker) return worker;
  const w = new Worker(new URL('./letters.worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = (e: MessageEvent<Answer>) => {
    const m = e.data;
    const j = jobs.get(m.id);
    if (!j) return;
    if (m.type === 'download' || m.type === 'listening') j.say({ stage: m.type, frac: m.frac });
    else if (m.type === 'done') j.got(m);
    else j.no(m.type === 'cancelled' ? new ListenCancelled() : new Error(m.message));
  };
  w.onerror = (e) => {
    for (const j of jobs.values()) j.no(new Error(e.message || 'The letter model failed to start'));
    jobs.clear();
    w.terminate();
    if (worker === w) worker = null;
  };
  return (worker = w);
}

async function ask(m: Record<string, unknown>, move: Transferable[] = [], say: (p: ListenProgress) => void = () => {}): Promise<Answer> {
  const id = nextId++;
  const w = getWorker();
  let off = () => {};
  try {
    return await new Promise<Answer>((got, no) => {
      jobs.set(id, { got, no, say });
      off = onStop(() => {
        w.postMessage({ type: 'cancel', id });
        no(new ListenCancelled());
      });
      w.postMessage({ ...m, id }, move);
    });
  } finally {
    off();
    jobs.delete(id);
  }
}

/**
 * Can this computer run the letter model? Only on a graphics card with half-precision numbers (WebGPU, shader-f16):
 * there a song takes seconds. Without one, a two-minute song was not done after five minutes, and the smaller model
 * that would be quick enough put only 42 words in 100 within 0.1 s, which is no better than going without.
 */
export async function canHearLetters(): Promise<boolean> {
  if (typeof Worker === 'undefined' || typeof navigator === 'undefined') return false;
  type Gpu = { requestAdapter(): Promise<{ features: ReadonlySet<string> } | null> };
  const gpu = (navigator as Navigator & { gpu?: Gpu }).gpu;
  return !!(await gpu?.requestAdapter().catch(() => null))?.features.has('shader-f16');
}

/** what was heard in a song, for as long as its sound is kept */
const known = new WeakMap<AudioBuffer, Letters>();

/** the song, heard letter by letter: about 15 s for one of three minutes on a computer with a graphics card */
export async function hearLetters(buf: AudioBuffer, onProgress: (p: ListenProgress) => void = () => {}): Promise<Letters> {
  const had = known.get(buf);
  if (had) return had;
  const rate = 16000;
  const ctx = new OfflineAudioContext(2, Math.ceil(buf.duration * rate), rate);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.start();
  const out = await ctx.startRendering();
  const [left, right] = [out.getChannelData(0).slice(), out.getChannelData(1).slice()];
  const { ems } = await ask({ type: 'hear', left, right }, [left.buffer, right.buffer], onProgress);
  known.set(buf, ems);
  return ems;
}

/** is there anything in these lines that the letter model can hear? (a song that is half Japanese: no) */
export const spellable = (lines: Pick<LyricLine, 'text'>[]) => latin(lines.map((l) => l.text).join(' ')) >= 0.9;

/** each line's words where they are sung. `lines` say about when that is */
export async function timeByLetters(ems: Letters, lines: LyricLine[]): Promise<LineTime[]> {
  const words = lines.map((l) => l.text.split(/\s+/).filter(Boolean).map(spell));
  const starts = lines.map((l) => l.t);
  if (typeof Worker === 'undefined') return timeLines(ems, words, starts);
  return (await ask({ type: 'time', ems, lines: words, starts })).lines;
}
