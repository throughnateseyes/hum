/** A felt village on a snowy night: a house, people hugging, firs, huts, a lamp post, a sky. Made for one song. */
import { T, V, col, rnd, rr, noise, stuff, felt, wood, lit, mesh, ball, box, curve, rope, hairs, hairMat, fuzz, knit, snowSlab, bake, smooth, RoundedBoxGeometry, begin as empty, C, G, ground, setGround, lathe, BEAT } from 'hum-world';
export { C, G, ground, setGround, lathe, BEAT };
export const begin = (seed) => { empty(seed); C.pane = glass('#ffb457', 2.2); return C; };
export const SNOW = '#e9eef7', glass = (c = '#ffd08a', k = 5) => lit(c, k);
export const snow = stuff({ color: SNOW, roughness: 0.9, sheen: 0.4, sheenColor: col('#bcd0ff') }, { scale: 22, bump: 0.35, vary: 0.03, sparkle: 9 });
export const X0 = -3.3, X1 = 0.0, XM = (X0 + X1) / 2, WH = 2.1, PK = 3.65, DX = -0.86, DW = 0.98, DH = 1.72, FL = 0.1;
export function house(o = {}) {
  const h = G(o.at ?? [0, 0, 0]); const n0 = C.bulbs.length; const boards = (o.boards ?? ['#a8412f', '#9f3b2b', '#b04a35', '#98382a']).map((c) => wood(c, { stretch: [0.6, 8, 8] })), cream = wood('#f0e3c8', { scale: 7, vary: 0.1 });
  const rows = 0.145, gx = (y) => (y < WH ? 0 : ((y - WH) / (PK - WH)) * (X1 - X0) / 2), hole = [[DX - DW / 2, DX + DW / 2, 0, DH + FL], [-2.85, -1.95, 0.75, 1.72]];
  for (let y = 0.07; y < PK - 0.1; y += rows) {
    let seg = [[X0 + gx(y + 0.07), X1 - gx(y + 0.07)]];
    for (const [a, b, lo, hi] of hole) if (y > lo && y < hi) seg = seg.flatMap(([p, q]) => [[p, Math.min(q, a)], [Math.max(p, b), q]]).filter(([p, q]) => q - p > 0.03);
    for (const [p, q] of seg) { const m = box(q - p, rows * 1.1, 0.05, boards[Math.floor(rnd() * 4)], [(p + q) / 2, y, 0], h, 0.012); m.rotation.x = -0.09; }
  }
  for (let y = 0.07; y < WH; y += rows) { const m = box(0.05, rows * 1.1, 3, boards[Math.floor(rnd() * 4)], [X1, y, -1.5], h, 0.012); m.rotation.z = -0.09; }
  box(0.13, WH + 0.1, 0.13, cream, [X1, WH / 2, 0.02], h); 
  // the door frame, the step, the hall behind
  for (const s of [-1, 1]) box(0.12, DH, 0.16, cream, [DX + s * (DW / 2 + 0.03), FL + DH / 2, 0.03], h, 0.02);
  box(DW + 0.34, 0.15, 0.19, cream, [DX, FL + DH + 0.05, 0.035], h, 0.02);
  box(DW + 0.35, 0.12, 0.6, stuff({ color: '#8d8a92' }, { scale: 14, bump: 0.7 }), [DX, 0.05, 0.28], h, 0.03);
  const paper = stuff({ color: '#e2a861' }, { scale: 6, bump: 0.1 }), floor = wood('#9a6238');
  box(DW + 0.9, 0.05, 2, floor, [DX, FL - 0.02, -1], h); box(DW + 0.9, 2, 0.05, paper, [DX, 1, -1.9], h); for (const s of [-1, 1]) box(0.05, 2, 1.95, paper, [DX + s * 0.72, 1, -0.98], h); box(DW + 0.9, 0.05, 2, cream, [DX, 1.98, -1], h);
  for (let i = 0; i < 9; i++) box(0.03, 1.9, 0.02, stuff({ color: '#c9803f' }), [DX - 0.64 + i * 0.16, 1, -1.87], h);
  // on the far wall: a small picture; a coat on its hook
  box(0.3, 0.36, 0.04, wood('#6b3f24'), [DX + 0.02, 1.32, -1.84], h); box(0.22, 0.28, 0.05, felt('#5f8a86'), [DX + 0.02, 1.32, -1.835], h);
  // hooks on the wall we see, and a coat
  { const c = G([DX - 0.68, 0, -0.75], h); box(0.03, 0.09, 0.9, cream, [0, 1.4, 0], c, 0.01); for (const z of [-0.3, 0, 0.3]) ball(0.022, wood('#6b3f24'), [0.04, 1.4, z], c); const f = felt('#4b6f8f'); const k = mesh(new T.CylinderGeometry(0.05, 0.17, 0.72, 24), f, [0.08, 1.0, -0.3], c); k.scale.x = 0.5; fuzz(k, { per: 5000 }, c); }
  // the door itself, open inwards
  const d = G([DX + DW / 2 - 0.02, FL, -0.04], h); d.rotation.y = o.shut ? 0 : -1.45; d.scale.x = -1; const gr = wood(o.door ?? '#2f6b57', { stretch: [7, 0.5, 7] }); gr.side = T.DoubleSide;
  box(DW - 0.04, DH - 0.02, 0.06, gr, [(DW - 0.04) / 2, DH / 2, 0], d, 0.02); for (const y of [0.45, 1.15]) box(DW - 0.34, 0.5, 0.03, gr, [(DW - 0.04) / 2, y, 0.035], d, 0.02); ball(0.04, stuff({ color: '#e0b04a', roughness: 0.25, metalness: 1 }), [DW - 0.14, 0.85, 0.08], d);
  // little window in the gable, big window below with its panes
  for (const [x, y, w, hh] of [[-2.4, 1.235, 0.9, 0.97], [XM, 2.72, 0.46, 0.46]]) {
    if (y > 2 || !o.window) mesh(new T.PlaneGeometry(w, hh), glass('#ffb35c', 2.3), [x, y, y > 2 ? 0.045 : -0.05], h).castShadow = false;
    for (const s of [-1, 1]) { box(0.09, hh + 0.14, 0.12, cream, [x + s * w / 2, y, 0.05], h, 0.02); box(w + 0.16, 0.09, 0.12, cream, [x, y + s * hh / 2, 0.05], h, 0.02); }
    box(0.035, hh, 0.05, cream, [x, y, 0.05], h); box(w, 0.035, 0.05, cream, [x, y, 0.05], h);
    mesh(snowSlab(w + 0.26, 0.1, 0.2, { hang: 0.04, lump: 0.03 }), snow, [x, y - hh / 2 + 0.08, 0.13], h); C.bulbs.push({ p: V(x, y, 0.3), c: '#ffae5a', k: 0.9 * w });
  }
  // the roof, its shingles showing under a deep pillow of snow
  const an = Math.atan2(PK - WH, (X1 - X0) / 2), len = Math.hypot(PK - WH, (X1 - X0) / 2) + 0.42;
  for (const s of [-1, 1]) {
    const r = G([XM, PK + 0.09, -1.4], h); r.rotation.z = -s * an;
    box(len, 0.07, 3.5, wood('#5b4038'), [s * len / 2, -0.02, 0], r); box(len, 0.13, 0.07, cream, [s * len / 2, -0.03, 1.77], r, 0.02);
    for (let i = 0; i < 24; i++) box(0.15, 0.05, 0.09, wood(['#6d4a40', '#5a3b36', '#7a5548'][i % 3]), [s * (0.06 + i * len / 24), 0.035, 1.73], r);
    const p = mesh(snowSlab(len + 0.12, 0.3, 3.56, { hang: 0.13, lump: 0.07 }), snow, [s * (len / 2 - 0.02), 0.15, 0.0], r);
  }
  // icicles along the slope that we see
  const ice = new T.MeshPhysicalMaterial({ color: '#dcebff', roughness: 0.08, transparent: true, opacity: 0.72, clearcoat: 1 });
  for (let i = 0; i < 26; i++) { const u = 0.1 + rnd() * 0.93, l = rr(0.06, 0.24), x = XM + Math.cos(an) * len * u, y = PK + 0.05 - Math.sin(an) * len * u; mesh(new T.ConeGeometry(0.017 + l * 0.05, l, 8), ice, [x, y - l / 2 - 0.02, 0.36], h).rotation.x = Math.PI; }
  { const x = DX + DW / 2 + 0.2, ir = stuff({ color: '#23302c', roughness: 0.4 }); rope([[x, 1.62, 0.03], [x, 1.68, 0.16], [x, 1.6, 0.2]], 0.012, ir, h, { seg: 16 }); box(0.13, 0.02, 0.13, ir, [x, 1.58, 0.2], h); box(0.13, 0.02, 0.13, ir, [x, 1.38, 0.2], h); for (const a of [-1, 1]) for (const b of [-1, 1]) box(0.012, 0.2, 0.012, ir, [x + a * 0.055, 1.48, 0.2 + b * 0.055], h, 0.003); ball(0.042, lit('#ffc377', 9), [x, 1.47, 0.2], h, [0.8, 1.3, 0.8]).castShadow = false; C.bulbs.push({ p: V(x + 0.02, 1.47, 0.36), c: '#ffb061', k: 0.8 }); }
  // a wreath over the door
  if (!o.bare) {
  const wr = []; for (let i = 0; i < 5200; i++) { const a = rnd() * 6.283, b = rnd() * 6.283, d2 = V(Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)); wr.push({ p: V(DX + Math.cos(a) * 0.19, FL + DH + 0.38 + Math.sin(a) * 0.19, 0.1), d: d2.add(V(rr(-0.7, 0.7), rr(-0.7, 0.7), 0.2)).normalize(), l: rr(0.05, 0.095), w: 0.007, c: col('#2f6b3f').multiplyScalar(rr(0.6, 1.3)) }); } hairs(wr, h, hairMat('#e9f1ff', 0.93), true);
  for (let i = 0; i < 11; i++) { const a = i / 11 * 6.283 + 0.2; ball(0.027, stuff({ color: '#d3262b', roughness: 0.3 }), [DX + Math.cos(a) * 0.19, FL + DH + 0.38 + Math.sin(a) * 0.19, 0.18], h); }
  }
  bake(h); for (const b of C.bulbs.slice(n0)) { if (o.mirror) b.p.x *= -1; b.p.add(h.position); } if (o.mirror) h.scale.x = -1; return h;
}
const skin = (c) => stuff({ color: c, roughness: 0.7, sheen: 0.3, sheenColor: col('#ffd9c0') }, { scale: 7, bump: 0.08, vary: 0.05 });
const ink = stuff({ color: '#2a1c1a', roughness: 0.5 });
const UP = V(0, 1, 0);
/** a face on a ball: closed, smiling eyes; a nose; cheeks. Drawn on a head that looks along +z */
function face(r, to, { nose = 0.045, noseCol = '#e08a6d', cheek = '#e2705f', mouth = true } = {}) {
  const on = (a, b, k = 1) => V(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)).multiplyScalar(r * k);
  const eye = (a) => rope([-1, -0.5, 0, 0.5, 1].map((u) => { const p = on(a + u * 0.17, 0.12 + (1 - u * u) * 0.1 - 0.02, 1.012); return [p.x, p.y, p.z]; }), 0.0105, ink, to, { seg: 20, around: 8 }).userData.bald = true;
  eye(-0.42); eye(0.42);
  const n = on(0, -0.06, 1.05); ball(nose, skin(noseCol), [n.x, n.y, n.z], to, [1, 0.92, 0.95]);
  for (const s of [-1, 1]) { const p = on(s * 0.66, -0.2, 0.965), m = ball(r * 0.23, felt(cheek), [p.x, p.y, p.z], to, [1, 0.85, 0.28]); m.lookAt(m.parent.localToWorld(p.clone().multiplyScalar(3))); }
  if (mouth) { rope([-1, -0.5, 0, 0.5, 1].map((u) => { const p = on(u * 0.24, -0.43 - (1 - u * u) * 0.09, 1.012); return [p.x, p.y, p.z]; }), 0.0085, ink, to, { seg: 20, around: 8 }); }
}

/** the two of them, holding each other: `on` is when it is tightest */
export function hug(at, on, scale = 1.3) { const people = G(at); people.scale.setScalar(scale); let PARTS;
{

  // -- the host: tall, a green cardigan, bent over
  const PIV = 0.08, upper = G([0, PIV, 0], people), top = G([0, -PIV, 0], upper), feet = G([0, 0, 0], people);
  const H = G([0, 0, 0], top), cloth = G([0, 0, 0], H), gn = felt('#3f7a5a'), navy = felt('#34425e');
  for (const s of [-1, 1]) { rope([[-0.33, 0.06, s * 0.1], [-0.33, 0.3, s * 0.09], [-0.32, 0.5, s * 0.07]], 0.088, navy, feet); ball(0.1, felt('#a2563c'), [-0.29, 0.055, s * 0.105], feet, [1.45, 0.62, 0.95]); }
  const hb = lathe([[0.02, 0.36], [0.2, 0.37], [0.245, 0.44], [0.235, 0.7], [0.215, 0.92], [0.16, 1.07], [0.05, 1.13], [0, 1.14]], gn, [-0.33, 0, 0], cloth, [1, 1, 0.94]); hb.rotation.z = -0.1;
  // -- the walker: short and round, a red coat with a cream hem
  const W = G([0, 0, 0], top), coat = G([0, 0, 0], W), red = felt('#c63a2e');
  for (const s of [-1, 1]) ball(0.095, felt('#4a332c'), [0.24, 0.055, s * 0.115], feet, [1.4, 0.68, 0.95]);
  const wb = lathe([[0.02, 0.1], [0.3, 0.1], [0.335, 0.16], [0.32, 0.36], [0.265, 0.6], [0.19, 0.78], [0.08, 0.86], [0, 0.87]], red, [0.24, 0, 0], coat, [1, 1, 0.95]); wb.rotation.z = 0.05;
  const hem = lathe([[0.27, 0.075], [0.335, 0.075], [0.365, 0.13], [0.335, 0.19], [0.27, 0.19]], felt('#f3e6cf'), [0.245, 0, 0], coat, [1, 1, 0.95]); hem.rotation.z = 0.05; hem.userData.dense = 1.6;
  // arms: his over, hers under, all the way round
  rope([[-0.24, 0.95, 0.17], [-0.12, 0.8, 0.3], [0.12, 0.66, 0.355], [0.36, 0.62, 0.3], [0.5, 0.63, 0.16]], (u) => 0.082 - 0.016 * u, gn, cloth, { seg: 60 });
  ball(0.075, skin('#f6c8a8'), [0.53, 0.635, 0.1], H, [0.8, 0.95, 1.2]);
  rope([[0.17, 0.72, 0.18], [0.04, 0.6, 0.3], [-0.16, 0.58, 0.32], [-0.38, 0.64, 0.27], [-0.52, 0.69, 0.13]], (u) => 0.08 - 0.012 * u, red, coat, { seg: 60 });
  const mit = G([0, 0, 0], W); ball(0.09, felt('#f3e6cf'), [-0.56, 0.7, 0.1], mit, [0.75, 0.95, 1.2]); 
  // heads: hers laid on his chest, his cheek on her hair
  const wh = G([0.15, 0.99, 0.1], W); wh.rotation.set(-0.1, -0.34, 0.22); wh.updateWorldMatrix(true, true);
  const wr = 0.205, ws = skin('#fbd3b8'); ball(wr, ws, [0, 0, 0], wh, [1, 0.96, 0.98]); face(wr, wh, { nose: 0.042 });
  const wool = G([0, 0, 0], wh), white = felt('#f4f0ea');
  { const g = new T.SphereGeometry(wr * 1.1, 40, 30, 0, Math.PI * 2, 0, Math.PI * 0.62); const m = mesh(g, white, [0, 0.012, -0.024], wool); m.rotation.x = -0.86; m.material.side = T.DoubleSide; }
  ball(0.095, white, [0.03, 0.16, -0.2], wool);
  for (const s of [-1, 1]) { ball(0.062, felt('#e8a23a'), [s * 0.2, 0.0, 0.0], wool, [0.6, 1, 1]); }  // ear warmers
  rope([[-0.215, 0.03, 0], [-0.17, 0.19, 0], [0, 0.262, 0], [0.17, 0.19, 0], [0.215, 0.03, 0]], 0.012, felt('#e8a23a'), wool);
  const hh = G([-0.15, 1.35, 0.02], H); hh.rotation.set(0.1, 0.42, -0.2); hh.updateWorldMatrix(true, true);
  const hr = 0.215; ball(hr, skin('#f7c9a9'), [0, 0, 0], hh, [0.96, 1.04, 0.98]); face(hr, hh, { nose: 0.055, noseCol: '#dd7f63', mouth: false });
  const st = G([0, 0, 0], hh); for (const s of [-1, 1]) { const m = ball(0.062, white, [s * 0.056, -0.078, hr * 0.98], st, [1.25, 0.6, 0.6]); m.rotation.z = -s * 0.35; const b = ball(0.034, white, [s * 0.088, 0.105, hr * 0.9], st, [1.35, 0.5, 0.6]); b.rotation.z = -s * 0.18; ball(0.05, white, [s * hr * 0.92, -0.03, -0.02], st, [0.6, 1.3, 1.1]); ball(0.05, skin('#e4a07d'), [s * hr * 0.98, -0.02, 0.035], hh, [0.5, 1, 0.8]); }
  for (const [g, r] of [[cloth, top], [coat, top], [mit, mit], [feet, feet]]) fuzz(g, { per: 20000, len: 0.024, w: 0.0014 }, r);
  fuzz(wool, { per: 26000, len: 0.045, w: 0.0016, wild: 1.1, light: 0.5 }, wh); fuzz(st, { per: 40000, len: 0.036, w: 0.0016, wild: 0.9, light: 0.6 }, hh);
  const pom = new T.Group(); pom.userData.live = true;
  // his knitted hat, with a turned-up edge and a bobble
  const hat = G([0, 0, 0], hh); const cap = ball(hr * 1.02, felt('#a5402f'), [0, 0.035, -0.02], hat, [1, 1, 1]); cap.scale.set(0.98, 0.98, 0.98); cap.visible = false;
  const hatAt = (lo, hi, k) => (u, v) => { const a = u * 6.2832, b = lo + (hi - lo) * v, R = hr * k; const n = V(Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)); return { p: V(n.x * R, 0.035 + n.y * R * 1.16, n.z * R - 0.012), n, t: V(-Math.cos(a) * Math.sin(b), Math.cos(b), -Math.sin(a) * Math.sin(b)).normalize(), s: Math.max(0.34, Math.cos(b)) }; };
  const hg = G([0, 0, 0], hat); hg.rotation.x = -0.24; hg.add(pom);
  knit(hatAt(0.42, 1.5, 1.05), 34, 13, 0.043, (u, v) => (v > 0.2 && v < 0.36 ? '#f1e4cc' : '#c8452f'), hg);
  { const m = ball(hr * 1.0, felt('#8c2f22'), [0, 0.035, -0.012], hg, [1, 1.16, 1]); m.geometry = new T.SphereGeometry(hr * 1.0, 40, 20, 0, 6.2832, 0, Math.PI / 2 - 0.4); }
  knit((u, v) => { const a = u * 6.2832, b = 0.24 + 0.2 * v, n = V(Math.cos(a), 0.15, Math.sin(a)).normalize(); return { p: V(Math.cos(a) * hr * 1.12, 0.035 + Math.sin(b) * hr * 1.16, Math.sin(a) * hr * 1.12 - 0.012), n, t: V(0, 1, 0), s: 1 }; }, 36, 3, 0.045, () => '#f1e4cc', hg);
  { const pm = []; for (let i = 0; i < 5200; i++) { const d = V(rr(-1, 1), rr(-1, 1), rr(-1, 1)).normalize(); pm.push({ p: V(0, 0.325, -0.012), d, l: rr(0.07, 0.092), w: 0.005, c: col('#f6ecd9').multiplyScalar(rr(0.8, 1.1)) }); } for (const q of pm) q.p.set(0, 0, 0); pom.position.set(0, 0.325, -0.012); hairs(pm, pom, hairMat('#fff', 0.8), true); }
  PARTS = { upper, top, feet, wh, hh, mit, pom, end: null };
  // one scarf round the two of them
  const loop = curve([[-0.18, 1.02, 0.25], [0.06, 0.8, 0.3], [0.32, 0.725, 0.25], [0.47, 0.75, 0], [0.34, 0.82, -0.22], [0, 0.98, -0.27], [-0.32, 1.09, -0.19], [-0.45, 1.11, 0], [-0.37, 1.1, 0.17]], true);
  const N = 120, wide = 0.15, cols = ['#efb23f', '#f3e6cf', '#efb23f', '#d9553a'];
  const band = (c, axis, out, w = wide) => (u, v) => { const p = c.getPointAt(v), t = c.getTangentAt(v), n = out(p, t).normalize(); const side = V().crossVectors(t, n).normalize(); const roll = Math.sin(v * 40) * 0.006; return { p: p.addScaledVector(side, (u - 0.5) * w).addScaledVector(n, -Math.pow((u - 0.5) * 2, 2) * 0.02 + roll), n, t }; };
  knit(band(loop, 0, (p) => V(p.x + 0.03, 0.12, p.z * 1.4)), 7, N, 0.03, (u, v) => cols[Math.floor(v * 28) % 4], top);
  const end = G([-0.22, 1.0, 0.31], top), endIn = G([0.22, -1.0, -0.31], end);
  PARTS.end = end;
  const tail = curve([[-0.22, 1.02, 0.29], [-0.215, 0.88, 0.375], [-0.205, 0.73, 0.425], [-0.2, 0.56, 0.43], [-0.2, 0.4, 0.4]]);
  knit(band(tail, 0, () => V(0.1, 0.1, 1), 0.14), 7, 30, 0.028, (u, v) => cols[Math.floor(v * 7) % 4], endIn);
  const fr = []; for (let i = 0; i < 260; i++) { const u = rnd(); fr.push({ p: V(-0.268 + u * 0.135, 0.41, 0.4 + rr(-0.01, 0.01)), d: V(rr(-0.12, 0.12), -1, rr(-0.05, 0.15)).normalize(), l: rr(0.06, 0.085), w: 0.006, c: col('#efb23f').multiplyScalar(rr(0.8, 1.15)) }); } hairs(fr, endIn, hairMat('#efb23f', 2), true);
}

{ const q = PARTS; for (const g of [q.wh, q.hh, q.mit]) g.userData.live = true; for (const g of [q.wh, q.hh, q.mit, q.top, q.feet]) bake(g);
  const w0 = q.wh.rotation.clone(), h0 = q.hh.rotation.clone(), wp = q.wh.position.clone(), hp = q.hh.position.clone();
  C.moves.push((t) => {
    // they rock from foot to foot, a side to every second beat; and on the word they are held tighter
    const ph = (Math.PI * (t - on)) / (2 * BEAT), sw = Math.cos(ph), lag = Math.cos(ph - 0.7), sq = smooth(on - 0.64 - 0.05, on + 0.08, t) * (0.8 + 0.2 * smooth(on, on + 0.6, t)) + (t > on ? 0.45 * Math.sin((t - on) * 15) * Math.exp(-(t - on) * 5) : 0);
    q.upper.rotation.z = -0.05 * sw; q.upper.rotation.y = 0.05 * lag; q.upper.scale.set(1 - 0.045 * sq, 1 + 0.02 * sq + 0.006 * Math.cos(2 * ph), 1 - 0.01 * sq);
    q.wh.rotation.set(w0.x - 0.05 * sq, w0.y + 0.05 * lag, w0.z + 0.045 * lag + 0.09 * sq); q.wh.position.set(wp.x - 0.012 * sq, wp.y + 0.004 * lag, wp.z);
    q.hh.rotation.set(h0.x + 0.09 * sq, h0.y + 0.04 * lag, h0.z + 0.03 * lag - 0.07 * sq); q.hh.position.set(hp.x + 0.008 * sq, hp.y - 0.018 * sq, hp.z);
    q.pom.rotation.set(0.2 * Math.sin(ph - 1), 0, -0.3 * Math.cos(ph - 1.1)); q.end.rotation.set(-0.05 * Math.abs(lag) - 0.05 * sq, 0, 0.1 * Math.cos(ph - 1.2));
    // her mitten pats his back
    const pat = Math.max(0, Math.sin(ph * 2 + 0.6)) * smooth(on + 0.5, on + 1.1, t); q.mit.position.set(-0.028 * pat, 0.012 * pat, 0);
  }); }


return people; }
function brush(x, z, h, r, c, lights = 0, n = 9000, tip = 0.72) {
  const y0 = ground(x, z), L = []; for (let i = 0; i < n; i++) { const u = Math.sqrt(rnd()) , y = y0 + h * (1 - u) * 0.94 + h * 0.08, a = rnd() * 6.283, tier = 0.72 + 0.28 * ((u * 8.5) % 1); const R = r * u * tier + 0.02; L.push({ p: V(x, y + R * 0.12, z), d: V(Math.cos(a), rr(-0.34, 0.06), Math.sin(a)).normalize(), l: R * rr(0.82, 1.06), w: 0.0085 * (0.6 + h * 0.3), c: col(c).multiplyScalar(rr(0.6, 1.3)) }); }
  hairs(L, C.scene, hairMat('#e8f0ff', tip), true); rope([[x, y0 - 0.1, z], [x, y0 + h * 1.02, z]], 0.02, wood('#5a3d28'), C.scene, { seg: 4 });
  for (let i = 0; i < lights; i++) { const u = (i + 0.7) / lights, a = i * 2.4 + 0.6, R = r * Math.sqrt(u) * 0.94, p = V(x + Math.cos(a) * R, y0 + h * (1 - Math.sqrt(u)) * 0.94 + h * 0.06, z + Math.sin(a) * R); if (Math.sin(a) < -0.3) continue; { const b0 = col(['#ffc271', '#ff6d4a', '#ffd9a0', '#7fd0c0'][i % 4]), m = lit('#fff', 1); ball(0.024, m, p.toArray(), C.scene).castShadow = false; C.moves.push((t) => m.color.copy(b0).multiplyScalar(3.4 + 3.4 * Math.pow(0.5 + 0.5 * Math.cos((Math.PI * t) / BEAT - (i % 2) * Math.PI), 2))); } }
}

function hut(x, z, w, h, c, ry) {
  const y = ground(x, z) - 0.1, g = G([x, y, z]); g.rotation.y = ry; box(w, h, w * 0.9, wood(c), [0, h / 2, 0], g, 0.03); const s = new T.Shape([new T.Vector2(-w / 2, 0), new T.Vector2(w / 2, 0), new T.Vector2(0, w * 0.55)]); mesh(new T.ExtrudeGeometry(s, { depth: w * 0.9, bevelEnabled: false }), wood(c), [0, h, -w * 0.45], g);
  const an = Math.atan2(w * 0.55, w / 2), l = Math.hypot(w * 0.55, w / 2) + 0.2; for (const k of [-1, 1]) { const r = G([0, h + w * 0.55 + 0.07, 0], g); r.rotation.z = -k * an; mesh(snowSlab(l, 0.18, w * 0.9 + 0.36, { hang: 0.05, seg: 0.07 }), snow, [k * l / 2, 0.02, 0], r); }
  for (const [a, b] of [[-0.24, 0.62], [0.24, 0.62]]) { const q = b > 1 ? h + w * 0.12 : h * b; mesh(new T.PlaneGeometry(w * 0.17, w * 0.21), C.pane, [a * w, q, w * 0.45 + 0.012], g).castShadow = false; } box(w * 0.2, h * 0.42, 0.03, wood('#5b3a2a'), [0, h * 0.21, w * 0.45], g);
  const f = V(0, h * 0.5, w * 0.45 + 0.4).applyEuler(g.rotation).add(g.position); C.bulbs.push({ p: f, c: '#ffae5a', k: 0.9 }); bake(g);
}

export function lampPost(x, z, y = ground(x, z)) {
  const l = G([x, y, z]), iron = stuff({ color: '#1f3630', roughness: 0.45 }, { scale: 14, bump: 0.2 });  lathe([[0.17, -0.1], [0.16, 0.08], [0.09, 0.16], [0.06, 0.3], [0.042, 0.5], [0.04, 2.3], [0.07, 2.36], [0.04, 2.42], [0.04, 2.8], [0.1, 2.86], [0.1, 2.9], [0, 2.9]], iron, [0, 0, 0], l);
  ball(0.17, lit('#ffd595', 3.2), [0, 3.05, 0], l).castShadow = false; mesh(snowSlab(0.4, 0.14, 0.4, { hang: 0.03, lump: 0.04, seg: 0.02 }), snow, [0, 3.24, 0], l); C.bulbs.push({ p: V(x, y + 3.0, z + 0.32), c: '#ffc27a', k: 1.1 });

  bake(l); return l; }
export function sky() {
  const g = new T.SphereGeometry(70, 32, 24), m = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, vertexShader: 'varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec3 d; void main(){ float h=clamp(d.y*2.2+.12,0.,1.); vec3 c=mix(vec3(.105,.16,.30),vec3(.022,.045,.125),pow(h,.7)); gl_FragColor=vec4(c,1.); }' }); C.scene.add(new T.Mesh(g, m));

}
export { skin, ink, face, brush, hut };
