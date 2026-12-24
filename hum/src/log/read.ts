/**
 * Logging what the person added, as an assistant editor does before anybody cuts: every clip is gone through
 * once (its shots, how good each second is, how it moves), every photo looked at, and files that show
 * nearly the same thing are found. Kept in this browser by the file's content. Nothing is sent anywhere.
 *
 *   logClip     log a clip (or remember it); its motion comes with it
 *   logOf       what is known of a clip or photo now
 *   allLogged   wait until everything there is has been logged and compared
 */
import type { ClipAsset, PhotoAsset } from '../core/types';
import { Desk } from '../depth/desk';
import { keyOfClip, keyOfPhoto } from '../depth/store';
import { useStudio } from '../state/store';
import { ask } from '../timing/store';
import type { ClipMotion } from '../timing/types';
import { smallOfLuma } from './cuts';
import { lookAt } from './look';
import { MOTION_VERSION } from './pass';
import { seekThrough } from './seek';
import type { Alike, AlikeIn } from './set';
import { LOG_VERSION, goodOf, photoLog } from './takes';
import type { ClipLog, PhotoLog } from './types';

let aside: () => boolean = () => false;
/** how many are waiting for everything to be logged: then nothing stands still (a render that waits would wait for ever) */
let wanted = 0;
const busy = () => !wanted && aside();
/** a reading under way stands still while this says so (timing/quiet.ts) */
export function standAside(when: () => boolean) {
  aside = when;
  // called once, as the app starts: from now on, files are held against each other whenever they come and go
  let soon = 0;
  useStudio.subscribe((s, was) => {
    if (s.photos === was.photos && s.clips === was.clips) return;
    clearTimeout(soon);
    soon = window.setTimeout(() => void compare(), 1200);
  });
}

const desk = new Desk(() => new Worker(new URL('./log.worker.ts', import.meta.url), { type: 'module' }), 'The clip reader failed to start');

interface Kept {
  log: ClipLog;
  motion: ClipMotion;
}

const clips = new Map<string, Kept>();
const photos = new Map<string, PhotoLog>();
const reading = new Map<string, Promise<Kept | null>>();
let groups: Alike = {};

// one clip at a time (but not in turn with the depth of them, which may take minutes)
let turn: Promise<unknown> = Promise.resolve();
function inTurn<T>(fn: () => Promise<T>): Promise<T> {
  const mine = turn.then(fn);
  turn = mine.catch(() => undefined);
  return mine;
}

async function through(c: Pick<ClipAsset, 'id' | 'url' | 'file' | 'duration' | 'width' | 'height'>): Promise<Kept> {
  // the worker is told to stand still while something else needs the decoder
  let held = false;
  const watch = setInterval(() => {
    if (busy() !== held) desk.tell({ type: 'hold', on: (held = !held) });
  }, 250);
  try {
    const { log, motion } = await desk.ask<Kept>({ type: 'read', file: c.file, width: c.width, height: c.height, duration: c.duration });
    return { log, motion };
  } catch (err) {
    console.info('[hum] a clip is read by asking a player:', err instanceof Error ? err.message : err);
    return await seekThrough(c, busy);
  } finally {
    clearInterval(watch);
    if (held) desk.tell({ type: 'hold', on: false });
  }
}

/** a clip's log and motion; null when it can't be read. Asked for twice, it is read once. */
export function logClip(c: Pick<ClipAsset, 'id' | 'url' | 'file' | 'duration' | 'width' | 'height'>): Promise<Kept | null> {
  const had = reading.get(c.id);
  // (a file may have come or gone since)
  if (had) return had.then((k) => compare().then(() => k));
  const p = (async () => {
    try {
      const key = `log:${await keyOfClip(c.file, c.duration)}`;
      const kept = await ask<Kept | undefined>('readonly', (s) => s.get(key));
      const fresh = kept?.log?.v === LOG_VERSION && kept.motion?.v === MOTION_VERSION;
      const got = fresh ? kept : await inTurn(() => through(c));
      if (!fresh) void ask('readwrite', (s) => s.put(got, key));
      clips.set(c.id, got);
      await compare();
      return got;
    } catch (err) {
      console.warn('[hum] a clip could not be logged', err);
      // (perhaps it can be later)
      reading.delete(c.id);
      return null;
    }
  })();
  reading.set(c.id, p);
  return p;
}

/** a photo is small enough to be looked at when it is asked about */
function logPhoto(p: PhotoAsset): PhotoLog | null {
  const had = photos.get(p.id);
  if (had) return had;
  try {
    const k = Math.min(1, 640 / Math.max(p.width, p.height));
    const w = Math.max(2, Math.round(p.width * k));
    const h = Math.max(2, Math.round(p.height * k));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(p.image, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data;
    const luma = new Float32Array(w * h);
    // (the tiny one is made from the bottom row up: see smallOfLuma)
    const up = new Float32Array(w * h);
    for (let i = 0; i < luma.length; i++) {
      luma[i] = 0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2];
      up[(h - 1 - Math.floor(i / w)) * w + (i % w)] = luma[i];
    }
    const log = photoLog(lookAt(luma, w, h), smallOfLuma(up, w, h, 0));
    c.width = c.height = 0;
    photos.set(p.id, log);
    return log;
  } catch {
    return null;
  }
}

const shapeOf = (w: number, h: number) => (w > h * 1.15 ? 1 : h > w * 1.15 ? 2 : 0);

let comparing: { of: string; done: Promise<void> } | null = null;
/** find which of the files logged so far show nearly the same thing */
function compare(): Promise<void> {
  const s = useStudio.getState();
  const own = s.photos.filter((p) => !p.builtin);
  const of = [...s.clips.filter((c) => clips.has(c.id)), ...own].map((x) => x.id).join();
  if (comparing?.of === of) return comparing.done;
  const done = (async () => {
    const sets: AlikeIn[] = s.clips.flatMap((c) => {
      const log = clips.get(c.id)?.log;
      return log ? [{ id: c.id, shape: shapeOf(c.width, c.height), takes: log.takes.map((t, k) => ({ seconds: t.to - t.from, prints: log.prints.filter((p) => p.take === k).map((p) => p.y) })) }] : [];
    });
    for (const p of own) {
      const log = logPhoto(p);
      if (log) sets.push({ id: p.id, shape: shapeOf(p.width, p.height), takes: [{ seconds: 1, prints: [log.print] }] });
      await new Promise((r) => setTimeout(r, 0));
    }
    if (sets.length > 1) {
      const got = await desk.ask<{ groups: Alike }>({ type: 'alike', sets }).catch(() => null);
      if (got && comparing?.of === of) groups = got.groups;
    } else groups = {};
  })();
  comparing = { of, done };
  return done;
}

/** One of a file's takes as the rest of Hum reads it (MediaNotes.takes) */
export interface Take {
  from: number;
  to: number;
  good: number;
}

/** What was measured in a clip or photo. A photo has no takes. */
export interface MediaLog {
  kind: 'clip' | 'photo';
  /** 0..1: how good the file is as a whole */
  good: number;
  /** the clip's own shots, in order; every one lies clear of the cuts either side */
  takes: (ClipLog['takes'][number] & Take)[];
  cuts: ClipLog['cuts'];
  /** the seconds of the clip in which something passes right in front of the lens */
  blocked?: [number, number][];
  /** files that show nearly the same thing share this */
  like?: string;
  /** of the files that share it, this is the best one */
  bestOfLike?: true;
  flaws: string[];
  bright: number;
  shake: number;
}

const goodOfId = (id: string) => {
  const c = clips.get(id)?.log;
  if (c) return goodOf(c);
  const p = photos.get(id);
  return p ? p.good : 0;
};

/** What was measured in a clip or photo: undefined when it isn't known (yet). Needs no notes from Claude. */
export function logOf(id: string): MediaLog | undefined {
  const s = useStudio.getState();
  const clip = clips.get(id)?.log;
  const p = clip ? undefined : s.photos.find((x) => x.id === id && !x.builtin);
  const photo = p ? logPhoto(p) : (photos.get(id) ?? null);
  if (!clip && !photo) return undefined;
  const g = groups[id];
  const like = g?.like;
  // (of equals, the one added first)
  const mates = like ? Object.keys(groups).filter((x) => groups[x].like === like && (s.clips.some((c) => c.id === x) || s.photos.some((q) => q.id === x))) : [];
  const best = mates.length ? mates.reduce((b, x) => (goodOfId(x) > goodOfId(b) + 0.05 ? x : b), mates[0]) : '';
  const shared = { good: goodOfId(id), ...(like && mates.length > 1 ? { like } : {}), ...(mates.length > 1 && best === id ? { bestOfLike: true as const } : {}) };
  if (clip) {
    const flaws = [...new Set(clip.takes.flatMap((t) => t.flaws))].filter((f) => clip.takes.filter((t) => t.flaws.includes(f)).length > clip.takes.length / 2);
    return { kind: 'clip', ...shared, takes: clip.takes.map((t, k) => ({ ...t, ...(g?.takes[k] ? { like: g.takes[k] } : {}) })), cuts: clip.cuts, ...(clip.blocked?.length ? { blocked: clip.blocked } : {}), flaws, bright: clip.bright, shake: clip.shake };
  }
  return { kind: 'photo', ...shared, takes: [], cuts: [], flaws: photo!.flaws, bright: photo!.bright, shake: 0 };
}

/** the whole log of a clip (how good every fifth of a second is, too) */
export const clipLogOf = (id: string): ClipLog | undefined => clips.get(id)?.log;

/** wait until every clip and photo there is has been logged and compared (a file that can't be is passed over) */
export async function allLogged(): Promise<void> {
  wanted++;
  try {
    await Promise.all(useStudio.getState().clips.map(logClip));
    await compare();
  } finally {
    wanted--;
  }
}

/** the photo's own key, for keeping what was seen in it (media.ts) */
export { keyOfPhoto };
