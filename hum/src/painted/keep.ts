/**
 * Keeping what was drawn for a song, in the browser's IndexedDB (a database of its own), on this computer
 * only. Drawing a song takes a good while and is never done twice for nothing, so every finished step is
 * put away as soon as it is there: a reload, a stop or another song in between loses nothing.
 *
 *   recall     what was drawn for a song (finished or half way)
 *   keep       put it away
 *   erase      forget it, its stills too: the space is free again
 *   keepStill, recallStills   the pictures the screens show of it
 *   worldOf    the world as it stands: every place that is finished, and the rough cut of all of them
 *   jobFrom    a world that came with a project, as a finished job
 *
 * Everything fails quietly, but `keep` says whether it worked.
 */
import type { VideoPlan } from '../state/plan';
import type { Brief, Spent } from './cleanWords';
import type { Board, Item, PaintedSet, PaintedWorld, Pitch, RoughSet, Staging } from './format';
import type { WordFault } from './letters/types';

const DB = 'hum-painted';
const JOBS = 'jobs';
const STILLS = 'stills';

/** a starting point the research made for this song (server/steps/painted.ts): handed back as it came */
export type Start = Record<string, unknown>;

export interface PitchJob {
  id: string;
  /** drawn from this; one asked for later makes up its own */
  start?: Start;
  note?: string;
  pitch?: Pitch;
  /** which lines its key picture shows, and where */
  words?: Staging[];
  /** its key picture has been drawn */
  ready?: boolean;
  error?: string;
}

/** a line somebody watching can't read, as the free checks have it (letters/check.ts) */
export type Unread = Pick<WordFault, 'line' | 'set' | 'shape' | 'what' | 'mend'>;

/** a place on its way: what is best so far, and the version that nobody has looked at yet */
export interface Draft {
  best?: PaintedSet;
  next?: PaintedSet;
  /** the lines, as they stand on the best */
  words?: Staging[];
  /** how often it was looked at */
  round: number;
  /** what was said about it then */
  said: string[];
}
export interface SetJob {
  id: string;
  /** the place as it is on stage */
  set?: PaintedSet;
  draft?: Draft;
  /** what was asked when it was sent back */
  note?: string;
  /** it is drawn again from nothing, not only changed */
  anew?: boolean;
  /** its lines as they stand on this very drawing: a few may have been moved about so that they can be read. The board keeps where they were meant to be */
  words?: Staging[];
  /** lines that can't be read well enough in it, as it is drawn */
  left?: Unread[];
  error?: string;
  state: 'waiting' | 'ready' | 'failed';
}

export interface Job {
  v: 1;
  /** also the world's id: letters and digits */
  id: string;
  /** the song it is for (planCache songKey), its name and its length */
  key: string;
  song: string;
  duration: number;
  starts: number[];
  made: string;
  /** last changed */
  at: number;
  /** ms worked on it */
  worked: number;
  wish?: string;
  brief?: Brief;
  ideas?: Start[];
  pitches: PitchJob[];
  chosen?: string;
  /** what was asked when the direction was chosen */
  note?: string;
  board?: Board;
  /** every place blocked in, and whether the person has said yes to it. (A song drawn before there was one has none) */
  rough?: RoughSet[];
  roughOk?: boolean;
  /** what should be different in it, still to be done */
  roughNote?: string;
  /** the lines below are to be put right */
  roughFix?: boolean;
  /** lines that can't be read well enough in it */
  roughLeft?: Unread[];
  /** the place that is finished before the others, and whether the person has said yes to it */
  first?: string;
  firstOk?: boolean;
  /** nobody is asked: every yes is given by itself */
  auto?: boolean;
  /** Claude looks at every finished place, not only at those the checks find something in */
  careful?: boolean;
  /** what it has taken so far */
  spent?: Spent;
  cast: Record<string, Item>;
  /** members that would not come out: the places are drawn without them */
  without: string[];
  sets: SetJob[];
  /** every place has had its turn */
  finished?: boolean;
  /** the painted video with the person's changes, and the one that was on before it */
  plan?: VideoPlan;
  before?: VideoPlan;
  /** the person put another video on instead: it isn't put on by itself */
  off?: boolean;
}

let opening: Promise<IDBDatabase | null> | null = null;
function open(): Promise<IDBDatabase | null> {
  opening ??= new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(JOBS, { keyPath: 'id' }).createIndex('key', 'key');
        req.result.createObjectStore(STILLS);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return opening;
}

async function ask<T>(stores: string[], mode: IDBTransactionMode, make: (tx: IDBTransaction) => IDBRequest<T> | void): Promise<{ ok: boolean; value?: T }> {
  const db = await open();
  if (!db) return { ok: false };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(stores, mode);
      const req = make(tx);
      tx.oncomplete = () => resolve({ ok: true, value: req ? req.result : undefined });
      tx.onerror = () => resolve({ ok: false });
      tx.onabort = () => resolve({ ok: false });
    } catch {
      resolve({ ok: false });
    }
  });
}

const okJob = (j: unknown): j is Job => {
  const v = j as Job | null;
  return !!v && v.v === 1 && typeof v.id === 'string' && Array.isArray(v.pitches) && Array.isArray(v.sets) && !!v.cast;
};

/** the last one worked on for this song (`id`: that very one) */
export async function recall(key: string, id?: string): Promise<Job | null> {
  const r = await ask<Job[]>([JOBS], 'readonly', (tx) => tx.objectStore(JOBS).index('key').getAll(key));
  const all = (r.value ?? []).filter(okJob).filter((j) => !id || j.id === id);
  return all.sort((a, b) => b.at - a.at)[0] ?? null;
}

export async function keep(job: Job): Promise<boolean> {
  job.at = Date.now();
  return (await ask([JOBS], 'readwrite', (tx) => tx.objectStore(JOBS).put(job))).ok;
}

const stillsOf = (id: string) => IDBKeyRange.bound(`${id}|`, `${id}|\uffff`);

export async function erase(id: string): Promise<void> {
  await ask([JOBS, STILLS], 'readwrite', (tx) => {
    tx.objectStore(JOBS).delete(id);
    tx.objectStore(STILLS).delete(stillsOf(id));
  });
}

/** `what`: `p|<pitch>` or `s|<place>` */
export const keepStill = (id: string, what: string, picture: Blob) => ask([STILLS], 'readwrite', (tx) => tx.objectStore(STILLS).put(picture, `${id}|${what}`));

export async function recallStills(id: string): Promise<Map<string, Blob>> {
  const out = new Map<string, Blob>();
  const keys = (await ask<IDBValidKey[]>([STILLS], 'readonly', (tx) => tx.objectStore(STILLS).getAllKeys(stillsOf(id)))).value ?? [];
  const blobs = (await ask<unknown[]>([STILLS], 'readonly', (tx) => tx.objectStore(STILLS).getAll(stillsOf(id)))).value ?? [];
  keys.forEach((k, i) => {
    const b = blobs[i];
    if (b instanceof Blob) out.set(String(k).slice(id.length + 1), b);
  });
  return out;
}

/** short, and never the same twice */
export const newJobId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export type World = PaintedWorld & { spent?: Spent };

/** the world as it stands (null: no place is finished yet, nor blocked in) */
export function worldOf(job: Job): World | null {
  const pitch = job.pitches.find((p) => p.id === job.chosen)?.pitch;
  const sets = job.sets.flatMap((s) => s.set ?? []);
  if (!job.brief || !pitch || !job.board || !(sets.length || job.rough?.length)) return null;
  const { key: _key, ...rest } = pitch;
  const own = new Map(job.sets.flatMap((s) => (s.set ? (s.words ?? []) : [])).map((w) => [w.line, w]));
  const board = job.board.words && own.size ? { ...job.board, words: job.board.words.map((w) => (own.get(w.line)?.set === w.set ? own.get(w.line)! : w)) } : job.board;
  return { v: 1, id: job.id, song: job.song, duration: job.duration, starts: job.starts, made: job.made, brief: job.brief, pitch: rest, board, cast: job.cast, sets, ...(job.rough?.length ? { rough: job.rough } : {}), ...(job.spent ? { spent: job.spent } : {}) };
}

/**
 * A project is opened whose world was drawn in this browser. The file's places are the ones it was opened
 * for, so they count; everything the browser has on top (places drawn since, drafts, what is still to do)
 * stays. `back`: the page only comes back to where it was, so what is here is at least as new as the file.
 */
export function joined(here: Job, w: World, back: boolean): Job {
  const j: Job = { ...here, cast: back ? { ...w.cast, ...here.cast } : { ...here.cast, ...w.cast }, sets: here.sets.map((s) => ({ ...s })) };
  j.without = here.without.filter((id) => !j.cast[id]);
  for (const set of w.sets) {
    const s = j.sets.find((x) => x.id === set.id);
    if (!s) j.sets.push({ id: set.id, set, state: 'ready' });
    else if (!s.set || !back) {
      s.set = set;
      // (one that is being drawn anew goes on from there)
      if (!s.note && !s.draft) s.state = 'ready';
      delete s.error;
    }
  }
  if (!back) {
    const pitch = j.pitches.find((p) => p.id === w.pitch.id)?.pitch;
    j.brief = w.brief;
    j.board = w.board;
    if (w.rough) j.rough = w.rough;
    if (pitch) j.pitches = j.pitches.map((p) => (p.id === w.pitch.id ? { ...p, pitch: { ...w.pitch, key: pitch.key } } : p));
  }
  return j;
}

/** a world that came with a project (already cleaned). Places its board names and it doesn't have can still be drawn. `first`: a picture of it, for its direction */
export function jobFrom(w: World, key: string, at: { song: string; duration: number; starts: number[] }, first: PaintedSet): Job {
  // saved on the way, as a rough cut or with one place drawn: it goes on from there
  const drawn = w.sets.length;
  const under = !!w.rough && w.board.sets.some((b) => !w.sets.some((s) => s.id === b.id));
  return {
    v: 1,
    id: w.id,
    key,
    song: at.song,
    duration: at.duration,
    starts: w.starts ?? at.starts,
    made: w.made,
    at: Date.now(),
    worked: 0,
    brief: w.brief,
    pitches: [{ id: w.pitch.id, pitch: { ...w.pitch, key: first }, ready: true }],
    chosen: w.pitch.id,
    board: w.board,
    cast: w.cast,
    // (on the way they simply haven't been drawn yet; in a finished one the video went on without them)
    without: under ? [] : w.board.cast.filter((c) => !w.cast[c.id]).map((c) => c.id),
    sets: w.board.sets.map((b) => {
      const set = w.sets.find((s) => s.id === b.id);
      return set ? { id: b.id, set, state: 'ready' } : under ? { id: b.id, state: 'waiting' } : { id: b.id, state: 'failed', error: 'It wasn’t finished when this project was saved.' };
    }),
    ...(w.rough ? { rough: w.rough, roughOk: drawn > 0, firstOk: drawn > 1 || !under, ...(drawn ? { first: w.sets[0].id } : {}) } : {}),
    ...(w.spent ? { spent: w.spent } : {}),
    finished: !under,
  };
}
