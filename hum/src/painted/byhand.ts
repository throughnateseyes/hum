/**
 * A song drawn from outside the page (dev only): each step of "Draw this song" with an answer Claude gave
 * somewhere else, in place of the server's. In the console, or from a script, on `window.__hum.painting`:
 *
 *   asked(step, id?)       what the page would send for a step now. server/painted/print.ts turns that into the
 *                          full instructions, and its readStep an answer into what the server would send back
 *   givenBrief(answer)     { brief, starts }         a new job for the song that is loaded
 *   givenPitches(answers)  [{ pitch }, …]            `choose`: 0, 1, 2 takes that direction at once
 *   givenBoard(answer)     { board }
 *   givenRough(answer)     { sets, words? }          all places, or later only those that are different
 *   givenCast(id, answer)  { item }
 *   givenSet(id, answer)   { set }                   the answer has the sheet of it to look at (base64 JPEG)
 *
 * Each goes through the same checks as an answer from the server, is painted once to see that it draws, is
 * put away with the job and goes on stage. Each says what the checks found or changed, in plain sentences;
 * give the same step again to put it right. Nobody is asked anything: the rest can be given too, or left to
 * the page ("Go on").
 *
 * An answer is given as the server passes it on: Claude's own goes through readStep first. (That is also
 * where the lines Claude counts from 1 become the app's, which counts them from 0.)
 */
import { boardFrom, bodies, checkRough, chosenOf, pictureFor, pictureOf, readSet, roughFrom, sayAll, setBoard, setFrom, setRough, sheetOf } from './draw';
import type { Start, Unread } from './keep';
import { byHand } from './make';

export interface Given {
  ok: boolean;
  /** what was done with it, or why it can't be used */
  say: string;
  /** what the checks found or changed, for whoever drew it */
  faults: string[];
}
type Obj = Record<string, unknown>;
const no = (say: string, faults: string[] = []): Given => ({ ok: false, say, faults });
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
/** what is in an answer, however it is wrapped */
function inside(raw: unknown, key: string): Obj {
  const v = obj(raw);
  if (v.json) return inside(v.json, key);
  return key in v ? obj(v[key]) : v;
}
const bare = (raw: unknown): Obj => (obj(raw).json ? bare(obj(raw).json) : obj(raw));

export type Step = 'paintResearch' | 'paintPitch' | 'paintBoard' | 'paintRough' | 'paintCast' | 'paintSet';
/** `id`: which direction (p1, p2, p3), member of the cast or place. The song's words are in it: keep it on this computer */
export async function asked(step: Step, id = ''): Promise<Obj | string> {
  const at = await byHand(false);
  if (typeof at === 'string') {
    if (step !== 'paintResearch') return at;
    // (the first step has no job yet, and asking makes none)
    const { songFor } = await import('./draw');
    const { useStudio } = await import('../state/store');
    const { originalOf } = await import('../state/planCache');
    const a = useStudio.getState().analysis;
    return a ? { ...songFor(originalOf(a)), wish: '' } : 'Load the song first.';
  }
  const { job, a, E } = at.desk;
  if (step === 'paintResearch' || step === 'paintPitch') return step === 'paintResearch' ? bodies.paintResearch(job, a) : bodies.paintPitch(job, a, id || 'p1');
  if (!job.chosen) return 'No direction is picked yet.';
  if (step === 'paintBoard') return bodies.paintBoard(job, a);
  if (!job.board) return 'There is no board yet.';
  if (step === 'paintRough') return bodies.paintRough(job, a, E);
  const known = step === 'paintCast' ? job.board.cast.some((c) => c.id === id) : job.board.sets.some((s) => s.id === id);
  if (!known) return `There is no "${id}". There are: ${(step === 'paintCast' ? job.board.cast : job.board.sets).map((x) => x.id).join(', ')}.`;
  return step === 'paintCast' ? bodies.paintCast(job, a, id) : bodies.paintSet(job, a, id);
}

export async function givenBrief(raw: unknown): Promise<Given> {
  const at = await byHand(true);
  if (typeof at === 'string') return no(at);
  const { job, E } = at.desk;
  const got = E.cleanBrief(inside(raw, 'brief'));
  if (!got) return no('That brief can’t be used.');
  job.brief = got.brief;
  const starts = bare(raw).starts;
  if (Array.isArray(starts)) job.ideas = starts.filter((s): s is Start => !!s && typeof s === 'object').slice(0, 3);
  await at.put();
  const n = got.brief.lines?.length ?? 0;
  return { ok: true, say: `The brief is in, with ideas for ${n} lines. Next: the directions.`, faults: got.faults };
}

export async function givenPitches(raws: unknown[], o: { choose?: number; note?: string } = {}): Promise<Given> {
  const at = await byHand();
  if (typeof at === 'string') return no(at);
  const { desk } = at;
  const { job, E } = desk;
  if (!job.brief) return no('There is no brief yet.');
  if (job.board) return no('A direction is being made already: startOver() first.');
  const faults: string[] = [];
  const pitches: typeof job.pitches = [];
  for (const [i, raw] of raws.entries()) {
    const id = `p${i + 1}`;
    // (which lines are on its picture stands beside the picture)
    const got = E.cleanPitch(inside(raw, 'pitch'));
    if (!got) {
      faults.push(`${id}: it can't be used.`);
      continue;
    }
    faults.push(...got.faults.map((f) => `${id}: ${f}`));
    const pitch = { ...got.pitch, id };
    const seen = await pictureFor(desk, pitch, got.words);
    if (seen.ok) desk.still(`p|${id}`, seen.still);
    else faults.push(`${id}: its picture doesn't draw. ${seen.errors}`);
    pitches.push({ id, pitch, words: got.words, ...(job.ideas?.[i] ? { start: job.ideas[i] } : {}), ...(seen.ok ? { ready: true } : { error: 'Its picture doesn’t draw.' }) });
  }
  if (!pitches.some((p) => p.ready)) return no('None of them can be used.', faults);
  job.pitches = pitches;
  delete job.chosen;
  const pick = o.choose === undefined ? undefined : pitches.find((p) => p.id === `p${o.choose! + 1}`);
  if (pick?.ready) {
    job.chosen = pick.id;
    if (o.note) job.note = o.note.trim().slice(0, 600);
  }
  await at.put();
  return { ok: true, say: job.chosen ? `Going on with ${job.chosen}. Next: the board.` : 'They are on the page, waiting for a pick.', faults };
}

export async function givenBoard(raw: unknown): Promise<Given> {
  const at = await byHand();
  if (typeof at === 'string') return no(at);
  const { job, E, a } = at.desk;
  if (!job.chosen) return no('No direction is picked yet.');
  if (job.sets.some((s) => s.set)) return no('Places are drawn for this board already: startOver() first.');
  const { style } = chosenOf(job);
  style.hand ??= E.plainHand(style);
  const got = boardFrom(E, inside(raw, 'board'), a);
  if (!got) return no(`That board can't be used: it needs places, and exactly one entry in "parts" for each of the song's ${a.sections.length} parts.`);
  Object.assign(job, { rough: undefined, roughOk: undefined, roughLeft: undefined, first: undefined, firstOk: undefined, cast: {} });
  setBoard(job, got.board);
  await at.put();
  return { ok: true, say: `${got.board.sets.length} places, ${got.board.words?.length ?? 0} lines given a place. Next: the rough cut.`, faults: got.faults };
}

const split = (left: Unread[]) => sayAll(left).split('\n').filter(Boolean);

/** the answer's faults are what the checks changed, then every line that can't be read, measured in three shapes of frame */
export async function givenRough(raw: unknown): Promise<Given> {
  const at = await byHand();
  if (typeof at === 'string') return no(at);
  const { desk } = at;
  const { job, E, a } = desk;
  if (!job.board) return no('There is no board yet.');
  if (job.sets.some((s) => s.set)) return no('Places are drawn on this rough cut already: startOver() first.');
  const o = bare(raw);
  const got = roughFrom(E, { sets: o.sets, words: o.words }, job, a);
  if (!got) return no(`That can't be used: all ${job.board.sets.length} places have to be blocked in (${job.board.sets.map((s) => s.id).join(', ')}).`);
  setRough(job, got);
  await checkRough(desk);
  await at.put();
  const left = job.roughLeft ?? [];
  return { ok: true, say: `The rough cut is on. ${left.length ? `${new Set(left.map((l) => l.line)).size} lines can't be read well enough yet.` : 'Every line can be read.'} Next: the cast, then the places.`, faults: [...got.faults, ...split(left)] };
}

export async function givenCast(id: string, raw: unknown): Promise<Given> {
  const at = await byHand();
  if (typeof at === 'string') return no(at);
  const { job, E } = at.desk;
  if (!job.board?.cast.some((c) => c.id === id)) return no(`"${id}" isn't in the cast (${job.board?.cast.map((c) => c.id).join(', ') || 'there is none'}).`);
  const got = E.cleanItem(inside(raw, 'item'), chosenOf(job).style);
  if (!got) return no('That drawing can’t be used: it has no shapes.');
  job.cast = { ...job.cast, [id]: { ...got.item, id } };
  job.without = job.without.filter((x) => x !== id);
  await at.put();
  return { ok: true, say: `"${id}" is in.`, faults: got.faults };
}

export async function givenSet(id: string, raw: unknown): Promise<Given & { sheet?: string; notes?: string }> {
  const at = await byHand();
  if (typeof at === 'string') return no(at);
  const { desk } = at;
  const { job, E } = desk;
  const s = job.sets.find((x) => x.id === id);
  if (!s) return no(`"${id}" isn't one of the places (${job.sets.map((x) => x.id).join(', ') || 'there is no board yet'}).`);
  const got = setFrom(E, job, id, inside(raw, 'set'));
  if (!got) return no('That drawing can’t be used: it has no layers.');
  const seen = await sheetOf(desk, { ...got.set, id });
  if (!seen.ok) return no('It doesn’t draw.', [...got.faults, seen.errors]);
  const read = await readSet(desk, id, { ...got.set, id });
  Object.assign(s, { set: read.set, words: read.words, state: 'ready', left: read.left.length ? read.left : undefined, draft: undefined, error: undefined, note: undefined });
  job.roughOk = true;
  job.first ??= id;
  desk.still(`s|${id}`, (await pictureOf(desk, chosenOf(job), read.set, job.cast, read.words)) ?? seen.still);
  await at.put();
  const missing = job.sets.filter((x) => !x.set).map((x) => x.id);
  return { ok: true, say: `"${id}" is in. ${missing.length ? `Still to come: ${missing.join(', ')}.` : 'That was the last one.'}`, faults: [...got.faults, ...split(read.left)], sheet: seen.sheet, notes: seen.notes };
}
