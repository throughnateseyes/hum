/**
 * Solid things, measured: how near a limb is to the real triangles of a mesh, what a line meets first, whether a point is
 * inside. Each mesh's triangles are kept once in a tree, in the world as they stood then; a thing that has moved since is
 * asked in the place where it stood.
 */
import { T, V } from './kit.js';
// (all in one closure: a name out here that a film uses too would be renamed in the film when they are bundled, and its shots, whose sign is their text, filmed again)
export const solidWorld = (() => {
const LEAF = 6;

/** the triangles of a geometry, moved by m, in a tree of boxes */
function plant(geo, m) {
  const p = geo.attributes.position, ix = geo.index, n = Math.floor((ix ? ix.count : p.count) / 3), xyz = new Float32Array(n * 9), mid = new Float32Array(n * 3), v = V();
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) { v.fromBufferAttribute(p, ix ? ix.getX(i * 3 + k) : i * 3 + k).applyMatrix4(m); xyz[i * 9 + k * 3] = v.x; xyz[i * 9 + k * 3 + 1] = v.y; xyz[i * 9 + k * 3 + 2] = v.z; }
    for (let a = 0; a < 3; a++) mid[i * 3 + a] = (xyz[i * 9 + a] + xyz[i * 9 + 3 + a] + xyz[i * 9 + 6 + a]) / 3;
  }
  const order = new Uint32Array(n).map((_, i) => i), box = [], kid = [], from = [], many = [];
  const grow = (lo, hi) => {
    const id = kid.length; let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9; const c0 = [1e9, 1e9, 1e9], c1 = [-1e9, -1e9, -1e9];
    for (let i = lo; i < hi; i++) { const o = order[i] * 9; for (let k = 0; k < 9; k += 3) { const x = xyz[o + k], y = xyz[o + k + 1], z = xyz[o + k + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; } for (let a = 0; a < 3; a++) { const c = mid[order[i] * 3 + a]; if (c < c0[a]) c0[a] = c; if (c > c1[a]) c1[a] = c; } }
    box.push(x0, y0, z0, x1, y1, z1); kid.push(0); from.push(lo); many.push(hi - lo);
    if (hi - lo <= LEAF) return id;
    const d = [0, 1, 2].map((a) => c1[a] - c0[a]), a = d[0] > d[1] ? (d[0] > d[2] ? 0 : 2) : d[1] > d[2] ? 1 : 2; if (d[a] < 1e-9) return id;
    const cut = (c0[a] + c1[a]) / 2; let i = lo, j = hi - 1; while (i <= j) { if (mid[order[i] * 3 + a] < cut) i++; else { const q = order[i]; order[i] = order[j]; order[j--] = q; } }
    if (i === lo || i === hi) return id;
    many[id] = 0; grow(lo, i); kid[id] = grow(i, hi); return id;
  };
  if (n) grow(0, n);
  return { n, xyz, order, box: Float32Array.from(box), kid: Uint32Array.from(kid), from: Uint32Array.from(from), many: Uint32Array.from(many) };
}

const cut01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const R = { d: 0, s: 0, x: 0, y: 0, z: 0 }; // the last answer of segTri: distance², how far along the line, the point on the triangle
function keep(d, s, x, y, z) { if (d < R.d) { R.d = d; R.s = s; R.x = x; R.y = y; R.z = z; } }
/** the nearest point of a triangle to a point */
function ptTri(s, px, py, pz, q, o) {
  const ax = q[o], ay = q[o + 1], az = q[o + 2], bx = q[o + 3] - ax, by = q[o + 4] - ay, bz = q[o + 5] - az, cx = q[o + 6] - ax, cy = q[o + 7] - ay, cz = q[o + 8] - az, dx = px - ax, dy = py - ay, dz = pz - az;
  const bb = bx * bx + by * by + bz * bz, bc = bx * cx + by * cy + bz * cz, cc = cx * cx + cy * cy + cz * cz, db = dx * bx + dy * by + dz * bz, dc = dx * cx + dy * cy + dz * cz, det = bb * cc - bc * bc; if (det < 1e-18) return;
  const u = (cc * db - bc * dc) / det, v = (bb * dc - bc * db) / det; if (u < 0 || v < 0 || u + v > 1) return; // (else the edges have it)
  const x = ax + u * bx + v * cx, y = ay + u * by + v * cy, z = az + u * bz + v * cz; keep((px - x) ** 2 + (py - y) ** 2 + (pz - z) ** 2, s, x, y, z);
}
/** from the line a → a + d to a triangle */
function segTri(ax, ay, az, dx, dy, dz, q, o) {
  const x0 = q[o], y0 = q[o + 1], z0 = q[o + 2], ux = q[o + 3] - x0, uy = q[o + 4] - y0, uz = q[o + 5] - z0, wx = q[o + 6] - x0, wy = q[o + 7] - y0, wz = q[o + 8] - z0;
  const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, nd = nx * dx + ny * dy + nz * dz;
  if (Math.abs(nd) > 1e-14) {
    const s = (nx * (x0 - ax) + ny * (y0 - ay) + nz * (z0 - az)) / nd;
    if (s >= 0 && s <= 1) {
      const px = ax + dx * s - x0, py = ay + dy * s - y0, pz = az + dz * s - z0, nn = nx * nx + ny * ny + nz * nz, u = ((py * wz - pz * wy) * nx + (pz * wx - px * wz) * ny + (px * wy - py * wx) * nz) / nn, v = ((uy * pz - uz * py) * nx + (uz * px - ux * pz) * ny + (ux * py - uy * px) * nz) / nn;
      if (u >= 0 && v >= 0 && u + v <= 1) return keep(0, s, px + x0, py + y0, pz + z0);
    }
  }
  ptTri(0, ax, ay, az, q, o); ptTri(1, ax + dx, ay + dy, az + dz, q, o);
  const dd = dx * dx + dy * dy + dz * dz;
  for (let e = 0; e < 3; e++) {
    const i = o + e * 3, j = o + ((e + 1) % 3) * 3, ex = q[j] - q[i], ey = q[j + 1] - q[i + 1], ez = q[j + 2] - q[i + 2], rx = ax - q[i], ry = ay - q[i + 1], rz = az - q[i + 2], ee = ex * ex + ey * ey + ez * ez, f = ex * rx + ey * ry + ez * rz; if (ee < 1e-16) continue;
    let s = 0, t; if (dd < 1e-16) t = cut01(f / ee); else { const c = dx * rx + dy * ry + dz * rz, b = dx * ex + dy * ey + dz * ez, den = dd * ee - b * b; s = den > 1e-16 ? cut01((b * f - c * ee) / den) : 0; t = (b * s + f) / ee; if (t < 0) { t = 0; s = cut01(-c / dd); } else if (t > 1) { t = 1; s = cut01((b - c) / dd); } }
    const x = q[i] + ex * t, y = q[i + 1] + ey * t, z = q[i + 2] + ez * t; keep((ax + dx * s - x) ** 2 + (ay + dy * s - y) ** 2 + (az + dz * s - z) ** 2, s, x, y, z);
  }
}
const TODO = new Uint32Array(256);

/** a mesh that can be asked */
class Solid {
  constructor(m) { this.m = m; this.g = null; this.box = new T.Box3(); this.to = new T.Matrix4(); this.back = new T.Matrix4(); this.a = V(); this.b = V(); }
  /** where it stands now: its box in the world. The tree is grown when something comes near for the first time */
  now() { const g = this.m.geometry; if (!g.boundingBox) g.computeBoundingBox(); this.box.copy(g.boundingBox).applyMatrix4(this.m.matrixWorld); this.fresh = false; return this; }
  tree() {
    if (this.fresh) return this.t; const g = this.m.geometry, p = g.attributes.position, M = this.m.matrixWorld; this.fresh = true;
    if (this.t && this.g === g && this.v === p.version) {
      this.to.copy(this.at).multiply(this.back.copy(M).invert()); this.back.copy(this.to).invert(); const e = this.to.elements, l = [0, 4, 8].map((i) => Math.hypot(e[i], e[i + 1], e[i + 2]));
      // (turned and moved is fine; made larger or squeezed, it is measured anew)
      if (l.every((x) => Math.abs(x - 1) < 0.02)) { this.same = Math.abs(e[12]) + Math.abs(e[13]) + Math.abs(e[14]) < 1e-7 && l.every((x, i) => Math.abs(e[i * 5] - 1) < 1e-7); return this.t; }
    }
    this.t = plant(g, M); this.at = M.clone(); this.g = g; this.v = p.version; this.to.identity(); this.back.identity(); this.same = true; return this.t;
  }
  /** the nearest of its triangles to the line a–b, if nearer than `most`: { d, s: how far along the line, p, n: which triangle } */
  near(a, b, most) {
    const t = this.tree(); if (!t.n) return null; const A = this.a.copy(a), B = this.b.copy(b); if (!this.same) { A.applyMatrix4(this.to); B.applyMatrix4(this.to); }
    const x0 = Math.min(A.x, B.x), x1 = Math.max(A.x, B.x), y0 = Math.min(A.y, B.y), y1 = Math.max(A.y, B.y), z0 = Math.min(A.z, B.z), z1 = Math.max(A.z, B.z), dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z, q = t.box; let k = 0, best = -1; TODO[k++] = 0; R.d = most * most;
    while (k) {
      const i = TODO[--k], j = i * 6, ex = Math.max(0, q[j] - x1, x0 - q[j + 3]), ey = Math.max(0, q[j + 1] - y1, y0 - q[j + 4]), ez = Math.max(0, q[j + 2] - z1, z0 - q[j + 5]); if (ex * ex + ey * ey + ez * ez >= R.d) continue;
      if (t.many[i]) { for (let u = t.from[i], e = u + t.many[i]; u < e; u++) { const was = R.d; segTri(A.x, A.y, A.z, dx, dy, dz, t.xyz, t.order[u] * 9); if (R.d < was) best = t.order[u]; } if (R.d === 0) break; } else { TODO[k++] = i + 1; TODO[k++] = t.kid[i]; }
    }
    if (best < 0) return null; const p = V(R.x, R.y, R.z); if (!this.same) p.applyMatrix4(this.back); return { d: Math.sqrt(R.d), s: R.s, p, n: best, of: this };
  }
  /** what a line meets first (hit), or, with `count`, how many times more it comes out than it goes in */
  ray(o, d, far, count) {
    const t = this.tree(); if (!t.n) return count ? 0 : null; const O = this.a.copy(o), D = this.b.copy(d); if (!this.same) { O.applyMatrix4(this.to); D.transformDirection(this.to); }
    const ix = 1 / (D.x || 1e-12), iy = 1 / (D.y || 1e-12), iz = 1 / (D.z || 1e-12), q = t.box, w = t.xyz; let k = 0, sum = 0, n = -1; TODO[k++] = 0;
    while (k) {
      const i = TODO[--k], j = i * 6, ax = (q[j] - O.x) * ix, bx = (q[j + 3] - O.x) * ix, ay = (q[j + 1] - O.y) * iy, by = (q[j + 4] - O.y) * iy, az = (q[j + 2] - O.z) * iz, bz = (q[j + 5] - O.z) * iz, lo = Math.max(Math.min(ax, bx), Math.min(ay, by), Math.min(az, bz), 0), hi = Math.min(Math.max(ax, bx), Math.max(ay, by), Math.max(az, bz), far); if (lo > hi) continue;
      if (!t.many[i]) { TODO[k++] = i + 1; TODO[k++] = t.kid[i]; continue; }
      for (let u = t.from[i], e = u + t.many[i]; u < e; u++) {
        const c = t.order[u] * 9, e1x = w[c + 3] - w[c], e1y = w[c + 4] - w[c + 1], e1z = w[c + 5] - w[c + 2], e2x = w[c + 6] - w[c], e2y = w[c + 7] - w[c + 1], e2z = w[c + 8] - w[c + 2], px = D.y * e2z - D.z * e2y, py = D.z * e2x - D.x * e2z, pz = D.x * e2y - D.y * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-14) continue;
        const f = 1 / det, tx = O.x - w[c], ty = O.y - w[c + 1], tz = O.z - w[c + 2], a = (tx * px + ty * py + tz * pz) * f; if (a < 0 || a > 1) continue; const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, b = (D.x * qx + D.y * qy + D.z * qz) * f; if (b < 0 || a + b > 1) continue; const l = (e2x * qx + e2y * qy + e2z * qz) * f; if (l <= 1e-6 || l > far) continue;
        if (count) sum += det < 0 ? 1 : -1; else { far = l; n = t.order[u]; }
      }
    }
    return count ? sum : n < 0 ? null : { d: far, n, of: this };
  }
  /** is this point inside it? (A sheet has no inside: every way out must come out) */
  holds(p) { return this.m.material.side !== T.BackSide && this.box.containsPoint(p) && WAYS.every((d) => this.ray(p, d, 1e4, true) > 0); }
}
const WAYS = [V(0.13, 0.98, 0.17), V(-0.21, -0.95, 0.12), V(0.97, 0.11, -0.2), V(-0.96, 0.19, 0.16), V(0.09, 0.16, 0.98), V(0.15, -0.12, -0.97)].map((d) => d.normalize());
/** between two lines: { d, s, u } how near they come, and where on each */
function between(a, b, c, e) {
  const d1 = V().subVectors(b, a), d2 = V().subVectors(e, c), r = V().subVectors(a, c), A = d1.lengthSq() || 1e-12, E = d2.lengthSq() || 1e-12, f = d2.dot(r), k = d1.dot(r), B = d1.dot(d2), den = A * E - B * B;
  let s = den > 1e-12 ? cut01((B * f - k * E) / den) : 0, u = (B * s + f) / E; if (u < 0) { u = 0; s = cut01(-k / A); } else if (u > 1) { u = 1; s = cut01((B - k) / A); }
  return { d: a.clone().addScaledVector(d1, s).distanceTo(c.clone().addScaledVector(d2, u)), s, u };
}
return { Solid, between };
})();
