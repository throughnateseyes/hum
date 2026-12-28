/**
 * The camera and the light: one picture of the film is many, each through another point of the lens, with the lights
 * moved a little, added up. That is what makes the soft edges, the soft shadows and the blur of what moves.
 */
import { T, V, smooth, noise } from './kit.js';
import { SHOTS } from 'the-film';
import { DURATION, LINES } from 'the-song';
import { probeWorld } from './probe.js';
const hal = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const shuffle = (l) => { let s = 5; const o = [...l]; for (let i = o.length - 1; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [o[i], o[j]] = [o[j], o[i]]; } return o; };
const vs = 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }';
let K, NOW;
/** the shot that is on at t, built when it is wanted */
function shot(t) {
  const s = SHOTS.find((q) => t >= q.from - 1e-6 && t < q.to - 1e-6) ?? SHOTS.at(-1); if (NOW?.s === s) return NOW;
  if (NOW) { const g = new Set(); NOW.S.scene.traverse((m) => { if (m.geometry) g.add(m.geometry); if (m.isInstancedMesh) m.dispose(); }); for (const q of g) q.dispose(); }
  const S = s.make(); if (!S.bulbs.some((b) => !b.word)) S.bulbs.push({ p: V(0, -50, 0), c: '#fff', k: 0 });
  return (NOW = { s, S, wo: shuffle(S.bulbs.filter((b) => b.word)), ro: shuffle(S.bulbs.filter((b) => !b.word)) });
}
function setUp(w, h, shadow) {
  if (K?.w === w && K.h === h) return K; if (K) for (const t of K.all) t.dispose();
  const re = K?.re ?? new T.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }); re.setPixelRatio(1); re.setSize(w, h, false); re.shadowMap.enabled = true; re.shadowMap.type = T.BasicShadowMap; re.toneMapping = T.NoToneMapping; re.autoClear = false;
  // (the graphics card can start afresh when another program asks too much of it: from then on every picture would be black)
  if (!K) re.domElement.addEventListener('webglcontextlost', () => { window.lost = true; });
  const mk = (type, x = 1) => new T.WebGLRenderTarget(Math.ceil(w / x), Math.ceil(h / x), { type, depthBuffer: type === T.HalfFloatType && x === 1, minFilter: T.LinearFilter, magFilter: T.LinearFilter });
  const one = mk(T.HalfFloatType), sum = mk(T.FloatType), B = [2, 2, 4].map((x) => [mk(T.HalfFloatType, x), mk(T.HalfFloatType, x)]);
  const L = K?.L ?? (() => { const sky = new T.DirectionalLight(), a = new T.PointLight(), b = new T.PointLight(), key = new T.PointLight(), bounce = new T.PointLight(); sky.castShadow = true; sky.shadow.mapSize.set(2048, 2048); sky.shadow.bias = -0.0006; sky.shadow.normalBias = 0.012; for (const p of [a, b, key]) { p.castShadow = true; p.shadow.mapSize.set(shadow, shadow); p.shadow.camera.near = 0.03; p.shadow.camera.far = 14; p.shadow.bias = -0.0012; p.shadow.normalBias = 0.01; } bounce.decay = 1.6; return { sky, a, b, key, bounce }; })();
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2)), qs = new T.Scene(), qc = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; qs.add(quad); const M = (fragmentShader, uniforms, o = {}) => new T.ShaderMaterial({ vertexShader: vs, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...o });
  const add = M('varying vec2 v; uniform sampler2D t; void main(){ vec3 c=max(texture2D(t,v).rgb,0.); if(any(isnan(c))) c=vec3(0.); float m=max(c.r,max(c.g,c.b)); c*=min(1.,14./max(m,1e-4)); gl_FragColor=vec4(c,1.); }', { t: { value: one.texture } }, { blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor });
  const blur = M('varying vec2 v; uniform sampler2D t; uniform vec2 d; uniform float k; void main(){ vec3 c=vec3(0.); float s=0.; for(int i=-24;i<=24;i++){ float f=float(i)/24.; float g=exp(-f*f*4.5); c+=texture2D(t,v+d*f).rgb*g; s+=g; } gl_FragColor=vec4(c/s*k,1.); }', { t: { value: null }, d: { value: new T.Vector2() }, k: { value: 1 } });
  const film = M(`varying vec2 v; uniform sampler2D t,a,b,c; uniform float n,ex,as,se;
    float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
    vec3 aces(vec3 x){ mat3 A=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777),B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); x=A*x; x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081); return clamp(B*x,0.,1.); }
    void main(){ vec3 x=texture2D(t,v).rgb/n; x=x*.86+texture2D(a,v).rgb*.07+texture2D(b,v).rgb*.045+texture2D(c,v).rgb*.045; vec2 q=(v-.5)*vec2(as,1.); x*=1.-dot(q,q)*.34; x=aces(x*ex*1.55); float l=dot(x,vec3(.3,.6,.1)); x=mix(vec3(l),x,1.1); x=mix(12.92*x,1.055*pow(max(x,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,x)); x+=(h(v*913.+se)-.5)*.014; gl_FragColor=vec4(x,1.); }`, { t: { value: sum.texture }, a: { value: B[0][1].texture }, b: { value: B[1][1].texture }, c: { value: B[2][1].texture }, n: { value: 1 }, ex: { value: 1 }, as: { value: w / h }, se: { value: 0 } });
  return (K = { w, h, re, one, sum, B, L, quad, qs, qc, add, blur, film, all: [one, sum, ...B.flat()] });
}
window.shots = () => SHOTS.map((s) => [s.name, s.from, s.to]);
window.frame = async ({ t, w = 960, h = 540, n = 24, shadow = 512, shutter = 0.5 / 24, subs = 3, q = 0.93, see }) => {
  const t0 = performance.now(), { re, one, sum, B, L, quad, qs, qc, add, blur, film } = setUp(w, h, shadow), { S, wo, ro } = shot(t), cam = new T.PerspectiveCamera(30, w / h, 0.1, 160), li = S.light;
  S.scene.add(L.sky, L.sky.target, L.a, L.b, L.key, L.bounce); const sp = li.span ?? 7, mid = V(...(li.mid ?? [0.8, 0.8, 0])); Object.assign(L.sky.shadow.camera, { left: -sp, right: sp, top: sp, bottom: -sp, near: 0.5, far: 60 }); L.sky.shadow.camera.updateProjectionMatrix();
  re.setRenderTarget(sum); re.setClearColor(0, 0); re.clear(); let U, E, F, dir, right, up, now, focus;
  const cw = (i, l) => Math.floor(n / l) + (i % l < n % l ? 1 : 0), ap = see ? 0.008 : S.ap ?? 0.07;
  // a lamp is as large as a bulb (r), not a point: that is what makes the edge of its shadow soft, and never a staircase
  const bulb = (l, b, m) => { const j = Math.floor(m) + 1, y = 2 * hal(j, 2) - 1, a = hal(j, 3) * 6.2832, r = (b.r ?? 0.05) * Math.cbrt(hal(j, 5)), q = Math.sqrt(1 - y * y); l.position.set(b.p.x + r * q * Math.cos(a), b.p.y + r * y, b.p.z + r * q * Math.sin(a)); };
  for (let i = 0; i < n; i++) {
    if (i % Math.ceil(n / subs) === 0) { now = t + shutter * (i / n); for (const f of S.moves) f(now); S.scene.updateMatrixWorld(true); U = see ? seeNearer(S.cam(now), see) : S.cam(now); E = V(...U.eye); F = V(...U.at); dir = F.clone().sub(E).normalize(); right = V().crossVectors(dir, V(0, 1, 0)).normalize(); up = V().crossVectors(right, dir); focus = V(...(U.focus ?? U.at)).sub(E).dot(dir); }
    const k = i + 1, a = hal(k, 2), b = hal(k, 3), c = hal(k, 5), d = hal(k, 7), e = hal(k, 11), f = hal(k, 13), g = hal(k, 17), h2 = hal(k, 19);
    const r = Math.sqrt(a) * ap, th = b * 6.2832, off = right.clone().multiplyScalar(r * Math.cos(th)).addScaledVector(up, r * Math.sin(th)); cam.position.copy(E).add(off); cam.up.copy(up); cam.lookAt(cam.position.clone().add(dir)); cam.fov = U.fov;
    cam.setViewOffset(w, h, c - 0.5, d - 0.5, w, h); cam.updateProjectionMatrix(); const tn = focus * Math.tan(T.MathUtils.degToRad(U.fov / 2)); cam.projectionMatrix.elements[8] -= off.dot(right) / (tn * cam.aspect); cam.projectionMatrix.elements[9] -= off.dot(up) / tn; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    const l = L.sky; let D; const m = li.moon ?? [0.8, 0.75, 0.3], dim = li.dim?.(now) ?? 1; if (i % 3 === 0) { D = V(m[0] + (e - 0.5) * 0.16, m[1], m[2] + (f - 0.5) * 0.16); l.color.set(li.moonC ?? '#a9c4ff'); l.intensity = (li.moonK ?? 2.4) * dim; } else { const y = Math.sqrt(e) * 0.93 + 0.07, q2 = Math.sqrt(1 - Math.min(1, y * y)), z = f * 6.2832; D = V(q2 * Math.cos(z), y, li.front ? Math.abs(q2 * Math.sin(z)) : q2 * Math.sin(z)); l.color.set(li.domeC ?? '#6f93e0'); l.intensity = (li.domeK ?? 1.275) * dim; }
    l.target.position.copy(mid); l.position.copy(mid).addScaledVector(D.normalize(), 25);
    const wb = wo[i % wo.length], rb = ro[i % ro.length]; if (wb) { const v = wb.live(now); bulb(L.a, wb, i / wo.length); L.a.color.set(wb.c); L.a.intensity = (v * n / cw(i, wo.length)) * 0.95; } else L.a.intensity = 0; bulb(L.b, rb, i / ro.length); L.b.color.set(rb.c); L.b.intensity = ((rb.live && !rb.word ? rb.live(now) : rb.k) * n / cw(i, ro.length)) * 0.9;
    const ke = li.key, bo = li.bounce; L.key.intensity = 0; if (ke) { const [p, j] = [ke.p, ke.j ?? [0.1, 0.1, 0.1]]; L.key.position.set(p[0] + (e - 0.5) * j[0], p[1] + (f - 0.5) * j[1], p[2] + (g - 0.5) * j[2]); L.key.color.set(ke.c ?? '#ff9d45'); L.key.intensity = (typeof ke.k === 'function' ? ke.k(now) : ke.k) * (1 + 0.14 * noise(now * 5, 1) + 0.07 * noise(now * 13, 5)); }
    L.bounce.intensity = 0; if (bo) { L.bounce.position.set(bo.p[0] + (g - 0.5) * 2, bo.p[1], bo.p[2] + (h2 - 0.5)); L.bounce.color.set(bo.c ?? '#ffb26a'); L.bounce.intensity = typeof bo.k === 'function' ? bo.k(now) : bo.k; }
    re.setRenderTarget(one); re.setClearColor(0, 1); re.clear(); re.render(S.scene, cam); quad.material = add; re.setRenderTarget(sum); re.render(qs, qc);
    if (i % 12 === 11) { re.getContext().finish(); await new Promise((q) => setTimeout(q)); }
  }
  const u = h / 1080; let src = sum; quad.material = blur; [26, 90, 300].forEach((rad, j) => { for (const [s, to, x, y] of [[src, B[j][0], 1, 0], [B[j][0], B[j][1], 0, 1]]) { blur.uniforms.t.value = s.texture; blur.uniforms.d.value.set((x * rad * u) / w, (y * rad * u) / h); blur.uniforms.k.value = s === sum ? 1 / n : 1; re.setRenderTarget(to); re.render(qs, qc); } src = B[j][1]; });
  film.uniforms.n.value = n; film.uniforms.ex.value = (S.ex ?? 1) * (S.fade?.(t) ?? 1); film.uniforms.se.value = (t * 24) % 97; quad.material = film; re.setRenderTarget(null); re.setClearColor(0, 1); re.clear(); re.render(qs, qc);
  if (window.lost || re.getContext().isContextLost()) throw new Error('The graphics card started afresh, and what was in it is gone. Do the same again; close other programs that use it heavily if this keeps happening.');
  if (see) return re.domElement;
  const url = re.domElement.toDataURL('image/jpeg', q), c = Object.assign(document.createElement('canvas'), { width: 64, height: 36 }).getContext('2d'); c.drawImage(re.domElement, 0, 0, 64, 36); const px = c.getImageData(0, 0, 64, 36).data; let lo = 255, hi = 0; for (let i = 0; i < px.length; i++) if (i % 4 !== 3) { lo = Math.min(lo, px[i]); hi = Math.max(hi, px[i]); }
  // plain: nothing to be seen on it but (nearly) black, which is seldom meant
  return { url, plain: hi < 6, ms: Math.round(performance.now() - t0) };
};
/** the film's own camera, looking through a long lens at one place: `wide` metres of it, no more than the film itself shows */
const seeNearer = (U, { at, wide }) => { const d = V(...U.eye).distanceTo(V(...at)); return { eye: U.eye, at, fov: Math.min(U.fov, T.MathUtils.radToDeg(2 * Math.atan(wide / 2 / d))) }; };
/**
 * One sheet of small square pictures, a row for each thing that is followed: rows [{ title, on: 'her: left hand' | [x, y, z], wide, at: [t, …] }].
 * On every picture stand the shot and the time.
 */
window.sheet = async (rows, { size = 250, cols = 6, n = 9 } = {}) => {
  const head = 22, cv = document.createElement('canvas'), c = cv.getContext('2d'); cv.width = cols * (size + 4); cv.height = rows.length * (size + head + 6); c.fillStyle = '#111'; c.fillRect(0, 0, cv.width, cv.height); c.textBaseline = 'middle';
  for (const [j, r] of rows.entries()) {
    const y = j * (size + head + 6); c.fillStyle = '#fff'; c.font = '600 14px system-ui'; c.fillText(r.title, 6, y + head / 2 + 1);
    for (const [i, q] of r.at.slice(0, cols).entries()) {
      const { t, on = r.on, wide = r.wide ?? 0.9 } = q.t === undefined ? { t: q } : q;
      const { s, S } = shot(t), x = i * (size + 4);
      try {
        for (const f of S.moves) f(t); S.scene.updateMatrixWorld(true); let at = on;
        if (typeof at === 'string') { const [who, part] = at.split(': '), l = probeWorld.people(S.scene).find((p) => p.name === who)?.limbs.find((q) => q.say === `${who}: ${part}`); at = l ? V(...(l.is === 'hand' ? [0, 0, -0.03] : l.a0)).applyMatrix4(l.n.matrixWorld).toArray() : S.cam(t).at; }
        c.drawImage(await window.frame({ t, w: size, h: size, n, subs: 1, shadow: 512, see: { at, wide } }), x, y + head);
      } catch (e) { c.fillStyle = '#f66'; c.fillText(String(e.message).slice(0, 34), x + 6, y + head + 40); }
      const say = `${s.name} ${t.toFixed(2)}`; c.font = '600 13px system-ui'; const w = c.measureText(say).width + 10; c.fillStyle = 'rgba(0,0,0,.72)'; c.fillRect(x, y + head, w, 19); c.fillStyle = '#ffe08a'; c.fillText(say, x + 5, y + head + 10);
    }
  }
  return cv.toDataURL('image/jpeg', 0.88);
};
/** what a shot is, as a short number (so that only what has changed is filmed again), and what is wrong with it */
window.examine = (name) => {
  const s = SHOTS.find((q) => q.name === name), faults = [], t0 = performance.now(); NOW = null; let S; if (!s.make) return { name, sign: 'elsewhere', faults, ms: 0 };
  try { ({ S } = shot((s.from + s.to) / 2)); } catch (e) { return { name, sign: 'broken', faults: [`it can't be built: ${e.message}`], ms: 0 }; }
  let h = 2166136261; const eat = (x) => { const q = typeof x === 'string' ? x : JSON.stringify(x) ?? ''; for (let i = 0; i < q.length; i++) h = Math.imul(h ^ q.charCodeAt(i), 16777619); }, num = (l, step = 1) => { for (let i = 0; i < l.length; i += step) h = Math.imul(h ^ Math.round(l[i] * 5000), 16777619); };
  eat(String(s.make)); eat([S.ap, S.ex, String(S.fade)]); const seen = new Set();
  const val = (o, t) => JSON.stringify(o, (k, v) => (typeof v === 'function' ? v(t) : v));
  for (let i = 0; i < 7; i++) {
    const t = s.from + ((s.to - s.from) * (i + 0.5)) / 7; for (const f of S.moves) f(t); S.scene.updateMatrixWorld(true); eat(val(S.cam(t), t)); eat(val(S.light, t)); for (const b of S.bulbs) eat([b.p.toArray().map((v) => v.toFixed(4)), b.c, b.live ? b.live(t) : b.k]);
    S.scene.traverse((o) => { num(o.matrixWorld.elements); eat(o.visible ? 'v' : 'h'); if (o.isInstancedMesh) num(o.instanceMatrix.array, Math.max(1, Math.floor(o.instanceMatrix.count / 60)) * 16 + 1); const g = o.geometry; if (g && !seen.has(g)) { seen.add(g); const p = g.attributes.position; eat(p.count); num(p.array, Math.max(1, Math.floor(p.count / 200)) * 3 + 1); } for (const m of [o.material].flat()) if (m) { if (m.color) num(m.color.toArray(), 1); num([m.roughness ?? 0, m.metalness ?? 0, m.opacity ?? 1, m.emissiveIntensity ?? 0]); if (!seen.has(m)) { seen.add(m); eat(m.userData.made ?? ''); eat(m.fragmentShader ?? ''); if (m.map?.image?.toDataURL) eat(m.map.image.toDataURL().slice(-4000)); } } });
  }
  // the words: is each in the picture while it is sung, large enough, and not behind something?
  const c = new T.PerspectiveCamera(30, 16 / 9, 0.1, 160), ray = new T.Raycaster(), box = new T.Box3(), p = V(), by = new Map();
  for (const w of S.words ?? []) {
    const t = Math.min(s.to - 0.05, Math.max(s.from, w.end + 0.1)); for (const f of S.moves) f(t); S.scene.updateMatrixWorld(true); const U = S.cam(t); c.position.set(...U.eye); c.lookAt(V(...U.at)); c.fov = U.fov; c.updateProjectionMatrix(); c.updateMatrixWorld(true);
    let out = 0, hid = 0, small = 99;
    for (const l of w.l) {
      box.setFromObject(l); if (box.isEmpty()) continue; const mid = box.getCenter(V()), q = [];
      for (const x of [box.min, box.max]) for (const y of [box.min, box.max]) q.push(p.set(x.x, y.y, mid.z).project(c).clone());
      if (q.some((v) => Math.abs(v.x) > 0.985 || Math.abs(v.y) > 0.985 || v.z > 1)) out++;
      const sc = V().setFromMatrixScale(l.matrixWorld).y; small = Math.min(small, (w.em * sc * 1080) / (2 * mid.distanceTo(c.position) * Math.tan(T.MathUtils.degToRad(U.fov / 2))));
      // (a letter's middle can be a hole: a point of its own surface is looked at)
      let pt; l.traverse((m) => { if (!pt && m.isMesh && !m.isInstancedMesh) { const a = m.geometry.attributes.position; let best = -1e9; for (let i = 0; i < a.count; i += Math.max(1, Math.floor(a.count / 60))) { const v = V().fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld), d = -v.distanceTo(c.position); if (d > best) { best = d; pt = v; } } } });
      if (pt) { ray.set(c.position, pt.clone().sub(c.position).normalize()); ray.far = pt.distanceTo(c.position) - 0.06; const own = new Set(); for (const z of S.words) for (const g of z.l) g.traverse((m) => own.add(m)); const hit = ray.intersectObjects(STILL(S.scene, own), false)[0]; if (hit) hid++; }
    }
    const k = w.line ?? '?', f = by.get(k) ?? by.set(k, { out: [], hid: [], small: 99 }).get(k); if (out) f.out.push(w.n + 1); if (hid) f.hid.push(`${w.n + 1}${hid <= w.l.length / 3 ? ' (partly)' : ''}`); f.small = Math.min(f.small, small);
  }
  for (const [k, f] of by) { if (f.out.length) faults.push(`line ${k}: word ${f.out.join(', ')} runs out of the picture`); if (f.hid.length) faults.push(`line ${k}: word ${f.hid.join(', ')} is behind something`); if (f.small < 30) faults.push(`line ${k}: small, its letters are ${Math.round(f.small)} px high of 1080 (30 or more is easy to read)`); }
  const sung = Object.entries(LINES).filter(([, w]) => w[0] && w[0][1] >= s.from - 0.05 && w[0][1] < s.to - 0.05).map(([n]) => Number(n)); const none = sung.filter((n) => !(S.lines ?? new Set()).has(n)); if (none.length) faults.push(`${none.length > 1 ? 'lines' : 'line'} ${none.join(', ')}: sung here and written nowhere`);
  for (const n of S.lines ?? []) { const w = LINES[n]; if (w[0][1] < s.from - 0.05 || w.at(-1)[1] > s.to) faults.push(`line ${n} is written here, but sung ${w[0][1] < s.from ? 'before' : 'after'} it`); }
  NOW = null; return { name, sign: (h >>> 0).toString(36), faults, ms: Math.round(performance.now() - t0) };
};
const STILL = (scene, own) => { const l = []; scene.traverseVisible((m) => { if (m.isMesh && !m.isInstancedMesh && !own.has(m) && !(m.material.transparent || m.userData.clear)) l.push(m); }); return l; };
/** every frame of a shot moved into place, but not drawn: what can't be done (a hand that doesn't reach) is found before filming, with its times */
window.poses = async (name, fps = 24) => {
  const s = SHOTS.find((q) => q.name === name), bad = new Map(); let n = 0, S;
  try { ({ S } = shot(s.from)); } catch { return { n, bad: [] }; }
  const eyes = probeWorld.probe(S, s, { fps }), t0 = performance.now();
  for (let f = Math.ceil(s.from * fps - 1e-6); f / fps < s.to - 1e-6; f++) {
    const t = f / fps; n++;
    let ok = 1; try { for (const g of S.moves) g(t); S.cam(t); } catch (e) { ok = 0; const m = String(e.message ?? e).split('\n')[0], k = m.replace(/[\d.]+/g, '#'), b = bad.get(k) ?? bad.set(k, { m, from: t, times: 0 }).get(k); b.to = t; b.times++; }
    if (ok) eyes.step(t);
    if (f % 48 === 0) await new Promise((q) => setTimeout(q));
  }
  const { findings, maybe, meant, moments } = eyes.end(); return { n, bad: [...bad.values()], who: eyes.people.map((p) => p.name), findings, maybe, meant, moments, ms: Math.round(performance.now() - t0) };
};
/** the film as a whole: no holes, no overlaps, to the end of the song */
window.whole = () => { const out = []; if (SHOTS[0].from > 0.01) out.push(`it begins at ${SHOTS[0].from}`); SHOTS.forEach((s, i) => { const n = SHOTS[i + 1]; if (n && Math.abs(n.from - s.to) > 0.02) out.push(`${s.name} ends at ${s.to}, ${n.name} begins at ${n.from}`); if (SHOTS.findIndex((q) => q.name === s.name) !== i) out.push(`two shots are called ${s.name}`); }); if (Math.abs(SHOTS.at(-1).to - DURATION) > 0.1) out.push(`the last shot ends at ${SHOTS.at(-1).to}, the song at ${DURATION.toFixed(2)}`); return out; };
window.ready = true;
