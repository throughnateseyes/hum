/**
 * Watching the person's clips and photos: what Claude saw in each one, kept by media id in this
 * browser, so every file is watched once and a remake sends nothing already seen.
 *
 * A few small frames of each clip (and a small copy of each photo) go to Claude on contact sheets
 * (mediaSample.ts), only after the person pressed Make with the note about it on screen
 * (state/plan.ts). Notes come back checked here: Claude's answer is never trusted.
 *
 * What can be measured isn't asked for: a clip's own shots, how good each is and which files are nearly the
 * same come from the log (src/log) and are laid into the notes as they are read (notesOf). A file added
 * again, or to another project, is known by its content and not watched twice.
 */
import type { ClipAsset, MediaMeasure, MediaNotes, PhotoAsset } from '../core/types';
import { keyOfClip, keyOfPhoto } from '../depth/store';
import { allLogged, logOf, type MediaLog } from '../log';
import { deckIdsOf } from '../shot/run';
import { ask, NOTES } from '../state/saved';
import { readMotion } from '../timing';
import { useStudio } from '../state/store';
import { aiAnswers } from './access';
import { requestStep } from './client';
import { PHOTOS_PER_SHEET, breathe, photoSheet, sampleClip, type ShownShot } from './mediaSample';

/** raised when the notes change shape: that media is then watched again (older notes are used until it has been) */
const VERSION = { clip: 3, photo: 1 };
const OLDEST = 1;
/** (a clip that is one short shot was seen well enough before its shots were told apart) */
const isFresh = (n: MediaNotes | undefined) => !!n && (n.v >= VERSION[n.kind] || (n.kind === 'clip' && n.v === 2 && (logOf(n.id)?.takes.length ?? 1) < 2));
/** sheets in one request, and requests on their way at once */
const SHEETS = 3;
const IN_FLIGHT = 3;

const known = new Map<string, MediaNotes>();
let recalled: Promise<void> | null = null;

/** bring the notes kept from before into memory (once) */
export function recallNotes(): Promise<void> {
  recalled ??= ask<MediaNotes[]>(NOTES, 'readonly', (s) => s.getAll()).then((r) => {
    for (const n of r.value ?? []) if (n && typeof n.id === 'string' && n.v >= OLDEST && n.v <= VERSION[n.kind] && n.measure && !known.has(n.id)) known.set(n.id, n);
  });
  return recalled;
}

/** notes with the log laid in, remembered while neither changes (so the same notes are the same object) */
const laid = new Map<string, { of: MediaNotes; sig: string; notes: MediaNotes }>();

/** a clip's takes as logged, with what was seen in each (and the other way about where there is no log) */
function takesWith(log: MediaLog, seen: MediaNotes['takes']): NonNullable<MediaNotes['takes']> {
  return log.takes.map((t) => {
    // the shot Claude spoke of that covers most of this one
    let best: NonNullable<MediaNotes['takes']>[number] | undefined;
    let most = 0.3 * (t.to - t.from);
    for (const x of seen ?? []) {
      const over = Math.min(x.to, t.to) - Math.max(x.from, t.from);
      if (over > most && (x.what || x.focusX !== undefined)) [best, most] = [x, over];
    }
    return {
      from: t.from,
      to: t.to,
      good: t.good,
      energy: t.move,
      ...(t.runsOn ? { runsOn: true as const } : {}),
      ...(t.like ? { like: t.like } : {}),
      ...(best?.focusX !== undefined && best.focusY !== undefined ? { focusX: best.focusX, focusY: best.focusY } : {}),
      ...(best?.what ? { what: best.what } : {}),
      ...(best?.size ? { size: best.size } : {}),
    };
  });
}

/** what Claude saw in this clip or photo, if it has been watched, with what was measured in it (src/log) */
export function notesOf(id: string): MediaNotes | undefined {
  const n = known.get(id);
  if (!n) return undefined;
  const log = logOf(id);
  if (!log) return n;
  const sig = `${log.good}|${log.like ?? ''}|${log.takes.map((t) => t.like ?? '').join()}`;
  const had = laid.get(id);
  if (had?.of === n && had.sig === sig) return had.notes;
  const { like: _was, ...rest } = n;
  const notes: MediaNotes = { ...rest, good: log.good, ...(log.like ? { like: log.like } : {}), ...(log.kind === 'clip' ? { takes: takesWith(log, n.takes) } : {}) };
  laid.set(id, { of: n, sig, notes });
  return notes;
}

/** keep a file's notes (in memory, and for next time) */
export function keepNotes(n: MediaNotes) {
  known.set(n.id, n);
  void ask(NOTES, 'readwrite', (s) => s.put(n));
}

const contentKey = (m: ReturnType<typeof ownMedia>[number]) => (m.kind === 'clip' ? keyOfClip(m.clip.file, m.clip.duration) : keyOfPhoto(m.photo)).then((k) => `file:${k}`, () => '');

/** files that were watched before under another name (added again, or to another project) get their notes */
async function sameAgain(todo: ReturnType<typeof ownMedia>): Promise<void> {
  for (const m of todo) {
    const n = known.get(await contentKey(m));
    if (n && n.kind === m.kind && isFresh(n) && !isFresh(known.get(m.id))) keepNotes({ ...n, id: m.id });
  }
}

/** what a project says Claude saw in its files, where it isn't known here */
export async function bringNotes(list: MediaNotes[]) {
  await recallNotes();
  for (const n of list) {
    const kind = n.kind === 'photo' ? 'photo' : 'clip';
    if (!(n.v >= OLDEST && n.v <= VERSION[kind]) || known.has(n.id)) continue;
    const hits = (Array.isArray(n.hits) ? n.hits : []).filter((h) => isObj(h) && typeof h.at === 'number' && Number.isFinite(h.at) && h.at >= 0).slice(0, 4);
    const at = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number' && Number.isFinite(x)).slice(0, 400) : []);
    const m = n.measure;
    const takes = (Array.isArray(n.takes) ? n.takes : []).filter((t) => isObj(t) && Number.isFinite(t.from) && Number.isFinite(t.to) && t.from >= 0 && t.to > t.from).slice(0, 200);
    const clean = readNotes(
      // read as Claude's answer is: that one counts from the top, and names a moment and a shot by its number
      {
        ...n,
        focusY: typeof n.focusY === 'number' ? 1 - n.focusY : undefined,
        hits: hits.map((h, k) => ({ ...h, n: k + 1 })),
        shots: takes.map((t, k) => ({ n: k + 1, subject: t.what, size: t.size, focusX: t.focusX, focusY: typeof t.focusY === 'number' ? 1 - t.focusY : undefined })),
      },
      { key: '', id: n.id, kind, seconds: 36000, width: 0, height: 0, sheet: 0, measure: { at: at(m.at), motion: at(m.motion), bright: num(m.bright, 0, 1, 0.5), shake: num(m.shake, 0, 1, 0) }, moments: hits.map((h) => ({ at: h.at, saw: '' })), shots: takes.map((t, take) => ({ take, from: t.from, to: t.to, good: num(t.good, 0, 1, 0.5), move: num(t.energy, 0, 1, 0.4), flaws: [] })) },
    );
    // (notes from before its moments were named stay so: the clip is watched again when a video is made)
    if (clean) keepNotes({ ...clean, v: n.v });
  }
}

/** the clips and photos a video can use, in the order footage looks deal them (never the placeholder) */
export function ownMedia(): ({ kind: 'clip'; id: string; clip: ClipAsset } | { kind: 'photo'; id: string; photo: PhotoAsset })[] {
  const s = useStudio.getState();
  const out: ReturnType<typeof ownMedia> = [];
  for (const id of deckIdsOf(s.clips, s.photos)) {
    const clip = s.clips.find((c) => c.id === id);
    const photo = clip ? undefined : s.photos.find((p) => p.id === id && !p.builtin);
    if (clip) out.push({ kind: 'clip', id, clip });
    else if (photo) out.push({ kind: 'photo', id, photo });
  }
  return out;
}

const freshCount = () => [...known.values()].filter((n) => !n.id.startsWith('file:') && isFresh(n)).length;

/** how many of them Claude has not seen yet (or only in a way that is no longer enough) */
export const unwatched = () => ownMedia().filter((m) => !isFresh(known.get(m.id))).length;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const text = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');

/** one clip or photo on its way to Claude */
interface Sent {
  key: string;
  id: string;
  kind: 'clip' | 'photo';
  seconds: number;
  width: number;
  height: number;
  sheet: number;
  measure: MediaMeasure;
  moments: { at: number; saw: string }[];
  /** the clip's shots as numbered on its sheet (none: it is one short shot) */
  shots: ShownShot[];
}

/** seconds a shot started on should have after it, inside its own shot */
const ROOM = 1.6;

/** a start that leaves room before the clip's own next cut */
function clearOfCuts(at: number, sent: Sent): number {
  const takes = logOf(sent.id)?.takes ?? sent.shots;
  const t = takes.find((x) => at < x.to - 0.05);
  if (!t) return at;
  return Math.max(t.from ? t.from + 0.02 : 0, Math.min(at, t.to - Math.min(ROOM, (t.to - t.from) * 0.8)));
}

/** what Claude said of the clip's shots, laid on the seconds they were sent with */
function readShots(raw: unknown, sent: Sent): NonNullable<MediaNotes['takes']> {
  const said = (Array.isArray(raw) ? raw : []).filter(isObj);
  return sent.shots.map((s, i) => {
    const x = said.find((q) => q.n === i + 1);
    const what = text(x?.subject, 90);
    const size = text(x?.size, 12);
    const at = typeof x?.focusX === 'number' && typeof x.focusY === 'number';
    return { from: s.from, to: s.to, good: s.good, energy: s.move, ...(s.runsOn ? { runsOn: true as const } : {}), ...(at ? { focusX: num(x!.focusX, 0, 1, 0.5), focusY: 1 - num(x!.focusY, 0, 1, 0.5) } : {}), ...(what ? { what } : {}), ...(size ? { size } : {}) };
  });
}

const shapeOf = (w: number, h: number) => (w > h * 1.15 ? 'wide' : h > w * 1.15 ? 'tall' : 'square');

/** Claude's notes on one item, checked against what was sent */
function readNotes(raw: unknown, sent: Sent): MediaNotes | null {
  if (!isObj(raw)) return null;
  const subject = text(raw.subject, 140);
  if (!subject) return null;
  const ins = Array.isArray(raw.ins) ? raw.ins : [];
  return {
    id: sent.id,
    v: VERSION[sent.kind],
    kind: sent.kind,
    subject,
    focusX: num(raw.focusX, 0, 1, 0.5),
    // Claude counts from the top, the pictures here from the bottom
    focusY: 1 - num(raw.focusY, 0, 1, 0.5),
    mood: (Array.isArray(raw.mood) ? raw.mood : []).map((m) => text(m, 20).toLowerCase()).filter(Boolean).slice(0, 4),
    energy: num(raw.energy, 0, 1, 0.4),
    camera: text(raw.camera, 20) || 'still',
    size: text(raw.size, 20) || 'medium',
    ins:
      sent.kind === 'photo'
        ? []
        : ins
            .filter(isObj)
            .filter((x) => typeof x.at === 'number' && Number.isFinite(x.at))
            .slice(0, Math.max(3, Math.min(8, sent.shots.length)))
            .map((x) => ({ at: Math.round(clearOfCuts(num(x.at, 0, Math.max(0, sent.seconds - 0.6), 0), sent) * 100) / 100, why: text(x.why, 80) })),
    ...(sent.kind === 'clip'
      ? {
          hits: (Array.isArray(raw.hits) ? raw.hits : [])
            .filter(isObj)
            .flatMap((x) => {
              const at = typeof x.n === 'number' ? sent.moments[Math.round(x.n) - 1]?.at : undefined;
              const what = text(x.what, 70);
              return at === undefined || !what ? [] : [{ at, what, hard: num(x.hard, 0, 1, 0.5) }];
            })
            .slice(0, 4),
        }
      : {}),
    faces: raw.faces === true,
    text: raw.text === true,
    ...(sent.shots.length ? { takes: readShots(raw.shots, sent) } : {}),
    measure: sent.measure,
  };
}

export interface WatchResult {
  /** how many could not be watched */
  missed: number;
  /** why, in a short line ('' when nothing was missed) */
  reason: string;
  /** no AI here, or no access code */
  closed?: boolean;
}

/**
 * Watch every clip and photo that has no notes yet. Sheets are made one after the other (one player
 * at a time) while earlier ones are already with Claude, a few requests at once. Whatever comes back
 * is kept; the rest is simply missed. Throws only when cancelled.
 */
export async function watchMedia(opts: { signal?: AbortSignal; onProgress?: (done: number, of: number) => void } = {}): Promise<WatchResult> {
  await recallNotes();
  const { signal } = opts;
  // the shots in each clip are known before it is shown to Claude (unless that takes for ever)
  const patience = performance.now() + 90000;
  await Promise.race([
    allLogged(),
    new Promise<void>((r) => {
      setTimeout(r, 90000);
      signal?.addEventListener('abort', () => r(), { once: true });
    }),
  ]);
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  await sameAgain(ownMedia().filter((m) => !isFresh(known.get(m.id))));
  const todo = ownMedia().filter((m) => !isFresh(known.get(m.id)));
  if (!todo.length) return { missed: 0, reason: '' };
  let done = 0;
  let reason = '';
  let closed = false;
  const tell = (n: number) => opts.onProgress?.((done += n), todo.length);
  tell(0);

  // photos share sheets, clips have one each
  type Job = { clip: ClipAsset } | { photos: PhotoAsset[] };
  const jobs: Job[] = todo.flatMap((m) => (m.kind === 'clip' ? [{ clip: m.clip }] : []));
  const photos = todo.flatMap((m) => (m.kind === 'photo' ? [m.photo] : []));
  for (let i = 0; i < photos.length; i += PHOTOS_PER_SHEET) jobs.push({ photos: photos.slice(i, i + PHOTOS_PER_SHEET) });

  const flying = new Set<Promise<void>>();
  const send = async (sheets: string[], sent: Sent[]) => {
    const r = await requestStep(
      'watch',
      {
        images: sheets,
        media: sent.map((x) => ({ key: x.key, kind: x.kind, seconds: x.seconds, shape: shapeOf(x.width, x.height), sheet: x.sheet, ...x.measure, ...(x.moments.length ? { moments: x.moments } : {}), ...(x.shots.length ? { shots: x.shots.map((s) => ({ from: s.from, to: s.to, move: s.move, flaws: s.flaws, runsOn: !!s.runsOn })) } : {}), ...(logOf(x.id)?.flaws.length ? { flaws: logOf(x.id)!.flaws } : {}) })),
      },
      { signal },
    );
    if (r.ok) {
      const notes = Array.isArray(r.json.notes) ? r.json.notes : [];
      for (const x of sent) {
        const got = readNotes(
          notes.find((n) => isObj(n) && n.key === x.key),
          x,
        );
        if (!got) continue;
        keepNotes(got);
        const m = ownMedia().find((o) => o.id === x.id);
        if (m) void contentKey(m).then((id) => id && keepNotes({ ...got, id }));
      }
    } else {
      reason = r.reason;
      closed ||= !!r.closed;
    }
    tell(sent.length);
  };
  // the first request goes alone (the next sheets are made meanwhile) unless Claude is known to answer
  // here: it may stop to ask for an access code, or find there is no AI, and then nothing more is sent
  let gate: Promise<void> | null = null;
  let refused = false;
  let sheets: string[] = [];
  let sent: Sent[] = [];
  const launch = async () => {
    if (!sheets.length) return;
    const [pics, items] = [sheets, sent];
    sheets = [];
    sent = [];
    if (gate && !aiAnswers()) await gate;
    if (refused) return;
    while (flying.size >= IN_FLIGHT) await Promise.race(flying);
    const before = freshCount();
    const p: Promise<void> = send(pics, items).finally(() => flying.delete(p));
    flying.add(p);
    // a failure is caught by whoever waits for it; this stops the browser calling it unhandled meanwhile
    p.catch(() => undefined);
    gate ??= p.then(() => {
      refused = freshCount() === before;
    });
    gate.catch(() => undefined);
  };

  let n = 0;
  for (const job of jobs) {
    if (refused) break;
    try {
      if ('clip' in job) {
        const key = String.fromCharCode(65 + (n++ % 26));
        // what happens in it is found first, so the sheet can show it (a clip that takes too long is watched without)
        const motion = await Promise.race([readMotion(job.clip), new Promise<null>((r) => setTimeout(() => r(null), Math.max(0, patience - performance.now())))]);
        const got = await sampleClip(job.clip, key, motion, signal);
        sent.push({ key, id: job.clip.id, kind: 'clip', seconds: job.clip.duration, width: job.clip.width, height: job.clip.height, sheet: sheets.length, measure: got.measure, moments: got.moments, shots: got.shots });
        sheets.push(got.jpeg);
      } else {
        const keyed = job.photos.map((photo, i) => ({ photo, key: `P${i + 1}` }));
        // two photo sheets in one request would share keys: send what is waiting first
        if (sent.some((x) => x.kind === 'photo')) await launch();
        const got = await photoSheet(keyed, signal);
        keyed.forEach(({ photo, key }, i) =>
          sent.push({ key, id: photo.id, kind: 'photo', seconds: 0, width: photo.width, height: photo.height, sheet: sheets.length, measure: { at: [], motion: [], bright: got.bright[i], shake: 0 }, moments: [], shots: [] }),
        );
        sheets.push(got.jpeg);
      }
    } catch (err) {
      if (signal?.aborted) throw err;
      // a clip that can't be opened is missed; the rest still are watched
      reason = 'One of your files could not be opened.';
      tell('clip' in job ? 1 : job.photos.length);
    }
    if (sheets.length >= SHEETS) await launch();
    await breathe();
  }
  await launch();
  await Promise.all(flying);
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  const missed = todo.filter((m) => !isFresh(known.get(m.id))).length;
  return { missed, reason: missed ? reason || 'Claude did not say anything about some of your files.' : '', closed };
}

/**
 * What the later steps are told about a file besides Claude's own notes: its shots with what is in each,
 * what is wrong with the picture, and which other files are nearly the same. `keyOf` gives the short key a
 * request calls a file by ('' when it isn't in it).
 */
export function loggedBody(n: MediaNotes, keyOf: (id: string) => string): Record<string, unknown> {
  const log = logOf(n.id);
  const twins = log?.like ? ownMedia().filter((m) => m.id !== n.id && logOf(m.id)?.like === log.like) : [];
  const takes = n.takes ?? [];
  // the best sixteen, in order (a stretch of one long shot is one too)
  const shown = takes.length > 1 ? [...takes].sort((a, b) => b.good - a.good || a.from - b.from).slice(0, 16).sort((a, b) => a.from - b.from) : [];
  const top = (v: number) => Math.round((1 - v) * 100) / 100;
  return {
    ...(shown.length ? { shots: shown.map((t) => ({ from: t.from, to: t.to, good: t.good, ...(t.runsOn ? { runsOn: true } : {}), ...(t.energy !== undefined ? { energy: t.energy } : {}), ...(t.what ? { what: t.what } : {}), ...(t.size ? { size: t.size } : {}), ...(t.focusX !== undefined && t.focusY !== undefined ? { focusX: Math.round(t.focusX * 100) / 100, focusY: top(t.focusY) } : {}) })) } : {}),
    ...(log?.blocked ? { blocked: log.blocked.slice(0, 12) } : {}),
    ...(log ? { good: log.good } : {}),
    ...(log?.flaws.length ? { flaws: log.flaws } : {}),
    ...(twins.length ? { twins: twins.map((m) => keyOf(m.id)).filter(Boolean), best: !!log?.bestOfLike } : {}),
  };
}
