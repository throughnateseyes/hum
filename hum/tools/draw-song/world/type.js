import { T, V, col, rnd, rr, noise, stuff, felt, wood, lit, mesh, ball, box, rope, bake, smooth } from './kit.js';
import { letter, walk, setLine } from './letters.js';
import { LINES } from 'the-song';
import { C, G } from './stage.js';
/** words a to b of a line: how they are written, and when each is sung */
export const row = (line, a = 0, b = 99) => { if (!LINES[line]) throw new Error(`There is no line ${line}.`); const w = LINES[line].slice(a, b + 1); if (!w.length) throw new Error(`Line ${line} has only ${LINES[line].length} words: none from ${a}.`); C?.lines.add(Number(line)); return { line, first: a, text: w.map((q) => q[0]).join(' '), at: w.map((q) => q[1]), end: w.map((q) => q[2]) }; };
export const width = (text, gap, space) => setLine(text, gap, space).w;
/** the letters of a row as things: each its own group, stood on y, the row's middle at x. layers(n): [[r, material, dz, flat]…], all in ems */
export function cut(R, { em, x = 0, y = 0, z = 0, layers, gap = 0.42, space = 0.95, to, slant = 0, seg = 1.4, thick, cast = true }) {
  const L0 = setLine(R.text, gap, space), out = [], hold = G([x, y, z], to); let last = -1, nth = 0;
  for (const [c, lx, n] of L0.at) {
    nth = n === last ? nth + 1 : 0; last = n; const L = letter(c), g = G([(lx + L.w / 2 - L0.w / 2) * em, 0, 0], hold), P = ([a, b]) => [(a - L.w / 2 + slant * (b - 0.5)) * em, b * em];
    const s = L.s.map((q) => ({ ...q, q: q.p.map(P) }));
    for (const [r0, mat, dz = 0, fz = 1] of layers(n, nth)) for (const q of s) { const r = r0 * em, h = G([0, 0, dz * em], g); h.scale.z = fz; if (q.dot) { ball(r * 1.15, mat, [q.q[0][0], q.q[0][1], 0], h); continue; } const e = walk(q.q, 0.12 * em, q.c), cc = new T.CatmullRomCurve3(e.map((p) => V(p[0], p[1], 0)), !!q.c, 'centripetal'); rope(cc, thick ? (u) => r * thick(u, lx + n) : r, mat, h, { seg: Math.max(10, Math.round(e.length * seg)), around: 12, closed: q.c }); }
    g.userData.live = true; bake(g); if (!cast) g.traverse((m) => { m.castShadow = false; });
    out.push({ g, c, n, nth, at: R.at[n], end: R.end[n], x: g.position.x, w: L.w * em, s, em });
  }
  // (so that `draw world check` can say whether every word is in the picture while it is sung)
  for (let n = 0; n < R.at.length; n++) C.words.push({ line: R.line, n: (R.first ?? 0) + n, at: R.at[n], end: R.end[n], em, l: out.filter((q) => q.n === n).map((q) => q.g) });
  return { hold, l: out, w: L0.w * em, em, n: R.at.length };
}
/** a light for every word of a row */
export function shine(W, c, k, z = 0.3) { for (let n = 0; n < W.n; n++) { const l = W.l.filter((q) => q.n === n), p = V(); C.bulbs.push({ word: true, p, c, k: 0, live: (t) => { p.set((l[0].x + l.at(-1).x) / 2, W.em * 0.6, z); W.hold.updateWorldMatrix(true, false); W.hold.localToWorld(p); return k(t, l[0].at, n, l.length); } }); } }
export const lamp = (t, at) => (t < at - 0.02 ? 0 : (1 + 1.3 * Math.exp(-(t - at + 0.02) * 9)) * Math.min(1, (t - at + 0.02) / 0.04));
/** soft, lumpy letters: of snow, dough, clay, foam, whatever `o.mat` is */
export const lumpy = (R, o) => cut(R, { layers: () => [[o.r ?? 0.17, o.mat, 0, 0.9]], thick: (u, s) => 0.92 + 0.28 * noise(u * 7, s * 3.1), gap: 0.56, space: 1.15, seg: 2, ...o });
/** tin letters full of bulbs */
export function tin(R, o) {
  const k = o.k ?? 1, A = stuff({ color: o.c ?? '#c42f28', roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 }, { scale: 12, bump: 0.12, vary: 0.1 }), B = stuff({ color: '#f2dcae', roughness: 0.4 }, { scale: 10, bump: 0.1 }), W = cut(R, { layers: () => [[0.223 * k, B, -0.09 * k, 0.62], [0.188 * k, A, 0.043 * k, 0.6]], gap: 0.42, space: 0.8, ...o });
  const bg = new T.SphereGeometry(1, 10, 7), OFF = col('#4a3524').multiplyScalar(0.5), HOT = col('#ffc272').multiplyScalar(4.6), mats = R.at.map((at) => { const m = new T.MeshBasicMaterial({ color: OFF }); C.moves.push((t) => m.color.copy(OFF).lerp(HOT, lamp(t, at))); return m; });
  for (const l of W.l) { const pts = []; for (const s of l.s) for (const [a, b] of s.dot ? [s.q[0]] : walk(s.q, 0.232 * W.em * k, s.c)) { const p = V(a, b, 0.18 * W.em * k); if (!pts.some((q) => q.distanceTo(p) < 0.156 * W.em * k)) pts.push(p); } const im = new T.InstancedMesh(bg, mats[l.n], pts.length), M = new T.Matrix4(), r = 0.085 * W.em * k; pts.forEach((p, i) => im.setMatrixAt(i, M.makeScale(r, r, r).setPosition(p))); im.frustumCulled = false; l.g.add(im); }
  shine(W, '#ffb061', (t, at, n, c) => (o.light ?? 0.45) * c * 0.35 * lamp(t, at), 0.15); return W;
}
/** knitted words: a band of stitches whose colour is the text. put(s, u, t) → {p, n, t} for s metres along the text, u across (0 at the foot of the letters) */
export function knitted(R, { em, pitch, put, base = '#f3e6cf', ink = '#b3201a', edge = '#efb23f', lo = -0.75, hi = 1.9, tail = [0.6, 0.6], show = () => 1, to }) {
  const L = setLine(R.text, 0.5, 1.1), dots = []; for (const [c, x, n] of L.at) for (const s of letter(c).s) for (const p of s.dot ? [s.p[0]] : walk(s.p, 0.07, s.c)) dots.push([x + p[0], p[1], n]);
  const W = L.w * em, along = Math.round((W + tail[0] + tail[1]) / pitch), across = Math.round(((hi - lo) * em) / pitch), near = new Map(); for (const [x, y] of dots) { const a = Math.round((x * em + tail[0]) / pitch), b = Math.round(((y - lo) * em) / pitch); near.set(a * 1000 + b, 1); }
  const g = new T.CapsuleGeometry(0.3, 0.85, 2, 6), im = new T.InstancedMesh(g, stuff({ roughness: 1, sheen: 0.5, sheenColor: col('#fff') }, { scale: 14, bump: 0.4, vary: 0.15, stretch: [3, 0.6, 3] }), along * (across + 1) * 2), M = new T.Matrix4(), B = new T.Matrix4(), size = pitch * 1.42; let i = 0;
  for (let a = 0; a < along; a++) for (let b = 0; b <= across; b++) for (const s of [-1, 1]) im.setColorAt(i++, col(near.has(a * 1000 + b) ? ink : b < 1 || b > across - 1 ? edge : a * pitch < tail[0] - 0.06 || a * pitch > W + tail[0] + 0.06 ? ['#efb23f', '#f3e6cf', '#efb23f', '#d9553a'][Math.floor(a / 9) % 4] : base).multiplyScalar(rr(0.88, 1.1)));
  im.castShadow = im.receiveShadow = true; im.frustumCulled = false; (to ?? C.scene).add(im); const rz = [-1, 1].map((s) => new T.Matrix4().makeRotationZ(s * -0.5));
  C.moves.push((t) => { let i = 0; for (let a = 0; a < along; a++) { const s = a * pitch - tail[0], q = put(s, t), side = V().crossVectors(q.n, q.t).normalize(), on = show(s, t); B.makeBasis(side.clone().negate(), q.t, q.n); for (let b = 0; b <= across; b++) { const p = q.p.clone().addScaledVector(side, lo * em + b * pitch); [-1, 1].forEach((sg, j) => { const z = size * on; M.multiplyMatrices(B, rz[j]).scale(V(z, z * 1.05, z * 0.8)).setPosition(p.x + side.x * -sg * size * 0.27, p.y + side.y * -sg * size * 0.27, p.z + side.z * -sg * size * 0.27); im.setMatrixAt(i++, M); }); } } im.instanceMatrix.needsUpdate = true; });
  return { W, im };
}
/** a cloud of little things thrown about: list of {p, v, r, at, g?, life?} */
export function throwing(list, mat, geo = new T.IcosahedronGeometry(1, 1)) { const im = new T.InstancedMesh(geo, mat, list.length), M = new T.Matrix4(); im.castShadow = true; im.frustumCulled = false; C.scene.add(im); C.moves.push((t) => { list.forEach((f, i) => { const x = t - f.at, y = f.p.y + f.v.y * x - (f.g ?? 3.1) * x * x, X = f.p.x + f.v.x * x, Z = f.p.z + f.v.z * x, fl = f.floor ?? C.ground(X, Z), r = x < 0 || x > (f.life ?? 9) || (y < fl && !f.stay) ? 0 : f.r; im.setMatrixAt(i, M.makeScale(r, r * 0.85, r).setPosition(X, Math.max(y, fl), Z)); }); im.instanceMatrix.needsUpdate = true; }); return im; }
/**
 * Words written flat with any font, and so in any alphabet, on a sheet that hangs in the scene: a poster, a page, a
 * screen. They appear word by word. at: where its middle is; h: its height; px: the size of the writing on 1000.
 */
export function written(R, { w = 3, h = 1.5, at = [0, 0, 0], to, font = 'system-ui', weight = 700, px = 260, ink = '#241a18', paper = null, rough = 0.95 }) {
  const cv = document.createElement('canvas'), H = 1000, W = Math.round((H * w) / h); cv.width = W; cv.height = H; const f = cv.getContext('2d'), tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
  const words = R.text.split(' '), rows = [[]], F = `${weight} ${px}px ${font}`; f.font = F; const gap = f.measureText(' ').width; let x = 0;
  words.forEach((q, n) => { const k = f.measureText(q).width; if (x && x + k > W * 0.9) { rows.push([]); x = 0; } rows.at(-1).push({ q, n, x, k }); x += k + gap; });
  const m = mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: tex, roughness: rough, transparent: !paper, side: T.DoubleSide }), [0, 0, 0], G(at, to)); if (!paper) m.castShadow = false; let was = '';
  C.moves.push((t) => { const on = R.at.map((a) => smooth(a - 0.04, a + 0.14, t)), k = on.map((v) => v.toFixed(2)).join(); if (k === was) return; was = k; f.clearRect(0, 0, W, H); if (paper) { f.fillStyle = paper; f.fillRect(0, 0, W, H); } f.font = F; f.fillStyle = ink; f.textBaseline = 'middle'; rows.forEach((r, i) => { const l = r.at(-1).x + r.at(-1).k; for (const o of r) { f.globalAlpha = on[o.n]; f.fillText(o.q, (W - l) / 2 + o.x, H / 2 + (i - (rows.length - 1) / 2) * px * 1.25); } }); f.globalAlpha = 1; tex.needsUpdate = true; });
  for (let n = 0; n < R.at.length; n++) C.words.push({ line: R.line, n: (R.first ?? 0) + n, at: R.at[n], end: R.end[n], em: (px * 0.52 * h) / H, l: [m.parent] });
  return { m, hold: m.parent };
}
