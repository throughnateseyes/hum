/**
 * The song's words, standing in the picture (docs/LETTERING.md).
 *
 * What is written where is worked out from the lyrics as they are at this moment (letters/lines.ts). Here
 * every letter that is needed becomes a picture of the set like any other, painted once by the same painter,
 * and every letter on the page is a copy of one: a row in the same table, in its layer's place in the order. So
 * depth, air, soft focus, what stands in front, reflections, light, paper and finish are the same as for all
 * the rest, because nothing here knows about them.
 *
 * When the words or their times change only the rows change; letters that weren't there yet are painted, and
 * nothing else is.
 */
import type { Lyrics } from '../../core/types';
import type { Move, PaintedSet, Shape, Style, Surface } from '../format';
import { stagingFor, writingOf, type Cover, type SetWriting, type Staged, type Written } from '../letters/lines';
import { readsIn } from '../letters/reads';
import { worldIn } from '../looks';
import { takesOf } from '../shots';
import { useStudio } from '../../state/store';
import { fillOn, groundOf } from './ground';
import { lettersOf } from './hand';
import { pathBox, readPath, writePath, type Seg } from './path';
import type { Shelf, Wanted } from './shelf';
import { Pens } from './pen';
import { boxOf, followed, hashText, join, ONE, scaleOf, times, treesOf, type Leaf, type Mat, type Node, type Walker } from './tree';

/** a frame narrower than this (width over height) is upright, as for the shots (shots.ts framesOf) */
export const TALL = 0.9;

/** one letter where it stands */
interface Piece {
  leaf: Leaf;
  shade: Leaf | null;
  m: Mat;
  /** the middle of its body, on the page */
  x: number;
  y: number;
  line: Written;
  from: number;
  whole: number;
  luck: number;
  /** its place in its line, 0..1 */
  order: number;
}
interface Patch {
  leaf: Leaf;
  from: number;
  whole: number;
  /** from when a newer one lies right over it */
  gone: number;
}
/** all that is written on one surface */
export interface Sheet {
  surface: Surface;
  /** in the order they are laid down: the same picture side by side, so they go in few calls */
  pieces: Piece[];
  /** the lines that end while others are written over them, by themselves */
  going: { line: Written; pieces: Piece[] }[];
  patches: Patch[];
}
/** by layer: what is written on it, and before which of its items */
export interface Lettered {
  writing: SetWriting;
  layers: (Map<Node | null, Sheet[]> | null)[];
  /** the most copies it ever puts in a frame */
  rows: number;
  /** the pens that write it, when something in the set follows them */
  pens: Pens | null;
}

/** takes one letter: which picture, where, how solid, how bright, how far drawn, how soft (0..1), its luck */
export type PutLetter = (leaf: Leaf, m: Mat, alpha: number, light: number, drawn: number, soft: number, luck: number) => void;

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (u: number) => u * u * (3 - 2 * u);

/** a path that much bigger, its own strokes with it */
function scaled(shapes: Shape[], k: number, glow: number): Shape[] {
  return shapes.map((s) => {
    const p = readPath(s.d);
    const segs = (p?.segs ?? []).map((g): Seg => {
      if (g[0] === 'Z') return g;
      if (g[0] === 'A') return ['A', g[1] * k, g[2] * k, g[3], g[4], g[5], g[6] * k, g[7] * k];
      return [g[0], ...(g.slice(1) as number[]).map((v) => v * k)] as Seg;
    });
    return { ...s, d: writePath(segs), ...(s.line ? { line: { ...s.line, weight: (s.line.weight ?? 1) * k } } : {}), ...(glow > 0 && !s.cut ? { glow } : {}) };
  });
}

/** different pictures of letters in one set, at most. Past that, fewer versions of each */
const MOST = 260;

export class Lettering {
  private readonly set: PaintedSet;
  private readonly style: Style;
  private readonly shelf: Shelf;
  private kept: { lyrics: Lyrics; of: Staged; tall: boolean; made: Lettered }[] = [];

  constructor(set: PaintedSet, style: Style, shelf: Shelf) {
    this.set = set;
    this.style = style;
    this.shelf = shelf;
  }

  /** what is written in this set now, or null. The same lyrics give the same one; its letters are asked of the shelf */
  now(sceneId: string, lyrics: Lyrics | null, w: number, h: number): Lettered | null {
    const aspect = w / h;
    const of = this.set.surfaces?.length && lyrics?.synced ? stagingFor(worldIn(sceneId)) : undefined;
    if (!of?.words.length || !lyrics) return null;
    const tall = aspect < TALL;
    let had = this.kept.find((k) => k.lyrics === lyrics && k.of === of && k.tall === tall);
    if (!had) {
      const [writing] = writingOf({ lyrics, words: of.words, sets: [this.set], style: this.style, letters: lettersOf(this.style), tall });
      had = { lyrics, of, tall, made: this.lay(writing, tall) };
      // (both shapes of frame of the words as they are; what they were before is of no use)
      this.kept = [had, ...this.kept.filter((k) => k.lyrics === lyrics && k.of === of)];
    }
    // letters are as sharp as the closest shot asks, and that may be one made to read them by
    const { analysis } = useStudio.getState();
    if (this.seen !== had.made || this.heard !== analysis || this.shape.x !== w || this.shape.y !== h) {
      this.seen = had.made;
      this.heard = analysis;
      this.shape = { x: w, y: h };
      const own = this.set.shots.length;
      const made = analysis?.sections.length ? takesOf(analysis, this.set, readsIn(this.set, had.made.writing), aspect).map((k) => k.setup).filter((k) => k >= own) : [];
      this.shelf.shown(w, h, [...new Set(made)]);
    }
    return had.made;
  }
  private seen: Lettered | null = null;
  private heard: unknown = null;
  private shape = { x: 0, y: 0 };

  private lay(writing: SetWriting, tall: boolean): Lettered {
    const { set, style, shelf } = this;
    const letters = lettersOf(style);
    const { trees } = treesOf(set);
    const layers: Lettered['layers'] = set.layers.map(() => null);
    const wanted = new Map<string, Wanted>();
    const surfaces = (set.surfaces ?? []).filter((s) => writing.lines.some((l) => l.surface === s.id));
    // the light comes from one side for all of them
    const mid = [0, 0];
    for (const s of surfaces) for (const p of (tall && s.tall) || s.quad) for (const k of [0, 1]) mid[k] += p[k] / (4 * surfaces.length);
    const lamp: [number, number] = [set.light.from[0] - mid[0], set.light.from[1] - mid[1]];
    const ask = (key: string, z: number, shapes: () => Shape[], m: Mat): string => {
      const had = wanted.get(key);
      if (had) {
        had.covers = join(had.covers, boxOf(m, had.box));
        if (scaleOf(m) > scaleOf(had.rest)) had.rest = m;
        return key;
      }
      const list = shapes();
      const box = list.reduce<Wanted['box'] | null>((b, s) => { const p = s.cut ? null : pathBox(s.d); return p ? join(b, p) : b; }, null) ?? [0, 0, 1, 1];
      wanted.set(key, { key, shapes: list, box, rest: m, covers: boxOf(m, box), z, lamp, seed: hashText(key) % 100000 });
      return key;
    };

    // how many versions of each letter there is room for
    const kinds = new Set(writing.lines.flatMap((l) => l.letters.map((k) => `${k.ch}${k.colour}`))).size;
    const looks = kinds * 3 > MOST ? (kinds * 2 > MOST ? 1 : 2) : 3;

    type Draft = Omit<Piece, 'leaf' | 'shade'> & { leaf: string; shade: string | null };
    const drafts: { surface: Surface; pieces: Draft[]; patches: { key: string; c: Cover }[]; at: number }[] = [];
    for (const s of surfaces) {
      const at = set.layers.findIndex((l) => l.id === s.layer);
      if (at < 0) continue;
      const { z } = set.layers[at];
      const paint = s.paint && Object.hasOwn(style.paints, s.paint) ? s.paint : letters.hand.paint;
      const glow = clamp01(s.glow ?? 0);
      const pieces: Draft[] = [];
      for (const line of writing.lines) {
        if (line.surface !== s.id) continue;
        // painted about as big as it is seen, so the brush is as wide here as everywhere else. (In a few sizes, to share)
        const mean = line.letters.reduce((n, k) => n + scaleOf(k.m), 0) / Math.max(1, line.letters.length);
        const big = Math.pow(1.6, Math.round(Math.log(Math.max(0.02, mean)) / Math.log(1.6)));
        line.letters.forEach((k, i) => {
          const look = k.look % looks;
          const g = letters.glyph(k.ch, look);
          if (!g || !g.shapes.length) return;
          const m: Mat = [k.m[0] / big, k.m[1] / big, k.m[2] / big, k.m[3] / big, k.m[4], k.m[5]];
          const name = (colour: string, lit: number, ink: string) => ask(`letter|${big.toFixed(3)}|${colour}|${ink}|${lit}|${look}|${k.ch}`, z, () => scaled(letters.shapes(g, colour, ink), big, lit), m);
          const cy = letters.hand.case === 'caps' ? -50 : -letters.x / 2;
          pieces.push({
            leaf: name(k.colour, glow, paint),
            shade: s.shadow ? name(s.shadow.colour, 0, paint) : null,
            m,
            x: k.m[0] * (g.wide / 2) + k.m[2] * cy + k.m[4],
            y: k.m[1] * (g.wide / 2) + k.m[3] * cy + k.m[5],
            line,
            from: k.from,
            whole: k.whole,
            luck: k.luck,
            order: line.letters.length > 1 ? i / (line.letters.length - 1) : 0,
          });
        });
      }
      const covers = writing.covers.filter((c) => c.surface === s.id);
      const ground = covers.length ? groundOf(set, style, trees, s, tall) : null;
      const patches = covers.map((c) => ({ c, key: ask(`cover|${c.strokes.join('|')}|${ground!.colour}|${ground!.paint}`, z, () => c.strokes.map((d) => ({ d, fill: fillOn(ground!, d) })), ONE) }));
      drafts.push({ surface: s, pieces, patches, at });
    }

    let rows = 0;
    const leaves = shelf.letters([...wanted.values()], tall);
    for (const d of drafts) {
      const pieces = d.pieces.map((p): Piece => ({ ...p, leaf: leaves.get(p.leaf)!, shade: p.shade ? leaves.get(p.shade)! : null }));
      const ends = [...new Set(pieces.map((p) => p.line))].filter((l) => l.goes.how === 'covered' || l.goes.how === 'again');
      const sheet: Sheet = {
        surface: d.surface,
        pieces: [...pieces].sort((a, b) => a.leaf.n - b.leaf.n),
        going: ends.map((line) => ({ line, pieces: pieces.filter((p) => p.line === line) })),
        patches: d.patches.map(({ key, c }) => ({ leaf: leaves.get(key)!, from: c.from, whole: c.whole, gone: d.patches.reduce((t, o) => (o.c !== c && o.c.from >= c.whole && (o.c.over.includes(c.line) || o.key === key) ? Math.min(t, o.c.whole) : t), Infinity) })),
      };
      rows += pieces.length * (1 + (d.surface.shadow ? 1 : 0)) + d.patches.length;
      const by = (layers[d.at] ??= new Map());
      const node = d.surface.behind ? nodeOf(trees[d.at], d.surface.behind) : null;
      by.set(node, [...(by.get(node) ?? []), sheet]);
    }
    const after = followed(trees.flat());
    return { writing, layers, rows, pens: after.size ? new Pens(set, writing, letters, tall, after) : null };
  }
}

function nodeOf(nodes: Node[], id: string): Node | null {
  for (const n of nodes) {
    if (n.item.id === id) return n;
    const k = nodeOf(n.kids, id);
    if (k) return k;
  }
  return null;
}

/* ───────── a moment ───────── */

/** how a letter stands off from where it is written, right now */
const S = { alpha: 1, light: 0, drawn: 1, soft: 0, x: 0, y: 0, turn: 0, wide: 1, high: 1, top: 0 };

function come(how: Surface['arrive'], u: number, since: number, luck: number, high: number) {
  switch (how) {
    case 'written':
      S.drawn = u;
      break;
    case 'grow': {
      const k = u >= 1 ? 1 : 1 - Math.exp(-5 * u) * Math.cos(u * 7) * (1 - u);
      S.wide = S.high = Math.max(0.02, k);
      S.alpha = clamp01(u * 5);
      break;
    }
    case 'drop': {
      // down, once up again a little, and still
      const f = u < 0.6 ? 1 - (u / 0.6) ** 2 : 0.14 * Math.sin(((u - 0.6) / 0.4) * Math.PI);
      S.y = -f * high * (1.1 + luck * 0.5);
      S.turn = f * (luck - 0.5) * 50;
      S.alpha = clamp01(u * 6);
      break;
    }
    case 'light':
      // it catches, fails, and is on; then it settles
      S.alpha = u >= 1 ? 1 : u < 0.22 ? smooth(u / 0.22) * 0.75 : u < 0.42 ? 0.75 - 0.5 * smooth((u - 0.22) / 0.2) : 0.25 + 0.75 * smooth((u - 0.42) / 0.58);
      S.light = 0.4 * S.alpha * Math.exp(-2.4 * Math.max(0, since));
      break;
    case 'soak':
      S.soft = (1 - smooth(u)) * 0.45;
      S.alpha = smooth(clamp01(u * 1.15));
      break;
    case 'cut':
      break;
  }
}

function leave(how: Written['goes']['how'], v: number, order: number, luck: number, high: number) {
  // from the first letter to the last
  const u = clamp01(v * 1.6 - order * 0.6);
  switch (how) {
    case 'fade':
      S.alpha *= 1 - smooth(u);
      break;
    case 'washed':
      // it runs: longer, softer, paler
      S.alpha *= Math.pow(1 - u, 1.3);
      S.high *= 1 + u * (0.5 + 1.3 * luck);
      S.top = 1;
      S.y += u * u * high * 0.25;
      S.soft = Math.max(S.soft, u * 0.3);
      break;
    case 'blown':
      S.x += u * u * high * (3 + 4 * luck);
      S.y += -u * high * (0.3 + 1.1 * luck) + Math.sin(u * 5 + luck * 6) * high * 0.25 * u;
      S.turn += u * (luck - 0.35) * 260;
      S.wide *= 1 - 0.4 * u * Math.abs(Math.sin(u * 7 + luck * 6));
      S.alpha *= 1 - smooth(clamp01((u - 0.45) / 0.55));
      break;
    case 'covered':
      S.alpha *= 1 - smooth(clamp01((v - 0.7) / 0.3));
      break;
    case 'again':
      // worn, for the brush to go over
      S.alpha *= 1 - 0.68 * smooth(clamp01(v * 4));
      break;
  }
}

/** how much is being said on these surfaces now, 0..1: it comes up just before the first letter */
export function saying(sheets: Iterable<Sheet[]>, t: number): number {
  let most = 0;
  for (const list of sheets)
    for (const { pieces } of list)
      for (const { from, line } of pieces) {
        if (t < from - 0.5 || t >= line.until) continue;
        const gone = t < line.goes.at ? 0 : (t - line.goes.at) / Math.max(1e-3, line.until - line.goes.at);
        most = Math.max(most, smooth(clamp01((t - from + 0.5) / 0.5)) * (1 - clamp01(gone)));
      }
  return most;
}

/**
 * Puts what is written on these surfaces into the picture. `up`, `alpha`, `light`: how its layer stands now;
 * `moved`: the time things move at (a style draws only so many pictures a second), `t` the song's own, which the
 * words keep to.
 */
export function write(sheets: Sheet[], walker: Walker, t: number, up: Mat, alpha: number, light: number, put: PutLetter) {
  // surfaces may lie over each other, so each step is done on all of them before the next: no paint over newer words
  for (let step = 0; step < 6; step++) for (const s of sheets) writeStep(s, step, walker, t, up, alpha, light, put);
}

function writeStep(sheet: Sheet, step: number, walker: Walker, t: number, up: Mat, alpha: number, light: number, put: PutLetter) {
  const s = sheet.surface;
  const solid = alpha * clamp01(s.opacity ?? 1);
  if (solid <= 0.003) return;
  const plain = up === ONE || (up[0] === 1 && up[1] === 0 && up[2] === 0 && up[3] === 1 && up[4] === 0 && up[5] === 0);
  const moves: Move[] | undefined = s.moves?.length ? s.moves : undefined;
  const shade = s.shadow;

  const one = (p: Piece, what: 'letter' | 'shade' | 'hint') => {
    const { line } = p;
    const high = p.leaf.box[3] * scaleOf(p.m);
    if (what === 'hint') {
      // a pencil line to be painted over: it goes as the paint comes
      if (t < line.hinted || t >= p.whole) return;
      const come = Number.isFinite(line.hinted) && line.hinted > 0 ? clamp01((t - line.hinted) / 0.8) : 1;
      put(p.leaf, plain ? p.m : times(up, p.m), solid * clamp01(s.before ?? 0) * 0.55 * come, light, 1, 0, p.luck);
      return;
    }
    if (t < p.from || t >= line.until) return;
    S.alpha = S.wide = S.high = S.drawn = 1;
    S.light = S.soft = S.x = S.y = S.turn = S.top = 0;
    const u = p.whole > p.from ? clamp01((t - p.from) / (p.whole - p.from)) : 1;
    if (u < 1 || s.arrive === 'light') come(s.arrive, u, t - p.whole, p.luck, high);
    if (t >= line.goes.at) leave(line.goes.how, clamp01((t - line.goes.at) / Math.max(1e-3, line.until - line.goes.at)), p.order, p.luck, high);
    let m = p.m;
    if (moves) {
      const r = walker.apart(moves, p.order);
      S.x += r.x;
      S.y += r.y;
      S.turn += r.turn;
      S.wide *= r.wide;
      S.high *= r.high;
      S.alpha *= r.alpha;
      S.light += r.light;
      S.drawn *= r.drawn;
    }
    if (S.alpha <= 0.003 || S.drawn <= 0) return;
    if (S.x || S.y || S.turn || S.wide !== 1 || S.high !== 1) {
      const a = (S.turn * Math.PI) / 180;
      const c = Math.cos(a);
      const n = Math.sin(a);
      // about its middle; what runs down hangs from its top
      const cy = p.y - S.top * high * 0.4;
      const [k0, k1, k2, k3] = [c * S.wide, n * S.wide, -n * S.high, c * S.high];
      m = times([k0, k1, k2, k3, p.x + S.x - k0 * p.x - k2 * cy, cy + S.y - k1 * p.x - k3 * cy], m);
    }
    if (what === 'shade') {
      const d = shade!.by;
      m = [m[0], m[1], m[2], m[3], m[4] + d[0], m[5] + d[1]];
      put(p.shade!, plain ? m : times(up, m), solid * clamp01(shade!.opacity) * S.alpha, light, S.drawn, Math.max(S.soft, 0.02), p.luck);
    } else put(p.leaf, plain ? m : times(up, m), solid * S.alpha, light + S.light, S.drawn, S.soft, p.luck);
  };
  // (the paint that covers older words is on the same thing as they are, and fades with it)
  const paint = alpha * (moves && sheet.patches.length ? clamp01(walker.apart(moves, 0.5).alpha) : 1);
  const ending = (l: Written) => t >= l.goes.at && (l.goes.how === 'covered' || l.goes.how === 'again');

  // paint over what was written before, then what is being painted over, and the brush that does it
  if (step === 0) for (const p of sheet.patches) if (t >= p.whole && t < p.gone && paint > 0.003) put(p.leaf, up, paint, light, 1, 0, 0);
  if (step === 1) for (const g of sheet.going) if (ending(g.line)) for (const p of g.pieces) one(p, 'letter');
  if (step === 2) for (const p of sheet.patches) if (t >= p.from && t < p.whole && paint > 0.003) put(p.leaf, up, paint, light, clamp01((t - p.from) / (p.whole - p.from)), 0, 0);
  if (step === 3 && (s.before ?? 0) > 0) for (const p of sheet.pieces) one(p, 'hint');
  if (step === 4 && shade) for (const p of sheet.pieces) if (!ending(p.line)) one(p, 'shade');
  if (step === 5) for (const p of sheet.pieces) if (!ending(p.line)) one(p, 'letter');
}

