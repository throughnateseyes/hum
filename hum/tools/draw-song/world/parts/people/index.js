/**
 * People with whole arms, real hands and a face: `import { person, walk, blinks, blend, drop } from 'hum-world/people'`.
 * How they are put together stays; how they look (skin, hair, clothes, hat, beard, wool or something else) is each song's own.
 * Arms and legs are two pieces of the same thickness that share one round joint, so that nothing can come apart.
 * A hand or foot that can't be reached is an error, not a gap: `check` finds it in every frame before anything is filmed.
 */
import { T, V, col, rr, stuff, felt, mesh, ball, rope, lathe, curve, knit, fuzz, G, bake, smooth } from 'hum-world';

const grain = { scale: 7, bump: 0.12, vary: 0.07, stretch: [1, 5, 1] };
const bead = stuff({ color: '#1b1210', roughness: 0.3 }, { bump: 0, vary: 0 }), glint = new T.MeshBasicMaterial({ color: '#fff6e6' });
const brass = stuff({ color: '#e2b04a', roughness: 0.45, metalness: 0.5 }, { scale: 14, bump: 0.15 });
const UP = V(0, 1, 0), clamp = (x) => Math.min(1, Math.max(0, x));
/** what a look is made of: an example. Every song's people get their own; `hem` is how wide the coat is at its foot */
export const EXAMPLE = { name: 'somebody', skin: '#dca67c', blush: '#cf6a4c', hair: ['#4a2a1a', '#583321', '#3e2215'], coat: '#5b7f8c', legs: '#4c4a45', boot: '#4a3022', scarf: ['#e0a63c', '#f1dfbd'], hem: 0.25, short: false };
const ARM = [0.28, 0.268], LEG = [0.235, 0.235], HEAD = [0.198, 0.204, 0.188];
/** the head's own surface: a ball a little fuller at the cheeks */
const wide = (ny) => 1 + 0.075 * smooth(0.35, -0.45, ny) - 0.05 * smooth(-0.6, -1, ny);
const skull = (n, k = 1) => V(n.x * HEAD[0] * wide(n.y) * k, n.y * HEAD[1] * k, n.z * HEAD[2] * k);
const on = (x, y, k = 1) => { const ny = y / HEAD[1], nx = x / (HEAD[0] * wide(ny)); return skull(V(nx, ny, Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny))), k); };
const dir = (yaw, pitch) => V(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));

/** a limb piece from 0 up to L, round at both ends */
const piece = (L, r0, r1, mat, to, wool) => { const g = G([0, 0, 0], to); g.userData.live = true; rope([[0, 0, 0], [0, L / 3, 0], [0, L * 2 / 3, 0], [0, L, 0]], (u) => r0 + (r1 - r0) * u, mat, g, { seg: 14, around: 22 }); if (wool) fuzz(g, { per: 15000, len: 0.016, w: 0.0015 }, g); bake(g); return g; };
const lay = (g, a, b) => { g.position.copy(a); g.quaternion.setFromUnitVectors(UP, V().subVectors(b, a).normalize()); };
/** where the middle joint is, bending towards `out` */
function joint(a, b, [p, q], out, what) {
  const d = V().subVectors(b, a), L = d.length(); if (L > (p + q) * 0.998) throw new Error(`${what} can't reach: ${L.toFixed(3)} of ${(p + q).toFixed(3)}`);
  const n = d.divideScalar(L), k = (p * p - q * q + L * L) / (2 * L), o = out.clone().addScaledVector(n, -out.dot(n)).normalize(); return a.clone().addScaledVector(n, k).addScaledVector(o, Math.sqrt(Math.max(0, p * p - k * k)));
}
/**
 * A carved hand: a palm, three stout fingers of three joints, a thumb of two. What it holds runs along its y and through its
 * middle; the wrist is behind, at −z; the thumb is up at +y. The knuckles are on the outside (side·x), the palm looks at the
 * other hand, as in life. curl(0) is flat, curl(1) closed round a bar.
 */
const WRIST = 0.1, FR = 0.0165;
function hand(skin, side, to) {
  const g = G([0, 0, 0], to), palm = G([0, 0, 0], g); g.userData.live = true; palm.userData.live = true;
  ball(0.047, skin, [side * 0.017, 0.0, -0.05], palm, [0.6, 1.1, 0.98]); rope([[0, 0, -WRIST - 0.03], [side * 0.003, 0, -WRIST + 0.01], [side * 0.012, 0, -0.055]], (u) => 0.033 + 0.004 * u, skin, palm, { seg: 10, around: 18 }); bake(palm);
  const part = (L, r = FR) => { const m = mesh(new T.CapsuleGeometry(r, L, 8, 16).translate(0, L / 2, 0), skin, [0, 0, 0], g); m.userData.live = true; return { m, L }; }, put = (p, a, d) => { p.m.position.copy(a); p.m.quaternion.setFromUnitVectors(UP, d); return a.clone().addScaledVector(d, p.L); };
  const fingers = [[0.031, 1], [0, 1.06], [-0.031, 0.92]].map(([y, l]) => ({ y, p: [0.041, 0.031, 0.021].map((L) => part(L * l)) })), thumb = [part(0.036, 0.0175), part(0.03, 0.0165)], mix = (a, b, k) => a + (b - a) * k;
  g.userData.curl = (c) => {
    fingers.forEach((f, i) => { let a = V(side * 0.03, f.y * 0.97, -0.03); const up = mix((1 - i) * 0.13, 0, c); [[-6, 6], [-2, 84], [4, 146]].forEach(([o, e], n) => { const k = mix(o, e, clamp(c * (1.12 - 0.12 * n) + (i - 1) * 0.05 * c * (1 - c))) * Math.PI / 180; a = put(f.p[n], a, V(-side * Math.sin(k), up, Math.cos(k)).normalize()); }); });
    let a = V(-side * 0.004, 0.032, -0.055); a = put(thumb[0], a, V(-side * mix(0.42, 0.72, c), mix(0.8, 0.42, c), mix(0.62, 0.72, c)).normalize()); put(thumb[1], a, V(side * mix(-0.12, 0.1, c), mix(0.5, 0.05, c), 0.95).normalize());
  }; g.userData.curl(1); return g;
}

function headOf(to, L) {
  const h = G([0, 0, 0], to); h.userData.live = true; const skin = stuff({ color: L.skin, roughness: 0.66 }, grain);
  // the face is one surface: the cheeks are painted into it
  const ge = new T.SphereGeometry(1, 96, 72), p = ge.attributes.position, c = [], base = col('#ffffff'), bl = col(L.blush).multiply(col('#fff')); const sk = col(L.skin); const tint = V(bl.r / sk.r, bl.g / sk.g, bl.b / sk.b);
  for (let i = 0; i < p.count; i++) { const n = V(p.getX(i), p.getY(i), p.getZ(i)).normalize(), q = skull(n); p.setXYZ(i, q.x, q.y, q.z); let k = 0; if (n.z > 0) for (const s of [-1, 1]) k += Math.exp(-(((q.x - s * 0.112) / 0.034) ** 2 + ((q.y + 0.048) / 0.028) ** 2)); if (n.z > 0) k += 0.55 * Math.exp(-((q.x / 0.025) ** 2 + ((q.y + 0.022) / 0.02) ** 2)); k = Math.min(0.62, k * 0.62); c.push(1 + (tint.x - 1) * k, 1 + (tint.y - 1) * k, 1 + (tint.z - 1) * k); }
  ge.setAttribute('color', new T.Float32BufferAttribute(c, 3)); ge.computeVertexNormals(); const f = mesh(ge, stuff({ color: L.skin, roughness: 0.66, vertexColors: true }, grain), [0, 0, 0], h); f.userData.live = true;
  const still = G([0, 0, 0], h); const n = on(0, -0.02); ball(0.0225, stuff({ color: col(L.skin).lerp(col(L.blush), 0.3), roughness: 0.62 }, grain), [0, n.y, n.z + 0.009], still, [0.95, 0.85, 1]); for (const s of [-1, 1]) ball(0.04, skin, [s * 0.203, -0.012, -0.012], still, [0.42, 1, 0.75]);
  lathe([[0.001, -0.3], [0.066, -0.3], [0.062, -0.2], [0.07, -0.15], [0.001, -0.14]], skin, [0, 0, -0.012], still);
  // hair: carved locks, each laid along the head
  const puff0 = (v) => { if (v.y > 0) v.y *= 1.075; return v; };
  const H = L.hair.map((k) => stuff({ color: k, roughness: 0.6 }, { scale: 16, bump: 0.5, vary: 0.2, stretch: [3, 0.6, 3] })), lock = (dirs, r, k, off = 1.05) => { const cc = new T.CatmullRomCurve3(dirs.map((d, i) => puff0(skull(d.normalize(), typeof off === 'function' ? off(i / (dirs.length - 1)) : off)))); rope(cc, (u) => r * (0.35 + 1.05 * Math.pow(Math.sin(Math.PI * (0.12 + 0.8 * u)), 0.7)), H[k % 3], still, { seg: 26, around: 10 }); };
  const puff = (v) => { if (v.y > 0) v.y *= 1.075; return v; }, line = (a) => (L.short ? 0.56 - 0.5 * smooth(0.8, 1.35, a) - 0.4 * smooth(1.6, 2.3, a) : 0.52 - 0.52 * smooth(0.75, 1.4, a) - 0.62 * smooth(1.5, 2.3, a));
  { const cap = new T.SphereGeometry(1, 90, 64), q = cap.attributes.position; for (let i = 0; i < q.count; i++) { const d = V(q.getX(i), q.getY(i), q.getZ(i)).normalize(), e = line(Math.atan2(Math.abs(d.x), d.z)), w = puff(skull(d, 0.93 + 0.1 * smooth(e - 0.05, e + 0.09, d.y))); q.setXYZ(i, w.x, w.y, w.z); } cap.computeVertexNormals(); mesh(cap, H[2], [0, 0, 0], still); }
  if (L.short) {
    for (let i = 0; i < 46; i++) { const y = i / 46 * 6.2832, z = Math.cos(y), lo = 0.62 - 0.5 * smooth(0.6, 0.1, z) - 0.42 * smooth(0, -0.6, z); lock([dir(0.35, 1.35 - rr(0, 0.12)), dir(y * 0.98 + 0.25, 1.0), dir(y + 0.12, lo + 0.22), dir(y, lo + rr(-0.04, 0.05))], rr(0.017, 0.024), i, (u) => 1.03 + 0.07 * Math.sin(Math.PI * (0.25 + 0.6 * u))); }
    for (let i = 0; i < 9; i++) lock([dir(0.55 - i * 0.03, 1.25), dir(0.35 - i * 0.12, 0.93), dir(0.42 - i * 0.14, 0.72), dir(0.56 - i * 0.145, 0.62)], 0.023, i, (u) => 1.05 + 0.13 * Math.sin(Math.PI * u));
  } else {
    const part = 0.42; // parted on her left, swept back into a low knot
    for (let i = 0; i < 17; i++) { const u = i / 16, a = dir(part, 1.42 - u * 0.02).lerp(dir(Math.PI + 0.1, 1.15), u * 0.9); for (const s of [-1, 1]) { const y = s * (0.86 + 1.15 * u) + (s < 0 ? 0.0 : 0.05); lock([a.clone(), dir(y * 0.8 + part * (1 - u) * 0.6, 0.93 - 0.02 * u), dir(y, 0.45 - 0.18 * u), dir(s * (1.45 + 0.85 * u), 0.02 - 0.12 * u), dir(s * (2.1 + 0.6 * u), -0.32), dir(s * 2.95, -0.42)], rr(0.021, 0.026), i + (s > 0 ? 1 : 0), (v) => 1.045 + 0.035 * Math.sin(Math.PI * v)); } }
    for (let i = 0; i < 6; i++) lock([dir(part, 1.3 - i * 0.035), dir(0.22 - i * 0.03, 1.0 - i * 0.02), dir(-0.28 - i * 0.05, 0.72 + i * 0.03), dir(-0.78 - i * 0.03, 0.42 + i * 0.05), dir(-1.2, 0.12 + i * 0.05)], 0.022, i, (u) => 1.05 + 0.05 * Math.sin(Math.PI * u));
    const b = skull(dir(Math.PI, -0.3), 1.22); for (let i = 0; i < 5; i++) { const R = 0.066 - i * 0.0135; rope(Array.from({ length: 12 }, (_, k) => { const a = k / 12 * 6.2832; return [b.x + R * Math.cos(a), b.y + R * Math.sin(a), b.z - i * 0.011]; }), 0.0205, H[i % 3], still, { closed: true, seg: 40, around: 10 }); } ball(0.05, H[2], [b.x, b.y, b.z + 0.015], still);
    for (let i = 0; i < 13; i++) { const y = Math.PI + (i - 6) * 0.2; lock([dir(Math.PI * 0.8, 1.35), dir(y * 0.9 + 0.31, 0.95), dir(y, 0.5), dir(Math.PI + (i - 6) * 0.17, 0.08), dir(Math.PI + (i - 6) * 0.05, -0.27)], 0.026, i, (u) => 1.045 + 0.03 * Math.sin(Math.PI * u)); }
  }
  if (L.hat) { const hm = felt(L.hat[1]), hg = G([0, 0, -0.012], still); hg.rotation.x = -0.12;
    if (L.hat[0] === 'bowler') { lathe([[0.001, 0.115], [0.3, 0.112], [0.318, 0.124], [0.3, 0.136], [0.236, 0.142], [0.236, 0.2], [0.2, 0.275], [0.1, 0.315], [0.001, 0.32]], hm, [0, 0, 0], hg); lathe([[0.2, 0.14], [0.241, 0.14], [0.241, 0.172], [0.2, 0.174]], stuff({ color: '#2a1c15', roughness: 0.8 }), [0, 0, 0], hg); }
    if (L.hat[0] === 'baker') { lathe([[0.001, 0.1], [0.226, 0.1], [0.23, 0.11], [0.226, 0.2], [0.001, 0.2]], hm, [0, 0, 0], hg); for (let i = 0; i < 7; i++) ball(0.125, hm, [0.125 * Math.cos(i * 0.898), 0.265, 0.125 * Math.sin(i * 0.898)], hg, [1, 0.8, 1]); ball(0.17, hm, [0, 0.3, 0], hg, [1, 0.6, 1]); }
    if (L.hat[0] === 'cap') { ball(0.245, hm, [0, 0.13, -0.005], hg, [1, 0.62, 1]); const pk = ball(0.16, hm, [0, 0.13, 0.19], hg, [1, 0.14, 0.75]); pk.rotation.x = 0.22; ball(0.018, hm, [0, 0.285, 0], hg); }
    if (L.hat[0] === 'beret') { const q = ball(0.26, hm, [0.045, 0.17, -0.02], hg, [1, 0.38, 1]); q.rotation.z = -0.24; } }
  if (L.beard) for (let i = 0; i < 9; i++) { const a = (i - 4) * 0.2; lock([dir(a * 1.5, -0.62 + 0.09 * Math.abs(i - 4)), dir(a * 1.2, -0.86), dir(a * 0.8, -1.12)], 0.034, i, (u) => 1.03 + 0.12 * u); }
  bake(still);
  // what moves in the face
  const ink = stuff({ color: L.hair[2], roughness: 0.7 }), mouthM = stuff({ color: col(L.blush).multiplyScalar(0.62), roughness: 0.7 });
  const eyes = [-1, 1].map((s) => { const g = G([0, 0, 0], h), o = G([0, 0, 0], g), z = on(s * 0.068, 0.014); ball(0.0205, bead, [0, 0, 0], o, [0.86, 1.18, 0.5]).castShadow = false; ball(0.0052, glint, [0.0055, 0.009, 0.0098], o).castShadow = false; const shut = rope([[-0.022, 0.004, -0.003], [-0.01, -0.005, 0.002], [0.01, -0.005, 0.002], [0.022, 0.004, -0.003]], 0.0042, ink, G([0, 0, 0], g), { seg: 14, around: 8 }).parent; g.position.copy(z); g.rotation.set(-0.06, s * 0.36, 0); return { g, o, shut, s }; });
  const brows = [-1, 1].map((s) => { const z = on(s * 0.07, 0.074), g = G([z.x, z.y, z.z + 0.002], h); g.rotation.y = s * 0.38; rope([[-0.032, -0.003, -0.004], [-0.011, 0.005, 0.001], [0.011, 0.005, 0.001], [0.032, -0.003, -0.004]], (u) => 0.0078 - 0.0032 * Math.abs(u - 0.5 - s * -0.2), ink, g, { seg: 14, around: 8 }); return { g, s, y: z.y }; });
  const mz = on(0, -0.094), mouth = G([0, mz.y, mz.z + 0.0005], h), ml = Array.from({ length: 9 }, (_, i) => { const x = (i / 8 - 0.5) * 0.058; return [x, 1 - (x / 0.029) ** 2, on(x, -0.094).z - mz.z]; }); let was = '';
  const face = ({ blink = 0, look = [0, 0], brow = 0, lift = 0, mood = 0 } = {}) => {
    for (const e of eyes) { const q = on(e.s * 0.068 + look[0] * 0.011, 0.014 + look[1] * 0.01); e.g.position.copy(q); const open = 1 - clamp(blink); e.o.visible = open > 0.22; e.o.scale.y = Math.max(0.2, open); e.shut.visible = open <= 0.22; }
    for (const b of brows) { b.g.rotation.z = b.s * -(brow + 0.35) * 0.4; b.g.position.y = b.y + lift * 0.012 + Math.abs(brow) * 0.004; }
    const k = mood.toFixed(2); if (k !== was) { was = k; for (const m of [...mouth.children]) { m.geometry.dispose(); mouth.remove(m); } rope(ml.map(([x, y]) => { const Y = -y * mood * 0.015 + mood * 0.007; return [x, Y, on(x, -0.094 + Y).z - mz.z + 0.0012]; }), 0.0046, mouthM, mouth, { seg: 18, around: 8 }); }
  }; face();
  return { h, face };
}

/**
 * Somebody who stands at `at` and looks along +z, turned by `turn`.
 * pose({ hip:[x,y,z], lean, twist, roll, head:[x,y,z], face:{…}, l, r, footL, footR }) sets everything at once.
 *   l, r: { p: point in the world, axis: what the hand holds runs along this, open: 0 closed … 1 flat, bend: where the
 *   elbow goes, z: where the hand points, wrist } or nothing: the arm hangs. An arm that is raised needs `p` in front of the
 *   body (about 0.2 to 0.35) and `bend` mostly downwards, [±0.75, -0.8, -0.1].
 *   face: { blink, look: [x, y], brow, lift, mood: -1 … 1 }.   at.l, at.r: where the hands ended up, for what they carry.
 * `plain: true` leaves out the wool: for people far off, who come in numbers.
 */
export function person(who, at, { turn = 0, scale = 1.45, to, plain } = {}) {
  const L = { ...EXAMPLE, ...who }, g = G(at, to); g.scale.setScalar(scale); g.rotation.y = turn; const wool = felt(L.coat), legM = felt(L.legs), skin = stuff({ color: L.skin, roughness: 0.62 }, grain), boot = stuff({ color: L.boot, roughness: 0.6 }, { scale: 18, bump: 0.3, vary: 0.2 });
  // the trunk: its foot is the hip
  const b = G([0, 0.583, 0], g), cloth = G([0, 0, 0], b), hm = L.hem, m = L.short ? 0.2 : 0.178;
  lathe([[0.001, -0.17], [hm - 0.03, -0.172], [hm, -0.15], [(hm + m) / 2 + 0.006, -0.02], [m, 0.12], [0.183, 0.25], [0.172, 0.35], [0.12, 0.425], [0.06, 0.45], [0.001, 0.452]], wool, [0, 0, 0], cloth, [1, 1, 0.84]); for (const s of [-1, 1]) ball(0.082, wool, [s * 0.128, 0.348, 0], cloth, [1, 0.92, 0.95]);
  for (const s of [-1, 1]) { const q = G([s * (hm * 0.5), -0.045, 0.84 * (hm * 0.72)], cloth); q.rotation.set(-0.3, s * 0.52, 0); mesh(new T.CapsuleGeometry(0.012, 0.062, 4, 10), wool, [0, 0.034, 0.008], q).rotation.z = Math.PI / 2; }
  if (!plain) fuzz(cloth, { per: 15000, len: 0.017, w: 0.0015 }, cloth); const hard = G([0, 0, 0], b); for (const y of [-0.06, 0.05, 0.16, 0.265]) { const R = y < 0.12 ? m + (hm - m) * Math.pow((0.12 - y) / 0.27, 1.25) : 0.182; ball(0.0175, brass, [0, y, 0.84 * R + 0.012], hard, [1, 1, 0.45]); }
  bake(cloth); bake(hard);
  const ring = curve(Array.from({ length: 12 }, (_, i) => { const a = i / 12 * 6.2832; return [Math.cos(a) * 0.122, 0.452 + 0.012 * Math.sin(a * 2 + 1), Math.sin(a) * 0.112]; }), true); // the scarf hides the neck
  knit((u, v) => { const p = ring.getPointAt(v), t = ring.getTangentAt(v), n = V(p.x, 0.02, p.z).normalize(); return { p: p.add(V(0, (u - 0.5) * 0.105, 0)).addScaledVector(n, 0.026 - 0.07 * (u - 0.5) ** 2), n, t }; }, 5, 44, 0.029, (u, v) => L.scarf[Math.floor(v * 14) % 2], b);
  const tail = G([-0.075, 0.42, 0.125], b), tc = curve([[0, 0, 0], [0, -0.07, 0.03], [0, -0.15, 0.036], [0, -0.23, 0.045]]); knit((u, v) => ({ p: tc.getPointAt(v).add(V((u - 0.5) * 0.08, 0, 0)), n: V(0, 0.05, 1).normalize(), t: tc.getTangentAt(v) }), 4, 14, 0.026, (u, v) => L.scarf[Math.floor(v * 5) % 2], tail);
  const neck = G([0, 0.52, 0.006], b), hd = headOf(G([0, 0.168, 0.008], neck), L);
  const arms = [-1, 1].map((s) => { const q = { s, a: piece(ARM[0], 0.068, 0.06, wool, g, !plain), f: piece(ARM[1] - 0.095, 0.06, 0.057, wool, g, !plain), h: hand(skin, s, g) }; knit((u, v) => { const a = v * 6.2832, n = V(Math.cos(a), 0, Math.sin(a)); return { p: n.clone().multiplyScalar(0.056 - 0.006 * u).add(V(0, ARM[1] - 0.09 + u * 0.05, 0)), n, t: V(-Math.sin(a), 0, Math.cos(a)) }; }, 3, 18, 0.024, () => L.scarf[0], q.f); return q; });
  const legs = [-1, 1].map((s) => { const f = G([0, 0, 0], g); f.userData.live = true; ball(0.078, boot, [0, 0.006, 0.042], f, [0.88, 0.72, 1.42]); ball(0.066, boot, [0, 0.004, -0.02], f, [0.95, 0.82, 1]); bake(f); const c = piece(LEG[1], 0.07, 0.056, legM, g); rope([[0, LEG[1] - 0.075, 0], [0, LEG[1] - 0.035, 0], [0, LEG[1] + 0.005, 0]], 0.066, boot, c, { seg: 10 }); mesh(new T.TorusGeometry(0.064, 0.014, 10, 30), felt(L.scarf[1]), [0, LEG[1] - 0.095, 0], c).rotation.x = Math.PI / 2; return { s, t: piece(LEG[0], 0.082, 0.07, legM, g), c, f }; });
  const P = { at: { l: V(), r: V() }, g, b, neck, head: hd.h, tail, scale };
  /** where a point of the trunk is in the world, if they stand straight */
  P.world = (x, y, z) => { g.updateWorldMatrix(true, false); return g.localToWorld(V(x, 0.583 + y, z)); };
  const local = (v) => g.worldToLocal(v.clone());
  P.pose = (o = {}) => {
    const hip = V(...(o.hip ?? [0, 0, 0])).add(V(0, 0.583, 0)); b.position.copy(hip); b.rotation.set(o.lean ?? 0, o.twist ?? 0, o.roll ?? 0); neck.rotation.set(...(o.head ?? [0, 0, 0])); tail.rotation.set(-(o.lean ?? 0) * 0.9 + (o.swing ?? 0), 0, -(o.roll ?? 0)); hd.face(o.face); g.updateWorldMatrix(true, true);
    const inG = (v) => v.applyEuler(b.rotation).add(hip);
    for (const q of legs) { const f = V(...((q.s < 0 ? o.footL : o.footR) ?? [q.s * 0.09, 0, 0])), top = V(hip.x + q.s * 0.078, hip.y - 0.045, hip.z), an = f.clone().add(V(0, 0.075, -0.012)), k = joint(top, an, LEG, V(q.s * 0.25, 0, 1), 'leg'); q.f.position.set(f.x, f.y + 0.05, f.z); lay(q.t, top, k); lay(q.c, k, an); }
    for (const q of arms) {
      const w = q.s < 0 ? o.l : o.r, S = inG(V(q.s * 0.142, 0.345, 0)), hold = w?.p, H = hold ? local(hold) : inG(V(...(w?.at ?? [q.s * 0.315, -0.2, 0.05]))), what = `${L.name}: ${q.s < 0 ? 'left' : 'right'} arm`;
      const d3 = (v) => local(g.localToWorld(V(0, 0, 0)).add(v)).normalize(), turned = (v) => v.applyEuler(b.rotation), ax = hold ? d3(w.axis ?? UP) : turned(V(0.15 * q.s, 0.35, 1)).normalize();
      const out = w?.bend ? V(...w.bend) : hold ? V(q.s * 0.75, -0.75, -0.35) : V(q.s * 0.2, -0.2, -1), ahead = turned(V(0, 0.1, 1)).normalize(), LA = [ARM[0], ARM[1] - 0.045], far = (LA[0] + LA[1]) * 0.995;
      // the hand looks where the forearm points, as far as what it holds allows, and never bends at the wrist more than a wrist does
      let z = V().subVectors(H, S).normalize(), W, E; const aim = w?.z ? d3(w.z) : null;
      for (let n = 0; n < 5; n++) {
        W = H.clone().addScaledVector(z, -WRIST); const near = V().subVectors(W, S); if (near.length() > far) near.setLength(far); E = joint(S, S.clone().add(near), LA, out, what); const f = V().subVectors(W, E).normalize();
        const al = f.dot(ax), t = f.clone().addScaledVector(ahead, 0.8 * al * al); if (aim) { t.addScaledVector(ax, -t.dot(ax)).normalize(); t.lerpVectors(aim, t, w.free ?? 0); } t.addScaledVector(ax, -t.dot(ax)).normalize(); const an = f.angleTo(t), most = w?.wrist ?? 0.85;
        if (an > most) t.copy(f.clone().multiplyScalar(Math.sin(an - most)).addScaledVector(t, Math.sin(most)).divideScalar(Math.sin(an)).normalize()); z = n ? z.lerp(t, 0.7).normalize() : t;
      }
      W = H.clone().addScaledVector(z, -WRIST); E = joint(S, W, LA, out, what); const y = ax.clone().addScaledVector(z, -ax.dot(z)).normalize(), x = V().crossVectors(y, z);
      P.bent = Math.max(P.bent ?? 0, V().subVectors(W, E).normalize().angleTo(z));
      lay(q.a, S, E); lay(q.f, E, W); q.h.position.copy(H); q.h.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z)); const open = w?.open ?? (hold ? 0 : 0.62); q.h.userData.curl(1 - 0.93 * clamp(+open)); P.at[q.s < 0 ? 'l' : 'r'].copy(g.localToWorld(H.clone()));
    }
  };
  /** the hand itself, for what it carries, and a direction as this person sees it */
  P.hand = { l: arms[0].h, r: arms[1].h }; P.way = (x, y, z) => V(x, y, z).applyQuaternion(g.quaternion);
  // what `check` measures: every part a line with a thickness, kept in the group it moves with (references/selfcheck.md)
  const two = (l, f) => l.flatMap((q) => f(q, q.s < 0 ? 'left' : 'right'));
  g.userData.body = { name: L.name, scale, skin: cloth, limbs: [
    { is: 'body', n: b, a: [0, 0.02, 0], b: [0, 0.32, 0], r: m * 0.84 }, { is: 'head', n: hd.h, a: [0, 0, 0], b: [0, 0, 0], r: 0.19 },
    ...two(arms, (q, s) => [{ is: 'upper arm', s, n: q.a, a: [0, 0, 0], b: [0, ARM[0], 0], r: 0.062 }, { is: 'forearm', s, n: q.f, a: [0, 0, 0], b: [0, ARM[1] - 0.045, 0], r: 0.056 }, { is: 'hand', s, n: q.h, a: [0, 0, -WRIST], b: [0, 0, 0.01], r: 0.036, fingers: q.h.children.filter((c) => c.geometry?.type === 'CapsuleGeometry') }]),
    ...two(legs, (q, s) => [{ is: 'thigh', s, n: q.t, a: [0, 0, 0], b: [0, LEG[0], 0], r: 0.074 }, { is: 'shin', s, n: q.c, a: [0, 0, 0], b: [0, LEG[1], 0], r: 0.06 }, { is: 'foot', s, n: q.f, a: [0, 0.006, 0], b: [0, 0.006, 0.08], r: 0.066, sole: 0.056 }]),
  ] };
  g.traverse((q) => { q.userData.own = true; if (q.isInstancedMesh) q.frustumCulled = false; }); P.pose(); return P;
}
/** a blink now and then, always at the same times */
export const blinks = (t, o = 0) => { const q = ((t + o) % 3.1 + 3.1) % 3.1; return q < 0.17 ? Math.sin(q / 0.17 * Math.PI) * 1.15 : 0; };

/** walking from a to b between t0 and t1. The feet stay where they are put down. Gives the pose, to be added to */
export function walk(p, t, a, b, t0, t1, o = {}) {
  const A = V(...a), B = V(...b), D = A.distanceTo(B), n = o.n ?? Math.max(1, Math.round(D / (0.25 * p.scale) / 2 * 2) / 2), k = clamp((t - t0) / (t1 - t0)), e = 0.12, q = k < e ? k * k / (2 * e) : k > 1 - e ? 1 - e - (1 - k) * (1 - k) / (2 * e) : k - e / 2, u = q / (1 - e);
  p.g.position.copy(A).lerp(B, u); if (!o.keepTurn) p.g.rotation.y = Math.atan2(B.x - A.x, B.z - A.z);
  const st = D / n / 2 / p.scale, amp = Math.min(smooth(0, 0.1, k), smooth(1, 0.9, k)), ph = u * n, foot = (o2) => { const f = ((ph + o2) % 1 + 1) % 1; return f < 0.5 ? [0, st * (0.5 - 2 * f)] : [Math.sin((f - 0.5) * 2 * Math.PI) * 0.075, st * (-0.5 + 2 * (f - 0.5))]; };
  const L = foot(0.25), R = foot(0.75), w = 2 * Math.PI * ph;
  return { hip: [0.012 * Math.sin(w) * amp, -0.045 * amp - 0.012 + 0.012 * Math.cos(2 * w) * amp, 0], roll: 0.035 * Math.sin(w) * amp, twist: 0.07 * Math.cos(w) * amp, lean: 0.05 * amp, swing: 0.12 * Math.sin(2 * w) * amp, footL: [-0.085, L[0] * amp, L[1] * amp], footR: [0.085, R[0] * amp, R[1] * amp], l: { at: [-0.32, -0.17, 0.03 - 0.13 * Math.cos(w) * amp] }, r: { at: [0.32, -0.17, 0.03 + 0.13 * Math.cos(w) * amp] } };
}
/** one pose going over into another, k 0 … 1 */
export const blend = (a, b, k) => { const o = { ...a, ...b }; for (const q of ['hip', 'footL', 'footR', 'head']) if (a[q] && b[q]) o[q] = a[q].map((v, i) => v + (b[q][i] - v) * k); for (const q of ['lean', 'twist', 'roll', 'swing']) o[q] = (a[q] ?? 0) + ((b[q] ?? 0) - (a[q] ?? 0)) * k; return o; };
/**
 * A hand (s: -1 left, 1 right) that lets go of `held`: it comes away, and sinks to hang. k 0 … 1. `open` first, a moment before k
 * begins (0 → 0.9 → 0.6), and let the body answer: a hand that is simply gone from a thing looks broken.
 */
export const drop = (P, s, held, k, open = 0.62, at = [s * 0.315, -0.19, 0.05]) => ({ p: held.clone().lerp(P.world(...at), k).addScaledVector(P.way(s * 0.35, 0, 0.8), 0.1 * Math.sin(Math.PI * k)), axis: V(0, 1, 0).lerp(P.way(s * 0.15, 0.35, 1), smooth(0, 0.75, k)), open, bend: [s * (0.6 - 0.45 * k), -0.9 + 0.6 * k, -0.2 - 0.8 * k] });
