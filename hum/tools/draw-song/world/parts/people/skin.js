/**
 * Skin and sleeves without seams. A hand is one surface, worked out anew for every way it can be held: the fingers grow out
 * of the palm and bend in a curve, so no knuckle stands out as a ball. A sleeve (or a trouser leg) is one tube that bends.
 */
import { T, V, G, rope, fuzz, bake } from 'hum-world';

export const WRIST = 0.1;
const UP = V(0, 1, 0), clamp = (x) => Math.min(1, Math.max(0, x)), mix = (a, b, k) => a + (b - a) * k;

/** the right hand's bones, curl 0 flat … 1 closed round a bar: for each finger, and the thumb last, the places of its joints */
const FINGERS = [[0.031, 1], [0, 1.06], [-0.031, 0.92]], BONES = [0.041, 0.031, 0.021], BENDS = [[-6, 6], [-2, 84], [4, 146]];
function bones(c) {
  const out = FINGERS.map(([y, l], i) => { const a = V(0.03, y * 0.97, -0.03), up = mix((1 - i) * 0.13, 0, c), p = [a.clone()]; BENDS.forEach(([o, e], n) => { const k = mix(o, e, clamp(c * (1.12 - 0.12 * n) + (i - 1) * 0.05 * c * (1 - c))) * Math.PI / 180; a.addScaledVector(V(-Math.sin(k), up, Math.cos(k)).normalize(), BONES[n] * l); p.push(a.clone()); }); return p; });
  const a = V(-0.004, 0.032, -0.055), t = [a.clone()]; t.push(a.addScaledVector(V(-mix(0.42, 0.72, c), mix(0.8, 0.42, c), mix(0.62, 0.72, c)).normalize(), 0.036).clone()); t.push(a.addScaledVector(V(mix(-0.12, 0.1, c), mix(0.5, 0.05, c), 0.95).normalize(), 0.03).clone());
  return [...out, t];
}

/** a line of joints as short pieces that go round the corners: [ax,ay,az, dx,dy,dz, 1/length², r0, r1−r0] */
function pieces(p, r0, r1) {
  const q = [p[0]];
  for (let i = 1; i < p.length - 1; i++) { const c = 0.46 * Math.min(p[i].distanceTo(p[i - 1]), p[i + 1].distanceTo(p[i])), a = p[i].clone().lerp(p[i - 1], c / p[i].distanceTo(p[i - 1])), b = p[i].clone().lerp(p[i + 1], c / p[i].distanceTo(p[i + 1])); for (let k = 0; k <= 4; k++) { const u = k / 4; q.push(a.clone().multiplyScalar((1 - u) ** 2).addScaledVector(p[i], 2 * u * (1 - u)).addScaledVector(b, u * u)); } }
  q.push(p.at(-1)); let L = 0; const at = q.map((v, i) => (L += i ? v.distanceTo(q[i - 1]) : 0)), r = (i) => r0 + (r1 - r0) * at[i] / L;
  return q.slice(1).map((b, i) => { const a = q[i], d = b.clone().sub(a); return [a.x, a.y, a.z, d.x, d.y, d.z, 1 / Math.max(1e-9, d.lengthSq()), r(i), r(i + 1) - r(i)]; });
}
const far = (s, x, y, z) => { const px = x - s[0], py = y - s[1], pz = z - s[2], k = clamp((px * s[3] + py * s[4] + pz * s[5]) * s[6]); return Math.hypot(px - s[3] * k, py - s[4] * k, pz - s[5] * k) - s[7] - s[8] * k; };
/** two shapes grown together over a width of k */
const grown = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

/** how far a point is from the skin (below 0: inside) */
function shape(c) {
  const all = bones(c), line = all.map((p, i) => (i < 3 ? pieces(p, 0.0172, 0.0148) : pieces(p, 0.0185, 0.0155))), wrist = pieces([V(0, 0, -WRIST - 0.03), V(0.012, 0, -0.055)], 0.033, 0.035)[0];
  // the palm: a flat egg. A finger grows out of it over its first two pieces only: a fingertip that lies in the palm stays a fingertip
  const palm = (x, y, z) => { const X = (x - 0.015) / 0.0285, Y = y / 0.051, Z = (z + 0.05) / 0.045, a = Math.hypot(X, Y, Z), b = Math.hypot(X / 0.0285, Y / 0.051, Z / 0.045); return b < 1e-6 ? -0.0285 : a * (a - 1) / b; };
  return (x, y, z) => {
    const d = grown(palm(x, y, z), far(wrist, x, y, z), 0.022); let out = d, tips = 1;
    // (each finger grows out of the palm by itself, not out of its neighbour: else there is a web between them)
    for (let i = 0; i < 4; i++) { const l = line[i]; let root = 1, rest = 1; for (let n = 0; n < l.length; n++) { const e = far(l[n], x, y, z); if (n < 2) root = Math.min(root, e); if (e < rest) rest = e; } out = grown(out, grown(d, root, 0.016), 0.004); tips = i ? grown(tips, rest, i < 3 ? 0.004 : 0.002) : rest; }
    return grown(out, tips, 0.002);
  };
}

/** the skin of a shape: a net of small squares drawn tight over it, and lit as the shape itself is, not as its squares */
function net(f, lo, hi, s) {
  const n = lo.map((a, i) => Math.ceil((hi[i] - a) / s) + 1), [X, Y] = n, F = new Float32Array(n[0] * n[1] * n[2]), id = (i, j, k) => i + X * (j + Y * k), at = new Int32Array(F.length).fill(-1), p = [], ix = [];
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) F[id(i, j, k)] = f(lo[0] + i * s, lo[1] + j * s, lo[2] + k * s);
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < Y - 1; j++) for (let i = 0; i < X - 1; i++) {
    let m = 0, c = 0, a = 0, b = 0, d = 0; const v = [0, 1, 2, 3, 4, 5, 6, 7].map((q) => F[id(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]); for (let q = 0; q < 8; q++) if (v[q] < 0) m++; if (!m || m === 8) continue;
    for (let q = 0; q < 8; q++) for (const w of [1, 2, 4]) if (!(q & w) && (v[q] < 0) !== (v[q | w] < 0)) { const u = v[q] / (v[q] - v[q | w]); a += (q & 1) + (w === 1 ? u : 0); b += ((q >> 1) & 1) + (w === 2 ? u : 0); d += (q >> 2) + (w === 4 ? u : 0); c++; }
    at[id(i, j, k)] = p.length / 3; p.push(lo[0] + (i + a / c) * s, lo[1] + (j + b / c) * s, lo[2] + (k + d / c) * s);
  }
  const quad = (a, b, c, d, turn) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (turn) ix.push(a, b, c, a, c, d); else ix.push(a, c, b, a, d, c); };
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < Y - 1; j++) for (let i = 1; i < X - 1; i++) { const o = F[id(i, j, k)] < 0; if (o !== F[id(i + 1, j, k)] < 0) quad(at[id(i, j - 1, k - 1)], at[id(i, j, k - 1)], at[id(i, j, k)], at[id(i, j - 1, k)], o); if (o !== F[id(i, j + 1, k)] < 0) quad(at[id(i - 1, j, k - 1)], at[id(i - 1, j, k)], at[id(i, j, k)], at[id(i, j, k - 1)], o); if (o !== F[id(i, j, k + 1)] < 0) quad(at[id(i - 1, j - 1, k)], at[id(i, j - 1, k)], at[id(i, j, k)], at[id(i - 1, j, k)], o); }
  const no = [], e = 0.0016; for (let i = 0; i < p.length; i += 3) for (let turn = 0; turn < 2; turn++) { const [x, y, z] = [p[i], p[i + 1], p[i + 2]], g = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)], L = Math.hypot(...g) || 1; if (turn) no.push(...g.map((v) => v / L)); else { const d = Math.max(-0.4 * s, Math.min(0.4 * s, f(x, y, z))); for (let q = 0; q < 3; q++) p[i + q] -= (g[q] / L) * d; } }
  return { p, no, ix };
}

const MADE = new Map(), STEPS = 80;
/** the skin of a hand held like this. Every hand of the same side shares it */
function skinOf(curl, side) {
  const c = Math.round(clamp(curl) * STEPS), key = `${c} ${side}`; if (MADE.has(key)) return MADE.get(key);
  const { p, no, ix } = net(shape(c / STEPS), [-0.075, -0.062, -0.17], [0.056, 0.118, 0.085], 0.0036);
  for (const s of [-1, 1]) { const g = new T.BufferGeometry(), flip = (l) => l.map((v, i) => (i % 3 ? v : v * s)); g.setAttribute('position', new T.Float32BufferAttribute(flip(p), 3)); g.setAttribute('normal', new T.Float32BufferAttribute(flip(no), 3)); g.setIndex(s > 0 ? ix : ix.map((v, i) => ix[i % 3 ? (i % 3 === 1 ? i + 1 : i - 1) : i])); g.computeBoundingBox(); g.computeBoundingSphere(); MADE.set(`${c} ${s}`, g); }
  return MADE.get(key);
}

/**
 * A carved hand: a palm, three stout fingers, a thumb. What it holds runs along its y and through its middle; the wrist is
 * behind, at −z; the thumb is up at +y. The knuckles are on the outside (side·x), the palm looks at the other hand, as in
 * life. curl(0) is flat, curl(1) closed round a bar.
 */
export function hand(skin, side, to) {
  const g = G([0, 0, 0], to), m = new T.Mesh(new T.BufferGeometry(), skin); g.userData.live = m.userData.live = m.userData.flesh = true; m.castShadow = m.receiveShadow = true; g.add(m);
  // bones: not seen, but `check` measures the fingers by them
  const bone = (L, r) => { const b = new T.Mesh(new T.CapsuleGeometry(r, L, 2, 6).translate(0, L / 2, 0), skin); b.visible = false; b.userData.live = true; g.add(b); return b; }, rest = bones(1).map((p, i) => p.slice(1).map((q, n) => bone(q.distanceTo(p[n]), i < 3 ? 0.0165 : 0.017)));
  g.userData.curl = (c) => { m.geometry = skinOf(c, side); bones(clamp(c)).forEach((p, i) => p.slice(1).forEach((q, n) => { const a = p[n].clone(), b = q.clone(); a.x *= side; b.x *= side; rest[i][n].position.copy(a); rest[i][n].quaternion.setFromUnitVectors(UP, b.sub(a).normalize()); })); };
  g.userData.curl(1); return g;
}

/**
 * A sleeve or a trouser leg: one tube over both bones, `upper` and `lower` long, that goes round the joint in a curve of
 * `soft`. bend(a, joint, c, out) lays it; `out` is where the joint points to.
 */
export function sleeve(upper, lower, r, mat, to, { wool, soft = 0.1 } = {}) {
  const g = G([0, 0, 0], to), L = upper + lower; g.userData.live = true; rope([[0, 0, 0], [0, L / 3, 0], [0, L * 2 / 3, 0], [0, L, 0]], (u) => r(u * L), mat, g, { seg: 40, around: 24 }); if (wool) fuzz(g, wool, g); bake(g);
  for (const m of g.children) { m.userData.flesh = m.userData.live = true; m.frustumCulled = false; }
  const parts = g.children.map((m) => (m.isInstancedMesh ? { m, to: m.instanceMatrix, was: m.instanceMatrix.array.slice(), wool: true } : { m, to: m.geometry.attributes.position, no: m.geometry.attributes.normal, was: m.geometry.attributes.position.array.slice(), wasNo: m.geometry.attributes.normal.array.slice() }));
  const c = Math.min(soft, 0.8 * upper, 0.8 * lower), N = 96, y0 = -0.09, span = L + 0.18, P = new Float32Array((N + 1) * 9), p = V(), t = V(), n = V(), b = V(), d0 = V(), d1 = V(), v = V(); let last = '';
  g.userData.bend = (a, j, e, out) => {
    const key = [a, j, e, out].map((q) => `${q.x.toFixed(5)},${q.y.toFixed(5)},${q.z.toFixed(5)}`).join(); if (key === last) return; last = key;
    d0.subVectors(j, a).normalize(); d1.subVectors(e, j).normalize(); b.crossVectors(v.subVectors(e, a), out); if (b.lengthSq() < 1e-9) b.crossVectors(d0, Math.abs(d0.y) < 0.9 ? UP : V(1, 0, 0)); b.normalize();
    // where each height of the straight tube goes, and how it is turned there
    for (let i = 0; i <= N; i++) { const y = y0 + (span * i) / N, u = (y - upper + c) / (2 * c); if (u <= 0) { p.copy(a).addScaledVector(d0, y); t.copy(d0); } else if (u >= 1) { p.copy(j).addScaledVector(d1, y - upper); t.copy(d1); } else { p.copy(j).addScaledVector(d0, -c * (1 - u) ** 2).addScaledVector(d1, c * u * u); t.copy(d0).multiplyScalar(1 - u).addScaledVector(d1, u).normalize(); } n.crossVectors(t, b).normalize(); P.set([p.x, p.y, p.z, n.x, n.y, n.z, t.x, t.y, t.z], i * 9); }
    const put = (y) => { const k = Math.min(N - 1e-4, Math.max(0, ((y - y0) / span) * N)), i = k | 0, f = k - i, o = i * 9; const at = (q) => P[o + q] + (P[o + q + 9] - P[o + q]) * f; p.set(at(0), at(1), at(2)); n.set(at(3), at(4), at(5)); t.set(at(6), at(7), at(8)); };
    const turn = (A, W, i) => { const x = W[i], y = W[i + 1], z = W[i + 2]; A[i] = n.x * x + t.x * y + b.x * z; A[i + 1] = n.y * x + t.y * y + b.y * z; A[i + 2] = n.z * x + t.z * y + b.z * z; };
    for (const q of parts) { const A = q.to.array, W = q.was;
      if (q.wool) { for (let i = 0; i < W.length; i += 16) { put(W[i + 13]); turn(A, W, i); turn(A, W, i + 4); turn(A, W, i + 8); const x = W[i + 12], z = W[i + 14]; A[i + 12] = p.x + n.x * x + b.x * z; A[i + 13] = p.y + n.y * x + b.y * z; A[i + 14] = p.z + n.z * x + b.z * z; } q.m.boundingBox = q.m.boundingSphere = null; }
      else { const M = q.no.array; for (let i = 0; i < W.length; i += 3) { put(W[i + 1]); turn(M, q.wasNo, i); const x = W[i], z = W[i + 2]; A[i] = p.x + n.x * x + b.x * z; A[i + 1] = p.y + n.y * x + b.y * z; A[i + 2] = p.z + n.z * x + b.z * z; } q.no.needsUpdate = true; q.m.geometry.boundingBox = q.m.geometry.boundingSphere = null; }
      q.to.needsUpdate = true; }
  };
  return g;
}
