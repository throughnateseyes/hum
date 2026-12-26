/** The two people and the dog of the felt village. `person` and `dog` give back their parts, to be moved. */
import { T, V, col, rnd, rr, noise, stuff, felt, wood, lit, mesh, ball, box, curve, rope, hairs, hairMat, fuzz, knit, bake, smooth } from 'hum-world';
import { C, G, skin, face, lathe, BEAT, ground } from './world.js';
const COLS = ['#efb23f', '#f3e6cf', '#efb23f', '#d9553a'];
export const band = (c, out, w) => (u, v) => { const p = c.getPointAt(v), t = c.getTangentAt(v), n = out(p, t).normalize(), side = V().crossVectors(t, n).normalize(); return { p: p.addScaledVector(side, (u - 0.5) * w).addScaledVector(n, -Math.pow((u - 0.5) * 2, 2) * 0.02), n, t }; };
/** somebody who looks along +z. arms: {l, r}: points from the shoulder on, or nothing for arms that hang. */
export function person(who, at, o = {}) {
  const he = who === 'he', g = G(at, o.to); g.scale.setScalar(o.scale ?? 1.3); const body = G([0, 0, 0], g), cloth = G([0, 0, 0], body), feet = G([0, 0, 0], g), p = { g, body, feet };
  const main = felt(he ? '#3f7a5a' : '#c63a2e'), cream = felt('#f3e6cf'), white = felt('#f4f0ea'), D = o.wool ?? 1, sit = o.sit;
  if (he) {
    const navy = felt('#34425e'), shoe = felt('#a2563c');
    for (const s of [-1, 1]) if (sit) { rope([[s * 0.09, 0.45, 0.06], [s * 0.1, 0.46, 0.3], [s * 0.1, 0.4, 0.42], [s * 0.1, 0.1, 0.44]], 0.085, navy, feet); ball(0.1, shoe, [s * 0.1, 0.06, 0.5], feet, [0.95, 0.62, 1.45]); } else { rope([[s * 0.1, 0.06, 0], [s * 0.09, 0.3, 0], [s * 0.07, 0.5, 0]], 0.088, navy, feet); ball(0.1, shoe, [s * 0.105, 0.055, 0.04], feet, [0.95, 0.62, 1.45]); }
    lathe([[0.02, 0.36], [0.2, 0.37], [0.245, 0.44], [0.235, 0.7], [0.215, 0.92], [0.16, 1.07], [0.05, 1.13], [0, 1.14]], main, [0, 0, 0], cloth, [1, 1, 0.94]);
  } else {
    for (const s of [-1, 1]) if (sit) { rope([[s * 0.1, 0.32, 0.2], [s * 0.1, 0.33, 0.36], [s * 0.1, 0.12, 0.42]], 0.07, felt('#f3e6cf'), feet); ball(0.095, felt('#4a332c'), [s * 0.1, 0.06, 0.47], feet, [0.95, 0.68, 1.4]); } else ball(0.095, felt('#4a332c'), [s * 0.115, 0.055, 0.05], feet, [0.95, 0.68, 1.4]);
    const y = sit ? 0.24 : 0; lathe([[0.02, 0.1], [0.3, 0.1], [0.335, 0.16], [0.32, 0.36], [0.265, 0.6], [0.19, 0.78], [0.08, 0.86], [0, 0.87]], main, [0, y, 0], cloth, [1, 1, 0.95]);
    lathe([[0.27, 0.075], [0.335, 0.075], [0.365, 0.13], [0.335, 0.19], [0.27, 0.19]], cream, [0, y, 0], cloth, [1, 1, 0.95]);
  }
  const lift = !he && sit ? 0.24 : 0, sh = he ? [0.19, 0.99, 0.02] : [0.17, 0.72 + lift, 0.02], arms = { l: he ? [[0.1, -0.18, 0.04], [0.11, -0.4, 0.1]] : [[0.13, -0.13, 0.06], [0.17, -0.28, 0.14]], ...o.arms }; arms.r ??= arms.l;
  for (const [k, s] of [['l', -1], ['r', 1]]) { const a = G([s * sh[0], sh[1], sh[2]], body), q = arms[k].map(([x, y, z]) => [s * x, y, z]), e = q.at(-1); rope([[0, 0, 0], ...q], (u) => 0.08 - 0.014 * u, main, a, { seg: 30 }); ball(he ? 0.07 : 0.085, he ? skin('#f6c8a8') : cream, [e[0], e[1], e[2]], a, [0.95, 0.95, 0.95]).userData.bald = he; fuzz(a, { per: 16000 * D, len: 0.024, w: 0.0016 }, a); a.userData.live = true; bake(a); p[k] = a; p['hand' + k] = V(...e); }
  fuzz(cloth, { per: 16000 * D, len: 0.024, w: 0.0016 }, body); fuzz(feet, { per: 12000 * D, len: 0.024, w: 0.0016 }, feet);
  const h = G(he ? [0, 1.36, 0.03] : [0, 1.02 + lift, 0.03], body); h.userData.live = true; p.head = h; h.updateWorldMatrix(true, true);
  if (he) {
    const r = 0.215; ball(r, skin('#f7c9a9'), [0, 0, 0], h, [0.96, 1.04, 0.98]); face(r, h, { nose: 0.055, noseCol: '#dd7f63', mouth: false });
    const st = G([0, 0, 0], h); for (const s of [-1, 1]) { const m = ball(0.062, white, [s * 0.056, -0.078, r * 0.98], st, [1.25, 0.6, 0.6]); m.rotation.z = -s * 0.35; ball(0.034, white, [s * 0.088, 0.105, r * 0.9], st, [1.35, 0.5, 0.6]); ball(0.05, white, [s * r * 0.92, -0.03, -0.02], st, [0.6, 1.3, 1.1]); ball(0.05, skin('#e4a07d'), [s * r * 0.98, -0.02, 0.035], h, [0.5, 1, 0.8]); }
    fuzz(st, { per: 40000 * D, len: 0.036, w: 0.0016, wild: 0.9, light: 0.6 }, h);
  } else {
    const r = 0.205; ball(r, skin('#fbd3b8'), [0, 0, 0], h, [1, 0.96, 0.98]); face(r, h, { nose: 0.042 });
    const w = G([0, 0, 0], h); const m = mesh(new T.SphereGeometry(r * 1.1, 40, 30, 0, 6.2832, 0, Math.PI * 0.62), white, [0, 0.012, -0.024], w); m.rotation.x = -0.86; m.material.side = T.DoubleSide; ball(0.095, white, [0.03, 0.16, -0.2], w);
    if (!o.hat) { for (const s of [-1, 1]) ball(0.062, felt('#e8a23a'), [s * 0.2, 0, 0], w, [0.6, 1, 1]); rope([[-0.215, 0.03, 0], [-0.17, 0.19, 0], [0, 0.262, 0], [0.17, 0.19, 0], [0.215, 0.03, 0]], 0.012, felt('#e8a23a'), w); }
    fuzz(w, { per: 24000 * D, len: 0.045, w: 0.0017, wild: 1.1, light: 0.5 }, h);
  }
  bake(h);
  if (he || o.hat) p.hat = cap(he ? '#c8452f' : '#e8a23a', h);
  if (o.scarf !== false) {
    const y = (he ? 1.1 : 0.83) + lift, R = he ? 0.17 : 0.19, ring = curve(Array.from({ length: 10 }, (_, i) => { const a = i / 10 * 6.2832; return [Math.cos(a) * R, y + 0.02 * Math.sin(a * 2), Math.sin(a) * R + 0.01]; }), true);
    knit(band(ring, (q) => V(q.x, 0.05, q.z), 0.13), 6, 40, 0.031, (u, v) => COLS[Math.floor(v * 12) % 4], body);
    if (o.tail !== false) { const t = G([he ? 0.09 : -0.09, y - 0.02, R + 0.03], body); p.tail = t; const c = curve([[0, 0, 0], [0, -0.15, 0.05], [0.005, -0.3, 0.055], [0.01, -0.44, 0.04]]); knit(band(c, () => V(0, 0.1, 1), 0.12), 6, 22, 0.027, (u, v) => COLS[Math.floor(v * 6) % 4], t); }
  }
  g.traverse((q) => { if (q.isInstancedMesh) q.frustumCulled = false; });
  return p;
}
export function cap(c, to, r = 0.215) {
  const hat = G([0, 0, 0], to); hat.rotation.x = -0.24;
  const at = (lo, hi, k) => (u, v) => { const a = u * 6.2832, b = lo + (hi - lo) * v, R = r * k, n = V(Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)); return { p: V(n.x * R, 0.035 + n.y * R * 1.16, n.z * R - 0.012), n, t: V(-Math.cos(a) * Math.sin(b), Math.cos(b), -Math.sin(a) * Math.sin(b)).normalize(), s: Math.max(0.34, Math.cos(b)) }; };
  knit(at(0.42, 1.5, 1.05), 34, 13, 0.043, (u, v) => (v > 0.2 && v < 0.36 ? '#f1e4cc' : c), hat); { const m = ball(r, felt(c), [0, 0.035, -0.012], hat, [1, 1.16, 1]); m.geometry = new T.SphereGeometry(r, 40, 20, 0, 6.2832, 0, Math.PI / 2 - 0.4); }
  knit((u, v) => { const a = u * 6.2832, b = 0.24 + 0.2 * v, n = V(Math.cos(a), 0.15, Math.sin(a)).normalize(); return { p: V(Math.cos(a) * r * 1.12, 0.035 + Math.sin(b) * r * 1.16, Math.sin(a) * r * 1.12 - 0.012), n, t: V(0, 1, 0), s: 1 }; }, 36, 3, 0.045, () => '#f1e4cc', hat);
  const pm = []; for (let i = 0; i < 2600; i++) pm.push({ p: V(0, 0.325, -0.012), d: V(rr(-1, 1), rr(-1, 1), rr(-1, 1)).normalize(), l: rr(0.07, 0.092), w: 0.007, c: col('#f6ecd9').multiplyScalar(rr(0.8, 1.1)) }); hairs(pm, hat, hairMat('#fff', 0.8), true); return hat;
}
/** the dog. pose: 'sit' or 'stand'. It looks along +z */
export function dog(at, o = {}) {
  const d = G(at, o.to), D = o.wool ?? 1; d.scale.setScalar(o.scale ?? 1.15); const b = G([0, 0, 0], d), cr = felt('#efe0c4'), br = felt('#a9683b'), up = o.pose === 'stand', p = { g: d, legs: [] };
  if (up) { ball(0.15, cr, [0, 0.26, -0.12], b, [0.9, 0.9, 1.45]); ball(0.12, br, [0.03, 0.29, -0.2], b, [0.85, 0.85, 1]); for (const [x, z] of [[-1, 0.02], [1, 0.02], [-1, -0.26], [1, -0.26]]) { const l = G([x * 0.075, 0.2, z], d); rope([[0, 0, 0], [0, -0.09, 0], [0, -0.165, 0.01]], 0.042, cr, l, { seg: 12 }); ball(0.046, cr, [0, -0.165, 0.025], l, [0.9, 0.7, 1.3]); fuzz(l, { per: 30000 * D, len: 0.035, w: 0.0018, down: 0.7 }, l); l.userData.live = true; bake(l); p.legs.push(l); } }
  else { ball(0.17, cr, [0, 0.17, -0.06], b, [0.92, 1.05, 1]); ball(0.13, cr, [0, 0.27, 0.02], b, [0.9, 1.15, 0.85]); for (const s of [-1, 1]) { rope([[s * 0.075, 0.24, 0.07], [s * 0.08, 0.1, 0.1], [s * 0.08, 0.035, 0.12]], 0.04, cr, b, { seg: 20 }); ball(0.048, cr, [s * 0.08, 0.035, 0.145], b, [0.9, 0.7, 1.3]); ball(0.085, br, [s * 0.13, 0.09, -0.03], b, [0.6, 0.95, 1.2]); } }
  const tl = G(up ? [0, 0.32, -0.3] : [0, 0.12, -0.19], d); tl.userData.live = true; rope([[0, 0, 0], [0.0, 0.08, -0.09], [0.0, 0.2, -0.08]], (u) => 0.04 - 0.012 * u, br, tl, { seg: 20 });
  const h = G(up ? [0, 0.42, 0.12] : [0, 0.455, 0.05], d), hw = G([0, 0, 0], h); h.userData.live = true;
  ball(0.132, cr, [0, 0, 0], hw, [1.05, 0.95, 0.95]); ball(0.075, cr, [0, -0.045, 0.115], hw, [1.05, 0.8, 1]); ball(0.066, br, [0.062, 0.035, 0.072], hw, [0.95, 1.05, 0.8]); for (const s of [-1, 1]) { const e = ball(0.062, br, [s * 0.128, 0.03, -0.01], hw, [0.5, 1.35, 0.95]); e.rotation.z = s * 0.38; ball(0.0195, stuff({ color: '#17100e', roughness: 0.08, clearcoat: 1 }), [s * 0.052, 0.03, 0.137], h); }
  ball(0.026, stuff({ color: '#1c1312', roughness: 0.25, clearcoat: 0.6 }), [0, -0.015, 0.194], h, [1.2, 0.85, 0.8]);
  fuzz(b, { per: 32000 * D, len: 0.045, w: 0.0019, wild: 0.8, down: 0.7, light: 0.35 }, b); fuzz(tl, { per: 32000 * D, len: 0.045, w: 0.0019, down: 0.7, light: 0.35 }, tl); fuzz(hw, { per: 32000 * D, len: 0.032, w: 0.0018, wild: 0.7, down: 0.4, light: 0.35 }, h);
  const Y = up ? 0.0 : 0, c = curve([[-0.13, 0.31 + Y, 0.02], [-0.07, 0.275 + Y, 0.13], [0.07, 0.275 + Y, 0.13], [0.13, 0.31 + Y, 0.02], [0.06, 0.34 + Y, -0.1], [-0.06, 0.34 + Y, -0.1]], true); knit((u, v) => { const q = c.getPointAt(v), n = V(q.x, 0.05, q.z).normalize(); return { p: q.clone().add(V(0, (u - 0.5) * 0.045, 0)).addScaledVector(n, 0.03), n, t: c.getTangentAt(v) }; }, 2, 38, 0.03, () => '#c8392d', d);
  bake(h); bake(tl); bake(d); p.head = h; p.tail = tl; p.scale = d.scale.x; return p;
}
/** walking: a hop for every beat, the head a little late */
export function step(p, t, k = 1, lean = 0) { const ph = Math.PI * t / BEAT, up = Math.abs(Math.sin(ph)); p.body.position.y = 0.045 * up * k; p.body.rotation.set(lean, 0, 0.07 * k * Math.sin(ph)); p.feet.rotation.x = 0.22 * k * Math.sin(ph); p.feet.position.y = 0.02 * up * k; p.head.rotation.z = -0.08 * k * Math.sin(ph - 0.5); if (p.l) { p.l.rotation.x = 0.35 * k * Math.sin(ph); p.r.rotation.x = -0.35 * k * Math.sin(ph); } if (p.tail) p.tail.rotation.set(-0.12 * up * k, 0, 0.16 * k * Math.sin(ph - 0.8)); }
export function trot(d, t, k = 1) { const ph = 2 * Math.PI * t / BEAT; d.legs.forEach((l, i) => { l.rotation.x = 0.6 * k * Math.sin(ph + (i === 0 || i === 3 ? 0 : Math.PI)); }); d.g.position.y += 0.03 * k * Math.abs(Math.sin(ph)); d.head.rotation.x = 0.06 * Math.sin(ph); d.tail.rotation.z = 0.5 * Math.sin(ph * 1.5); }
export const sway = (p, t, k = 1, o = 0) => { const ph = Math.PI * t / (2 * BEAT) + o; p.body.rotation.z = 0.035 * k * Math.sin(ph); p.head.rotation.z = -0.06 * k * Math.sin(ph - 0.6); p.body.position.y = 0.008 * k * Math.sin(2 * ph); };
