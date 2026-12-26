/** What a shot is built on: a scene, what moves in it, what gives light, and the words that stand in it. */
import { T, V, mesh, reseed } from './kit.js';
export let C;
/** every shot starts with this: an empty scene of its own */
export const begin = (seed = 7) => {
  reseed(seed);
  C = { scene: new T.Scene(), moves: [], bulbs: [], words: [], lines: new Set(), ground: () => 0 };
  return C;
};
export const G = (at = [0, 0, 0], to = C.scene) => { const g = new T.Group(); g.position.set(...at); to.add(g); return g; };
export const setGround = (f) => { C.ground = f; };
export const ground = (x, z) => C.ground(x, z);
/** a turned shape: [[radius, height], …] from the foot up */
export function lathe(pts, mat, at, to, sc = [1, 1, 1]) { const c = new T.SplineCurve(pts.map((p) => new T.Vector2(...p))); const m = mesh(new T.LatheGeometry(c.getPoints(40), 56), mat, at, to); m.scale.set(...sc); return m; }
/** a camera: keys [[t, eye, at, fov], …]; it eases from one to the next. focus: a point, else where it looks */
export const cam = (keys, o = {}) => (t) => {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1] ?? a, x = b === a ? 0 : Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))), k = o.even ? x : x * x * (3 - 2 * x), m = (p, q) => p.map((v, j) => v + (q[j] - v) * k);
  return { eye: m(a[1], b[1]), at: m(a[2], b[2]), fov: a[3] + (b[3] - a[3]) * k, focus: o.focus };
};
export { V };
