/**
 * Looking through the clips and photos for what the camera should do with them: where the people (or
 * whatever stands out) are, and how the clip's own camera moved, frame by frame. Read a block of seconds at
 * a time, in this browser, and kept by the file's content, so a clip is looked through once ever. Nothing is
 * sent anywhere.
 *
 *   sightOf       what is known of a clip or photo, and asking for more of it
 *   lookQuietly   have everything that is added read in the background, when nothing plays or renders
 *
 * What the camera then does with it: src/shot/follow.ts (keeping the subject in the frame) and
 * src/shot/steady.ts (taking out the shake).
 */
import { audioEngine } from '../audio/engine';
import type { ClipAsset, PhotoAsset } from '../core/types';
import { Desk } from '../depth/desk';
import { FrameReader, takeTurn } from '../depth/frames';
import { keyOfClip, keyOfPhoto } from '../depth/store';
import { useStudio } from '../state/store';
import { motionOf } from '../timing/read';
import { gridOf } from './interest';
import type { Look, Sight } from './types';

/** raised when what is kept changes: clips are then read again */
const VERSION = 1;
/** seconds of clip read at a time */
export const BLOCK = 8;
/** seconds between two looks at the picture */
const EVERY = 0.25;
/** what is kept is let go once there is more of it than this */
const MOST_KEPT = 3000;
const DB = 'hum-sight';
const STORE = 'blocks';

/* ───────── kept in the browser ───────── */

let opening: Promise<IDBDatabase | null> | null = null;
const open = () =>
  (opening ??= new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  }));

async function ask<T>(mode: IDBTransactionMode, make: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  const db = await open();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, mode);
      const req = make(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => resolve(undefined);
      tx.onabort = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

async function keep(key: string, s: Sight) {
  if (((await ask<number>('readonly', (st) => st.count())) ?? 0) > MOST_KEPT) await ask('readwrite', (st) => st.clear() as unknown as IDBRequest<unknown>);
  await ask('readwrite', (st) => st.put(s, key));
}

/* ───────── reading ───────── */

const desk = new Desk(() => new Worker(new URL('./sight.worker.ts', import.meta.url), { type: 'module' }), 'could not look through the clip');

/** how it is going, for scripted checks */
export const stats = { blocks: 0, frameMs: 0, peopleMs: 0, pictures: 0, worstMs: 0, error: '' };
if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__sight = stats;

const pause = (ms = 0) => new Promise<void>((r) => setTimeout(r, ms));

let finder: Promise<((picture: ImageData) => Promise<Uint8Array>) | null> | null = null;
/** who finds the people (null: that model can't load here; colours, sharpness and movement then say where to look) */
const people = () => (finder ??= import('../cutout/model').then((m) => m.peopleIn).catch(() => null));

/** the people in each small picture, one at a time with a breath between, so nothing on the page stutters */
async function masksOf(looks: Look[], w: number, h: number): Promise<(Uint8Array | null)[]> {
  const out: (Uint8Array | null)[] = [];
  let find = await people();
  for (const l of looks) {
    let m: Uint8Array | null = null;
    if (find)
      try {
        const t0 = performance.now();
        m = await find(new ImageData(l.rgba, w, h));
        const ms = performance.now() - t0;
        stats.pictures++;
        stats.peopleMs += (ms - stats.peopleMs) / stats.pictures;
        if (stats.pictures > 1) stats.worstMs = Math.max(stats.worstMs, ms);
      } catch (err) {
        stats.error = err instanceof Error ? err.message : String(err);
        find = null;
        finder = Promise.resolve(null);
      }
    out.push(m);
    await pause(audioEngine.playing ? 90 : 0);
  }
  return out;
}

interface Frames {
  times: Float32Array;
  x: Float32Array;
  y: Float32Array;
  turn: Float32Array;
  sure: Uint8Array;
  cuts: number[];
  looks: Look[];
  moved: (Float32Array | null)[];
  lw: number;
  lh: number;
  gw: number;
  gh: number;
}

async function judged(f: Frames, aspect: number): Promise<Sight> {
  const masks = await masksOf(f.looks, f.lw, f.lh);
  const got = await desk.ask<Pick<Sight, 'who' | 'pull' | 'tint' | 'people'>>({ type: 'interest', looks: f.looks, w: f.lw, h: f.lh, masks, moved: f.moved, gw: f.gw, gh: f.gh });
  return { v: VERSION, aspect, times: f.times, x: f.x, y: f.y, turn: f.turn, sure: f.sure, cuts: f.cuts, at: Float32Array.from(f.looks, (l) => l.at), gw: f.gw, gh: f.gh, who: got.who, pull: got.pull, tint: got.tint, people: got.people };
}

/** the clip the worker has open */
let opened: { id: string; ok: boolean } | null = null;

async function readBlock(c: ClipAsset, n: number): Promise<Sight> {
  const aspect = c.width / Math.max(1, c.height);
  const from = n * BLOCK;
  const to = Math.min(c.duration + 0.05, from + BLOCK);
  const t0 = performance.now();
  if (opened?.id !== c.id) {
    opened = null;
    const { ok } = await desk.ask<{ ok: boolean }>({ type: 'open', file: c.file, aspect });
    opened = { id: c.id, ok };
  }
  if (opened.ok) {
    try {
      const f = await desk.ask<Frames>({ type: 'frames', from, to, every: EVERY });
      stats.frameMs += ((performance.now() - t0) / Math.max(1, f.times.length) - stats.frameMs) / ++stats.blocks;
      return await judged(f, aspect);
    } catch (err) {
      stats.error = err instanceof Error ? err.message : String(err);
      opened = { id: c.id, ok: false };
    }
  }
  // a file that can't be decoded in order: a few pictures of it off a player. Its shake is left as it is
  return takeTurn(async () => {
    const r = new FrameReader(undefined, true);
    try {
      await r.open(c.url);
      const [gw, gh] = gridOf(aspect);
      const w = aspect >= 1 ? 256 : Math.max(2, Math.round((256 * aspect) / 2) * 2);
      const h = aspect >= 1 ? Math.max(2, Math.round(256 / aspect / 2) * 2) : 256;
      const small = document.createElement('canvas');
      small.width = w;
      small.height = h;
      const g = small.getContext('2d', { willReadFrequently: true })!;
      const looks: Look[] = [];
      for (let t = from; t < Math.min(to, r.duration - 0.03); t += EVERY * 2) {
        const at = await r.at(t + 0.004);
        const pic = await r.shrinker.picture();
        g.drawImage(pic, 0, 0, w, h);
        pic.close();
        looks.push({ at, rgba: g.getImageData(0, 0, w, h).data as Uint8ClampedArray<ArrayBuffer> });
        await pause();
      }
      const none = new Float32Array(0);
      return await judged({ times: none, x: none, y: none, turn: none, sure: new Uint8Array(0), cuts: [], looks, moved: looks.map(() => null), lw: w, lh: h, gw, gh }, aspect);
    } finally {
      r.close();
    }
  });
}

async function readStill(p: PhotoAsset): Promise<Sight> {
  const aspect = p.width / Math.max(1, p.height);
  const [gw, gh] = gridOf(aspect);
  const k = 256 / Math.max(p.width, p.height);
  const w = Math.max(2, Math.round((p.width * k) / 2) * 2);
  const h = Math.max(2, Math.round((p.height * k) / 2) * 2);
  // (halved first: one big step down skips points)
  const half = document.createElement('canvas');
  half.width = Math.min(p.width, w * 4);
  half.height = Math.min(p.height, h * 4);
  half.getContext('2d')!.drawImage(p.image, 0, 0, half.width, half.height);
  const small = document.createElement('canvas');
  small.width = w;
  small.height = h;
  const g = small.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(half, 0, 0, w, h);
  const none = new Float32Array(0);
  const looks: Look[] = [{ at: 0, rgba: g.getImageData(0, 0, w, h).data as Uint8ClampedArray<ArrayBuffer> }];
  return judged({ times: none, x: none, y: none, turn: none, sure: new Uint8Array(0), cuts: [], looks, moved: [null], lw: w, lh: h, gw, gh }, aspect);
}

/* ───────── one block at a time, what is waited for first ───────── */

interface Job {
  run: () => Promise<void>;
  hurry: boolean;
}
const jobs: Job[] = [];
let working = false;

/** nothing is read for its own sake while the song plays or a video renders */
const aside = () => audioEngine.playing || !!useStudio.getState().clip;

async function work() {
  if (working) return;
  working = true;
  try {
    while (jobs.length) {
      const i = jobs.findIndex((j) => j.hurry);
      if (i < 0 && aside()) {
        await pause(700);
        continue;
      }
      const [job] = jobs.splice(Math.max(0, i), 1);
      await job.run();
      await pause();
    }
  } finally {
    working = false;
  }
}

/* ───────── what is known ───────── */

export class SightReading {
  /** goes up when more is known */
  version = 0;
  private readonly blocks = new Map<number, Sight>();
  private readonly asked = new Map<number, { done: Promise<void>; job: Job }>();
  private key: Promise<string> | null = null;
  private joined = new Map<string, Sight>();

  constructor(
    private readonly asset: ClipAsset | PhotoAsset,
    private readonly still: boolean,
  ) {}

  private get duration() {
    return this.still ? 0 : (this.asset as ClipAsset).duration;
  }

  private span(from: number, to: number): [number, number] {
    if (this.still) return [0, 0];
    const last = Math.max(0, Math.ceil(this.duration / BLOCK - 1e-3) - 1);
    const n = (t: number) => Math.min(last, Math.max(0, Math.floor(t / BLOCK)));
    // (a second either side: a smooth path needs to know what comes before and after)
    return [n(from - 1), n(to + 1)];
  }

  has(from: number, to: number): boolean {
    const [a, b] = this.span(from, to);
    for (let n = a; n <= b; n++) if (!this.blocks.has(n)) return false;
    return true;
  }

  /** what was seen over a stretch of the clip (null: not all of it is read) */
  get(from: number, to: number): Sight | null {
    const [a, b] = this.span(from, to);
    const parts: Sight[] = [];
    for (let n = a; n <= b; n++) {
      const s = this.blocks.get(n);
      if (!s) return null;
      parts.push(s);
    }
    if (parts.length === 1) return parts[0];
    const key = `${a}-${b}`;
    let s = this.joined.get(key);
    if (!s) this.joined.set(key, (s = join(parts)));
    return s;
  }

  /** read a stretch (settles when it is, or can't be). `hurry`: something waits for it */
  need(from: number, to: number, hurry = true): Promise<void> {
    const [a, b] = this.span(from, to);
    const all: Promise<void>[] = [];
    for (let n = a; n <= b; n++) {
      if (this.blocks.has(n)) continue;
      let q = this.asked.get(n);
      if (!q) {
        let done = () => {};
        const job: Job = { hurry, run: () => this.one(n).finally(() => done()) };
        q = { done: new Promise<void>((r) => (done = r)), job };
        this.asked.set(n, q);
        jobs.push(job);
      } else if (hurry) q.job.hurry = true;
      all.push(q.done);
    }
    void work();
    return Promise.all(all).then(() => undefined);
  }

  /** read all of it, when there is time */
  quietly(): Promise<void> {
    return this.need(0, Math.max(0, this.duration - 1.01), false);
  }

  private async one(n: number) {
    try {
      this.key ??= this.still ? keyOfPhoto(this.asset as PhotoAsset) : keyOfClip((this.asset as ClipAsset).file, this.duration);
      const key = `${await this.key}:${n}`;
      const kept = await ask<Sight | undefined>('readonly', (s) => s.get(key));
      const s = kept?.v === VERSION ? kept : this.still ? await readStill(this.asset as PhotoAsset) : await readBlock(this.asset as ClipAsset, n);
      if (s !== kept) void keep(key, s);
      this.blocks.set(n, s);
      this.version++;
    } catch (err) {
      stats.error = err instanceof Error ? err.message : String(err);
      // (it can be asked for again, but nothing waits for it any more)
      this.asked.delete(n);
    }
  }
}

function join(parts: Sight[]): Sight {
  const floats = (get: (s: Sight) => Float32Array) => {
    const out = new Float32Array(parts.reduce((s, p) => s + get(p).length, 0));
    let o = 0;
    for (const p of parts) {
      out.set(get(p), o);
      o += get(p).length;
    }
    return out;
  };
  const bytes = (get: (s: Sight) => Uint8Array) => {
    const out = new Uint8Array(parts.reduce((s, p) => s + get(p).length, 0));
    let o = 0;
    for (const p of parts) {
      out.set(get(p), o);
      o += get(p).length;
    }
    return out;
  };
  const cuts: number[] = [];
  let before = 0;
  for (const p of parts) {
    cuts.push(...p.cuts.map((c) => c + before));
    before += p.times.length;
  }
  return { ...parts[0], times: floats((s) => s.times), x: floats((s) => s.x), y: floats((s) => s.y), turn: floats((s) => s.turn), sure: bytes((s) => s.sure), cuts, at: floats((s) => s.at), who: bytes((s) => s.who), pull: bytes((s) => s.pull), tint: bytes((s) => s.tint), people: floats((s) => s.people) };
}

const all = new Map<string, { asset: unknown; reading: SightReading }>();

export function sightOf(asset: ClipAsset | PhotoAsset): SightReading {
  const file = 'file' in asset ? asset.file : asset.image;
  const had = all.get(asset.id);
  if (had && had.asset === file) return had.reading;
  const reading = new SightReading(asset, !('file' in asset));
  all.set(asset.id, { asset: file, reading });
  return reading;
}

let listening = false;
/** from now on, whatever clips and photos there are get looked through when there is time (the reading of how a clip moves goes first: a Make waits for that) */
export function lookQuietly() {
  if (listening) return;
  listening = true;
  let waits: ReturnType<typeof setTimeout> | undefined;
  let waited = 0;
  const go = () => {
    waits = undefined;
    const s = useStudio.getState();
    if (s.clips.some((c) => !motionOf(c.id)) && waited++ < 40) {
      waits = setTimeout(go, 1500);
      return;
    }
    waited = 0;
    for (const c of s.clips) void sightOf(c).quietly();
    for (const p of s.photos) if (!p.builtin) void sightOf(p).quietly();
  };
  const soon = () => {
    waits ??= setTimeout(go, 3000);
  };
  useStudio.subscribe((s, was) => {
    if ((s.clips !== was.clips && s.clips.length) || (s.photos !== was.photos && s.photos.some((p) => !p.builtin))) soon();
    // what was taken out is forgotten
    if (s.clips !== was.clips || s.photos !== was.photos) for (const id of [...all.keys()]) if (!s.clips.some((c) => c.id === id) && !s.photos.some((p) => p.id === id)) all.delete(id);
  });
  if (useStudio.getState().clips.length || useStudio.getState().photos.some((p) => !p.builtin)) soon();
}
