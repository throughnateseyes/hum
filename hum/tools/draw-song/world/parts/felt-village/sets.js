/** Where the felt village is seen from: snow to walk on, falling snow, a fence, a room. */
import { T, V, col, rnd, rr, reseed, noise, stuff, felt, wood, lit, mesh, ball, box, curve, rope, hairs, hairMat, fuzz, knit, snowSlab, bake, smooth } from 'hum-world';
import { letter, walk, setLine, cam } from 'hum-world';
import { C, G, snow, SNOW, glass, setGround, ground, brush, hut, sky, lathe, BEAT } from './world.js';
export const hills = (o = {}) => (x, z) => { let y = noise(x * 0.45, z * 0.45, 3) * 0.16 + noise(x * 1.7, z * 1.7, 8) * 0.045 + noise(x * 6, z * 6, 2) * 0.008; const f = o.flat?.(x, z) ?? 0; y = T.MathUtils.lerp(y, noise(x * 4, z * 4) * 0.014, f); y += T.MathUtils.smoothstep(-z, 2.5, 13) * 0.55 * (o.rise ?? 1); for (const [a, b, w, d, h] of o.heaps ?? []) { const q = Math.hypot((x - a) / w, (z - b) / d) * (1 + noise(x * 1.3, z * 1.3, 6) * 0.16); if (q < 1.25) y += h * (1 - T.MathUtils.smoothstep(q, 0.12, 1.25)) * (1 + noise(x * 2.4, z * 2.4, 9) * 0.12); } return y; };
/** snow to walk on. words: [[row, x, z, em]] melt into it as they are sung; steps: [[x, z, angle, size]] */
export function field({ x: [xa, xb], z: [za, zb], res = 0.06, words = [], steps = [], far = true, melt = (r, n) => r.at[n] }) {
  const uT = { value: 0 }; C.moves.push((t) => { uT.value = t; });
  const mat = words.length ? stuff({ color: SNOW, roughness: 0.9, sheen: 0.4, sheenColor: col('#bcd0ff') }, { scale: 22, bump: 0.35, vary: 0.03, sparkle: 9, extra: (s) => {
    s.uniforms.uT = uT;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aD, aT; attribute vec2 aG; uniform float uT; varying float vD, vM;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      float mel = smoothstep(-.06, .5, uT-aT); float wal = smoothstep(.02,.034,aD)*(1.-smoothstep(.052,.068,aD)); objectNormal = normalize(objectNormal - vec3(aG.x,0.,aG.y)*wal*mel*1.5);`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvD=aD; vM=mel; transformed.y -= .07*mel*(1.-smoothstep(.02,.064,aD));');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uT; varying float vD, vM;')
      .replace('#include <opaque_fragment>', `float cr = vM*(1.-smoothstep(.026,.056,vD)); float ho = vM*exp(-vD*vD/.011); outgoingLight = outgoingLight*(1.-.86*cr) + vec3(1.,.37,.06)*(cr*1.5 + ho*.17)*(.94+.06*sin(uT*7.+vOb.x*3.));\n#include <opaque_fragment>`); } }) : snow;
  const bx = words.map(([r, x, z, em]) => { const w = setLine(r.text, 0.44, 0.95).w * em; return [x - w / 2 - 0.3, x + w / 2 + 0.3, z - em * 3.2, z + em * 1.2]; }), inb = (x, z) => bx.some((b) => x > b[0] && x < b[1] && z > b[2] && z < b[3]);
  const lines = (a, b, hot, fine) => { const o = []; for (let q = a; q < b; q += hot.some(([l, h]) => q > l && q < h) ? fine : res) o.push(q); o.push(b); return o; }, xs = lines(xa, xb, bx.map((b) => [b[0], b[1]]), 0.012), zs = lines(za, zb, bx.map((b) => [b[2], b[3]]), 0.015);
  const g = new T.PlaneGeometry(1, 1, xs.length - 1, zs.length - 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, xs[i % xs.length], 0, zs[Math.floor(i / xs.length)]);
  if (words.length) {
    const N = p.count, aD = new Float32Array(N).fill(9), aT = new Float32Array(N), aG = new Float32Array(N * 2), Q = 0.12, grid = new Map(), key = (x, z) => Math.floor(x / Q) + '|' + Math.floor(z / Q);
    for (const [r, x, z, em] of words) { const L = setLine(r.text, 0.44, 0.95), x0 = x - L.w * em / 2, near = {}; for (const [c, lx, n] of L.at) for (const s of letter(c).s) for (const [a, b] of walk(s.p, 0.03, s.c)) { const X = x0 + (lx + a) * em, Z = z - b * em * 1.75, k = key(X, Z), q = [X, Z, melt(r, n) + (lx + a - (near[n] ??= lx)) * 0.05]; grid.has(k) ? grid.get(k).push(q) : grid.set(k, [q]); } r.at.forEach((_, n) => { const m = L.at.filter((q) => q[2] === n), X = x0 + ((m[0][1] + m.at(-1)[1]) / 2 + 0.3) * em; C.bulbs.push({ p: V(X, ground(X, z) + 0.3, z - em * 0.8), c: '#ff9440', k: 0, word: true, live: (t) => 0.42 * smooth(0, 0.5, t - melt(r, n)) }); }); }
    for (let i = 0; i < N; i++) { const x = p.getX(i), z = p.getZ(i); if (!inb(x, z)) continue; let best = 9, B; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of grid.get(key(x + a * Q, z + b * Q)) ?? []) { const d = Math.hypot(q[0] - x, (q[1] - z) / 1.2); if (d < best) { best = d; B = q; } } if (B) { aD[i] = best; aT[i] = B[2]; const l = best || 1; aG[i * 2] = (x - B[0]) / l; aG[i * 2 + 1] = (z - B[1]) / l; } }
    g.setAttribute('aD', new T.BufferAttribute(aD, 1)); g.setAttribute('aT', new T.BufferAttribute(aT, 1)); g.setAttribute('aG', new T.BufferAttribute(aG, 2));
  }
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); let y = ground(x, z); for (const [a, b, r, s] of steps) { if (Math.abs(x - a) > 0.3 || Math.abs(z - b) > 0.3) continue; const dx = (x - a) * Math.cos(r) - (z - b) * Math.sin(r), dz = (z - b) * Math.cos(r) + (x - a) * Math.sin(r), e = Math.hypot(dx / (0.078 * s), dz / (0.135 * s)); if (e < 1.5) y += e < 1 ? -0.06 * Math.sqrt(s) * (1 - e ** 6) : 0.02 * s * (1 - (e - 1) * 2); } p.setY(i, y); }
  g.computeVertexNormals(); const m = mesh(g, mat, [0, 0, 0], C.scene); m.castShadow = false;
  if (far) { const f = new T.PlaneGeometry(90, 40, 220, 100).rotateX(-Math.PI / 2).translate(0, 0, za - 19.9), q = f.attributes.position; for (let i = 0; i < q.count; i++) q.setY(i, ground(q.getX(i), q.getZ(i)) - 0.03 + T.MathUtils.smoothstep(-q.getZ(i), 12, 34) * 2.6); f.computeVertexNormals(); mesh(f, snow, [0, 0, 0], C.scene); }
  return m;
}
/** the rest of the village, far enough to be soft */
export function village(o = {}) {
  const X = o.x ?? 0, k = o.k ?? 1, clear = o.clear ?? (() => false), H = [[-7.5, -7, 1.7, 1.4, '#5e8a80', 0.35], [-4.2, -8.2, 1.6, 1.35, '#c98d3f', 0.2], [-1.2, -7, 1.6, 1.3, '#6d8fa6', 0.1], [1.9, -8.4, 1.7, 1.45, '#a9543f', 0], [4.8, -7.2, 1.7, 1.4, '#c98d3f', -0.2], [7.7, -7.8, 1.7, 1.4, '#8c6aa0', -0.4], [-6, -12.5, 1.9, 1.7, '#b2503f', 0.2], [0.4, -12.5, 1.8, 1.6, '#5e8a80', 0], [6.2, -13, 1.9, 1.7, '#6d8fa6', -0.2], [10.8, -10, 1.9, 1.6, '#b2503f', -0.4], [-10.8, -10, 1.9, 1.6, '#8c6aa0', 0.4]];
  for (const [x, z, w, h, c, r] of H) if (!clear(x + X, z)) hut(x + X, z, w, h, c, r);
  const B = [[-5.6, -4.4, 1.9, 0.62, 0], [-3, -5.6, 1.6, 0.55, 0], [0.3, -4.6, 1.5, 0.5, 18], [3.2, -5.2, 2, 0.66, 0], [5.9, -4.4, 1.7, 0.56, 16], [8.6, -5.4, 2.1, 0.7, 0], [-8.4, -5.4, 2.1, 0.7, 14]]; for (const [x, z, h, r, l] of B) if (!clear(x + X, z)) brush(x + X, z, h, r, ['#2c6a4c', '#3f7f63', '#27614a'][Math.abs(Math.round(x)) % 3], l, 5000 * k);
}
/** it snows: in the box round `at`, blown by wind (metres a second) */
export function fall({ at = [0, 0], w = 9, z: [za, zb] = [-9, 6], n = 900, h = 6, wind = -0.1, k = 1, hide } = {}) {
  reseed(99); const im = new T.InstancedMesh(new T.IcosahedronGeometry(1, 1), stuff({ color: '#f4f8ff' }, { glow: 0.16 }), n), M = new T.Matrix4(), F = []; for (let i = 0; i < n; i++) F.push({ x: rnd(), y: rnd(), z: za + (zb - za) * Math.pow(rnd(), 1.1), r: rr(0.008, 0.017) * k, v: rr(0.35, 0.6) * (1 + Math.abs(wind) * 0.3), a: rr(0.03, 0.12), f: rr(0.7, 1.6), o: rr(0, 6.28) });
  im.frustumCulled = false; im.castShadow = false; C.scene.add(im); const md = (a, b) => ((a % b) + b) % b;
  C.moves.push((t) => { F.forEach((f, i) => { const x = at[0] - w + md(f.x * 2 * w + wind * t * (0.8 + 0.4 * f.a * 8) + f.a * Math.sin(t * f.f + f.o), 2 * w), y = h * md(f.y - (t * f.v) / h, 1) - 0.05, r = hide?.(x, y, f.z) ? 0 : f.r; im.setMatrixAt(i, M.makeScale(r * (1 + Math.abs(wind) * 0.8), r, r).setPosition(x, y + at[1], f.z)); }); im.instanceMatrix.needsUpdate = true; });
}
export const outside = (o = {}) => { sky(); setGround(hills(o)); };
/** a plank fence across x, boards painted cream */
export function fence(x0, x1, z, h = 1.4, cs = ['#f1e6cf', '#eadcc0', '#f4ead6']) { const g = G(), c = cs.map((q) => wood(q, { stretch: [7, 0.6, 7], vary: 0.14 })), w = 0.205; for (let x = x0 + w / 2, i = 0; x < x1; x += w, i++) { const k = h + rr(-0.03, 0.03); box(w * 0.94, k, 0.045, c[i % 3], [x, k / 2, z + rr(-0.006, 0.006)], g, 0.02); } for (const y of [0.35, h - 0.25]) box(x1 - x0, 0.09, 0.05, c[0], [(x0 + x1) / 2, y, z - 0.05], g); for (const x of [x0 - 0.03, x1 + 0.03]) { box(0.15, h + 0.18, 0.15, c[1], [x, h / 2 + 0.09, z], g, 0.02); mesh(snowSlab(0.26, 0.13, 0.26, { hang: 0.03, lump: 0.03, seg: 0.03 }), snow, [x, h + 0.22, z], g); } bake(g); return g; }
// ---------- indoors
export const WALL = -1.2;
/** his room: the hearth in the middle, the window at the left, the lamp at the right. level(t): how high the fire is */
export function room({ level = () => 1, window: win = true, chairs = true, lampOn = () => 1, mantel = true, rug = true } = {}) {
  setGround(() => 0); const g = G(), paper = stuff({ color: '#7f3f35' }, { scale: 6, bump: 0.08, vary: 0.05 }), cream = wood('#e9d9ba', { vary: 0.12 }), fl = ['#8a5a35', '#7d4f2e', '#95633c'].map((c) => wood(c, { stretch: [0.6, 7, 7] }));
  for (let z = -1.2, i = 0; z < 4; z += 0.2, i++) box(11, 0.05, 0.19, fl[i % 3], [0, -0.025, z + 0.1], g, 0.008);
  const wall = (x0, x1, y0, y1) => box(x1 - x0, y1 - y0, 0.12, paper, [(x0 + x1) / 2, (y0 + y1) / 2, WALL - 0.06], g, 0.001), wx = [-3.75, -1.45], wy = [0.78, 2.35];
  if (win) { wall(-5.5, wx[0], 0, 3.2); wall(wx[1], 5.5, 0, 3.2); wall(wx[0], wx[1], 0, wy[0]); wall(wx[0], wx[1], wy[1], 3.2); } else wall(-5.5, 8.5, 0, 3.2);
  for (let i = 0; i < 50; i++) { const x = -5.4 + i * 0.275; if (win && x > wx[0] - 0.05 && x < wx[1] + 0.05) continue; box(0.045, 3.2, 0.01, stuff({ color: '#8f4b3e' }), [x, 1.6, WALL + 0.004], g, 0.002); }
  box(11, 0.16, 0.05, cream, [0, 0.08, WALL + 0.03], g); 
  // the hearth
  const br = ['#9c4a35', '#8b3f2e', '#aa5741', '#7d3a2c'].map((c) => stuff({ color: c }, { scale: 18, bump: 0.5, vary: 0.2 })), mortar = stuff({ color: '#6d5a50' }), W = 1.42, O = 0.88, OH = 1.0;
  box(W - O, 3.2, 0.42, mortar, [-(W + O) / 2, 1.6, WALL + 0.2], g, 0.004); box(W - O, 3.2, 0.42, mortar, [(W + O) / 2, 1.6, WALL + 0.2], g, 0.004); box(2 * O, 3.2 - OH, 0.42, mortar, [0, OH + (3.2 - OH) / 2, WALL + 0.2], g, 0.004);
  for (let y = 0.05, r = 0; y < 3.1; y += 0.105, r++) for (let x = -W + (r % 2 ? 0.0 : 0.12); x < W; x += 0.24) { const a = Math.max(-W, x), b = Math.min(W, x + 0.225); if (b - a < 0.05 || (y < OH && b > -O && a < O)) continue; box(b - a, 0.09, 0.05, br[Math.floor(rnd() * 4)], [(a + b) / 2, y, WALL + 0.42], g, 0.012); }
  const soot = stuff({ color: '#2a1a16', roughness: 1 }); box(2 * O, OH, 0.05, soot, [0, OH / 2, WALL - 0.35], g); for (const s of [-1, 1]) box(0.05, OH, 0.6, soot, [s * O, OH / 2, WALL - 0.08], g); box(2 * O, 0.05, 0.6, soot, [0, OH + 0.02, WALL - 0.08], g);
  box(2 * W + 0.3, 0.09, 0.85, stuff({ color: '#77706e' }, { scale: 9, bump: 0.6 }), [0, 0.045, WALL + 0.62], g, 0.03);
  if (mantel) { box(2 * W + 0.36, 0.1, 0.42, wood('#6d4126'), [0, 1.3, WALL + 0.52], g, 0.02); for (const s of [-1, 1]) box(0.14, 0.16, 0.3, wood('#6d4126'), [s * (W - 0.12), 1.18, WALL + 0.52], g, 0.03); }
  if (win) { const y0 = wy[0], x = (wx[0] + wx[1]) / 2, w = wx[1] - wx[0]; for (const s of [-1, 1]) box(0.13, wy[1] - y0 + 0.24, 0.16, cream, [x + s * (w / 2 + 0.03), (wy[1] + y0) / 2, WALL + 0.02], g, 0.02); box(w + 0.36, 0.14, 0.18, cream, [x, wy[1] + 0.05, WALL + 0.02], g, 0.02); box(w + 0.44, 0.09, 0.34, cream, [x, y0 - 0.03, WALL + 0.08], g, 0.02); for (const y of [y0 + 0.52, y0 + 1.04]) box(w, 0.055, 0.1, cream, [x, y, WALL - 0.08], g, 0.01); for (const s of [-1, 1]) { const c = felt('#3f7a5a'), k = mesh(new T.PlaneGeometry(0.62, 2.1, 40, 4), c, [x + s * (w / 2 + 0.2), 1.42, WALL + 0.16], g), p = k.geometry.attributes.position; c.side = T.DoubleSide; for (let i = 0; i < p.count; i++) p.setZ(i, 0.05 * Math.sin(p.getX(i) * 34)); k.geometry.computeVertexNormals(); } }
  bake(g);
  // logs, embers, flames
  const lg = G(), bark = stuff({ color: '#4a3024' }, { scale: 14, bump: 0.8, stretch: [0.4, 3, 3] }); for (const [a, b] of [[[-0.55, 0.16, -1.12], [0.5, 0.18, -1.0]], [[-0.5, 0.17, -1.3], [0.58, 0.16, -1.28]], [[-0.4, 0.33, -1.22], [0.42, 0.3, -1.1]]]) rope([a, b], 0.085, bark, lg, { seg: 6 }); bake(lg);
  const em = [], im = new T.InstancedMesh(new T.IcosahedronGeometry(1, 0), lit('#ff5a18', 3), 260), M = new T.Matrix4(); for (let i = 0; i < 260; i++) { const r = rr(0.012, 0.035); im.setMatrixAt(i, M.makeScale(r, r * 0.7, r).setPosition(rr(-0.68, 0.68), 0.1 + rr(0, 0.09), rr(-1.36, -0.92))); } im.castShadow = false; C.scene.add(im); C.moves.push((t) => im.material.color.set('#ff5a18').multiplyScalar(0.5 + 2.6 * Math.min(1, level(t)) * (1 + 0.2 * noise(t * 3, 7))));
  for (let i = 0; i < 17; i++) { const x = -0.56 + (i % 9) * 0.14, z = i < 9 ? -1.12 : -1.28, big = 0.3 + 0.36 * Math.exp(-((x) ** 2) * 6) * rr(0.8, 1.2), m = lathe([[0, 0], [0.055, 0.1], [0.072, 0.24], [0.045, 0.55], [0.012, 0.9], [0, 1]], new T.MeshBasicMaterial({ transparent: true, opacity: 0.5, depthWrite: false, blending: T.AdditiveBlending }), [x, 0.18, z], C.scene); m.castShadow = false; const o = rr(0, 9); m.material.color.set(i % 3 === 0 ? '#ffd27a' : '#ff8a2a').multiplyScalar(2.6); C.moves.push((t) => { const l = level(t), h = big * l * (0.75 + 0.5 * noise(t * 4.2 + o, o)); m.visible = h > 0.03; m.scale.set(1.25 * Math.sqrt(l) + 0.01, h * 1.25 + 0.001, 0.8); m.rotation.z = 0.2 * noise(t * 3.1, o * 2); }); }
  if (rug) { const r = G([0, 0.012, 0.75]); const c = ['#a5402f', '#f1e4cc', '#3f7a5a', '#f1e4cc', '#e8a23a']; for (let i = 0; i < 5; i++) { const k = mesh(new T.CylinderGeometry(1.55 - i * 0.28, 1.55 - i * 0.28, 0.012, 60), felt(c[i]), [0, i * 0.006, 0], r); k.scale.z = 0.62; } fuzz(r, { per: 2600, len: 0.03, w: 0.004 }, C.scene); bake(r); }
  if (chairs) for (const s of [-1, 1]) chair(s * 1.35, 0.35, s * -0.42);
  // the standing lamp
  const lp = G([2.15, 0, -0.55]), brass = stuff({ color: '#c79a3c', metalness: 1, roughness: 0.35 }); lathe([[0, 0], [0.17, 0.01], [0.16, 0.04], [0.03, 0.07], [0.018, 0.2], [0.018, 1.5], [0, 1.5]], brass, [0, 0, 0], lp); const sh = mesh(new T.CylinderGeometry(0.17, 0.3, 0.36, 40, 1, true), new T.MeshBasicMaterial({ side: T.DoubleSide }), [0, 1.55, 0], lp); sh.castShadow = false; for (const [y, r] of [[1.37, 0.3], [1.73, 0.17]]) { const q = mesh(new T.TorusGeometry(r, 0.012, 8, 40), brass, [0, y, 0], lp); q.castShadow = false; q.rotation.x = Math.PI / 2; }
  C.moves.push((t) => sh.material.color.set('#ffb45e').multiplyScalar(0.12 + 1.5 * lampOn(t))); C.bulbs.push({ p: V(2.15, 1.6, -0.3), c: '#ffb765', k: 1, live: (t) => 1.5 * lampOn(t) });
  return { lamp: lp, key: { p: [0, 0.5, -0.86], j: [0.9, 0.35, 0.2], c: '#ff9c50', k: (t) => 1.1 + 4.6 * level(t) } };
}
export function chair(x, z, r) { const g = G([x, 0, z]), f = felt('#a9642f'), w = wood('#5a3622'); g.rotation.y = r; box(0.78, 0.16, 0.66, f, [0, 0.3, 0], g, 0.07); box(0.84, 0.86, 0.17, f, [0, 0.72, -0.34], g, 0.08); for (const s of [-1, 1]) { box(0.17, 0.4, 0.68, f, [s * 0.42, 0.42, -0.02], g, 0.08); for (const q of [-1, 1]) box(0.06, 0.2, 0.06, w, [s * 0.32, 0.1, q * 0.24], g, 0.01); } fuzz(g, { per: 3500, len: 0.022, w: 0.0028 }, g); bake(g); return g; }
export const INDOOR = { moonC: '#ffc9a0', moonK: 1.5, moon: [0.25, 0.8, 0.9], domeC: '#8f7cb0', domeK: 0.8, front: true, span: 4.5, mid: [0, 1, 0] };

export { cam };
