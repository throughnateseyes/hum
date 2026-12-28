/**
 * Is anything broken? While `check` moves every frame of a shot into place, this measures: limbs through things and through
 * each other, hands without an arm, things carried that aren't in the hand, feet off the ground, wrists, jumps, people who
 * freeze, things that hang in the air, a lens with something in front. Only what the camera sees counts.
 * What a person is made of is read from `userData.body` (parts/people says how); older ones are recognised by their hands.
 */
import { T, V, col } from './kit.js';
import { solidWorld } from './solid.js';
// (in one closure, as solid.js says)
export const probeWorld = (() => {
const { Solid, between } = solidWorld;

const deg = (a) => Math.round((a * 180) / Math.PI), cm = (m) => `${m < 0.095 ? (m * 100).toFixed(1).replace(/\.0$/, '') : Math.round(m * 100)} cm`, UP = V(0, 1, 0), DOWN = V(0, -1, 0);
const HEAVY = 4; // the solid things are measured in every fourth frame, everything that moves in every one

/* ───────── what a thing is called ───────── */
const colour = (c) => { const h = c.getHSL({}, T.SRGBColorSpace), d = h.l < 0.28 ? 'dark ' : h.l > 0.72 ? 'pale ' : ''; if (h.s < 0.12) return h.l < 0.15 ? 'black' : h.l > 0.85 ? 'white' : `${d}grey`; const x = h.h * 360; if (x >= 14 && x < 45 && (h.l < 0.45 || h.s < 0.45)) return `${d}brown`; return d + (x < 14 || x >= 345 ? 'red' : x < 42 ? 'orange' : x < 68 ? 'yellow' : x < 160 ? 'green' : x < 195 ? 'teal' : x < 255 ? 'blue' : x < 300 ? 'purple' : 'pink'); };
const SHAPE = { RoundedBox: 'box', Box: 'box', Sphere: 'ball', Tube: 'rope', Lathe: 'turned shape', Plane: 'sheet', Cylinder: 'cylinder', Cone: 'cone', Torus: 'ring', Capsule: 'capsule', Icosahedron: 'ball' };
const named = (m, w) => { let n = w?.n; for (let o = m; o && !n; o = o.parent) n = o.name; return n; };
function pieceOf(o, n) { o.tree(); const l = o.m.userData.was; let k = 0, i = 0; if (l) for (; i < l.length - 1; i++) { if (n < k + l[i].c) break; k += l[i].c; } return { i, w: l?.[i], from: k, many: l?.[i]?.c ?? (o.t?.n ?? 0) }; }
function call(o, n, letters) {
  if (letters.has(o.m)) return { key: 'letters', say: `a letter of line ${letters.get(o.m)}` };
  const q = pieceOf(o, n), name = named(o.m, q.w), key = name || `${o.m.uuid}.${q.i}`; if (name) return { key, say: /^(the|a|an|his|her|their) /.test(name) ? name : `the ${name}` };
  const w = q.w ?? (() => { const g = o.m.geometry; if (!g.boundingBox) g.computeBoundingBox(); const s = V().setFromMatrixScale(o.m.matrixWorld), d = g.boundingBox.getSize(V()).multiply(s); return { k: g.type.replace('Geometry', ''), s: [d.x, d.y, d.z] }; })();
  const b = new T.Box3(), t = o.tree(), v = V(); for (let i = q.from; i < Math.min(q.from + q.many, t.n); i++) for (let k = 0; k < 9; k += 3) b.expandByPoint(v.set(t.xyz[i * 9 + k], t.xyz[i * 9 + k + 1], t.xyz[i * 9 + k + 2])); const c = b.getCenter(V()).applyMatrix4(o.back), m = [o.m.material].flat()[0], shade = m.vertexColors ? 'many-coloured' : m.color ? colour(m.color) : '';
  return { key, say: `the ${shade} ${SHAPE[w.k] ?? 'shape'} ${w.s.map((x) => +x.toFixed(2)).join(' × ')} at ${c.toArray().map((x) => x.toFixed(2)).join(', ')}` };
}

/* ───────── who is there ───────── */
/** people put together like ours, before they said themselves what they are made of: each hand can curl, and its arm stands before it */
function old(g) {
  const k = g.children, hands = k.filter((c) => c.userData.curl); if (hands.length !== 2) return null;
  const size = (q) => { const m = q.children.find((c) => c.isMesh && !c.isInstancedMesh), h = m?.geometry; if (!h) return null; if (!h.boundingBox) h.computeBoundingBox(); const r = h.boundingBox.max.x; return { r, L: h.boundingBox.max.y - r }; };
  const b = k[0], neck = b.children.find((c) => c.position.y > 0.5), head = neck?.children[0]?.children[0], limbs = []; if (!head) return null;
  limbs.push({ is: 'body', n: b, a: [0, 0.02, 0], b: [0, 0.32, 0], r: 0.155 }, { is: 'head', n: head, a: [0, 0, 0], b: [0, 0, 0], r: 0.19 });
  hands.forEach((h, i) => { const s = i ? 'right' : 'left', j = k.indexOf(h), f = size(k[j - 1]), a = size(k[j - 2]); if (!f || !a) return; limbs.push({ is: 'upper arm', s, n: k[j - 2], a: [0, 0, 0], b: [0, a.L, 0], r: a.r * 0.92 }, { is: 'forearm', s, n: k[j - 1], a: [0, 0, 0], b: [0, f.L + 0.05, 0], r: f.r * 0.93 }, { is: 'hand', s, n: h, a: [0, 0, -0.1], b: [0, 0, 0.01], r: 0.036, fingers: h.children.filter((c) => c.geometry?.type === 'CapsuleGeometry') }); });
  const legs = k.slice(k.indexOf(hands[1]) + 1); for (let i = 0; i + 2 < legs.length; i += 3) { const s = i ? 'right' : 'left', c = size(legs[i + 1]), t = size(legs[i + 2]); if (c && t) limbs.push({ is: 'foot', s, n: legs[i], a: [0, 0.006, 0], b: [0, 0.006, 0.08], r: 0.066, sole: 0.056 }, { is: 'shin', s, n: legs[i + 1], a: [0, 0, 0], b: [0, c.L, 0], r: c.r * 0.9 }, { is: 'thigh', s, n: legs[i + 2], a: [0, 0, 0], b: [0, t.L, 0], r: t.r * 0.9 }); }
  const cloth = b.children[0], c = cloth.children.find((q) => q.isMesh && !q.isInstancedMesh)?.material.color, props = new Set(); for (const h of hands) h.children.slice(1).forEach((q) => { if (q.geometry?.type !== 'CapsuleGeometry') q.traverse((x) => props.add(x)); });
  g.traverse((q) => { if (!props.has(q)) q.userData.own = true; }); return { name: c ? `the one in ${colour(c)}` : 'somebody', scale: g.scale.x, skin: cloth, limbs };
}
function people(scene) {
  const out = []; scene.traverse((g) => { const b = g.userData.body ?? (g.children.some((c) => c.userData.curl) ? old(g) : null); if (b) out.push({ g, b }); });
  const seen = {}; for (const { b } of out) seen[b.name] = (seen[b.name] ?? 0) + 1; const nth = {};
  return out.map(({ g, b }) => {
    const n = (nth[b.name] = (nth[b.name] ?? 0) + 1), P = { g, name: seen[b.name] > 1 ? `${b.name} (${n})` : b.name, scale: b.scale ?? 1, skin: b.skin, at: new Map(), was: null, still: null };
    P.limbs = b.limbs.map((l) => ({ ...l, a0: l.a, P, la: V(...l.a), lb: V(...l.b), a: V(), b: V(), R: l.r * P.scale, say: `${P.name}: ${l.s ? `${l.s} ` : ''}${l.is}` })); P.arm = (s, is) => P.limbs.find((l) => l.s === s && l.is === is); P.head = P.limbs.find((l) => l.is === 'head'); P.body = P.limbs.find((l) => l.is === 'body');
    P.hands = P.limbs.filter((l) => l.is === 'hand').map((h) => ({ h, f: P.arm(h.s, 'forearm'), u: P.arm(h.s, 'upper arm'), s: h.s, say: `${P.name}: ${h.s} hand`, open: 0, H: V(), z: V(), y: V(), fingers: (h.fingers ?? []).map((m) => ({ m, L: m.geometry.parameters.height ?? m.geometry.parameters.length ?? 0.03, r: m.geometry.parameters.radius ?? 0.0165, a: V(), b: V() })) })); return P;
  });
}

/* ───────── one shot, frame by frame ───────── */
function probe(S, s, { ratio = 16 / 9, fps = 24 } = {}) {
  const P = people(S.scene), letters = new Map(), solid = new Map(), raw = [], movers = new Map(), rest = new Map(), cam = new T.PerspectiveCamera(30, ratio, 0.1, 200), looks = [], lens = V(), numbers = { wrist: [], swallowed: [] }; let middle = false, list = [], frame = 0, eye = null, U;
  for (const w of S.words ?? []) for (const g of w.l) g.traverse((m) => letters.set(m, w.line));
  const own = new Map(); for (const p of P) p.g.traverse((m) => { if (m.userData.own) own.set(m, p); });
  const clear = (m) => { const q = [m.material].flat()[0]; return !q || q.isShaderMaterial || (q.transparent && (q.opacity < 0.95 || q.map)) || q.transmission > 0.3 || m.userData.clear; };
  /** one thing seen wrong in one frame; `size` is how bad, `most` more is worse */
  const bad = (kind, who, t, size, o = {}) => raw.push({ kind, who, t, size, where: o.l ? V().lerpVectors(o.l.a, o.l.b, 0.6) : null, ...o });
  const px = (p, r) => (r * 1080) / (2 * Math.max(0.05, p.distanceTo(cam.position)) * Math.tan((cam.fov * Math.PI) / 360));
  const inside = (p, m = 1) => { const q = p.clone().project(cam); return q.z < 1 && Math.abs(q.x) < m && Math.abs(q.y) < m; };
  /** what stands between the camera and a point */
  const before = (p, gap, skip) => { const d = V().subVectors(p, cam.position), L = d.length(); d.divideScalar(L); let best = null, far = L - gap; if (far <= 0) return null; const r = new T.Ray(cam.position, d), x = V(); for (const o of list) { if (o.clear || skip?.(o.m) || !(o.box.containsPoint(cam.position) || (r.intersectBox(o.box, x) && x.distanceTo(cam.position) < far))) continue; const h = o.ray(cam.position, d, far); if (h) { best = h; far = h.d; } } return best && { ...best, gap: L - best.d }; };
  const kin = (n) => { const l = []; n.traverse((m) => { if (m.userData.own) l.push(m); }); return l; };
  /** the side of a limb that looks at the camera, at u of its length */
  const front = (l, u) => { const c = V().lerpVectors(l.a, l.b, u); return c.addScaledVector(V().subVectors(cam.position, c).normalize(), l.R ?? l.r); };
  const seen = (l, u) => { const L = l.a.distanceTo(l.b) || 1e-6, w = (1.4 * l.R) / L; return [u, u - w, u + w].some((x) => { if (x < -0.01 || x > 1.01) return false; const p = front(l, x); return inside(p) && !before(p, 0.025, l.n && ((m) => (l.mine ??= new Set(kin(l.n))).has(m))); }); };

  const NEXT = { 'upper arm': ['forearm'], forearm: ['hand', 'upper arm'], hand: ['forearm'], thigh: ['shin'], shin: ['foot', 'thigh'], foot: ['shin'], head: ['body'], body: ['head'] };
  /** does a thing cut into the side of a limb that is looked at? How much of that side it covers, close above the skin, 0 … 1; 0 too if nothing of it is to be seen */
  function cuts(p, l, o) {
    const ax = V().subVectors(l.b, l.a), L = ax.length(), eyeward = V().subVectors(cam.position, V().lerpVectors(l.a, l.b, 0.5)).normalize(); if (L < 1e-6) ax.copy(cam.up); ax.normalize(); const side = V().crossVectors(ax, eyeward).normalize(), k = L < l.R ? 1 : 7; let hid = 0, vis = 0, all = 0;
    for (let i = 0; i < k; i++) for (const w of [-0.6, 0, 0.6]) for (const y of k === 1 ? [-0.6, 0, 0.6] : [0]) { const q = V().lerpVectors(l.a, l.b, k === 1 ? 0.5 : i / (k - 1)).addScaledVector(side, w * l.R).addScaledVector(ax, y * l.R).addScaledVector(eyeward, l.R * Math.sqrt(1 - w * w - Math.min(0.6, y * y))); if (!inside(q)) continue; all++; const d = V().subVectors(q, cam.position), far = d.length(), h = o.ray(cam.position, d.divideScalar(far), far - 0.004); if (h && (far - h.d < 2.4 * l.R || o.holds(q))) hid++; else if (!before(q, 0.03)) vis++; }
    if (!hid) return 0; if (vis < 2 && !(NEXT[l.is] ?? []).some((is) => { const e = p.limbs.find((x) => x.s === l.s && x.is === is); return e && (seen(e, 0.5) || seen(e, 0.85)); })) return 0; return hid / all;
  }

  /** is all of a box in the picture? (what runs out of it may be held up out there) */
  const whole = (b) => [b.min.x, b.max.x].every((x) => [b.min.y, b.max.y].every((y) => [b.min.z, b.max.z].every((z) => inside(V(x, y, z), 0.97))));
  const freeze = (p, t) => { if (p.still && t - p.still.t > 1.2) bad('still', p.name, p.still.t, t - p.still.t, { to: t, P: p }); };
  /** where everybody is, in every frame */
  function track(t, cut) {
    for (const p of P) {
      p.there = true; for (let o = p.g; o; o = o.parent) if (!o.visible) p.there = false; p.up = V(0, 1, 0).transformDirection(p.g.matrixWorld).y;
      for (const l of p.limbs) { l.a.copy(l.la).applyMatrix4(l.n.matrixWorld); l.b.copy(l.lb).applyMatrix4(l.n.matrixWorld); }
      const now = new Map(); for (const l of p.limbs) { if (['forearm', 'body', 'head', 'shin'].includes(l.is)) now.set(`${l.s ? `${l.s} ` : ''}${{ forearm: 'elbow', shin: 'knee' }[l.is] ?? l.is}`, l.a.clone()); if (l.is === 'foot') now.set(`${l.s} foot`, l.a.clone()); }
      if (p.head) now.set('face', V(0, 0, 0.2).applyMatrix4(p.head.n.matrixWorld));
      for (const h of p.hands) {
        h.H.setFromMatrixPosition(h.h.n.matrixWorld); h.z.set(0, 0, 1).transformDirection(h.h.n.matrixWorld); h.y.set(0, 1, 0).transformDirection(h.h.n.matrixWorld); now.set(`${h.s} hand`, h.H.clone()); now.set(`${h.s} fingertips`, h.H.clone().addScaledVector(h.z, 0.06 * p.scale));
        for (const f of h.fingers) { f.m.updateWorldMatrix(false, false); f.a.set(0, 0, 0).applyMatrix4(f.m.matrixWorld); f.b.set(0, f.L, 0).applyMatrix4(f.m.matrixWorld); } const tip = h.fingers[2]; if (tip) h.open = 1 - Math.min(1, V().subVectors(tip.b, tip.a).normalize().angleTo(h.z) / 2.45);
        (h.opens ??= []).push([t, h.open, h.H.clone()]);
        if (h.f && p.there) { const f = V().subVectors(h.h.a, h.f.a).normalize(), a = f.angleTo(h.z), x = V().crossVectors(h.y, h.z), side = Math.asin(Math.max(-1, Math.min(1, -f.dot(h.y)))), flex = Math.asin(Math.max(-1, Math.min(1, -f.dot(x)))); h.bent = { a, side, flex }; }
      }
      if (p.head) { let k = 0; p.head.n.traverse((o) => { if (o !== p.head.n) { const e = o.matrix.elements; k += o.visible ? e[12] + 2 * e[13] + 3 * e[5] + e[1] : 7; } }); now.set('look', V(k * 0.4, 0, 0)); }
      const see = p.there && p.limbs.some((l) => inside(l.a) && px(l.a, l.R) > 9); if (see) p.big = Math.max(p.big ?? 0, px(p.body?.a ?? p.g.position, 0.056 * p.scale)); (p.track ??= []).push({ t, now, see }); 
      // nobody is ever quite motionless
      if (!see || cut || !p.still) p.still = { t, now }; else { let most = 0; for (const [k, v] of now) most = Math.max(most, v.distanceTo(p.still.now.get(k))); if (most > 0.0022 * p.scale) { freeze(p, t); p.still = { t, now }; } }
    }
    // everything else that moves by itself; what is carried is found by how it goes along with a hand
    const go = (o) => { if (o.userData.own || letters.has(o) || o.isLight) return; let q = rest.get(o); const e = o.matrix.elements; if (!q) rest.set(o, (q = { m: Float32Array.from(e) })); else if (!movers.has(o) && e.some((x, i) => Math.abs(x - q.m[i]) > 1e-5)) movers.set(o, { o, track: [], from: t }); if (movers.has(o)) return void movers.get(o).track.push({ t, p: V().setFromMatrixPosition(o.matrixWorld), on: o.visible && V().setFromMatrixScale(o.matrixWorld).x > 0.05 }); for (const c of o.children) go(c); };
    for (const c of S.scene.children) go(c); for (const p of P) for (const h of p.hands) for (const c of h.h.n.children) if (!c.userData.own && !c.isLight) { if (!movers.has(c)) movers.set(c, { o: c, track: [], from: t, fast: h }); movers.get(c).track.push({ t, p: V().setFromMatrixPosition(c.matrixWorld), on: c.visible }); }
  }

  /** a rope, a rail, a ring */
  const thin = (o, n) => { const q = pieceOf(o, n).w, d = [...(q?.s ?? o.box.getSize(V()).toArray())].sort((a, b) => a - b); return d[1] < 0.09 || (d[0] < 0.035 && q?.k === 'Torus'); };
  /** what runs through the grip is held, not run into; a thin thing also while the hand opens and closes round it */
  const held = (h, q) => (h.open < 0.5 || thin(q.of, q.n)) && q.p.distanceTo(h.H) < 0.085 * h.h.P.scale;
  /** how far a line goes on behind the triangle it crosses (the shorter end) */
  const beyond = (o, n, f, r) => { const x = o.t.xyz, c = n * 9, A = V(x[c], x[c + 1], x[c + 2]), N = V(x[c + 3], x[c + 4], x[c + 5]).sub(A).cross(V(x[c + 6], x[c + 7], x[c + 8]).sub(A)).normalize().transformDirection(o.back); A.applyMatrix4(o.back); const a = N.dot(V().subVectors(f.a, A)), b = N.dot(V().subVectors(f.b, A)); return a * b > 0 ? 0 : Math.min(Math.abs(a), Math.abs(b)) + r; };
  function limbs(t) {
    for (const p of P) {
      if (!p.there) continue; const theirs = (m) => own.get(m) === p, skin = []; p.skin?.traverse((m) => { if (solid.has(m)) skin.push(solid.get(m)); }); p.skinned = skin;
      const sits = p.body && p.limbs.filter((l) => l.is === 'thigh').some((l) => V().subVectors(l.b, l.a).normalize().y > -0.6);
      // feet: what is under them?
      p.sunk = null; const feet = p.limbs.filter((l) => l.is === 'foot'); if (feet.length && p.up > 0.8 && !sits) {
        const gap = feet.map((l) => { const o = V().lerpVectors(l.a, l.b, 0.35), top = o.clone().addScaledVector(UP, 0.22 * p.scale); let on = null, y = S.ground && !S.ground.none ? S.ground(o.x, o.z) : -1e9; for (const q of list) { if (q.clear || own.has(q.m) || letters.has(q.m) || top.x < q.box.min.x || top.x > q.box.max.x || top.z < q.box.min.z || top.z > q.box.max.z || q.box.min.y > top.y) continue; const r = q.ray(top, DOWN, 3); if (r && top.y - r.d > y) { y = top.y - r.d; on = q.m; } } const low = Math.min(l.a.y, l.b.y) - (l.sole ?? l.r) * p.scale; return { l, g: low - y, on }; }), low = gap.reduce((a, b) => (a.g < b.g ? a : b));
        p.sunk = new Set(gap.filter((q) => q.g < -0.045).map((q) => q.on)); for (const q of gap) if (q.g < -0.045 && inside(q.l.a) && px(q.l.a, -q.g) > 5 && (seen(q.l, 0.3) || seen(p.arm(q.l.s, 'shin') ?? q.l, 0.4))) bad('sinks', q.l.say, t, -q.g, { P: p, l: q.l, at: q.l.a });
        if (low.g > 0.05 && low.g < 1e3 && inside(low.l.a) && seen(low.l, 0.5)) { const b = p.body, on = b && list.some((o) => !o.clear && !own.has(o.m) && o.box.clone().expandByScalar(0.3).containsPoint(b.a) && o.near(b.a, b.a, b.R + 0.12 * p.scale)); if (!on) bad('floats', p.name, t, low.g, { P: p, l: low.l, at: low.l.a }); }
      }
      for (const l of p.limbs) {
        if (px(l.a, l.R) < 7 || !(inside(l.a, 1.05) || inside(l.b, 1.05))) continue; const b = new T.Box3().setFromPoints([l.a, l.b]).expandByScalar(l.R), hand = l.is === 'hand' && p.hands.find((h) => h.h === l), arm = ['hand', 'forearm', 'upper arm'].includes(l.is);
        for (const o of list) {
          if (o.clear || theirs(o.m) || !b.intersectsBox(o.box) || own.has(o.m)) continue; if (!arm && (o.m.userData.soft || (p.sunk?.has(o.m) && ['thigh', 'shin', 'foot'].includes(l.is)))) continue;
          const q = o.near(l.a, l.b, l.R); let into = q ? l.R - q.d : 0; if (!q || into < l.R * 0.6) { const c = V().lerpVectors(l.a, l.b, 0.5); if (!o.holds(c)) continue; into = l.R * 2; }
          if (q && hand && held(hand, q)) continue; if (into < (l.is === 'body' ? 0.55 : l.is === 'head' ? 0.3 : 0.6) * l.R || into < 0.02) continue; const u = q ? q.s : 0.5, cover = cuts(p, l, o); if (!cover && !seen(l, u)) continue;
          if (sits && ['thigh', 'shin', 'foot'].includes(l.is) && o.near(p.body.a, p.body.a, p.body.R + 0.25 * p.scale)) continue;
          bad('cut', l.say, t, into, { P: p, l, cover, deep: into > l.R * 0.95, thin: thin(o, q?.n ?? 0), thing: call(o, q?.n ?? 0, letters), at: q?.p ?? V().lerpVectors(l.a, l.b, 0.5) });
        }
        if (hand) for (const f of hand.fingers) { const r = f.r * p.scale, fb = new T.Box3().setFromPoints([f.a, f.b]).expandByScalar(r); for (const o of list) { if (o.clear || theirs(o.m) || own.has(o.m) || !fb.intersectsBox(o.box)) continue; const q = o.near(f.a, f.b, r * 0.25); if (!q || held(hand, q)) continue; const c = { a: f.a, b: f.b, R: r }, deep = beyond(o, q.n, f, r); if (deep > 1.35 * r && seen(c, q.s)) bad('fingers', hand.say, t, deep, { P: p, l, thing: call(o, q.n, letters), at: q.p }); } }
        // through the own chest, head or other arm
        if (['forearm', 'hand'].includes(l.is) || l.is === 'upper arm') {
          const from = l.is === 'upper arm' ? 0.8 : 0, a = V().lerpVectors(l.a, l.b, from); for (const o of skin) { if (!b.intersectsBox(o.box)) continue; const q = o.near(a, l.b, l.R), deep = !q && o.holds(V().lerpVectors(a, l.b, 0.5)); if ((q && q.d < 0.3 * l.R) || deep) { if (seen(l, q ? from + q.s * (1 - from) : 0.6)) bad('own', l.say, t, q ? l.R - q.d : l.R * 2, { P: p, l, cover: cuts(p, l, o), thing: { key: 'body', say: 'their own body' }, at: q?.p ?? l.b }); break; } }
          if (p.head && l.is !== 'upper arm') { const q = between(l.a, l.b, p.head.a, p.head.b), into = p.head.R + l.R - q.d; if (into > l.R * 1.1 && seen(l, q.s)) bad('own', l.say, t, into, { P: p, l, thing: { key: 'head', say: 'their own head' }, at: p.head.a }); }
          if (l.s === 'left') for (const e of p.limbs) if (e.s === 'right' && ['forearm', 'hand'].includes(e.is) && l.is !== 'upper arm') { const q = between(l.a, l.b, e.a, e.b), into = l.R + e.R - q.d; if (q.d < 0.45 * Math.min(l.R, e.R) + (l.is === 'hand' && e.is === 'hand' ? 0 : 0.1 * l.R) && (seen(l, q.s) || seen(e, q.u))) bad('own', l.say, t, into, { P: p, l, thing: { key: 'arm', say: `their own right ${e.is}` }, at: l.a }); }
        }
        // through somebody else
        for (const O of P) if (O !== p && O.there && (O.hands.length || arm)) { for (const e of O.limbs) { if (P.indexOf(O) < P.indexOf(p) && !['body', 'head'].includes(e.is)) continue; const q = between(l.a, l.b, e.a, e.b), small = Math.min(l.R, e.R), into = l.R + e.R - q.d; if (into > 0 && q.d < Math.max(l.R, e.R) - 0.1 * small && seen(l, q.s)) bad('other', l.say, t, into, { P: p, l, thing: { key: e.say, say: `the ${e.s ? `${e.s} ` : ''}${e.is} of ${O.name}` }, at: V().lerpVectors(l.a, l.b, q.s) }); } }
      }
      // a hand that comes out of something, and no arm to be seen
      for (const h of p.hands) if (h.f && px(h.H, h.h.R) > 7 && inside(h.H)) {
        const hid = [0.9, 0.7, 0.5, 0.3, 0.1].map((u) => { const q = front(h.f, u); return inside(q) ? before(q, 0.02, theirs) : null; }), first = hid.findIndex(Boolean); if (first < 0 || hid.filter(Boolean).length < 3 || hid.slice(first).some((x) => !x) || hid[first].gap > 0.12 || (h.u && seen(h.u, 0.6)) || (h.open < 0.5 && hid[first].of.near(h.H, h.H, 0.085 * p.scale))) continue;
        if (h.fingers.filter((f) => seen({ a: f.a, b: f.b, R: f.r * p.scale }, 0.5)).length > h.fingers.length * 0.4) bad('armless', h.say, t, hid[first].gap, { P: p, l: h.f, cover: 1, thing: call(hid[first].of, hid[first].n, letters), at: h.h.a });
      }
    }
  }

  function camera(t) {
    let near = 0, all = 0, what; for (let x = -3; x <= 3; x++) for (let y = -2; y <= 2; y++) { all++; const p = V(x / 3.2, y / 2.2, 0.5).unproject(cam), w = p.sub(cam.position).normalize(); let far = 0.45; for (const o of list) { if (o.clear) continue; if (!o.box.clone().expandByScalar(0.46).containsPoint(cam.position)) continue; const h = o.ray(cam.position, w, far); if (h) { far = h.d; what = h; } } if (far < 0.45) near++; }
    if (near / all > 0.12) bad('lens', 'the camera', t, near / all, { thing: call(what.of, what.n, letters), at: cam.position.clone() });
    for (const o of list) if (!o.clear && o.box.containsPoint(cam.position) && o.holds(cam.position)) bad('inside', 'the camera', t, 1, { thing: call(o, 0, letters), at: cam.position.clone() }); 
  }

  /** what is carried: does it lie in the hand? */
  function carried(t) {
    for (const q of movers.values()) {
      const a = q.track.at(-1), b = q.track.at(-1 - HEAVY); if (!a?.on || !b?.on || !inside(a.p)) continue; const mine = []; q.o.traverse((m) => { if (solid.has(m) && !m.userData.own) mine.push(solid.get(m)); }); if (!mine.length) continue; const move = V().subVectors(a.p, b.p); q.moves = move.length();
      let best = null; for (const p of P) if (p.there) for (const h of p.hands) { const o = h.opens.at(-1 - HEAVY)?.[2]; if (!o) continue; const go = V().subVectors(h.H, o), along = move.distanceTo(go) < 0.3 * go.length() + 0.001; let gap = 9; for (const m of mine) { if (!m.box.clone().expandByScalar(0.4).containsPoint(h.H)) continue; for (const l of [{ a: h.h.a, b: h.h.b, R: h.h.R }, ...h.fingers.map((f) => ({ a: f.a, b: f.b, R: f.r * p.scale }))]) { const n = m.near(l.a, l.b, Math.min(0.4, gap + l.R)); if (n) gap = Math.min(gap, Math.max(0, n.d - l.R)); } } if (gap < 0.4 && (!best || gap < best.gap)) best = { h, gap, along, moved: go.length(), P: p }; }
      const far = [...P].some((p) => p.there && p.limbs.some((l) => mine.some((m) => m.box.intersectsBox(new T.Box3().setFromPoints([l.a, l.b]).expandByScalar(l.R + 0.03)) && m.near(l.a, l.b, l.R + 0.03))));
      if (best && best.gap < 0.03) q.wasHeld = t; let airy = false; if (q.wasHeld && !far && q.moves < 0.002) airy = !mine.some((m) => { const pos = m.m.geometry.attributes.position; for (let i = 0; i < 40; i++) { const v = V().fromBufferAttribute(pos, Math.floor((i * pos.count) / 40)).applyMatrix4(m.m.matrixWorld); if (list.some((o) => !mine.includes(o) && !own.has(o.m) && o.box.clone().expandByScalar(0.03).containsPoint(v) && o.near(v, v, 0.03))) return true; } return false; });
      if (airy && whole(mine.reduce((b, m) => b.union(m.box), new T.Box3()))) bad('hangs', call(mine[0], 0, letters).say, t, 1, { at: a.p.clone(), thing: call(mine[0], 0, letters) });
      if (best && !far && best.along && best.moved > 0.012 && best.gap > 0.03 && best.gap < 0.25) bad('hover', best.h.say, t, best.gap, { P: best.P, l: best.h.h, thing: call(mine[0], 0, letters), at: a.p.clone() });
      (q.hold ??= []).push({ t, best: best && { say: best.h.say, h: best.h, gap: best.gap, along: best.along, moved: best.moved, P: best.P, open: best.h.open }, touched: far, still: q.moves < 0.002, at: a.p.clone(), mine });
      // and the thing itself: is it pushed into something? (measured 1.2 cm under its skin, so that standing on a shelf is nothing)
      if (best && best.gap < 0.03) for (const m of mine) { const e = edges(m.m); for (const o of list) { if (o.clear || o.m.userData.soft || mine.includes(o) || own.has(o.m) || !o.box.intersectsBox(m.box) || along(o, move)) continue; const hits = []; for (const [i, j] of e) { const A = V(...i).applyMatrix4(m.m.matrixWorld), B = V(...j).applyMatrix4(m.m.matrixWorld), n = o.near(A, B, 1e-5); if (n) hits.push(n); } const hit = hits.length, w = hits.find((n) => n.p.distanceTo(best.h.H) < 0.6 * best.P.scale && !before(n.p, 0.08)); if (w && hit >= Math.max(2, e.length * 0.03)) bad('prop', best.h.say, t, hit / e.length, { P: best.P, l: best.h.h, thing: call(o, w.n, letters), held: call(m, 0, letters), at: w.p }); } }
    }
  }
  /** a thing that moves the same way is part of what is carried */
  const along = (o, move) => { const a = o.box.getCenter(V()), b = o.before4; return b && move.length() > 0.002 && a.sub(b).distanceTo(move) < 0.3 * move.length(); };
  /** once in a shot: which things touch nothing at all, neither the ground nor each other nor the edge of the picture? */
  function adrift(t) {
    const l = [], v = V(), floor = S.ground && !S.ground.none, moving = new Set(); for (const q of movers.values()) if ((q.moves ?? 1) > 0.002) q.o.traverse((m) => moving.add(m)); for (const w of S.words ?? []) for (const g of w.l) moving.add(g);
    S.scene.traverseVisible((m) => { if (!m.isMesh || !m.geometry?.attributes?.position) return; if (m.isInstancedMesh || m.userData.flesh) { if (m.isInstancedMesh ? !m.boundingBox : !m.geometry.boundingBox) (m.isInstancedMesh ? m : m.geometry).computeBoundingBox(); l.push({ b: (m.isInstancedMesh ? m : m.geometry).boundingBox.clone().applyMatrix4(m.matrixWorld), ok: true }); return; } const o = solid.get(m), glow = [m.material].flat()[0].isMeshBasicMaterial; if (!o) return; if (!m.userData.was) return void l.push({ o, n: 0, b: o.box.clone(), ok: own.has(m) || letters.has(m) || o.clear || glow || moving.has(m) }); const T3 = o.tree(); let k = 0; for (const w of m.userData.was) { const b = new T.Box3(); for (let i = k; i < k + w.c; i += Math.max(1, Math.floor(w.c / 60))) for (let e = 0; e < 9; e += 3) b.expandByPoint(v.set(T3.xyz[i * 9 + e], T3.xyz[i * 9 + e + 1], T3.xyz[i * 9 + e + 2]).applyMatrix4(o.back)); l.push({ o, n: k, b, ok: own.has(m) || letters.has(m) || o.clear || glow || moving.has(m) }); k += w.c; } });
    if (l.length > 6000) return; const up = l.map((_, i) => i), root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }; for (const q of l) q.B = q.b.clone().expandByScalar(0.02); const by = [...l.keys()].sort((a, b) => l[a].B.min.x - l[b].B.min.x);
    for (let i = 0; i < by.length; i++) for (let j = i + 1; j < by.length && l[by[j]].B.min.x <= l[by[i]].B.max.x; j++) if (l[by[i]].B.intersectsBox(l[by[j]].B)) up[root(by[i])] = root(by[j]);
    const sets = new Map(); l.forEach((q, i) => { const k = root(i), e = sets.get(k) ?? sets.set(k, { b: new T.Box3(), ok: false, big: null }).get(k); e.b.union(q.b); e.ok ||= q.ok; if (!e.big || q.b.getSize(V()).length() > e.big.b.getSize(V()).length()) e.big = q; });
    for (const e of sets.values()) { if (e.ok || !whole(e.b) || (floor && e.b.min.y < S.ground((e.b.min.x + e.b.max.x) / 2, (e.b.min.z + e.b.max.z) / 2) + 0.04)) continue; const c = e.b.getCenter(V());
      // (a coat a hand's breadth before its wall is hung there; what is higher than one can reach belongs to the sky)
      const room = e.b.clone().expandByScalar(0.3); if (l.some((q) => q.b.intersectsBox(room) && !e.b.containsBox(q.b))) continue; const foot = V(c.x, e.b.min.y - 0.01, c.z); if (!list.some((o) => !o.clear && !own.has(o.m) && o.ray(foot, DOWN, 1.6)) && !(floor && foot.y - S.ground(c.x, c.z) < 1.6)) continue;
      if (px(c, e.b.getSize(V()).length()) < 30 || before(c, e.b.getSize(V()).length() * 0.6 + 0.02)) continue; bad('adrift', call(e.big.o, e.big.n, letters).say, t, e.b.getSize(V()).length(), { thing: call(e.big.o, e.big.n, letters), at: c }); }
  }
  const EDGE = new Map();
  /** lines on a thing, a little under its surface */
  function edges(m) { if (EDGE.has(m)) return EDGE.get(m); const g = m.geometry, p = g.attributes.position, no = g.attributes.normal, ix = g.index, n = (ix ? ix.count : p.count) / 3, out = [], k = 1 / (V().setFromMatrixScale(m.matrixWorld).x || 1), step = Math.max(1, Math.floor(n / 90)); if (!g.boundingBox) g.computeBoundingBox(); const thick = Math.min(...g.boundingBox.getSize(V()).toArray()) / k; const d = Math.min(0.012, thick * 0.25) * k, at = (i) => { const v = V().fromBufferAttribute(p, i); if (no) v.addScaledVector(V().fromBufferAttribute(no, i), -d); return v.toArray(); }; for (let i = 0; i < n; i += step) { const a = ix ? ix.getX(i * 3) : i * 3, b = ix ? ix.getX(i * 3 + 1) : i * 3 + 1; out.push([at(a), at(b)]); } EDGE.set(m, out); return out; }

  return {
    people: P,
    /** the shot stands at t: measure it */
    step(t) {
      S.scene.updateMatrixWorld(true); U = S.cam(t); cam.position.set(...U.eye); cam.up.set(0, 1, 0); cam.lookAt(...U.at); cam.fov = U.fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
      if (eye && eye.distanceTo(cam.position) > 0.35) bad('jump', 'the camera', t, eye.distanceTo(cam.position)); eye = cam.position.clone(); track(t);
      if (frame++ % HEAVY) return; list = []; const go = (o) => { if (!o.visible) return; if (o.isMesh && !o.isInstancedMesh && !o.userData.flesh && o.geometry?.attributes?.position) { let q = solid.get(o); if (!q) { q = new Solid(o); q.clear = clear(o); solid.set(o, q); } q.before4 = q.seen4 === frame - HEAVY ? q.box.getCenter(V()) : null; q.seen4 = frame; list.push(q.now()); } for (const c of o.children) go(c); }; go(S.scene);
      for (const p of P) if (p.there) for (const h of p.hands) if (h.bent && px(h.H, h.h.R) > 9 && inside(h.H) && seen(h.h, 0.5)) numbers.wrist.push([+t.toFixed(2), h.say, deg(h.bent.a), deg(h.bent.side), deg(h.bent.flex), +h.open.toFixed(2)]);
      limbs(t); carried(t); camera(t); if (!middle && t >= (s.from + s.to) / 2) { middle = true; adrift(t); }
    },
    end: () => judge({ S, s, P, raw, movers, numbers, px, letters, last: () => { for (const p of P) freeze(p, s.to); } }),
  };
}

/* ───────── what of it is worth saying ───────── */
const MEND = {
  cut: 'move the hand or the thing until the whole arm has room, or let the arm lie on top',
  armless: 'let the arm come from where it can be seen: over the edge, on top, not through',
  own: 'the elbow further out (`bend`), or the hand further in front of the body',
  other: 'a step more between the two, or an arm that goes round',
  prop: 'lift it over the edge first, then set it down',
  hover: 'put it at `her.at.l` / `her.at.r` after `pose`, by its handle',
  hangs: 'set it down on something, or let the hand keep it',
  floats: '`hip` lower, or the ground where the feet are',
  sinks: 'the feet at the height of the ground: `ground(x, z)`',
  wrist: 'turn or move the thing (`axis`, `z`), or the whole person, until the forearm points where the hand does',
  jump: 'the movement needs a way between the two places; an elbow that flips needs another `bend`',
  still: 'a breath, a shift of the weight, a glance',
  lens: 'the camera further back, or the thing out of its way',
  inside: 'the camera further out',
  adrift: 'let it stand, hang or lean on something, or take it out of the picture',
};
const span = (a, b) => (b - a < 0.05 ? `at ${a.toFixed(2)} s` : `${a.toFixed(1)}–${b.toFixed(1)} s`);
/** findings: what is surely wrong. unsure: places for the eyes. moments: what hands do, for the sheets */
/** what fine() may call a fault, besides the name of the thing */
const CALLED = { lens: 'camera', inside: 'camera', adrift: 'hangs' };
/**
 * Has the shot said that this is meant? Asked of every moment by itself, so one thing that is meant never hides another beside it,
 * nor what comes before or after. A whole person ('her') covers how they stand and move, but no arm or hand that goes through a thing.
 */
const meantBy = (S, who, kind, thing, from, to = from) => (S.fine ?? []).find((q) => {
  const [name, limb = ''] = who.toLowerCase().split(': '), w = q.who.toLowerCase().replace(':', ''), what = q.what.toLowerCase(), it = CALLED[kind] ?? kind, called = it.includes(what);
  if (from < q.from - 0.02 || to > q.to + 0.02 || !(w === name || w.startsWith(`${name} `)) || !(called || (thing ?? '').toLowerCase().includes(what))) return false;
  const left = w.slice(name.length).trim(), side = /left|right/.exec(left)?.[0], part = left.replace(/left|right/, '').trim(), is = limb.replace(/left|right/, '').trim();
  if (!left) return called || !/arm|hand/.test(is);
  return (!side || limb.startsWith(side)) && (!part || part === is || (part === 'arm' && /arm|hand/.test(is)) || (part === 'leg' && /thigh|shin|foot/.test(is)));
});
function judge({ S, s, P, raw: all, movers, numbers, px, last }) {
  last(); const why = new Set(), isMeant = (...a) => { const f = meantBy(S, ...a); if (f) why.add(f.why); return !!f; }, raw = all.filter((q) => !isMeant(q.who, q.kind, q.thing?.say, q.t, q.to));
  const groups = [], open = new Map(), sure = [], unsure = [];
  // what belongs together: the same fault of the same limb with the same thing, with no more than half a second between
  for (const q of raw) { const k = [q.kind, q.who, q.thing?.key].join(), g = open.get(k); if (g && q.t - g.to < 0.55) { g.l.push(q); g.to = Math.max(g.to, q.to ?? q.t); } else { const n = { kind: q.kind, who: q.who, P: q.P, from: q.t, to: q.to ?? q.t, l: [q] }; open.set(k, n); groups.push(n); } }
  for (const g of groups) {
    g.top = g.l.reduce((a, b) => (b.size > a.size ? b : a)); g.times = new Set(g.l.map((q) => q.t)).size; g.cover = g.l.filter((q) => (q.cover ?? 0) >= 0.15).length; g.thing = g.top.thing; const w = g.l.map((q) => q.where).filter(Boolean); g.way = w.length ? new T.Box3().setFromPoints(w).getSize(V()).length() : 0;
    const k = g.kind, still = ['head', 'body'].includes(g.top.l?.is) && g.way < 0.06, scale = g.P?.scale ?? 1; let ok = null;
    if (k === 'cut') ok = g.top.thin || (g.times < 4 && !/arm|hand/.test(g.top.l.is)) ? null : g.cover >= 2 ? 1 : g.times >= 3 && g.l.some((q) => q.deep) && g.way > 0.05 * scale && !still ? 1 : null;
    else if (k === 'own') ok = g.times >= 5 && (g.cover >= 2 || g.way > 0.08 * scale) && g.top.size > 0.75 * g.top.l.R ? 1 : null;
    else if (k === 'other') ok = g.times >= 3 ? 1 : null; else if (k === 'fingers') ok = null; else if (k === 'armless') ok = g.times >= 3 ? 1 : null;
    else if (k === 'prop') ok = g.times >= 2 && g.top.size > 0.05 ? 1 : null; else if (k === 'hover') ok = g.times >= 3 ? 1 : null; else if (k === 'hangs') ok = g.times >= 3 ? 1 : null; else if (k === 'floats' || k === 'sinks') ok = g.times >= 4 ? 1 : null;
    else if (k === 'still') ok = g.top.size > 1.5 ? 1 : null; else if (k === 'lens') ok = g.times >= 2 ? 1 : null; else ok = 1;
    if (ok === 1) sure.push(g); else if (ok === null) unsure.push(g);
  }
  // wrists
  for (const p of P) for (const h of p.hands) {
    let on = null; const shut = () => { if (on && on.n >= 3) (on.most >= 66 && on.n >= 4 ? sure : unsure).push({ kind: 'wrist', who: h.say, P: p, from: on.from, to: on.to, times: on.n, top: { t: on.t, size: on.most, l: h.h }, l: [] }); on = null; };
    for (const [t, w, a] of numbers.wrist) { if (w !== h.say) continue; if (a < 46 || isMeant(h.say, 'wrist', '', t)) { shut(); continue; } on ??= { from: t, most: 0, n: 0 }; on.to = t; on.n++; if (a > on.most) { on.most = a; on.t = t; } } shut();
  }
  // jumps: one frame much further than those around it
  const jumps = (who, l, at, size, o) => { for (let i = 2; i < l.length - 1; i++) { const d = [-1, 0, 1].map((k) => at(l[i + k]).distanceTo(at(l[i + k - 1]))); if (d[1] > size && d[1] > 3.5 * Math.max(d[0], d[2], 0.008) && [l[i - 1], l[i]].every((q) => q.see ?? q.on) && !isMeant(who, 'jump', '', l[i].t)) sure.push({ kind: 'jump', who, from: l[i].t, to: l[i].t, times: 1, top: { t: l[i].t, size: d[1], ...o }, l: [], ...o }); } };
  for (const p of P) { const l = p.track ?? []; if (l.length > 3) for (const k of l[0].now.keys()) if (k !== 'look') jumps(`${p.name}: ${k}`, l, (q) => q.now.get(k) ?? V(), 0.075 * p.scale, { P: p, l: p.limbs.find((x) => x.say === `${p.name}: ${k.replace('elbow', 'forearm').replace('knee', 'shin').replace('fingertips', 'hand').replace('face', 'head')}`) }); }
  // one line for one arm: hand, fingers, forearm and what else went into the same place at the same time
  const lines = [], side = (g) => [g.P?.name, g.kind === 'sinks' ? '' : g.top.l?.s, { cut: 'x', armless: 'x', fingers: 'x' }[g.kind] ?? g.kind, g.kind === 'jump' ? Math.round(g.from * 24) : ''].join().replace(/,[^,]*,jump/, ',,jump');
  for (const g of sure.sort((a, b) => a.from - b.from || b.top.size - a.top.size)) { const o = lines.find((x) => x.key === side(g) && g.P && g.from <= x.to + 0.3); if (o) { o.all.push(g); o.to = Math.max(o.to, g.to); } else lines.push({ key: side(g), from: g.from, to: g.to, all: [g] }); }
  const findings = [];
  for (const x of lines) {
    const g = x.all.find((q) => q.kind === 'cut' && q.top.size >= x.all[0].top.size * 0.6) ?? x.all[0], k = g.kind, name = g.P?.name ?? '', things = [...new Set(x.all.map((q) => q.thing?.say).filter(Boolean))], parts = [...new Set(x.all.filter((q) => q.top.l).map((q) => q.top.l.is))], who = k === 'sinks' ? `${name}: ${x.all.length > 1 ? 'both feet' : `${g.top.l.s} foot`}` : g.top.l && !['still', 'floats', 'jump'].includes(k) ? `${name}: ${g.top.l.s ? `${g.top.l.s} ` : ''}${parts.join(' and ')}` : g.who, worst = ` (worst at ${g.top.t.toFixed(2)})`, more = things.length > 1 ? `, and ${things.length > 2 ? `${things.length - 1} other things` : things.find((q) => q !== g.thing.say)}` : '', most = g.top.size;
    const say = { cut: () => `${parts.length > 1 ? 'go' : 'goes'} through ${g.thing.say}${more}, ${cm(most)} deep${worst}${x.all.some((q) => q.kind === 'armless') ? '; the hand comes out of it with no arm to be seen' : ''}`, armless: () => `comes out of ${g.thing.say} with no arm to be seen${worst}`, own: () => `${parts.length > 1 ? 'go' : 'goes'} through ${g.thing.say}, ${cm(most)}${worst}`, other: () => `${parts.length > 1 ? 'go' : 'goes'} through ${g.thing.say}${more}, ${cm(most)}${worst}`, prop: () => `pushes ${g.top.held.say} through ${g.thing.say}${worst}`, hover: () => `carries ${g.thing.say} without touching it: ${cm(most)} of air between${worst}`, hangs: () => 'was let go and now hangs in the air', floats: () => `stands ${cm(most)} above the ground${worst}`, sinks: () => `${x.all.length > 1 ? 'are' : 'is'} ${cm(most)} in the ground${worst}`, wrist: () => `is bent at the wrist by ${Math.round(most)}°, further than one goes${worst}`, jump: () => `jumps ${cm(most)} from one frame to the next${x.all.length > 1 ? ` (and with it ${[...new Set(x.all.slice(1).map((q) => q.who.replace(`${name}: `, '')))].slice(0, 4).join(', ')})` : ''}`, still: () => `doesn't move at all for ${(x.to - x.from).toFixed(1)} s`, lens: () => `has ${g.thing.say} right in front of the lens (${Math.round(most * 100)}% of the picture)${worst}`, inside: () => `is inside ${g.thing.say}`, adrift: () => 'hangs in the air: nothing under it, over it or beside it' }[k]();
    const bent = unsure.find((q) => q.kind === 'wrist' && q.P === g.P && q.top.l.s === g.top.l?.s && q.from < x.to && q.to > x.from && k !== 'wrist' && /arm|hand/.test(parts.join())); if (bent) bent.said = true;
    findings.push({ kind: k, who, part: g.top.l?.say, from: +x.from.toFixed(2), to: +x.to.toFixed(2), worst: +g.top.t.toFixed(2), at: g.top.at?.toArray?.() ?? null, say: `${span(x.from, x.to)}: ${who}${g.kind === 'jump' || who.includes(': ') || !g.P ? '' : ':'} ${say}${bent ? `. Its wrist is bent ${Math.round(bent.top.size)}° as well` : ''}`, mend: MEND[k] });
  }
  const maybe = unsure.filter((g) => !g.said && g.top.l && (g.times >= 2 || g.top.size > 0.06)).map((g) => ({ kind: g.kind, who: g.top.l.say, part: g.top.l.say, from: +g.from.toFixed(2), to: +g.to.toFixed(2), worst: +g.top.t.toFixed(2), what: g.thing?.say ?? '', size: +g.top.size.toFixed(3), times: g.times }));
  return { findings, maybe, meant: [...why], moments: moments({ s, P, movers, findings, maybe, px }) };
}

/** what to ask of a row; not what was measured there: whoever looks shall find it alone */
const ASK = {
  opens: 'The hand lets go: do the fingers open first, does the hand leave after, does the thing stay where it stands?',
  closes: 'The hand takes hold: does it arrive open, close round the thing, and is the thing really in it?',
  arm: 'Is the arm whole from the shoulder to the hand, the wrist bent no more than a wrist bends, nothing going through anything?',
  rest: 'Does everything stand, hang or lie on something, and nothing go through anything? Is there life in it?',
};
/** what hands and faces do in a shot, as rows of pictures: { title, on, wide, at: [t …], ask, heavy } */
function moments({ s, P, movers, findings, maybe }) {
  const rows = [], keep = (t) => +Math.min(s.to - 0.03, Math.max(s.from + 0.01, t)).toFixed(2), even = (a, b, n = 6) => Array.from({ length: n }, (_, i) => keep(a + ((b - a) * i) / (n - 1))), size = (p) => p.big ?? 0;
  const about = (t) => (t - 0.4 < s.from ? even(s.from, s.from + 1) : t + 0.6 > s.to - 0.03 ? even(s.to - 1, s.to) : [-0.4, -0.2, -0.05, 0.1, 0.3, 0.6].map((d) => keep(t + d)));
  for (const f of findings) if (f.part || f.at) { const long = f.to - f.from; rows.push({ title: `${s.name} · ${f.part ?? f.who}`, on: f.part?.replace(/(upper arm|forearm)$/, 'hand') ?? f.at, wide: 0.72 * (P[0]?.scale ?? 1.4), at: f.kind === 'jump' ? [-3, -2, -1, 0, 1, 2].map((k) => keep(f.from + k / 24)) : long > 1.4 ? even(f.from, f.to) : about((f.from + f.to) / 2), ask: ASK[f.part && /arm|hand/.test(f.part) ? 'arm' : 'rest'], heavy: 9 }); }
  for (const p of P) for (const h of p.hands) {
    const l = h.opens, on = h.h.say, ev = []; if (!l || size(p) < 9) continue;
    // taking and letting go: the fingers close or open
    for (let i = 5; i < l.length; i++) { const a = l[i - 5][1], b = l[i][1]; if (Math.abs(a - b) > 0.28) { const last = ev.at(-1); if (!last || l[i][0] - last.t > 0.7) ev.push({ t: l[i - 2][0], why: a > b ? 'closes' : 'opens', heavy: 5 }); } }
    let v = 0, at = 0; for (let i = 2; i < l.length; i++) { const d = l[i][2].distanceTo(l[i - 2][2]); if (d > v) { v = d; at = l[i - 1][0]; } } if (v > 0.03 * p.scale) ev.push({ t: at, why: 'moves fastest', heavy: 2 + Math.min(1, v * 4) });
    for (const m of maybe) if (m.part === on || m.who === on || m.who === h.f?.say) ev.push({ t: m.worst, from: m.from, to: m.to, why: m.kind === 'wrist' ? 'the wrist' : 'close to something', heavy: m.kind === 'wrist' ? 2.5 + (m.size - 46) / 10 : 4 });
    ev.sort((a, b) => b.heavy - a.heavy); const done = []; for (const e of ev) { if (done.some((d) => Math.abs(d.t - e.t) < 0.8)) { const d = done.find((q) => Math.abs(q.t - e.t) < 0.8); if (!d.why.includes(e.why)) d.why += `, ${e.why}`; continue; } done.push(e); }
    for (const e of done) if (!rows.some((r) => r.heavy === 9 && r.on.split?.(': ')[0] === p.name && r.on.includes(h.s) && e.t >= r.at[0] - 0.3 && e.t <= r.at.at(-1) + 0.3)) rows.push({ title: `${s.name} · ${on} · ${e.why}`, on, wide: 0.62 * p.scale, at: e.to - e.from > 1.4 ? even(e.from, e.to) : about(e.t), ask: ASK[e.why.split(',')[0]] ?? ASK.arm, heavy: e.heavy });
  }
  const faces = P.filter((p) => size(p) >= 14).sort((a, b) => size(b) - size(a)).slice(0, 2).flatMap((p) => [0.6].map((k) => ({ t: keep(s.from + (s.to - s.from) * k), on: `${p.name}: head`, wide: 0.6 * p.scale })));
  return { rows: rows.sort((a, b) => b.heavy - a.heavy), faces };
}
return { people, probe };
})();
