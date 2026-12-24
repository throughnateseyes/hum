/**
 * Which part of a clip or photo is in the frame. Everything that draws a picture asks here (the footage
 * pass, Inside, the treatments), so whatever stands in the picture stays on what it stands behind.
 *
 *   Aim      where the camera points: the subject (in the picture, 0..1 from the bottom left), and what
 *            takes the clip's shake out (steady.ts)
 *   Window   the part of the picture a box of the frame shows
 *
 * A box is filled: at a zoom of 1 the window is as large as the picture allows, and slides along the side
 * that is cut to have the subject in it. Pushes go in on the subject, wherever it stands in the window.
 * The window never leaves the picture. Pure.
 */

export interface Aim {
  /** the subject, in the picture */
  x: number;
  y: number;
  /** steadying: how far the picture is off its smooth path at this moment (picture widths and heights, radians) */
  dx?: number;
  dy?: number;
  turn?: number;
  /** the push-in that leaves room for it, and that room on either side (picture widths and heights) */
  room?: number;
  mx?: number;
  my?: number;
}

export interface Window {
  /** its middle, in the picture */
  u: number;
  v: number;
  /** its size, in picture widths and heights */
  w: number;
  h: number;
  /** how far it is rolled (radians), to hold a rolling picture level */
  turn: number;
}

const clamp = (x: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, x)));

/** the share of a picture a box shows when the picture just fills it */
export function coverOf(picture: number, box: number): [number, number] {
  return box > picture ? [1, picture / box] : [box / picture, 1];
}

/** the window of a box before the shot's own pushes: as wide as it goes at this zoom, on the subject */
export function windowOf(picture: number, box: number, zoom: number, aim: Aim, out: Window = { u: 0.5, v: 0.5, w: 1, h: 1, turn: 0 }): Window {
  const [cw, ch] = coverOf(picture, box);
  const z = Math.max(1, zoom) * (aim.room ?? 1);
  out.w = cw / z;
  out.h = ch / z;
  // (what the steadying moves it by has to fit beside it)
  const mx = Math.min(aim.mx ?? 0, (1 - out.w) / 2);
  const my = Math.min(aim.my ?? 0, (1 - out.h) / 2);
  out.u = clamp(aim.x, out.w / 2 + mx, 1 - out.w / 2 - mx);
  out.v = clamp(aim.y, out.h / 2 + my, 1 - out.h / 2 - my);
  out.turn = 0;
  return out;
}

/**
 * The window once the shot has pushed in by `grow` on the subject and slid by `drift` (in frames), with the
 * shake taken out. `flip`: the picture is shown mirrored, so a slide goes the other way in it.
 */
export function pushedIn(base: Window, picture: number, aim: Aim, grow: number, drift: readonly [number, number], flip: boolean, out: Window = { ...base }): Window {
  const g = Math.max(1, grow);
  // the point that holds still: the subject, or the edge nearest to it
  const px = clamp(aim.x, base.u - base.w / 2, base.u + base.w / 2);
  const py = clamp(aim.y, base.v - base.h / 2, base.v + base.h / 2);
  const w = base.w / g;
  const h = base.h / g;
  let u = px + (base.u - px) / g + drift[0] * base.w * (flip ? -1 : 1);
  let v = py + (base.v - py) / g + drift[1] * base.h;
  const turn = aim.turn ?? 0;
  u += aim.dx ?? 0;
  v += aim.dy ?? 0;
  // the corners of a rolled window reach a little further
  const s = Math.abs(turn);
  const rx = w / 2 + (s * h) / 2 / picture;
  const ry = h / 2 + (s * w * picture) / 2;
  out.u = clamp(u, rx, 1 - rx);
  out.v = clamp(v, ry, 1 - ry);
  out.w = w;
  out.h = h;
  out.turn = turn;
  return out;
}

/** where a point of the picture is on a window's box, 0..1 (outside it: past 0 or 1) */
export function onBox(w: Window, x: number, y: number, flip: boolean): { x: number; y: number } {
  const dx = (x - w.u) / w.w;
  return { x: 0.5 + (flip ? -dx : dx), y: 0.5 + (y - w.v) / w.h };
}
