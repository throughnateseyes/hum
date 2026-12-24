/**
 * Reading how the clips and photos are lit, so they can be developed (develop.ts). A clip is gone through
 * once, decoded or on a player of its own, a picture every second or less; where its light changes from one picture to
 * the next (a cut inside the clip) the exact frame is looked for. The sums are done in a worker. What was
 * found is kept in this browser by the file's content, so it is read once ever, and nothing is sent anywhere.
 *
 *   lightOf    how a clip or photo is lit, once it has been read
 *   needLight  read it now (a render waits for this)
 *   readQuietly  read whatever there is in the background
 */
import type { ClipAsset, PhotoAsset } from '../core/types';
import { Desk } from '../depth/desk';
import { keyOfClip, keyOfPhoto } from '../depth/store';
import { apartness, pooled, type Measure, type Sample } from './developMeasure';
import { Footage } from './footage';
import { plainFrame } from './hdr';

/** a stretch of a clip under one light */
export interface Stretch {
  from: number;
  to: number;
  /** the whole of it */
  all: Measure;
  /** where its light changes as it goes: what it is like at each of these seconds (empty: the same all through) */
  keys: { t: number; m: Measure }[];
}

export interface Light {
  v: number;
  stretches: Stretch[];
  /** tiny copies of a few moments (RGB, TINY_W x TINY_H each), for the palette, with the second of each */
  tiny: { t: number; rgb: Uint8Array }[];
}

/** raised when the measuring changes: files are then read again */
const VERSION = 2;
const DB = 'hum-develop';
const STORE = 'lights';
/** seconds between two pictures (longer in a clip that would take more than MOST of them) */
const STEP = 0.7;
const MOST = 160;
/** how different two pictures have to be for the light to have changed between them */
const APART = 0.2;
/** how often a clip that can't be read is gone at */
const TRIES = 3;
/** a light that changes as it goes is followed at this pace, s */
const PACE = 2.5;

const desk = new Desk(() => new Worker(new URL('./develop.worker.ts', import.meta.url), { type: 'module' }), 'Reading the light of a clip failed to start');

/* ───────── keeping ───────── */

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

/* ───────── reading ───────── */

/** how a reading nobody waits for goes: as it can, a picture now and then (the song plays), or not at all (a render has the decoder) */
export type Pace = 'go' | 'slow' | 'stop';
let pace: () => Pace = () => 'go';
/** how many readings somebody is waiting for: then none of them stands aside */
let wanted = 0;
const calm = async () => {
  if (!wanted && pace() === 'slow') for (let i = 0; i < 2 && !wanted; i++) await new Promise((r) => setTimeout(r, 100));
  while (!wanted && pace() === 'stop') await new Promise((r) => setTimeout(r, 300));
};

const sampled = (frame: VideoFrame | ImageBitmap, t: number, fine: boolean) => desk.ask<{ sample: Sample }>({ frame, t, fine }, [frame]).then((m) => m.sample);

/** one light, or one that changes as it goes? */
function stretchOf(from: number, to: number, all: Sample[]): Stretch {
  const whole = pooled(all);
  const keys: Stretch['keys'] = [];
  const n = Math.floor((to - from) / PACE);
  if (n >= 2 && all.length >= 6) {
    for (let i = 0; i <= n; i++) {
      const t = from + ((to - from) * i) / n;
      const near = all.filter((s) => Math.abs(s.t - t) <= PACE * 0.8);
      if (near.length) keys.push({ t, m: pooled(near) });
    }
    const spread = (get: (m: Measure) => number) => Math.max(...keys.map((k) => get(k.m))) - Math.min(...keys.map((k) => get(k.m)));
    if (Math.max(spread((m) => m.p[4]), spread((m) => m.p[5]) * 0.8, spread((m) => m.cast[0]), spread((m) => m.cast[1])) < 0.13) keys.length = 0;
  }
  return { from, to, all: whole, keys };
}

type Take = (t: number, fine: boolean) => Promise<Sample>;

/** a clip opened on a player of its own, for as long as `go` looks at it */
async function onPlayer(c: Pick<ClipAsset, 'url' | 'file'>, go: (take: Take, duration: number) => Promise<Light>): Promise<Light> {
  const f = new Footage();
  // decoded where the clip can be: a player on a busy computer may not get to a picture in time
  f.byFrame();
  try {
    await Promise.race([f.load(c.url, c.file), new Promise((_, no) => setTimeout(() => no(new Error('it did not open within 30 s')), 30000))]);
    return await go(async (t, fine) => {
      await calm();
      // (a busy computer can take its time over one, and say it is there with the picture before still showing)
      let frame: VideoFrame | ImageBitmap | null = null;
      for (let tries = 1; !frame; tries++) {
        if (await f.land(t)) {
          const shown = f.texture.image as HTMLVideoElement | VideoFrame;
          const got = typeof VideoFrame === 'undefined' ? await createImageBitmap(f.video) : new VideoFrame(shown);
          if (tries > 3 || !('timestamp' in got) || Math.abs(got.timestamp / 1e6 - t) < 0.3) frame = 'timestamp' in got ? plainFrame(got) : got;
          else {
            got.close();
            await new Promise((r) => setTimeout(r, 100));
          }
        } else if (tries > 6) throw new Error(`it could not be decoded, and its player did not get to ${t.toFixed(2)} s in ${tries} tries (ready ${f.video.readyState}, ${f.video.seeking ? 'still seeking' : 'not seeking'})`);
      }
      const at = f.mark()?.at ?? t;
      return sampled(frame, Math.abs(at - t) < 0.3 ? at : t, fine);
    }, f.duration);
  } finally {
    f.close();
  }
}

/** a first idea of a clip, from a few moments of it */
const glance = (c: Pick<ClipAsset, 'url' | 'file'>) =>
  onPlayer(c, async (take, duration) => {
    const samples: Sample[] = [];
    for (const u of [0.12, 0.38, 0.62, 0.88]) samples.push(await take(u * duration, true));
    return { v: VERSION, stretches: [{ from: 0, to: 1e9, all: pooled(samples), keys: [] }], tiny: samples.map((s) => ({ t: s.t, rgb: s.tiny })) };
  });

const readClip = (c: Pick<ClipAsset, 'url' | 'file'>) =>
  onPlayer(c, async (take, duration) => {
    const n = Math.max(4, Math.min(MOST, Math.ceil(duration / STEP)));
    const samples: Sample[] = [];
    for (let i = 0; i < n; i++) samples.push(await take(((i + 0.5) * duration) / n, true));
    // a cut inside the clip: between two pictures that have nothing in common, down to the frame
    const cuts: number[] = [];
    const parts: Sample[][] = [[samples[0]]];
    for (let i = 1; i < n; i++) {
      let a = samples[i - 1];
      let b = samples[i];
      if (apartness(a, b) > APART) {
        const [first, last] = [a, b];
        for (let k = 0; k < 9 && b.t - a.t > 0.05; k++) {
          const m = await take((a.t + b.t) / 2, false);
          if (m.t <= a.t + 1e-3 || m.t >= b.t - 1e-3) break;
          if (apartness(first, m) < apartness(m, last)) a = m;
          else b = m;
        }
        // (a pan into the sun changes it as much, but not from one frame to the next)
        if (apartness(a, b) > APART * 0.7) {
          cuts.push(b.t);
          parts.push([]);
        }
      }
      parts[parts.length - 1].push(samples[i]);
    }
    const ends = [0, ...cuts, 1e9];
    const some = [0.1, 0.3, 0.5, 0.7, 0.9].map((u) => samples[Math.min(n - 1, Math.floor(u * n))]);
    return {
      v: VERSION,
      stretches: parts.map((p, i) => stretchOf(ends[i], Math.min(ends[i + 1], Math.max(duration, ends[i])), p)).map((s, i) => ({ ...s, to: ends[i + 1] })),
      tiny: [...new Set(some)].map((s) => ({ t: s.t, rgb: s.tiny })),
    };
  });

async function readPhoto(p: Pick<PhotoAsset, 'image'>): Promise<Light> {
  const s = await sampled(await createImageBitmap(p.image), 0, true);
  return { v: VERSION, stretches: [{ from: 0, to: 1e9, all: pooled([s]), keys: [] }], tiny: [{ t: 0, rgb: s.tiny }] };
}

/* ───────── what is known ───────── */

type Asset = ClipAsset | PhotoAsset;
const isClip = (x: Asset): x is ClipAsset => 'file' in x && 'duration' in x;

const known = new Map<string, Light>();
/** first ideas, shown while the song plays until the clip has been gone through (a render waits for that) */
const rough = new Map<string, Light>();
const reading = new Map<string, Promise<Light | null>>();
// one at a time
let turn: Promise<unknown> = Promise.resolve();

export const lightOf = (id: string): Light | undefined => known.get(id) ?? rough.get(id);
/** which reading of it that is: `~` a first idea */
export const lightKey = (id: string): string => (known.has(id) ? id : rough.has(id) ? `${id}~` : '');

/** go through a clip, and again a while later if that fails (a render waits for it) */
async function patiently(c: ClipAsset): Promise<Light> {
  for (let tries = 1; ; tries++) {
    try {
      return await readClip(c);
    } catch (err) {
      if (tries >= TRIES || !reading.has(c.id)) throw err;
      console.warn(`[hum] the light of “${c.name}” could not be read (try ${tries} of ${TRIES}); trying again`, err);
      await new Promise((r) => setTimeout(r, 1500 * tries));
    }
  }
}

/** `first`: with a first idea of it before that */
function read(x: Asset, first = false): Promise<Light | null> {
  const had = reading.get(x.id);
  if (had) return had;
  const p = (async () => {
    try {
      const key = await (isClip(x) ? keyOfClip(x.file, x.duration) : keyOfPhoto(x));
      let light = await ask<Light | undefined>('readonly', (s) => s.get(key));
      if (light?.v !== VERSION) {
        if (first && isClip(x)) {
          const quick = turn.then(() => glance(x));
          turn = quick.catch(() => undefined);
          const g = await quick.catch(() => null);
          if (g && reading.has(x.id)) rough.set(x.id, g);
        }
        const mine = turn.then(() => (isClip(x) ? patiently(x) : readPhoto(x)));
        turn = mine.catch(() => undefined);
        light = await mine;
        void ask('readwrite', (s) => s.put(light, key));
      }
      known.set(x.id, light);
      return light;
    } catch (err) {
      // better a first idea of it than none
      if (isClip(x) && !rough.has(x.id) && reading.has(x.id)) await glance(x).then((g) => rough.set(x.id, g)).catch(() => undefined);
      console.warn(`[hum] the light of “${x.name}” could not be read; it is ${rough.has(x.id) ? 'developed by a first idea of it' : 'shown as it was filmed'}`, err);
      // (perhaps it can be later)
      reading.delete(x.id);
      return null;
    }
  })();
  reading.set(x.id, p);
  return p;
}

/** the light of these, now: nothing stands aside until they are read */
export async function needLight(all: Asset[]): Promise<void> {
  if (all.every((x) => known.has(x.id))) return;
  wanted++;
  try {
    await Promise.all(all.map((x) => read(x)));
  } finally {
    wanted--;
  }
}

/** read these in the background, at the pace `how` says */
export function readQuietly(all: Asset[], how: () => Pace) {
  pace = how;
  // (they take turns, so every clip has its first idea before any is gone through)
  for (const x of all) void read(x, true);
}

/** pictures taken out of the library */
export function forgetLight(keep: Set<string>) {
  for (const id of new Set([...reading.keys(), ...rough.keys()])) {
    if (keep.has(id)) continue;
    reading.delete(id);
    known.delete(id);
    rough.delete(id);
  }
}
