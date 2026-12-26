/**
 * Words that can't be read, mended without Claude: nothing is drawn again and nothing is said differently, only
 * where on its surface a line stands, how many rows it has, how big it is and what colour it is written in.
 *
 *   mendWords(song, room?)   → { song, changes, left }
 *
 * Every remedy is tried on the real thing (check.ts measures it) and kept only if the whole place is better for
 * it, the gentlest first. What is left is for Claude or a person: a surface in the wrong place, a line staged
 * where the video isn't, a figure who never leaves the wall. (Which shot shows a line is not mended here: the
 * edit already takes one that reads it, or makes one.)
 */
import type { LookRoom } from '../look';
import type { PaintedSet, Quad, Staging, Surface, XY } from '../format';
import { checkPlaces, faint, handOf, contrastIf, light, looksOf, styleOf, type Look, type WordSong } from './check';
import { wellOf } from './layout';
import { stagedLines } from './lines';
import { ASK } from './reads';
import type { WordFault } from './types';

export interface Mended {
  /** the same song with its surfaces and stagings changed (new objects where something changed, the old ones elsewhere) */
  song: WordSong;
  /** what was changed, a plain sentence each */
  changes: string[];
  /** what still can't be read, each with what would mend it */
  left: WordFault[];
}

/** surfaces one place may have (cleanWords.ts) */
const MOST = 8;
/** a colour is only changed for one that is well over the limit */
const SURE = ASK.contrast * 1.12;

/* ───────── changing a song ───────── */

const withSet = (s: WordSong, id: string, change: (set: PaintedSet) => PaintedSet): WordSong => ({ ...s, world: { ...s.world, sets: s.world.sets.map((x) => (x.id === id ? change(x) : x)) } });
const withSurface = (s: WordSong, set: string, id: string, change: (x: Surface) => Surface): WordSong => withSet(s, set, (p) => ({ ...p, surfaces: p.surfaces?.map((x) => (x.id === id ? change(x) : x)) }));
const withStaging = (s: WordSong, w: Staging | readonly Staging[], change: Partial<Staging>): WordSong => ({ ...s, world: { ...s.world, board: { ...s.world.board, words: s.world.board.words?.map((x) => (x === w || (Array.isArray(w) && w.includes(x)) ? { ...x, ...change } : x)) } } });
const surfaceOf = (s: WordSong, set: string, id: string) => s.world.sets.find((x) => x.id === set)?.surfaces?.find((x) => x.id === id);
const stagingOf = (s: WordSong, line: number) => (s.lyrics ? stagedLines(s.lyrics.lines, s.world.board.words ?? []).get(line) : undefined);

/**
 * The lines sung just before and after one on its surface. A line that is moved to a surface of its own no longer
 * makes the ones before it go, so where they'd stand in each other's way they move together.
 */
const NEAR = 7;
function company(s: WordSong, line: number, w: Staging): number[] {
  const lines = s.lyrics?.lines ?? [];
  const on = [...stagedLines(lines, s.world.board.words ?? [])].filter(([, x]) => x.set === w.set && x.surface === w.surface).map(([n]) => n).sort((a, b) => lines[a].t - lines[b].t);
  const i = on.indexOf(line);
  let [a, b] = [i, i];
  if (a > 0 && lines[on[a]].t - lines[on[a - 1]].end < NEAR) a--;
  while (b + 1 < on.length && b - i < 2 && lines[on[b + 1]].t - lines[on[b]].end < NEAR) b++;
  return on.slice(a, b + 1);
}

/** a part of a surface, in shares of it: left, top, right, bottom. It lies the way the whole does */
function part(q: Quad, [u0, v0, u1, v1]: Part): Quad {
  const w = wellOf({ quad: q }, false);
  const at = (u: number, v: number): XY => w.at(u * w.w, v * w.h).map((x) => Math.round(x * 10) / 10) as XY;
  return [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
}
type Part = [number, number, number, number];
const PARTS: { id: string; says: string; at: Part }[] = [
  { id: 'right', says: 'right part', at: [0.34, 0, 1, 1] },
  { id: 'left', says: 'left part', at: [0, 0, 0.66, 1] },
  { id: 'top', says: 'upper part', at: [0, 0, 1, 0.62] },
  { id: 'right-half', says: 'right half', at: [0.5, 0, 1, 1] },
  { id: 'left-half', says: 'left half', at: [0, 0, 0.5, 1] },
  { id: 'low', says: 'lower part', at: [0, 0.4, 1, 1] },
  { id: 'right-end', says: 'right end', at: [0.62, 0, 1, 1] },
  { id: 'left-end', says: 'left end', at: [0, 0, 0.38, 1] },
];

/* ───────── how bad it is ───────── */

const weight = (f: WordFault) => {
  const off = f.what === 'covered' || f.what === 'crowded' || f.what === 'camera' || f.what === 'late' ? Math.abs(f.has - f.wants) : (f.wants - f.has) / Math.max(1e-3, f.wants);
  return 1 + 3 * Math.min(1, Math.max(0, off));
};
/** faults, and below them how hard the lines are to read: a letter behind somebody's head is allowed, but not liked */
const pain = (p: Pick<Places, 'faults' | 'strains'>) => p.faults.reduce((n, f) => n + weight(f), 0) + p.strains.reduce((n, x) => n + x.covered * 3 + Math.min(4, x.lost) * 0.7 + Math.max(0, 1 - x.small / EASY) * 1.5 + Math.max(0, TIGHT - x.room) * 15, 0);
type Places = ReturnType<typeof checkPlaces>;
/** letters this high read without effort (share of the frame's short side) */
const EASY = 0.036;
/** less room than this between the words and the edge of the frame looks like a mistake */
const TIGHT = 0.03;
/** a remedy has to be worth this much */
const WORTH = 0.3;

interface Remedy {
  says: string;
  song: WordSong;
}

/** what could help a line, the gentlest first */
function remedies(s: WordSong, { line, set, surface: id }: Pick<WordFault, 'line' | 'set' | 'surface'>, faults: WordFault[]): Remedy[] {
  const surface = surfaceOf(s, set, id);
  const w = stagingOf(s, line);
  if (!surface || !w) return [];
  const out: Remedy[] = [];
  // (no fault, but it is behind something in part)
  const has = (...what: WordFault['what'][]) => (faults.length ? faults.some((f) => what.includes(f.what)) : what.includes('covered'));
  const who = `Line ${line + 1}`;
  const count = s.world.sets.find((x) => x.id === set)?.surfaces?.length ?? 0;
  const rows = (k: number): Remedy | null => (surface.rows + k <= 8 && !surface.along ? { says: `"${id}" has ${surface.rows + k} rows now, for line ${line + 1}.`, song: withSurface(s, set, id, (x) => ({ ...x, rows: x.rows + k })) } : null);
  const own = (name: string, says: string, change: (x: Surface) => Surface, movers: readonly Staging[] = [w]): Remedy | null => {
    // a part that was made for another line is used again
    const had = surfaceOf(s, set, name);
    if (had) return had.id === id ? null : { says, song: withStaging(s, movers, { surface: name }) };
    if (count >= MOST) return null;
    return { says, song: withStaging(withSet(s, set, (p) => ({ ...p, surfaces: [...(p.surfaces ?? []), change({ ...surface, id: name, of: surface.of ?? id })] })), movers, { surface: name }) };
  };
  const upright = faults.length > 0 && faults.every((f) => f.shape === 'tall');

  if (has('small')) {
    if ((w.size ?? 1) < 1) out.push({ says: `${who} takes the whole of "${id}" now.`, song: withStaging(s, w, { size: 1 }) });
    if (w.strong?.length) out.push({ says: `No word of line ${line + 1} is written bigger than the rest now.`, song: withStaging(s, w, { strong: undefined }) });
  }
  if (has('small', 'cut off', 'crowded')) for (const k of [1, 2, 3]) out.push(...[rows(k)].filter((x) => x !== null));
  if (upright && has('small', 'cut off') && !surface.along)
    for (const [k, share] of [[1, 0.7], [2, 0.55], [3, 0.42]] as const) {
      const u = (1 - share) / 2;
      out.push({ says: `In an upright frame "${id}" is its middle ${Math.round(share * 100)}% now, with ${Math.min(8, surface.rows + k)} rows, so its letters are bigger.`, song: withSurface(s, set, id, (x) => ({ ...x, rows: Math.min(8, x.rows + k), tall: part(x.tall ?? x.quad, [u, 0, 1 - u, 1]) })) });
    }
  if (has('covered', 'cut off') && !surface.along) {
    const base = id.replace(/-(right|left|top|low)(-half|-end)?(-rows)?$/, '');
    const whole = surfaceOf(s, set, base) ?? surface;
    const why = faults.length ? (has('covered') ? `so that less of line ${line + 1} is behind what stands in front` : `so that line ${line + 1} is inside the frame`) : `so that line ${line + 1} has nothing in front of it and room round it`;
    const near = company(s, line, w);
    for (const group of near.length > 1 ? [[line], near] : [[line]]) {
      const movers = group.map((n) => stagingOf(s, n)).filter((x) => x !== undefined);
      const they = group.length > 1 ? `Lines ${group.map((n) => n + 1).join(', ').replace(/, (\d+)$/, ' and $1')} stand` : `${who} stands`;
      for (const p of PARTS)
        for (const more of p.id === 'top' || p.id === 'low' ? [0] : [0, 2]) {
          const r = own(`${base}-${p.id}${more ? '-rows' : ''}`, `${they} on the ${p.says} of "${base}" now, ${why}.`, (x) => ({ ...x, what: `${whole.what} (its ${p.says})`.slice(0, 240), rows: Math.min(8, whole.rows + more), quad: part(whole.quad, p.at), ...(whole.tall ? { tall: part(whole.tall, p.at) } : {}) }), movers);
          if (r) out.push(r);
        }
    }
  }
  if (has('late')) out.push(...[own(`${id}-quick`, `${who} is there at once when it is sung, instead of being written.`, (x) => ({ ...x, arrive: 'light' }))].filter((x) => x !== null));
  return out;
}

/** places first: rows, sizes, parts of a surface. Nothing is drawn for it */
async function mendPlaces(s: WordSong, changes: string[]): Promise<WordSong> {
  const tried = new Set<string>();
  const all = checkPlaces(s);
  // a place at a time: what is changed in one is nothing to the others
  for (const set of new Set(all.films.map((f) => f.set.id))) {
    const sets = new Set([set]);
    const only = <T extends { set: string }>(list: T[]) => list.filter((x) => x.set === set);
    let now: Pick<Places, 'faults' | 'strains'> = { faults: only(all.faults), strains: only(all.strains) };
    for (let round = 0; round < 60; round++) {
      // (where the camera has gone on to a line that is sung over this one, no other place on its surface helps it)
      const open = now.faults.filter((x) => !((x.what === 'cut off' || x.what === 'small') && now.faults.some((y) => y.what === 'camera' && y.line === x.line && y.shape === x.shape)));
      const f = open.find((x) => ['small', 'cut off', 'covered', 'crowded', 'late'].includes(x.what) && !tried.has(`${x.line}/${x.what}`));
      const bad = f ?? now.strains.find((x) => (x.lost || x.room < TIGHT) && !tried.has(`${x.line}/covered`));
      if (!bad) break;
      tried.add(`${bad.line}/${f?.what ?? 'covered'}`);
      const was = pain(now);
      const of = <T extends { line: number }>(list: T[]) => list.filter((x) => x.line === bad.line);
      let best: { r: Remedy; places: Places; sum: number } | null = null;
      for (const r of remedies(s, bad, of(open))) {
        const places = checkPlaces(r.song, { sets });
        const sum = pain(places);
        // (the ones that change more come later, and must be worth it)
        if (sum < (best ? best.sum : was) - WORTH) best = { r, places, sum };
        // nothing to wish for in this line any more, and nobody else is worse off: no need to look further
        if (best?.r === r && sum <= was - pain({ faults: of(now.faults), strains: of(now.strains) }) + 0.1) break;
      }
      await new Promise((next) => setTimeout(next));
      if (!best) continue;
      s = best.r.song;
      changes.push(best.r.says);
      now = best.places;
    }
  }
  return s;
}

/* ───────── colours ───────── */

const parse = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

/** the colours of the style a surface could be written in: its own first, then what is nearest to those */
function inksFor(s: WordSong, x: Surface): string[] {
  const { colours } = styleOf(s);
  const [r, g, b] = parse(colours[x.colours[0]] ?? '#888888');
  // the same sort of colour, lighter or darker, before another sort
  const away = (id: string) => {
    const [p, q, o] = parse(colours[id]);
    const [m, n] = [(p + q + o) / 3, (r + g + b) / 3];
    return Math.hypot(p - m - (r - n), q - m - (g - n), o - m - (b - n)) + Math.abs(m - n) * 0.15;
  };
  const rest = Object.keys(colours).filter((c) => !x.colours.includes(c)).sort((a, c) => away(a) - away(c));
  return [...x.colours.filter((c) => Object.hasOwn(colours, c)), ...rest];
}

/** the least contrast a colour would have where these were looked at, and in how many of them it would read */
function wouldRead(s: WordSong, set: PaintedSet, x: Surface, ink: string, looks: Look[]): { least: number; many: number } {
  const { colours } = styleOf(s);
  const layer = set.layers.find((l) => l.id === x.layer);
  const z = layer?.z ?? 0;
  const air = layer?.air ?? set.air.amount * 0.78 * (1 - Math.exp(-Math.max(0, z) * 0.22));
  const veil = parse(colours[set.air.colour] ?? '#888888');
  const c = parse(colours[ink]).map((v, i) => Math.round(v + (veil[i] - v) * air)) as [number, number, number];
  const lum = light(...c);
  const all = looks.map((k) => contrastIf(lum, k));
  return { least: Math.min(Infinity, ...all), many: all.filter((v) => v >= SURE).length };
}

/** surfaces whose words don't stand out, in another colour. Returns the lines to look at again */
function recolour(s: WordSong, faults: WordFault[], looks: Look[], said: Map<string, string>): { song: WordSong; again: Set<number> } {
  const again = new Set<number>();
  const strong = new Set((s.world.board.words ?? []).filter((w) => w.strong?.length).map((w) => `${w.set}/${w.surface}`));
  for (const key of new Set(faults.map((f) => `${f.set}|${f.surface}`))) {
    const [set, id] = key.split('|');
    const place = s.world.sets.find((x) => x.id === set);
    const surface = place?.surfaces?.find((x) => x.id === id);
    if (!place || !surface) continue;
    const lines = new Set([...stagedLines(s.lyrics?.lines ?? [], s.world.board.words ?? [])].filter(([, w]) => w.set === set && w.surface === id).map(([n]) => n));
    const seen = looks.filter((l) => lines.has(l.line));
    const inks = inksFor(s, surface).map((c) => ({ c, ...wouldRead(s, place, surface, c, seen) }));
    const good = inks.filter((k) => k.least >= SURE);
    const was = surface.colours[0];
    // (nothing reads everywhere: the one that does in the most places)
    const first = good[0] ?? inks.reduce((a, b) => (b.many > a.many || (b.many === a.many && b.least > a.least) ? b : a));
    // (where nothing reads, a colour that is hardly better is no reason to change what was chosen)
    const had = inks.find((k) => k.c === was);
    if (!good.length && had && first.many <= had.many && first.least < had.least + 0.4) continue;
    const thin = (surface.opacity ?? 1) < 1;
    if (first.c === was && !thin) {
      // the first reads: it is the words that count, in the second colour
      const second = good[1];
      if (!strong.has(`${set}/${id}`) || !second || second.c === surface.colours[1]) continue;
    }
    const colours = [first.c, ...good.map((k) => k.c), ...surface.colours].filter((c, i, all) => all.indexOf(c) === i).slice(0, 5);
    s = withSurface(s, set, id, (x) => ({ ...x, colours, ...(thin ? { opacity: 1 } : {}) }));
    const on = `"${id}" (${set})`;
    said.set(key, first.c === was ? (thin ? `The words on ${on} are in full paint now, not thinned.` : `The words that count on ${on} are in ${colours[1]} now.`) : `The words on ${on} are in ${first.c} now${good.length ? ': that reads against what is behind them' : ', which reads for more of its lines, but not for all'}.`);
    for (const n of lines) again.add(n);
  }
  return { song: s, again };
}

/* ───────── all of it ───────── */

export async function mendWords(s: WordSong, room: LookRoom | null): Promise<Mended> {
  const changes: string[] = [];
  handOf(s);
  s = await mendPlaces(s, changes);
  let { faults, films } = checkPlaces(s);
  if (!room || !films.length) return { song: s, changes, left: inOrder(faults) };
  let looks = await looksOf(s, films, room);
  let pale = faint(s, films, looks);
  // what is said last about a surface's colour is what holds
  const said = new Map<string, string>();
  for (let round = 0; round < 2 && pale.length; round++) {
    const next = recolour(s, pale, looks, said);
    if (!next.again.size) break;
    s = next.song;
    ({ faults, films } = checkPlaces(s));
    looks = [...looks.filter((l) => !next.again.has(l.line)), ...(await looksOf(s, films, room, { lines: next.again }))];
    pale = faint(s, films, looks);
  }
  changes.push(...said.values());
  // (every colour of the style was tried by now)
  const stuck = pale.map((f) => ({ ...f, mend: `Line ${f.line + 1} has a contrast of ${f.has.toFixed(1)} : 1 on "${f.surface}" ${IN[f.shape]} and needs ${ASK.contrast} : 1, and no colour of the style reads there: what is behind it is light in one place and dark in another. Put the surface where it is calm behind.` }));
  return { song: s, changes, left: inOrder([...faults, ...stuck]) };
}
const IN: Record<WordFault['shape'], string> = { wide: 'in a wide frame', tall: 'in an upright frame', square: 'in a square frame' };
const inOrder = (list: WordFault[]) => list.sort((a, b) => a.line - b.line || a.shape.localeCompare(b.shape));
