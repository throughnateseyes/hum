/**
 * Things that come, grow, pass and wave, for films that a place or a pattern carries, not somebody:
 * `import { sprouting, drawn, sheet, passing, along } from 'hum-world/growing'`.
 */
import { T, V, C, G, mesh, curve, smooth } from 'hum-world';
const clamp = (x) => Math.min(1, Math.max(0, x));
/** how something comes: 0 → 1 with a little too much on the way */
export const spring = (x) => (x <= 0 ? 0 : x > 12 ? 1 : 1 - Math.exp(-6 * x) * Math.cos(7.5 * x));
/**
 * Many things that each come at a time of their own: leaves, lamps, houses, notes. list: { p, at, s: size or [x,y,z], q: a
 * quaternion or [x,y,z] turns, c: colour, until, from: where it comes from }. how(k, item, t, M) may change the matrix.
 */
export function sprouting(list, geo, mat, { dur = 0.5, to = C.scene, shadow = true, how, live } = {}) {
  const im = new T.InstancedMesh(geo, mat, list.length), M = new T.Matrix4(), S = V(), P = V(); im.castShadow = shadow; im.receiveShadow = true; im.frustumCulled = false; to.add(im);
  const l = list.map((o) => ({ ...o, q: o.q?.isQuaternion ? o.q : new T.Quaternion().setFromEuler(new T.Euler(...(o.q ?? [0, 0, 0]))), s: V(...[o.s ?? 1].flat().concat([o.s ?? 1, o.s ?? 1].flat()).slice(0, 3)) }));
  l.forEach((o, i) => im.setColorAt(i, new T.Color(o.c ?? '#fff')));
  C.moves.push((t) => { l.forEach((o, i) => { const k = spring((t - o.at) / (o.dur ?? dur)) * (o.until ? 1 - smooth(o.until - 0.3, o.until, t) : 1); P.copy(o.p); if (o.from) P.lerpVectors(o.from, o.p, Math.min(1, smooth(0, o.dur ?? dur, t - o.at))); live?.(o, t, P, i); M.compose(P, o.q, S.copy(o.s).multiplyScalar(Math.max(0, k))); how?.(k, o, t, M, i); im.setMatrixAt(i, M); }); im.instanceMatrix.needsUpdate = true; });
  return im;
}
/** a `rope` that draws itself along its length: k(t) 0 … 1. A stem, a road on a map, a neon tube, a line of ink */
export function drawn(m, k) { const n = m.geometry.index.count, around = (m.geometry.parameters?.radialSegments ?? 18) * 6; C.moves.push((t) => { const c = Math.ceil((clamp(k(t)) * n) / around) * around; m.geometry.setDrawRange(0, c); m.visible = c > 0; }); return m; }
/**
 * A sheet that moves: water, cloth, sand, a drum's skin. w × d metres round `at`; f(x, z, t) is its height there.
 * paint(x, z, t, y) → a colour, if it is to change. Its light is worked out anew for each picture.
 */
export function sheet({ w = 10, d = 10, at = [0, 0, 0], res = 0.12, to = C.scene }, f, mat, paint) {
  const nx = Math.ceil(w / res), nz = Math.ceil(d / res), g = new T.PlaneGeometry(w, d, nx, nz).rotateX(-Math.PI / 2), p = g.attributes.position, n = g.attributes.normal, X = p.array.slice(); if (paint) { g.setAttribute('color', new T.BufferAttribute(new Float32Array(p.count * 3), 3)); mat.vertexColors = true; }
  const m = mesh(g, mat, at, to), W = nx + 1; m.castShadow = false; m.frustumCulled = false; m.userData.live = true;
  C.moves.push((t) => {
    for (let i = 0; i < p.count; i++) p.array[i * 3 + 1] = f(X[i * 3] + at[0], X[i * 3 + 2] + at[2], t);
    for (let i = 0; i < p.count; i++) { const x = i % W, z = (i / W) | 0, a = p.array[(x > 0 ? i - 1 : i) * 3 + 1], b = p.array[(x < nx ? i + 1 : i) * 3 + 1], c = p.array[(z > 0 ? i - W : i) * 3 + 1], e = p.array[(z < nz ? i + W : i) * 3 + 1], u = (a - b) / (2 * w / nx), v = (c - e) / (2 * d / nz), l = 1 / Math.hypot(u, 1, v); n.array[i * 3] = u * l; n.array[i * 3 + 1] = l; n.array[i * 3 + 2] = v * l; }
    p.needsUpdate = n.needsUpdate = true; if (paint) { const q = g.attributes.color; for (let i = 0; i < p.count; i++) { const c = paint(X[i * 3] + at[0], X[i * 3 + 2] + at[2], t, p.array[i * 3 + 1]); q.setXYZ(i, c.r, c.g, c.b); } q.needsUpdate = true; }
  });
  return m;
}
/**
 * A world that goes by without end: `n` pieces, `gap` metres apart along z, moved by dist(t) (use `run`). make(i, group)
 * builds the i-th of them, all different. They come from the front (−z) and go behind the camera, at `near`.
 */
export function passing(n, gap, dist, make, { near = 6, to = C.scene } = {}) { const l = Array.from({ length: n }, (_, i) => { const g = G([0, 0, 0], to); g.userData.live = true; make(i, g); return g; }), L = n * gap; C.moves.push((t) => l.forEach((g, i) => { g.position.z = near - ((((i * gap - dist(t)) % L) + L) % L); })); return l; }
/** where something is that follows a line, and which way it looks: { p, t (ahead), n (up), s (to its side) }, d metres along */
export const along = (c, d, up = V(0, 1, 0)) => { const q = c.getPointAt ? c : curve(c), u = clamp(d / (q.userLength ??= q.getLength())), p = q.getPointAt(u), t = q.getTangentAt(u), s = V().crossVectors(up, t).normalize(); return { p, t, s, n: V().crossVectors(t, s) }; };
