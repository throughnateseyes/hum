/**
 * What the words ask of the camera, and what the camera makes of them.
 *
 *   ASK        the limits (docs/LETTERING.md), in one place
 *   readsIn    what is written in a set → when each line has to be read, and where it is
 *   onScreen   a point of the page at some depth → where it is in the frame
 *   seenBy     how a line stands in one view: how much of it is in the frame, and how high its letters are
 */
import type { Box, PaintedSet, XY } from '../format';
import { seenAt, type View } from '../shots';
import type { Reads, Writing } from './types';

/** what a line needs to be read. Shares of the frame unless it says otherwise */
export const ASK = {
  /** of its letters inside the frame */
  inside: 0.97,
  /** of its letters behind something, at most */
  covered: 0.08,
  /** a small letter, of the frame's short side; and one of a word that counts */
  small: 0.026,
  strong: 0.04,
  /** against what is really behind it */
  contrast: 3,
  /** of the frame, that the words move in a second, at most */
  speed: 0.06,
  /** s it stays after its last word is written */
  tail: 0.4,
  /** s after a word is sung by which it is whole */
  late: 0.6,
  /** of one line's letters lying on another line's, at most */
  crowded: 0.04,
} as const;

/** a line for the camera, with what decides whether a view can read it */
export interface Read extends Reads {
  /** the smallest small letter on the page */
  small: number;
  /** s: its last letter is there */
  whole: number;
}

const known = new WeakMap<Writing, { set: PaintedSet; reads: Read[] }>();
/** when each line written in a set has to be read, in the order they are sung. The same writing gives the same list */
export function readsIn(set: PaintedSet, writing: Writing): Read[] {
  const had = known.get(writing);
  if (had?.set === set) return had.reads;
  const reads: Read[] = [];
  for (const l of writing.lines) {
    const surface = set.surfaces?.find((s) => s.id === l.surface);
    if (!surface || !l.letters.length) continue;
    let whole = -Infinity;
    for (const k of l.letters) whole = Math.max(whole, k.whole);
    const z = set.layers.find((x) => x.id === surface.layer)?.z ?? 0;
    reads.push({ line: l.line, surface, from: l.from, to: whole + ASK.tail, box: l.box, z, small: l.small, whole });
  }
  reads.sort((a, b) => a.from - b.from || a.line - b.line);
  known.set(writing, { set, reads });
  return reads;
}

/** a point of the page, `z` deep, in the frame: x -aspect..aspect, y -1..1 downward (as the stage's shaders have it) */
export function onScreen(v: View, z: number, p: XY): XY {
  const s = seenAt(v, z);
  const x = (p[0] - s.x) / s.hh;
  const y = (p[1] - s.y) / s.hh;
  if (!v.tilt) return [x, y];
  const a = (v.tilt * Math.PI) / 180;
  return [Math.cos(a) * x + Math.sin(a) * y, -Math.sin(a) * x + Math.cos(a) * y];
}

/** the box a page box fills in the frame, in the same units */
export function boxOnScreen(v: View, z: number, [x, y, w, h]: Box): Box {
  const at = [onScreen(v, z, [x, y]), onScreen(v, z, [x + w, y]), onScreen(v, z, [x + w, y + h]), onScreen(v, z, [x, y + h])];
  const xs = at.map((p) => p[0]);
  const ys = at.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  return [x0, y0, Math.max(...xs) - x0, Math.max(...ys) - y0];
}

/** a page length as a share of the frame's short side */
export const highIn = (v: View, z: number, length: number, aspect: number) => length / (2 * seenAt(v, z).hh * Math.min(1, aspect));

export interface Seen {
  /** how much of the box is in the frame, 0..1 */
  inside: number;
  /** room between the box and the nearest edge, of the short side (below 0: it is over it) */
  room: number;
  /** a small letter, of the short side */
  small: number;
}
export function seenBy(v: View, r: Pick<Read, 'box' | 'z' | 'small'>, aspect: number): Seen {
  const [x, y, w, h] = boxOnScreen(v, r.z, r.box);
  const iw = Math.max(0, Math.min(aspect, x + w) - Math.max(-aspect, x));
  const ih = Math.max(0, Math.min(1, y + h) - Math.max(-1, y));
  const room = Math.min(x + aspect, aspect - x - w, y + 1, 1 - y - h) / (2 * Math.min(1, aspect));
  return { inside: (iw * ih) / Math.max(1e-9, w * h), room, small: highIn(v, r.z, r.small, aspect) };
}

/** how far the words go in the frame between two views, as a share of it: the corner that goes farthest */
export function wayBetween(a: View, b: View, r: Pick<Read, 'box' | 'z'>, aspect: number): number {
  const [x, y, w, h] = r.box;
  let far = 0;
  for (const p of [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as XY[]) {
    const p0 = onScreen(a, r.z, p);
    const p1 = onScreen(b, r.z, p);
    far = Math.max(far, Math.hypot((p1[0] - p0[0]) / (2 * aspect), (p1[1] - p0[1]) / 2));
  }
  return far;
}
