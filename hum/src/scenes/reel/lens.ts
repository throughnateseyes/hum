/** The lens every reel scene is seen through: what is out of focus, glow in the air, and back from linear light. */
import * as THREE from 'three';
import { FULLSCREEN_VERT } from '../../core/glsl';
import { createFullscreenQuad } from '../../core/sceneHelpers';

/** what isn't in focus, blurred by how far it is from what is (distance is kept in alpha) */
const FOCUS_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tScene;
uniform vec2 uRes;
uniform float uFocus, uOpen, uMost;
float blurOf(float z) { return clamp(uOpen * (z - uFocus) / max(z, 0.1), -1.0, 1.0) * uMost; }
void main() {
  vec4 here = texture2D(tScene, vUv);
  float mine = abs(blurOf(here.a));
  vec3 c = here.rgb;
  float n = 1.0, a = 0.4;
  float lod = clamp(log2(max(0.4 * mine, 1.0)), 0.0, 2.0);
  for (int i = 0; i < 36; i++) {
    float r = sqrt((float(i) + 0.6) / 36.0) * uMost;
    a += 2.39996323;
    vec4 t = textureLod(tScene, vUv + vec2(cos(a), sin(a)) * r / uRes, lod);
    float b = abs(blurOf(t.a));
    if (t.a > here.a) b = min(b, mine * 1.6);
    c += mix(c / n, t.rgb, smoothstep(r - 1.0, r + 1.0, b));
    n += 1.0;
  }
  gl_FragColor = vec4(c / n, 1.0);
}
`;

const LENS_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tScene, tFocus, tAir;
uniform vec2 uRes, uAirPx; // (one pixel of the air, 0: there is none)
uniform float uGlow, uFade, uExpose;
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 halo(float lod, float r) {
  vec2 px = r * exp2(lod) / uRes;
  vec3 s = textureLod(tScene, vUv, lod).rgb * 2.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.7854 + 0.39;
    s += textureLod(tScene, clamp(vUv + vec2(cos(a), sin(a)) * px, 0.001, 0.999), lod).rgb;
  }
  return s / 10.0;
}
void main() {
  vec3 c = texture2D(tFocus, vUv).rgb;
  if (uAirPx.x > 0.0) {
    // light hanging in the air, gathered at half size: smoothed over the steps it was gathered in
    vec3 s = vec3(0.0);
    float n = 0.0;
    for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
      float w = (3.0 - abs(float(x))) * (3.0 - abs(float(y)));
      s += w * texture2D(tAir, vUv + vec2(float(x), float(y)) * uAirPx).rgb;
      n += w;
    }
    c += s / n;
  }
  // bright things spread a little into the air round them
  vec3 g = halo(3.0, 1.0) * 0.4 + halo(5.0, 1.0) * 0.35 + halo(6.5, 0.9) * 0.25;
  c += g * uGlow;
  c *= uExpose;
  float aspect = uRes.x / uRes.y;
  vec2 v = (vUv - 0.5) * vec2(min(aspect, 1.3), min(1.0 / aspect, 1.3));
  c *= 1.0 - uFade * smoothstep(0.3, 1.0, length(v) * 1.15);
  // a picture in the place looks as it does in the clip; only what is brighter rolls off
  vec3 over = max(c - 0.8, 0.0);
  c = min(c, vec3(0.8)) + 0.2 * (1.0 - exp(-over / 0.2));
  c = pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));
  c += (h21(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(c, 1.0);
}
`;

/** a target the scene is drawn into: smoothed, with mipmaps, and distance in alpha */
export const sceneTarget = (samples = 4) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: true, samples, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });

export class Lens {
  private readonly soft = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
  private readonly u = {
    tScene: { value: null as THREE.Texture | null },
    tFocus: { value: null as THREE.Texture | null },
    tAir: { value: null as THREE.Texture | null },
    uRes: { value: new THREE.Vector2(1, 1) },
    uAirPx: { value: new THREE.Vector2(0, 0) },
    uFocus: { value: 10 },
    uOpen: { value: 0 },
    uMost: { value: 0 },
    uGlow: { value: 0.1 },
    uFade: { value: 0.4 },
    uExpose: { value: 1 },
  };
  private readonly mats = [FOCUS_FRAG, LENS_FRAG].map((fragmentShader) => new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: FULLSCREEN_VERT, fragmentShader, depthTest: false, depthWrite: false }));
  private readonly quads = this.mats.map((m) => createFullscreenQuad(m));

  /** what is sharp (m from the camera), how shallow the focus is, 0..1, and how far bright things spread */
  set(focus: number, open: number, glow: number, expose = 1) {
    this.u.uFocus.value = focus;
    this.u.uOpen.value = open;
    this.u.uGlow.value = glow;
    this.u.uExpose.value = expose;
  }

  render(r: THREE.WebGLRenderer, scene: THREE.WebGLRenderTarget, out: THREE.WebGLRenderTarget, air?: THREE.WebGLRenderTarget) {
    const { width, height } = scene;
    this.u.uRes.value.set(width, height);
    this.u.tScene.value = scene.texture;
    this.u.uMost.value = (Math.min(width, height) / 720) * 12;
    this.u.tAir.value = air?.texture ?? null;
    this.u.uAirPx.value.set(air ? 1 / air.width : 0, air ? 1 / air.height : 0);
    if (this.u.uOpen.value > 0.02) {
      if (this.soft.width !== width || this.soft.height !== height) this.soft.setSize(width, height);
      this.quads[0].render(r, this.soft);
      this.u.tFocus.value = this.soft.texture;
    } else this.u.tFocus.value = scene.texture;
    this.quads[1].render(r, out);
  }

  dispose() {
    this.soft.dispose();
    for (const m of this.mats) m.dispose();
    for (const q of this.quads) q.dispose();
  }
}
