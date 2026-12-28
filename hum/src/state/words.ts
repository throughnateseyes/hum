/**
 * Are the words of this song known to be right and in time? Everything that writes them into a picture rests on it, so
 * it is settled before anything dear is drawn: checked against the sound (audio/hear.ts), by a person's ear where that
 * is unsure (ui/words), and then locked. The lock holds for exactly these words at these times: change either and it
 * is open again.
 *
 *   wordsReady()          → { by: 'auto' | 'person' | 'none' } or null
 *   await readyWords(sig) → the same, once it is so: at once when it is, after listening when that is enough, and
 *                           otherwise when the person has been through the places that are left
 */
import { create } from 'zustand';
import type { LyricLine, Lyrics } from '../core/types';
import { ListenCancelled } from '../audio/align';
import { ROUGHLY, type WordCheck } from '../audio/check';
import type { Timed } from '../audio/hear';
import { layOut } from '../audio/place';
import { useStudio } from './store';
import { canSyncLyrics, saveLyrics, songBuffer, timeSong } from './tracks';

/** who says so. 'none': there are no words to be wrong */
export type SureBy = 'auto' | 'person' | 'none';

export interface WordsLock {
  /** the words and times it holds for */
  print: string;
  by: 'auto' | 'person';
}

interface Kept {
  at: number;
  by?: 'auto' | 'person';
  check?: WordCheck;
  settled?: number[];
  /** gaps a person has listened to, by their time */
  heardGaps?: number[];
  /** the word times are Hum's, not people's */
  made?: boolean;
}

interface WordsState {
  /** 'none' no lyrics with lines · 'unchecked' · 'checking' · 'ask' a person has to listen · 'ready' */
  phase: 'none' | 'unchecked' | 'checking' | 'ask' | 'ready';
  by: SureBy | null;
  check: WordCheck | null;
  /** lines a person has listened to and left right */
  settled: number[];
  heardGaps: number[];
  /** how far the listening is, 0…1 */
  frac: number;
  /** why it couldn't be checked, when it couldn't */
  trouble: string;
  /** something waits for the words (a drawing that is to begin) */
  wanted: boolean;
}

const EMPTY: WordsState = { phase: 'none', by: null, check: null, settled: [], heardGaps: [], frac: 0, trouble: '', wanted: false };
export const useWords = create<WordsState>(() => EMPTY);

/* ───────── what it holds for ───────── */

/** a short print of the words and their times (to a hundredth of a second) */
export function printOf(l: Pick<Lyrics, 'lines'>, duration: number): string {
  const s = `${Math.round(duration)}|${l.lines.map((x) => `${x.text.replace(/\s+/g, ' ').trim()}@${Math.round(x.t * 100)}:${(x.words ?? []).map((w) => Math.round(w.t * 100)).join(',')}`).join('|')}`;
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

const KEY = 'hum.words';
const MOST = 30;

function readKept(): Record<string, Kept> {
  try {
    const j: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return j && typeof j === 'object' ? (j as Record<string, Kept>) : {};
  } catch {
    return {};
  }
}

function writeKept(print: string, k: Kept, drop?: string) {
  try {
    const all = readKept();
    if (drop) delete all[drop];
    all[print] = k;
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, MOST))));
  } catch {
    /* full or not allowed: it is checked again next time */
  }
}

const lengthNow = () => songBuffer()?.duration ?? useStudio.getState().analysis?.duration ?? 0;
const printNow = () => {
  const l = useStudio.getState().lyrics;
  return l?.lines.length ? printOf(l, lengthNow()) : '';
};

/** the word times in these lyrics came from listening, not from people (tracks.ts asks before it trusts them) */
export const madeByHum = (l: Lyrics, duration: number) => !!readKept()[printOf(l, duration)]?.made;

/**
 * Why the times of these words are only good to some tenths of a second, or null where they are exact, set by people, or
 * nothing is known. `before`: they were checked by a Hum that couldn't hear letters yet.
 */
export function timedRoughly(): { say: string; before: boolean } | null {
  const l = useStudio.getState().lyrics;
  const { check, by } = useWords.getState();
  if (!l?.lines.length || !check || by === 'person' || !madeByHum(l, lengthNow())) return null;
  if (!check.timing) return { say: 'These words were timed before Hum could hear single letters, so some can be half a second off or more. To have them timed exactly, check them again.', before: true };
  return check.timing === 'letters' ? null : { say: ROUGHLY[check.timing], before: false };
}

/* ───────── what the rest of Hum asks ───────── */

/** are the words checked, and by whom? null: not yet */
export function wordsReady(): { by: SureBy } | null {
  const s = useStudio.getState();
  if (s.lyricsStatus === 'searching' || s.lyricsSync) return null;
  if (!s.lyrics || s.lyrics.instrumental || !(s.lyrics.lines.length || s.lyrics.plain?.trim())) return { by: 'none' };
  const by = readKept()[printNow()]?.by;
  const w = useWords.getState();
  if (by) return { by };
  // (storage that can't be written to: what this page knows is enough)
  return w.phase === 'ready' && w.by && printNow() === seen ? { by: w.by } : null;
}

/** the lock as a project file keeps it, so it holds on another computer too */
export function wordsLock(): WordsLock | null {
  const r = wordsReady();
  return r && r.by !== 'none' ? { print: printNow(), by: r.by } : null;
}

/** a lock read from a project file: taken only for the very words it was made for */
export function bringLock(v: unknown) {
  const k = v as WordsLock | null;
  if (!k || typeof k !== 'object' || (k.by !== 'auto' && k.by !== 'person') || k.print !== printNow() || !k.print) return;
  if (!readKept()[k.print]?.by) writeKept(k.print, { ...readKept()[k.print], at: Date.now(), by: k.by });
  adopt();
}

/** resolves once `ok` holds */
function until(ok: () => boolean, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const offs: (() => void)[] = [];
    const end = (f: () => void) => {
      offs.forEach((x) => x());
      f();
    };
    const look = () => ok() && end(resolve);
    const stop = () => end(() => reject(signal?.reason ?? new DOMException('Stopped', 'AbortError')));
    if (signal?.aborted) return stop();
    signal?.addEventListener('abort', stop, { once: true });
    offs.push(useStudio.subscribe(look), useWords.subscribe(look), () => signal?.removeEventListener('abort', stop));
    look();
  });
}

/**
 * Wait until the words can be relied on. Listens first where that hasn't been done; opens the sing-along when a person
 * is needed (`ask: false`: goes on without them, and says 'unsure'). Rejects when `signal` is aborted.
 */
export async function readyWords(signal?: AbortSignal, opts: { ask?: boolean } = {}): Promise<{ by: SureBy | 'unsure' }> {
  const quiet = () => useStudio.getState().lyricsStatus !== 'searching' && !useStudio.getState().lyricsSync;
  useWords.setState({ wanted: true });
  try {
    await until(quiet, signal);
    for (;;) {
      const now = wordsReady();
      if (now) return now;
      if (useWords.getState().phase !== 'ask') await checkWords();
      signal?.throwIfAborted();
      const done = wordsReady();
      if (done) return done;
      if (opts.ask === false) return { by: 'unsure' };
      await openWordCheck();
      // other lyrics may be picked meanwhile: those are looked at from the start
      const l = useStudio.getState().lyrics;
      await until(() => quiet() && (!!wordsReady() || (useStudio.getState().lyrics !== l && useWords.getState().phase !== 'ask')), signal);
    }
  } finally {
    useWords.setState({ wanted: false });
  }
}

/** the sing-along, over whatever is on screen; it brings its own place in the page */
export async function openWordCheck() {
  (await import('../ui/words/open')).openSheet();
}

/* ───────── listening ───────── */

/** the lyrics this state speaks of */
let seen = '';
let ours = false;

/** put lyrics on without taking it for somebody else's change */
function put(l: Lyrics) {
  ours = true;
  useStudio.getState().set({ lyrics: l, lyricsStatus: 'found' });
  ours = false;
  seen = printNow();
}

function keep(patch: Partial<Kept> = {}, drop?: string) {
  const w = useWords.getState();
  const was = readKept()[drop ?? seen];
  writeKept(seen, { at: Date.now(), made: was?.made, ...(w.check ? { check: w.check } : {}), settled: w.settled, heardGaps: w.heardGaps, ...(w.phase === 'ready' && (w.by === 'auto' || w.by === 'person') ? { by: w.by } : {}), ...patch }, drop !== seen ? drop : undefined);
}

/** what listening found out about these lyrics (tracks.ts, when it times them on its own) */
export function noteTimed(l: Lyrics, r: Timed, duration: number) {
  const good = r.check.verdict === 'good';
  writeKept(printOf(l, duration), { at: Date.now(), made: r.made, check: r.check, ...(good ? { by: 'auto' as const } : {}) });
}

/** listen to the song and check its words now */
export async function checkWords(): Promise<void> {
  const l = useStudio.getState().lyrics;
  const buf = songBuffer();
  if (!l || !buf || useWords.getState().phase === 'checking') return;
  if (!canSyncLyrics() || typeof Worker === 'undefined') return void useWords.setState({ phase: 'ask', trouble: 'Hum can’t listen to this one by itself.' });
  seen = printNow();
  const was = useWords.getState().settled;
  useWords.setState({ phase: 'checking', frac: 0, trouble: '' });
  try {
    const r = await timeSong(buf, l, { settled: new Set(was), onProgress: (p) => useWords.setState({ frac: p.stage === 'listening' ? p.frac : Math.max(useWords.getState().frac, p.frac * 0.05) }) });
    // other lyrics, or another song, while it listened
    if (useStudio.getState().lyrics !== l || songBuffer() !== buf) return adopt();
    const drop = seen;
    put(r.lyrics.lines.length ? r.lyrics : l);
    useWords.setState({ phase: r.check.verdict === 'good' ? 'ready' : 'ask', by: r.check.verdict === 'good' ? 'auto' : null, check: r.check, frac: 1 });
    keep({ made: r.made }, drop);
    saveLyrics(l.source !== 'pasted');
  } catch (e) {
    if (useStudio.getState().lyrics !== l) return adopt();
    if (!(e instanceof ListenCancelled)) console.warn('[hum] the words could not be checked', e);
    useWords.setState(e instanceof ListenCancelled ? { phase: 'unchecked' } : { phase: 'ask', trouble: 'Hum couldn’t listen to this song.' });
  }
}

/** the lyrics changed under it: what is known of these? */
function adopt() {
  const l = useStudio.getState().lyrics;
  seen = printNow();
  const wanted = useWords.getState().wanted;
  if (!l || !(l.lines.length || l.plain?.trim())) return useWords.setState({ ...EMPTY, wanted });
  const k = readKept()[seen];
  useWords.setState({ ...EMPTY, wanted, phase: k?.by ? 'ready' : k?.check ? 'ask' : 'unchecked', by: k?.by ?? null, check: k?.check ?? null, settled: k?.settled ?? [], heardGaps: k?.heardGaps ?? [] });
}
useStudio.subscribe((s, p) => {
  if (s.lyrics !== p.lyrics && !ours) adopt();
});

/* ───────── what a person does ───────── */

/** a place to listen to: a line, or singing that has none */
export type Place = { line: number } | { gap: { t: number; end: number } };

/** the places still to listen to, in the order of the song */
export function placesLeft(w: WordsState = useWords.getState(), lines: LyricLine[] = useStudio.getState().lyrics?.lines ?? []): Place[] {
  if (!w.check || w.phase === 'ready') return [];
  const out: (Place & { t: number })[] = w.check.unsure.filter((i) => !w.settled.includes(i) && lines[i]).map((i) => ({ line: i, t: lines[i].t }));
  for (const gap of w.check.extra) if (!w.heardGaps.includes(gap.t)) out.push({ gap, t: gap.t });
  return out.sort((a, b) => a.t - b.t);
}

/** for a folded header: what is left to do about the words, or '' */
export const useWordsLeft = () =>
  useWords((w) => {
    const n = placesLeft(w).length;
    return w.phase !== 'ask' ? '' : n ? `${n} to listen to` : 'To check';
  });

function change(lines: LyricLine[]) {
  const l = useStudio.getState().lyrics;
  if (!l) return;
  const drop = seen;
  put({ ...l, lines, plain: lines.map((x) => x.text).join('\n') });
  // what was locked no longer holds
  if (useWords.getState().phase === 'ready') useWords.setState({ phase: 'ask', by: null });
  keep({}, drop);
}

const rounded = (t: number) => Math.round(Math.max(0, t) * 100) / 100;
const wordsOf = (l: LyricLine) => {
  const ws = l.text.split(/\s+/).filter(Boolean);
  return layOut(l, ws).map((w, i) => ({ ...w, text: ws[i] }));
};

/** a line from its words: it begins with the first and lasts as long as the last */
function lineOf(l: LyricLine, words: { t: number; end: number; text: string }[]): LyricLine {
  const last = words[words.length - 1];
  return { ...l, t: words[0].t, end: Math.max(last.end, last.t + 0.2), text: words.map((w) => w.text).join(' '), words };
}

/**
 * This word starts now. The words after it in the line come along (so tapping only the first moves the line, and
 * tapping each one sets each one); the ones before it give way.
 */
export function setWord(line: number, word: number, t: number, along = true) {
  const lines = useStudio.getState().lyrics?.lines;
  if (!lines?.[line]) return;
  const words = wordsOf(lines[line]);
  if (!words[word]) return;
  const d = rounded(t) - words[word].t;
  const out = words.map((w, i) => (i === word || (along && i > word) ? { ...w, t: rounded(w.t + d), end: rounded(w.end + d) } : w));
  for (let i = word - 1; i >= 0; i--) if (out[i].t > out[i + 1].t - 0.05) out[i] = { ...out[i], t: rounded(out[i + 1].t - 0.05) };
  for (let i = word + 1; i < out.length; i++) if (out[i].t < out[i - 1].t + 0.05) out[i] = { ...out[i], t: rounded(out[i - 1].t + 0.05) };
  for (let i = 0; i < out.length; i++) out[i] = { ...out[i], end: rounded(Math.max(out[i].t + 0.05, i + 1 < out.length ? Math.min(out[i].end, out[i + 1].t) : out[i].end)) };
  change(lines.map((l, i) => (i === line ? lineOf(l, out) : l)));
}

/** another word (or several, or none) in place of this one, over the same time */
export function sayWord(line: number, word: number, text: string) {
  const lines = useStudio.getState().lyrics?.lines;
  if (!lines?.[line]) return;
  const words = wordsOf(lines[line]);
  const was = words[word];
  const say = text.replace(/\s+/g, ' ').trim();
  if (!was || say === was.text || (!say && words.length === 1)) return;
  const parts = say ? say.split(' ') : [];
  const step = (was.end - was.t) / Math.max(1, parts.length);
  words.splice(word, 1, ...parts.map((x, i) => ({ text: x, t: rounded(was.t + i * step), end: rounded(was.t + (i + 1) * step) })));
  change(lines.map((l, i) => (i === line ? lineOf(l, words) : l)));
}

const lockIfDone = () => {
  if (useWords.getState().check && !placesLeft().length) lockWords();
};

/**
 * This line sounds right. `moved` is how far it was moved to get there: the unsure lines after it, up to the next sure
 * one, were off by the same if nothing says otherwise, so they are moved along before they are heard.
 */
export function soundsRight(line: number, moved = 0) {
  const w = useWords.getState();
  const lines = useStudio.getState().lyrics?.lines ?? [];
  useWords.setState({ settled: [...new Set([...w.settled, line])] });
  if (w.check && Math.abs(moved) >= 0.1) {
    const along = new Set<number>();
    for (let i = line + 1; i < lines.length && w.check.unsure.includes(i) && !w.settled.includes(i); i++) {
      const off = w.check.lines[i]?.off;
      if (off !== null && off !== undefined && Math.abs(off) > 0.1 && Math.abs(off - moved) > 0.35) break;
      along.add(i);
    }
    if (along.size) change(lines.map((l, i) => (along.has(i) ? { ...l, t: rounded(l.t + moved), end: rounded(l.end + moved), words: l.words?.map((x) => ({ ...x, t: rounded(x.t + moved), end: rounded(x.end + moved) })) } : l)));
  }
  keep();
  lockIfDone();
}

/** the singing at a gap: a line for it, or nothing ('' : it is no line) */
export function fillGap(gap: { t: number; end: number }, text: string) {
  const w = useWords.getState();
  const say = text.replace(/\s+/g, ' ').trim();
  useWords.setState({ heardGaps: [...w.heardGaps, gap.t] });
  const lines = useStudio.getState().lyrics?.lines ?? [];
  if (say) {
    const fresh: LyricLine = { t: rounded(gap.t), end: rounded(gap.end), text: say };
    const line = lineOf(fresh, wordsOf(fresh));
    const at = lines.findIndex((l) => l.t > line.t);
    const i = at < 0 ? lines.length : at;
    // everything is counted from the front: what comes after it moves on by one
    const on = (k: number) => (k >= i ? k + 1 : k);
    const check = w.check && { ...w.check, unsure: w.check.unsure.map(on), lines: [...w.check.lines.slice(0, i), { sure: 1, off: 0, heard: 1 }, ...w.check.lines.slice(i)] };
    useWords.setState({ check, settled: [...w.settled.map(on), i] });
    change([...lines.slice(0, i), line, ...lines.slice(i)]);
  }
  keep();
  lockIfDone();
}

/** the person says they are right as they are */
export function lockWords(by: 'auto' | 'person' = 'person') {
  if (!useStudio.getState().lyrics?.lines.length) return;
  seen = printNow();
  useWords.setState({ phase: 'ready', by });
  keep({ by });
  saveLyrics();
}

adopt();
