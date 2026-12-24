/**
 * Photos that live: a photo is looked at by a camera that really moves. How far away everything in it is
 * is known (src/depth), so what is near slides past what is far, a push goes in among the things rather
 * than on a print of them, and the focus can come to the subject.
 *
 *   photoMove    where the camera is at a moment of the shot, from the moment of the song (pure)
 *   PhotoPass    draws the photo as that camera sees it; the shot is then framed on it as on any clip
 *
 * What a near thing uncovers as it slides isn't in the photo: it is filled from what is beside it further
 * away (made once per photo), and the moves are kept small enough for that never to be looked at.
 */
import * as THREE from 'three';
import { FULLSCREEN_VERT } from '../core/glsl';
import type { ClipScene } from '../depth/types';
import type { MomentId } from '../moments';
import { clamp01, smooth } from './time';
import { unit } from './treatments/common';

export interface PhotoMove {
  /** how far the nearest thing slides against the farthest (shares of the frame's width and height) */
  x: number;
  y: number;
  /** how much larger the nearest thing gets than the farthest */
  in: number;
  /** what is in focus: 0 what is far, 1 what is near, null the subject; between the two it is on its way there */
  from: number | null;
  arrive: number;
  /** how soft the rest is, 0..1 */
  blur: number;
}

/** the most a slide and a push do */
const SLIDE = 0.03;
const PUSH = 0.075;

const ease = (u: number) => u * u * (3 - 2 * u);

/**
 * The camera at a moment of a shot. `zoom` and `x` are the shot's own push and slide (moments/recipes.ts):
 * the camera in the photo goes the same way.
 */
export function photoMove(moment: MomentId | undefined, at: { u: number; tau: number; length: number }, cam: { zoom: number; x: number }, layout: number): PhotoMove {
  const side = unit(layout, 23) < 0.5 ? -1 : 1;
  const u = clamp01(at.u);
  // a push alone looks flat in the middle: it always goes a little to one side as well
  const across = cam.x ? cam.x / 0.8 : side * (u - 0.5) * 1.1;
  // (the camera goes right: what is near goes left, further than the rest)
  const m: PhotoMove = { x: -across * SLIDE * 0.5, y: (u - 0.5) * SLIDE * 0.22 * (unit(layout, 29) - 0.5), in: ((cam.zoom - 1.08) / 0.16) * PUSH * 0.5, from: null, arrive: 1, blur: 0 };
  m.in = Math.max(-PUSH, Math.min(PUSH, m.in));
  const long = smooth(2, 3.2, at.length);
  // the picture comes to the subject out of what is behind it
  if (moment === 'reveal' && long > 0) {
    m.from = 0;
    m.arrive = ease(clamp01((at.tau - 0.35) / Math.min(2.2, at.length * 0.4)));
    m.blur = long * 0.85;
  }
  // everything but the subject falls away
  if (moment === 'held' || moment === 'ache') m.blur = long * ease(u) * (moment === 'held' ? 0.8 : 0.5);
  return m;
}

/** what a photo's depth comes to for its camera */
export interface PhotoDepth {
  /** the nearest and farthest of what it has, in the map's own bytes (0..1) */
  range: [number, number];
  /** the map without what is thin */
  map: Uint8Array;
  /** 0..1: how much of the photo is thin things in front of something far (cables, branches): moved a lot they'd bend */
  thin: number;
}

/** the least (or most) of what lies within r cells, along one side and then the other */
function spread(map: Uint8Array, w: number, h: number, r: number, most: boolean): Uint8Array {
  const pass = (from: Uint8Array, along: number, across: number, step: number, next: number) => {
    const to = new Uint8Array(from.length);
    for (let j = 0; j < across; j++)
      for (let i = 0; i < along; i++) {
        let v = most ? 0 : 255;
        for (let q = Math.max(0, i - r); q <= Math.min(along - 1, i + r); q++) {
          const b = from[j * next + q * step];
          if (most ? b > v : b < v) v = b;
        }
        to[j * next + i * step] = v;
      }
    return to;
  };
  return pass(pass(map, w, h, 1, w), h, w, w, 1);
}

const depths = new WeakMap<Uint8Array, { of: PhotoDepth | null }>();

/** a photo's depth, made ready for a camera that moves in it (null: there is none, or it is as good as flat) */
export function photoDepth(s: ClipScene): PhotoDepth | null {
  const map = s.maps[0];
  if (!map) return null;
  let had = depths.get(map);
  if (!had) {
    const count = new Uint32Array(256);
    for (const b of map) count[b]++;
    const at = (share: number) => {
      let n = 0;
      for (let b = 0; b < 256; b++) if ((n += count[b]) >= map.length * share) return b;
      return 255;
    };
    const lo = at(0.03);
    const hi = at(0.985);
    if (hi - lo < 34) had = { of: null };
    else {
      // a cable or a lamp post is told from the sky behind it only here and there: it goes with the sky, whole
      const r = Math.max(2, Math.round(Math.max(s.width, s.height) * 0.011));
      const open = spread(spread(map, s.width, s.height, r, false), s.width, s.height, r, true);
      let thin = 0;
      for (let i = 0; i < map.length; i++) if (map[i] - open[i] > (hi - lo) * 0.1) thin++;
      had = { of: { range: [lo / 255, hi / 255], map: open, thin: thin / map.length } };
    }
    depths.set(map, had);
  }
  return had.of;
}

/** how near the subject is on that scale */
export function depthOf(s: ClipScene, { map, range }: PhotoDepth, x: number, y: number): number {
  const r = Math.max(2, Math.round(s.width * 0.035));
  const cx = Math.round(x * (s.width - 1));
  const cy = Math.round(y * (s.height - 1));
  const near: number[] = [];
  for (let j = Math.max(0, cy - r); j <= Math.min(s.height - 1, cy + r); j++) for (let i = Math.max(0, cx - r); i <= Math.min(s.width - 1, cx + r); i++) near.push(map[j * s.width + i]);
  near.sort((a, b) => a - b);
  // (the subject is the nearer of what is round the point)
  return clamp01((near[Math.floor(near.length * 0.7)] / 255 - range[0]) / (range[1] - range[0]));
}

/** the photo made small, each point the mean of what it stands for */
const SHRINK = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tMap;
uniform vec2 uStep;
void main() {
  vec3 c = vec3(0.0);
  for (int j = 0; j < 6; j++) for (int i = 0; i < 6; i++) c += texture2D(tMap, vUv + ((vec2(float(i), float(j)) + 0.5) / 6.0 - 0.5) * uStep).rgb;
  gl_FragColor = vec4(c / 36.0, 1.0);
}
`;

/** the small depth map pulled to the photo's own edges: a point is as near as what is round it in its own colours */
const REFINE = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tDepth, tGuide, tSmall;
uniform vec2 uSize, uRange;
void main() {
  vec3 c = texture2D(tGuide, vUv).rgb;
  vec2 px = 1.0 / uSize;
  vec2 home = (floor(vUv * uSize) + 0.5) * px;
  float sum = 0.0, ws = 0.0;
  for (int j = -3; j <= 3; j++) for (int i = -3; i <= 3; i++) {
    vec2 q = home + vec2(float(i), float(j)) * px;
    vec3 d = texture2D(tSmall, q).rgb - c;
    vec2 off = (q - vUv) * uSize;
    float w = exp(-dot(d, d) * 60.0) * exp(-dot(off, off) * 0.16) + 1e-5;
    sum += texture2D(tDepth, q).r * w;
    ws += w;
  }
  gl_FragColor = vec4(clamp((sum / ws - uRange.x) / (uRange.y - uRange.x), 0.0, 1.0), 0.0, 0.0, 1.0);
}
`;

/** small steps in the depth evened out, so nothing straight bends; the large ones, where one thing stands before another, stay */
const EVEN = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tDepth;
uniform vec2 uSize;
uniform float uSpan;
void main() {
  float own = texture2D(tDepth, vUv).r;
  float sum = 0.0, ws = 0.0;
  for (int j = -5; j <= 5; j++) for (int i = -5; i <= 5; i++) {
    vec2 o = vec2(float(i), float(j));
    float v = texture2D(tDepth, vUv + o * 1.5 / uSize).r;
    float d = (v - own) / uSpan;
    float w = exp(-dot(o, o) * 0.06) * exp(-d * d * 22.0);
    sum += v * w;
    ws += w;
  }
  gl_FragColor = vec4(sum / ws, 0.0, 0.0, 1.0);
}
`;

/** near things grown by a hair, so their own soft edge goes with them and not with what is behind */
const GROW = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tNear;
uniform vec2 uTexel;
void main() {
  float most = 0.0;
  for (int k = 0; k < 12; k++) {
    float a = float(k) * 0.5236;
    most = max(most, texture2D(tNear, vUv + vec2(cos(a), sin(a)) * uTexel * (k % 2 == 0 ? 2.6 : 1.5)).r);
  }
  float own = texture2D(tNear, vUv).r;
  gl_FragColor = vec4(max(own, most), 0.0, 0.0, 1.0);
}
`;

/** what is behind the near things, guessed from what is beside them */
const BEHIND = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tNear, tGuide;
uniform float uAspect;
void main() {
  float least = 1.0;
  for (int k = 0; k < 40; k++) {
    float r = sqrt((float(k) + 0.5) / 40.0) * 0.06;
    float a = float(k) * 2.39996;
    least = min(least, texture2D(tNear, vUv + vec2(cos(a) / uAspect, sin(a)) * r).r);
  }
  vec3 c = vec3(0.0);
  float ws = 0.0;
  for (int k = 0; k < 90; k++) {
    float r = sqrt((float(k) + 0.5) / 90.0) * 0.07;
    float a = float(k) * 2.39996;
    vec2 q = clamp(vUv + vec2(cos(a) / uAspect, sin(a)) * r, 0.002, 0.998);
    float d = texture2D(tNear, q).r - least;
    float w = exp(-d * d * 220.0) / (0.004 + r * r * 6.0) + 1e-5;
    c += texture2D(tGuide, q).rgb * w;
    ws += w;
  }
  gl_FragColor = vec4(c / ws, 1.0);
}
`;

const LOOK = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tMap, tNear, tBehind;
uniform vec2 uSlide, uCentre, uSoft;
uniform float uIn, uAt;
// how far a thing this near is moved, at this point of the picture; at the photo's own edge nothing moves, so there is never nothing to show
vec2 moved(float d) {
  vec2 e = smoothstep(vec2(0.0), vec2(0.07), min(vUv, 1.0 - vUv));
  return (d - uAt) * (uSlide + (vUv - uCentre) * uIn) * e;
}
vec3 photo(vec2 q) {
  vec3 c = texture2D(tMap, q + uSoft * vec2(0.25, 0.1)).rgb + texture2D(tMap, q + uSoft * vec2(-0.1, 0.25)).rgb;
  c += texture2D(tMap, q + uSoft * vec2(-0.25, -0.1)).rgb + texture2D(tMap, q + uSoft * vec2(0.1, -0.25)).rgb;
  return c * 0.25;
}
void main() {
  const float N = 16.0;
  float k = 1.0, wasK = 1.0, was = 0.0, d = 0.0;
  bool first = true;
  for (int i = 0; i <= 16; i++) {
    k = 1.0 - float(i) / N;
    d = texture2D(tNear, vUv - moved(k)).r;
    if (d >= k) break;
    first = false;
    wasK = k;
    was = d;
  }
  float f0 = was - wasK;
  float f1 = d - k;
  float at = first ? k : mix(wasK, k, clamp(f0 / min(-1e-5, f0 - f1), 0.0, 1.0));
  // met from the side: this is what the near thing used to hide
  float side = first ? 0.0 : smoothstep(0.05, 0.13, f1 - 1.0 / N);
  vec3 c = photo(vUv - moved(at));
  if (side > 0.0) c = mix(c, texture2D(tBehind, vUv - moved(was)).rgb, side);
  gl_FragColor = vec4(c, mix(at, was, side));
}
`;

/** what is out of focus goes soft; what is sharp never bleeds into it */
const FOCUS = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tMap;
uniform float uFocus, uBlur, uAspect;
float soft(float d) { return clamp(abs(d - uFocus) * 1.7 - 0.12, 0.0, 1.0) * uBlur; }
void main() {
  vec4 own = texture2D(tMap, vUv);
  float mine = soft(own.a);
  vec3 c = own.rgb;
  float ws = 1.0;
  // the looks lie some points apart: where it is soft each takes in the points between, or the gaps show as a pattern
  float wide = 2.5 * smoothstep(0.1, 0.6, mine);
  for (int i = 1; i < 16; i++) {
    // (near and far in turn, so a few looks tell whether anything soft is about: most of a sharp subject is done then)
    if (i == 6 && mine < 0.02 && ws < 1.02) break;
    float k = mod(float(i) * 7.0, 16.0);
    float r = sqrt(k / 16.0);
    float a = k * 2.39996;
    vec4 s = texture2D(tMap, vUv + vec2(cos(a) / uAspect, sin(a)) * r * uBlur * 0.016, wide);
    // it reaches here if it is itself that soft, or it is behind and this point is
    float reach = own.a < s.a - 0.04 ? soft(s.a) : min(soft(s.a), mine);
    float w = smoothstep(-0.08, 0.08, reach - r * uBlur);
    c += s.rgb * w;
    ws += w;
  }
  gl_FragColor = vec4(c / ws, 1.0);
}
`;

interface Known {
  map: Uint8Array;
  /** the picture its hidden sides were filled in from */
  from: string;
  near: THREE.WebGLRenderTarget;
  behind: THREE.WebGLRenderTarget;
}

export class PhotoPass {
  private readonly known = new Map<string, Known>();
  private readonly mats = new Map<string, THREE.ShaderMaterial>();
  private readonly quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private out: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget] | null = null;

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  /**
   * The photo as the moved camera sees it. `centre`: the subject, which stays where it is; `size`: how large
   * the picture is wanted (px); `win`: the part of it the frame shows (the move is told in the frame's sizes).
   * `all`: the rest of it is wanted too, not only what is in the frame.
   */
  look(texture: THREE.Texture, s: ClipScene, depth: PhotoDepth, m: PhotoMove, centre: { x: number; y: number }, win: { u: number; v: number; w: number; h: number }, size: { w: number; h: number }, all: boolean): THREE.Texture {
    const r = this.renderer;
    const was = r.getRenderTarget();
    const k = this.of(texture, s, depth);
    const img = texture.image as { width: number; height: number };
    const share = Math.min(1, 3200 / Math.max(size.w, size.h), (img.width * 1.5) / size.w);
    const w = Math.max(2, Math.round(size.w * share));
    const h = Math.max(2, Math.round(w / s.aspect));
    if (!this.out || this.out[0].width !== w || this.out[0].height !== h) {
      this.out?.forEach((t) => t.dispose());
      this.out = [target(w, h), target(w, h)];
      this.out[0].texture.generateMipmaps = true;
      this.out[0].texture.minFilter = THREE.LinearMipmapLinearFilter;
    }
    const at = depthOf(s, depth, centre.x, centre.y);
    const much = 1 - 0.6 * smooth(0.02, 0.1, depth.thin);
    const u = { tMap: texture, tNear: k.near.texture, tBehind: k.behind.texture, uSlide: new THREE.Vector2(m.x * win.w * much, m.y * win.h * much), uCentre: new THREE.Vector2(centre.x, centre.y), uSoft: new THREE.Vector2(1 / w, 1 / h), uIn: m.in * much, uAt: at };
    // (with room for the shot's own pushes and slides; a tall frame shows a third of a wide photo)
    const reach = all ? 9 : 0.65;
    const x0 = Math.max(0, Math.floor((win.u - win.w * reach) * w));
    const y0 = Math.max(0, Math.floor((win.v - win.h * reach) * h));
    const x1 = Math.min(w, Math.ceil((win.u + win.w * reach) * w));
    const y1 = Math.min(h, Math.ceil((win.v + win.h * reach) * h));
    for (const t of this.out) {
      t.scissorTest = true;
      t.scissor.set(x0, y0, x1 - x0, y1 - y0);
    }
    this.draw('look', LOOK, u, this.out[0]);
    let out = this.out[0];
    if (m.blur > 0.02) {
      const focus = m.from === null ? at : (at > 0.35 ? m.from : 1 - m.from) * (1 - m.arrive) + at * m.arrive;
      this.draw('focus', FOCUS, { tMap: out.texture, uFocus: focus, uBlur: m.blur * win.h, uAspect: s.aspect }, this.out[1]);
      out = this.out[1];
    }
    r.setRenderTarget(was);
    return out.texture;
  }

  /** compile what it draws with, ahead of the first photo (only ever on a pass kept for that: see warmShots) */
  warm() {
    const to = target(8, 8);
    for (const [id, frag] of Object.entries({ shrink: SHRINK, even: EVEN, refine: REFINE, grow: GROW, behind: BEHIND, look: LOOK, focus: FOCUS })) this.draw(id, frag, {}, to);
    to.dispose();
  }

  /** what is made once of a photo */
  private of(texture: THREE.Texture, s: ClipScene, { map, range }: PhotoDepth): Known {
    const had = this.known.get(s.id);
    // (a developed photo is drawn again into the same texture when its colours change)
    const from = `${texture.uuid}|${texture.userData.made ?? ''}`;
    if (had?.map === map && had.from === from) return had;
    if (had) this.drop(s.id);
    const long = 1024;
    const w = Math.round(s.aspect >= 1 ? long : long * s.aspect);
    const h = Math.round(w / s.aspect);
    const guide = target(w, h);
    const small = target(s.width, s.height);
    const rough = target(w, h, true);
    const near = target(w, h, true);
    const behind = target(Math.round(w * 0.6), Math.round(h * 0.6));
    const depth = new THREE.DataTexture(map, s.width, s.height, THREE.RedFormat, THREE.UnsignedByteType);
    depth.unpackAlignment = 1;
    depth.magFilter = depth.minFilter = THREE.LinearFilter;
    depth.needsUpdate = true;
    this.draw('shrink', SHRINK, { tMap: texture, uStep: new THREE.Vector2(1 / w, 1 / h) }, guide);
    this.draw('shrink', SHRINK, { tMap: guide.texture, uStep: new THREE.Vector2(1 / s.width, 1 / s.height) }, small);
    const even = [target(s.width, s.height, true), target(s.width, s.height, true)];
    even.forEach((to, i) => this.draw('even', EVEN, { tDepth: i ? even[0].texture : depth, uSize: new THREE.Vector2(s.width, s.height), uSpan: range[1] - range[0] }, to));
    this.draw('refine', REFINE, { tDepth: even[1].texture, tGuide: guide.texture, tSmall: small.texture, uSize: new THREE.Vector2(s.width, s.height), uRange: new THREE.Vector2(range[0], range[1]) }, rough);
    this.draw('grow', GROW, { tNear: rough.texture, uTexel: new THREE.Vector2(1 / w, 1 / h) }, near);
    this.draw('behind', BEHIND, { tNear: near.texture, tGuide: guide.texture, uAspect: s.aspect }, behind);
    for (const t of [guide, small, rough, depth, ...even]) t.dispose();
    const made = { map, from, near, behind };
    this.known.set(s.id, made);
    if (this.known.size > 6) this.drop(this.known.keys().next().value!);
    return made;
  }

  private drop(id: string) {
    const k = this.known.get(id);
    k?.near.dispose();
    k?.behind.dispose();
    this.known.delete(id);
  }

  private draw(id: string, fragmentShader: string, values: Record<string, unknown>, to: THREE.WebGLRenderTarget) {
    let m = this.mats.get(id);
    if (!m) {
      m = new THREE.ShaderMaterial({ vertexShader: FULLSCREEN_VERT, fragmentShader, uniforms: Object.fromEntries(Object.keys(values).map((k) => [k, { value: null }])), depthTest: false, depthWrite: false, blending: THREE.NoBlending });
      this.mats.set(id, m);
    }
    for (const [k, v] of Object.entries(values)) m.uniforms[k].value = v;
    this.quad.material = m;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    for (const id of [...this.known.keys()]) this.drop(id);
    this.out?.forEach((t) => t.dispose());
    this.out = null;
    for (const m of this.mats.values()) m.dispose();
    this.mats.clear();
    this.quad.geometry.dispose();
  }
}

const target = (w: number, h: number, fine = false) =>
  new THREE.WebGLRenderTarget(Math.max(2, w), Math.max(2, h), { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: fine ? THREE.HalfFloatType : THREE.UnsignedByteType });
