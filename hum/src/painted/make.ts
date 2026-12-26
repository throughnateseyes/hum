/**
 * "Draw this song": the job from the button to a playing video, everything cheap first (docs/LETTERING.md).
 *
 *   the words are checked → what the song is about, and what each line could be → three directions, each with
 *   a real drawn frame that has words in it → ONE IS PICKED → the board (which places, where in the song, where
 *   every line is written) → the rough cut: the whole song in flat blocks, playing, with its real words and
 *   camera → IT IS SAID YES TO, or changed → one finished place → YES → the rest, a few at a time
 *
 * draw.ts does each step; this decides what comes next. It stops and waits at the three yeses, unless the
 * person would rather not be asked (`auto`): then they are given by themselves, and only one direction is
 * worked out. From the rough cut on there is a video; places take their parts in it as they are drawn (play.ts).
 *
 * Each finished step is put away at once (keep.ts), so a stop, a reload or another song in between loses
 * nothing and nothing is asked twice. Nothing here ever starts by itself: only the person's press does.
 * A song drawn before there was a rough cut has none, and goes on without.
 *
 *   usePainting     what the screens show (src/ui/painted)
 *   openPainted     a song is loaded: what was drawn for it before comes back (state/tracks.ts)
 *   given…          an answer Claude gave somewhere else, taken as if the server had (byhand.ts, dev only)
 */
import { create } from 'zustand';
import type { TrackAnalysis } from '../core/types';
import type { VideoPlan } from '../state/plan';
import { originalOf, songKey } from '../state/planCache';
import { useStudio } from '../state/store';
import { askStep, CannotDraw, FAKE, StepFailed } from './ask';
import type { Brief, Spent } from './cleanWords';
import { bill, bodies, chosenOf, closeRoom, drawBoard, drawMember, drawPitch, drawRough, drawSet, inPlace, mendable, pictureOf, type Desk } from './draw';
import type { Board, PaintedWorld, Pitch, Staging } from './format';
import { erase, jobFrom, joined, keep, keepStill, newJobId, recall, recallStills, worldOf, type Job, type PitchJob, type SetJob, type Start, type Unread, type World } from './keep';
import { printOf } from './letters/lines';
import { dropPaintedLooks, isPainted, paintedPlan, worldIn } from './looks';
import { calm, r2, stopped, wordsSettled } from './song';
import { biggest, moved, restaged } from './sung';
import type { Tools } from './tools';

/** `choose`, `watch` (the rough cut) and `look` (the first finished place) wait for the person */
export type PaintStage = 'idle' | 'words' | 'research' | 'pitching' | 'choose' | 'board' | 'rough' | 'watch' | 'first' | 'look' | 'drawing' | 'done' | 'stopped' | 'failed';
export interface PitchSlot {
  id: string;
  state: 'drawing' | 'ready' | 'failed';
  /** there as soon as it is thought up, before its picture is drawn */
  pitch?: Pitch;
  /** the lines its picture shows, and what they are there */
  words?: Staging[];
  still?: string;
  error?: string;
}
export interface SetSlot {
  id: string;
  name: string;
  state: 'waiting' | 'drawing' | 'checking' | 'ready' | 'failed';
  still?: string;
  error?: string;
  note?: string;
  /** which look at it this is, while checking */
  round?: number;
  /** what plays (and is pictured) is its rough cut: it isn't drawn yet */
  rough?: boolean;
  /** lines that can't be read well enough on it as it is drawn */
  left?: Unread[];
}
export interface Painting {
  stage: PaintStage;
  /** what is happening right now, in plain words */
  line: string;
  /** the song it is for (track name) */
  song: string;
  wish?: string;
  brief: Brief | null;
  pitches: PitchSlot[];
  chosen: string | null;
  board: Board | null;
  sets: SetSlot[];
  /** every place is blocked in; lines that can't be read well enough there */
  hasRough: boolean;
  roughLeft: Unread[];
  /** the place that is finished before the others */
  first: string | null;
  /** nobody is asked; Claude looks at every place */
  auto: boolean;
  careful: boolean;
  /** what it has taken so far */
  spent: Spent | null;
  /** ms worked on it before `since`, and when this run began (null: not working now) */
  worked: number;
  since: number | null;
  /** stopped or failed: the stage it was at */
  from?: PaintStage;
  error: string;
  /** the painted video is the one that is on */
  playing: boolean;
  /** enough is drawn for a video */
  hasVideo: boolean;
  resumable: boolean;
  /** goes up with every place that is finished or drawn anew */
  drawn: number;
}

const NONE: Painting = { stage: 'idle', line: '', song: '', brief: null, pitches: [], chosen: null, board: null, sets: [], hasRough: false, roughLeft: [], first: null, auto: false, careful: false, spent: null, worked: 0, since: null, error: '', playing: false, hasVideo: false, resumable: false, drawn: 0 };
export const usePainting = create<Painting>(() => NONE);

/** how the person likes it done, for every song from now on */
export interface Ways {
  auto: boolean;
  careful: boolean;
}
const WAYS = 'hum-paint-ways';
export const usePaintWays = create<Ways>(() => {
  try {
    const w = JSON.parse(localStorage.getItem(WAYS) ?? '{}') as Partial<Ways>;
    return { auto: w.auto === true, careful: w.careful === true };
  } catch {
    return { auto: false, careful: false };
  }
});

/** directions, people and places drawn side by side */
const SIDE = 3;
/** a video goes on once the places of its first seconds are there */
const OPENING = 15;

interface Run {
  ctrl: AbortController;
  began: number;
  /** there is more to do than when the list was last read */
  wake: () => void;
}

let job: Job | null = null;
/** the song the job is for, as Hum heard it */
let song: TrackAnalysis | null = null;
let run: Run | null = null;
let stage: PaintStage = 'idle';
let from: PaintStage | undefined;
let error = '';
let line = '';
/** the places being drawn, and which look at each it is */
const busy = new Map<string, number>();
const stills = new Map<string, string>();
let drawn = 0;
/** jobs the person threw away: a step that ends late may not bring one back */
const thrown = new Set<string>();

/* ───────── what the screens see ───────── */

function show() {
  const j = job;
  if (!j) return usePainting.setState(NONE, true);
  const still = (what: string) => (stills.has(what) ? { still: stills.get(what) } : {});
  const slot = (p: PitchJob): PitchSlot => ({ id: p.id, state: p.ready ? 'ready' : p.error ? 'failed' : 'drawing', ...(p.pitch ? { pitch: p.pitch } : {}), ...(p.words?.length ? { words: p.words } : {}), ...still(`p|${p.id}`), ...(p.error ? { error: p.error } : {}) });
  const place = (s: SetJob): SetSlot => {
    const at = busy.get(s.id);
    return { id: s.id, name: nameOf(j, s.id), state: at === undefined ? s.state : at ? 'checking' : 'drawing', ...(at ? { round: at } : {}), ...still(`s|${s.id}`), ...(!s.set && j.rough ? { rough: true } : {}), ...(s.left?.length ? { left: s.left } : {}), ...(s.error ? { error: s.error } : {}), ...(s.note ? { note: s.note } : {}) };
  };
  usePainting.setState(
    {
      // (one that is ready can be picked while the others are still being worked out)
      stage: stage === 'pitching' && j.pitches.some((p) => p.ready) ? 'choose' : stage,
      line: run ? sayNow(j) : '',
      song: j.song,
      ...(j.wish ? { wish: j.wish } : {}),
      brief: j.brief ?? null,
      pitches: j.pitches.map(slot),
      chosen: j.chosen ?? null,
      board: j.board ?? null,
      sets: j.sets.map(place),
      hasRough: !!j.rough?.length,
      roughLeft: j.roughLeft ?? [],
      first: j.first ?? null,
      auto: !!j.auto,
      careful: !!j.careful,
      spent: j.spent ?? null,
      worked: j.worked,
      since: run?.began ?? null,
      ...(from ? { from } : {}),
      error,
      playing: playingNow(j),
      hasVideo: ready(j),
      resumable: !run && (stage === 'stopped' || stage === 'failed'),
      drawn,
    },
    true,
  );
}

const nameOf = (j: Job, id: string) => j.board?.sets.find((b) => b.id === id)?.name ?? id;

/** the line for what is going on, with a count that is true */
function sayNow(j: Job): string {
  if (line) return line;
  if (stage === 'pitching') {
    const left = j.pitches.filter((p) => !p.ready && !p.error);
    if (left.every((p) => p.pitch)) return left.length === 1 ? 'Painting its picture' : 'Painting the first pictures';
    return left.length === 1 ? 'Working out a direction' : `Working out ${left.length} directions`;
  }
  if (stage === 'first') return `Finishing “${nameOf(j, j.first ?? '')}” first`;
  const on = j.sets.filter((s) => busy.has(s.id));
  if (stage === 'done' && !on.length) return '';
  if (stage === 'done') return on.length === 1 ? `Drawing “${nameOf(j, on[0].id)}” again` : `Drawing ${on.length} places again`;
  return `Drawing the places: ${j.sets.filter((s) => s.state === 'ready' && !busy.has(s.id)).length} of ${j.sets.length} done`;
}

function playingNow(j: Job): boolean {
  const { plan, planOn } = useStudio.getState();
  return planOn && paintedPlan(plan) && plan.looks.some((id) => isPainted(id) && worldIn(id) === j.id);
}

function putStill(j: Job, what: string, b: Blob, save = true) {
  if (save && !thrown.has(j.id)) void keepStill(j.id, what, b);
  if (job !== j) return;
  const was = stills.get(what);
  if (was) URL.revokeObjectURL(was);
  stills.set(what, URL.createObjectURL(b));
  show();
}

let warned = false;
async function put(j: Job) {
  if (thrown.has(j.id) || (await keep(j)) || warned) return;
  warned = true;
  useStudio.getState().flash('This browser is out of room to keep the drawings. Save the song as a project so they aren’t lost');
}
let saving = 0;
function putLater(j: Job) {
  clearTimeout(saving);
  saving = window.setTimeout(() => void put(j), 600);
}

/* ───────── the job ───────── */

/** a few of them side by side; `next` is asked again whenever one is done or the run is woken */
async function pool(r: Run, next: () => (() => Promise<void>) | null) {
  const on = new Set<Promise<void>>();
  let broke: { e: unknown } | null = null;
  for (;;) {
    while (!broke && on.size < SIDE) {
      const go = next();
      if (!go) break;
      const p: Promise<void> = go()
        .catch((e: unknown) => {
          broke ??= { e };
        })
        .finally(() => on.delete(p));
      on.add(p);
    }
    if (!on.size) break;
    await Promise.race([...on, new Promise<void>((ok) => (r.wake = ok))]);
  }
  if (broke) throw (broke as { e: unknown }).e;
}

/** in the order the song needs them */
function inOrder(j: Job): SetJob[] {
  const at = (id: string) => {
    const i = j.board!.parts.findIndex((p) => p.set === id);
    return i < 0 ? 999 : i;
  };
  return [...j.sets].sort((x, y) => at(x.id) - at(y.id));
}

async function work() {
  if (run || !job || !song) return;
  const j = job;
  const a = song;
  const r: Run = { ctrl: new AbortController(), began: Date.now(), wake: () => undefined };
  run = r;
  const { signal } = r.ctrl;
  error = line = '';
  from = undefined;
  const step = (s: PaintStage, l = '') => {
    if (run !== r) return;
    stage = s;
    line = l;
    show();
  };
  try {
    step(underWay(j), 'Getting the paints out');
    const E = await (await import('./tools')).tools();
    const desk = deskFor(j, a, E, signal, r);
    if (!j.brief) {
      // nothing is made of words that may be wrong
      step('words', 'Checking the words and their times');
      await wordsSettled(signal);
      await wordsChecked(signal, !j.auto);
      step('research', 'Looking up the song and what it is about');
      const got = await askStep('paintResearch', bodies.paintResearch(j, a), signal, (x) => briefFrom(E, x), bill(j));
      j.brief = got.brief;
      j.ideas = got.starts;
      await put(j);
    }
    if (!j.chosen) {
      // (somebody who isn't asked gets one direction: the others would be drawn for nobody)
      if (!j.pitches.length) j.pitches = (j.auto ? [0] : [0, 1, 2]).map((i) => ({ id: `p${i + 1}`, ...(j.ideas?.[i] ? { start: j.ideas[i] } : {}) }));
      step('pitching');
      const taken = new Set<PitchJob>();
      await pool(r, () => {
        const p = j.pitches.find((x) => !x.ready && !x.error && !taken.has(x));
        if (!p) return null;
        taken.add(p);
        return () => drawPitch(desk, p).finally(() => taken.delete(p));
      });
      if (!j.pitches.some((p) => p.ready)) throw new StepFailed(j.pitches[0]?.error || 'None of the directions came out.');
      if (!j.auto) return step('choose');
      pick(j, j.pitches.find((p) => p.ready)!.id);
      await put(j);
    }
    const doing = j.finished ? 'done' : 'drawing';
    if (!j.board) {
      step('board', 'Choosing the places, and what every line is written on');
      const { style } = chosenOf(j);
      style.hand ??= E.plainHand(style);
      await drawBoard(desk);
    }
    if (blocked(j) && !j.finished) {
      if (roughToDo(j)) {
        step('rough', j.rough ? 'Changing the rough cut' : 'Blocking in the whole song');
        await drawRough(desk);
        if (!j.roughOk && mendable(j.roughLeft).length && !j.sets.some((x) => x.set)) {
          // what couldn't be moved about for nothing (a surface in the wrong spot) goes back once, before
          // anybody looks and before anything is drawn on top of it; after that it is the person's to say
          j.roughFix = true;
          step('rough', 'Making every line readable');
          await drawRough(desk);
        }
        drawn++;
      }
      await toStage(j, a, signal);
      if (!j.roughOk) {
        if (!j.auto) return step('watch');
        j.roughOk = true;
      }
      j.first ??= biggest(j.board!, j.brief.lines, a);
      const first = j.sets.find((x) => x.id === j.first) ?? j.sets[0];
      if (!j.firstOk) {
        if (first.state === 'waiting') {
          step('first', 'Drawing who is in the first place');
          await people(r, desk, inPlace(j.board!, first.id));
          step('first');
          await drawSet(desk, first);
          if (first.set) drawn++;
          await toStage(j, a, signal);
        }
        if (first.state === 'failed') throw new StepFailed(first.error || 'The first place didn’t come out.');
        if (!j.auto) return step('look');
        j.firstOk = true;
      }
      await put(j);
    }
    if (j.sets.some((s) => s.state === 'waiting')) {
      step(doing, 'Drawing the people and things that come back');
      await people(r, desk);
    }
    step(doing);
    const taken = new Set<string>();
    await pool(r, () => {
      const s = inOrder(j).find((x) => x.state === 'waiting' && !taken.has(x.id));
      if (!s) return null;
      taken.add(s.id);
      return async () => {
        try {
          const was = s.set;
          await drawSet(desk, s);
          if (s.set !== was) drawn++;
        } finally {
          taken.delete(s.id);
        }
        await toStage(j, a, signal);
      };
    });
    if (!j.sets.some((s) => s.set)) throw new StepFailed(j.sets[0]?.error || 'None of the places came out.');
    j.finished = true;
    step('done');
    await toStage(j, a, signal);
  } catch (e) {
    if (run !== r) return;
    const known = e instanceof StepFailed || e instanceof CannotDraw;
    if (!signal.aborted && !known) console.warn('[painted] the drawing stopped', e);
    const why = known ? e.message : 'Something went wrong while drawing. What is done is kept.';
    const at = stage;
    [stage, from] = settle(j);
    if (!signal.aborted) {
      error = why;
      // (one place that couldn't be drawn again doesn't undo a finished video)
      if (stage === 'done') useStudio.getState().flash(why);
      else [stage, from] = ['failed', at];
    }
  } finally {
    j.worked += Date.now() - r.began;
    if (run === r) {
      run = null;
      line = '';
      busy.clear();
      closeRoom();
      show();
    }
    await put(j);
  }
}

/** a job for the steps to work on. `r`: the run it belongs to, none for an answer that came from elsewhere */
function deskFor(j: Job, a: TrackAnalysis, E: Tools, signal: AbortSignal, r: Run | null): Desk {
  return {
    E,
    job: j,
    a,
    signal,
    save: async () => {
      await put(j);
      if (run === r) show();
    },
    still: (what, picture) => putStill(j, what, picture),
    at: (set, round) => {
      if (run !== r) return;
      if (round === null) busy.delete(set);
      else busy.set(set, round);
      show();
    },
  };
}

function briefFrom(E: Tools, x: Record<string, unknown>): { brief: Brief; starts: Start[] } | null {
  const b = E.cleanBrief(x.brief);
  return b && { brief: b.brief, starts: Array.isArray(x.starts) ? x.starts.filter((q): q is Start => !!q && typeof q === 'object').slice(0, 3) : [] };
}

/** the words of the song have been checked against the sound (state/words.ts), and by the person where that wasn't sure (`ask`) */
async function wordsChecked(signal: AbortSignal, ask: boolean) {
  // (trying the screens out is done with words nobody sings: &paintwords=1 checks them all the same)
  if (FAKE && new URLSearchParams(location.search).get('paintwords') !== '1') return;
  await (await import('../state/words')).readyWords(signal, { ask });
  if (signal.aborted) throw stopped();
}

/** those of the cast who are needed (all of them, when nobody is named) and aren't drawn yet */
async function people(r: Run, desk: Desk, who?: string[]) {
  const j = desk.job;
  const missing = j.board!.cast.filter((c) => (!who || who.includes(c.id)) && !j.cast[c.id] && !j.without.includes(c.id));
  await pool(r, () => {
    const c = missing.shift();
    return c ? () => drawMember(desk, c.id) : null;
  });
}

/** it goes by a rough cut (one begun before there was such a thing doesn't) */
const blocked = (j: Job) => !!j.board && (!!j.rough || j.board.words !== undefined);
const roughToDo = (j: Job) => !j.rough || !!j.roughNote || !!j.roughFix || !j.roughLeft;

/** what would be worked on now */
function underWay(j: Job): PaintStage {
  if (j.finished) return 'done';
  if (!j.brief) return 'words';
  if (!j.chosen) return 'pitching';
  if (!j.board) return 'board';
  if (blocked(j) && roughToDo(j)) return 'rough';
  if (blocked(j) && !j.roughOk) return 'watch';
  return blocked(j) && !j.firstOk ? 'first' : 'drawing';
}

/** where a job stands when nobody is working on it; what was under way is left so that it can be asked for again */
function settle(j: Job): [PaintStage, PaintStage?] {
  if (j.finished) {
    for (const s of j.sets) {
      if (s.state !== 'waiting') continue;
      s.state = s.set ? 'ready' : 'failed';
      if (!s.set) s.error = 'Stopped before it was drawn.';
      delete s.draft;
      delete s.note;
    }
    return ['done'];
  }
  if (!j.brief) return ['stopped', 'research'];
  if (j.chosen) {
    const at = underWay(j);
    if (at === 'watch') return ['watch'];
    if (at === 'first' && j.sets.find((s) => s.id === j.first)?.state === 'ready') return ['look'];
    return ['stopped', at];
  }
  if (!j.pitches.some((p) => p.ready)) return ['stopped', 'pitching'];
  for (const p of j.pitches) if (!p.ready) p.error ??= 'Stopped before it was drawn.';
  return ['choose'];
}

/** stop what is running: its answers are not taken any more */
function halt() {
  run?.ctrl.abort();
  run?.wake();
}

/** once the run under way has let go, go on from where the job is now */
async function afresh(j: Job) {
  while (run) {
    halt();
    await new Promise((r) => setTimeout(r, 30));
  }
  if (job === j) await work();
}

/** there is more to do: the run under way takes it up, or a new one starts */
function more() {
  show();
  if (run) run.wake();
  else void work();
}

/* ───────── on stage ───────── */

/** the places the song opens on have had their turn, and there is something to show */
function ready(j: Job): boolean {
  if (j.board && j.rough?.length) return true;
  if (!j.board || !j.sets.some((s) => s.state === 'ready' && s.set)) return false;
  const first = j.board.parts.filter((_, i) => i === 0 || (j.starts[i] ?? OPENING) < OPENING);
  return !!j.finished || first.every((p) => j.sets.find((s) => s.id === p.set)?.state !== 'waiting');
}

/** what is finished goes on: the video itself once its opening is there, later places into their parts */
async function toStage(j: Job, a: TrackAnalysis, signal: AbortSignal, now = false) {
  await calm(signal);
  if (!ready(j)) return;
  try {
    const [{ putWorld, warmNow }, play, { playedSets }, { paintedId }, { onStage }] = await Promise.all([import('./scenes'), import('./play'), import('./direct'), import('./looks'), import('./rough')]);
    const here = () => !signal.aborted && job === j && song === a;
    const kept = worldOf(j);
    if (!kept || !here()) return;
    // (what isn't drawn yet plays as it was blocked in)
    const w = onStage(kept);
    await putWorld(w);
    if (!here()) return;
    show();
    if (playingNow(j) && !now) return play.takeIn(w, a);
    if (j.off && !now) return;
    await warmNow(paintedId(w.id, playedSets(w, a)[0]));
    if (!here()) return;
    // (another place was finished meanwhile, and put it on)
    if (playingNow(j) && !now) return play.takeIn(w, a);
    play.goOn(w, a, {
      now,
      rough: !j.sets.some((s) => s.set),
      saved: j.plan,
      before: (p) => (j.before = p ?? undefined),
      on: () => {
        j.off = false;
        void put(j);
        show();
      },
    });
  } catch (e) {
    // the drawings are safe; only putting them on failed
    console.warn('[painted] could not put the drawn video on', e);
    useStudio.getState().flash('The drawn video couldn’t be put on. Try Play it');
  }
}

/** the drawn video of the loaded song with the person's changes, to be put on with the song (state/oneTap.ts) */
export async function drawnPlan(a: TrackAnalysis): Promise<VideoPlan | null> {
  const j = job;
  if (!j || song !== originalOf(a) || j.off || !ready(j)) return null;
  const w = worldOf(j);
  const of = song;
  return w && (await import('./play')).planOf((await import('./rough')).onStage(w), of, j.plan);
}

/** the last world that was put away, and its song: a project may still be writing it when the next song is on */
let shut: { of: TrackAnalysis; world: World | null } | null = null;
/** the world of this song, on now or just put away, to be saved with it */
export function worldFor(a: TrackAnalysis | null): PaintedWorld | null {
  if (!a) return null;
  const of = originalOf(a);
  return job && song === of ? worldOf(job) : shut?.of === of ? shut.world : null;
}

/* ───────── a song comes and goes ───────── */

function close() {
  if (!job) return;
  halt();
  run = null;
  closeRoom();
  busy.clear();
  // (loaded already if a world was up; another song's world may be up again by the time this runs)
  void import('./play').then((m) => !job && m.dropWaiting());
  void import('./scenes').then((m) => !job && m.dropWorld());
  dropPaintedLooks();
  if (song) shut = { of: song, world: worldOf(job) };
  job = song = null;
  stage = 'idle';
  from = undefined;
  error = line = '';
  drawn = 0;
  for (const u of stills.values()) URL.revokeObjectURL(u);
  stills.clear();
  show();
}

/** a world out of a project's file, made safe like anything that comes from outside */
export async function cleanGiven(raw: unknown): Promise<PaintedWorld | null> {
  if (!raw) return null;
  try {
    return (await (await import('./tools')).tools()).cleanWorld(raw)?.world ?? null;
  } catch (e) {
    console.warn('[painted] the world of this project could not be read', e);
    return null;
  }
}

/** a song never waits long for a browser that doesn't answer: it opens without its drawings */
const soonest = <T>(p: Promise<T | null>) => Promise.race([p, new Promise<null>((r) => setTimeout(r, 4000, null))]);

/** counts songs opened: one that was slow to come back may not land on the next */
let opened = 0;

/**
 * The song is loaded and heard: what was drawn for it before comes back, its places registered, before any
 * plan that plays them is looked at. `given`: the world of a project that is being opened (null: it has none),
 * `plays`: the project's video is the drawn one, `back`: the page only comes back to it. Asks nobody.
 */
export async function openPainted(name: string, a: TrackAnalysis, given?: PaintedWorld | null, o: { back?: boolean; plays?: boolean } = {}): Promise<void> {
  const turn = ++opened;
  close();
  const key = songKey(name, a);
  let j = await (given ? recall(key, given.id) : soonest(recall(key)));
  if (given) {
    const chosen = j?.pitches.find((p) => p.id === given.pitch.id);
    if (j && j.board && j.chosen === given.pitch.id && chosen?.pitch) j = joined(j, given, !!o.back);
    else {
      const made = jobFrom(given, key, { song: name, duration: a.duration, starts: a.sections.map((s) => r2(s.start)) }, (await import('./rough')).onStage(given).sets[0]);
      // the directions it was chosen from are still here, and what was on before it
      if (j && chosen?.pitch) Object.assign(made, { pitches: j.pitches, ideas: j.ideas, worked: j.worked, wish: j.wish, before: j.before });
      j = made;
    }
  }
  if (!j || turn !== opened) return;
  // (a project with another video of this song: that one is the one to play. One that has nothing to play
  // yet isn't off: its video goes on when it is there)
  if (given !== undefined) j.off = !o.plays && ready(j);
  const [at, was] = settle(j);
  const w = worldOf(j);
  if (w) {
    try {
      await (await import('./scenes')).putWorld((await import('./rough')).onStage(w));
    } catch (e) {
      console.warn('[painted] what was drawn could not be opened', e);
      return;
    }
    if (turn !== opened) return;
  }
  job = j;
  song = a;
  [stage, from] = [at, was];
  show();
  linesMoved(j);
  if (given) void put(j);
  void recallStills(j.id).then((all) => {
    for (const [what, b] of all) putStill(j, what, b, false);
    if (given) void missingStills(j);
  });
}

/** a world from another computer comes without the pictures the screens show of it: they are made here, once */
async function missingStills(j: Job) {
  const a = song;
  if (!a) return;
  const { signal } = new AbortController();
  try {
    const w = worldOf(j);
    for (const s of w ? (await import('./rough')).onStage(w).sets : []) {
      if (job !== j || run) break;
      if (stills.has(`s|${s.id}`)) continue;
      const b = await pictureOf({ job: j, a, signal }, chosenOf(j), s, j.cast, w!.board.words);
      if (b) putStill(j, `s|${s.id}`, b);
      if (b && s.id === j.board?.parts[0]?.set) putStill(j, `p|${j.chosen}`, b);
    }
  } catch (e) {
    console.warn('[painted] no pictures of the places for the screens', e);
  }
  if (!run) closeRoom();
}

/** the lyrics were put right after the lines were given their places: each is found again. (Other words altogether change nothing here) */
function linesMoved(j: Job) {
  const { lyrics } = useStudio.getState();
  const words = j.board?.words;
  if (!words?.length || !lyrics?.synced || !lyrics.lines.length) return;
  const prints = new Set(lyrics.lines.map((l) => printOf(l.text)));
  if (words.filter((w) => prints.has(w.print)).length < words.length / 2) return;
  const to = moved(words, lyrics.lines);
  if (!to) return;
  j.board = { ...j.board!, words: restaged(words, to) };
  for (const s of j.sets) if (s.words) s.words = restaged(s.words, to);
  // (a line that is longer now may not fit any more)
  if (!j.finished && !j.roughOk) delete j.roughLeft;
  putLater(j);
  show();
  if (song && playingNow(j)) void toStage(j, song, new AbortController().signal);
}

let leaving = false;
useStudio.subscribe((s, was) => {
  const j = job;
  if (!j) return;
  // another song, or none: this one's drawings go away with it (they are kept)
  if (!s.track || (was.analysis && s.analysis !== was.analysis && (!s.analysis || originalOf(s.analysis) !== song))) return close();
  if (s.lyrics !== was.lyrics) linesMoved(j);
  if (s.plan === was.plan && s.planOn === was.planOn) return;
  if (playingNow(j)) {
    if (s.plan !== j.plan || j.off) {
      j.plan = s.plan!;
      j.off = false;
      putLater(j);
    }
  } else if (s.plan && s.plan !== was.plan && paintedPlan(was.plan) && !j.off) {
    // another video was put on (Remake, a saved one): the drawn one is kept, and stays off until asked for
    j.off = true;
    putLater(j);
    if (!leaving) s.flash('Your drawn video is kept. Open Draw this song to put it back on');
  }
  show();
});

/* ───────── what the person can do ───────── */

const words = (s: string | undefined) => s?.trim().slice(0, 600) || undefined;

/** the button. A song half drawn is taken up where it was left; a finished one is put on */
export function drawThisSong(o: { wish?: string } = {}) {
  const s = useStudio.getState();
  const a = s.analysis ? originalOf(s.analysis) : null;
  if (!s.track || s.track.source === 'mic' || !a?.sections.length) return s.flash('Load a song first');
  if (run) return;
  if (job?.finished) return playPainted();
  if (!job) {
    job = blank(s.track.name, a, o.wish);
    song = a;
  }
  void work();
}

const blank = (name: string, a: TrackAnalysis, wish?: string): Job => ({ v: 1, id: newJobId(), key: songKey(name, a), song: name, duration: a.duration, starts: a.sections.map((x) => r2(x.start)), made: new Date().toISOString(), at: 0, worked: 0, wish: words(wish), ...usePaintWays.getState(), pitches: [], cast: {}, without: [], sets: [] });

/** this direction: the board, then every place. May be pressed while others are still being worked out */
export function choosePitch(id: string, o: { note?: string } = {}) {
  const j = job;
  if (!j?.pitches.find((p) => p.id === id)?.ready || j.chosen === id) return;
  if (j.chosen) return other(j, id, o.note);
  pick(j, id, o.note);
  void put(j);
  void afresh(j);
}

function pick(j: Job, id: string, note?: string) {
  j.chosen = id;
  j.note = words(note);
  // the ones that aren't done aren't wanted any more
  j.pitches = j.pitches.filter((p) => p.ready);
}

/** what comes after a direction: nothing of it is there yet */
const UNDRAWN = { board: undefined, rough: undefined, roughOk: undefined, roughNote: undefined, roughFix: undefined, roughLeft: undefined, first: undefined, firstOk: undefined, without: [], sets: [], finished: false, plan: undefined, off: false } satisfies Partial<Job>;

/** another direction after all: a world of its own, from the same research. The first one is thrown away */
function other(was: Job, id: string, note?: string) {
  const j: Job = { ...was, id: newJobId(), chosen: id, note: words(note), pitches: was.pitches.filter((p) => p.ready), ...UNDRAWN, cast: {} };
  const a = song;
  void (async () => {
    halt();
    run = null;
    const pictures = await recallStills(was.id);
    if (job !== was || !a) return;
    if (playingNow(was)) await putOff(was, a);
    if (job !== was) return;
    close();
    thrown.add(was.id);
    void erase(was.id);
    job = j;
    song = a;
    await put(j);
    for (const [what, b] of pictures) if (what.startsWith('p|')) putStill(j, what, b);
    if (job === j) await work();
  })();
}

/** three more, unlike the ones there are; those stay to choose from */
export function morePitches(note?: string) {
  const j = job;
  if (!j?.brief || j.chosen || j.pitches.length > 20) return;
  const n = Math.max(0, ...j.pitches.map((p) => Number(p.id.slice(1)) || 0));
  j.pitches = [...j.pitches, ...[1, 2, 3].map((i): PitchJob => ({ id: `p${n + i}`, note: words(note) }))];
  more();
}

/** the rough cut is right: the first place is finished next */
export function approveRough() {
  const j = job;
  if (!j?.rough || j.roughOk || run) return;
  j.roughOk = true;
  void put(j);
  more();
}
/** something in the rough cut should be different: only what that is about is blocked in again */
export function changeRough(note: string) {
  const j = job;
  if (!j?.rough || j.roughOk || run || !words(note)) return;
  j.roughNote = words(note);
  more();
}
/** the lines that can't be read there: one small question about just those */
export function mendRough() {
  const j = job;
  if (!j?.rough || j.roughOk || run || !mendable(j.roughLeft).length) return;
  j.roughFix = true;
  more();
}
/** not this direction after all: back to the choice, before anything dear was drawn */
export function backToDirections() {
  const j = job;
  const a = song;
  if (!j?.chosen || !a || run || j.sets.some((s) => s.set)) return;
  void (async () => {
    if (playingNow(j)) await putOff(j, a);
    if (job !== j || run) return;
    for (const s of j.sets) {
      const url = stills.get(`s|${s.id}`);
      if (url) URL.revokeObjectURL(url);
      stills.delete(`s|${s.id}`);
    }
    Object.assign(j, UNDRAWN, { cast: {}, sets: [], without: [], chosen: undefined, note: undefined });
    [stage, from] = settle(j);
    await put(j);
    show();
  })();
}
/** the first finished place is liked: the rest are drawn like it */
export function approveFirst() {
  const j = job;
  if (!j?.roughOk || j.firstOk || run || stage !== 'look') return;
  j.firstOk = true;
  void put(j);
  more();
}
/** how the person likes it done: for this song too, from here on */
export function setWays(w: Partial<Ways>) {
  usePaintWays.setState(w);
  try {
    localStorage.setItem(WAYS, JSON.stringify(usePaintWays.getState()));
  } catch {
    // (it holds for as long as the page is open)
  }
  if (!job || job.finished) return show();
  Object.assign(job, w);
  void put(job);
  show();
}

export function retryPitch(id: string) {
  const p = job?.pitches.find((x) => x.id === id);
  if (!p?.error || p.ready || job!.chosen) return;
  delete p.error;
  more();
}

/** a place again: `note` says what should be different in the drawing there is; `anew` draws it from nothing. Also for one that failed ('' then) */
export function redrawSet(id: string, note: string, anew = false) {
  const s = job?.sets.find((x) => x.id === id);
  if (!s || busy.has(id) || s.state === 'waiting') return;
  delete s.draft;
  delete s.error;
  s.note = words(note);
  s.anew = anew || !s.note || undefined;
  s.state = 'waiting';
  more();
}
export const retrySet = (id: string) => redrawSet(id, '');

/** corrected by the person: everything asked from now on goes by it. What is drawn stays */
export function editBrief(patch: Partial<Brief>) {
  const j = job;
  if (!j?.brief) return;
  j.brief = { ...j.brief, ...patch };
  putLater(j);
  show();
}

export const stopPainting = () => halt();

export function resumePainting() {
  if (!job || run) return;
  // what failed gets another go
  for (const s of job.sets) if (s.state === 'failed') Object.assign(s, { state: 'waiting', error: undefined });
  if (!job.chosen && !job.pitches.some((p) => p.ready)) for (const p of job.pitches) delete p.error;
  void work();
}

/** everything drawn for this song goes, and its space is free again */
export async function startOver() {
  const j = job;
  const a = song;
  if (!j || !a) return;
  halt();
  run = null;
  thrown.add(j.id);
  if (playingNow(j)) await putOff(j, a);
  if (job === j) close();
  await erase(j.id);
}

/** the drawn video on, from the top */
export function playPainted() {
  if (job && song) void toStage(job, song, new AbortController().signal, true);
}

/** another video instead: the one there was before, or one planned here. The drawn one is kept */
export function leavePainted() {
  if (job && song) void putOff(job, song);
}
async function putOff(j: Job, a: TrackAnalysis) {
  leaving = true;
  try {
    j.off = true;
    await (await import('./play')).leave(a, j.before);
  } finally {
    leaving = false;
    putLater(j);
  }
}

/* ───────── answers from elsewhere (byhand.ts) ───────── */

/** the job as it is, for an answer that didn't come from the server. A new one when there is none and `fresh`. Null: why not */
export async function byHand(fresh = false): Promise<{ desk: Desk; put(): Promise<void> } | string> {
  const { analysis, track } = useStudio.getState();
  const a = analysis ? originalOf(analysis) : null;
  if (!track || !a?.sections.length) return 'Load the song first.';
  if (run) return 'It is being drawn right now: stop that first.';
  if (job && fresh) return 'Something is drawn for this song already: startOver() first.';
  if (!job && !fresh) return 'There is no brief for this song yet: givenBrief first.';
  const E = await (await import('./tools')).tools();
  if (run || originalOf(useStudio.getState().analysis ?? a) !== a) return 'The song changed meanwhile.';
  job ??= blank(track.name, a);
  song = a;
  const j = job;
  return {
    desk: deskFor(j, a, E, new AbortController().signal, null),
    async put() {
      if (job !== j || run) return;
      if (blocked(j) && j.sets.length && j.sets.every((s) => s.set)) Object.assign(j, { finished: true, roughOk: true, firstOk: true });
      [stage, from] = settle(j);
      drawn++;
      await put(j);
      show();
      closeRoom();
      await toStage(j, a, new AbortController().signal);
    },
  };
}

/** (never in a built Hum) */
type Hand = typeof import('./byhand');
const hand = (): Promise<Hand> => (import.meta.env.DEV ? import('./byhand') : Promise.reject(new Error('Only while developing.')));
export const asked: Hand['asked'] = async (...x) => (await hand()).asked(...x);
export const givenBrief: Hand['givenBrief'] = async (...x) => (await hand()).givenBrief(...x);
export const givenPitches: Hand['givenPitches'] = async (...x) => (await hand()).givenPitches(...x);
export const givenBoard: Hand['givenBoard'] = async (...x) => (await hand()).givenBoard(...x);
export const givenRough: Hand['givenRough'] = async (...x) => (await hand()).givenRough(...x);
export const givenCast: Hand['givenCast'] = async (...x) => (await hand()).givenCast(...x);
export const givenSet: Hand['givenSet'] = async (...x) => (await hand()).givenSet(...x);
/** a brief and directions that were made already, then on from there on the page: `choose` (0, 1, 2) picks as the person would */
export async function startFrom(o: { research: unknown; pitches: unknown[]; choose?: number; note?: string }): Promise<string> {
  const h = await hand();
  const all = [await h.givenBrief(o.research)];
  if (all[0].ok) all.push(await h.givenPitches(o.pitches, o));
  if (all.every((g) => g.ok) && o.choose !== undefined && job?.chosen) void work();
  return all.flatMap((g) => [g.say, ...g.faults]).join('\n');
}
