/**
 * The seven alphabets: a hand (format.ts) in, its letters out, as shapes the painter paints one stroke at a time.
 *
 * Each hand is its own set of bones (the strokes and their order, bones.ts) and its own pen (pen.ts). What the song
 * asks for on top, weight, width, slant, contrast, goes into the pen and the bones, not over the finished outline:
 * a fatter letter is one written with a fatter brush.
 */
import type { Glyph, Hand, HandId, PaintKind, Shape } from '../../format';
import type { GlyphsFor, Letters } from '../types';
import { drift, random } from '../../paint/mix';
import { strokesOf, type Bones, type Setting, type Stroke, type XYy } from './bones';
import { outline, thick, type Pen } from './pen';
import { between, type HandKind } from './kind';
import { marks, points } from './extras';
import { apart, sidesOf, type Side } from './space';
import { block } from './block';
import { brush } from './brush';
import { poster } from './poster';
import { schoolbook } from './schoolbook';
import { scrawl } from './scrawl';
import { signpainter } from './signpainter';
import { wedge } from './wedge';

const KINDS: Record<HandId, HandKind> = { signpainter, block, schoolbook, brush, poster, wedge, scrawl };

/** how each hand is usually set: where to start when a song hasn't said (everything but the paint) */
export const usualHand = (id: HandId): Omit<Hand, 'paint'> => ({ base: id, ...KINDS[id].usual });

const LOOKS = 3;
const IN_ONE = new Set<PaintKind>(['paper', 'wash', 'spray', 'marker']);
/** a plain upright, to measure a letter's own white against */
const POST: Side = (() => {
  const rows = Array.from({ length: 40 }, () => 0);
  return { l: rows, r: rows, left: 0, right: 0 };
})();
/** a path moved sideways (ours only: M and L, absolute) */
const moved = (d: string, by: number) => d.replace(/([ML])(-?[\d.]+)/g, (_, c: string, x: string) => `${c}${(Number(x) + by).toFixed(1)}`);
const num = (v: unknown, or: number, a: number, b: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : or);
/** other ways of typing the same sign */
const SAME: Record<string, string> = { "'": '’', '‘': '’', '`': '’', '“': '”', '„': '”', '‐': '-', '‑': '-', '−': '–', '⁄': '/' };
const TURNED = new Set(['‘', '“']);

const made = new Map<string, Letters>();

export const glyphsFor: GlyphsFor = (hand, style) => {
  const kinds = Object.fromEntries(Object.entries(style.paints).map(([k, p]) => [k, p.kind]));
  const key = JSON.stringify([hand, kinds]);
  let l = made.get(key);
  if (!l) {
    // a song has one hand; while it is being tried out there may be a few
    if (made.size > 12) made.delete(made.keys().next().value!);
    made.set(key, (l = write(hand, kinds)));
  }
  return l;
};

const isWord = (ch: string) => /[\p{L}\p{N}&]/u.test(ch);
const seedOf = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.codePointAt(0)!) | 0, 7);

function write(hand: Hand, kinds: Record<string, PaintKind>): Letters {
  const kind = KINDS[hand.base] ?? signpainter;
  const u = kind.usual;
  const weight = num(hand.weight, u.weight, 0, 1);
  const wide = num(hand.wide, u.wide, 0.5, 1.8);
  const slant = num(hand.slant, u.slant, -30, 40);
  const contrast = num(hand.contrast, u.contrast, 0, 1);
  const loose = num(hand.loose, u.loose, 0, 1);
  const lean = Math.tan((slant * Math.PI) / 180);
  const caps = hand.case === 'caps';
  // a narrow letter is written with a narrower brush, or its holes close
  const stem = between(kind.stems, weight) * Math.min(1, wide) ** 0.65;
  // and a fat brush needs room, a little more than its own thickness
  const sx = wide * (1 + Math.max(0, stem - kind.stems[1]) * 0.006);

  /** the pen this letter is written with, this time */
  const penFor = (seed: number, flags: string, high: number, k = 1): Pen => {
    const rand = random(seed + 0.5);
    const lucks = Array.from({ length: 8 }, () => (rand() * 2 - 1) * (0.5 + loose));
    const drifts = [drift(rand), drift(rand)];
    let s = stem * k * (1 + 0.03 * lucks[0]);
    if (flags.includes('m')) s = Math.min(s, (11 + s * 0.42) * Math.min(1, wide) ** 0.4);
    const p = kind.pen(s, contrast, (i) => lucks[i % 8]);
    let hair = p.hair;
    // three strokes on top of one another must leave two holes
    if (flags.includes('3')) hair = Math.min(hair, high * 0.215);
    else hair = Math.min(hair, high * 0.32);
    return { ...p, stem: s, hair, shake: (side, d) => drifts[side](d / 24 + side * 9) };
  };

  const settingFor = (pen: Pen, seed: number, small: boolean): Setting => {
    const rand = random(seed + 9.25);
    const waves = [drift(rand), drift(rand), drift(rand), drift(rand)];
    const by = kind.stray * (0.55 + 0.9 * loose);
    return {
      sx: sx * (1 + 0.03 * (rand() * 2 - 1) * (0.4 + loose)),
      halfAcross: thick(pen, 1, 0) / 2,
      halfDown: pen.stem / 2,
      round: kind.round,
      slant,
      small,
      over: kind.over,
      reach: kind.reach,
      x: kind.x,
      up: kind.up,
      down: kind.down,
      // slow waves over the page of the letter, so strokes that meet still meet
      shift: (x, y) => [by * (waves[0](x / 34 + 3) + waves[1](y / 41 + 11)), by * 0.7 * (waves[2](x / 37 + 23) + waves[3](y / 60 + 31))],
    };
  };

  const r = kind.pen(stem, contrast, () => 0).dotSize / 2;
  const extra = points({ x: kind.x, up: kind.up, r: Math.round(r * 10) / 10, mid: caps ? 49 : Math.round(kind.x * 0.52), high: caps ? 74 : kind.x, stem });

  const MARKS = marks(Math.min(0.82, (7 + stem * 0.42) / stem) * r);

  const bonesOf = (ch: string, look: number): Bones | null => {
    const b = kind.table[ch] ?? extra[ch];
    if (!b) return null;
    return typeof b[0] === 'number' ? (b as Bones) : (b as Bones[])[look % b.length];
  };
  const isSmall = (ch: string) => ch.toLowerCase() === ch && ch.toUpperCase() !== ch;

  /** a letter's outlines, y up */
  const drawn = (ch: string, look: number): { strokes: XYy[][]; width: number } | null => {
    const small = isSmall(ch);
    const seed = seedOf(ch) * 0.013 + look * 101.7 + seedOf(hand.base) * 0.001;
    const run = (bones: Bones, dx = 0, drop?: (s: Stroke) => boolean, k = 1): XYy[][] => {
      const flags = bones[2] ?? '';
      const pen = penFor(seed, flags, small ? kind.x : 100, k);
      const set = settingFor(pen, seed, small);
      return strokesOf(bones, set)
        .filter((s) => !drop?.(s))
        .map((s) => outline(s, pen).map(([x, y]): XYy => [x + dx, y]));
    };
    const plain = bonesOf(ch, look);
    if (plain) return { strokes: run(plain), width: plain[0] * sx };
    // two letters grown together: the second's first bowl stands on the first's last stroke
    const pair = ch === 'æ' ? 'ae' : ch === 'œ' ? 'oe' : null;
    if (pair) {
      const a = bonesOf(pair[0], look)!;
      const e = bonesOf(pair[1], look)!;
      return { strokes: [...run(a), ...run(e, a[0] * sx)], width: (a[0] + e[0]) * sx };
    }
    if (ch === 'ø' || ch === 'Ø') {
      const o = bonesOf(ch === 'ø' ? 'o' : 'O', look)!;
      const h = small ? kind.x : 100;
      return { strokes: [...run(o), ...run([o[0], `*0.6 ${o[0] + 3},${h + 7} - -3,-7`])], width: o[0] * sx };
    }
    // a letter and what stands over or under it
    const parts = [...ch.normalize('NFD')];
    if (parts.length < 2 || parts.slice(1).some((m) => !MARKS[m])) return null;
    const base = bonesOf(parts[0], look);
    if (!base) return null;
    const over = parts.slice(1).some((m) => !MARKS[m].under);
    const strokes = run(base, 0, (s) => over && s.kind === 'dot' && small);
    const xs = strokes.flat().map((p) => p[0]);
    const tall = small ? kind.x : 100;
    // over the middle of the letter as it stands, not of the curl it leaves with
    const mid = Math.max(Math.min(...xs), (base[0] * sx) / 2 + (lean * tall) / 2 - 2) || 0;
    for (const m of parts.slice(1)) {
      const mark = MARKS[m];
      const pen = penFor(seed + 3, '', 60, Math.min(0.82, (7 + stem * 0.42) / stem));
      const y = mark.under ? 0 : tall + 6;
      const flat: Setting = { ...settingFor(pen, seed + 3, true), sx: 0.75 + 0.25 * wide, halfAcross: 0, over: 0, x: 1e3, shift: () => [0, 0], reach: false };
      const at = mark.under ? mid - (lean * tall) / 2 : mid + (lean * tall) / 2;
      for (const s of strokesOf([0, mark.bones], flat)) strokes.push(outline(s, pen).map(([a, b]): XYy => [a + at, b + y]));
    }
    return { strokes, width: base[0] * sx };
  };

  const path = (p: XYy[], dx: number) => `M${p.map(([x, y]) => `${(x + dx).toFixed(1)} ${(-y).toFixed(1)}`).join('L')}Z`;
  /** the paper between two letters, before `gap`: more round a fat letter than a thin one */
  const paper = 17 + stem * 0.22;
  const usualGap = 12;

  const glyphs = new Map<string, Glyph | null>();
  const make = (ch: string, look: number): Glyph | null => {
    const own = hand.glyphs?.[ch];
    if (own) return own;
    const turned = TURNED.has(ch);
    const d = drawn(ch in SAME && !(ch in kind.table) ? SAME[ch] : ch, look);
    if (!d) return null;
    let strokes = d.strokes;
    if (turned) {
      const all = strokes.flat();
      const cx = Math.min(...all.map((p) => p[0])) + Math.max(...all.map((p) => p[0]));
      const cy = Math.min(...all.map((p) => p[1])) + Math.max(...all.map((p) => p[1]));
      strokes = strokes.map((s) => s.map(([x, y]): XYy => [cx - x, cy - y]));
    }
    const g: Glyph = { wide: 0, shapes: strokes.map((s) => ({ d: path(s, 0) })) };
    // its own white on either side, so that a letter beside a plain upright needs no kerning
    const s = sidesOf(g, lean);
    const high = isSmall(ch) ? kind.x : 100;
    const half = (paper - usualGap) / 2;
    // a dot or a comma is mostly hollow: it just keeps a little off
    const before = isWord(ch) ? apart(POST, s, high, half, -99) : half * 0.6 - s.left;
    const after = isWord(ch) ? apart(s, POST, high, half, -99) : s.right + half * 0.6;
    return { wide: before + after, shapes: strokes.map((q) => ({ d: path(q, before) })) };
  };
  const cased = (ch: string): string => (hand.glyphs?.[ch] ? ch : hand.case === 'caps' ? (ch === 'ß' ? 'SS' : ch.toUpperCase()) : hand.case === 'small' ? ch.toLowerCase() : ch);

  const glyph = (ch: string, look: number): Glyph | null => {
    const l = ((Math.floor(look) % LOOKS) + LOOKS) % LOOKS;
    const c = cased(ch.normalize('NFC'));
    const key = `${c}${l}`;
    let g = glyphs.get(key);
    if (g !== undefined) return g;
    g = null;
    const letters = [...c];
    if (letters.length === 1) g = make(c, l);
    else {
      // capitals that are two letters: SS for ß
      let x = 0;
      const shapes: Shape[] = [];
      letters.forEach((one, i) => {
        const p = make(one, (l + i) % LOOKS);
        if (!p) return;
        shapes.push(...p.shapes.map((s) => ({ ...s, d: moved(s.d, x) })));
        x += p.wide + (i < letters.length - 1 ? num(hand.gap, 0.12, -0.1, 1) * 100 : 0);
      });
      if (shapes.length) g = { wide: x, shapes };
    }
    glyphs.set(key, g);
    return g;
  };

  const sides = new Map<string, Side | null>();
  const side = (ch: string) => {
    let s = sides.get(ch);
    if (s === undefined) {
      const g = glyph(ch, 0);
      sides.set(ch, (s = g && g.shapes.length ? sidesOf(g, lean) : null));
    }
    return s;
  };
  const pairs = new Map<string, number>();
  const kern = (a: string, b: string): number => {
    const key = a + b;
    let k = pairs.get(key);
    if (k !== undefined) return k;
    k = 0;
    const [l, m] = [side(a), side(b)];
    const g = glyph(a, 0);
    if (l && m && g) {
      const [ca, cb] = [cased(a), cased(b)];
      const high = isSmall(ca) || isSmall(cb) ? kind.x : 100;
      const d = apart(l, m, high, paper, isWord(ca) && isWord(cb) ? 7 + stem * 0.2 : paper * 0.62, isWord(ca) && isWord(cb) ? 1 : 4) - usualGap - g.wide;
      k = Math.round(Math.min(14, Math.max(-34, d)) * 10) / 10;
    }
    pairs.set(key, k);
    return k;
  };

  return {
    hand,
    glyph,
    kern,
    space: Math.round((caps ? 30 : 24) * (0.55 + 0.45 * wide)),
    x: caps ? 100 : kind.x,
    up: caps ? 100 : kind.up,
    down: caps ? 12 : kind.down,
    shapes: (g, colour, paint) => {
      const fill = { colour, paint };
      // paper is cut in one piece, and a wash laid in one go: strokes laid over each other would show as patches
      if (IN_ONE.has(kinds[paint] ?? 'flat') && g.shapes.every((s) => !s.cut && !s.inside && !s.line)) return g.shapes.length ? [{ d: g.shapes.map((s) => s.d).join(' '), fill }] : [];
      return g.shapes.map((s) => (s.cut || (s.inside && !s.fill) ? s : { ...s, fill: { ...s.fill, ...fill }, ...(s.line ? { line: { ...s.line, colour } } : {}) }));
    },
  };
}
