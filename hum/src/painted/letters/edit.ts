/**
 * The edit follows the words.
 *
 * The song's own edit (shots.ts) knows nothing of what is written where. Here the stretches in which a line
 * is sung are taken over: only a shot that holds the line, readable, may be on from its first word until a
 * moment after its last, and it hardly moves meanwhile. Cuts fall between lines, on a cut the song had there
 * or on a beat. Shots of the set are used where they can read the line; where none can (in this shape of
 * frame), or the same one would be up for too long, a shot is made that holds the words with the place round
 * them. Between passages the song's own edit goes on as it was.
 *
 * The lines of a passage are shared out over shots all at once (the cheapest way through it), so a shot is
 * never spent on one line and missed on the next.
 */
import { momentsFor } from '../../moments';
import { originalOf } from '../../state/planCache';
import type { TrackAnalysis } from '../../core/types';
import type { Box, CameraShot, PaintedSet } from '../format';
import { addShot, between, fitShot, fitted, inItsTime, type Cut, type Fitted, type View } from '../shots';
import { CAST } from '../format';
import { join, treesOf, type Node } from '../stage/tree';
import { ASK, highIn, seenBy, wayBetween, type Read } from './reads';

/** s without words from which the song's own edit gets its turn again */
const FREE = 2.6;
/** no piece of it is shorter than this */
const PIECE = 1.5;
/** the song's first look at a place is not cut short */
const OPENS = 2.4;
/** the eye is there this long before the first word */
const EARLY = 0.12;
/** the camera's own pace over words, share of the frame a second: well under what is allowed (ASK.speed) */
const PACE = 0.03;
/** a shot that holds words may be up this long before it costs */
const LONG = 7.5;
/** room there should be between the words and the edge of the frame, of its short side */
const ROOM = 0.05;
const STEPS = 8;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/* ───────── shots made to read by ───────── */

const people = new WeakMap<PaintedSet, { box: Box; z: number }[]>();
/** who is in the picture: the cast, and other things built of parts that turn on each other */
function figuresIn(set: PaintedSet): { box: Box; z: number }[] {
  const had = people.get(set);
  if (had) return had;
  const out: { box: Box; z: number }[] = [];
  const turning = (n: Node): number => (n.item.moves?.some((m) => m.do === 'turn') ? 1 : 0) + n.kids.reduce((s, k) => s + turning(k), 0);
  const cast = (n: Node): boolean => n.item.id.startsWith(CAST) || n.kids.some(cast);
  const cover = (n: Node): Box | null => n.kids.reduce<Box | null>((b, k) => { const c = cover(k); return c ? join(b, c) : b; }, n.leaves[0]?.covers ?? null);
  treesOf(set).trees.forEach((nodes, i) => {
    const l = set.layers[i];
    if (l.kind !== 'drawn' || l.z > 4 || l.z < -0.4 || (l.soft ?? 0) > 0.3) return;
    for (const n of nodes) {
      if (n.copies || !(cast(n) || (n.size >= 5 && turning(n) >= 3))) continue;
      const box = cover(n);
      if (box && box[3] > 60 && box[3] < 1100 && box[2] < 900) out.push({ box, z: l.z });
    }
  });
  people.set(set, out);
  return out;
}

const sizeFor = (h: number): CameraShot['size'] => (h > 820 ? 1 : h > 600 ? 2 : h > 400 ? 3 : h > 240 ? 4 : 5);

interface Framed {
  shot: CameraShot;
  z: number;
  /** it can't be both in the frame and big enough here */
  poor: boolean;
}
/**
 * Two or three framings that hold a box of words: as much of the place as the letters allow, a middle one,
 * and one close to the words. They sit off the middle, on the side away from whoever is near them.
 */
function framings(set: PaintedSet, r: Pick<Read, 'box' | 'z' | 'small' | 'surface'>, aspect: number): Framed[] {
  const [bx, by, bw, bh] = r.box;
  const mx = bx + bw / 2;
  const my = by + bh / 2;
  const short = Math.min(1, aspect);
  const holding = (share: number) => Math.max(bh / share, bw / (share * aspect));
  // the farthest at which the letters can still be read, with something to spare
  const far = Math.min(1480, r.small / (ASK.small * 1.22 * short));
  const near = Math.max(140, holding(0.8));
  const poor = holding(0.9) > far;
  const heights = poor ? [Math.max(120, holding(0.93))] : far < near * 1.12 ? [Math.min(far, near)] : far < near * 1.5 ? [far * 0.98, near] : [far * 0.96, Math.sqrt(far * near), near * 1.04];
  // whoever is nearest to the words and can be in the picture with them
  const near2 = figuresIn(set).map((f) => ({ ...f, off: Math.hypot(f.box[0] + f.box[2] / 2 - mx, f.box[1] + f.box[3] / 2 - my) })).sort((a, b) => a.off - b.off)[0];
  return heights.map((h, k) => {
    const w = h * aspect;
    const roomX = Math.max(0, (w - bw) / 2 - w * 0.05);
    const roomY = Math.max(0, (h - bh) / 2 - h * 0.05);
    let dx: number;
    let dy: number;
    const f = near2?.box;
    const all = f ? join(r.box, f) : null;
    if (f && all && all[2] < w * 0.94 && all[3] < h * 0.98) {
      // both fit: the frame round both, a little more room on the side they look into
      dx = all[0] + all[2] / 2 - mx;
      dy = all[1] + all[3] / 2 - my;
    } else {
      // toward the middle of the page, where the place is; the closest one sits the other way about
      const to = f ? f[0] + f[2] / 2 - mx : -mx;
      dx = (to < 0 ? -1 : 1) * w * (k === heights.length - 1 && k > 0 && !f ? -0.08 : 0.15);
      dy = h * 0.07;
    }
    dx = clamp(dx, -roomX, roomX);
    dy = clamp(dy, -roomY, roomY);
    const cx = mx + dx;
    const cy = my + dy;
    const box = (hh: number, x: number): Box => [x - (hh * aspect) / 2, cy - hh / 2, hh * aspect, hh].map((v) => Math.round(v * 10) / 10) as Box;
    // a breath of a move: in for the wide ones, along for the close one
    const by2 = poor ? 0 : 0.022;
    const drift = k === heights.length - 1 && k > 0 ? Math.sign(dx || 1) * w * 0.018 : 0;
    const from = { hold: box(h * (1 + by2), cx - drift) };
    const to = { hold: box(h * (1 - by2), cx + drift) };
    return { shot: { id: `read-${r.surface.id}-${[mx, my, bw, h, aspect * 100, dx].map(Math.round).join('.')}`, size: sizeFor(h), serves: {}, from, to, move: 'even' as const }, z: r.z, poor };
  });
}

/* ───────── which shot holds which lines ───────── */

interface Choice {
  /** its place in the set, or -1 for one that is made if it is taken */
  index: number;
  made: Framed | null;
  id: string;
  size: number;
  fit: Fitted;
  mid: View;
}
interface Way {
  cost: number;
  by: [number, number];
}

/** how a shot reads these lines in `len` seconds: what of its travel it may use. Null: it can't */
function reading(c: Choice, lines: readonly Read[], len: number, aspect: number): Way | null {
  let ok = (1 << (STEPS + 1)) - 1;
  const views = Array.from({ length: STEPS + 1 }, (_, k) => between(c.fit, k / STEPS));
  for (const r of lines)
    views.forEach((v, k) => {
      const s = seenBy(v, r, aspect);
      const good = c.made?.poor ? s.inside > 0.9 : s.inside >= 0.985 && s.room >= 0.012 && s.small >= ASK.small * 1.08;
      if (!good) ok &= ~(1 << k);
    });
  // the longest stretch of its travel in which every line can be read
  let best = 0;
  let from = 0;
  for (let k = 0, run = 0; k <= STEPS; k++) {
    run = ok & (1 << k) ? run + 1 : 0;
    if (run > best) {
      best = run;
      from = k - run + 1;
    }
  }
  if (!best) return null;
  let u0 = from / STEPS;
  let u1 = (from + best - 1) / STEPS;
  const way = Math.max(...lines.map((r) => wayBetween(between(c.fit, u0), between(c.fit, u1), r, aspect)));
  const may = PACE * len;
  if (way > may) {
    const mid = (u0 + u1) / 2;
    const half = ((u1 - u0) / 2) * (may / way);
    [u0, u1] = [mid - half, mid + half];
  }
  const v = between(c.fit, (u0 + u1) / 2);
  let cost = 0;
  for (const r of lines) {
    const high = highIn(v, r.z, r.small, aspect);
    // (words that touch the edge of the frame can be read, but it is no picture)
    const tight = Math.max(0, ROOM - seenBy(v, r, aspect).room);
    cost += (Math.max(0, 0.034 - high) * 60 + Math.max(0, high - 0.11) * 8 + tight * 40) / lines.length;
  }
  return { cost, by: [u0, u1] };
}

/** two shots that look nearly the same, cut together, look like a mistake */
function alike(a: Choice, b: Choice, aspect: number): boolean {
  if (a.id === b.id) return true;
  const k = Math.max(a.mid.h / b.mid.h, b.mid.h / a.mid.h);
  return k < 1.22 && Math.hypot((a.mid.cx - b.mid.cx) / aspect, a.mid.cy - b.mid.cy) < 0.22 * Math.min(a.mid.h, b.mid.h);
}

interface Seg {
  from: number;
  to: number;
  c: Choice;
  by: [number, number];
}

/** the cheapest way through a passage: its lines shared out over shots */
function share(set: PaintedSet, lines: Read[], own: Choice[], moment: (t: number) => string, total: number, aspect: number): Seg[] {
  interface State {
    cost: number;
    seg: Seg;
    prev: State | null;
  }
  const ends: State[][] = [];
  for (let j = 0; j < lines.length; j++) {
    const here: State[] = [];
    for (let i = j; i >= 0 && i > j - 7; i--) {
      const some = lines.slice(i, j + 1);
      const start = some[0].from;
      const end = Math.max(...some.map((r) => r.to));
      const len = end - start;
      if (i < j && len > 15) break;
      const list = own.filter((c) => inItsTime(set.shots[c.index], { start, end }, total));
      const one = some.every((r) => r.surface === some[0].surface);
      if (one) {
        const box = some.reduce<Box | null>((b, r) => join(b, r.box), null)!;
        const small = Math.min(...some.map((r) => r.small));
        for (const f of framings(set, { box, z: some[0].z, small, surface: some[0].surface }, aspect)) {
          // (what doesn't fit is only taken line by line)
          if (f.poor && i < j) continue;
          const fit = fitted(set, f.shot, aspect, undefined, f.z);
          list.push({ index: -1, made: f, id: f.shot.id, size: f.shot.size, fit, mid: between(fit, 0.5) });
        }
      }
      const m = moment((start + end) / 2);
      // (a line that begins before the last has been written can't have a cut of its own without hurting it)
      const before = lines[i - 1];
      const hurt = !before ? 0 : before.whole > some[0].from + 0.02 ? 9 : 1.2 * clamp((before.to - some[0].from) / ASK.tail, 0, 1);
      for (const c of list) {
        const way = reading(c, some, len, aspect);
        if (!way) continue;
        const own1 = 1 + way.cost + hurt + (c.made ? (c.made.poor ? 30 : 1.3) : -0.45 * (set.shots[c.index].serves[m] ?? 0)) + Math.max(0, len - LONG) * 0.35 + Math.max(0, 1.8 - len) * 1.4;
        let best: State | null = null;
        let sum = Infinity;
        if (!i) sum = own1;
        else
          for (const p of ends[i - 1]) {
            // the same again right after itself is a jump; the same after one other is a little dull
            const cut = alike(p.seg.c, c, aspect) ? 7 : p.seg.c.size === c.size ? 0.35 : 0;
            const again = p.prev && p.prev.seg.c.id === c.id ? 0.5 : 0;
            if (p.cost + own1 + cut + again < sum) {
              sum = p.cost + own1 + cut + again;
              best = p;
            }
          }
        if (sum < Infinity) here.push({ cost: sum, seg: { from: i, to: j, c, by: way.by }, prev: best });
      }
    }
    if (!here.length) {
      // nothing holds it at all (it reaches past the page): the shot that shows most of it
      const r = lines[j];
      const list = [...own, ...framings(set, r, aspect).map((f): Choice => { const fit = fitted(set, f.shot, aspect, undefined, f.z); return { index: -1, made: f, id: f.shot.id, size: f.shot.size, fit, mid: between(fit, 0.5) }; })];
      const c = list.reduce((x, y) => (seenBy(y.mid, r, aspect).inside > seenBy(x.mid, r, aspect).inside ? y : x));
      const p = j ? ends[j - 1].reduce((x, y) => (y.cost < x.cost ? y : x)) : null;
      here.push({ cost: (p?.cost ?? 0) + 60, seg: { from: j, to: j, c, by: [0.5, 0.5] }, prev: p });
    }
    ends.push(here);
  }
  const out: Seg[] = [];
  let s: State | null = ends[ends.length - 1].reduce((x, y) => (y.cost < x.cost ? y : x));
  while (s) {
    out.unshift(s.seg);
    s = s.prev;
  }
  return out;
}

/* ───────── the edit ───────── */

export function followWords(a: TrackAnalysis, set: PaintedSet, story: Cut[], reads: readonly Read[], aspect: number): Cut[] {
  const song = originalOf(a);
  const total = Math.max(1, a.duration);
  const beat = 60 / Math.max(50, Math.min(200, a.bpm || 120));
  const first = story[0]?.start ?? 0;
  const last = story[story.length - 1]?.end ?? total;
  const lines = reads.filter((r) => r.to > first && r.from < last);
  if (!lines.length || !story.length) return story;
  const parts = momentsFor(song);
  const takeAt = (t: number) => story.findLast((k) => k.start <= t + 1e-3) ?? story[0];
  const moment = (t: number) => takeAt(t).moment ?? parts[0];
  const own: Choice[] = set.shots.map((s, i) => {
    const fit = fitShot(set, i, aspect);
    return { index: i, made: null, id: s.id, size: s.size, fit, mid: between(fit, 0.5) };
  });

  /** the best moment to cut in a gap: where the song cut anyway, else on a beat, else as late as it can be */
  const cutIn = (lo: number, hi: number, late = true): number => {
    if (hi <= lo) return hi;
    const cuts = story.map((k) => k.start).filter((t) => t >= lo && t <= hi);
    if (cuts.length) return late ? cuts[cuts.length - 1] : cuts[0];
    const sec = song.sections.findLast((s) => s.start <= hi)?.start ?? 0;
    const on = sec + (late ? Math.floor((hi - sec) / beat + 1e-6) : Math.ceil((lo - sec) / beat - 1e-6)) * beat;
    return on >= lo && on <= hi ? on : late ? hi : lo;
  };
  const gap = (x: Read, y: Read) => (x.to <= y.from - EARLY ? cutIn(x.to, y.from - EARLY) : clamp(y.from - 0.04, Math.min(x.whole, y.from), y.from));

  // passages: lines with no time between them for anything else
  const runs: Read[][] = [];
  let until = -Infinity;
  for (const r of lines) {
    if (!runs.length || r.from - until > FREE) runs.push([r]);
    else runs[runs.length - 1].push(r);
    until = Math.max(until, r.to);
  }

  const out: Cut[] = [];
  /** the song's own edit, from here to there */
  const tell = (from: number, to: number) => {
    const some = story.filter((k) => k.end > from + 1e-3 && k.start < to - 1e-3).map((k): Cut => ({ ...k, start: Math.max(k.start, from), end: Math.min(k.end, to) }));
    // slivers left by what the words took go to their neighbour
    for (let i = 0; i < some.length && some.length > 1; i++) {
      if (some[i].end - some[i].start >= PIECE) continue;
      const whole = story.some((k) => k.start === some[i].start && k.end === some[i].end);
      if (whole) continue;
      if (i > 0) some[i - 1].end = some[i].end;
      else some[1].start = some[0].start;
      some.splice(i--, 1);
    }
    out.push(...some);
  };

  let at = first;
  let before: Read | null = null;
  for (const [n, run] of runs.entries()) {
    const segs = share(set, run, own, moment, total, aspect);
    const next = run[0].from;
    let start = cutIn(Math.max(at, next - 1.8), next - EARLY);
    if (start < at || start - at < (before ? PIECE : OPENS)) start = before ? Math.max(at, Math.min(gap(before, run[0]), next)) : at;
    if (start - at >= (before ? PIECE : OPENS)) tell(at, start);
    else if (out.length) out[out.length - 1].end = start;
    segs.forEach((s, k) => {
      const some = run.slice(s.from, s.to + 1);
      const from = k ? out[out.length - 1].end : start;
      const to = k < segs.length - 1 ? gap(some.reduce((x, y) => (y.to > x.to ? y : x)), run[s.to + 1]) : Math.max(...some.map((r) => r.to));
      const setup = s.c.made ? addShot(set, s.c.made.shot, s.c.made.z) : s.c.index;
      const was = takeAt((from + to) / 2);
      out.push({ start: from, end: to, setup, moment: was.moment, lands: was.lands && Math.abs(was.start - from) < 0.05, by: s.by, lines: some.map((r) => r.line) });
    });
    const end = out[out.length - 1];
    before = run.reduce((x, y) => (y.to > x.to ? y : x));
    const then = runs[n + 1]?.[0].from ?? last;
    end.end = Math.min(last, cutIn(end.end, Math.max(end.end, Math.min(end.end + 1.8, then - EARLY)), false));
    if (!runs[n + 1] && last - end.end < PIECE) end.end = last;
    at = end.end;
  }
  if (last - at >= PIECE) tell(at, last);

  // the song's own shots, next to a shot of the words: never the same one twice running
  const done: Cut[] = [];
  out.forEach((k, i) => {
    const b = done[done.length - 1];
    const next = out[i + 1];
    if (!k.by && b && (b.setup === k.setup || (next?.by && next.setup === k.setup))) {
      const worth = (s: number) => (set.shots[s].serves[k.moment] ?? 0) - Math.abs(set.shots[s].size - set.shots[k.setup].size) * 0.1;
      const may = set.shots.map((_, s) => s).filter((s) => s !== b.setup && s !== next?.setup && inItsTime(set.shots[s], k, total));
      if (may.length) k.setup = may.reduce((x, y) => (worth(y) > worth(x) ? y : x));
      else if (b.setup === k.setup) {
        // there is no other: it stays where it is
        b.end = k.end;
        return;
      }
    }
    done.push(k);
  });
  return done;
}
