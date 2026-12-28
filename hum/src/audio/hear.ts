/**
 * From a song's sound and its lyrics to words that are known to be in time: listen, check, mend what is certain,
 * put each word where its letters are heard (letters.ts), listen again (slower) where something is left, and say what a person should still hear for themselves. Free, and
 * all of it on this computer. The app calls it (state/words.ts), and so can any page of the dev server, without the
 * app's screen:
 *
 *   const { hearFile } = await import('/src/audio/hear.ts');
 *   const { lyrics, check } = await hearFile(blob, { text, name: 'Artist - Title.mp3' });
 *
 * Without `text` the words are looked up (the file's own, then LRCLIB: only the artist, title and length are sent).
 */
import type { LyricLine, Lyrics } from '../core/types';
import { alignLyrics, ListenCancelled, listenForWords, listenStops, type HeardWord, type ListenProgress } from './align';
import { byLetters, judge, repaired, type CheckOptions, type Repair, type WordCheck } from './check';
import { findLyrics, parseLRC } from './lyrics';
import { canHearLetters, hearLetters, spellable, timeByLetters, type Letters } from './letters';
import { placeByLetters, placeWords, shiftByLetters } from './place';
import { readTags } from './tags';
import { listenToVoice, type Voice } from './voice';

export interface Timed {
  /** the lyrics, mended where that was certain */
  lyrics: Lyrics;
  check: WordCheck;
  /** everything heard: give it back the next time and nothing is listened to again */
  heard: HeardWord[];
  /** what was mended, in words */
  mended: string[];
  /** the word times are Hum's own (heard and placed), not people's */
  made: boolean;
  /** it was listened to a second time as well */
  twice: boolean;
}

export interface HearOptions {
  /** what was heard before in this very file */
  heard?: HeardWord[];
  /** listened to a second time already, so not again */
  twice?: boolean;
  language?: string;
  onProgress?: (p: ListenProgress) => void;
  /** lines a person has set: they stay where they are */
  settled?: ReadonlySet<number>;
  /** the word times in these lyrics were made by people, not spread or heard by Hum */
  worded?: boolean;
  /** the same for the line times */
  timed?: boolean;
  /** false: this device isn't up to the letter model (a phone), so the words are timed by the listener alone */
  letters?: boolean;
}

/** are most lines timed word by word? */
export const wordedLines = (lines: LyricLine[]) => lines.length > 0 && lines.filter((l) => l.words?.length).length / lines.length >= 0.8;

const SLOW = 0.85;
/** what is heard in the slowed song comes this much closer to where it is sung than the usual lag */
const SLOW_LAG = 0.03;

/**
 * Listen again to some stretches, slowed down (and so lower): the same listener hears words it missed, 57 in a hundred
 * instead of 49 on the song this was measured on, and 65 with both. It says nothing new about *when*.
 */
export async function hearMore(buf: AudioBuffer, spans: [number, number][], onProgress: (p: ListenProgress) => void = () => {}, language?: string): Promise<HeardWord[]> {
  const out: HeardWord[] = [];
  const total = spans.reduce((s, [a, b]) => s + b - a, 0);
  let done = 0;
  for (const [a, b] of spans) {
    const long = (b - a) / SLOW;
    const ctx = new OfflineAudioContext(1, Math.ceil(long * 16000), 16000);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = SLOW;
    src.connect(ctx.destination);
    src.start(0, a, b - a);
    const words = await listenForWords(await ctx.startRendering(), (p) => onProgress(p.stage === 'listening' ? { stage: 'listening', frac: (done + p.frac * (b - a)) / total } : p), language);
    done += b - a;
    for (const w of words) out.push({ ...w, t: a + w.t * SLOW + SLOW_LAG, end: a + w.end * SLOW + SLOW_LAG });
  }
  return out;
}

/** the stretches of the song that hold these lines, with room to hear them in */
function spansOf(check: WordCheck, lines: LyricLine[], duration: number): [number, number][] {
  const at = [...[...check.unsure, ...check.vouched].map((i) => [lines[i].t, lines[i].end]), ...check.extra.map((e) => [e.t, e.end])].map(([a, b]) => [Math.max(0, a - 4), Math.min(duration, b + 4)] as [number, number]).sort((x, y) => x[0] - y[0]);
  const out: [number, number][] = [];
  for (const s of at) {
    // (words that were timed to a longer copy of the song can lie past the end of this one)
    if (s[1] - s[0] < 1) continue;
    const last = out[out.length - 1];
    if (last && s[0] <= last[1] + 6) last[1] = Math.max(last[1], s[1]);
    else out.push(s);
  }
  return out;
}

/** the lines nobody heard on either side of where a moved stretch begins or ends: they may go with the one or the other */
function seamsOf(check: WordCheck, shifts: Repair[], count: number): number[] {
  const out: number[] = [];
  const quiet = (i: number) => i >= 0 && i < count && check.lines[i].heard < 0.34;
  for (const x of shifts) {
    if (x.kind !== 'shift') continue;
    if (x.from > 0) for (let i = x.from; quiet(i); i++) out.push(i);
    if (x.from > 0) for (let i = x.from - 1; quiet(i); i--) out.push(i);
    if (x.to < count - 1) for (let i = x.to; quiet(i); i--) out.push(i);
    if (x.to < count - 1) for (let i = x.to + 1; quiet(i); i++) out.push(i);
  }
  return out;
}

type Settled = Omit<Timed, 'heard' | 'twice'> & { rules: CheckOptions };

/** put the lines where the heard words and the voice say, as far as that is certain; then judge what came of it */
function settle(l: Lyrics, heard: HeardWord[], voice: Voice, duration: number, opts: HearOptions): Settled {
  const timed = opts.timed ?? l.source !== 'pasted';
  const worded = opts.worded ?? (timed && wordedLines(l.lines));
  const seams = new Set<number>();
  const rules: CheckOptions = { timed, worded, settled: opts.settled, seams };
  const mended: string[] = [];
  let lines = l.lines;
  if (!l.synced || !lines.length) {
    lines = alignLyrics(l.plain ?? '', heard, duration).lines;
    if (!lines.length) return { lyrics: l, check: judge([], heard, voice), mended, made: false, rules };
    rules.timed = rules.worded = false;
    const check = judge(lines, heard, voice, rules);
    if (check.verdict === 'wrong') return { lyrics: { ...l, lines, synced: true }, check, mended, made: !rules.worded, rules };
  }
  // stretches first, then single lines (that may change places), and once more: a line that was moved can put its
  // neighbours in another light
  for (let k = 0; k < 3; k++) {
    const check = judge(lines, heard, voice, rules);
    if (check.verdict === 'wrong') return { lyrics: { ...l, lines, synced: true }, check, mended, made: !rules.worded, rules };
    const all = check.repairs.filter((r) => r.kind === 'move' || Math.abs(r.by) >= 0.12);
    const shifts = all.filter((r) => r.kind === 'shift');
    const sure = shifts.length ? shifts : all;
    // lines that a person set are counted from the front: nothing may change places then
    if (!sure.length || (opts.settled?.size && !shifts.length)) break;
    for (const i of seamsOf(check, shifts, lines.length)) seams.add(i);
    const was = lines;
    lines = repaired(was, sure);
    if (opts.settled?.size) lines = lines.map((x, i) => (opts.settled!.has(i) ? was[i] : x));
    if (!shifts.length) {
      // where each line went
      const by = new Map(sure.flatMap((r) => (r.kind === 'move' ? [[r.line, r.by] as const] : [])));
      const order = was.map((x, i) => ({ i, t: x.t + (by.get(i) ?? 0) })).sort((x, y) => x.t - y.t);
      const now = order.flatMap((x, at) => (seams.has(x.i) ? [at] : []));
      seams.clear();
      for (const i of now) seams.add(i);
    }
    mended.push(...sure.map((r) => r.say));
  }
  if (!rules.worded) lines = placeWords(lines, heard, voice, { keep: (i) => !!opts.settled?.has(i) });
  return { lyrics: { ...l, lines, synced: true }, check: judge(lines, heard, voice, rules), mended, made: !rules.worded, rules };
}

/** and then the words where their letters are heard, which settles the time of every line that was heard clearly */
async function finer(r: Settled, letters: Letters | Exclude<WordCheck['timing'], 'letters'>, heard: HeardWord[], voice: Voice, opts: HearOptions): Promise<Settled> {
  if (!r.lyrics.lines.length) return r;
  const was = r.lyrics.lines;
  // (seams are places in the lines as they were counted before: these are the same lines)
  if (!Array.isArray(letters)) return { ...r, check: judge(was, heard, voice, { ...r.rules, letters }) };
  const sung = await timeByLetters(letters, was);
  const level = was.map((l, i) => byLetters(l, sung[i], heard));
  const keep = (i: number) => !!opts.settled?.has(i);
  const lines = r.made ? placeByLetters(was, sung, level, keep) : shiftByLetters(was, sung, level, keep);
  const check = judge(lines, heard, voice, { ...r.rules, letters: sung });
  return { ...r, lyrics: { ...r.lyrics, lines: check.verdict === 'wrong' ? was : lines }, check };
}

/** lyrics (timed or not) made to fit this file, with how sure that is */
export async function timeLyrics(buf: AudioBuffer, l: Lyrics, opts: HearOptions = {}): Promise<Timed> {
  // the listener, the letters and the second listen, as one bar
  let [from, to] = [0, 0.5];
  const progress = (p: ListenProgress) => opts.onProgress?.(p.stage === 'listening' ? { stage: 'listening', frac: from + (to - from) * p.frac } : p);
  const since = listenStops();
  const goOn = () => {
    if (listenStops() !== since) throw new ListenCancelled();
  };
  const voice = await listenToVoice(buf);
  goOn();
  let heard = opts.heard ?? (await listenForWords(buf, progress, opts.language));
  let r = settle(l, heard, voice, buf.duration, opts);
  goOn();
  let letters: Parameters<typeof finer>[1] = !r.lyrics.lines.length || spellable(r.lyrics.lines) ? 'device' : 'alphabet';
  if (opts.letters !== false && r.lyrics.lines.length && letters === 'device' && (await canHearLetters())) {
    [from, to] = [0.5, 0.9];
    try {
      letters = await hearLetters(buf, progress);
    } catch (e) {
      if (e instanceof ListenCancelled) throw e;
      // no network the first time, or no room for it: the words are timed the old way, and the check says so
      console.warn('[hum] the letters could not be heard', e);
      letters = 'failed';
    }
    goOn();
  }
  const done = (x: Settled, twice: boolean): Timed => ({ lyrics: x.lyrics, check: x.check, mended: x.mended, made: x.made, heard, twice });
  r = await finer(r, letters, heard, voice, opts);
  if (opts.twice || !r.lyrics.lines.length) return done(r, !!opts.twice);
  // the wrong words altogether: hearing it again won't make them right
  if (r.check.verdict === 'wrong' && r.check.from.fit < 0.05) return done(r, false);
  const spans = spansOf(r.check, r.lyrics.lines, buf.duration);
  goOn();
  if (spans.length) {
    [from, to] = [0.9, 1];
    heard = [...heard, ...(await hearMore(buf, spans, progress, opts.language))].sort((a, b) => a.t - b.t);
    r = await finer(settle(l, heard, voice, buf.duration, opts), letters, heard, voice, opts);
  }
  return done(r, true);
}

/** text as it comes: timed lines ([mm:ss.xx]) or only the words */
export function lyricsFrom(text: string, duration: number): Lyrics {
  const lines = /\[\d{1,3}:\d{1,2}/.test(text) ? parseLRC(text, duration) : [];
  return { lines, synced: lines.length > 0, source: lines.length ? 'file' : 'pasted', plain: lines.length ? lines.map((l) => l.text).join('\n') : text };
}

/** a sound file and (if you have them) its lyrics: the lyrics with word times, and the check of them */
export async function hearFile(file: Blob, opts: HearOptions & { text?: string; lyrics?: Lyrics; name?: string } = {}): Promise<Timed | null> {
  const buf = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(await file.arrayBuffer());
  let l = opts.lyrics ?? (opts.text?.trim() ? lyricsFrom(opts.text, buf.duration) : null);
  if (!l) l = (await findLyrics({ tags: await readTags(file), fileName: opts.name, duration: buf.duration })).lyrics;
  if (!l || l.instrumental || !(l.lines.length || l.plain?.trim())) return null;
  return timeLyrics(buf, l, opts);
}
