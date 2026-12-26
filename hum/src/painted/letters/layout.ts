/**
 * One sung line on one surface: which words share a row, how big it is written, where every letter stands and
 * when it is written.
 *
 * It is laid out on a flat board first (as wide and high as the surface looks, on average) and then put on the
 * surface the way the surface lies: each letter gets the affine nearest to the quad's own perspective at its
 * spot. So a line on a wall that goes away from us gets smaller letter by letter, and no letter is ever bent.
 *
 *   layLine    the line, laid
 *   wellOf     the flat board of a surface, and the way from it to the page
 *   inkOf      the colours a surface is written in: the one place that is decided
 *   spell      the words as the hand writes them (its capitals, no comma at a line's end)
 *
 * Everything here is worked out from what it is given: the same line on the same surface always lies the same.
 */
import { Track } from '../stage/path';
import type { Box, LaidLine, LayInput, Letter, Letters, Mat, Quad, Surface, SungWord, XY } from './types';

/** a word is whole this long after it starts, at the latest (s), and a line's last word is never written faster than that */
const WHOLE = 0.6;
const LEAST = 0.12;
/** more rows only when they make the letters this much bigger */
const WORTH = 1.09;
/** kept free round the words, as a share of the surface */
const RIM = 0.06;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/* ───────── small dice ───────── */

export function hashOf(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
export function diceOf(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ───────── the surface, flat ───────── */

export interface Well {
  /** the flat board, in page units */
  w: number;
  h: number;
  /** from the board to the page */
  at(x: number, y: number): XY;
  /** the same near a spot: how a step to the right and a step down on the board go on the page */
  near(x: number, y: number): [number, number, number, number];
}

const far = (a: XY, b: XY) => Math.hypot(b[0] - a[0], b[1] - a[1]);

export function wellOf(s: Pick<Surface, 'quad' | 'tall'>, tall: boolean): Well {
  const q: Quad = (tall && s.tall) || s.quad;
  const [a, b, c, d] = q;
  const w = Math.max(1, (far(a, b) + far(d, c)) / 2);
  const h = Math.max(1, (far(a, d) + far(b, c)) / 2);
  // the plane through four corners as the eye sees it
  const sx = a[0] - b[0] + c[0] - d[0];
  const sy = a[1] - b[1] + c[1] - d[1];
  const x1 = b[0] - c[0];
  const y1 = b[1] - c[1];
  const x2 = d[0] - c[0];
  const y2 = d[1] - c[1];
  const det = x1 * y2 - x2 * y1 || 1e-6;
  const g = (sx * y2 - x2 * sy) / det;
  const k = (x1 * sy - sx * y1) / det;
  const m = [b[0] - a[0] + g * b[0], d[0] - a[0] + k * d[0], a[0], b[1] - a[1] + g * b[1], d[1] - a[1] + k * d[1], a[1]];
  // (a quad folded over itself has places that are nowhere: never divide by nothing)
  const under = (u: number, v: number) => Math.max(0.05, g * u + k * v + 1);
  return {
    w,
    h,
    at(x, y) {
      const u = x / w;
      const v = y / h;
      const z = under(u, v);
      return [(m[0] * u + m[1] * v + m[2]) / z, (m[3] * u + m[4] * v + m[5]) / z];
    },
    near(x, y) {
      const u = x / w;
      const v = y / h;
      const z = under(u, v);
      const px = (m[0] * u + m[1] * v + m[2]) / z;
      const py = (m[3] * u + m[4] * v + m[5]) / z;
      return [(m[0] - g * px) / z / w, (m[3] - g * py) / z / w, (m[1] - k * px) / z / h, (m[4] - k * py) / z / h];
    },
  };
}

/* ───────── what it is written with ───────── */

export interface Ink {
  main: string;
  /** for words that count. The same as `main`: they are written bigger instead */
  strong: string;
}
/** the first of the surface's colours, and the next for words that count. Whoever finds that another reads better puts it first in the list, or hands one in */
export function inkOf(s: Pick<Surface, 'colours'>, main?: string): Ink {
  const first = main ?? s.colours[0] ?? 'ink';
  return { main: first, strong: s.colours.find((c) => c !== first) ?? first };
}

/* ───────── the words, as this hand writes them ───────── */

/** what stands in for a mark no hand has */
const PLAIN: Record<string, string> = { '’': "'", '‘': "'", '`': "'", '´': "'", '“': '"', '”': '"', '–': '-', '—': '-', '…': '...', ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', Æ: 'AE', Œ: 'OE', Ø: 'O' };
const bare = (ch: string) => ch.normalize('NFD').replace(/\p{M}/gu, '');

/** one word: the characters the hand will write. Nobody paints the comma at the end of a line on a wall */
export function spell(word: string, letters: Pick<Letters, 'glyph' | 'hand'>): string[] {
  const kept = word.replace(/^[\s"“”„«([{]+|[\s"“”„»)\]},.;:]+$/gu, '');
  const as = letters.hand.case === 'caps' ? kept.toLocaleUpperCase() : letters.hand.case === 'small' ? kept.toLocaleLowerCase() : kept;
  const out: string[] = [];
  for (const ch of as) {
    if (letters.glyph(ch, 0)) out.push(ch);
    // (an accent this hand doesn't know is left off before the letter is)
    else for (const p of PLAIN[ch] ?? bare(ch)) if (letters.glyph(p, 0)) out.push(p);
  }
  return out;
}

/** can this hand write these words (a script it doesn't know can't be drawn, and gets the small subtitle) */
export function canWrite(words: string[], letters: Pick<Letters, 'glyph' | 'hand'>): boolean {
  let asked = 0;
  let has = 0;
  for (const w of words) {
    asked += [...w.normalize('NFC')].filter((c) => /[\p{L}\p{N}]/u.test(c)).length;
    has += spell(w, letters).filter((c) => /[\p{L}\p{N}]/u.test(c)).length;
  }
  return asked > 0 && has >= asked * 0.9;
}

/* ───────── rows ───────── */

interface Word {
  chars: { ch: string; look: number; x: number; wide: number }[];
  /** its place in the line, what is sung */
  n: number;
  sung: SungWord;
  /** how much bigger than the rest */
  big: number;
  strong: boolean;
  wide: number;
}

/** the words in `k` rows, so that the longest row is as short as it can be, and the rest much alike */
function rowsOf(words: Word[], k: number, space: number): { rows: Word[][]; wide: number } {
  const n = words.length;
  const sum = [0];
  for (const w of words) sum.push(sum[sum.length - 1] + w.wide);
  const len = (a: number, b: number) => sum[b] - sum[a] + space * (b - a - 1);
  // best[r][i]: the first i words in r rows: the longest row, then how uneven they are
  const best: { most: number; odd: number; from: number }[][] = [[{ most: 0, odd: 0, from: 0 }]];
  for (let r = 1; r <= k; r++) {
    best.push([]);
    for (let i = r; i <= n; i++) {
      let top = { most: Infinity, odd: Infinity, from: 0 };
      for (let j = r - 1; j < i; j++) {
        const had = best[r - 1][j];
        if (!had) continue;
        const l = len(j, i);
        const most = Math.max(had.most, l);
        const odd = had.odd + l * l;
        if (most < top.most - 1e-6 || (most < top.most + 1e-6 && odd < top.odd)) top = { most, odd, from: j };
      }
      best[r][i] = top;
    }
  }
  const rows: Word[][] = [];
  for (let r = k, i = n; r > 0; r--) {
    const j = best[r][i].from;
    rows.unshift(words.slice(j, i));
    i = j;
  }
  return { rows, wide: best[k][n].most };
}

/* ───────── when ───────── */

/** a word's letters one after another inside its own time: [starts, whole] of each */
function timesOf(w: SungWord, n: number, last: boolean, arrive: Surface['arrive']): XY[] {
  const d = clamp(w.end - w.t, last ? LEAST : 0.05, WHOLE);
  if (arrive === 'cut') return Array.from({ length: n }, () => [w.t, w.t]);
  // a lamp goes on all at once, a brush goes from letter to letter, what falls or grows comes in a quick row
  const apart = arrive === 'light' ? 0.12 : arrive === 'written' ? 1 : 0.5;
  // (a hand is on the next letter just before the last one is done)
  const own = arrive === 'written' ? Math.min(1, 1.5 / n) : 1 - apart;
  return Array.from({ length: n }, (_, i) => {
    const from = n > 1 ? (i / (n - 1)) * Math.min(apart, 1 - own) : 0;
    return [w.t + from * d, w.t + (from + own) * d];
  });
}

/* ───────── the line ───────── */

export interface LayMore {
  /** the colours, when something other than the surface's first was chosen (inkOf) */
  ink?: Ink;
  /** exactly these rows: the first and the last (a chorus gone over again where it stands) */
  rows?: [number, number];
}

/** which rows of a ruled surface a line that needs `k` takes: below the last one written, else where there is room, else from the top, over the oldest */
function placeFor(k: number, all: number, taken: [number, number][]): { at: number; free: boolean } {
  const held = new Set(taken.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i)));
  const fits = (at: number) => at + k <= all && Array.from({ length: k }, (_, i) => at + i).every((r) => !held.has(r));
  const next = taken.length ? taken[taken.length - 1][1] + 1 : 0;
  if (fits(next)) return { at: next, free: true };
  for (let at = 0; at + k <= all; at++) if (fits(at)) return { at, free: true };
  return { at: next + k <= all ? next : 0, free: false };
}

export function layLine(input: LayInput, more: LayMore = {}): LaidLine {
  const { surface: s, staging, sung, letters, taken } = input;
  const { hand } = letters;
  const ink = more.ink ?? inkOf(s);
  const well = wellOf(s, input.tall);
  const strong = new Set(staging.strong ?? []);
  const loose = clamp(hand.loose, 0, 1);

  /* the words, one after another, in the hand's own units */
  const seen = new Map<string, number>();
  const words: Word[] = [];
  sung.words.forEach((w, n) => {
    const spelt = spell(w.text, letters);
    if (!spelt.length) return;
    const chars: Word['chars'] = [];
    let x = 0;
    spelt.forEach((ch, i) => {
      // the same letter is never the same picture twice running
      const times = seen.get(ch) ?? hashOf(ch + staging.print) % 3;
      seen.set(ch, times + 1);
      const look = times % 3;
      const wide = letters.glyph(ch, look)?.wide ?? 0;
      if (i) x += hand.gap * 100 + letters.kern(spelt[i - 1], ch);
      chars.push({ ch, look, x, wide });
      x += wide;
    });
    const mark = strong.has(n);
    // a word that counts has a colour of its own; without one it is written bigger
    const big = mark ? (ink.strong === ink.main ? 1.28 : 1.08) : 1;
    words.push({ chars, n, sung: w, big, strong: mark, wide: x * big });
  });

  const out: LaidLine = { line: sung.line, surface: s.id, letters: [], box: [0, 0, 0, 0], small: 0, from: sung.t, until: Infinity, rows: [0, 0], colour: ink.main };
  if (!words.length) return out;
  out.from = words[0].sung.t;

  /* how big, in how many rows */
  const caps = hand.case === 'caps';
  const up = caps ? 100 : Math.max(letters.up, 80);
  const down = caps ? 6 : letters.down;
  const high = up + down;
  const gap = caps ? 30 : high * 0.12;
  const share = clamp(staging.size ?? 1, 0.4, 1);
  const rim = RIM * (1 + loose);
  const wide = well.w * (1 - 2 * rim) * share;
  const tallest = Math.max(...words.map((w) => w.big));
  // (a space has a gap on either side of it, like a letter)
  const space = letters.space * 1.3 + hand.gap * 200;
  const along = s.along ? new Track(s.along) : null;
  const all = Math.max(1, Math.round(s.rows) || 1);
  const ruled = !!taken || !!more.rows;
  const pitch = well.h / all;

  interface Try {
    k: number;
    rows: Word[][];
    size: number;
  }
  const sizeAt = (k: number): Try => {
    const r = rowsOf(words, k, space);
    const room = ruled ? (pitch * share) / ((high + gap) * Math.min(tallest, 1.12)) : (well.h * (1 - 2 * rim) * share) / (k * high * tallest + (k - 1) * gap);
    return { k, rows: r.rows, size: Math.min(room, wide / Math.max(1, r.wide)) };
  };
  let pick: Try;
  let first = 0;
  if (along) {
    // on a path there is one row, as long as the path is
    const r = rowsOf(words, 1, space);
    const way = lengthOf(along);
    pick = { k: 1, rows: r.rows, size: Math.min((well.h * share) / (high * tallest), (way * share * 0.98) / Math.max(1, r.wide)) };
  } else if (more.rows) {
    first = more.rows[0];
    pick = sizeAt(Math.min(words.length, more.rows[1] - more.rows[0] + 1));
  } else {
    const tries = Array.from({ length: Math.min(all, words.length) }, (_, i) => sizeAt(i + 1));
    // as big as it goes, in as few rows as do it
    const top = Math.max(...tries.map((t) => t.size));
    pick = tries.find((t) => t.size * WORTH >= top)!;
    if (taken) {
      let place = placeFor(pick.k, all, taken);
      // a row fewer is better than painting over something
      for (let k = pick.k - 1; !place.free && k >= 1; k--) {
        const less = tries[k - 1];
        if (less.size < pick.size * 0.72) break;
        const p = placeFor(k, all, taken);
        if (p.free) [pick, place] = [less, p];
      }
      first = place.at;
    }
  }
  out.rows = [first, first + pick.k - 1];

  /* where every letter stands */
  const dice = diceOf(hashOf(`${staging.print}/${s.id}/${first}`));
  const size = pick.size;
  const block = pick.k * high * size + (pick.k - 1) * gap * size;
  const top = ruled ? first * pitch : (well.h - block) / 2;
  let box: [number, number, number, number] | null = null;
  let small = Infinity;
  const lastWord = words[words.length - 1].n;
  pick.rows.forEach((row, r) => {
    const long = (row.reduce((n, w) => n + w.wide, 0) + space * (row.length - 1)) * size;
    const slack = well.w - long;
    const x0 = s.align === 'left' ? well.w * rim : s.align === 'right' ? slack - well.w * rim : slack / 2;
    const base = ruled ? top + r * pitch + pitch / 2 + ((up - down) / 2) * size : top + r * (high + gap) * size + up * size;
    // nobody writes quite straight: the row leans a little, and wanders
    const lean = (dice() - 0.5) * loose * 0.035;
    const wave = dice() * 6.28;
    let x = x0;
    for (const w of row) {
      const when = timesOf(w.sung, w.chars.length, w.n === lastWord, s.arrive);
      w.chars.forEach((c, i) => {
        const g = letters.glyph(c.ch, c.look);
        if (!g) return;
        const luck = dice();
        const k = size * w.big * (1 + (dice() - 0.5) * loose * 0.16);
        const turn = (dice() - 0.5) * loose * 0.2;
        const cx = x + (c.x + c.wide / 2) * size * w.big;
        const wander = lean * (cx - x0 - long / 2) + Math.sin(cx / (90 * size + 1) + wave) * loose * 3.2 * size;
        const by = base + wander + (dice() - 0.5) * loose * 9 * size;
        // it turns and grows about the middle of its body
        const mid = (caps ? -50 : -letters.x / 2) * size * w.big;
        let page: XY;
        let j: [number, number, number, number];
        if (along) {
          const way = lengthOf(along);
          const from = s.align === 'left' ? 0 : s.align === 'right' ? way - long : (way - long) / 2;
          const u = clamp((from + cx - x0) / way, 0, 1);
          const p = along.at(u);
          const a = along.at(Math.max(0, u - 4 / way));
          const b = along.at(Math.min(1, u + 4 / way));
          const l = far(a, b) || 1;
          const [tx, ty] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
          j = [tx, ty, -ty, tx];
          const off = by - base + mid;
          page = [p[0] - ty * off, p[1] + tx * off];
        } else {
          j = well.near(cx, by + mid);
          page = well.at(cx, by + mid);
        }
        const cos = Math.cos(turn) * k;
        const sin = Math.sin(turn) * k;
        const a = j[0] * cos + j[2] * sin;
        const b = j[1] * cos + j[3] * sin;
        const cc = -j[0] * sin + j[2] * cos;
        const d = -j[1] * sin + j[3] * cos;
        const gx = c.wide / 2;
        const gy = caps ? -50 : -letters.x / 2;
        const m: Mat = [a, b, cc, d, page[0] - a * gx - cc * gy, page[1] - b * gx - d * gy];
        out.letters.push({ ch: c.ch, look: c.look, m, from: when[i][0], whole: when[i][1], word: w.n, colour: w.strong ? ink.strong : ink.main, luck } satisfies Letter);
        const plain = /[\p{L}\p{N}]/u.test(c.ch);
        if (plain) small = Math.min(small, (caps ? 100 : letters.x) * Math.hypot(cc, d));
        const low = !caps && /[gjpqy]/.test(c.ch) ? down : 0;
        const tops = caps || !/[acemnorsuvwxz]/.test(c.ch) ? up : letters.x;
        for (const [px, py] of [[0, -tops], [c.wide, -tops], [0, low], [c.wide, low]]) {
          const X = a * px + cc * py + m[4];
          const Y = b * px + d * py + m[5];
          box = box ? [Math.min(box[0], X), Math.min(box[1], Y), Math.max(box[2], X), Math.max(box[3], Y)] : [X, Y, X, Y];
        }
      });
      x += (w.wide + space) * size;
    }
  });
  if (box) {
    const [x0, y0, x1, y1] = box as [number, number, number, number];
    out.box = [x0, y0, x1 - x0, y1 - y0] as Box;
  }
  out.small = Number.isFinite(small) ? small : 0;
  return out;
}

const lengths = new WeakMap<Track, number>();
/** how long a path is, measured by walking it */
function lengthOf(t: Track): number {
  let l = lengths.get(t);
  if (l === undefined) {
    l = 0;
    let was = t.at(0);
    for (let i = 1; i <= 200; i++) {
      const p = t.at(i / 200);
      l += far(was, p);
      was = p;
    }
    lengths.set(t, (l = Math.max(1, l)));
  }
  return l;
}
