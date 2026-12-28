/** What a shot is built on: a scene, what moves in it, what gives light, and the words that stand in it. */
import { T, V, mesh, reseed } from './kit.js';
export let C;
const groundUnsaid = () => 0; groundUnsaid.none = true; // (nobody has said where the ground is)
/** every shot starts with this: an empty scene of its own */
export const begin = (seed = 7) => {
  reseed(seed);
  C = { scene: new T.Scene(), moves: [], bulbs: [], words: [], fine: [], lines: new Set(), ground: groundUnsaid };
  return C;
};
export const G = (at = [0, 0, 0], to = C.scene) => { const g = new T.Group(); g.position.set(...at); to.add(g); return g; };
/**
 * Something `check` would take for a fault, and is meant: fine('her body', 'the bed', 'she lies in it', from, to).
 * who: as check calls it ('her' alone never lets arms and hands through a thing: name those); what: the thing's name, or
 * 'still', 'jump', 'wrist', 'float', 'sink', 'hover', 'hang', 'camera'. Only from … to, if they are given.
 */
export const fine = (who, what, why, from = -1e9, to = 1e9) => { C.fine.push({ who, what, why, from, to }); };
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
/**
 * What is all round and is seen in smooth things: without it metal is black, and glass, water and lacquer look like putty.
 * C.scene.environment = surround({ top, side, foot, suns: [[turn, height, size, strength, colour]] }); then C.scene.environmentIntensity 0.2 … 0.8.
 * turn and height as in `[0.25, 0.4]`: a quarter round from the front to the right, 0.4 of the way up. Lamps, windows, a strip of neon: all suns.
 */
const AROUND = new Map();
export function surround({ top = '#9cc4e8', side = '#e8eef0', foot = '#8a8478', suns = [[0.12, 0.45, 0.06, 12, '#fff3dc']] } = {}) {
  const key = JSON.stringify([top, side, foot, suns]); if (AROUND.has(key)) return AROUND.get(key);
  const w = 256, h = 128, d = new Float32Array(w * h * 4), a = new T.Color(top), b = new T.Color(side), c = new T.Color(foot), q = new T.Color(), S = suns.map(([x, y, r, k, col = '#fff']) => [((x % 1) + 1.75) % 1, 0.5 + y / 2, Array.isArray(r) ? r : [r, r], k, new T.Color(col)]);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const v = (j + 0.5) / h, u = (i + 0.5) / w; if (v > 0.5) q.copy(b).lerp(a, Math.pow((v - 0.5) * 2, 0.6)); else q.copy(b).lerp(c, Math.min(1, (0.5 - v) * 14)); for (const [x, y, [rx, ry], k, e] of S) { const du = Math.min(Math.abs(u - x), 1 - Math.abs(u - x)) * 2 / rx, dv = (v - y) / ry, z = Math.exp(-((du * du + dv * dv) ** 2) * 0.7) * k; q.r += e.r * z; q.g += e.g * z; q.b += e.b * z; } d.set([q.r, q.g, q.b, 1], (j * w + i) * 4); }
  const t = new T.DataTexture(d, w, h, T.RGBAFormat, T.FloatType); t.mapping = T.EquirectangularReflectionMapping; t.magFilter = t.minFilter = T.LinearFilter; t.wrapS = T.RepeatWrapping; t.needsUpdate = true; AROUND.set(key, t); return t;
}
export { V };
