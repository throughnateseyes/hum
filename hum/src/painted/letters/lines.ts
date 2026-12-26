/**
 * What is written where in a drawn song, and until when: the lyrics as they are now, and the board's word on
 * which line goes on which surface.
 *
 *   printOf       a line's words as a short mark, so a line is known again when the lyrics are cut differently
 *   stagedLines   which line of the lyrics each staging means today
 *   writingOf     every line on its surface, in rows that are shared over the song
 *   putStaging, stagingFor, drawnLines    what is staged in the song that is loaded: the stage writes it, and the
 *                 subtitles leave those lines out
 *
 * Nothing here is drawn or kept with a drawing: a word that was timed wrong or misheard costs a new layout, a
 * few milliseconds. (No pictures and no alphabets are loaded from here: the subtitles need it too.)
 */
import type { Lyrics, LyricLine } from '../../core/types';
import { readTime, wordsOf, type Showing } from '../../render/lyricTiming';
import { useStudio } from '../../state/store';
import type { PaintedSet, Staging, Style, Surface, XY } from '../format';
import { canWrite, diceOf, hashOf, inkOf, layLine, wellOf, type Ink, type Well } from './layout';
import { setIn, stretchAt, worldIn } from '../looks';
import type { LaidLine, Letters, SungLine, Writing } from './types';

/* ───────── knowing a line again ───────── */

/** only what is sung counts: not capitals, accents, commas or spaces */
export function printOf(text: string): string {
  const plain = text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  return plain ? hashOf(plain).toString(36) : '';
}

const matched = new WeakMap<readonly LyricLine[], WeakMap<readonly Staging[], Map<number, Staging>>>();

/**
 * Line of the lyrics → its staging. By number and print; else the nearest line with that print (the lyrics were
 * cut differently); else, when its words are nowhere any more, the line in its place: its words were corrected.
 */
export function stagedLines(lines: readonly LyricLine[], words: readonly Staging[]): Map<number, Staging> {
  let by = matched.get(lines);
  if (!by) matched.set(lines, (by = new WeakMap()));
  const had = by.get(words);
  if (had) return had;
  const prints = lines.map((l) => printOf(l.text));
  const out = new Map<number, Staging>();
  const left: Staging[] = [];
  const moved: { was: number; now: number }[] = [];
  for (const s of words) {
    if (s.line >= 0 && s.line < lines.length && (prints[s.line] === s.print || !s.print) && !out.has(s.line)) {
      out.set(s.line, s);
      moved.push({ was: s.line, now: s.line });
    } else left.push(s);
  }
  const lost: Staging[] = [];
  for (const s of left) {
    let best = -1;
    prints.forEach((p, i) => {
      if (p === s.print && p && !out.has(i) && (best < 0 || Math.abs(i - s.line) < Math.abs(best - s.line))) best = i;
    });
    if (best < 0) {
      lost.push(s);
      continue;
    }
    out.set(best, s);
    moved.push({ was: s.line, now: best });
  }
  for (const s of lost) {
    // as far on as the known line next to it has moved
    const near = moved.reduce<{ was: number; now: number } | null>((b, m) => (!b || Math.abs(m.was - s.line) < Math.abs(b.was - s.line) ? m : b), null);
    const at = s.line + (near ? near.now - near.was : 0);
    // (a line that some other staging knows by its words is not this one's)
    if (at >= 0 && at < lines.length && prints[at] && !out.has(at)) out.set(at, s);
  }
  by.set(words, out);
  return out;
}

/* ───────── what is written ───────── */

/** a written line, and how it ends */
export interface Written extends LaidLine {
  /** how it goes ('again': the same words are written over it), and s in the song when that starts */
  goes: { how: Surface['leave'] | 'again'; at: number };
  /** from this second a faint underwriting of it is there. Infinity: never */
  hinted: number;
}
/** paint in the surface's own colour over a line that has had its time */
export interface Cover {
  surface: string;
  line: number;
  /** strokes of a wide brush, one a row (page units) */
  strokes: string[];
  from: number;
  whole: number;
  /** every earlier cover it lies on completely */
  over: number[];
}
export interface SetWriting extends Writing {
  lines: Written[];
  covers: Cover[];
}

export interface WriteInput {
  lyrics: Lyrics | null;
  /** board.words */
  words: readonly Staging[] | undefined;
  sets: readonly PaintedSet[];
  style: Style;
  /** the song's hand (hands/ glyphsFor) */
  letters: Letters;
  /** is the frame upright (narrower than 0.9 of its height): surfaces use their `tall` quad */
  tall: boolean;
  /** the colours a line is written in, when something else than the surface's first was chosen */
  ink?: (set: PaintedSet, surface: Surface, line: number) => Ink | undefined;
}

/** how long a line takes to go (s) */
const GOES: Record<Surface['leave'], number> = { stays: 0, fade: 0.8, washed: 1.6, blown: 1.5, covered: 0.7, cut: 0 };
/** a line stands this long after its last word before it goes, when nothing presses */
const LINGER = 1;

/** the words of a line with their times. (Words that say something else than the line does are from before it was corrected) */
export function sungOf(lines: readonly LyricLine[], i: number): SungLine {
  const l = lines[i];
  const own = l.words?.length && printOf(l.words.map((w) => w.text).join(' ')) === printOf(l.text) ? l : { ...l, words: undefined };
  const words = wordsOf(own).map((w) => ({ text: w.text, t: w.t, end: Math.max(w.end, w.t) }));
  return { line: i, t: words[0]?.t ?? l.t, end: words[words.length - 1]?.end ?? l.end, words };
}

const wholeBy = (l: LaidLine) => l.letters.reduce((m, k) => Math.max(m, k.whole), l.from);

/** when the song was last somewhere else between two moments, a second in the middle of that. (Lines in other places tell) */
type Away = (from: number, to: number) => number | null;

/** make a standing line go the way its surface says, so that it is out of the way by `by` */
function send(l: Written, s: Surface, by: number, well: Well, letters: Letters, covers: Cover[], away: Away) {
  // nobody saw the place meanwhile: it is another sheet that lies there now, and nothing has to be painted over
  const unseen = s.leave === 'stays' ? away(wholeBy(l), by) : null;
  if (unseen !== null) {
    l.until = unseen;
    l.goes = { how: 'cut', at: unseen };
    return;
  }
  const how = s.leave === 'stays' ? 'covered' : s.leave;
  const read = wholeBy(l) + 0.12;
  const dur = Math.max(how === 'cut' ? 0 : 0.18, Math.min(GOES[how], by - read));
  l.until = Math.max(by, l.from + 0.05);
  l.goes = { how, at: l.until - dur };
  if (how === 'covered') covers.push(coverOf(l, well, letters, covers));
}

/**
 * Surfaces of one layer may lie over each other (mend.ts cuts one line a place of its own out of a wall). What is
 * written on one clears away older lines on another where it comes on top of them, like it does on its own.
 */
function apart(set: PaintedSet, out: SetWriting, o: WriteInput, away: Away) {
  const of = new Map((set.surfaces ?? []).map((s) => [s.id, { s, well: wellOf(s, o.tall) }]));
  const spots = new Map<Written, XY[][]>();
  const where = (l: Written) => {
    let had = spots.get(l);
    if (!had) {
      const { well } = of.get(l.surface)!;
      // (and a little air: rows that all but touch can't be read either)
      had = rowsOn(l, well, o.letters).map(({ x0, x1, y0, y1 }) => {
        const air = (y1 - y0) * 0.12;
        return [well.at(x0 - air, y0 - air), well.at(x1 + air, y0 - air), well.at(x1 + air, y1 + air), well.at(x0 - air, y1 + air)];
      });
      spots.set(l, had);
    }
    return had;
  };
  const lines = [...out.lines].sort((a, b) => a.from - b.from || a.line - b.line);
  lines.forEach((now, i) => {
    const mine = of.get(now.surface)!.s;
    for (const old of lines.slice(0, i)) {
      if (old.surface === now.surface) continue;
      const { s, well } = of.get(old.surface)!;
      if (s.layer !== mine.layer || (old.until <= now.from && now.hinted >= old.until)) continue;
      if (!where(old).some((a) => where(now).some((b) => meet(a, b)))) continue;
      if (old.until > now.from) {
        // (it may have been going to be painted over later)
        out.covers = out.covers.filter((c) => c.line !== old.line || c.surface !== old.surface);
        send(old, s, now.from, well, o.letters, out.covers, away);
      }
      // what is to come is only pencilled in once the place is free
      now.hinted = Math.max(now.hinted, old.until);
    }
  });
}

/** do two outlines without dents share any of the page: no line can be drawn between them */
function meet(a: XY[], b: XY[]): boolean {
  for (const p of [a, b])
    for (let i = 0; i < p.length; i++) {
      const q = p[(i + 1) % p.length];
      const nx = q[1] - p[i][1];
      const ny = p[i][0] - q[0];
      const on = (v: XY[]) => v.map(([x, y]) => x * nx + y * ny);
      const [m, n] = [on(a), on(b)];
      if (Math.max(...m) <= Math.min(...n) || Math.max(...n) <= Math.min(...m)) return false;
    }
  return true;
}

function onSurface(set: PaintedSet, s: Surface, list: { staging: Staging; sung: SungLine }[], o: WriteInput, away: Away): { lines: Written[]; covers: Cover[] } {
  const { style, letters, tall } = o;
  const lines: Written[] = [];
  const covers: Cover[] = [];
  const well = wellOf(s, tall);
  const stays = s.leave === 'stays';
  // lines that come so close that the last word of one would be gone before it was read share the surface too
  const close = list.some((l, i) => {
    const next = list[i + 1];
    const last = l.sung.words[l.sung.words.length - 1];
    return next && next.sung.t - last.t < 0.55;
  });
  const ruled = !s.along && s.rows > 1 && list.length > 1 && (stays || (close && s.rows > 2));
  /** lines that still hold their rows, the oldest first */
  let held: { l: Written; print: string; staging: Staging }[] = [];

  list.forEach(({ staging, sung }) => {
    const ink = o.ink?.(set, s, sung.line) ?? inkOf(s);
    held = held.filter(({ l }) => l.until > sung.t);
    // sung again while it still stands there: the brush goes over the same words once more
    const twin = held.find((h) => h.print === staging.print && staging.print);
    // (as large as it was, with the same words marked: a brush that goes over a line can't write it at another size)
    const like: Staging = twin && ruled ? { ...staging, size: twin.staging.size, strong: twin.staging.strong } : staging;
    const input = { surface: s, staging: like, sung, letters, style, tall, ...(ruled ? { taken: held.map(({ l }) => l.rows) } : {}) };
    const laid = layLine(input, { ink, ...(twin && ruled ? { rows: twin.l.rows } : {}) });
    if (!laid.letters.length) return;
    const now: Written = { ...laid, goes: { how: 'stays', at: Infinity }, hinted: Infinity };
    const whole = wholeBy(now);
    let free = -Infinity;
    for (const h of held) {
      const same = h === twin;
      if (same) {
        h.l.until = whole;
        h.l.goes = { how: 'again', at: now.from - 0.7 };
        free = now.from;
        continue;
      }
      const meets = !ruled || (h.l.rows[0] <= now.rows[1] && h.l.rows[1] >= now.rows[0]);
      if (!meets) continue;
      send(h.l, s, now.from, well, letters, covers, away);
      free = Math.max(free, h.l.until);
    }
    // what is not in the way of anything goes by itself, in its own time
    if (!stays) {
      const at = Math.max(whole + LINGER, sung.t + readTime(sung.words.length));
      now.until = at + GOES[s.leave];
      now.goes = { how: s.leave, at };
    }
    for (const l of lines) if (l.rows[0] <= now.rows[1] && l.rows[1] >= now.rows[0]) free = Math.max(free, l.until);
    if ((s.before ?? 0) > 0 && !twin) now.hinted = free;
    held = held.filter((h) => h.l.until > now.from && h !== twin);
    held.push({ l: now, print: staging.print, staging: like });
    lines.push(now);
  });
  // (those that go under paint by themselves, at the end of their time)
  if (s.leave === 'covered') for (const l of lines) if (!covers.some((c) => c.line === l.line)) covers.push(coverOf(l, well, letters, covers));
  covers.sort((a, b) => a.from - b.from);
  return { lines, covers };
}

/** the rows of a line, found again from its letters: flat on the board */
function rowsOn(l: Written, well: Well, letters: Letters) {
  const rows = new Map<number, { x0: number; x1: number; y0: number; y1: number }>();
  const back = boardOf(well);
  let row = 0;
  let was = -Infinity;
  const caps = letters.hand.case === 'caps';
  for (const k of l.letters) {
    const g = letters.glyph(k.ch, k.look);
    const wide = g?.wide ?? 50;
    const spot = (x: number, y: number) => back(k.m[0] * x + k.m[2] * y + k.m[4], k.m[1] * x + k.m[3] * y + k.m[5]);
    const [x0, y0] = spot(0, caps ? -100 : -letters.up);
    const [x1, y1] = spot(wide, caps ? 0 : letters.down);
    if (x0 < was - 1) row++;
    was = x0;
    const r = rows.get(row);
    rows.set(row, r ? { x0: Math.min(r.x0, x0), x1: Math.max(r.x1, x1), y0: Math.min(r.y0, y0), y1: Math.max(r.y1, y1) } : { x0, x1, y0, y1 });
  }
  return [...rows.values()];
}

/** a wide brush over every row of a line: a little more than the letters, the ends uneven */
function coverOf(l: Written, well: Well, letters: Letters, before: Cover[]): Cover {
  const dice = diceOf(hashOf(`${l.surface}/${l.rows.join('-')}`));
  const step = well.w / 8;
  const strokes = rowsOn(l, well, letters).map(({ x0, x1, y0, y1 }) => {
    const h = y1 - y0;
    // in steps, so a word changed a little is still covered by the same stroke
    const a = Math.max(-0.01 * well.w, Math.floor((x0 - h * 0.18) / step) * step);
    const b = Math.min(1.01 * well.w, Math.ceil((x1 + h * 0.18) / step) * step);
    const t = Math.max(-h * 0.04, y0 - h * 0.13);
    const d = Math.min(well.h + h * 0.04, y1 + h * 0.13);
    const pts: [number, number][] = [];
    const n = 6;
    for (let i = 0; i <= n; i++) pts.push([a + ((b - a) * i) / n, t + (dice() - 0.5) * h * 0.07]);
    pts.push([b + dice() * h * 0.12, t + (d - t) * 0.35], [b - dice() * h * 0.1, t + (d - t) * 0.7]);
    for (let i = n; i >= 0; i--) pts.push([a + ((b - a) * i) / n, d + (dice() - 0.5) * h * 0.07]);
    pts.push([a - dice() * h * 0.12, t + (d - t) * 0.65], [a + dice() * h * 0.1, t + (d - t) * 0.3]);
    return `M${pts.map(([x, y]) => well.at(x, y).map((v) => v.toFixed(1)).join(' ')).join('L')}Z`;
  });
  const own: Cover = { surface: l.surface, line: l.line, strokes, from: l.goes.at, whole: l.until, over: [] };
  before.forEach((c) => {
    if (c.surface === l.surface && c.strokes.every((d) => strokes.includes(d))) own.over.push(c.line);
  });
  return own;
}

/** from the page back to a surface's board (a few steps of Newton: the way there is smooth) */
const boardOf = (well: Well) => (px: number, py: number): [number, number] => {
  let x = well.w / 2;
  let y = well.h / 2;
  for (let k = 0; k < 8; k++) {
    const [qx, qy] = well.at(x, y);
    const [a, b, c, d] = well.near(x, y);
    const det = a * d - b * c || 1e-6;
    const ex = px - qx;
    const ey = py - qy;
    x += (d * ex - c * ey) / det;
    y += (a * ey - b * ex) / det;
    x = Math.max(-well.w * 0.3, Math.min(well.w * 1.3, x));
    y = Math.max(-well.h * 0.5, Math.min(well.h * 1.5, y));
  }
  return [x, y];
};

/** what is written in every set of a song, for one shape of frame */
export function writingOf(o: WriteInput): SetWriting[] {
  const lines = o.lyrics?.synced ? o.lyrics.lines : [];
  const staged = o.words?.length && lines.length ? stagedLines(lines, o.words) : new Map<number, Staging>();
  return o.sets.map((set) => {
    const out: SetWriting = { set: set.id, lines: [], covers: [] };
    const sung = [...staged].map(([line, w]) => ({ here: w.set === set.id, ...sungOf(lines, line) }));
    // the last time it was away. (Before that it was seen again, with what was written there)
    const away: Away = (from, to) => {
      const others = sung.filter((x) => !x.here && x.t > from && x.end < to);
      const last = Math.max(...others.map((x) => x.t));
      const left = Math.max(from, ...sung.filter((x) => x.here && x.t < last).map((x) => x.end));
      const gone = others.filter((x) => x.t > left);
      return gone.length ? (gone.reduce((m, x) => Math.min(m, x.t), Infinity) + gone.reduce((m, x) => Math.max(m, x.end), -Infinity)) / 2 : null;
    };
    for (const s of set.surfaces ?? []) {
      const mine = [...staged].filter(([, w]) => w.set === set.id && w.surface === s.id).map(([line, staging]) => ({ staging, sung: sungOf(lines, line) }));
      const list = mine.filter((m) => m.sung.words.length && canWrite(m.sung.words.map((w) => w.text), o.letters)).sort((a, b) => a.sung.t - b.sung.t);
      if (!list.length) continue;
      const w = onSurface(set, s, list, o, away);
      out.lines.push(...w.lines);
      out.covers.push(...w.covers);
    }
    if (new Set(out.lines.map((l) => l.surface)).size > 1) apart(set, out, o, away);
    out.lines.sort((a, b) => a.from - b.from);
    for (const l of out.lines) amid.set(l, out);
    return out;
  });
}
const amid = new WeakMap<LaidLine, SetWriting>();
/** everything a line was written together with (the pen that writes it comes from one and goes on to another) */
export const writtenWith = (l: LaidLine): SetWriting | undefined => amid.get(l);

/* ───────── the song that is loaded ───────── */

export interface Staged {
  words: readonly Staging[];
  sets: readonly PaintedSet[];
  style: Style;
  /** once the alphabets are there: a line its hand can't write keeps its subtitle */
  letters?: Letters;
}
const songs = new Map<string, Staged>();
/** by world (looks.ts `worldIn`). Put again when the board or a set changes: nothing painted is touched by it */
export function putStaging(world: string, s: Staged | null) {
  if (s) songs.set(world, s);
  else songs.delete(world);
}
export const dropStaging = () => songs.clear();
export const stagingFor = (world: string): Staged | undefined => songs.get(world);

const drawn = new WeakMap<readonly LyricLine[], { of: Staged; by: Map<string, ReadonlySet<number>> }>();
const NONE: ReadonlySet<number> = new Set();
/** the lines whose words stand in this set's picture, so nothing else has to say them */
export function drawnLines(world: string, set: string, lines: readonly LyricLine[]): ReadonlySet<number> {
  const of = songs.get(world);
  if (!of?.words.length) return NONE;
  let had = drawn.get(lines);
  if (had?.of !== of) drawn.set(lines, (had = { of, by: new Map() }));
  let list = had.by.get(set);
  if (!list) {
    const surfaces = new Set(of.sets.find((s) => s.id === set)?.surfaces?.map((s) => s.id));
    const { letters } = of;
    const mine = new Set<number>();
    if (surfaces.size) for (const [i, w] of stagedLines(lines, of.words)) if (w.set === set && surfaces.has(w.surface) && (!letters || canWrite(wordsOf(lines[i]).map((x) => x.text), letters))) mine.add(i);
    had.by.set(set, (list = mine));
  }
  return list;
}

const quieter = new WeakMap<readonly LyricLine[], { of: Staged; plan: unknown; by: Map<string, Showing[]> }>();
/**
 * What the subtitles still have to say while a look is on: the showings without the lines that stand in its
 * picture (one with nothing left has no words). A line written in the place before or after counts as said when
 * that place is on for most of it, so no subtitle flashes up behind a cut.
 */
export function saidInPicture(look: string, lines: LyricLine[], shows: Showing[]): Showing[] {
  const world = worldIn(look);
  const of = songs.get(world);
  if (!of?.words.length) return shows;
  let had = quieter.get(lines);
  const { plan } = useStudio.getState();
  if (had?.of !== of || had.plan !== plan) quieter.set(lines, (had = { of, plan, by: new Map() }));
  const key = look.replace(/@.*$/, '');
  let out = had.by.get(key);
  if (out) return out;
  const here = setIn(look);
  const staged = stagedLines(lines, of.words);
  const said = (i: number) => {
    const set = staged.get(i)?.set;
    if (!set || !drawnLines(world, set, lines).has(i)) return false;
    if (set === here) return true;
    const mid = (lines[i].t + lines[i].end) / 2;
    const on = stretchAt(key.slice(0, key.length - here.length) + set, mid);
    return !!on && on.start <= mid && on.end > mid;
  };
  out = shows.map((s) => {
    const which = Array.from({ length: s.last - s.first + 1 }, (_, k) => s.first + k);
    if (!which.some(said)) return s;
    let at = 0;
    const words = which.flatMap((i) => {
      const n = wordsOf(lines[i]).length;
      const own = s.words.slice(at, (at += n));
      return said(i) ? [] : own;
    });
    return { ...s, words, text: words.map((w) => w.text).join(' ') };
  });
  had.by.set(key, out);
  return out;
}
