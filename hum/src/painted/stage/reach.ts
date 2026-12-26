/**
 * How something that holds a pen gets to it: turned, bent at a joint, or carried (Item.follows). Plain geometry on
 * the page; everything is weighed by how much it is at work, so it comes out of its rest and goes back into it.
 */
import type { XY } from '../format';
import type { Pen } from './pen';
import type { Mat } from './tree';

export const atPoint = (m: Mat, [x, y]: XY): XY => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
/** a point of the page in the space of `m` */
export const backTo = (m: Mat, [x, y]: XY): XY => {
  const det = m[0] * m[3] - m[1] * m[2] || 1e-9;
  const u = x - m[4];
  const v = y - m[5];
  return [(m[3] * u - m[2] * v) / det, (m[0] * v - m[1] * u) / det];
};
const cross = (a: XY, b: XY) => a[0] * b[1] - a[1] * b[0];
const less = (a: XY, b: XY): XY => [a[0] - b[0], a[1] - b[1]];

const round = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/**
 * Which way round to turn. `mid`: the turn that brings it to the middle of what is written on; everything there is to
 * one side or the other of that, so an arm that hangs at rest goes up the same way for all of it. What is right
 * behind can't be turned to from either side: near it the turn is let go again, or it would flip.
 */
function wayRound(a: number, mid: number): number {
  const r = round(a - mid);
  const most = 2.6;
  const over = Math.abs(r) - most;
  return mid + (over <= 0 ? r : (Math.sign(r) * most * (Math.PI - Math.abs(r))) / (Math.PI - most));
}
/** right at the shoulder there is no way to point: 0 there, 1 from `far` on */
const clear = (d: number, far: number) => {
  const u = Math.max(0, Math.min(1, d / Math.max(1e-6, far)));
  return u * u * (3 - 2 * u);
};
const angle = (a: XY) => Math.atan2(a[1], a[0]);

/** `m` turned about a point of its own space, in that space */
export function turned(m: Mat, pivot: XY | undefined, by: number): Mat {
  if (!by) return m;
  const [px, py] = pivot ?? [0, 0];
  const c = Math.cos(by);
  const s = Math.sin(by);
  const e = px - c * px + s * py;
  const f = py - s * px - c * py;
  return [m[0] * c + m[2] * s, m[1] * c + m[3] * s, m[2] * c - m[0] * s, m[3] * c - m[1] * s, m[0] * e + m[2] * f + m[4], m[1] * e + m[3] * f + m[5]];
}

/** how far to turn about the pivot for the tip to point at the pen. `toward`: the middle of the surface, in its own space at rest */
export function reached(m: Mat, pivot: XY | undefined, tip: XY, p: Pen, toward: XY): number {
  const o: XY = pivot ?? [0, 0];
  const goal = less(backTo(m, [p.x, p.y]), o);
  const now = less(tip, o);
  return wayRound(angle(goal) - angle(now), round(angle(less(toward, o)) - angle(now))) * p.there * clear(Math.hypot(...goal), Math.hypot(...now) * 0.25);
}

/** all of it moved so that its tip is at the pen (or `off` from it) */
export function carried(m: Mat, tip: XY, p: Pen, off: XY): Mat {
  const [x, y] = atPoint(m, tip);
  return [m[0], m[1], m[2], m[3], m[4] + (p.x + off[0] - x) * p.there, m[5] + (p.y + off[1] - y) * p.there];
}

/**
 * An arm of two bones, from the pivot to the joint and from there to the tip: how far the whole of it and the joint
 * have to turn. `joint`, `rest`: where the joined part stands in the arm, now and at rest. It bends to the side it
 * bends to at rest, and where it doesn't reach it is held out toward the pen, never quite straight.
 */
export function bentTo(m: Mat, pivot: XY | undefined, tip: XY, joint: Mat, rest: Mat, at: XY | undefined, p: Pen, toward: XY): { whole: number; joint: number } {
  const o: XY = pivot ?? [0, 0];
  const own: XY = at ?? [0, 0];
  const restElbow = atPoint(rest, own);
  const side = Math.sign(cross(less(restElbow, o), less(tip, restElbow))) || 1;
  const elbow = atPoint(joint, own);
  const end = atPoint(joint, backTo(rest, tip));
  const upper = less(elbow, o);
  const fore = less(end, elbow);
  const a = Math.hypot(...upper);
  const b = Math.hypot(...fore);
  const goal = less(backTo(m, [p.x, p.y]), o);
  if (a < 1e-3 || b < 1e-3) return { whole: reached(m, pivot, tip, p, toward), joint: 0 };
  // the last bit of the way out is taken ever more slowly: an arm that snaps straight looks broken
  const long = (a + b) * 0.998;
  const soft = long * 0.05;
  const least = Math.abs(a - b) * 1.03 + (a + b) * 0.05;
  const there = p.there * clear(Math.hypot(...goal), least * 0.9);
  let d = Math.max(Math.hypot(...goal), least);
  if (d > long - soft) d = long - soft * Math.exp(-(d - long + soft) / soft);
  const inner = Math.acos(Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d))));
  const bend = Math.acos(Math.max(-1, Math.min(1, (d * d - a * a - b * b) / (2 * a * b)))) * side;
  const whole = angle(goal) - inner * side - angle(upper);
  const now = Math.atan2(cross(upper, fore), upper[0] * fore[0] + upper[1] * fore[1]);
  // (a part that is flipped over turns the other way in its own space)
  const hand = rest[0] * rest[3] - rest[1] * rest[2] < 0 ? -1 : 1;
  const j = bend - now;
  return { whole: wayRound(whole, round(angle(less(toward, o)) - angle(less(tip, o)))) * there, joint: round(j) * there * hand };
}
