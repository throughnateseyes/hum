/**
 * Everything Claude writes for a painted world, made safe and small before anything uses it.
 *
 * The answers are data from outside. Nothing is passed on: every object here is built anew from checked
 * numbers, names from the format's own lists, colours, plain text, and path data that has been read and
 * written out again (stage/path.ts). GLSL stays text, bounded, and only ever goes to the GLSL compiler.
 *
 * What can be repaired is repaired. What was wrong, and what will look wrong (a box with nothing in it, a
 * hill that stops short of the page's edge), is said in `faults`: plain sentences Claude can act on.
 */
import { isMoment } from '../moments/list';
import { checkFollows, cleanFollows } from './cleanFollows';
import { cleanHand, cleanLines, cleanRough, cleanSpent, cleanStagings, cleanSurfaces, holdersOf, type Brief, type Spent } from './cleanWords';
import {
  CAST, LIMITS, MOVES, PAINT_KINDS, SIGNALS,
  type Board, type Box, type CameraShot, type Framing, type Item, type Layer, type LineStyle, type Move, type MoveId, type Paint, type PaintedSet, type PaintedWorld, type PaintKind, type Pitch, type RoughSet, type SetBrief, type Shape, type ShotServes, type Signal, type SignalId, type Staging, type Style, type XY,
} from './format';
import { fitOf, paintedReach } from './shots';
import { lasts } from './signals';
import { pathBox, readPath, writePath } from './stage/path';

type Obj = Record<string, unknown>;
export const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
export const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
/** own, and never one of the names every object has */
export const get = <T>(o: Record<string, T>, k: string): T | undefined => (has(o, k) ? o[k] : undefined);
const BAD_NAMES = new Set(['__proto__', 'constructor', 'prototype', 'toString', 'valueOf', 'hasOwnProperty']);

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** a number, or a number written as text. Nothing else is asked to turn itself into one */
export const real = (v: unknown): number => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
const key = (v: unknown): string => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');
export function numOr<T>(v: unknown, lo: number, hi: number, or: T): number | T {
  const n = real(v);
  return Number.isFinite(n) ? clamp(n, lo, hi) : or;
}
export const num = (v: unknown, lo: number, hi: number, or: number): number => numOr(v, lo, hi, or);
export const maybe = (v: unknown, lo: number, hi: number): number | undefined => numOr(v, lo, hi, undefined);
/** a whole number, or null */
export const whole = (v: unknown): number | null => {
  const n = real(v);
  return Number.isFinite(n) ? Math.round(n) : null;
};
/** plain text: no control characters, one length */
export const text = (v: unknown, max: number): string =>
  typeof v === 'string'
    ? // oxlint-disable-next-line no-control-regex
      v.replace(/[\u0000-\u0008\u000b-\u001f\u007f\u2028\u2029]/g, ' ').trim().slice(0, max)
    : '';
const link = (v: unknown): string => {
  const s = text(v, 600);
  return /^https?:\/\/[^\s"'<>`]+$/i.test(s) ? s : '';
};
export const xy = (v: unknown, far: number): XY | undefined => (Array.isArray(v) && v.length >= 2 && Number.isFinite(real(v[0])) && Number.isFinite(real(v[1])) ? [num(v[0], -far, far, 0), num(v[1], -far, far, 0)] : undefined);
const boxFrom = (v: unknown): Box | undefined => {
  if (!Array.isArray(v) || v.length < 4 || v.slice(0, 4).some((n) => !Number.isFinite(real(n)))) return undefined;
  const [x, y, w, h] = v.map(real);
  // a box written backwards is still that box
  return [clamp(Math.min(x, x + w), -6000, 6000), clamp(Math.min(y, y + h), -6000, 6000), clamp(Math.abs(w), 1, 12000), clamp(Math.abs(h), 1, 12000)];
};
export const drop = <T extends object>(o: T): T => {
  for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined) delete o[k];
  return o;
};

export function hexOf(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})(?:[0-9a-f]{2})?$/.exec(s);
  if (!m) return null;
  return `#${m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]}`;
}
const partsOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
export const lightness = (hex: string) => {
  const [r, g, b] = partsOf(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** collects what was wrong: each thing once, and never a flood */
export class Faults {
  readonly list: string[] = [];
  private more = 0;
  say(s: string) {
    if (this.list.includes(s)) return;
    if (this.list.length < 24) this.list.push(s);
    else this.more++;
  }
  done(): string[] {
    return this.more ? [...this.list, `(and ${this.more} more like these)`] : this.list;
  }
}

const nameOf = (v: unknown): string => {
  const s = text(v, 32).replace(/[^\w -]/g, '').trim();
  return s && !BAD_NAMES.has(s) ? s : '';
};
/** an id the app can use in keys and file names */
export const slug = (v: unknown, or: string): string =>
  text(typeof v === 'number' ? String(v) : v, 60)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || or;

/* ───────── GLSL ───────── */

/**
 * The most turns any pixel goes through, loops in loops multiplied, or what is wrong with a loop. A loop that
 * never ends hangs the whole graphics card, so only `for (int i = 0; i < 8; i++)`, counted plainly, is let through.
 */
function loopsOf(s: string): number | string {
  const plain = 'write every loop as for (int i = 0; i < 8; i++), with the number itself or a const int.';
  const valueOf = (w: string) => (/^[\d.]+$/.test(w) ? Number(w) : Number(new RegExp(`\\bconst\\s+(?:int|float)\\s+${w}\\s*=\\s*([\\d.]+)\\s*[;,]`).exec(s)?.[1] ?? NaN));
  const found: { at: number; end: number; turns: number }[] = [];
  let most = 1;
  for (const m of s.matchAll(/\bfor\b/g)) {
    const h = /^for\s*\(\s*(?:int|float)\s+([A-Za-z]\w*)\s*=\s*([\w.]+)\s*;\s*([A-Za-z]\w*)\s*(<=?|>=?)\s*([\w.]+)\s*;\s*(?:([A-Za-z]\w*)\s*(\+\+|--)|(\+\+|--)\s*([A-Za-z]\w*)|([A-Za-z]\w*)\s*([+-]=)\s*([\w.]+))\s*\)/.exec(s.slice(m.index));
    if (!h) return plain;
    const name = h[1];
    const by = h[12] === undefined ? 1 : valueOf(h[12]);
    const up = (h[7] ?? h[8] ?? h[11]).startsWith('+');
    const [from, to] = [valueOf(h[2]), valueOf(h[5])];
    if (h[3] !== name || (h[6] ?? h[9] ?? h[10]) !== name || up !== h[4].startsWith('<') || !(by > 0) || !Number.isFinite(from) || !Number.isFinite(to)) return plain;
    const turns = Math.max(0, Math.ceil((up ? to - from : from - to) / by)) + (h[4].endsWith('=') ? 1 : 0);
    if (turns > 96) return `a loop of ${turns} turns is too slow; 96 is the most, 8 is usual.`;
    // where it ends: at its own closing bracket, or the end of its one statement
    const body = m.index + h[0].length;
    let end = body;
    let deep = 0;
    for (; end < s.length; end++) {
      if (s[end] === '{' || s[end] === '(') deep++;
      else if (s[end] === '}' || s[end] === ')') {
        deep--;
        if (deep <= 0 && s[end] === '}') break;
      } else if (s[end] === ';' && deep === 0) break;
    }
    // (the counter is only for counting)
    if (new RegExp(`\\b${name}\\s*(?:[-+*/]?=(?!=)|\\+\\+|--)|(?:\\+\\+|--)\\s*${name}\\b`).test(s.slice(body, end))) return `don't change "${name}" inside its own loop.`;
    found.push({ at: m.index, end, turns });
    most = Math.max(most, found.filter((l) => l.at <= m.index && l.end > m.index).reduce((p, l) => p * Math.max(1, l.turns), 1));
  }
  return most;
}

/** a written function kept as text, or null when it can't be used (and why, in the faults) */
export function cleanGlsl(raw: unknown, kind: 'layer' | 'finish', where: string, f: Faults): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  let s = raw.replace(/\r\n?/g, '\n').trim();
  const fence = /^```[a-z]*\n([\s\S]*?)\n?```$/i.exec(s);
  if (fence) s = fence[1];
  // comments could hide what the checks below look for, and cost room
  s = s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, '');
  s = s
    .split('\n')
    .filter((l) => !/^\s*(#version\b|#extension\b|precision\s+\w+\s+\w+\s*;)/.test(l))
    .filter((l) => {
      if (!/^\s*(uniform|varying|in|out|attribute)\s+\w+\s+[^;(]+;/.test(l)) return true;
      f.say(`${where}: don't declare uniforms or varyings; the ones there are, and c_<colour name>, are already declared.`);
      return false;
    })
    // eslint-disable-next-line no-control-regex
    .map((l) => l.replace(/[^\x09\x20-\x7e]/g, ' ').trimEnd())
    .filter((l) => l)
    .join('\n');
  const no = (why: string) => {
    f.say(`${where}: ${why}`);
    return null;
  };
  if (s.length > LIMITS.glsl) return no(`its GLSL is ${s.length} characters; ${LIMITS.glsl} is the most.`);
  if (s.includes('#')) return no('no # lines in GLSL (use const float instead of #define).');
  if (/\buniform\b|\bvarying\b|\battribute\b|\blayout\b|\bbuffer\b/.test(s)) return no('no uniform, varying, attribute or layout in GLSL.');
  if (/\bvoid\s+main\s*\(/.test(s)) return no(`don't write main(); write ${kind === 'layer' ? 'vec4 layer(vec2 page, vec2 uv)' : 'vec3 finish(vec3 col, vec2 page, vec2 uv)'}.`);
  if (/\b(gl_\w+|oCol|oLit)\b/.test(s)) return no('return the colour; gl_ names are not for use here.');
  if (/\bwhile\b|\bdo\b/.test(s)) return no('no while loops in GLSL: a for loop with a fixed count.');
  const loops = loopsOf(s);
  if (typeof loops === 'string') return no(loops);
  if (loops > 1024) return no(`loops inside loops come to ${loops} turns for every pixel, which is far too slow; 64 in all is plenty.`);
  const wants = kind === 'layer' ? /\bvec4\s+layer\s*\(\s*(?:in\s+)?vec2\s+\w+\s*,\s*(?:in\s+)?vec2\s+\w+\s*\)/ : /\bvec3\s+finish\s*\(\s*(?:in\s+)?vec3\s+\w+\s*,\s*(?:in\s+)?vec2\s+\w+\s*,\s*(?:in\s+)?vec2\s+\w+\s*\)/;
  if (!wants.test(s)) return no(kind === 'layer' ? 'its code must have vec4 layer(vec2 page, vec2 uv).' : 'its code must have vec3 finish(vec3 col, vec2 page, vec2 uv).');
  if ((s.match(/[{]/g)?.length ?? 0) !== (s.match(/[}]/g)?.length ?? 0)) return no('its brackets { } do not match; it may have been cut off.');
  return s;
}

/* ───────── the style ───────── */

const PAPERS = ['smooth', 'cold', 'rough', 'canvas', 'newsprint', 'card'] as const;
const LINES = ['ink', 'pencil', 'crayon', 'brush', 'none'] as const;
const SHADES = ['none', 'wash', 'hatch', 'cross', 'stipple', 'block'] as const;
export const oneOf = <T extends string>(v: unknown, all: readonly T[], or: T): T => (all.includes(v as T) ? (v as T) : or);

/** a colour by its name in the style; a hex or a name that is nearly right finds the nearest */
export function colourIn(v: unknown, colours: Record<string, string>, f: Faults, where: string): string {
  const names = Object.keys(colours);
  const s = typeof v === 'string' ? v.trim() : '';
  if (has(colours, s)) return s;
  const same = names.find((n) => n.toLowerCase() === s.toLowerCase().replace(/^c_/, ''));
  if (same) return same;
  const hex = hexOf(s);
  if (hex) {
    const p = partsOf(hex);
    const far = (n: string) => partsOf(colours[n]).reduce((t, c, i) => t + (c - p[i]) ** 2, 0);
    f.say(`${where} uses ${hex}: use the names in style.colours, not hex colours. It was given the nearest one.`);
    return names.reduce((a, b) => (far(b) < far(a) ? b : a));
  }
  f.say(`${where} uses a colour "${s.slice(0, 30)}" the style doesn't have (it has: ${names.join(', ')}).`);
  return names[0];
}

function cleanPaint(raw: unknown): Paint {
  const o = isObj(raw) ? raw : {};
  const st = isObj(o.stroke) ? o.stroke : null;
  return drop({
    kind: oneOf<PaintKind>(o.kind, PAINT_KINDS, 'gouache'),
    opacity: maybe(o.opacity, 0.02, 1),
    grain: maybe(o.grain, 0, 1),
    rough: maybe(o.rough, 0, 1),
    edge: maybe(o.edge, 0, 1),
    bleed: maybe(o.bleed, 0, 1),
    vary: maybe(o.vary, 0, 1),
    stroke: st ? drop({ length: num(st.length, 2, 600, 60), width: num(st.width, 0.5, 160, 12), angle: maybe(st.angle, -360, 360), follow: st.follow === true ? true : undefined, show: num(st.show, 0, 1, 0.5) }) : undefined,
  });
}

export function cleanStyle(raw: unknown): { style: Style; faults: string[] } | null {
  if (!isObj(raw)) return null;
  const f = new Faults();
  const colours: Record<string, string> = {};
  for (const [k, v] of Object.entries(isObj(raw.colours) ? raw.colours : {})) {
    const n = nameOf(k);
    const hex = hexOf(v);
    if (n && hex && Object.keys(colours).length < 20) colours[n] = hex;
    else if (n && !hex) f.say(`Colour "${n}" is not a hex colour like #1a2b3c.`);
  }
  const names = Object.keys(colours);
  if (names.length < 2) return null;
  if (names.length < 5) f.say(`The style has only ${names.length} colours; 6 to 16 are needed for real lights and darks.`);
  const light = names.map((n) => lightness(colours[n]));
  if (Math.min(...light) > 0.28) f.say('The style has no real dark among its colours (the darkest is quite light): pictures will look washed out.');
  if (Math.max(...light) < 0.55) f.say('The style has no real light among its colours: nothing can stand out or shine.');

  const paints: Record<string, Paint> = {};
  for (const [k, v] of Object.entries(isObj(raw.paints) ? raw.paints : {})) {
    const n = nameOf(k);
    if (n && isObj(v) && Object.keys(paints).length < 12) {
      if (!PAINT_KINDS.includes(v.kind as PaintKind)) f.say(`Paint "${n}" has no kind that exists (${PAINT_KINDS.join(', ')}); it became gouache.`);
      paints[n] = cleanPaint(v);
    }
  }
  if (!Object.keys(paints).length) {
    paints.paint = { kind: 'gouache' };
    f.say('The style has no paints; plain gouache was used.');
  }
  const p = isObj(raw.paper) ? raw.paper : {};
  const l = isObj(raw.line) ? raw.line : {};
  const s = isObj(raw.shade) ? raw.shade : {};
  const b = isObj(raw.boil) ? raw.boil : {};
  const line: LineStyle = drop({ kind: oneOf(l.kind, LINES, 'none'), width: num(l.width, 0.3, 40, 3), taper: num(l.taper, 0, 1, 0.4), wobble: num(l.wobble, 0, 1, 0.2), dry: num(l.dry, 0, 1, 0.2), again: maybe(l.again, 0, 1) });
  const paperHex = hexOf(p.colour) ?? get(colours, text(p.colour, 32)) ?? names.reduce((a, n) => (lightness(colours[n]) > lightness(a) ? colours[n] : a), '#000000');
  const style: Style = {
    name: text(raw.name, 80) || 'Untitled style',
    manner: text(raw.manner, 1600),
    people: text(raw.people, 1600),
    paper: { colour: paperHex, kind: oneOf(p.kind, PAPERS, 'cold'), grain: num(p.grain, 0, 1, 0.4) },
    colours,
    paints,
    line,
    shade: drop({ kind: oneOf(s.kind, SHADES, 'wash'), colour: colourIn(s.colour ?? names[light.indexOf(Math.min(...light))], colours, f, 'style.shade'), strength: num(s.strength, 0, 1, 0.5), angle: maybe(s.angle, -360, 360), gap: maybe(s.gap, 1, 80) }),
    boil: { rate: num(b.rate, 0, 24, 0), amount: num(b.amount, 0, 1, 0) },
    steps: num(raw.steps, 0, 30, 0),
  };
  const hand = cleanHand(raw.hand, style, f);
  if (hand) style.hand = hand;
  if (raw.finish !== undefined && raw.finish !== null && raw.finish !== '') {
    const code = cleanGlsl(raw.finish, 'finish', "The style's finish", f);
    if (code) style.finish = code;
  }
  return { style, faults: f.done() };
}

/* ───────── signals and moves ───────── */

const WORD: Record<string, SignalId> = { breeze: 'wind', time: 'clock', words: 'word', lyric: 'word', lyrics: 'word', drop: 'release', energy: 'intensity', song: 'story', section: 'here', beats: 'beat', loudness: 'level', chorusses: 'chorus' };

function cleanSignal(raw: unknown, f: Faults, where: string): Signal | null {
  const o: Obj = typeof raw === 'string' ? { of: raw } : isObj(raw) ? raw : {};
  const said = typeof o.of === 'string' ? o.of.trim() : '';
  const of = (SIGNALS as readonly string[]).includes(said) ? (said as SignalId) : get(WORD, said.toLowerCase());
  if (!of) {
    f.say(`${where} listens to "${said.slice(0, 24)}", which doesn't exist. Signals: ${SIGNALS.join(', ')}.`);
    return null;
  }
  const ease = oneOf(o.ease, ['line', 'soft', 'in', 'out', 'spring'] as const, 'line');
  const s: Signal = drop({ of, from: maybe(o.from, -9999, 9999), to: maybe(o.to, -9999, 9999), every: maybe(o.every, 0.05, 600), phase: maybe(o.phase, -4, 4), ease: ease === 'line' ? undefined : ease });
  if (of === 'clock' && s.every === undefined && s.to === undefined) {
    s.every = 6;
    f.say(`${where}: clock without "every" (seconds for one turn) runs away; it was given 6 seconds.`);
  }
  return s;
}

/** how far each move may go */
const REACH: Record<MoveId, number> = { x: 4000, y: 4000, turn: 3600, size: 20, wide: 20, high: 20, lean: 2, fade: 1, light: 6, drawn: 1, along: 20 };

export function cleanMoves(raw: unknown, f: Faults, where: string): Move[] | undefined {
  const out: Move[] = [];
  for (const m of list(raw)) {
    if (!isObj(m)) continue;
    if (out.length >= LIMITS.moves) {
      f.say(`${where} has more than ${LIMITS.moves} moves; the last ones were left out.`);
      break;
    }
    const id = m.do as MoveId;
    if (!MOVES.includes(id)) {
      f.say(`${where} has a move "${text(m.do, 20)}", which doesn't exist. Moves: ${MOVES.join(', ')}.`);
      continue;
    }
    const on = cleanSignal(m.on, f, where);
    if (!on) continue;
    let by = num(m.by, -REACH[id], REACH[id], id === 'drawn' || id === 'along' ? 1 : 0);
    // to nothing and no further; but a wing may go through flat and out on the other side
    if (id === 'size') by = Math.max(-1, by);
    if (id === 'wide' || id === 'high') by = Math.max(-2, by);
    if (by) out.push({ do: id, by, on });
  }
  return out.length ? out : undefined;
}

/* ───────── items ───────── */

/** what is left to give out in a set */
export class Room {
  items: number = LIMITS.items;
  shapes: number = LIMITS.shapes;
  path: number = LIMITS.path;
  /** pictures on the page at once, copies counted */
  copies = 3200;
  readonly ids = new Set<string>();
  constructor(private f: Faults) {}
  id(raw: unknown, or: string): string {
    let s = text(typeof raw === 'number' ? String(raw) : raw, 48).replace(/[^\w:/ -]/g, '').trim() || or;
    if (BAD_NAMES.has(s)) s = or;
    if (!this.ids.has(s)) {
      this.ids.add(s);
      return s;
    }
    for (let k = 2; ; k++) {
      const t = s.startsWith(CAST) ? `${s}/${k}` : `${s}-${k}`;
      if (this.ids.has(t)) continue;
      this.ids.add(t);
      return t;
    }
  }
  full(what: string, most: number) {
    this.f.say(`There are more than ${most} ${what} in one set; the rest were left out. Say more with fewer: one good shape instead of five small ones, "many" for what repeats.`);
  }
}

export function cleanShape(raw: unknown, style: Style, room: Room, f: Faults, where: string): Shape | null {
  if (!isObj(raw)) return null;
  const inside = raw.inside === 'start' || raw.inside === 'end' ? raw.inside : undefined;
  const said = typeof raw.d === 'string' ? raw.d : '';
  const p = said.length <= 40_000 ? readPath(said) : null;
  if (!p) {
    if (inside === 'end') return { d: 'M0 0L0 0', inside };
    f.say(`${where} has a shape whose path can't be read: "${text(said, 40)}".`);
    return null;
  }
  if (p.cut) f.say(`${where} has a path that breaks off at something that is not path data: "${text(said, 40)}…".`);
  const d = writePath(p.segs);
  room.path -= d.length;
  if (room.path < 0) {
    room.full('characters of path', LIMITS.path);
    return null;
  }
  const s: Shape = { d };
  if (isObj(raw.fill)) {
    const c = raw.fill;
    const names = Object.keys(style.paints);
    let paint = text(c.paint, 32);
    if (!has(style.paints, paint)) {
      const near = names.find((n) => n.toLowerCase() === paint.toLowerCase()) ?? names.find((n) => style.paints[n].kind === paint) ?? names[0];
      f.say(`${where} is painted with "${paint}", which the style doesn't have (it has: ${names.join(', ')}); ${near} was used.`);
      paint = near;
    }
    const into = isObj(c.into) ? c.into : null;
    s.fill = drop({
      colour: colourIn(c.colour, style.colours, f, where),
      paint,
      into: into ? drop({ colour: colourIn(into.colour, style.colours, f, where), angle: num(into.angle, -3600, 3600, 90), from: maybe(into.from, -1, 2), to: maybe(into.to, -1, 2) }) : undefined,
      shade: maybe(c.shade, 0, 1),
      opacity: maybe(c.opacity, 0, 1),
    });
  }
  if (isObj(raw.line)) s.line = drop({ colour: colourIn(raw.line.colour, style.colours, f, where), weight: maybe(raw.line.weight, 0.05, 20), gaps: maybe(raw.line.gaps, 0, 1) });
  if (inside) s.inside = inside;
  if (raw.cut === true) s.cut = true;
  const glow = maybe(raw.glow, 0, 1);
  if (glow) s.glow = glow;
  if (!s.fill && !s.line && !s.inside && !s.cut) {
    f.say(`${where} has a shape with neither fill nor line: it can't be seen.`);
    return null;
  }
  return s;
}

interface Ask {
  style: Style;
  cast: Record<string, Item> | null;
  room: Room;
  f: Faults;
}

function cleanItemIn(raw: unknown, q: Ask, depth: number, copies: number, or: string): Item | null {
  if (!isObj(raw)) return null;
  const { f, room, style } = q;
  if (room.items <= 0) {
    room.full('items', LIMITS.items);
    return null;
  }
  room.items--;
  let said: unknown = raw.id;
  // someone from the cast: the name must be one of theirs
  if (typeof said === 'string' && said.startsWith(CAST) && !list(raw.shapes).length && !list(raw.items).length) {
    const who = said.slice(CAST.length).split(/[:/]/)[0];
    const names = q.cast ? Object.keys(q.cast) : [];
    const found = names.find((n) => n === who) ?? names.find((n) => slug(n, '') === slug(who, '-')) ?? names.find((n) => n === who.replace(/[-_ ]?\d+$/, ''));
    if (!found) {
      f.say(`"${text(said, 40)}" is not in the cast (${names.length ? `it has: ${names.join(', ')}` : 'there is no cast'}).`);
      return null;
    }
    said = CAST + found;
  }
  const id = room.id(said, or);
  const where = `"${id}"`;
  const it: Item = { id };
  const at = xy(raw.at, 6000);
  if (at) it.at = at;
  const size = numOr(raw.size, -40, 40, undefined);
  if (size !== undefined && size !== 1) {
    // a negative size is somebody's way of saying flip
    if (size < 0) it.flip = true;
    it.size = Math.max(0.005, Math.abs(size));
  }
  const turn = maybe(raw.turn, -3600, 3600);
  if (turn) it.turn = turn;
  if (raw.flip === true) it.flip = !it.flip;
  const pivot = xy(raw.pivot, 6000);
  if (pivot) it.pivot = pivot;

  if (isObj(raw.many)) {
    const m = raw.many;
    const most = Math.max(1, Math.floor(LIMITS.many / copies));
    const n = Math.round(num(m.n, 1, 1e6, 1));
    if (n > most) f.say(`${where} asks for ${n} copies; ${most} is the most here.`);
    const along = typeof m.along === 'string' ? readPath(m.along.slice(0, 6000)) : null;
    const colours = list(m.colours).filter((c) => typeof c === 'string').slice(0, 6).map((c) => colourIn(c, style.colours, f, where));
    it.many = drop({
      n: Math.min(n, most),
      in: boxFrom(m.in),
      round: m.round === true ? true : undefined,
      along: along ? writePath(along.segs) : undefined,
      spread: maybe(m.spread, 0, 1000),
      size: maybe(m.size, 0, 0.95),
      turn: maybe(m.turn, 0, 360),
      deep: maybe(m.deep, 0, 0.95),
      colours: colours.length ? colours : undefined,
      seed: maybe(m.seed, 0, 99999),
    });
    if (it.many.n > 1 && !it.many.in && !it.many.along) f.say(`${where}: "many" needs a box (in) or a path (along) to put its copies.`);
  }
  const n = copies * (it.many?.n ?? 1);

  const shapes: Shape[] = [];
  for (const s of list(raw.shapes)) {
    if (room.shapes <= 0) {
      room.full('shapes', LIMITS.shapes);
      break;
    }
    const c = cleanShape(s, style, room, f, where);
    if (!c) continue;
    room.shapes--;
    shapes.push(c);
  }
  if (shapes.length) {
    room.copies -= n;
    if (room.copies < 0) {
      f.say('There are too many copies on the page together (about 3000 is the most): fewer in "many", or draw a clump as one thing.');
      if (it.many) it.many.n = room.copies < -600 ? 1 : Math.min(it.many.n, 12);
      room.copies += n - (it.many?.n ?? 1) * copies;
    }
    it.shapes = shapes;
  }
  const kids = list(raw.items);
  if (kids.length) {
    if (depth >= LIMITS.depth) f.say(`${where} has items inside items more than ${LIMITS.depth} deep; the deepest were left out.`);
    else {
      const items = kids.map((k, i) => cleanItemIn(k, q, depth + 1, n, `${id}-${i + 1}`)).filter((k) => k !== null);
      if (items.length) it.items = items;
    }
  }
  if (!it.shapes && !it.items && !it.id.startsWith(CAST)) {
    f.say(`${where} has nothing drawn in it.`);
    return null;
  }
  if (typeof raw.path === 'string') {
    const p = readPath(raw.path.slice(0, 6000));
    if (p) it.path = writePath(p.segs);
    else f.say(`${where} has a path to follow that can't be read.`);
  }
  const follows = cleanFollows(raw.follows, it, q.cast, f);
  if (follows) it.follows = follows;
  const moves = cleanMoves(raw.moves, f, where);
  if (moves) it.moves = moves;
  if (moves?.some((m) => m.do === 'along') && !it.path) {
    f.say(`${where} moves "along" but has no path.`);
    it.moves = moves.filter((m) => m.do !== 'along');
  }
  if (raw.when !== undefined && raw.when !== null) {
    const w = cleanSignal(raw.when, f, where);
    if (w) it.when = w;
  }
  if (raw.enter !== undefined) it.enter = oneOf(raw.enter, ['fade', 'drawn', 'grow', 'cut'] as const, 'fade');
  const faint = maybe(raw.faint, 0, 1);
  if (faint !== undefined && faint < 1) it.faint = faint;
  if (faint === 0 && !it.moves?.some((m) => m.do === 'fade' && m.by > 0)) f.say(`${where} starts invisible (faint 0) and no "fade" move with by above 0 brings it in.`);
  return it;
}

export function cleanItem(raw: unknown, style: Style): { item: Item; faults: string[] } | null {
  const f = new Faults();
  const item = cleanItemIn(raw, { style, cast: null, room: new Room(f), f }, 0, 1, 'item');
  return item ? { item, faults: f.done() } : null;
}

/* ───────── layers ───────── */

function cleanLayer(raw: unknown, q: Ask, i: number): Layer | null {
  if (!isObj(raw)) return null;
  const { f, room, style } = q;
  const id = room.id(raw.id, `layer-${i + 1}`);
  const where = `Layer "${id}"`;
  const base = {
    id,
    z: num(raw.z, -0.85, 60, 0),
    ...drop({ soft: maybe(raw.soft, 0, 1), air: maybe(raw.air, 0, 1), moves: cleanMoves(raw.moves, f, where), when: raw.when !== undefined && raw.when !== null ? (cleanSignal(raw.when, f, where) ?? undefined) : undefined }),
  };
  let kind = raw.kind;
  if (!kind) kind = raw.items ? 'drawn' : raw.code ? 'shader' : raw.item ? 'air' : '';
  switch (kind) {
    case 'drawn': {
      const items = list(raw.items).map((k, n) => cleanItemIn(k, q, 0, 1, `${id}-${n + 1}`)).filter((k) => k !== null);
      if (!items.length) {
        f.say(`${where} has nothing in it.`);
        return null;
      }
      return { ...base, kind: 'drawn', items };
    }
    case 'shader': {
      const code = cleanGlsl(raw.code, 'layer', where, f);
      return code ? { ...base, kind: 'shader', code } : null;
    }
    case 'mirror': {
      const p = typeof raw.in === 'string' ? readPath(raw.in.slice(0, 20_000)) : null;
      return { ...base, kind: 'mirror', y: num(raw.y, -2000, 2000, 200), ...(p ? { in: writePath(p.segs) } : {}), ripple: num(raw.ripple, 0, 1, 0.4), tint: colourIn(raw.tint, style.colours, f, where), amount: num(raw.amount, 0, 1, 0.7) };
    }
    case 'air': {
      const item = cleanItemIn(raw.item, q, 0, 1, `${id}-one`);
      if (!item) {
        f.say(`${where} has no item to let fall or drift.`);
        return null;
      }
      const n = Math.round(num(raw.n, 1, LIMITS.air, 60));
      // a small number is somebody's "times as fast as usual"
      const speed = num(raw.speed, 0, 6000, 60);
      const near = num(raw.near, -0.85, 60, -0.4);
      const far = num(raw.far, -0.85, 60, 4);
      const amount = raw.amount !== undefined && raw.amount !== null ? cleanSignal(raw.amount, f, where) : null;
      const parts = countOf(item);
      if (parts > 3) f.say(`${where}: each of the ${n} is made of ${parts} items; one or two is enough for something that small.`);
      return { ...base, kind: 'air', item, n: Math.min(n, Math.floor(1500 / parts)), go: oneOf(raw.go, ['fall', 'rise', 'drift', 'swirl'] as const, 'fall'), speed: speed > 0 && speed <= 6 ? speed * 100 : speed, near: Math.min(near, far), far: Math.max(near, far), ...(amount ? { amount } : {}) };
    }
    case 'light': {
      const to = xy(raw.to, 6000);
      return { ...base, kind: 'light', at: xy(raw.at, 6000) ?? [0, 0], ...(to ? { to } : {}), radius: num(raw.radius, 5, 5000, 300), colour: colourIn(raw.colour, style.colours, f, where), strength: num(raw.strength, 0, 1.5, 0.5) };
    }
    default:
      f.say(`${where} has a kind "${text(kind, 20)}" that doesn't exist (drawn, shader, mirror, air, light).`);
      return null;
  }
}
const countOf = (i: Item): number => (i.shapes ? 1 : 0) + (i.items ?? []).reduce((s, k) => s + countOf(k), 0) || 1;

/* ───────── shots ───────── */

function cleanFraming(raw: unknown): Framing | null {
  const o: Obj = isObj(raw) ? raw : Array.isArray(raw) ? { hold: raw } : {};
  const hold = boxFrom(o.hold);
  if (!hold) return null;
  const sit = Array.isArray(o.sit) ? xy(o.sit, 1) : undefined;
  return drop({ hold, sit: sit ? ([clamp(sit[0], 0, 1), clamp(sit[1], 0, 1)] as XY) : undefined, tilt: maybe(o.tilt, -20, 20), into: maybe(o.into, -0.6, 40) });
}

const PAGE_BOX: Box = [-1600, -800, 3200, 1600];
const shareIn = (b: Box, p: Box) => (Math.max(0, Math.min(b[0] + b[2], p[0] + p[2]) - Math.max(b[0], p[0])) * Math.max(0, Math.min(b[1] + b[3], p[1] + p[3]) - Math.max(b[1], p[1]))) / Math.max(1, b[2] * b[3]);
/** pushed back onto the page */
function onPage(b: Box): Box {
  const w = Math.min(b[2], PAGE_BOX[2]);
  const h = Math.min(b[3], PAGE_BOX[3]);
  return [clamp(b[0], PAGE_BOX[0], PAGE_BOX[0] + PAGE_BOX[2] - w), clamp(b[1], PAGE_BOX[1], PAGE_BOX[1] + PAGE_BOX[3] - h), w, h];
}

function cleanShot(raw: unknown, room: Set<string>, f: Faults, i: number): CameraShot | null {
  if (!isObj(raw)) return null;
  let id = slug(raw.id, `shot-${i + 1}`);
  while (room.has(id)) id = `${id}-${i + 1}`;
  room.add(id);
  const pair = (o: Obj): { from: Framing; to: Framing } | null => {
    const from = cleanFraming(o.from);
    const to = cleanFraming(o.to) ?? from;
    if (!from && !to) return null;
    const two = { from: (from ?? to)!, to: (to ?? from)! };
    for (const k of ['from', 'to'] as const) {
      const g = two[k];
      if (shareIn(g.hold, PAGE_BOX) < 0.8) f.say(`Shot "${id}" holds a box that is off the painted page (x -1600..1600, y -800..800): [${g.hold.map(Math.round).join(', ')}].`);
      two[k] = { ...g, hold: onPage(g.hold) };
    }
    return two;
  };
  const main = pair(raw);
  if (!main) {
    f.say(`Shot "${id}" has no box to hold ("hold": [x, y, width, height]).`);
    return null;
  }
  const serves: ShotServes = {};
  if (isObj(raw.serves)) for (const [m, v] of Object.entries(raw.serves)) if (isMoment(m)) serves[m] = Math.round(num(v, 1, 3, 1));
  if (!Object.keys(serves).length) {
    f.say(`Shot "${id}" serves no moment, so the song will hardly pick it. Moments: ache, hush, held, lift, rush, release, float, fury, glow, drift, reveal, aftermath.`);
    serves.drift = 1;
  }
  const tall = isObj(raw.tall) ? pair(raw.tall) : null;
  const move = oneOf(raw.move, ['even', 'creep', 'settle'] as const, 'even');
  const span = Array.isArray(raw.during) ? raw.during.map((v) => num(v, 0, 1, NaN)) : [];
  const during: XY | null = span.length === 2 && span[1] > span[0] ? [span[0], span[1]] : null;
  if (raw.during !== undefined && !during) f.say(`Shot "${id}": "during" is [from, to], two shares of the song from 0 to 1, the first the smaller.`);
  return { id, size: Math.round(num(raw.size, 1, 5, 2)) as CameraShot['size'], serves, ...main, ...(tall ? { tall } : {}), move, ...(during ? { during } : {}) };
}

/** 1 to 8 of them: a place is never without one */
export function cleanShots(raw: unknown, f: Faults): CameraShot[] {
  const ids = new Set<string>();
  const shots = list(raw).slice(0, 8).map((s, i) => cleanShot(s, ids, f, i)).filter((s) => s !== null);
  if (!shots.length) {
    f.say('The set has no usable shots; a plain wide one was put in.');
    shots.push({ id: 'wide', size: 1, serves: { drift: 2, reveal: 2, hush: 1, glow: 1 }, from: { hold: [-560, -480, 1120, 960] }, to: { hold: [-500, -430, 1000, 860] }, move: 'even' });
  }
  return shots;
}

/* ───────── a set ───────── */

function meant(s: unknown, called: Map<string, Layer>): unknown {
  const l = isObj(s) && typeof s.layer === 'string' ? called.get(s.layer) : undefined;
  if (!isObj(s) || !l) return s;
  const { behind } = s;
  const now = typeof behind === 'string' && l.kind === 'drawn' ? l.items.find((i) => i.id === behind || (i.id.startsWith(`${behind}-`) && /^-\d+$/.test(i.id.slice(behind.length)))) : undefined;
  return { ...s, layer: l.id, ...(now ? { behind: now.id } : {}) };
}

export function cleanSet(raw: unknown, style: Style, cast: Record<string, Item>): { set: PaintedSet; faults: string[] } | null {
  if (!isObj(raw)) return null;
  const f = new Faults();
  const q: Ask = { style, cast, room: new Room(f), f };
  const layers: Layer[] = [];
  /** a layer or an item gets another name when that one is taken; the surfaces still mean what was written */
  const called = new Map<string, Layer>();
  const given = list(raw.layers);
  if (given.length > LIMITS.layers) f.say(`There are ${given.length} layers; ${LIMITS.layers} is the most.`);
  for (const [i, l] of given.slice(0, LIMITS.layers).entries()) {
    const c = cleanLayer(l, q, i);
    if (!c) continue;
    layers.push(c);
    if (isObj(l) && typeof l.id === 'string') called.set(l.id, called.get(l.id) ?? c);
  }
  if (!layers.some((l) => l.kind === 'drawn' || l.kind === 'shader')) return null;
  const shots = cleanShots(raw.shots, f);
  const li = isObj(raw.light) ? raw.light : {};
  const ai = isObj(raw.air) ? raw.air : {};
  const names = Object.keys(style.colours).sort((a, b) => lightness(style.colours[a]) - lightness(style.colours[b]));
  const set: PaintedSet = {
    id: slug(raw.id, 'set'),
    name: text(raw.name, 80) || 'A place',
    what: text(raw.what, 400),
    changes: text(raw.changes, 400),
    light: { from: xy(li.from, 6000) ?? [-600, -700], colour: colourIn(li.colour ?? names[names.length - 1], style.colours, f, 'light'), dark: colourIn(li.dark ?? names[0], style.colours, f, 'light.dark'), strength: num(li.strength, 0, 1, 0.5) },
    air: { colour: colourIn(ai.colour ?? names[names.length - 1], style.colours, f, 'air'), amount: num(ai.amount, 0, 1, 0.3) },
    layers,
    shots,
  };
  const surfaces = cleanSurfaces(list(raw.surfaces).map((s) => meant(s, called)), style, holdersOf(set), f);
  if (surfaces) set.surfaces = surfaces;
  checkFollows(set, f);
  lookOver(set, cast, f);
  return { set, faults: f.done() };
}

/** what will look wrong, as far as it can be told without drawing it */
function lookOver(set: PaintedSet, cast: Record<string, Item>, f: Faults) {
  const solid = set.layers.filter((l) => l.kind === 'drawn' || l.kind === 'shader');
  const z = solid.map((l) => l.z);
  if (solid.length > 2 && Math.max(...z) - Math.min(...z) < 0.6) f.say('Every layer is at about the same depth (z), so nothing slides against anything as the camera moves: spread them, from near (z -0.4) over the main plane (0) to far (6 hills, 40 sky).');
  for (let i = 1; i < solid.length; i++) {
    if (solid[i].z > solid[i - 1].z + 0.5) {
      f.say(`Layer "${solid[i].id}" (z ${solid[i].z}) is farther than "${solid[i - 1].id}" (z ${solid[i - 1].z}) but is painted over it: list the layers from far to near.`);
      break;
    }
  }
  const reach = paintedReach(set, cast);
  const byLeaf = new Map(reach.leaves.map((l) => [l, l.covers]));
  // what runs right through the frame has to run on past its edges
  const short = reach.sides.filter((s) => s.x0 > -1500 || s.x1 < 1500);
  for (const s of short.slice(0, 4)) {
    const who = set.layers.find((l) => l.kind === 'drawn' && l.z === s.z);
    f.say(`Something in layer "${who?.id ?? '?'}" runs across the whole frame but stops at x ${Math.round(s.x0 > -1500 ? s.x0 : s.x1)}: paint it out to -1600 and 1600, or its end shows when the camera moves.`);
  }
  if (!reach.endless) {
    if (!reach.top && !reach.bottom && !reach.sides.length) f.say('Nothing fills the frame from edge to edge, so bare paper shows all round. If that is not the idea, paint a ground and a sky out to the page edges (x -1600..1600, y -800..800).');
    else {
      if (reach.bottom && reach.bottom.y < 700) f.say(`The lowest painted ground stops at y ${Math.round(reach.bottom.y)}: paint it down to 800.`);
      if (reach.top && reach.top.y > -700) f.say(`The sky or wall at the top stops at y ${Math.round(reach.top.y)}: paint it up to -800.`);
      if (!reach.bottom && reach.sides.length) f.say('Nothing painted reaches the bottom of the frame from side to side: paint the ground (or floor, water) down to y 800.');
    }
  }
  // each shot has to have something in it (the words are something: they lie on calm, empty ground)
  const words = (set.surfaces ?? []).flatMap((s) => [s.quad, ...(s.tall ? [s.tall] : [])]).map((q): Box => [Math.min(...q.map((p) => p[0])), Math.min(...q.map((p) => p[1])), Math.max(...q.map((p) => p[0])) - Math.min(...q.map((p) => p[0])), Math.max(...q.map((p) => p[1])) - Math.min(...q.map((p) => p[1]))]);
  for (const s of set.shots) {
    if (s.size < 3) continue;
    for (const g of [s.from, s.to]) {
      const [x, y, w, h] = g.hold;
      let some = words.some((b) => shareIn(b, g.hold) > 0.6);
      for (const [, c] of byLeaf) {
        const share = shareIn(c, g.hold);
        // a thing of a size to be the subject, mostly inside
        if (share > 0.45 && c[2] * c[3] > w * h * 0.004) {
          some = true;
          break;
        }
      }
      if (!some) {
        f.say(`Shot "${s.id}" is close, but no item stands in its box [${[x, y, w, h].map(Math.round).join(', ')}]: check the box against where things are (items inside items stand where their parents put them).`);
        break;
      }
    }
  }
  if (set.shots.length < 4) f.say(`There are only ${set.shots.length} shots; 4 to 8 are needed, or the video keeps showing the same view.`);
  if (set.shots.length > 2 && new Set(set.shots.map((s) => s.size)).size < 3) f.say('The shots are nearly all the same size: a wide, a few in between, and a real close-up cut together well.');
  for (let i = 0; i < set.shots.length; i++) {
    const held = Math.min(fitOf(set, i, 0, 9 / 16, cast).held, fitOf(set, i, 1, 9 / 16, cast).held);
    if (held < 0.75 && held > 0.05) f.say(`Shot "${set.shots[i].id}" is too wide for an upright frame (only ${Math.round(held * 100)}% of its box fits): give it a "tall" with a box about 9 wide to 16 high.`);
  }
  // is it alive, and does it change?
  const heard = new Set<SignalId>();
  const listen = (o: { moves?: Move[]; when?: Signal }) => {
    for (const m of o.moves ?? []) heard.add(m.on.of);
    if (o.when) heard.add(o.when.of);
  };
  const walk = (i: Item, depth: number) => {
    listen(i);
    const who = i.id.startsWith(CAST) && !i.items && !i.shapes ? get(cast, i.id.slice(CAST.length).split(/[:/]/)[0]) : undefined;
    if (who && depth < 4) walk(who, depth + 1);
    for (const k of i.items ?? []) walk(k, depth);
  };
  let own = false;
  for (const l of set.layers) {
    listen(l);
    if (l.kind === 'drawn') for (const i of l.items) walk(i, 0);
    if (l.kind === 'air') {
      own = true;
      walk(l.item, 0);
      if (l.amount) heard.add(l.amount.of);
    }
    if (l.kind === 'shader') {
      if (/\bu(Time|FeelWindPhase|FeelGust)\b/.test(l.code)) own = true;
      if (/\bu(Story|Rise|Peak|Fall|Turns)\b/.test(l.code)) heard.add('story');
    }
  }
  if (!heard.size && !own) f.say('Nothing in the set moves: give it wind, breath, blinking, weather.');
  if (![...heard].some(lasts)) f.say('Nothing in the set changes for good over the song (no move or "when" on story, rise, peak, fall, turns or chorus): something at the end must be different from the start.');
}

/* ───────── the words round it ───────── */

export function cleanBrief(raw: unknown): { brief: Brief; faults: string[] } | null {
  if (!isObj(raw)) return null;
  const f = new Faults();
  const brief: Brief = {
    title: text(raw.title, 200),
    artist: text(raw.artist, 200),
    about: text(raw.about, 1600),
    feeling: text(raw.feeling, 800),
    arc: text(raw.arc, 800),
    look: text(raw.look, 1200),
    motifs: list(raw.motifs).filter(isObj).map((m) => ({ thing: text(m.thing, 160), why: text(m.why, 400) })).filter((m) => m.thing).slice(0, 14),
    avoid: list(raw.avoid).map((a) => text(a, 160)).filter(Boolean).slice(0, 14),
    facts: list(raw.facts).filter(isObj).map((x) => drop({ text: text(x.text, 500), url: link(x.url) || undefined })).filter((x) => x.text).slice(0, 14),
    sources: list(raw.sources).filter(isObj).map((x) => ({ title: text(x.title, 200), url: link(x.url) })).filter((x) => x.url).slice(0, 14),
    refs: list(raw.refs).filter(isObj).map((x) => drop({ title: text(x.title, 200), page: link(x.page), credit: text(x.credit, 200) || undefined, what: text(x.what, 400) })).filter((x) => x.page).slice(0, 14),
    researched: raw.researched === true,
  };
  const lines = cleanLines(raw.lines);
  if (lines) brief.lines = lines;
  const year = maybe(raw.year, 1000, 2200);
  if (year) brief.year = Math.round(year);
  if (!brief.about && !brief.feeling) return null;
  if (!brief.about) f.say('The brief doesn\'t say what the song is about.');
  if (brief.motifs.length < 3) f.say('The brief has fewer than three motifs: concrete things, places, weather or hours that belong to this song.');
  return { brief, faults: f.done() };
}

/** `words`: which lines its key picture shows, and where */
export function cleanPitch(raw: unknown): { pitch: Pitch; words: Staging[]; faults: string[] } | null {
  if (!isObj(raw)) return null;
  const st = cleanStyle(raw.style);
  if (!st) return null;
  const key = cleanSet(raw.key, st.style, {});
  if (!key) return null;
  const f = new Faults();
  const pitch: Pitch = { id: slug(raw.id, slug(raw.name, 'pitch')), name: text(raw.name, 80) || st.style.name, idea: text(raw.idea, 800), style: st.style, key: key.set };
  if (!pitch.idea) f.say('The pitch has no idea written down (one or two sentences).');
  const on = key.set.surfaces?.map((s) => s.id) ?? [];
  const words = cleanStagings(list(raw.words).filter(isObj).map((w) => ({ ...w, set: key.set.id })), [{ id: key.set.id, surfaces: on }], f);
  return { pitch, words, faults: [...f.done(), ...st.faults, ...key.faults] };
}

/** `lines`: how many the song has, when that is known */
export function cleanBoard(raw: unknown, lines?: number): { board: Board; faults: string[] } | null {
  if (!isObj(raw)) return null;
  const f = new Faults();
  const sets: SetBrief[] = [];
  /** ids as they were written, and what they became */
  const now = new Map<string, string>();
  for (const s of list(raw.sets)) {
    if (!isObj(s)) continue;
    if (sets.length >= LIMITS.sets) {
      f.say(`The board has more than ${LIMITS.sets} sets; the rest were left out.`);
      break;
    }
    let id = slug(s.id, slug(s.name, `set-${sets.length + 1}`));
    while (sets.some((x) => x.id === id)) id = `${id}-${sets.length + 1}`;
    if (!now.has(key(s.id))) now.set(key(s.id), id);
    const shares = text(s.shares, 600);
    const b = { id, name: text(s.name, 80) || id, brief: text(s.brief, 3400), changes: text(s.changes, 1200), ...(shares ? { shares } : {}) };
    if (!b.brief) f.say(`Set "${id}" has no brief to draw it from.`);
    sets.push(b);
  }
  if (!sets.length) return null;
  const parts = list(raw.parts).filter((p) => isObj(p) || typeof p === 'string').slice(0, 400).map((p, i) => {
    const o: Obj = isObj(p) ? p : { set: p };
    const said = key(o.set);
    let set = now.get(said) ?? sets.find((s) => s.id === slug(said, ''))?.id ?? sets.find((s) => s.name.toLowerCase() === said.toLowerCase())?.id;
    if (!set) {
      f.say(`Part ${i + 1} plays in "${text(said, 40)}", which is not one of the sets (${sets.map((s) => s.id).join(', ')}).`);
      set = sets[Math.min(sets.length - 1, i % sets.length)].id;
    }
    return { set, why: text(o.why, 400) };
  });
  if (!parts.length) f.say('The board doesn\'t say which set each part of the song plays in ("parts").');
  for (const s of sets) if (parts.length && !parts.some((p) => p.set === s.id)) f.say(`Set "${s.id}" is in no part of the song.`);
  const cast: Board['cast'] = [];
  for (const c of list(raw.cast)) {
    if (!isObj(c) || cast.length >= 10) continue;
    const id = slug(c.id, slug(c.name, `one-${cast.length + 1}`));
    if (cast.some((x) => x.id === id)) continue;
    cast.push({ id, name: text(c.name, 80) || id, brief: text(c.brief, 2000) });
  }
  // (a board from before there were words in the picture has none, and stays that way)
  const words = Array.isArray(raw.words) ? cleanStagings(raw.words.map((w) => (isObj(w) ? { ...w, set: now.get(key(w.set)) ?? w.set } : w)), sets, f, lines) : undefined;
  return { board: { title: text(raw.title, 120), story: text(raw.story, 2400), sets, parts, cast, ...(words ? { words } : {}) }, faults: f.done() };
}

/** a world as it was saved (or handed over in a file): checked like anything else from outside */
export function cleanWorld(raw: unknown): { world: PaintedWorld & { spent?: Spent }; faults: string[] } | null {
  if (!isObj(raw) || raw.v !== 1) return null;
  const brief = cleanBrief(raw.brief);
  const board = cleanBoard(raw.board);
  const p = isObj(raw.pitch) ? raw.pitch : null;
  const st = p ? cleanStyle(p.style) : null;
  if (!brief || !board || !p || !st) return null;
  const faults = [...brief.faults, ...board.faults, ...st.faults];
  const cast: Record<string, Item> = {};
  if (isObj(raw.cast)) {
    for (const [k, v] of Object.entries(raw.cast).slice(0, 12)) {
      const id = slug(k, '');
      const c = id ? cleanItem(v, st.style) : null;
      if (c) cast[id] = c.item;
      if (c) faults.push(...c.faults);
    }
  }
  const sets: PaintedSet[] = [];
  for (const s of list(raw.sets).slice(0, LIMITS.sets)) {
    const c = cleanSet(s, st.style, cast);
    if (!c || sets.some((x) => x.id === c.set.id)) continue;
    sets.push(c.set);
    faults.push(...c.faults);
  }
  const rough: RoughSet[] = [];
  for (const s of list(raw.rough).slice(0, LIMITS.sets)) {
    const c = cleanRough(s, st.style);
    if (!c || rough.some((x) => x.id === c.rough.id)) continue;
    rough.push(c.rough);
    faults.push(...c.faults);
  }
  const spent = cleanSpent(raw.spent);
  const duration = num(raw.duration, 0, 36_000, 0);
  const world: PaintedWorld & { spent?: Spent } = {
    v: 1,
    // (no dash: looks take a world's id apart at its first one)
    id: text(raw.id, 40).replace(/[^A-Za-z0-9_]/g, '') || 'world',
    song: text(raw.song, 300),
    duration,
    made: text(raw.made, 40),
    brief: brief.brief,
    pitch: { id: slug(p.id, 'pitch'), name: text(p.name, 80) || st.style.name, idea: text(p.idea, 800), style: st.style },
    board: board.board,
    cast,
    sets,
    ...(rough.length ? { rough } : {}),
    ...(spent ? { spent } : {}),
  };
  // (only a rough cut so far is a world too; with neither there is nothing to play)
  if (!sets.length && !rough.length) return null;
  const starts = list(raw.starts);
  if (starts.length && starts.length <= 400 && starts.every((s, i) => typeof s === 'number' && Number.isFinite(s) && s >= 0 && s <= duration && (!i || s > (starts[i - 1] as number)))) world.starts = starts as number[];
  return { world, faults };
}

/** (for the notes: a box as pathBox sees it) */
export { pathBox };
