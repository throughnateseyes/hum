/**
 * The steps that draw: a direction with its picture, the rough cut, a member of the cast, a place. Each is
 * asked of Claude, made safe, painted off to the side, and mended until it draws. They change the job they
 * are given and put it away as they go (make.ts runs them).
 *
 * A finished place is measured for free (does it have lights and darks, can every line on it be read), and
 * Claude looks at it again only when something is found, when the person says what should be different, or
 * when they asked for care. A change they ask for is a change to the drawing there is, not a new one.
 */
import type { TrackAnalysis } from '../core/types';
import { useStudio } from '../state/store';
import { addCost, askStep, CannotDraw, StepFailed, type Cost, type PaintMode } from './ask';
import type { Board, Item, PaintedSet, Pitch, RoughSet, Staging, Style } from './format';
import { worldOf, type Job, type PitchJob, type SetJob, type Unread } from './keep';
import type { Looked, LookRoom } from './look';
import { readable } from './readable';
import { calm, facts, stopped } from './song';
import { fitWords, sungLines, type Sung } from './sung';
import type { Tools } from './tools';

/** how often a place is looked at and mended */
const ROUNDS = 2;

/** what the steps tell whoever runs them */
export interface Desk {
  E: Tools;
  job: Job;
  a: TrackAnalysis;
  signal: AbortSignal;
  /** put the job away */
  save(): Promise<void>;
  /** something to show for it: `p|<direction>` or `s|<place>` */
  still(what: string, picture: Blob): void;
  /** which look at a place this is (0: it is being drawn); null: done with it */
  at(set: string, round: number | null): void;
}

/** what the screens show of a place: the moment its biggest line is whole, or just the place when nothing is written in it */
export async function pictureOf(d: Pick<Desk, 'job' | 'a' | 'signal'>, pitch: Pick<Pitch, 'style'>, set: PaintedSet, cast: Record<string, Item>, words: readonly Staging[] | undefined): Promise<Blob | null> {
  const { lyrics } = useStudio.getState();
  const own = (words ?? []).filter((w) => w.set === set.id && set.surfaces?.some((s) => s.id === w.surface) && lyrics?.synced && lyrics.lines[w.line]);
  // (what is written in other places tells when this one was away: older lines are gone then)
  const all = [...(words ?? []).filter((w) => w.set === set.id), ...(d.job.board?.words ?? []).filter((w) => w.set !== set.id)];
  const carries = new Map((d.job.brief?.lines ?? []).flatMap((l) => (l.carries ? [[l.line, l.carries]] : [])));
  const main = [...own].sort((x, y) => (carries.get(x.line) ?? 99) - (carries.get(y.line) ?? 99))[0];
  if (main) {
    const { end, words: sung } = lyrics!.lines[main.line];
    const t = Math.max(lyrics!.lines[main.line].t, sung?.length ? sung[sung.length - 1].end : end) + 0.1;
    try {
      return await inRoom(d.signal, async (room) => {
        let got: Blob | null = null;
        await room.visit({ style: pitch.style, set, cast, words: all, analysis: d.a }, [{ t, shape: 'wide' }], async (_, frame) => void (got = await asBlob(await frame.picture(1280, 720))), 720);
        return got;
      });
    } catch (e) {
      if (d.signal.aborted) throw e;
      console.warn('[painted] no picture of it with its words', e);
    }
  }
  const r = await inRoom(d.signal, (room) => room.still(pitch.style, set, cast));
  return r.ok ? r.still : null;
}
async function asBlob(b: ImageBitmap): Promise<Blob | null> {
  const c = document.createElement('canvas');
  c.width = b.width;
  c.height = b.height;
  c.getContext('2d')!.drawImage(b, 0, 0);
  b.close();
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.88));
}

/** the song's lines by number, when their times are known */
export function sungIn(a: TrackAnalysis): Sung[] {
  const l = useStudio.getState().lyrics;
  return l?.synced ? sungLines(l.lines, a) : [];
}
/** the song as a step hears of it. (Lines without times can be read, but not put anywhere) */
export function songFor(a: TrackAnalysis): Record<string, unknown> {
  const f = facts(a);
  const sung = sungIn(a);
  return { song: f.song, ...(sung.length ? { sung } : { lyrics: f.lyrics }) };
}

/** what a step took goes on the song's bill, whoever asked */
export const bill = (j: Job) => (c: Cost) => {
  j.spent = addCost(j.spent, c);
};
const put = <T>(d: Desk, mode: PaintMode, body: Record<string, unknown>, read: (json: Record<string, unknown>) => T | null) => askStep(mode, body, d.signal, read, bill(d.job));

/* ───────── what each step is asked (server/steps/painted.ts reads it) ───────── */

export const bodies = {
  paintResearch: (j: Job, a: TrackAnalysis) => ({ ...songFor(a), wish: j.wish ?? '' }),
  paintPitch(j: Job, a: TrackAnalysis, id: string) {
    const p = j.pitches.find((x) => x.id === id) ?? { id };
    const others = j.pitches.flatMap((x) => (x.id !== id && x.start && !x.pitch && !x.error ? [x.start] : []));
    const before = j.pitches.flatMap((x) => (x.id !== id && x.pitch ? [{ name: x.pitch.name, idea: x.pitch.idea }] : []));
    const slot = Math.max(0, j.pitches.findIndex((x) => x.id === id)) % 3;
    return { ...songFor(a), brief: j.brief, slot, others, ...(p.start ? { start: p.start } : {}), ...(before.length ? { before } : {}), ...(p.note ? { note: p.note } : {}), wish: j.wish ?? '' };
  },
  paintBoard(j: Job, a: TrackAnalysis) {
    const { key, ...pitch } = chosenOf(j);
    const words = j.pitches.find((p) => p.id === j.chosen)?.words ?? [];
    return { ...songFor(a), brief: j.brief, pitch, key: { id: key.id, name: key.name, what: key.what, changes: key.changes, surfaces: key.surfaces, words }, ...(j.note ? { note: j.note } : {}), wish: j.wish ?? '' };
  },
  /** the whole rough cut, or what is to be changed in it: what the person says, else the lines that can't be read */
  paintRough(j: Job, a: TrackAnalysis, E: Tools) {
    const { key, style } = chosenOf(j);
    const same = { song: facts(a).song, sung: sungIn(a), board: j.board, style: { colours: style.colours, paper: style.paper } };
    if (!j.rough) return { ...same, key: { id: key.id, layers: E.outlineOf(key), surfaces: key.surfaces, shots: key.shots, light: key.light }, ...(j.note ? { note: j.note } : {}) };
    return { ...same, now: j.rough, ...(j.roughNote ? { note: j.roughNote } : { errors: sayAll(mendable(j.roughLeft)) }) };
  },
  paintCast: (j: Job, a: TrackAnalysis, id: string) => ({ ...alike(j, a), member: j.board!.cast.find((c) => c.id === id) }),
  paintSet(j: Job, a: TrackAnalysis, id: string) {
    const s = j.sets.find((x) => x.id === id);
    const { key } = chosenOf(j);
    // the direction's own picture is what its place starts from; a place sent back starts from what it is
    const now = s?.set ? (s.note ? s.set : undefined) : key.id === id ? key : undefined;
    const note = [j.note, s?.note].filter(Boolean).join('. ');
    return { ...inIt(j, a, id), ...(now ? { now } : {}), ...(note ? { note } : {}) };
  },
};
/** what everybody who draws for the song is told alike: it is read from the cache when it is the same to the letter (forThisSong in server/steps/painted.ts) */
const alike = (j: Job, a: TrackAnalysis) => ({ song: facts(a).song, brief: j.brief, style: chosenOf(j).style, board: j.board });
const inIt = (j: Job, a: TrackAnalysis, id: string) => {
  const rough = j.rough?.find((r) => r.id === id);
  return { ...alike(j, a), set: j.board!.sets.find((b) => b.id === id), cast: castIn(j, id), sung: sungIn(a), ...(rough ? { rough } : {}) };
};

export const chosenOf = (j: Job): Pitch => j.pitches.find((p) => p.id === j.chosen)!.pitch!;

/* ───────── looking at things: one at a time, in one room ───────── */

let room: LookRoom | null = null;
let line: Promise<unknown> = Promise.resolve();
function inRoom<T>(signal: AbortSignal, go: (room: LookRoom) => Promise<T>): Promise<T> {
  const mine = line.then(async () => {
    await calm(signal);
    if (signal.aborted) throw stopped();
    if (room?.broken) {
      room.close();
      room = null;
    }
    room ??= await (await import('./look')).LookRoom.open(signal);
    if (!room) throw new CannotDraw('This browser won’t open a second picture to draw in. Close other tabs that show 3D and try again.');
    room.use(signal);
    return go(room);
  });
  line = mine.catch(() => undefined);
  return mine;
}
/** once whoever is in it has left */
export function closeRoom() {
  line = line.then(() => {
    room?.close();
    room = null;
  });
}

/** what the checks found that costs something in the picture (the rest is advice, and the review hears it) */
const BROKEN = /can't be read|doesn't exist|doesn't have|left out|breaks off|nothing drawn|can't be seen|no box to hold|no usable|GLSL|its code must|no while|for loop|brackets|has nothing in it|no item to let|starts invisible|has no path|needs a box|not in the cast|camera will miss/;
export const broken = (faults: string[]) => faults.filter((f) => BROKEN.test(f));

/** a drawing that lost parts to the checks goes back once with what was wrong; the better of the two stays */
type Clean = (raw: unknown) => { set: PaintedSet; faults: string[] } | null;
async function whole(d: Desk, pitch: Pitch, got: { set: PaintedSet; faults: string[] }, cast: Record<string, Item>, clean: Clean = (x) => d.E.cleanSet(x, pitch.style, cast)): Promise<{ set: PaintedSet; faults: string[] }> {
  const lost = broken(got.faults);
  if (!lost.length) return got;
  if (import.meta.env.DEV) console.info('[painted] the checks sent back:', lost.join('\n'));
  try {
    const fixed = await put(d, 'paintFix', { style: pitch.style, cast, now: got.set, errors: lost.join('\n') }, (x) => clean(x.set));
    return broken(fixed.faults).length < lost.length ? { ...fixed, set: { ...fixed.set, id: got.set.id } } : got;
  } catch (e) {
    if (passes(e, d.signal)) throw e;
    return got;
  }
}

/** a set that doesn't draw goes back with the reason, twice at the most. Null: it never drew */
async function drawable<T extends { ok: true } | { ok: false; errors: string }>(
  d: Desk,
  pitch: Pitch,
  was: PaintedSet,
  cast: Record<string, Item>,
  see: (room: LookRoom, style: Style, set: PaintedSet) => Promise<T>,
  clean: Clean = (x) => d.E.cleanSet(x, pitch.style, cast),
): Promise<{ set: PaintedSet; look: Extract<T, { ok: true }> } | null> {
  const { E, signal } = d;
  let set = was;
  for (let go = 0; ; go++) {
    const { style } = pitch;
    const look = await inRoom(signal, (r) => see(r, style, set));
    if (look.ok) return { set, look: look as Extract<T, { ok: true }> };
    if (import.meta.env.DEV) console.info('[painted] sent back:', look.errors);
    if (go >= 2) return null;
    try {
      const fixed = await put(d, 'paintFix', { style, cast, now: set, errors: look.errors }, (x) => {
        const got = clean(x.set);
        return got ? { set: got.set, finish: typeof x.finish === 'string' ? x.finish : undefined } : null;
      });
      set = { ...fixed.set, id: was.id };
      // (a finish is code, so the whole direction goes through the checks again)
      const styled = fixed.finish === undefined ? null : E.cleanPitch({ ...pitch, style: { ...style, finish: fixed.finish } });
      if (styled) pitch.style = styled.pitch.style;
    } catch (e) {
      if (e instanceof StepFailed) return null;
      throw e;
    }
  }
}

/** a step that failed is noted and the rest goes on; a stop, or no Claude at all, ends the run */
const passes = (e: unknown, signal: AbortSignal) => !(e instanceof StepFailed) || signal.aborted;

/* ───────── the steps ───────── */

export async function drawPitch(d: Desk, p: PitchJob) {
  const { E, job: j, signal } = d;
  try {
    if (!p.pitch) {
      const got = await put(d, 'paintPitch', bodies.paintPitch(j, d.a, p.id), (x) => E.cleanPitch(x.pitch));
      p.pitch = { ...got.pitch, id: p.id };
      p.words = got.words;
      if (broken(got.faults).length) p.pitch.key = (await whole(d, p.pitch, { set: p.pitch.key, faults: got.faults }, {})).set;
      await d.save();
    }
    const { pitch } = p;
    const seen = await drawable(d, pitch, pitch.key, {}, (r, style, set) => r.still(style, set, {}));
    if (!seen) throw new StepFailed('Its picture wouldn’t draw, even after mending.');
    p.pitch = { ...pitch, key: seen.set };
    d.still(`p|${p.id}`, (p.words?.length && (await pictureOf(d, pitch, seen.set, {}, p.words))) || seen.look.still);
    p.ready = true;
  } catch (e) {
    if (passes(e, signal)) throw e;
    p.error = (e as Error).message;
  }
  await d.save();
}

/** the places, the parts and where every line is written. `n`: a song has as many parts as it has */
export async function drawBoard(d: Desk) {
  const { E, job: j, a } = d;
  const got = await put(d, 'paintBoard', bodies.paintBoard(j, a), (x) => boardFrom(E, x.board, a));
  setBoard(j, got.board);
  tellFaults('the board', got.faults);
  await d.save();
}
/** null: it has no places, or not one entry for every part */
export function boardFrom(E: Tools, raw: unknown, a: TrackAnalysis): { board: Board; faults: string[] } | null {
  const sung = sungIn(a);
  const b = E.cleanBoard(raw, sung.length || undefined);
  if (!b || !b.board.sets.length || b.board.parts.length !== a.sections.length) return null;
  const fit = fitWords({ ...b.board, words: b.board.words ?? [] }, sung);
  return { board: fit.board, faults: [...b.faults, ...fit.faults] };
}
export function setBoard(j: Job, board: Board) {
  j.board = board;
  j.sets = board.sets.map((s) => ({ id: s.id, state: 'waiting' }));
}
const tellFaults = (what: string, faults: string[]) => {
  if (import.meta.env.DEV && faults.length) console.info(`[painted] the checks on ${what}:`, faults.join('\n'));
};

/** the places there are, each with the lines that are written on something it doesn't have put on something it has */
export function roughFrom(E: Tools, raw: { sets: unknown; words?: unknown }, j: Job, a: TrackAnalysis): { rough: RoughSet[]; words: Staging[]; faults: string[] } | null {
  const { style } = chosenOf(j);
  const board = j.board!;
  const faults: string[] = [];
  const by = new Map((j.rough ?? []).map((r) => [r.id, r]));
  let any = false;
  for (const s of Array.isArray(raw.sets) ? raw.sets : []) {
    const c = E.cleanRough(s, style);
    if (!c || !board.sets.some((x) => x.id === c.rough.id)) continue;
    any = true;
    by.set(c.rough.id, c.rough);
    faults.push(...c.faults);
  }
  const rough = board.sets.flatMap((s) => by.get(s.id) ?? []);
  const sung = sungIn(a);
  const ids = rough.map((r) => ({ id: r.id, surfaces: r.surfaces.map((x) => x.id) }));
  // lines the answer moves take the place of the ones the board has
  const f = new E.Faults();
  const moved = E.cleanStagings(raw.words, ids, f, sung.length || undefined);
  if ((!any && !moved.length) || rough.length < board.sets.length) return null;
  const now = new Map((board.words ?? []).map((w) => [w.line, w]));
  for (const w of moved) now.set(w.line, w);
  const fit = fitWords({ ...board, words: [...now.values()] }, sung);
  const words = E.cleanStagings(fit.board.words, ids, f, sung.length || undefined);
  return { rough, words, faults: [...faults, ...fit.faults, ...f.done()] };
}

/**
 * Every place blocked in, in one go; with something to change, only what that is about. Then the free
 * checks: every line in three shapes of frame, and whatever can be put right without asking is.
 */
export async function drawRough(d: Desk) {
  const { E, job: j, a } = d;
  if (!j.rough || j.roughNote || j.roughFix) {
    const got = await put(d, 'paintRough', bodies.paintRough(j, a, E), (x) => roughFrom(E, { sets: x.sets, words: x.words }, j, a));
    setRough(j, got);
    tellFaults('the rough cut', got.faults);
    await d.save();
  }
  await checkRough(d);
}
export function setRough(j: Job, got: { rough: RoughSet[]; words: Staging[] }) {
  j.rough = got.rough;
  j.board = { ...j.board!, words: got.words };
  for (const k of ['roughNote', 'roughFix', 'roughLeft'] as const) delete j[k];
}
export async function checkRough(d: Desk) {
  const { E, job: j, a, signal } = d;
  const w = worldOf(j);
  if (!w) return;
  const got = await inRoom(signal, (room) => readable(E.onStage(w), a, room)).catch((e: unknown) => {
    if (signal.aborted) throw e;
    // (it can be watched without having been checked)
    console.warn('[painted] the words could not be checked', e);
    return null;
  });
  if (!got) {
    j.roughLeft = [];
    return d.save();
  }
  // what was put right for free is put right in the blocks: the drawing keeps it
  j.rough = j.rough!.map((r) => {
    const set = got.world.sets.find((s) => s.id === r.id);
    return set && !j.sets.find((s) => s.id === r.id)?.set ? { ...r, surfaces: set.surfaces ?? [], shots: set.shots } : r;
  });
  if (got.world.board.words) j.board = { ...j.board!, words: got.world.board.words };
  j.roughLeft = got.left;
  // its pictures, for the screens
  for (const r of j.rough) {
    const set = E.onStage(worldOf(j)!).sets.find((s) => s.id === r.id);
    const b = set && !j.sets.find((s) => s.id === r.id)?.set ? await pictureOf(d, chosenOf(j), set, j.cast, j.board!.words) : null;
    if (b) d.still(`s|${r.id}`, b);
  }
  await d.save();
}
const SHAPE = { wide: 'a wide', tall: 'an upright', square: 'a square' };
/** for Claude: by number */
export const sayUnread = (u: Unread) => `Line ${u.line + 1}, in "${u.set}", in ${SHAPE[u.shape]} frame: ${u.what}. ${u.mend}`;
/** the same thing in all three frames is said once */
export function sayAll(left: Unread[]): string {
  const by = new Map<string, Unread[]>();
  for (const u of left) {
    const k = `${u.line} ${u.set} ${u.what}`;
    by.set(k, [...(by.get(k) ?? []), u]);
  }
  return [...by.values()].map((us) => (us.length < 3 ? us.map(sayUnread).join('\n') : `${sayUnread(us[0]).replace(`in ${SHAPE[us[0].shape]} frame`, 'in every frame')}`)).join('\n');
}
/** what another surface or another shot can put right. A line sung across a change of place can't be: that is how the song goes */
export const mendable = (left: Unread[] | undefined): Unread[] => (left ?? []).filter((u) => !(u.what === 'camera' && /across the change/.test(u.mend)) && u.what !== 'letter');

export async function drawMember(d: Desk, id: string) {
  const { E, job: j, signal } = d;
  const { style } = chosenOf(j);
  try {
    const got = await put(d, 'paintCast', bodies.paintCast(j, d.a, id), (x) => E.cleanItem(x.item, style));
    j.cast = { ...j.cast, [id]: { ...got.item, id } };
  } catch (e) {
    if (passes(e, signal)) throw e;
    // the places draw it themselves then, a little differently each time
    j.without = [...j.without, id];
  }
  await d.save();
}

type Good = Extract<Looked, { ok: true }>;

/** things the numbers say about the picture itself. (Its shots were agreed: what they cut off is no fault of the drawing) */
const plainlyWrong = (notes: string) =>
  (notes.split('Measured problems:')[1] ?? '')
    .split('\n- ')
    .filter((x) => /almost nothing changes|very little contrast|half of the frame is empty|burnt out|is black|heavy/.test(x));

/** a place out of an answer, made safe, with the shots and the places for words that were agreed */
export function setFrom(E: Tools, j: Job, id: string, raw: unknown): { set: PaintedSet; faults: string[] } | null {
  const x = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const { style } = chosenOf(j);
  const rough = j.rough?.find((r) => r.id === id);
  if (!rough) return E.cleanSet(x, style, j.cast);
  // the answer only says which of its layers they are on
  const own = Array.isArray(x.surfaces) ? (x.surfaces as ({ id?: unknown } | null)[]) : [];
  const surfaces = rough.surfaces.flatMap((q) => {
    const mine = own.find((y) => y?.id === q.id);
    return mine ? [{ ...q, ...mine, quad: q.quad, tall: q.tall }] : [];
  });
  const got = E.cleanSet({ ...x, id, shots: rough.shots, surfaces }, style, j.cast);
  if (!got) return got;
  const kept = E.agreed(got.set, rough);
  return { set: kept.set, faults: [...got.faults, ...kept.faults] };
}

interface Readable {
  set: PaintedSet;
  /** its lines as they stand on this very drawing (keep.ts SetJob.words) */
  words?: Staging[];
  left: Unread[];
}
/** can every line on it be read? What can be put right for nothing is */
export async function readSet(d: Desk, id: string, set: PaintedSet): Promise<Readable> {
  const { E, job: j, a, signal } = d;
  const w = worldOf(j);
  if (!w || !set.surfaces?.length) return { set, left: [] };
  try {
    const sets = [...w.sets.filter((x) => x.id !== id), set];
    // (from where the board has them: how they stood on another drawing of it says nothing about this one)
    const base = (j.board!.words ?? []).filter((x) => x.set === id);
    const words = E.cleanStagings(base, [{ id, surfaces: set.surfaces.map((x) => x.id) }], new E.Faults());
    const got = await inRoom(signal, (room) => readable(E.onStage({ ...w, board: { ...j.board!, words }, sets }), a, room, id));
    return { set: got.world.sets.find((x) => x.id === id) ?? set, left: got.left, words: got.world.board.words?.filter((x) => x.set === id) };
  } catch (e) {
    if (signal.aborted) throw e;
    console.warn('[painted] the words could not be checked', e);
    return { set, left: [] };
  }
}

/** a place as it is, for whoever draws it outside the page: its sheet and what was measured, or why it doesn't draw */
export const sheetOf = (d: Desk, set: PaintedSet): Promise<Looked> => inRoom(d.signal, (room) => room.look(chosenOf(d.job).style, set, d.job.cast));
/** the same for a direction's picture */
export async function pictureFor(d: Desk, pitch: Pitch, words: Staging[] | undefined) {
  const seen = await inRoom(d.signal, (room) => room.still(pitch.style, pitch.key, {}));
  return seen.ok && words?.length ? { ...seen, still: (await pictureOf(d, pitch, pitch.key, {}, words)) ?? seen.still } : seen;
}

export async function drawSet(d: Desk, s: SetJob) {
  const { E, job: j, a, signal } = d;
  const key = `s|${s.id}`;
  d.at(s.id, 0);
  const pitch = chosenOf(j);
  const { cast } = j;
  /** a place sent back keeps its picture until the new one is decided on */
  const redraw = !!s.set;
  /** the person says what should be different: the drawing there is gets changed */
  const asked = s.set && s.note && !s.anew ? s.note : '';
  const dr = (s.draft ??= { round: 0, said: [], ...(asked ? { best: s.set } : {}) });
  const cleaned = (raw: unknown) => setFrom(E, j, s.id, raw);
  const look = (set: PaintedSet) => drawable(d, pitch, set, cast, (r, style, x) => r.look(style, x, cast), cleaned);
  const read = (set: PaintedSet) => readSet(d, s.id, set);
  let best: Good | null = null;
  let left: Unread[] = [];
  let checks: string[] = [];
  try {
    if (!dr.best && !dr.next) {
      const got = await put(d, 'paintSet', bodies.paintSet(j, a, s.id), (x) => cleaned(x.set)).then((x) => whole(d, pitch, x, cast, cleaned));
      dr.next = { ...got.set, id: s.id };
      checks = got.faults;
      await d.save();
    }
    if (dr.best) {
      const seen = await look(dr.best);
      if (seen) best = seen.look;
      else dr.best = undefined;
      if (best) {
        const words = await read(dr.best!);
        left = words.left;
        dr.best = words.set;
        dr.words = words.words;
      }
    }
    for (;;) {
      if (dr.next) {
        const seen = await look(dr.next);
        dr.next = undefined;
        if (!seen) {
          if (!best) throw new StepFailed('It wouldn’t draw, even after mending.');
          break;
        }
        const words = await read(seen.set);
        // nobody looks at a changed one again: by the numbers it may not be worse than what it replaces, unless the person asked for it
        if (best && !asked && seen.look.trouble + words.left.length > best.trouble + left.length) break;
        best = seen.look;
        left = words.left;
        dr.best = words.set;
        dr.words = words.words;
        if (!redraw) d.still(key, best.still);
        await d.save();
      }
      if (!best || !dr.best) break;
      // is there anything to look at it for?
      const wrong = plainlyWrong(best.notes);
      const why = asked ? dr.round < 1 : wrong.length || left.length || broken(checks).length ? dr.round < ROUNDS : j.careful && dr.round < 1;
      if (!why) break;
      d.at(s.id, dr.round + 1);
      const numbers = [best.notes, left.length ? `Lines that can't be read well enough:\n- ${sayAll(left).split('\n').slice(0, 12).join('\n- ')}` : '', checks.length ? `The checks changed or left out:\n- ${checks.slice(0, 10).join('\n- ')}` : ''].filter(Boolean).join('\n');
      let verdict: { good: boolean; said: string[]; better: ReturnType<Tools['cleanSet']> };
      try {
        verdict = await put(d, 'paintReview', { ...inIt(j, a, s.id), round: dr.round + 1, now: dr.best, numbers, said: dr.said, images: [best.sheet], ...(asked ? { asked } : {}) }, (x) => ({
          good: x.good === true,
          said: Array.isArray(x.faults) ? x.faults.filter((q): q is string => typeof q === 'string') : [],
          better: x.set ? cleaned(x.set) : null,
        }));
      } catch (e) {
        // it couldn't be looked at: what there is draws, and stays
        if (passes(e, signal) || asked) throw e;
        break;
      }
      dr.round++;
      dr.said = verdict.said;
      if (verdict.good || !verdict.better) break;
      dr.next = { ...verdict.better.set, id: s.id };
      checks = verdict.better.faults;
      await d.save();
    }
    if (!best || !dr.best) throw new StepFailed('It wouldn’t draw, even after mending.');
    s.set = dr.best;
    s.words = dr.words;
    s.state = 'ready';
    if (left.length) s.left = left;
    else delete s.left;
    for (const k of ['draft', 'error', 'note', 'anew'] as const) delete s[k];
    d.still(key, (s.words?.length && (await pictureOf(d, chosenOf(j), s.set, j.cast, s.words))) || best.still);
  } catch (e) {
    if (passes(e, signal)) {
      // stopped half way: what draws already can play until it is taken up again
      if (dr.best && !s.set) Object.assign(s, { set: dr.best, words: dr.words });
      throw e;
    }
    const why = (e as Error).message;
    delete s.draft;
    delete s.anew;
    // (the one there was before stays)
    s.state = s.set ? 'ready' : 'failed';
    s.error = s.set ? `Couldn’t draw it again, so it stays as it was. ${why}` : why;
  } finally {
    d.at(s.id, null);
    await d.save();
  }
}

/** who is in a place, by what the board says about it: only they have to be drawn before it is. (Nobody named: whoever there is) */
export function inPlace(board: Board, set: string): string[] {
  const b = board.sets.find((s) => s.id === set);
  const said = `${b?.brief ?? ''} ${b?.changes ?? ''} ${b?.shares ?? ''}`.toLowerCase();
  const named = board.cast.filter((c) => new RegExp(`(^|[^a-z0-9-])${c.id}($|[^a-z0-9-])`).test(said) || (c.name.length > 3 && said.includes(c.name.toLowerCase())));
  return (named.length ? named : board.cast).map((c) => c.id);
}
function castIn(j: Job, set: string): Record<string, Item> {
  const ids = new Set(inPlace(j.board!, set));
  return Object.fromEntries(Object.entries(j.cast).filter(([id]) => ids.has(id)));
}
