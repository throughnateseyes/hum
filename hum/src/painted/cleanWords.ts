/**
 * The words' part of a painted world, made safe like the rest of it (clean.ts, whose tools it uses): how the
 * song writes, the places in a picture where words can be, which line goes where, and a place blocked in.
 *
 *   cleanHand       a way of writing, with any letters drawn for it
 *   cleanSurfaces   where words can be in a place: on a layer that exists, four corners one can write between
 *   cleanStagings   which line is on which surface
 *   cleanRough      a place in a few big shapes, with its surfaces and shots
 *   cleanLines      what each line of the song could be in a picture
 *   cleanSpent      what the drawing has taken so far
 *
 * A line is only ever named by its place in the lyrics, counted from 0 in the data and from 1 in what is said
 * about it (as letters/check.ts does). Its text is never in here.
 */
import { cleanMoves, cleanShape, cleanShots, colourIn, drop, Faults, get, isObj, list, lightness, maybe, num, oneOf, Room, slug, text, whole, xy } from './clean';
import { ARRIVE, HANDS, LEAVE, type Block, type Box, type CameraShot, type Glyph, type Hand, type PaintedSet, type Quad, type RoughSet, type SongBrief, type Staging, type Style, type Surface, type XY } from './format';
import { usualHand } from './letters/hands';
import { pathBox, readPath, writePath } from './stage/path';

/** what one line of the song could be in a picture, in our words, and how much the song hangs on it (1 the most; not given: it doesn't) */
export interface LineIdea {
  line: number;
  be: string;
  carries?: number;
}
export type Brief = SongBrief & { lines?: LineIdea[] };

/** what a song has taken so far: Claude's working time added up (side by side counts double), what it wrote (thinking included) and read */
export interface Spent {
  ms: number;
  written: number;
  read: number;
  asks: number;
  /** some of it is worked out from how long it took, because the server didn't say */
  about?: boolean;
  /** the same for each step */
  by: Record<string, { n: number; ms: number; written: number }>;
}

/* ───────── the hand ───────── */

const GLYPHS = 60;
const near = (v: number) => Math.round(v);

/** letters drawn for this song: each stands on y 0, a capital 100 high, so one that is somewhere else entirely is left out */
function cleanGlyphs(raw: unknown, style: Style, f: Faults): Record<string, Glyph> | undefined {
  if (!isObj(raw)) return undefined;
  const out: Record<string, Glyph> = {};
  const room = new Room(f);
  room.path = 60_000;
  room.shapes = 500;
  for (const [ch, g] of Object.entries(raw)) {
    if ([...ch].length !== 1 || /\s/.test(ch) || !isObj(g)) {
      f.say('A letter in the hand’s "glyphs" is named by one character, and is { wide, shapes }.');
      continue;
    }
    if (Object.keys(out).length >= GLYPHS) {
      f.say(`The hand has more than ${GLYPHS} letters of its own; the rest come from its base.`);
      break;
    }
    const where = `The letter "${ch}"`;
    const shapes = list(g.shapes).slice(0, 24).map((s) => cleanShape(s, style, room, f, where)).filter((s) => s !== null);
    const boxes = shapes.filter((s) => !s.cut && s.inside !== 'end').map((s) => pathBox(s.d)).filter((b): b is Box => b !== null);
    if (!boxes.length) {
      f.say(`${where} has nothing drawn in it; the base's is used.`);
      continue;
    }
    const x0 = Math.min(...boxes.map((b) => b[0]));
    const y0 = Math.min(...boxes.map((b) => b[1]));
    const x1 = Math.max(...boxes.map((b) => b[0] + b[2]));
    const y1 = Math.max(...boxes.map((b) => b[1] + b[3]));
    const wide = num(g.wide, 4, 400, Math.max(10, x1 + 8));
    if (x0 < -90 || x1 > wide + 140 || y0 < -200 || y1 > 100 || (y1 - y0 < 5 && x1 - x0 < 5)) {
      f.say(`${where} is not where a letter stands (it fills x ${near(x0)} to ${near(x1)}, y ${near(y0)} to ${near(y1)}): the baseline is y 0, up is negative, a capital is 100 high and it starts at x 0. The base's is used.`);
      continue;
    }
    out[ch] = { wide, shapes };
  }
  return Object.keys(out).length ? out : undefined;
}

/** how well a paint hides what is under it: words, and shapes without detail, need that */
export const covers = (p: Style['paints'][string]): number => (p.opacity ?? 1) - (p.grain ?? 0) * 0.4 - (p.bleed ?? 0) - (p.kind === 'wash' || p.kind === 'marker' ? 0.5 : 0);
export const bestCover = (style: Style) => Object.keys(style.paints).reduce((a, b) => (covers(style.paints[b]) > covers(style.paints[a]) ? b : a));

/** a direction from before songs had a hand of their own writes with a plain one, in its own paint */
export const plainHand = (style: Style): Hand => ({ ...usualHand('signpainter'), paint: bestCover(style) });

export function cleanHand(raw: unknown, style: Style, f: Faults): Hand | undefined {
  if (!isObj(raw)) return undefined;
  const base = oneOf(raw.base, HANDS, 'signpainter');
  if (raw.base !== base) f.say(`The hand's base is one of ${HANDS.join(', ')}; ${base} was used.`);
  const paints = Object.keys(style.paints);
  let paint = text(raw.paint, 32);
  if (!get(style.paints, paint)) {
    const best = bestCover(style);
    f.say(`The hand writes with "${paint}", which is not one of the style's paints (${paints.join(', ')}); ${best} was used.`);
    paint = best;
  } else if (covers(style.paints[paint]) < 0.3) f.say(`The hand writes with "${paint}", which hardly covers: words written with it will be faint.`);
  const glyphs = cleanGlyphs(raw.glyphs, style, f);
  // what isn't said is as that hand usually is
  const usual = usualHand(base);
  // (thin letters break up in a grainy paint, and far off; fat ones close up when they are squeezed)
  const thin = base === 'schoolbook' || base === 'scrawl';
  const weight = num(raw.weight, 0, 1, usual.weight);
  const wide = num(raw.wide, 0.6, 1.5, usual.wide);
  if (thin && weight < 0.5 && style.paints[paint].kind === 'crayon') f.say(`A ${base} hand of weight ${weight} breaks up in crayon; it was made 0.5.`);
  if (base === 'poster' && wide < 0.8) f.say(`A poster hand closes up under a width of 0.8; it was made 0.8.`);
  return {
    base,
    manner: text(raw.manner, 400) || usual.manner,
    case: oneOf(raw.case, ['caps', 'small', 'as-is'] as const, usual.case),
    weight: thin && style.paints[paint].kind === 'crayon' ? Math.max(0.5, weight) : weight,
    wide: base === 'poster' ? Math.max(0.8, wide) : wide,
    slant: num(raw.slant, -30, 35, usual.slant),
    contrast: num(raw.contrast, 0, 1, usual.contrast),
    loose: num(raw.loose, 0, 1, usual.loose),
    gap: num(raw.gap, -0.05, 0.6, usual.gap),
    paint,
    ...(glyphs ? { glyphs } : {}),
  };
}

/* ───────── surfaces ───────── */

/** a layer words could belong to, and the items they could go behind */
export interface Holder {
  id: string;
  z: number;
  items: string[];
}
/** the layers of a drawn place, for its surfaces. An item inside another counts as the one it is in */
export const holdersOf = (set: Pick<PaintedSet, 'layers'>): Holder[] => set.layers.map((l) => ({ id: l.id, z: l.z, items: l.kind === 'drawn' ? l.items.map((i) => i.id) : [] }));

const cross = (a: XY, b: XY, c: XY) => (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
/** 1: four corners in reading order, bulging outward; -1: the same, seen from behind; 0: neither */
function wayRound(q: XY[]): 1 | -1 | 0 {
  const all = q.map((_, i) => cross(q[i], q[(i + 1) % 4], q[(i + 2) % 4]));
  return all.every((v) => v > 1) ? 1 : all.every((v) => v < -1) ? -1 : 0;
}
const long = (a: XY, b: XY) => Math.hypot(b[0] - a[0], b[1] - a[1]);
/** how wide and how high it is, taken in the middle */
const sizeOf = (q: Quad) => ({ w: (long(q[0], q[1]) + long(q[3], q[2])) / 2, h: (long(q[0], q[3]) + long(q[1], q[2])) / 2 });

/** the smallest a row of words can be, on the page: at the nearest a camera goes it is still read */
const ROW = 14;

export function cleanQuad(raw: unknown, rows: number, where: string, f: Faults): Quad | null {
  const given = list(raw);
  let q: XY[];
  if (given.length === 4 && given.every((v) => !Array.isArray(v))) {
    // a box is a quad seen from straight ahead
    const [x, y, w, h] = given.map((v) => num(v, -6000, 6000, NaN));
    q = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  } else q = given.slice(0, 4).map((p) => xy(p, 6000)).filter((p) => p !== undefined);
  if (q.length !== 4 || q.flat().some((v) => !Number.isFinite(v))) {
    f.say(`${where} needs four corners, each [x, y] on the page: top left, top right, bottom right, bottom left as one reads.`);
    return null;
  }
  const off = q.some(([x, y]) => Math.abs(x) > 1640 || Math.abs(y) > 840);
  q = q.map(([x, y]) => [Math.max(-1600, Math.min(1600, x)), Math.max(-800, Math.min(800, y))]);
  if (off) f.say(`${where} goes off the painted page (x -1600..1600, y -800..800); it was cut to it.`);
  let way = wayRound(q);
  if (way < 0) {
    // seen in a mirror: turned over so that the writing still runs to the right (or, on its side, down)
    const over = [[q[1], q[0], q[3], q[2]], [q[3], q[2], q[1], q[0]], [q[0], q[3], q[2], q[1]], [q[2], q[1], q[0], q[3]]];
    q = over.reduce((a, b) => (b[1][0] - b[0][0] > a[1][0] - a[0][0] ? b : a));
    way = wayRound(q);
    f.say(`${where} names its corners the wrong way round: top left, top right, bottom right, bottom left.`);
  } else if (way === 0) {
    // the right corners in a wrong order: round their middle, from the top left one
    const mx = q.reduce((s, p) => s + p[0], 0) / 4;
    const my = q.reduce((s, p) => s + p[1], 0) / 4;
    const round = [...q].sort((a, b) => Math.atan2(a[1] - my, a[0] - mx) - Math.atan2(b[1] - my, b[0] - mx));
    const first = round.reduce((best, p, i) => (p[0] + p[1] < round[best][0] + round[best][1] ? i : best), 0);
    q = [0, 1, 2, 3].map((i) => round[(first + i) % 4]);
    way = wayRound(q);
    if (way === 1) f.say(`${where} crosses itself: its corners go top left, top right, bottom right, bottom left. They were put in that order.`);
  }
  if (way !== 1) {
    f.say(`${where} is not four corners one can write between (they are in a line, or one is inside the others).`);
    return null;
  }
  const quad = q as unknown as Quad;
  const { w, h } = sizeOf(quad);
  if (w < 50 || h < ROW) {
    f.say(`${where} is only ${near(w)} wide and ${near(h)} high on the page: no words fit on it.`);
    return null;
  }
  const [l, r] = [long(quad[0], quad[3]), long(quad[1], quad[2])];
  if (Math.min(l, r) < Math.max(l, r) * 0.12) {
    f.say(`${where} runs to a point (one side is ${near(Math.min(l, r))} high, the other ${near(Math.max(l, r))}): words can't be read at its thin end.`);
    return null;
  }
  if (h / rows < ROW * 1.6) f.say(`${where} has ${rows} rows in a height of ${near(h)}: the letters will be about ${near((h / rows) * 0.6)} high. Fewer rows, or a taller surface.`);
  return quad;
}

/** how far letters may wander and still be read */
const STRAY: Partial<Record<string, number>> = { x: 80, y: 80, turn: 14, lean: 0.4, size: 0.35, wide: 0.35, high: 0.35 };

/** (Claude is asked for a few; mending cuts one into halves to give a line a calmer spot) */
export const SURFACES = 16;

export function cleanSurfaces(raw: unknown, style: Style, holders: Holder[], f: Faults): Surface[] | undefined {
  const given = list(raw).filter(isObj);
  if (!given.length || !holders.length) return undefined;
  if (given.length > SURFACES) f.say(`There are ${given.length} surfaces for words; ${SURFACES} is the most in one place.`);
  const out: Surface[] = [];
  const byLight = Object.keys(style.colours).sort((a, b) => lightness(style.colours[a]) - lightness(style.colours[b]));
  for (const s of given.slice(0, SURFACES)) {
    let id = slug(s.id, `words-${out.length + 1}`);
    while (out.some((x) => x.id === id)) id = `${id}-${out.length + 1}`;
    const where = `Surface "${id}"`;
    const rows = Math.round(num(s.rows, 1, 8, 2));
    const quad = cleanQuad(s.quad, rows, where, f);
    if (!quad) continue;
    const said = text(s.layer, 48);
    const holder = holders.find((h) => h.id === said) ?? holders.find((h) => slug(h.id, '') === slug(said, '-')) ?? holders.find((h) => h.items.includes(said));
    const on = holder ?? holders.reduce((a, b) => (Math.abs(b.z) < Math.abs(a.z) ? b : a));
    if (!holder) f.say(`${where} is on layer "${said.slice(0, 30)}", which doesn't exist (there are: ${holders.map((h) => h.id).join(', ')}); "${on.id}" was used.`);
    const behind = text(s.behind, 48);
    if (behind && !on.items.includes(behind)) f.say(`${where} goes behind "${behind.slice(0, 30)}", which is not one of the items of layer "${on.id}" (${on.items.slice(0, 12).join(', ')}).`);
    const colours = [...new Set(list(s.colours).filter((c) => typeof c === 'string').slice(0, 5).map((c) => colourIn(c, style.colours, f, where)))];
    if (!colours.length) f.say(`${where} names no colours to write in.`);
    // (there is always one that reads: the lightest and the darkest there are come last)
    for (const c of [byLight[byLight.length - 1], byLight[0]]) if (colours.length < 5 && !colours.includes(c)) colours.push(c);
    const tall = s.tall === undefined || s.tall === null ? null : cleanQuad(s.tall, rows, `${where} (tall)`, f);
    const path = typeof s.along === 'string' ? readPath(s.along.slice(0, 4000)) : null;
    if (typeof s.along === 'string' && s.along && !path) f.say(`${where} has a path to write along that can't be read.`);
    const moves = cleanMoves(list(s.moves).slice(0, 4), f, where)?.map((m) => ({ ...m, by: Math.max(-(STRAY[m.do] ?? 1), Math.min(STRAY[m.do] ?? 1, m.by)) }));
    const paint = text(s.paint, 32);
    const sh = isObj(s.shadow) ? s.shadow : null;
    // (a part of another surface, made so that a line can be read: whoever writes on that one writes here too)
    const of = slug(s.of, '');
    out.push({
      id,
      ...(of && of !== id && given.some((x) => slug(x.id, '') === of) ? { of } : {}),
      what: text(s.what, 240) || id,
      layer: on.id,
      ...(behind && on.items.includes(behind) ? { behind } : {}),
      quad,
      ...(tall ? { tall } : {}),
      ...(path ? { along: writePath(path.segs) } : {}),
      rows,
      align: oneOf(s.align, ['left', 'middle', 'right'] as const, 'middle'),
      colours,
      ...(get(style.paints, paint) ? { paint } : {}),
      arrive: oneOf(s.arrive, ARRIVE, 'written'),
      leave: oneOf(s.leave, LEAVE, 'fade'),
      ...drop({ opacity: maybe(s.opacity, 0.35, 1), before: maybe(s.before, 0, 1), glow: maybe(s.glow, 0, 1) }),
      ...(moves?.length ? { moves } : {}),
      ...(sh ? { shadow: { by: xy(sh.by, 60) ?? [4, 6], colour: colourIn(sh.colour ?? byLight[0], style.colours, f, where), opacity: num(sh.opacity, 0, 1, 0.35) } } : {}),
    });
  }
  return out.length ? out : undefined;
}

/* ───────── which line is where ───────── */

/** `sets`: the places there are, with the ids of their surfaces when those are known. `count`: how many lines the song has, when it is known */
export function cleanStagings(raw: unknown, sets: { id: string; surfaces?: string[] }[], f: Faults, count?: number): Staging[] {
  const by = new Map<number, Staging>();
  let past = 0;
  for (const s of list(raw).slice(0, 600)) {
    if (!isObj(s)) continue;
    const line = whole(s.line);
    if (line === null || line < 0 || line > 2000) {
      f.say('A line of the song is named by its number, as it is in the list of lines.');
      continue;
    }
    if (count !== undefined && line >= count) {
      past++;
      continue;
    }
    if (by.has(line)) {
      f.say(`Line ${line + 1} is put in two places; the first one counts.`);
      continue;
    }
    const set = sets.find((x) => x.id === s.set) ?? sets.find((x) => x.id === slug(s.set, ''));
    if (!set) {
      f.say(`Line ${line + 1} is written in "${text(s.set, 30)}", which is not one of the places (${sets.map((x) => x.id).join(', ')}).`);
      continue;
    }
    let surface = slug(s.surface, '');
    if (set.surfaces && !set.surfaces.includes(surface)) {
      const other = set.surfaces.find((x) => surface && (x.startsWith(surface) || surface.startsWith(x))) ?? set.surfaces[0];
      f.say(`Line ${line + 1} is written on "${surface}", which "${set.id}" doesn't have (${set.surfaces.join(', ') || 'it has none'}).`);
      if (!other) continue;
      surface = other;
    }
    if (!surface) {
      f.say(`Line ${line + 1} doesn't say what it is written on.`);
      continue;
    }
    const strong = [...new Set(list(s.strong).map(whole).filter((n): n is number => n !== null && n >= 0 && n < 60))].slice(0, 6);
    by.set(line, {
      line,
      print: text(s.print, 24).replace(/[^a-z0-9-]/gi, ''),
      set: set.id,
      surface,
      idea: text(s.idea, 300),
      ...drop({ size: maybe(s.size, 0.4, 1) }),
      ...(strong.length ? { strong } : {}),
    });
  }
  if (past) f.say(`${past} of the lines named are past the end of the song (it has ${count}).`);
  return [...by.values()].sort((a, b) => a.line - b.line);
}

export function cleanLines(raw: unknown): LineIdea[] | undefined {
  const by = new Map<number, LineIdea>();
  for (const l of list(raw).slice(0, 600)) {
    if (!isObj(l)) continue;
    const line = whole(l.line);
    const be = text(l.be, 260);
    if (line === null || line < 0 || line > 2000 || !be || by.has(line)) continue;
    const carries = whole(l.carries);
    by.set(line, { line, be, ...(carries !== null && carries >= 1 && carries <= 12 ? { carries } : {}) });
  }
  return by.size ? [...by.values()].sort((a, b) => a.line - b.line) : undefined;
}

/* ───────── a place blocked in ───────── */

export const BLOCKS = 14;

export function cleanRough(raw: unknown, style: Style): { rough: RoughSet; faults: string[] } | null {
  if (!isObj(raw)) return null;
  const f = new Faults();
  const id = slug(raw.id, 'set');
  const given = list(raw.blocks).filter(isObj);
  if (given.length > BLOCKS) f.say(`"${id}" has ${given.length} blocks; ${BLOCKS} is the most: only the big shapes.`);
  const blocks: Block[] = [];
  for (const b of given.slice(0, BLOCKS)) {
    let name = slug(b.id, `block-${blocks.length + 1}`);
    while (blocks.some((x) => x.id === name)) name = `${name}-${blocks.length + 1}`;
    const where = `Block "${name}" of "${id}"`;
    const p = typeof b.d === 'string' && b.d.length <= 6000 ? readPath(b.d) : null;
    if (!p?.segs.length) {
      f.say(`${where} has an outline that can't be read.`);
      continue;
    }
    const span = list(b.during).map((v) => num(v, 0, 1, NaN));
    const during: XY | undefined = span.length === 2 && span[1] > span[0] ? [span[0], span[1]] : undefined;
    blocks.push({ id: name, what: text(b.what, 120) || name, z: num(b.z, -0.6, 60, 0), d: writePath(p.segs), colour: colourIn(b.colour, style.colours, f, where), ...(during ? { during } : {}) });
  }
  if (!blocks.length) return null;
  // far to near, those at one depth as they were listed
  blocks.sort((a, b) => b.z - a.z);
  const surfaces = cleanSurfaces(raw.surfaces, style, blocks.map((b) => ({ id: b.id, z: b.z, items: [] })), f) ?? [];
  const shots: CameraShot[] = cleanShots(raw.shots, f);
  const li = isObj(raw.light) ? raw.light : {};
  const byLight = Object.keys(style.colours).sort((a, b) => lightness(style.colours[a]) - lightness(style.colours[b]));
  const light: PaintedSet['light'] = { from: xy(li.from, 6000) ?? [-600, -700], colour: colourIn(li.colour ?? byLight[byLight.length - 1], style.colours, f, 'light'), dark: colourIn(li.dark ?? byLight[0], style.colours, f, 'light.dark'), strength: num(li.strength, 0, 1, 0.5) };
  return { rough: { id, light, blocks, surfaces, shots }, faults: f.done() };
}

/* ───────── what it has taken ───────── */

export const NOTHING: Spent = { ms: 0, written: 0, read: 0, asks: 0, by: {} };
export function cleanSpent(raw: unknown): Spent | undefined {
  if (!isObj(raw)) return undefined;
  const n = (v: unknown) => Math.round(num(v, 0, 1e12, 0));
  const by: Spent['by'] = {};
  if (isObj(raw.by)) for (const [k, v] of Object.entries(raw.by).slice(0, 20)) if (/^[a-z]{2,20}$/i.test(k) && isObj(v)) by[k] = { n: n(v.n), ms: n(v.ms), written: n(v.written) };
  const s: Spent = { ms: n(raw.ms), written: n(raw.written), read: n(raw.read), asks: n(raw.asks), ...(raw.about === true ? { about: true } : {}), by };
  return s.asks ? s : undefined;
}
