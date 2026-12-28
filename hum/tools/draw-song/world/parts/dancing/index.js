/**
 * Bodies that move to music, one or two hundred: `import { troupe, clothed, dance, counts, mirror, gait } from 'hum-world/dancing'`.
 *
 * `troupe` is only a skeleton: hips, chest, head, arms, legs, set anew for every picture. What they are made of is a `look`:
 * shapes hung on the bones. `clothed` is a plain one, for people; a song makes its own (card, wire, glass, brooms, bread).
 * A hundred of them cost hardly more than one, because every shape is drawn once for all.
 */
import { T, V, C, col, stuff, noise, smooth } from 'hum-world';
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), UP = V(0, 1, 0);
/** metres, for somebody 1.72 high */
export const BODY = { hip: 0.95, wide: 0.095, waist: 0.12, chest: 0.36, shoulder: 0.175, neck: 0.075, upper: 0.285, fore: 0.255, thigh: 0.44, shin: 0.42, ankle: 0.085 };
export const BONES = ['hips', 'chest', 'neck', 'head', ...['upper', 'fore', 'hand', 'thigh', 'shin', 'foot'].flatMap((b) => [`${b}L`, `${b}R`])];
/** the middle joint of a limb of two pieces p and q between a and b, bent towards `out`. For any animal's or machine's leg */
export function knee(a, b, p, q, out) { const d = V().subVectors(b, a), L = clamp(d.length(), Math.abs(p - q) + 1e-4, (p + q) * 0.9995); d.normalize(); const k = (p * p - q * q + L * L) / (2 * L), o = V().copy(out).addScaledVector(d, -out.dot(d)).normalize(); return V().copy(a).addScaledVector(d, k).addScaledVector(o, Math.sqrt(Math.max(0, p * p - k * k))); }

// ---------- how somebody stands. Sides are the body's own: `out` is away from its middle, so a pose can be mirrored
/**
 * hip: [to its left, up, forwards] in metres; lean, twist, roll: the hips; chest, head: [forwards, round, sideways] on top
 * l, r: the hand, from its shoulder, in arm's lengths: [out, up, forwards]; el, er: where that elbow goes
 * fl, fr: the foot, from where it stands: [out, up, forwards] in metres; toe: [l, r] how far the heel is up; turn: round itself
 */
const STAND = { hip: [0, -0.02, 0], lean: 0, twist: 0, roll: 0, chest: [0, 0, 0], head: [0, 0, 0], l: [0.2, -0.93, 0.08], r: [0.2, -0.93, 0.08], el: [0.5, -0.3, -0.9], er: [0.5, -0.3, -0.9], fl: [0.02, 0, 0], fr: [0.02, 0, 0], toe: [0, 0], turn: 0 };
export const stand = (o = {}) => ({ ...STAND, ...o });
/** the same with left and right changed over */
export const mirror = (p) => { const o = { ...p }; for (const [a, b] of [['l', 'r'], ['el', 'er'], ['fl', 'fr'], ['wl', 'wr']]) { delete o[a]; delete o[b]; if (p[a]) o[b] = p[a]; if (p[b]) o[a] = p[b]; } if (p.toe) o.toe = [p.toe[1], p.toe[0]]; for (const k of ['twist', 'roll', 'turn']) if (p[k]) o[k] = -p[k]; if (p.hip) o.hip = [-p.hip[0], p.hip[1], p.hip[2]]; for (const k of ['chest', 'head']) if (p[k]) o[k] = [p[k][0], -p[k][1], -p[k][2]]; return o; };
/** between two poses; a foot that goes somewhere else is lifted on the way */
export const between = (a, b, k, step = 0.07) => { const A = stand(a), B = stand(b), o = {}; for (const q of Object.keys(STAND)) o[q] = Array.isArray(A[q]) ? A[q].map((v, i) => v + (B[q][i] - v) * k) : A[q] + (B[q] - A[q]) * k; for (const f of ['fl', 'fr']) { const d = Math.hypot(A[f][0] - B[f][0], A[f][2] - B[f][2]); o[f][1] += Math.sin(Math.PI * k) * Math.min(1, d / 0.18) * step; } return o; };
/**
 * A move: a list of poses, one for each count, repeated. b: which beat it is (`beat(t)`). It arrives ON the count and
 * holds; snap: how much of a beat the way there takes (0.3 sharp, 0.6 easy, 1 flowing). weight: how deep the knees give on
 * every beat, in metres. turnTo: a move that spins ends turned, and goes on from there.
 */
export function counts(list, b, { snap = 0.5, weight = 0.045, step } = {}) {
  const i = Math.floor(b), k = b - i, n = list.length, x = clamp((k - 1 + snap) / snap), at = (j) => list[((j % n) + n) % n], o = between(at(i), at(i + 1), snap < 0.45 ? 1 - (1 - x) ** 3 : x * x * (3 - 2 * x), step);
  const d = k > 0.66 ? smooth(0.66, 1, k) : 1 - smooth(0.02, 0.6, k); o.hip = [o.hip[0], o.hip[1] - weight * d, o.hip[2]]; o.head = [o.head[0] + weight * 2.2 * d, o.head[1], o.head[2]]; return o;
}
const both = (l) => [...l, ...l.map(mirror)];
const low = [0.42, -0.62, 0.42], back = [0.3, -0.75, -0.3];
/** moves to begin with. Most are 4 counts to the right and 4 to the left. A song's own are written the same way */
export const MOVES = {
  // from foot to foot: the one that never looks wrong
  groove: { list: both([{ hip: [-0.09, -0.05, 0], roll: 0.09, twist: -0.12, chest: [0.06, 0.25, -0.13], fl: [0.12, 0, 0], fr: [0.12, 0, 0], l: low, r: back, toe: [0.35, 0] }]), snap: 0.75, weight: 0.06 },
  // out to the side and together
  step: { list: both([{ hip: [-0.17, -0.04, 0], roll: 0.04, chest: [0.04, 0.12, -0.08], fr: [0.36, 0, 0], fl: [-0.02, 0, 0], l: [0.3, -0.7, 0.5], r: [0.55, -0.6, 0.1] }, { hip: [-0.3, -0.03, 0], chest: [0.04, -0.1, 0.06], fr: [0.36, 0, 0], fl: [-0.3, 0, 0.05], l: [0.12, -0.35, 0.6], r: [0.12, -0.35, 0.6], toe: [0.5, 0] }]), snap: 0.6 },
  // an arm that says it: up and out, down across, up, both to the chest
  point: { list: both([{ hip: [0.1, -0.05, 0], roll: -0.1, chest: [0, -0.2, 0.18], r: [0.62, 0.76, 0.1], er: [1, 0, -0.2], l: [0.35, -0.4, 0.1], el: [1, 0, -0.4], fl: [0.16, 0, 0], fr: [0.2, 0, 0], head: [-0.12, -0.35, 0], toe: [0, 0.6] }, { hip: [-0.08, -0.07, 0], roll: 0.08, chest: [0.12, 0.3, -0.1], r: [-0.45, -0.62, 0.5], l: [0.35, -0.4, 0.1], el: [1, 0, -0.4], fl: [0.16, 0, 0], fr: [0.2, 0, 0], head: [0.15, 0.2, 0] }, { hip: [0.1, -0.05, 0], roll: -0.1, chest: [0, -0.2, 0.18], r: [0.62, 0.76, 0.1], er: [1, 0, -0.2], l: [0.35, -0.4, 0.1], el: [1, 0, -0.4], fl: [0.16, 0, 0], fr: [0.2, 0, 0], head: [-0.12, -0.35, 0], toe: [0, 0.6] }, { hip: [0, -0.1, 0], chest: [0.12, 0, 0], l: [-0.2, -0.12, 0.45], r: [-0.2, -0.12, 0.45], el: [1, -0.1, 0], er: [1, -0.1, 0], fl: [0.16, 0, 0], fr: [0.2, 0, 0] }]), snap: 0.38 },
  // both arms overhead, blown from side to side
  wave: { list: both([{ hip: [-0.1, -0.03, 0], roll: 0.1, chest: [-0.08, 0, -0.22], l: [-0.35, 0.9, 0.05], r: [0.45, 0.85, 0.05], el: [0.9, 0.2, 0.2], er: [0.9, 0.2, 0.2], fl: [0.1, 0, 0], fr: [0.1, 0, 0], head: [-0.15, 0, -0.1], toe: [0.5, 0] }]), snap: 1, weight: 0.03 },
  // running on the spot: one knee up on the count, the other foot slides back
  run: { list: both([{ hip: [0, -0.06, 0], chest: [0.18, -0.2, 0], fr: [0, 0.36, 0.2], fl: [0, 0, -0.18], toe: [0.5, 0.2], l: [0.2, -0.35, 0.55], r: [0.25, -0.6, -0.35], el: [0.4, -1, -0.4], er: [0.4, 0, -1] }]), snap: 0.7, weight: 0.05 },
  // clapping on the second and the fourth
  clap: { list: [{ hip: [0.07, -0.03, 0], roll: -0.06, l: [0.55, -0.1, 0.55], r: [0.55, -0.1, 0.55], el: [1, -0.6, 0], er: [1, -0.6, 0], fl: [0.08, 0, 0], fr: [0.08, 0, 0], toe: [0, 0.5] }, { hip: [-0.07, -0.05, 0], roll: 0.06, l: [-0.3, 0, 0.62], r: [-0.3, 0, 0.62], el: [1, -0.6, 0], er: [1, -0.6, 0], fl: [0.08, 0, 0], fr: [0.08, 0, 0], head: [0.12, 0, 0], toe: [0.5, 0] }], snap: 0.6 },
  // down wide and up again
  low: { list: [{ hip: [0, -0.32, -0.06], lean: 0.25, chest: [0.2, 0, 0], head: [-0.3, 0, 0], fl: [0.26, 0, 0], fr: [0.26, 0, 0], l: [0.3, -0.5, 0.5], r: [0.3, -0.5, 0.5], el: [1, 0, 0], er: [1, 0, 0] }, { hip: [-0.08, -0.4, -0.06], lean: 0.25, chest: [0.2, 0.3, 0], head: [-0.3, 0, 0], fl: [0.26, 0, 0], fr: [0.26, 0, 0], l: [0.3, -0.5, 0.5], r: [0.75, 0.2, 0.2], el: [1, 0, 0], er: [1, 0, 0] }, { hip: [0.08, -0.4, -0.06], lean: 0.25, chest: [0.2, -0.3, 0], head: [-0.3, 0, 0], fl: [0.26, 0, 0], fr: [0.26, 0, 0], l: [0.75, 0.2, 0.2], r: [0.3, -0.5, 0.5], el: [1, 0, 0], er: [1, 0, 0] }, { hip: [0, -0.02, 0], chest: [-0.15, 0, 0], l: [0.4, 0.88, 0], r: [0.4, 0.88, 0], el: [1, 0.2, 0], er: [1, 0.2, 0], fl: [0.18, 0, 0], fr: [0.18, 0, 0], toe: [0.3, 0.3] }], snap: 0.55 },
  // forward and back, the hips going round: one, two, three, rest
  basic: { list: [{ hip: [0.06, -0.03, 0.08], roll: -0.12, twist: 0.12, chest: [0, -0.12, 0.13], fl: [0, 0, 0.24], fr: [0, 0, 0] }, { hip: [-0.07, -0.03, 0.02], roll: 0.13, twist: -0.1, chest: [0, 0.1, -0.13], fl: [0, 0, 0.24], fr: [0, 0, 0], toe: [0.4, 0] }, { hip: [0.07, -0.03, 0], roll: -0.12, chest: [0, 0, 0.12], fl: [0, 0, 0], fr: [0, 0, 0], toe: [0, 0.4] }, { hip: [-0.03, -0.02, 0], roll: 0.05, fl: [0, 0, 0], fr: [0, 0, 0] }, { hip: [-0.06, -0.03, -0.08], roll: 0.12, twist: -0.12, chest: [0, 0.12, -0.13], fl: [0, 0, 0], fr: [0, 0, -0.24] }, { hip: [0.07, -0.03, -0.02], roll: -0.13, twist: 0.1, chest: [0, -0.1, 0.13], fl: [0, 0, 0], fr: [0, 0, -0.24], toe: [0, 0.4] }, { hip: [-0.07, -0.03, 0], roll: 0.12, chest: [0, 0, -0.12], fl: [0, 0, 0], fr: [0, 0, 0], toe: [0.4, 0] }, { hip: [0.03, -0.02, 0], roll: -0.05, fl: [0, 0, 0], fr: [0, 0, 0] }].map((p) => ({ l: [0.35, -0.38, 0.52], r: [0.35, -0.38, 0.52], el: [0.8, -0.8, -0.3], er: [0.8, -0.8, -0.3], ...p })), snap: 0.7, weight: 0.02 },
};
/** a move at a beat. own: `(b) => pose` moves, for what isn't in poses: a jump, a headbang */
export const dance = (name, b, o = {}) => { const m = typeof name === 'string' ? (OWN[name] ?? MOVES[name]) : name; if (!m) throw new Error(`There is no move "${name}". There are: ${[...Object.keys(MOVES), ...Object.keys(OWN)].join(', ')}`); return typeof m === 'function' ? m(b, o) : counts(m.list, b, { snap: m.snap, weight: m.weight, ...o }); };
const OWN = {
  /** up between the beats, down on them */
  jump: (b, { high = 0.24, arms = 1 } = {}) => { const k = ((b % 1) + 1) % 1, air = Math.max(0, Math.sin(Math.PI * clamp((k - 0.2) / 0.72))), land = Math.max(smooth(0.2, 0, k), smooth(0.93, 1, k)), up = air * high; return stand({ hip: [0, up - 0.02 - 0.16 * land, 0], lean: 0.12 * land, chest: [0.1 * land - 0.08 * air, 0.08 * Math.sin(b * 1.7), 0], head: [0.25 * land - 0.2 * air, 0, 0], fl: [0.05, up * 1.15, -0.1 * air], fr: [0.05, up * 1.15, -0.12 * air], toe: [air, air], l: [0.45, -0.3 + arms * (0.75 * air + 0.4), 0.35], r: [0.4, -0.3 + arms * (0.95 * air + 0.4), 0.3], el: [1, -0.4, 0], er: [1, -0.4, 0] }); },
  /** wide legs, the whole back down on the beat */
  bang: (b, { deep = 1 } = {}) => { const k = ((b % 1) + 1) % 1, d = k > 0.6 ? smooth(0.6, 1, k) : 1 - smooth(0.05, 0.6, k); return stand({ hip: [0.03 * Math.sin(b * Math.PI / 2), -0.14 - 0.05 * d, -0.08 * d], lean: 0.15 + 0.3 * d * deep, chest: [0.1 + 0.35 * d * deep, 0, 0.05 * Math.sin(b * Math.PI)], head: [-0.35 + 0.95 * d * deep, 0, 0], fl: [0.22, 0, 0.1], fr: [0.24, 0, -0.14], toe: [0, 0.2], l: [0.3, -0.6, 0.45], r: [0.3, -0.6, 0.45] }); },
};

// ---------- the bodies
/**
 * n bodies. look: { bone: [{ geo, mat, c: colour or i => colour, only: i => true }, …] }, see BONES (a limb's shapes begin at its
 * upper joint and run along +y; chest and hips up +y, looking +z; a foot looks +z from its ankle; `limb: …` is all arms and legs).
 * at, turn (round, or a quaternion for those who lie or fly), size: (i, t) => …    pose: (i, t) => a pose (`dance`, `counts`, `stand`). wl, wr in a pose: the hand at a point of the world.
 * Gives back where things are: hand(i, 'l' | 'r'), headAt(i): points; bone(i, name): its matrix, to hang something on.
 */
export function troupe({ n = 1, look, at = () => [0, 0, 0], turn = () => 0, size = () => 1, pose = () => STAND, to = C.scene, shown = () => true, shadow = true }) {
  const ims = {}, B = BODY, mats = Array.from({ length: n }, () => Object.fromEntries(BONES.map((b) => [b, new T.Matrix4()]))), NONE = new T.Matrix4().makeScale(0, 0, 0);
  for (const b of BONES) { const l = [...(look[b] ?? []), ...(look[b.replace(/[LR]$/, '')] && /[LR]$/.test(b) ? look[b.replace(/[LR]$/, '')] : [])]; ims[b] = l.map((o) => { const im = new T.InstancedMesh(o.geo, o.mat, n); im.castShadow = shadow && !o.flat; im.receiveShadow = true; im.frustumCulled = false; im.userData.only = o.only; to.add(im); for (let i = 0; i < n; i++) im.setColorAt(i, col((typeof o.c === 'function' ? o.c(i) : o.c) ?? '#fff')); return im; }); }
  const R = new T.Matrix4(), E = new T.Euler(), Q = new T.Quaternion(), basis = (m, p, y, z) => { const x = V().crossVectors(y, z).normalize(), z2 = V().crossVectors(x, y); return m.makeBasis(x, y, z2).setPosition(p); };
  // (a number: they stand, turned by it; a quaternion: they lie, hang or fly)
  const way = (r, more) => (r.isQuaternion ? r.clone().multiply(Q.setFromAxisAngle(UP, more)) : new T.Quaternion().setFromEuler(E.set(0, r + more, 0)));
  const set = (i, t) => {
    const p = { ...STAND, ...pose(i, t) }, s = size(i, t), M = mats[i], [ax, ay, az] = at(i, t), W = new T.Matrix4().compose(V(ax, ay, az), way(turn(i, t), p.turn), V(s, s, s)), rot = (a, b, c) => new T.Quaternion().setFromEuler(new T.Euler(a, b, c, 'YXZ'));
    const foot = [1, -1].map((q) => { const f = q > 0 ? p.fl : p.fr; return V(q * (B.wide + f[0]), f[1] + B.ankle, f[2] - 0.02); }), hip = V(p.hip[0], B.hip + p.hip[1], p.hip[2]), hq = rot(p.lean, p.twist, p.roll), leg = B.thigh + B.shin, tops = [1, -1].map((q) => V(q * B.wide, -0.02, 0).applyQuaternion(hq));
    // (feet decide: the hips come down as far as both legs need)
    for (const [k, q] of tops.entries()) { const dx = Math.hypot(foot[k].x - hip.x - q.x, foot[k].z - hip.z - q.z), most = foot[k].y + Math.sqrt(Math.max(0.01, (leg * 0.992) ** 2 - dx * dx)) - q.y; if (hip.y > most) hip.y = most; }
    M.hips.compose(hip, hq, V(1, 1, 1)); const waist = V(0, B.waist, 0).applyQuaternion(hq).add(hip), cq = hq.clone().multiply(rot(...p.chest)); M.chest.compose(waist, cq, V(1, 1, 1));
    const nk = V(0, B.chest, 0).applyQuaternion(cq).add(waist), kq = cq.clone().slerp(new T.Quaternion(), 0.35).multiply(rot(...p.head)), hd = V(0, B.neck, 0.012).applyQuaternion(cq.clone().slerp(kq, 0.5)).add(nk); basis(M.neck, nk, V().subVectors(hd, nk).normalize(), V(0, 0, 1).applyQuaternion(cq)); M.head.compose(hd, kq, V(1, 1, 1));
    const inv = p.wl || p.wr ? W.clone().invert() : null;
    [1, -1].forEach((q, k) => {
      const L = q > 0 ? 'L' : 'R', h = q > 0 ? p.l : p.r, e = q > 0 ? p.el : p.er, w = q > 0 ? p.wl : p.wr, S = V(q * B.shoulder, B.chest - 0.055, 0).applyQuaternion(cq).add(waist), al = B.upper + B.fore, H = w ? w.clone().applyMatrix4(inv) : V(q * h[0], h[1], h[2]).multiplyScalar(al).add(S), d = V().subVectors(H, S); if (d.length() > al * 0.985) H.copy(S).addScaledVector(d.normalize(), al * 0.985);
      const J = knee(S, H, B.upper, B.fore, V(q * e[0], e[1], e[2])), a = V().subVectors(J, S).normalize(), f = V().subVectors(H, J).normalize(), side = V().crossVectors(a, f); if (side.lengthSq() < 1e-4) side.set(q, 0, 0); const fr = V().crossVectors(side.normalize(), a), z = V(0, 0, 1);
      basis(M[`upper${L}`], S, a, fr); basis(M[`fore${L}`], J, f, V().crossVectors(side, f)); basis(M[`hand${L}`], H, f, Math.abs(f.z) > 0.9 ? UP : z);
      const t0 = tops[k].clone().add(hip), F = foot[k], K = knee(t0, F, B.thigh, B.shin, V(q * 0.28, 0, 1).applyQuaternion(rot(0, p.twist * 0.5, 0))), th = V().subVectors(K, t0).normalize(), sh = V().subVectors(F, K).normalize(); basis(M[`thigh${L}`], t0, th, z); basis(M[`shin${L}`], K, sh, z);
      const heel = p.toe[k], air = clamp((F.y - B.ankle) * 2.2); M[`foot${L}`].compose(V(F.x, F.y + 0.055 * heel, F.z + 0.02 * heel), rot(0.75 * heel + 0.35 * air, q * 0.2, 0), V(1, 1, 1));
    });
    for (const b of BONES) M[b].premultiply(W);
  };
  const place = (t) => { for (let i = 0; i < n; i++) { const on = shown(i, t); if (on) set(i, t); for (const b of BONES) for (const im of ims[b]) im.setMatrixAt(i, on && (im.userData.only?.(i) ?? true) ? mats[i][b] : NONE); } for (const b of BONES) for (const im of ims[b]) im.instanceMatrix.needsUpdate = true; };
  C.moves.push(place);
  return { n, bone: (i, b) => mats[i][b], hand: (i, s) => V(0, 0.09, 0).applyMatrix4(mats[i][s === 'l' ? 'handL' : 'handR']), headAt: (i) => V(0, 0.12, 0).applyMatrix4(mats[i].head) };
}
/** a tapered, round-ended limb from 0 to L along +y */
export const taper = (L, r0, r1, seg = 14) => { const p = []; for (let i = 0; i <= 6; i++) { const a = -Math.PI / 2 + (i / 6) * Math.PI / 2; p.push(new T.Vector2(r0 * Math.cos(a) + 1e-4, r0 * Math.sin(a))); } for (let i = 1; i < 4; i++) p.push(new T.Vector2(r0 + ((r1 - r0) * i) / 4, (L * i) / 4)); for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI / 2; p.push(new T.Vector2(r1 * Math.cos(a) + 1e-4, L + r1 * Math.sin(a))); } return new T.LatheGeometry(p, seg); };
const pick = (l, i, k) => l[Math.floor((noise(i * 13.7 + k * 5.1, k * 9.3) * 0.5 + 0.5) * 997) % l.length];
/**
 * People in ordinary clothes, no two quite alike: lists of colours for skin, hair, top, legs, shoes. sleeves, trousers: 'long' or
 * 'short'. fat: how thick they are (0.8 thin … 1.3 stout). face: false for people seen from afar.
 */
export function clothed({ skin = ['#f0c4a0', '#c98f68', '#8d5a3b', '#5e3a28'], hair = ['#241813', '#4a2c1c', '#151217'], top = ['#d94f3a', '#f2efe6', '#2f6f8f'], legs = ['#2c3350', '#3b3b40'], shoes = ['#f4f2ec'], sleeves = 'long', trousers = 'long', fat = 1, face = true, mat = {} } = {}) {
  const cloth = mat.cloth ?? stuff({ color: '#fff', roughness: 0.95, sheen: 0.3 }, { scale: 26, bump: 0.25, vary: 0.05 }), sk = mat.skin ?? stuff({ color: '#fff', roughness: 0.6 }, { scale: 8, bump: 0.05, vary: 0.03 }), hr = mat.hair ?? stuff({ color: '#fff', roughness: 0.7 }, { scale: 18, bump: 0.5, vary: 0.2, stretch: [3, 0.6, 3] }), shoe = mat.shoe ?? stuff({ color: '#fff', roughness: 0.6 }, { scale: 20, bump: 0.1, vary: 0.04 }), dark = stuff({ color: '#1a1214', roughness: 0.4 }, { bump: 0, vary: 0 });
  const B = BODY, c = { skin: (i) => pick(skin, i, 1), hair: (i) => pick(hair, i, 2), top: (i) => pick(top, i, 3), legs: (i) => pick(legs, i, 4), shoes: (i) => pick(shoes, i, 5) }, f = fat, L = (pts, sz = 0.72) => { const g = new T.LatheGeometry(new T.SplineCurve(pts.map((p) => new T.Vector2(...p))).getPoints(26), 30); g.scale(1, 1, sz); return g; }, ball = (r, s, p, q = 20) => { const g = new T.SphereGeometry(r, q, Math.round(q * 0.7)); g.scale(...s); g.translate(...p); return g; };
  const cut = 0.6, look = {
    hips: [{ geo: L([[0.001, -0.1], [0.12 * f, -0.09], [0.156 * f, -0.01], [0.13 * f, 0.07], [0.118 * f, 0.15], [0.1 * f, 0.21], [0.001, 0.24]], 0.74), mat: cloth, c: c.legs }],
    chest: [{ geo: L([[0.001, -0.13], [0.13 * f, -0.125], [0.155 * f, -0.09], [0.15 * f, 0.0], [0.158 * f, 0.12], [0.178 * f, 0.24], [0.165 * f, 0.315], [0.085, 0.365], [0.001, 0.375]], 0.66), mat: cloth, c: c.top }],
    neck: [{ geo: taper(B.neck + 0.03, 0.052, 0.05), mat: sk, c: c.skin }],
    head: [{ geo: ball(0.112, [0.93, 1.16, 1.0], [0, 0.112, 0.008], 32), mat: sk, c: c.skin }, { geo: (() => { const g = new T.SphereGeometry(0.121, 32, 22, 0, 6.2832, 0, 1.72); g.scale(0.96, 1.14, 1.04); g.rotateX(-0.5); g.translate(0, 0.122, -0.006); return g; })(), mat: hr, c: c.hair }, { geo: ball(0.062, [1, 1, 1], [0, 0.2, -0.105]), mat: hr, c: c.hair, only: (i) => pick([0, 0, 1], i, 7) }, { geo: ball(0.118, [1.02, 1.25, 0.72], [0, 0.07, -0.055], 24), mat: hr, c: c.hair, only: (i) => pick([1, 0, 0, 1], i, 8) }],
    upper: sleeves === 'long' ? [{ geo: taper(B.upper, 0.058 * f, 0.049 * f), mat: cloth, c: c.top }] : [{ geo: taper(B.upper, 0.05 * f, 0.041 * f), mat: sk, c: c.skin }, { geo: new T.CylinderGeometry(0.068 * f, 0.058 * f, B.upper * cut, 18, 1).translate(0, B.upper * cut * 0.42, 0), mat: cloth, c: c.top }, { geo: ball(0.0595 * f, [1, 1, 1], [0, 0, 0]), mat: cloth, c: c.top }],
    fore: sleeves === 'long' ? [{ geo: taper(B.fore - 0.03, 0.049 * f, 0.042 * f), mat: cloth, c: c.top }] : [{ geo: taper(B.fore, 0.041 * f, 0.03 * f), mat: sk, c: c.skin }],
    hand: [{ geo: (() => { const g = ball(0.047, [0.62, 1.25, 0.95], [0, 0.045, 0]); return g; })(), mat: sk, c: c.skin }, { geo: taper(0.035, 0.013, 0.011, 8).rotateX(0.8).translate(0, 0.03, 0.03), mat: sk, c: c.skin, flat: 1 }],
    thigh: trousers === 'long' ? [{ geo: taper(B.thigh, 0.083 * f, 0.062 * f), mat: cloth, c: c.legs }] : [{ geo: taper(B.thigh, 0.07 * f, 0.054 * f), mat: sk, c: c.skin }, { geo: new T.CylinderGeometry(0.094 * f, 0.086 * f, B.thigh * 0.7, 20, 1).translate(0, B.thigh * 0.36, 0), mat: cloth, c: c.legs }],
    shin: trousers === 'long' ? [{ geo: taper(B.shin - 0.02, 0.062 * f, 0.056 * f), mat: cloth, c: c.legs }] : [{ geo: taper(B.shin, 0.054 * f, 0.036 * f), mat: sk, c: c.skin }, { geo: taper(0.12, 0.041, 0.041).translate(0, B.shin - 0.12, 0), mat: shoe, c: c.shoes }],
    foot: [{ geo: ball(0.062, [0.78, 0.72, 1.75], [0, -0.032, 0.05]), mat: shoe, c: c.shoes }, { geo: ball(0.05, [0.92, 1, 1.05], [0, -0.012, -0.01]), mat: shoe, c: c.shoes }],
  };
  if (face) for (const s of [-1, 1]) look.head.push({ geo: ball(0.0125, [0.85, 1.25, 0.5], [s * 0.04, 0.118, 0.1145], 12), mat: dark, flat: 1 }, { geo: new T.CapsuleGeometry(0.0042, 0.022, 3, 6).rotateZ(Math.PI / 2 - s * 0.12).translate(s * 0.042, 0.152, 0.111), mat: hr, c: c.hair, flat: 1 });
  if (face) look.head.push({ geo: ball(0.0135, [0.9, 0.9, 1], [0, 0.09, 0.121], 12), mat: sk, c: c.skin, flat: 1 }, { geo: new T.TorusGeometry(0.02, 0.0036, 6, 12, 2.2).rotateZ(Math.PI + 0.47).translate(0, 0.07, 0.1135), mat: dark, flat: 1 });
  return look;
}
/** each dancer a little their own: late (a few hundredths of a beat), larger or smaller, and how much they put into it */
export const own = (i, k = 1) => ({ late: 0.05 * k * noise(i * 7.7, 3), size: 1 + 0.07 * k * noise(i * 5.3, 8), much: 1 + 0.25 * k * noise(i * 3.1, 5) });

// ---------- legs of any number
/**
 * Where foot i of n is, as an animal or a machine with legs has come dist metres: { z: before (+) or behind its place, y: up }. Feet stand
 * still on the ground while they are down. stride: metres a step; way: 'walk', 'trot', 'gallop' for four legs. Legs are counted
 * front left, front right, next left, next right …
 */
export function gait(i, n, dist, { stride = 0.6, lift = 0.12, way = 'walk' } = {}) { const PH = n === 2 ? [0, 0.5] : n === 4 ? { walk: [0, 0.5, 0.75, 0.25], trot: [0, 0.5, 0.5, 0], gallop: [0, 0.12, 0.5, 0.62] }[way] : Array.from({ length: n }, (_, k) => ((k % 2) + ((k >> 1) % 2)) % 2 ? 0.5 : 0), down = way === 'walk' ? 0.64 : 0.45, k = (((dist / (stride / down)) + PH[i]) % 1 + 1) % 1; return k < down ? { z: stride * (0.5 - k / down), y: 0, down: true } : { z: stride * (-0.5 + (1 - Math.cos(Math.PI * (k - down) / (1 - down))) / 2), y: lift * Math.sin(Math.PI * (k - down) / (1 - down)), down: false }; }
