/**
 * Can every word be read, in every shape of frame? Without Claude, in seconds.
 *
 *   checkWords(song, room?)   → what can't be read, and why (WordFault[], limits in reads.ts ASK)
 *   mendWords(song, room?)    (mend.ts) → the song mended as far as that goes for free, and what is left
 *   wordSheets(song, room)    (sheet.ts) → one picture a place: every line in three shapes, faults marked
 *
 * Where the letters are, how big, how fast the camera takes them past and who walks in front is worked out for
 * every line at many moments, without drawing anything. Only their colour is looked at: a small frame or two for
 * each line, its letters against the points round them. Without a room (no second picture to be had) that part
 * is left out.
 */
import type { Lyrics, TrackAnalysis } from '../../core/types';
import { playedSets } from '../direct';
import type { Item, PaintedSet, PaintedWorld, Staging, Style, XY } from '../format';
import { SHAPES, type Frame, type FrameShape, type LookRoom, type Stop } from '../look';
import { between, fitShot, inHand, shotNow, takesOf, type ShotNow, type View } from '../shots';
import { earsFor, type Place } from '../signals';
import { lettersOf } from '../stage/hand';
import { Flat, under, type Mask } from './cover';
import { stagedLines, sungOf, writingOf, type SetWriting, type Written } from './lines';
import { ASK, highIn, onScreen, readsIn, seenBy, wayBetween, type Read } from './reads';
import type { Letter, Letters, WordFault } from './types';


/** a song with its words staged */
export interface WordSong {
  world: Pick<PaintedWorld, 'pitch' | 'board' | 'sets' | 'cast' | 'starts'>;
  analysis: TrackAnalysis;
  lyrics: Lyrics | null;
}
export interface CheckOptions {
  shapes?: FrameShape[];
  /** only these lines (after a mend) */
  lines?: ReadonlySet<number>;
  /** only in these places */
  sets?: ReadonlySet<string>;
}
export const ALL_SHAPES: FrameShape[] = ['wide', 'tall', 'square'];
const IN: Record<FrameShape, string> = { wide: 'a wide frame', tall: 'an upright frame', square: 'a square frame' };

/** a set of the song as it is written and filmed in one shape of frame */
export interface Filmed {
  set: PaintedSet;
  shape: FrameShape;
  aspect: number;
  writing: SetWriting;
  reads: Read[];
  /** when it is on */
  on: { start: number; end: number }[];
}

export const styleOf = (s: WordSong): Style => s.world.pitch.style;
/** the song's hand, the same as on stage */
export const handOf = (s: WordSong): Letters => lettersOf(styleOf(s));

/** when each set is on: parts next to each other are one stretch, as on stage (looks.ts stretchAt) */
export function stretches(s: WordSong): Map<string, { start: number; end: number }[]> {
  const out = new Map<string, { start: number; end: number }[]>();
  let was = '';
  playedSets(s.world, s.analysis).forEach((id, i) => {
    const { start, end } = s.analysis.sections[i];
    const list = out.get(id) ?? [];
    if (id === was) list[list.length - 1].end = end;
    else list.push({ start, end });
    out.set(id, list);
    was = id;
  });
  return out;
}

export function filmed(s: WordSong, shape: FrameShape, only?: ReadonlySet<string>): Filmed[] {
  const aspect = SHAPES[shape];
  const on = stretches(s);
  const { board } = s.world;
  const sets = only ? s.world.sets.filter((x) => only.has(x.id)) : s.world.sets;
  const writing = writingOf({ lyrics: s.lyrics, words: board.words, sets, style: styleOf(s), letters: handOf(s), tall: aspect < 0.9 });
  return sets.map((set, i) => ({ set, shape, aspect, writing: writing[i], reads: readsIn(set, writing[i]), on: on.get(set.id) ?? [] }));
}

/** the shot a set is in, and exactly where its camera is */
export function cameraAt(s: WordSong, f: Filmed, t: number): { now: ShotNow; view: View; place: Place } {
  const on = f.on.find((x) => t >= x.start && t < x.end) ?? null;
  const now = shotNow(s.analysis, f.set, t, f.aspect, f.reads, on);
  const sec = s.analysis.sections.find((x) => t < x.end) ?? s.analysis.sections[s.analysis.sections.length - 1];
  const part = on ?? sec;
  const place: Place = {
    shot: Math.max(0, Math.min(1, (t - now.start) / Math.max(0.1, now.end - now.start))),
    here: Math.max(0, Math.min(1, (t - part.start) / Math.max(0.1, part.end - part.start))),
    cut: now.start,
    from: part.start,
  };
  return { now, view: inHand(between(fitShot(f.set, now.index, f.aspect, s.world.cast), now.u), t, 1), place };
}

/* ───────── where the letters are ───────── */

const at = (k: Letter, x: number, y: number): XY => [k.m[0] * x + k.m[2] * y + k.m[4], k.m[1] * x + k.m[3] * y + k.m[5]];
/** a letter's four corners on the page (its body, from the baseline to the height of a small letter) */
export function cornersOf(k: Letter, letters: Letters): XY[] {
  const wide = letters.glyph(k.ch, k.look)?.wide ?? 50;
  const high = letters.hand.case === 'caps' ? 100 : letters.x;
  return [at(k, 0, -high), at(k, wide, -high), at(k, wide, 0), at(k, 0, 0)];
}
const counts = (k: Letter) => /[\p{L}\p{N}]/u.test(k.ch);

/** the worst of a measurement over a line's time */
class Worst {
  private readonly by = new Map<string, WordFault>();
  put(f: WordFault, worse: (a: number, b: number) => boolean) {
    const key = `${f.line}/${f.shape}/${f.what}`;
    const had = this.by.get(key);
    if (!had || worse(f.has, had.has)) this.by.set(key, f);
  }
  get all() {
    return [...this.by.values()];
  }
}
const more = (a: number, b: number) => a > b;
const less = (a: number, b: number) => a < b;
const pc = (v: number) => `${Math.round(v * 100)}%`;
const r2 = (v: number) => Math.round(v * 100) / 100;

/** how near a line comes to what is not allowed. Not a fault, but of two ways to write it the easier one is better */
export interface Strain {
  line: number;
  set: string;
  surface: string;
  shape: FrameShape;
  /** the most of it that is behind something, and its smallest letters in the frame */
  covered: number;
  small: number;
  /** letters that are gone behind something, nearly half of them or more */
  lost: number;
  /** the least room between it and the edge of the frame, of the short side */
  room: number;
}

/**
 * How much of a line was hidden, by where and when it was looked at. While a song is being mended the same line is
 * measured again and again with only its neighbours changed, and drawing the masks is nearly all the work.
 */
interface Hid {
  share: number;
  lost: number;
}
const hidden = new WeakMap<object, { of: unknown[]; seen: Map<string, Hid> }>();
function hiddenIn(s: WordSong, set: PaintedSet): Map<string, Hid> {
  const of = [s.world.cast, styleOf(s), s.analysis, s.lyrics];
  const had = hidden.get(set.layers);
  if (had && had.of.every((x, i) => x === of[i])) return had.seen;
  const seen = new Map<string, Hid>();
  hidden.set(set.layers, { of, seen });
  return seen;
}

/** the size letters are drawn at to see what hides them: points on the frame's short side */
const FLAT = 200;

function geometry(s: WordSong, f: Filmed, only: ReadonlySet<number> | undefined, flat: Flat, bad: Worst, strains: Strain[]) {
  const { set, shape, aspect } = f;
  const ears = earsFor(s.analysis, s.lyrics);
  const seen = hiddenIn(s, set);
  const staged = new Map((s.world.board.words ?? []).map((w) => [`${w.set}/${w.surface}/${w.line}`, w]));
  const takes = takesOf(s.analysis, set, f.reads, aspect);
  const base = (r: Read) => ({ line: r.line, set: set.id, surface: r.surface.id, shape });
  for (const l of f.writing.lines) {
    if (only && !only.has(l.line)) continue;
    const r = f.reads.find((x) => x.line === l.line);
    if (!r) continue;
    const who = `Line ${l.line + 1}`;
    const here = f.on.find((x) => r.from >= x.start - 0.02 && r.whole <= x.end + 0.02);
    if (!here) {
      const some = f.on.map((x) => Math.min(x.end, r.whole) - Math.max(x.start, r.from)).filter((v) => v > 0);
      const share = some.length ? Math.max(...some) / Math.max(0.1, r.whole - r.from) : 0;
      if (share <= 0) bad.put({ ...base(r), what: 'nowhere', has: 0, wants: 1, mend: `${who} is written in "${set.id}", which is not on while it is sung: write it in the place that is.` }, less);
      else if (share < 0.97) bad.put({ ...base(r), what: 'camera', has: r2(1 - share), wants: 0, mend: `${who} is sung across the change to another place, and ${pc(1 - share)} of it is lost: let the change wait for the line, or write the line in the place it ${share > 0.5 ? 'mostly ' : ''}belongs to.` }, more);
      if (share <= 0) continue;
    }
    /* cuts inside it */
    const cuts = takes.filter((k) => k.start > r.from + 0.03 && k.start < r.whole - 0.03);
    if (cuts.length) bad.put({ ...base(r), what: 'camera', has: cuts.length, wants: 0, mend: `The camera cuts inside line ${l.line + 1} in ${IN[shape]}: it is sung over the line after it, so write both on the same surface.` }, more);
    /* its last word has no time */
    // (it can't be read any more from when it begins to go, not from when it is gone)
    const stood = (l.goes.how === 'stays' || l.goes.how === 'again' ? l.until : l.goes.at) - r.whole;
    if (stood < 0.3) bad.put({ ...base(r), what: 'crowded', has: r2(stood), wants: ASK.tail, mend: `${who} has to make room on "${r.surface.id}" before its last word is read: give the surface more rows, or write the next line somewhere else.` }, less);

    const strain: Strain = { line: l.line, set: set.id, surface: r.surface.id, shape, covered: 0, small: 1, lost: 0, room: 1 };
    strains.push(strain);
    /* moments: in the frame, big enough, held still */
    const strong = new Set(staged.get(`${set.id}/${r.surface.id}/${l.line}`)?.strong ?? []);
    const n = Math.max(6, Math.min(24, Math.ceil((r.to - r.from) / 0.3)));
    let was: { v: View; t: number; index: number } | null = null;
    const spots = l.letters.map((k) => ({ k, at: cornersOf(k, handOf(s)) }));
    const tall = Math.min(...spots.filter(({ k }) => strong.has(k.word) && counts(k)).map(({ k }) => (handOf(s).hand.case === 'caps' ? 100 : handOf(s).x) * Math.hypot(k.m[2], k.m[3])));
    for (let i = 0; i <= n; i++) {
      const t = r.from + ((r.to - r.from) * i) / n;
      if (here && t >= here.end) break;
      const { now, view } = cameraAt(s, f, t);
      // (the next line's shot may be on in the moment after the last word)
      if (t > r.whole + 0.02 && takes.some((k) => k.start > r.whole - 0.03 && k.start <= t + 1e-3)) break;
      const there = spots.filter(({ k }) => k.from <= t + 1e-3);
      if (there.length) {
        const inside = there.filter(({ at }) => at.every((p) => { const [x, y] = onScreen(view, r.z, p); return Math.abs(x) <= aspect && Math.abs(y) <= 1; })).length / there.length;
        if (inside < ASK.inside) bad.put({ ...base(r), what: 'cut off', has: r2(inside), wants: ASK.inside, mend: `Only ${pc(inside)} of line ${l.line + 1} is inside ${IN[shape]}: "${r.surface.id}" needs ${shape === 'tall' ? 'a "tall" quad' : 'its place'} nearer the middle of the page, or more rows.` }, less);
      }
      const high = highIn(view, r.z, r.small, aspect);
      strain.small = Math.min(strain.small, high);
      if (t >= r.whole) strain.room = Math.min(strain.room, seenBy(view, r, aspect).room);
      if (high < ASK.small) bad.put({ ...base(r), what: 'small', has: Math.round(high * 1000) / 1000, wants: ASK.small, mend: `The letters of line ${l.line + 1} are ${(high * 100).toFixed(1)}% of ${IN[shape]} high and need ${ASK.small * 100}%: "${r.surface.id}" must be ${shape === 'tall' ? 'narrower and higher in its "tall" quad, with more rows' : 'larger, or have more rows'}.` }, less);
      if (Number.isFinite(tall)) {
        const big = highIn(view, r.z, tall, aspect);
        if (big < ASK.strong && high >= ASK.small) bad.put({ ...base(r), what: 'small', has: Math.round(big * 1000) / 1000, wants: ASK.strong, mend: `The words that count in line ${l.line + 1} are ${(big * 100).toFixed(1)}% of ${IN[shape]} high and need ${ASK.strong * 100}%: more room for it on "${r.surface.id}", or no word of it marked.` }, less);
      }
      if (was && was.index === now.index) {
        const speed = wayBetween(was.v, view, r, aspect) / (t - was.t);
        if (speed > ASK.speed) bad.put({ ...base(r), what: 'camera', has: r2(speed), wants: ASK.speed, mend: `The camera takes line ${l.line + 1} past at ${pc(speed)} of ${IN[shape]} a second: a stiller shot is needed over "${r.surface.id}".` }, more);
      }
      was = { v: view, t, index: now.index };
    }

    /* what stands in front */
    const ends = [l.letters[0], l.letters[l.letters.length - 1]].map((k) => k.m.join()).join() + l.letters.length;
    for (const share of [0.3, 0.55, 0.8, 1]) {
      const t = r.from + (r.whole + 0.05 - r.from) * share;
      const { view, place } = cameraAt(s, f, t);
      const key = [f.shape, l.line, t, r.surface.layer, r.surface.behind, place.shot, place.here, view.cx, view.cy, view.h, view.rx, view.ry, ends].join();
      let hid = seen.get(key);
      if (!hid) {
        const mask = flat.letters(l, handOf(s), r.z, view, aspect, t, FLAT);
        const front = flat.front(r.surface, view, aspect, t, place, ears, FLAT);
        const lost = spots.filter(({ k, at }) => k.whole <= t && counts(k) && gone(front, at.map((p) => onScreen(view, r.z, p)), aspect)).length;
        seen.set(key, (hid = { share: under(mask, front), lost }));
      }
      strain.covered = Math.max(strain.covered, hid.share);
      strain.lost = Math.max(strain.lost, hid.lost);
      if (hid.share > ASK.covered) bad.put({ ...base(r), what: 'covered', has: r2(hid.share), wants: ASK.covered, mend: `${pc(hid.share)} of line ${l.line + 1} is behind what stands in front of "${r.surface.id}" at ${clock(t)}: move the surface, or what covers it.` }, more);
    }

    /* on time */
    for (const w of new Set(l.letters.map((k) => k.word))) {
      const sung = sungWord(s, l, w);
      if (!sung) continue;
      const own = l.letters.filter((k) => k.word === w);
      const done = Math.max(...own.map((k) => k.whole)) - sung.t;
      const late = Math.max(done - ASK.late, Math.min(...own.map((k) => k.from)) - sung.t - 0.1);
      if (late > 0.02) bad.put({ ...base(r), what: 'late', has: r2(ASK.late + late), wants: ASK.late, mend: `A word of line ${l.line + 1} is whole ${(ASK.late + late).toFixed(1)} s after it is sung: let it come faster on "${r.surface.id}" ("light" or "cut").` }, more);
    }

    /* on top of another line */
    for (const o of f.writing.lines) {
      if (o === l || o.goes.how === 'again') continue;
      const from = Math.max(l.from, o.from);
      const to = Math.min(r.to, l.until, o.until);
      if (to - from < 0.15) continue;
      const on = overlap(l, o, handOf(s));
      if (on > ASK.crowded) bad.put({ ...base(r), what: 'crowded', has: r2(on), wants: ASK.crowded, mend: `Line ${l.line + 1} is written over line ${o.line + 1} while both can be seen: "${r.surface.id}" needs more rows, or one of them another surface.` }, more);
    }
  }
}

const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

function sungWord(s: WordSong, l: Written, word: number): { t: number } | null {
  return s.lyrics ? (sungOf(s.lyrics.lines, l.line).words[word] ?? null) : null;
}

/** is a letter, or nearly half of it, behind what is drawn in `front` */
function gone(front: Mask, corners: XY[], aspect: number): boolean {
  const px = corners.map(([x, y]) => [((x / aspect + 1) / 2) * front.w, ((y + 1) / 2) * front.h]);
  const [x0, x1] = [Math.min(...px.map((p) => p[0])), Math.max(...px.map((p) => p[0]))];
  const [y0, y1] = [Math.min(...px.map((p) => p[1])), Math.max(...px.map((p) => p[1]))];
  let n = 0;
  for (let i = 0; i < 25; i++) {
    const x = Math.floor(x0 + ((x1 - x0) * ((i % 5) + 0.5)) / 5);
    const y = Math.floor(y0 + ((y1 - y0) * (Math.floor(i / 5) + 0.5)) / 5);
    if (x >= 0 && y >= 0 && x < front.w && y < front.h && front.alpha[y * front.w + x] > 127) n++;
  }
  return n >= 11;
}

/** how many of a line's letters lie on the other's: their bodies share more than a sixth */
function overlap(a: Written, b: Written, letters: Letters): number {
  const box = (l: Written) => l.letters.filter((k) => counts(k)).map((k) => {
    const c = cornersOf(k, letters);
    const xs = c.map((p) => p[0]);
    const ys = c.map((p) => p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  });
  const [ax, ay, aw, ah] = a.box;
  const [bx, by, bw, bh] = b.box;
  if (ax > bx + bw || bx > ax + aw || ay > by + bh || by > ay + ah) return 0;
  const others = box(b);
  const mine = box(a);
  const hit = mine.filter((p) => others.some((q) => {
    const w = Math.min(p[2], q[2]) - Math.max(p[0], q[0]);
    const h = Math.min(p[3], q[3]) - Math.max(p[1], q[1]);
    return w > 0 && h > 0 && w * h > (p[2] - p[0]) * (p[3] - p[1]) * 0.16;
  })).length;
  return hit / Math.max(1, mine.length);
}

/* ───────── their colour ───────── */

const LIN = Float32Array.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});
export const light = (r: number, g: number, b: number) => 0.2126 * LIN[r] + 0.7152 * LIN[g] + 0.0722 * LIN[b];
export const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const middle = (v: number[], share = 0.5) => v.sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * share))];

/** a line's letters against what is round them in a finished frame */
export interface Look {
  line: number;
  shape: FrameShape;
  t: number;
  /** the contrast all but a few of its letters have at least */
  contrast: number;
  /** how light the letters came out, and samples of how light it is round each */
  ink: number;
  round: number[][];
}

/** points on the short side of the frames that are looked at */
export const SHORT = 480;

/** one letter's contrast: not the middle of what is round it, a third of it may be the part that swallows the letter */
const against = (ink: number, ring: number[]) => middle(ring.map((v) => ratio(ink, v)), 0.3);
/** a line's: what all but a few of its letters have */
const overall = (each: number[]) => middle(each, 0.12);
/** the contrast a line would have if it were this light */
export const contrastIf = (ink: number, k: Look) => overall(k.round.map((ring) => against(ink, ring)));

/** the letters' own points and those just outside them, letter by letter */
export function lookAt(points: Uint8Array, box: [number, number, number, number], mask: Mask, front: Mask, l: Written, letters: Letters, z: number, view: View, aspect: number, t: number): Omit<Look, 'line' | 'shape' | 't'> | null {
  const { w, h, alpha } = mask;
  const each: number[] = [];
  const inks: number[] = [];
  const round: number[][] = [];
  const near = (x: number, y: number, d: number) => {
    for (let j = -d; j <= d; j++) for (let i = -d; i <= d; i++) if ((alpha[(y + j) * w + x + i] ?? 0) > 12) return true;
    return false;
  };
  for (const k of l.letters) {
    if (k.whole > t || !counts(k)) continue;
    const c = cornersOf(k, letters).map((p) => onScreen(view, z, p)).map(([x, y]) => [((x / aspect + 1) / 2) * w, ((y + 1) / 2) * h]);
    const pad = 3 + (Math.max(...c.map((p) => p[1])) - Math.min(...c.map((p) => p[1]))) * 0.25;
    const x0 = Math.max(box[0] + 2, Math.floor(Math.min(...c.map((p) => p[0])) - pad));
    const x1 = Math.min(box[0] + box[2] - 3, Math.ceil(Math.max(...c.map((p) => p[0])) + pad));
    const y0 = Math.max(box[1] + 2, Math.floor(Math.min(...c.map((p) => p[1])) - pad));
    const y1 = Math.min(box[1] + box[3] - 3, Math.ceil(Math.max(...c.map((p) => p[1])) + pad));
    const core: number[] = [];
    const thin: number[] = [];
    const ring: number[] = [];
    let hid = 0;
    let all = 0;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const a = alpha[y * w + x];
        const i = ((y - box[1]) * box[2] + x - box[0]) * 4;
        if (a > 150) {
          all++;
          if (front.alpha[y * w + x] > 100) hid++;
        }
        const lum = () => light(points[i], points[i + 1], points[i + 2]);
        if (a > 235) core.push(lum());
        else if (a > 150) thin.push(lum());
        else if (a < 3 && !near(x, y, 1)) ring.push(lum());
      }
    const own = core.length >= 5 ? core : [...core, ...thin];
    // (a letter behind somebody is not a faint one)
    if (own.length < 3 || ring.length < 6 || hid > all * 0.25) continue;
    const ink = middle(own);
    each.push(against(ink, ring));
    inks.push(ink);
    round.push(ring.filter((_, i) => i % Math.max(1, Math.floor(ring.length / 12)) === 0));
  }
  if (!each.length) return null;
  return { contrast: overall(each), ink: middle(inks), round };
}

/** the moments a line's colour is looked at: half of it there, and all of it */
const moments = (r: Read) => [r.from + (r.whole - r.from) * 0.6, r.whole + 0.15];

/** every line looked at in the finished picture. `see` hears of each frame while it is there */
export async function looksOf(s: WordSong, films: Filmed[], room: LookRoom, o: { lines?: ReadonlySet<number>; see?: (f: Filmed, r: Read, at: number, frame: Frame) => Promise<void> } = {}): Promise<Look[]> {
  const out: Look[] = [];
  const byset = new Map<PaintedSet, Filmed[]>();
  for (const f of films) byset.set(f.set, [...(byset.get(f.set) ?? []), f]);
  for (const [set, list] of byset) {
    const stops: (Stop & { f: Filmed; r: Read; l: Written; nth: number })[] = [];
    for (const f of list)
      for (const l of f.writing.lines) {
        const r = f.reads.find((x) => x.line === l.line);
        if (!r || (o.lines && !o.lines.has(l.line)) || !f.on.some((x) => r.whole > x.start && r.from < x.end)) continue;
        moments(r).forEach((t, nth) => stops.push({ t, shape: f.shape, f, r, l, nth }));
      }
    if (!stops.length) continue;
    const flat = new Flat(set, s.world.cast, styleOf(s));
    const ears = earsFor(s.analysis, s.lyrics);
    await room.visit({ style: styleOf(s), set, cast: s.world.cast, words: s.world.board.words, analysis: s.analysis }, stops, async (i, frame) => {
      const { f, r, l, t, nth } = stops[i];
      const { view } = frame;
      const c = [[r.box[0], r.box[1]], [r.box[0] + r.box[2], r.box[1]], [r.box[0], r.box[1] + r.box[3]], [r.box[0] + r.box[2], r.box[1] + r.box[3]]].map((p) => onScreen(view, r.z, p as XY));
      const px = c.map((p) => ((p[0] / f.aspect + 1) / 2) * frame.w);
      const py = c.map((p) => ((p[1] + 1) / 2) * frame.h);
      const x0 = Math.max(0, Math.floor(Math.min(...px)) - 10);
      const y0 = Math.max(0, Math.floor(Math.min(...py)) - 10);
      const bw = Math.min(frame.w, Math.ceil(Math.max(...px)) + 10) - x0;
      const bh = Math.min(frame.h, Math.ceil(Math.max(...py)) + 10) - y0;
      if (bw > 8 && bh > 8) {
        const box: [number, number, number, number] = [x0, y0, bw, bh];
        const mask = flat.letters(l, handOf(s), r.z, view, f.aspect, t, SHORT);
        const front = flat.front(r.surface, view, f.aspect, t, cameraAt(s, f, t).place, ears, SHORT);
        const seen = lookAt(await frame.points(box), box, mask, front, l, handOf(s), r.z, view, f.aspect, t);
        if (seen) out.push({ line: l.line, shape: f.shape, t, ...seen });
      }
      await o.see?.(f, r, nth, frame);
    }, SHORT);
  }
  return out;
}

/** the faults of colour in what was looked at */
export function faint(s: WordSong, films: Filmed[], looks: Look[]): WordFault[] {
  const bad = new Worst();
  for (const k of looks) {
    if (k.contrast >= ASK.contrast) continue;
    const f = films.find((x) => x.shape === k.shape && x.writing.lines.some((l) => l.line === k.line));
    const r = f?.reads.find((x) => x.line === k.line);
    if (!f || !r) continue;
    bad.put({ line: k.line, set: f.set.id, surface: r.surface.id, shape: k.shape, what: 'faint', has: r2(k.contrast), wants: ASK.contrast, mend: `Line ${k.line + 1} has a contrast of ${k.contrast.toFixed(1)} : 1 on "${r.surface.id}" in ${IN[k.shape]} and needs ${ASK.contrast} : 1: a ${middle(k.round.flat()) > 0.18 ? 'darker' : 'lighter'} colour, or a calmer place behind it.` }, less);
  }
  return bad.all;
}

/* ───────── all of it ───────── */

/** staged lines that are written nowhere: the place or the surface isn't there, or the hand has no such letters */
function missing(s: WordSong, films: Filmed[], shape: FrameShape, o: CheckOptions, bad: Worst) {
  const { lyrics, world } = s;
  if (!lyrics?.synced || !world.board.words?.length) return;
  for (const [line, w] of stagedLines(lyrics.lines, world.board.words as readonly Staging[])) {
    if ((o.lines && !o.lines.has(line)) || (o.sets && !o.sets.has(w.set))) continue;
    const f = films.find((x) => x.set.id === w.set);
    const base = { line, set: w.set, surface: w.surface, shape };
    if (!f) bad.put({ ...base, what: 'nowhere', has: 0, wants: 1, mend: `Line ${line + 1} is staged in "${w.set}", and there is no such place.` }, less);
    else if (!f.set.surfaces?.some((x) => x.id === w.surface)) bad.put({ ...base, what: 'nowhere', has: 0, wants: 1, mend: `Line ${line + 1} is staged on "${w.surface}", and "${w.set}" has no such surface.` }, less);
    else {
      const asked = [...lyrics.lines[line].text.normalize('NFC')].filter((c) => /[\p{L}\p{N}]/u.test(c));
      const has = f.writing.lines.find((l) => l.line === line)?.letters.filter(counts).length ?? 0;
      if (has < asked.length) bad.put({ ...base, what: 'letter', has, wants: asked.length, mend: has ? `The hand has no way to write ${asked.length - has} of the letters of line ${line + 1}: draw them for it.` : `The hand can't write line ${line + 1}: it gets the small subtitle.` }, less);
    }
  }
}

/** everything that can be told without drawing */
export function checkPlaces(s: WordSong, o: CheckOptions = {}): { faults: WordFault[]; films: Filmed[]; strains: Strain[] } {
  const bad = new Worst();
  const films: Filmed[] = [];
  const strains: Strain[] = [];
  const flats = new Map<PaintedSet, Flat>();
  for (const shape of o.shapes ?? ALL_SHAPES) {
    const own = filmed(s, shape, o.sets);
    missing(s, own, shape, o, bad);
    for (const f of own) {
      if (!f.reads.length) continue;
      let flat = flats.get(f.set);
      if (!flat) flats.set(f.set, (flat = new Flat(f.set, s.world.cast as Record<string, Item>, styleOf(s))));
      geometry(s, f, o.lines, flat, bad, strains);
      films.push(f);
    }
  }
  return { faults: bad.all, films, strains };
}

const inOrder = (a: WordFault, b: WordFault) => a.line - b.line || a.shape.localeCompare(b.shape);

export async function checkWords(s: WordSong, room: LookRoom | null, o: CheckOptions = {}): Promise<WordFault[]> {
  const { faults, films } = checkPlaces(s, o);
  if (room && films.length) faults.push(...faint(s, films, await looksOf(s, films, room, { lines: o.lines })));
  return faults.sort(inOrder);
}
