/**
 * The developing itself, on the graphics chip: a clip's frame or a photo in, the developed picture out, which
 * everything that shows it then reads (develop.ts has the recipe, and the same colour maths in plain numbers).
 *
 *   first    only where it is needed: a picture smaller than the frame is drawn larger, its edges kept
 *            straight; grain is smoothed out of a dark one, some of it left so that skin stays skin
 *   second   sharpening that never goes past the brightest and darkest neighbour (so no halos), then the
 *            light, the colour and the grade
 */
import * as THREE from 'three';
import { FULLSCREEN_VERT } from '../core/glsl';
import type { Recipe } from './develop';
import { rendering, SCALED } from './scale';

/** the most pixels a developed picture has while playing; and the longest side it ever has */
const MOST = 4.2e6;
const LONGEST = 4096;
/** pixels under which a grainy picture is still worth enlarging with care */
const SMALL = 1.2e6;
/** still pictures kept developed */
const STILLS = 10;
/** sizes a moving picture is kept at (two clips of different shapes, cut back and forth) */
const TARGETS = 6;

const LARGER = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tMap;
uniform vec2 uSrc;
uniform float uUp, uClean, uGrain, uGrainColour;
const vec3 W = vec3(0.2126, 0.7152, 0.0722);
vec3 at(vec2 p){ return texture2D(tMap, (clamp(p, vec2(0.0), uSrc - 1.0) + 0.5) / uSrc).rgb; }

// drawn larger: each new pixel is made of the sixteen around it, more of them along an edge than across it
vec3 larger(vec2 uv){
  vec2 p = uv * uSrc - 0.5;
  vec2 b = floor(p);
  vec2 f = p - b;
  vec3 c[16];
  float l[16];
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
    vec3 q = at(b + vec2(float(i) - 1.0, float(j) - 1.0));
    c[j * 4 + i] = q;
    l[j * 4 + i] = dot(q, W);
  }
  // which way the edge runs here: from the slopes at the four pixels nearest
  float xx = 0.0, yy = 0.0, xy = 0.0;
  for (int j = 1; j < 3; j++) for (int i = 1; i < 3; i++) {
    int k = j * 4 + i;
    float w = (i == 1 ? 1.0 - f.x : f.x) * (j == 1 ? 1.0 - f.y : f.y) + 0.08;
    float gx = l[k + 1] - l[k - 1];
    float gy = l[k + 4] - l[k - 4];
    xx += w * gx * gx; yy += w * gy * gy; xy += w * gx * gy;
  }
  float d = sqrt((xx - yy) * (xx - yy) + 4.0 * xy * xy);
  float sum = xx + yy;
  // 0 no direction (a corner, noise) .. 1 one clean edge
  float one = sum > 1e-5 ? smoothstep(0.35, 0.95, d / sum) * smoothstep(0.0004, 0.004, sum) : 0.0;
  float ang = 0.5 * atan(2.0 * xy, xx - yy);
  vec2 across = vec2(cos(ang), sin(ang));
  vec2 along = vec2(-across.y, across.x);
  float sa = mix(1.0, 0.62, one);
  vec3 sumC = vec3(0.0);
  float sumW = 0.0;
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
    vec2 o = vec2(float(i) - 1.0, float(j) - 1.0) - f;
    float x = length(vec2(dot(o, across), dot(o, along) * sa));
    // a soft bell with a small dip under zero, nothing past two pixels
    float w = x < 1.0 ? 1.0 + x * x * (1.4 * x - 2.4) : x < 2.0 ? -0.4 * (x - 1.0) * (2.0 - x) * (2.0 - x) : 0.0;
    sumC += c[j * 4 + i] * w;
    sumW += w;
  }
  vec3 lo = min(min(c[5], c[6]), min(c[9], c[10]));
  vec3 hi = max(max(c[5], c[6]), max(c[9], c[10]));
  return clamp(sumC / sumW, lo, hi);
}

// grain: the average of what lies near and looks alike; colour is spread wider than light
vec3 smoothed(vec2 uv, vec3 here){
  vec2 px = 1.0 / uSrc;
  // (what "alike" is held against is itself taken from a few pixels, or grain is only like itself)
  vec3 mid = here * 0.3;
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) mid += texture2D(tMap, uv + (vec2(float(i), float(j)) * 1.6 - 0.8) * px).rgb * (0.7 / 4.0);
  float ml = dot(mid, W);
  vec3 mc = mid - ml;
  float kl = 1.0 / (2.0 * pow(uGrain * 2.2 + 0.004, 2.0));
  float kc = 1.0 / (2.0 * pow(uGrainColour * 3.0 + 0.012, 2.0));
  float sl = dot(here, W), wl = 1.0;
  vec3 sc = here - sl; float wc = 1.0;
  float a = 0.6;
  for (int i = 0; i < 16; i++) {
    // (between pixels, so that each look takes in four of them)
    float r = sqrt(float(i) + 0.7) * 1.05;
    vec3 q = texture2D(tMap, uv + vec2(cos(a), sin(a)) * r * px).rgb;
    a += 2.39996;
    float ql = dot(q, W);
    float d = (ql - ml) * (ql - ml) * kl;
    float w = exp(-d - r * r * 0.05);
    sl += ql * w; wl += w;
    vec3 qc = q - ql;
    vec3 dc = qc - mc;
    float w2 = exp(-dot(dc, dc) * kc - d * 0.25);
    sc += qc * w2; wc += w2;
  }
  float l = mix(dot(here, W), sl / wl, 0.78 * uClean);
  vec3 c = mix(here - dot(here, W), sc / wc, uClean);
  return l + c;
}

void main(){
  vec3 c = uUp > 0.5 ? larger(vUv) : texture2D(tMap, vUv).rgb;
  if (uClean > 0.01) c = smoothed(vUv, c);
  gl_FragColor = vec4(c, 1.0);
}`;

const DEVELOP = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tMap;
uniform vec2 uPx;
uniform float uTaps, uSharp, uReach, uCore;
uniform vec3 uGain;
uniform float uBlack, uWhite, uLift, uContrast, uPivot, uRoll, uTop, uSat, uTint;
uniform vec3 uShade, uLight;
uniform float uGradeOn, uGradeContrast, uGradeSat, uFade;
const vec3 W = vec3(0.2126, 0.7152, 0.0722);
${SCALED}
vec3 tone(vec3 x){
  vec3 y = max(x, 0.0);
  y = y * (1.0 + uLift) / (1.0 + uLift * y);
  vec3 u = min(y, 1.0);
  y += uContrast * (u - uPivot) * u * (1.0 - u) * 4.0;
  vec3 over = max(y - 0.78, 0.0);
  y = min(y, 0.78) + over / (1.0 + uRoll * over);
  return clamp(y, 0.0, 1.0) * uTop;
}

vec3 grade(vec3 c){
  float l = clamp(dot(c, W), 0.0, 1.0);
  float dark = (1.0 - l) * (1.0 - l);
  float lit = smoothstep(0.3, 1.0, l);
  vec3 v = clamp(c, 0.0, 1.0);
  v += uGradeContrast * (v - 0.45) * v * (1.0 - v) * 4.0;
  v = v * mix(vec3(1.0), uLight, lit) + uShade * dark * 4.0 * min(l + 0.08, 0.25);
  float m = dot(v, W);
  return clamp(uFade + (m + (v - m) * uGradeSat) * (1.0 - uFade), 0.0, 1.0);
}

void main(){
  vec3 c = texture2D(tMap, vUv).rgb;
  // a picture much larger than it is shown: every pixel of it that falls on this one counts (scale.ts)
  if (uTaps > 1.5) {
    // (while it plays: sixteen of its pixels in four reads)
    vec2 q = uPx * 0.25;
    c = (texture2D(tMap, vUv + q).rgb + texture2D(tMap, vUv - q).rgb + texture2D(tMap, vUv + vec2(q.x, -q.y)).rgb + texture2D(tMap, vUv + vec2(-q.x, q.y)).rgb) * 0.25;
  } else if (uTaps > 0.5) c = scaled(tMap, vUv, uPx * vec2(textureSize(tMap, 0)));
  if (uSharp > 0.004) {
    float l = dot(c, W);
    float lo = l, hi = l, s = l * 2.0;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.7853982 + 0.3927;
      float q = dot(texture2D(tMap, vUv + vec2(cos(a), sin(a)) * uPx * uReach).rgb, W);
      s += q; lo = min(lo, q); hi = max(hi, q);
    }
    float d = l - s / 10.0;
    // what is no more than grain is left alone
    d *= smoothstep(uCore * 0.6, uCore * 2.2, abs(d));
    // it leans towards the brightest or darkest neighbour and never gets there: stopped dead at it, soft
    // footage breaks into flat patches like a painting
    float room = max(d > 0.0 ? hi - l : l - lo, 1e-4);
    c += sign(d) * room * (1.0 - exp(-abs(d) * uSharp / room));
  }
  float top = max(c.r, max(c.g, c.b));
  float burnt = smoothstep(0.95, 1.0, top) * uTint;
  c = max((c * uGain - uBlack) / (uWhite - uBlack), 0.0);
  float l0 = dot(c, W);
  c = mix(c, vec3(l0), burnt * 0.8);
  float l = max(1e-4, l0);
  float k = tone(vec3(l)).x / l;
  c = mix(c * k, tone(c), 0.35);
  float m = dot(c, W);
  float own = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  c = m + (c - m) * (uSat > 1.0 ? mix(uSat, 1.0, smoothstep(0.25, 0.7, own)) : uSat);
  float hi = max(c.r, max(c.g, c.b));
  float cap = min(m, 1.0);
  if (hi > 1.0) c = mix(c, vec3(cap), clamp((hi - 1.0) / max(1e-4, hi - cap), 0.0, 1.0));
  c = clamp(c, 0.0, 1.0);
  if (uGradeOn > 0.5) c = grade(c);
  // half a step of fixed grain, so a lifted sky doesn't fall into bands
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  gl_FragColor = vec4(c + (n - 0.5) / 255.0, 1.0);
}`;

const sizeOf = (tex: THREE.Texture): [number, number] => {
  const i = tex.image as { videoWidth?: number; videoHeight?: number; displayWidth?: number; displayHeight?: number; naturalWidth?: number; naturalHeight?: number; width?: number; height?: number } | null;
  return [i?.videoWidth || i?.displayWidth || i?.naturalWidth || i?.width || 0, i?.videoHeight || i?.displayHeight || i?.naturalHeight || i?.height || 0];
};

export interface Asked {
  /** the size of the frame it is drawn for (the picture covers it), and how far it is pushed in */
  width: number;
  height: number;
  zoom: number;
  /** a photo, or a still of a clip: developed once and kept */
  still: boolean;
  /** which of a shot's pictures it is (two on screen at once need a place each) */
  slot: string;
}

class DevelopPass {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly mesh: THREE.Mesh;
  private readonly first: THREE.ShaderMaterial;
  private readonly second: THREE.ShaderMaterial;
  /** the first step's results (needed only until the second has run) */
  private between: (THREE.WebGLRenderTarget | undefined)[] = [];
  private moving = new Map<string, THREE.WebGLRenderTarget>();
  private stills = new Map<string, { rt: THREE.WebGLRenderTarget; recipe: Recipe; version: number }>();

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    const mat = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ vertexShader: FULLSCREEN_VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false });
    const n = (value = 0) => ({ value });
    this.first = mat(LARGER, { tMap: { value: null }, uSrc: { value: new THREE.Vector2(1, 1) }, uUp: n(), uClean: n(), uGrain: n(), uGrainColour: n() });
    this.second = mat(DEVELOP, {
      tMap: { value: null },
      uPx: { value: new THREE.Vector2(1, 1) },
      uTaps: n(),
      uSharp: n(),
      uReach: n(1),
      uCore: n(),
      uGain: { value: new THREE.Vector3(1, 1, 1) },
      uBlack: n(),
      uWhite: n(1),
      uLift: n(),
      uContrast: n(),
      uPivot: n(0.45),
      uRoll: n(),
      uTop: n(1),
      uSat: n(1),
      uTint: n(),
      uShade: { value: new THREE.Vector3() },
      uLight: { value: new THREE.Vector3(1, 1, 1) },
      uGradeOn: n(),
      uGradeContrast: n(),
      uGradeSat: n(1),
      uFade: n(),
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.second);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  private target(w: number, h: number) {
    return new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  }

  private draw(m: THREE.ShaderMaterial, rt: THREE.WebGLRenderTarget) {
    this.mesh.material = m;
    this.renderer.setRenderTarget(rt);
    this.renderer.render(this.scene, this.camera);
  }

  /** the first step, once: grain out of it (`clean`), or drawn larger */
  private step(i: number, tex: THREE.Texture, W: number, H: number, w: number, h: number, clean: Recipe | null): THREE.Texture {
    let rt = this.between[i];
    if (rt?.width !== w || rt.height !== h) {
      rt?.dispose();
      this.between[i] = rt = this.target(w, h);
    }
    const u = this.first.uniforms;
    u.tMap.value = tex;
    (u.uSrc.value as THREE.Vector2).set(W, H);
    u.uUp.value = clean ? 0 : 1;
    u.uClean.value = clean?.clean ?? 0;
    u.uGrain.value = clean?.grain ?? 0;
    u.uGrainColour.value = clean?.grainColour ?? 0;
    this.draw(this.first, rt);
    u.tMap.value = null;
    return rt.texture;
  }

  /** the developed picture; the picture itself when there is nothing to draw from yet */
  render(tex: THREE.Texture, r: Recipe, o: Asked): THREE.Texture {
    const [W, H] = sizeOf(tex);
    if (W < 2 || H < 2) return tex;
    // as large as the frame shows it, give or take: a small clip is drawn larger here, with care, and a far
    // larger one is brought down to half as large again
    // (in steps: a zoom that moves with the sound would want a new size every frame)
    const need = Math.max(o.width / W, o.height / H) * (Math.ceil(Math.max(1, o.zoom) * 4) / 4);
    // (while it plays, no larger than it is shown, and not drawn larger for a slight push-in: a dark 4K clip
    // took 14 ms of every frame, and takes 4 this way. A render has the time)
    const live = !o.still && !rendering();
    let k = need > (live ? 1.3 : 1.12) ? need : Math.min(1, need * (live ? 1.15 : 1.5));
    k = Math.min(k, Math.max(1, Math.sqrt(MOST / (W * H))), LONGEST / Math.max(W, H));
    const up = k > 1.05;
    if (!up && k > 0.8) k = Math.min(1, LONGEST / Math.max(W, H));
    const w = Math.max(2, Math.round(W * k));
    const h = Math.max(2, Math.round(H * k));
    if (o.still) {
      const had = this.stills.get(tex.uuid);
      if (had && had.recipe === r && had.version === tex.version && had.rt.width === w && had.rt.height === h) {
        this.stills.delete(tex.uuid);
        this.stills.set(tex.uuid, had);
        return had.rt.texture;
      }
    }

    const was = this.renderer.getRenderTarget();
    let from = tex;
    // grain goes at the picture's own size, before it is drawn larger. What was grainy and large has no fine
    // edges left to be careful with: the second step can enlarge it as it is
    const grainy = r.clean > 0.03;
    const sw = live ? Math.min(W, w) : W;
    const sh = live ? Math.min(H, h) : H;
    if (grainy) from = this.step(0, from, sw, sh, sw, sh, r);
    if (up && (!grainy || W * H < SMALL)) from = this.step(1, from, W, H, w, h, null);

    // sharpening, by how many of the developed picture's pixels an edge takes: two and a bit is as sharp as a
    // camera gets, and wants next to nothing
    // (no edge anywhere: it is out of focus, and all there is to sharpen is what the file's packing left behind)
    const width = (r.edge > 0 ? r.edge : 2.5) * k;
    const soft = Math.max(0, Math.min(1, (width - 2.1) / 2.4));
    const u = this.second.uniforms;
    u.tMap.value = from;
    (u.uPx.value as THREE.Vector2).set(1 / w, 1 / h);
    u.uTaps.value = up || k >= 0.8 ? 0 : !live ? 1 : grainy ? 0 : 2;
    // (a picture drawn much larger has no more detail to find, only the file's packing to bring out)
    const stretched = Math.max(0, Math.min(1, (k - 1) / 2));
    u.uSharp.value = (0.12 + 1.6 * soft) * (1 - 0.35 * stretched) * r.crisp;
    u.uReach.value = Math.max(1, Math.min(3.2, width * 0.42));
    u.uCore.value = 0.002 + 0.004 * stretched + r.grain * (1 - 0.6 * r.clean);
    (u.uGain.value as THREE.Vector3).fromArray(r.gain);
    u.uBlack.value = r.black;
    u.uWhite.value = r.white;
    u.uLift.value = r.lift;
    u.uContrast.value = r.contrast;
    u.uPivot.value = r.pivot;
    u.uRoll.value = r.roll;
    u.uTop.value = r.top;
    u.uSat.value = r.sat;
    const spread = Math.max(...r.gain) - Math.min(...r.gain);
    const e = Math.max(0, Math.min(1, (spread - 0.02) / 0.1));
    u.uTint.value = e * e * (3 - 2 * e);
    const g = r.grade;
    u.uGradeOn.value = g ? 1 : 0;
    if (g) {
      (u.uShade.value as THREE.Vector3).fromArray(g.shade);
      (u.uLight.value as THREE.Vector3).fromArray(g.light);
      u.uGradeContrast.value = g.contrast;
      u.uGradeSat.value = g.sat;
      u.uFade.value = g.fade;
    }

    const rt = o.still ? this.still(tex, w, h, r) : this.place(o.slot, w, h);
    this.draw(this.second, rt);
    u.tMap.value = null;
    this.renderer.setRenderTarget(was);
    return rt.texture;
  }

  private place(slot: string, w: number, h: number): THREE.WebGLRenderTarget {
    const key = `${slot}|${w}x${h}`;
    const rt = this.moving.get(key) ?? this.target(w, h);
    this.moving.delete(key);
    this.moving.set(key, rt);
    for (const [k, x] of this.moving) {
      if (this.moving.size <= TARGETS) break;
      x.dispose();
      this.moving.delete(k);
    }
    return rt;
  }

  private made = 0;
  private still(tex: THREE.Texture, w: number, h: number, recipe: Recipe): THREE.WebGLRenderTarget {
    let had = this.stills.get(tex.uuid);
    if (had && (had.rt.width !== w || had.rt.height !== h)) {
      had.rt.dispose();
      had = undefined;
    }
    const rt = had?.rt ?? this.target(w, h);
    this.stills.delete(tex.uuid);
    this.stills.set(tex.uuid, { rt, recipe, version: tex.version });
    // (for whoever keeps something made from it)
    rt.texture.userData.made = ++this.made;
    for (const [k, x] of this.stills) {
      if (this.stills.size <= STILLS) break;
      x.rt.dispose();
      this.stills.delete(k);
    }
    return rt;
  }

  /** let every picture go (the shaders stay compiled) */
  free() {
    for (const x of this.between) x?.dispose();
    this.between = [];
    for (const x of this.moving.values()) x.dispose();
    this.moving.clear();
    for (const x of this.stills.values()) x.rt.dispose();
    this.stills.clear();
  }

  /** draw both steps once, on a tiny picture (compiles them ahead of the first shot) */
  warm(tex: THREE.Texture) {
    const was = this.renderer.getRenderTarget();
    const rt = this.target(16, 16);
    this.first.uniforms.tMap.value = this.second.uniforms.tMap.value = tex;
    this.draw(this.first, rt);
    this.draw(this.second, rt);
    this.first.uniforms.tMap.value = this.second.uniforms.tMap.value = null;
    this.renderer.setRenderTarget(was);
    rt.dispose();
  }
}

/* ───────── one per renderer ───────── */

const made = new WeakMap<THREE.WebGLRenderer, { pass: DevelopPass; users: number }>();

/** the renderer's developing (its shaders live as long as the renderer does) */
export function developOn(renderer: THREE.WebGLRenderer): DevelopPass {
  let e = made.get(renderer);
  if (!e) made.set(renderer, (e = { pass: new DevelopPass(renderer), users: 0 }));
  return e.pass;
}

/** a stage begins (1) or stops (-1) using it: the last one out lets the pictures go */
export function developUsers(renderer: THREE.WebGLRenderer, by: 1 | -1) {
  developOn(renderer);
  const e = made.get(renderer)!;
  e.users = Math.max(0, e.users + by);
  if (!e.users) e.pass.free();
}
