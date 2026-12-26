/**
 * The song's lines by number, for everything that says where a line is written.
 *
 *   sungLines   the lines there are, with their times and the part of the song each is in
 *   fitWords    a board's lines made to fit the song: on the place that is on screen then, with their prints
 *   moved, restaged   the lyrics changed since: every line found again
 *   biggest     the place the song's biggest line is in
 */
import { printOf } from './letters/lines';
import type { TrackAnalysis } from '../core/types';
import type { LineIdea } from './cleanWords';
import type { Board, Staging } from './format';

/** what a line is, for a step (server/steps/painted.ts). Its text goes to Claude and nowhere else: it is never put away with the drawing */
export interface Sung {
  line: number;
  t: number;
  end: number;
  /** which of the song's parts it is in */
  part: number;
  text: string;
}
type Lines = readonly { t: number; end: number; text: string }[];

const r2 = (v: number) => Math.round(v * 100) / 100;

/** the part it is mostly sung in: one that starts a breath before the chorus is the chorus's */
function partOf(l: { t: number; end: number }, a: Pick<TrackAnalysis, 'sections'>): number {
  const mid = (l.t + Math.max(l.t, l.end)) / 2;
  for (let i = a.sections.length - 1; i > 0; i--) if (a.sections[i].start <= mid) return i;
  return 0;
}

export const sungLines = (lines: Lines, a: Pick<TrackAnalysis, 'sections'>): Sung[] => lines.map((l, line) => ({ line, t: r2(l.t), end: r2(l.end), part: partOf(l, a), text: l.text }));

/** every line on the place that is on screen while it is sung (the parts say which), once, with its print. And what had to be changed for that */
export function fitWords(board: Board, sung: Sung[]): { board: Board; faults: string[] } {
  if (!board.words) return { board, faults: [] };
  const by = new Map(board.words.map((w) => [w.line, w]));
  const faults: string[] = [];
  const words: Staging[] = [];
  const bare: number[] = [];
  for (const s of sung) {
    if (!s.text.trim()) continue;
    const w = by.get(s.line);
    if (!w) {
      bare.push(s.line);
      continue;
    }
    const set = board.parts[s.part]?.set ?? w.set;
    if (set !== w.set) faults.push(`Line ${s.line + 1} is written in "${w.set}", but "${set}" is on screen while it is sung; it was put there.`);
    words.push({ ...w, set, print: printOf(s.text) });
  }
  if (bare.length) faults.push(`Nothing was said about where line${bare.length > 1 ? 's' : ''} ${bare.slice(0, 20).map((n) => n + 1).join(', ')} ${bare.length > 1 ? 'are' : 'is'} written.`);
  return { board: { ...board, words }, faults };
}

/**
 * The lines may have been put right since they were staged (a word corrected, a line cut in two). Each is
 * found again by its print, in the order of the song; one whose words changed keeps its distance from the
 * line before it. Which line each is now, or null when nothing changed.
 */
export function moved(words: Staging[], lines: Lines): Map<number, { line: number; print: string }> | null {
  const prints = lines.map((l) => printOf(l.text));
  if (words.every((w) => w.line < prints.length && (!w.print || prints[w.line] === w.print))) return null;
  const taken = new Set<number>();
  const at = new Map<number, number>();
  let from = 0;
  for (const w of words) {
    let i = prints.findIndex((p, k) => k >= from && p === w.print && !taken.has(k));
    if (i < 0) i = prints.findIndex((p, k) => p === w.print && !taken.has(k));
    if (i < 0) continue;
    taken.add(i);
    at.set(w.line, i);
    from = i + 1;
  }
  words.forEach((w, k) => {
    if (at.has(w.line)) return;
    const before = words.slice(0, k).reverse().find((x) => at.has(x.line));
    const guess = before ? at.get(before.line)! + w.line - before.line : w.line;
    if (guess < 0 || guess >= prints.length || taken.has(guess)) return;
    taken.add(guess);
    at.set(w.line, guess);
  });
  return new Map([...at].map(([was, line]) => [was, { line, print: prints[line] }]));
}
/** stagings with their lines moved so; one whose line is gone goes too */
export const restaged = (words: Staging[], to: NonNullable<ReturnType<typeof moved>>): Staging[] => words.flatMap((w) => (to.has(w.line) ? [{ ...w, ...to.get(w.line)! }] : [])).sort((a, b) => a.line - b.line);

/** the place to finish first: where the line the song hangs on most is written; without words, where it is loudest */
export function biggest(board: Board, ideas: LineIdea[] | undefined, a: Pick<TrackAnalysis, 'sections'>): string {
  const carry = [...(ideas ?? [])].filter((l) => l.carries).sort((x, y) => x.carries! - y.carries!);
  for (const c of carry) {
    const w = board.words?.find((x) => x.line === c.line);
    if (w) return w.set;
  }
  const loud = a.sections.reduce((b, s, i) => (s.energy > a.sections[b].energy ? i : b), 0);
  return board.parts[loud]?.set ?? board.sets[0].id;
}
