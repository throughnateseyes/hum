/**
 * What things are made of (`stuff`, `felt`, `wood`, `lit`) and the shapes they come in. A song's own materials are made
 * with `stuff`: that is where its look comes from.
 */
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
export { T, RoundedBoxGeometry };
let seed = 7;
export const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const reseed = (n) => { seed = n; };
/** makes something with chance of its own: what is made after it stays as it was */
export const aside = (n, f) => { const was = seed; seed = n; try { return f(); } finally { seed = was; } };
export const rr = (a, b) => a + (b - a) * rnd();
export const V = (x, y, z) => new T.Vector3(x, y, z);
export const col = (c) => new T.Color(c);
const h3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
export const noise = (x, y, z = 0) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let u = x - i, v = y - j, w = z - k; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w); const l = T.MathUtils.lerp; const f = (a, b, c) => h3(i + a, j + b, k + c); return l(l(l(f(0,0,0), f(1,0,0), u), l(f(0,1,0), f(1,1,0), u), v), l(l(f(0,0,1), f(1,0,1), u), l(f(0,1,1), f(1,1,1), u), v), w) * 2 - 1; };

/** a surface that is made of something: bumps and colour that vary over it */
export function stuff(o, g = {}) {
  const { extra, scale = 30, bump = 0.4, vary = 0.12, stretch = [1, 1, 1], sparkle = 0, glow = 0, ...rest } = { ...g };
  const m = new T.MeshPhysicalMaterial({ roughness: 0.85, ...o, ...rest });
  m.onBeforeCompile = (s) => {
    s.uniforms.uSc = { value: V(...stretch).multiplyScalar(scale) };
    s.uniforms.uB = { value: V(bump, vary, sparkle) };
    s.uniforms.uGlow = { value: glow };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOb;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vOb = position;
      #ifdef USE_INSTANCING
      vOb += instanceMatrix[3].xyz * 3.7;
      #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vOb; uniform vec3 uSc; uniform vec3 uB; uniform float uGlow;
      float hh(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
      float ns(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z); }
      float fb(vec3 p){ return ns(p)*.5+ns(p*2.1+7.)*.28+ns(p*4.3+3.)*.15+ns(p*8.7)*.07; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float fA = fb(vOb*uSc+50.); diffuseColor.rgb *= 1. + (fA-.5)*2.*uB.y*1.6;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 q=vOb*uSc+50.; float e=.35; vec3 gr=vec3(fb(q+vec3(e,0,0)),fb(q+vec3(0,e,0)),fb(q+vec3(0,0,e)))-fA;
        normal = normalize(normal - uB.x*(gr - dot(gr,normal)*normal)*2.); }`)
      .replace('#include <opaque_fragment>', `
      if(uB.z>0.){ float k=hh(floor(vOb*210.)); if(k>.9975) outgoingLight += outgoingLight*uB.z*fract(k*4000.); }
      outgoingLight += diffuseColor.rgb*uGlow;
      #include <opaque_fragment>`);
    extra?.(s);
  };
  m.customProgramCacheKey = () => 'stuff' + (extra ?? '');
  m.userData.made = [scale, bump, vary, stretch, sparkle, glow, String(extra)].join();
  return m;
}
export const felt = (c, o = {}) => stuff({ color: c, roughness: 1, sheen: 0.6, sheenRoughness: 0.6, sheenColor: col(c).lerp(col('#fff'), 0.4) }, { scale: 26, bump: 0.55, vary: 0.16, ...o });
export const wood = (c, o = {}) => stuff({ color: c, roughness: 0.62 }, { scale: 9, bump: 0.35, vary: 0.24, stretch: [0.5, 7, 7], ...o });
export const lit = (c, k) => new T.MeshBasicMaterial({ color: col(c).multiplyScalar(k) });

export function mesh(geo, mat, at = [0, 0, 0], to) { const m = new T.Mesh(geo, mat); m.position.set(...at); m.castShadow = m.receiveShadow = true; to?.add(m); return m; }
export const ball = (r, mat, at, to, sc = [1, 1, 1]) => { const m = mesh(new T.SphereGeometry(r, 40, 28), mat, at, to); m.scale.set(...sc); return m; };
export const box = (w, h, d, mat, at, to, r = 0.012) => mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), mat, at, to);
export const curve = (pts, closed = false) => new T.CatmullRomCurve3(pts.map((p) => V(...p)), closed);
export function rope(pts, r, mat, to, o = {}) {
  const c = pts.getPoint ? pts : curve(pts, o.closed);
  const g = new T.TubeGeometry(c, o.seg ?? 48, 1, o.around ?? 18, !!o.closed);
  // thickness may change along it
  const f = typeof r === 'function' ? r : () => r;
  const p = g.attributes.position, seg = o.seg ?? 48, ar = (o.around ?? 18) + 1;
  for (let i = 0; i <= seg; i++) { const m = c.getPointAt(i / seg), k = f(i / seg); for (let j = 0; j < ar; j++) { const n = i * ar + j; const v = V(p.getX(n), p.getY(n), p.getZ(n)).sub(m).multiplyScalar(k).add(m); p.setXYZ(n, v.x, v.y, v.z); } }
  g.computeVertexNormals();
  const m = mesh(g, mat, [0, 0, 0], to);
  if (!o.closed && !o.open) for (const u of [0, 1]) { const q = c.getPointAt(u); ball(f(u), mat, [q.x, q.y, q.z], to); }
  return m;
}

const Y = V(0, 1, 0);
function hair(seg = 2) {
  const g = new T.BufferGeometry(), p = [], n = [], ix = [], t = [];
  for (let i = 0; i <= seg; i++) { const v = i / seg, w = 0.5 * (1 - v * 0.8), bend = v * v * 0.35; p.push(-w, v, bend, w, v, bend); n.push(0, 1, 0, 0, 1, 0); t.push(v, v); if (i < seg) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(n, 3)); g.setAttribute('tip', new T.Float32BufferAttribute(t, 1)); g.setIndex(ix); return g;
}
const HAIR = hair();
export function hairMat(tipCol, tipAt = 2) {
  const m = new T.MeshStandardMaterial({ roughness: 1, side: T.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTip = { value: col(tipCol ?? '#fff') }; s.uniforms.uAt = { value: tipAt };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float tip; varying float vT;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvT=tip;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vT; uniform vec3 uTip; uniform float uAt;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb*(.8+.3*vT), uTip, smoothstep(uAt,uAt+.12,vT));')
      // (a hair has no back: it is lit as the surface it grows on)
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  m.customProgramCacheKey = () => 'hair';
  m.userData.made = [tipCol, tipAt].join();
  return m;
}
export function hairs(list, to, mat = hairMat(), shadow = false) {
  const im = new T.InstancedMesh(HAIR, mat, list.length), M = new T.Matrix4(), q = new T.Quaternion(), q2 = new T.Quaternion();
  list.forEach((h, i) => { q.setFromUnitVectors(Y, h.d); q2.setFromAxisAngle(Y, rnd() * 6.283); q.multiply(q2); M.compose(h.p, q, V(h.w, h.l, h.l)); im.setMatrixAt(i, M); im.setColorAt(i, h.c); });
  im.receiveShadow = true; im.castShadow = shadow; im.frustumCulled = false; to.add(im); return im;
}
/** short wool on every mesh below `g`: what makes felt felt */
export function fuzz(g, { per = 5200, len = 0.03, w = 0.0022, wild = 0.8, down = 0, colour, light = 0.2, tip } = {}, root) {
  g.updateWorldMatrix(true, true); root.updateWorldMatrix(true, false);
  // the wool is kept in the root's own measures, so that it goes where the root goes
  const inv = root.matrixWorld.clone().invert(), sc = 1 / V().setFromMatrixScale(root.matrixWorld).x;
  const out = [], a = V(), b = V(), c = V(), n = V();
  g.traverse((m) => {
    if (!m.isMesh || m.isInstancedMesh || m.userData.bald || !m.geometry.index) return;
    const p = m.geometry.attributes.position, no = m.geometry.attributes.normal, ix = m.geometry.index, base = col(colour ?? m.material.color), nm = new T.Matrix3().getNormalMatrix(m.matrixWorld);
    for (let i = 0; i < ix.count; i += 3) {
      const [A, B, C] = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)];
      a.fromBufferAttribute(p, A).applyMatrix4(m.matrixWorld); b.fromBufferAttribute(p, B).applyMatrix4(m.matrixWorld); c.fromBufferAttribute(p, C).applyMatrix4(m.matrixWorld);
      const area = b.clone().sub(a).cross(c.clone().sub(a)).length() / 2; let k = area * per * (m.userData.dense ?? 1); k = Math.floor(k) + (rnd() < k % 1 ? 1 : 0);
      for (; k > 0; k--) {
        let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
        const at = a.clone().multiplyScalar(1 - u - v).addScaledVector(b, u).addScaledVector(c, v);
        n.fromBufferAttribute(no, A).multiplyScalar(1 - u - v).addScaledVector(V().fromBufferAttribute(no, B), u).addScaledVector(V().fromBufferAttribute(no, C), v).applyMatrix3(nm).normalize();
        const d = n.clone().add(V(rr(-1, 1), rr(-1, 1) - down, rr(-1, 1)).multiplyScalar(wild)).normalize();
        out.push({ p: at.applyMatrix4(inv), d: d.transformDirection(inv), l: sc * len * rr(0.45, 1.3), w: sc * w * rr(0.7, 1.4), c: base.clone().lerp(col('#fff'), rnd() * light).multiplyScalar(rr(0.75, 1.2)) });
      }
    }
  });
  return hairs(out, root, hairMat(tip));
}

/** knitting: every stitch is two plump loops of wool, laid on f(u,v) → {p, n (out), t (along)} */
export function knit(f, across, along, size, colour, to) {
  const g = new T.CapsuleGeometry(0.3, 0.85, 4, 10), mat = stuff({ roughness: 1, sheen: 0.5, sheenColor: col('#fff') }, { scale: 14, bump: 0.5, vary: 0.15, stretch: [3, 0.6, 3] });
  const im = new T.InstancedMesh(g, mat, across * along * 2), M = new T.Matrix4(), B = new T.Matrix4(); let i = 0;
  for (let a = 0; a < along; a++) for (let k = 0; k < across; k++) {
    const { p, n, t, s = 1 } = f((k + 0.5) / across, (a + 0.5) / along); const side = V().crossVectors(t, n).normalize(), up = V().crossVectors(n, side).normalize();
    for (const sg of [-1, 1]) {
      B.makeBasis(side, up, n); const r = new T.Matrix4().makeRotationZ(sg * -0.5); const z = size * s;
      M.multiplyMatrices(B, r).scale(V(z, z * 1.05, z * 0.8)).setPosition(p.clone().addScaledVector(side, sg * z * 0.27)); im.setMatrixAt(i, M); im.setColorAt(i++, col(colour(k / across, a / along)).multiplyScalar(rr(0.88, 1.1)));
    }
  }
  im.castShadow = im.receiveShadow = true; im.frustumCulled = false; to.add(im); return im;
}

/** a pillow of snow: a box that has been rounded, swollen and lets its edge hang */
export function snowSlab(w, h, d, { seg = 0.05, lump = 0.05, hang = 0.08, n = 3 } = {}) {
  const g = new T.BoxGeometry(w, h, d, Math.ceil(w / seg), Math.max(6, Math.ceil(h / seg) * 2), Math.ceil(d / seg)), p = g.attributes.position, r = h * 0.5;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const cx = T.MathUtils.clamp(x, -w / 2 + r, w / 2 - r), cz = T.MathUtils.clamp(z, -d / 2 + r, d / 2 - r), v = V(x - cx, y, z - cz); if (v.lengthSq() > 1e-9) v.normalize().multiplyScalar(r); x = cx + v.x; z = cz + v.z; if (Math.abs(p.getX(i)) > w / 2 - r || Math.abs(p.getZ(i)) > d / 2 - r) y = v.y; 
    const q = noise(x * n + w * 7, z * n + d * 3), q2 = noise(x * n * 3, z * n * 3, 4);
    if (y > 0) y += (q * 0.7 + q2 * 0.3) * lump;
    const e = Math.max(Math.abs(x) / (w / 2), Math.abs(z) / (d / 2)); if (e > 0.86) { const k = (e - 0.86) / 0.14; y -= k * hang * (0.55 + 0.6 * noise(x * 4 + 9, z * 4 + 2)); }
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals(); return g;
}

/** what a piece was before it was melted: its name (`.name`, its own or a group's above it), its shape and its size, so that `check` can say what something runs into */
export const wasPiece = (m, top) => { let n = ''; for (let o = m; o && o !== top?.parent && !n; o = o.parent) n = o.name; const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox(); const s = V().setFromMatrixScale(m.matrixWorld), d = g.boundingBox.getSize(V()).multiply(s); return { n, k: g.type.replace('Geometry', ''), s: [d.x, d.y, d.z] }; };
/** everything still below g, melted into one mesh for each material */
export function bake(g) {
  g.updateWorldMatrix(true, true); const inv = g.matrixWorld.clone().invert(), by = new Map(), gone = [];
  const go = (o) => { for (const c of o.children) { if (c.userData.live) continue; if (c.isMesh && !c.isInstancedMesh && c.visible) { const k = c.material.uuid + c.castShadow; if (!by.has(k)) by.set(k, { mat: c.material, cast: c.castShadow, l: [], was: [] }); const M = inv.clone().multiply(c.matrixWorld); let q = c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone(); for (const a of Object.keys(q.attributes)) if (!['position', 'normal'].includes(a)) q.deleteAttribute(a); q.applyMatrix4(M); if (M.determinant() < 0) for (const a of ['position', 'normal']) { const t = q.attributes[a]; for (let i = 0; i < t.count; i += 3) { const x = V().fromBufferAttribute(t, i + 1), y = V().fromBufferAttribute(t, i + 2); t.setXYZ(i + 1, ...y.toArray()); t.setXYZ(i + 2, ...x.toArray()); } } by.get(k).l.push(q); by.get(k).was.push(...(c.userData.was ?? [{ ...wasPiece(c, g), c: q.attributes.position.count / 3 }])); gone.push(c); } go(c); } };
  go(g); for (const c of gone) c.removeFromParent(); for (const { mat, cast, l, was } of by.values()) { const m = new T.Mesh(l.length > 1 ? mergeGeometries(l) : l[0], mat); m.castShadow = cast; m.receiveShadow = true; m.userData.was = was; g.add(m); }
}
export const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
