/**
 * Clay Orb: a lump of clay on a studio sweep. Sub inflates it, kicks dent it, mids ripple the skin and a
 * drop throws up spikes.
 *
 * With "Shaped by the song" on, the clay sits on the floor like a piece on a wheel and the song works it:
 *   quiet   a rough lump, sagging a little, the camera close
 *   verse   flutes begin to show as it turns
 *   build   it is wrung: drawn up tall, twisted, pinched at the waist, while the light closes in
 *   drop    it leaps, spikes, sheds crumbs that fall and stay lying round it, and the sweep changes colour
 *   chorus  a wide, open, fluted form
 * All of that is worked out from the song (Journey) and the time since the drop, never added up.
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { defineThreeScene } from '../../core/sceneHelpers';
import { Journey } from './telling';
import { num } from '../../core/uniforms';
import type { ParamDef } from '../../core/types';
import {
  BACKDROP_VERT,
  isLightPalette,
  makeBackdrop,
  makeMaterial,
  Spring,
  approach,
  stepDt,
  syncMaterial,
} from './common';

const params: ParamDef[] = [
  { id: 'size', label: 'Size', group: 'Shape', type: 'number', min: 0.5, max: 1.4, step: 0.01, default: 1 },
  { id: 'form', label: 'Shaped by the song', group: 'Shape', type: 'bool', default: false, hint: 'The clay sits on the floor and the song works it: a rough lump, wrung tall in a build, leaping on the drop into an open fluted form' },
  { id: 'blob', label: 'Blobbiness', group: 'Shape', type: 'number', min: 0, max: 1, step: 0.01, default: 0.45, hint: 'Low-frequency lumpiness' },
  { id: 'inflate', label: 'Sub inflate', group: 'Reactivity', type: 'number', min: 0, max: 1, step: 0.01, default: 0.55 },
  { id: 'dent', label: 'Kick dent', group: 'Reactivity', type: 'number', min: 0, max: 1, step: 0.01, default: 0.6 },
  { id: 'ripple', label: 'Mid ripple', group: 'Reactivity', type: 'number', min: 0, max: 1, step: 0.01, default: 0.5 },
  { id: 'grain', label: 'Air grain', group: 'Surface', type: 'number', min: 0, max: 1, step: 0.01, default: 0.35 },
  { id: 'spike', label: 'Drop shatter', group: 'Reactivity', type: 'number', min: 0, max: 1, step: 0.01, default: 0.7 },
  { id: 'spin', label: 'Spin', group: 'Motion', type: 'number', min: 0, max: 1, step: 0.01, default: 0.25 },
  { id: 'tint', label: 'Accent tint', group: 'Color', type: 'number', min: 0, max: 1, step: 0.01, default: 0.25 },
  { id: 'glaze', label: 'Glaze', group: 'Surface', type: 'number', min: 0, max: 1, step: 0.01, default: 0.2, hint: 'Matte clay → glazed ceramic' },
  { id: 'lamp', label: 'Studio light', group: 'Color', type: 'number', min: 0, max: 1, step: 0.01, default: 0.6, hint: 'A lamp from the upper left: a pool of light on the sweep and a real shadow across the floor. 0 is flat' },
  { id: 'flood', label: 'Drop colour', group: 'Color', type: 'number', min: 0, max: 1, step: 0.01, default: 0, hint: 'The drop turns the sweep to the accent colour until the song calms down' },
];

/** where the floor is, in the clay's own radii */
const FLOOR = -1.02;
/** the lamp, for the clay, its crumbs and the shadow on the floor */
const LAMP = 'normalize(vec3(-0.62, 0.74, 0.52))';

const VERT = /* glsl */ `
uniform float uT, uInfl, uPunch, uDent, uRip, uSpike;
uniform vec3 uDentDir;
uniform vec4 uWork;  // how even the clay is, how deep its flutes are, how far it is twisted, how tall it is drawn
uniform float uPinch, uFloor;
varying vec3 vN;
varying vec3 vWPos;
varying vec3 vDir;
varying float vCav;

// 3D cellular F1 → conical spikes at cell centres
float spikes(vec3 p) {
  vec3 q = p * 3.4;
  vec3 i = floor(q);
  vec3 f = fract(q);
  float d = 8.0;
  for (int z = -1; z <= 1; z++)
  for (int y = -1; y <= 1; y++)
  for (int x = -1; x <= 1; x++) {
    vec3 o = vec3(float(x), float(y), float(z));
    vec3 h = i + o;
    vec3 r = vec3(hash21(h.xy + h.z * 17.0), hash21(h.yz + h.x * 31.0), hash21(h.zx + h.y * 7.0));
    d = min(d, length(o + r - f));
  }
  return pow(max(1.0 - d * 1.7, 0.0), 1.6);
}

// local (non-global) displacement → used for cavities / AO
float localDisp(vec3 p) {
  float d = fbm3(p * 1.15 + vec3(0.0, uT * 0.11, uT * 0.05), 3) * (0.06 + 0.3 * u_blob) * (1.0 - 0.72 * uWork.x);
  if (uWork.y > 0.002) {
    // nine flutes, running round as the clay is twisted and dying away at both ends
    float k = 0.5 + 0.5 * cos(atan(p.z, p.x) * 9.0 + uWork.z * p.y * 3.0);
    float belt = 1.0 - p.y * p.y;
    d += uWork.y * 0.3 * (sqrt(k + 0.02) - 0.62) * belt * sqrt(belt);
  }
  float a = acos(clamp(dot(p, uDentDir), -1.0, 1.0));
  d -= uDent * u_dent * 0.42 * exp(-a * a * 5.0);
  // ripples radiating from the dent site + a slow band ripple driven by mids
  d += sin(a * 17.0 - uT * 6.0) * exp(-a * 0.9) * uRip * u_ripple * 0.05;
  d += sin(dot(p, normalize(vec3(0.3, 1.0, 0.2))) * 13.0 + uT * 3.0) * uRip * u_ripple * 0.022;
  if (uSpike > 0.002) d += uSpike * u_spike * spikes(p) * 0.85;
  return d;
}
float globalDisp() { return uInfl * u_inflate * 0.26 + uPunch * u_dent * 0.06; }

// drawn up tall and pinched at the waist (volume roughly kept), or pressed down flat
vec3 drawn(vec3 p, float y) {
  float w = y - 0.12;
  float thin = 1.0 - 0.3 * uWork.w - uPinch * 0.42 * exp(-w * w * 6.0);
  return p * vec3(thin, 1.0 + 0.62 * uWork.w, thin);
}
vec3 surf(vec3 p) { return drawn(p * (1.0 + globalDisp() + localDisp(p)), p.y); }

void main() {
  vec3 p = normalize(position);
  vec3 up = abs(p.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 t = normalize(cross(up, p));
  vec3 b = cross(p, t);
  float e = 0.012;
  float ld = localDisp(p);
  vec3 p0 = drawn(p * (1.0 + globalDisp() + ld), p.y);
  vec3 p1 = surf(normalize(p + t * e));
  vec3 p2 = surf(normalize(p + b * e));
  vec3 n = normalize(cross(p1 - p0, p2 - p0));
  vCav = ld;
  vDir = p;
  vN = normalize(mat3(modelMatrix) * n);
  vec4 wp = modelMatrix * vec4(p0, 1.0);
  wp.y = max(wp.y, uFloor); // it rests on the floor, flat where it touches
  vWPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAG = /* glsl */ `
uniform vec3 uClay, uShadow, uLightCol, uRimCol;
uniform float uGrainAmt, uFloor;
uniform vec3 uSweep; // the colour of the sweep, which bounces back up
varying vec3 vN;
varying vec3 vWPos;
varying vec3 vDir;
varying float vCav;

void main() {
  vec3 n = normalize(vN);
  // fine grain: tiny normal perturbation pinned to the surface
  vec3 g = vec3(snoise(vDir * 95.0), snoise(vDir * 95.0 + 17.0), snoise(vDir * 95.0 + 41.0));
  vec3 g2 = vec3(snoise(vDir * 260.0 + 3.0), snoise(vDir * 260.0 + 9.0), snoise(vDir * 260.0 + 27.0));
  n = normalize(n + (g * 0.6 + g2 * 0.4) * uGrainAmt);

  vec3 V = normalize(cameraPosition - vWPos);
  vec3 L = mix(normalize(vec3(-0.55, 0.85, 0.65)), ${LAMP}, u_lamp);
  float w = 0.55;
  float diff = clamp((dot(n, L) + w) / (1.0 + w), 0.0, 1.0);
  diff = diff * diff * (3.0 - 2.0 * diff);
  float hemi = 0.5 + 0.5 * n.y;
  float ao = clamp(0.72 + vCav * 2.2, 0.35, 1.0);
  ao *= mix(0.78, 1.0, smoothstep(-0.9, 0.2, n.y)); // underside occlusion near floor

  vec3 col = mix(uShadow, uClay, diff);
  col *= mix(0.86, 1.04, hemi);
  col *= ao;
  // bounce from the backdrop + rim
  float fres = pow(1.0 - max(dot(n, V), 0.0), 3.0);
  col += uRimCol * fres * 0.28 * (0.4 + 0.6 * hemi);
  // the shaded side falls away from the lamp, then takes on the colour of the sweep it faces
  col *= mix(1.0, mix(0.66, 1.3, diff), u_lamp);
  col = mix(col, col * 0.55 + uSweep * uClay * 0.5, u_lamp * (1.0 - diff) * 0.55);
  col *= mix(1.0, 0.62 + 0.38 * smoothstep(0.0, 0.3, vWPos.y - uFloor), step(-50.0, uFloor));
  // glaze
  vec3 H = normalize(L + V);
  float shin = mix(10.0, 120.0, u_glaze);
  float spec = pow(max(dot(n, H), 0.0), shin) * (0.06 + u_glaze * 0.7);
  col += uLightCol * spec;
  col += (hash21(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`;

const BG_FRAG = /* glsl */ `
uniform vec3 uEye, uRight, uUp, uFwd; // the camera; right and up are as long as half the frame
uniform vec4 uBall;                   // the clay as a ball: middle and radius
uniform vec3 uSweep;
uniform float uFloor, uClose;
uniform vec3 uShadowCol;
uniform vec3 uShadowP; // x, y (centred, aspect units), width
uniform float uShadowA;
void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
  vec3 top = uSweep * 1.02;
  vec3 floorC = mix(uSweep, uMuted * (0.4 + 0.6 * uSweep / max(uBg, vec3(0.05))), 0.18);
  vec3 col = mix(floorC, top, smoothstep(-0.55, 0.45, p.y));
  col *= 1.0 - 0.1 * dot(p, p);
  // the lamp's pool, up and to the left; a build closes it in on the clay
  vec2 q = (p - mix(vec2(-0.3 * uAspect, 0.2), vec2(0.0, -0.02), uClose)) / mix(vec2(0.55 * uAspect + 0.35, 0.85), vec2(0.5, 0.55), uClose);
  col *= mix(1.0, mix(mix(0.62, 0.34, uClose), 1.1, exp(-dot(q, q))), u_lamp);
  if (uFloor > -50.0) {
    // where this pixel's ray meets the floor, and how much of the lamp the clay hides from there
    vec3 dir = uFwd + uRight * (vUv.x * 2.0 - 1.0) + uUp * (vUv.y * 2.0 - 1.0);
    if (dir.y < -0.001) {
      vec3 at = uEye + dir * ((uFloor - uEye.y) / dir.y);
      vec3 to = uBall.xyz - at;
      vec3 L = ${LAMP};
      float along = dot(to, L);
      float miss = length(to - L * along) / uBall.w;
      float soft = 0.16 + 0.12 * max(along, 0.0);
      float sh = (1.0 - smoothstep(0.92 - soft, 0.92 + soft * 1.6, miss)) * smoothstep(-0.2, 0.3, along);
      float gap = max(uBall.y - uBall.w - uFloor, 0.0);
      float d = length(to.xz) / uBall.w;
      float touch = exp(-d * d * 1.5) / (1.0 + gap * 4.0);
      float fade = smoothstep(26.0, 7.0, length(at - uEye));
      col = mix(col, uShadowCol * uSweep / max(uBg, vec3(0.05)), clamp((sh * 0.62 * u_lamp + touch * 0.55) * fade, 0.0, 0.88));
    }
    col += (hash21(gl_FragCoord.xy) - 0.5) / 255.0;
    gl_FragColor = vec4(col, 1.0);
    return;
  }
  vec2 s = (p - uShadowP.xy) / vec2(uShadowP.z, uShadowP.z * 0.16);
  float sh = exp(-dot(s, s)) * uShadowA;
  vec2 s2 = (p - uShadowP.xy) / vec2(uShadowP.z * 1.9, uShadowP.z * 0.45);
  sh += exp(-dot(s2, s2)) * uShadowA * 0.35;
  col = mix(col, uShadowCol, clamp(sh, 0.0, 1.0));
  col += (hash21(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`;

// Crumbs the drop knocks off, and the soft spots of shade under them.
const CRUMB_VERT = /* glsl */ `
varying vec3 vN;
varying float vY;
void main() {
  float s = length(instanceMatrix[0].xyz);
  // (each a slightly different lump)
  vec3 q = position * (0.8 + 0.35 * hash21(position.xy * 3.0 + instanceMatrix[0].xx * 9.0 / max(s, 1e-4)));
  vN = mat3(instanceMatrix) * normal / max(s, 1e-4);
  vY = normal.y;
  gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(q, 1.0);
}
`;
const CRUMB_FRAG = /* glsl */ `
uniform vec3 uClay, uShadow, uSweep;
varying vec3 vN;
varying float vY;
void main() {
  float diff = clamp((dot(normalize(vN), ${LAMP}) + 0.45) / 1.45, 0.0, 1.0);
  vec3 col = mix(uShadow * 0.8, uClay * 1.06, diff * diff * (3.0 - 2.0 * diff));
  col = mix(col, col * 0.6 + uSweep * uClay * 0.4, (1.0 - diff) * 0.5);
  gl_FragColor = vec4(col, 1.0);
}
`;
const SPOT_VERT = /* glsl */ `
varying float vA;
void main() {
  vUv = uv;
  vA = instanceMatrix[1].y;
  gl_Position = projectionMatrix * viewMatrix * vec4(position.x * instanceMatrix[0].x + instanceMatrix[3].x, instanceMatrix[3].y, position.y * instanceMatrix[0].x + instanceMatrix[3].z, 1.0);
}
`;
const SPOT_FRAG = /* glsl */ `
uniform vec3 uShadowCol;
varying float vA;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  gl_FragColor = vec4(uShadowCol, vA * smoothstep(1.0, 0.15, d));
}
`;

const CRUMBS = 90;
/** how long the leap on the drop lasts (s), and how high it goes */
const LEAP = 0.95;
const LEAP_H = 0.5;
const GRAVITY = 7;

function mulberry(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ease = (v: number, to: number, rate: number, dt: number) => v + (to - v) * (1 - Math.exp(-rate * dt));

/** the clay's own story, for the whole song: even, fluted, twisted, tall, pinched, colour of the sweep, light closed in, nearness of the camera, turns of the wheel */
const EVEN = 0;
const FLUTE = 1;
const TWIST = 2;
const TALL = 3;
const PINCH = 4;
const FLOOD = 5;
const CLOSE = 6;
const NEAR = 7;
const TURN = 8;

function work(s: number[], to: { energy: number; build: number; since: number; gust: number }, dt: number) {
  const e = Math.min(1, Math.max(0, (to.energy - 0.2) / 0.65));
  const b = to.build;
  const quick = to.since < 1.2 ? 7 : 1.1;
  const quiet = 1 - e;
  s[EVEN] = ease(s[EVEN], Math.min(1, 0.12 + 0.85 * e + 0.3 * b), quick, dt);
  s[FLUTE] = ease(s[FLUTE], b > 0 ? 0.55 + 0.3 * b : e * e * 1.25 + 0.25 * e, quick, dt);
  s[TWIST] = ease(s[TWIST], b > 0 ? 0.6 + 3.4 * b * b : 0.6 * e, to.since < 1.2 ? 5 : 1.6, dt);
  s[TALL] = ease(s[TALL], b > 0 ? 0.15 + 0.75 * b : -0.12 * quiet - 0.1 * e, quick, dt);
  s[PINCH] = ease(s[PINCH], b > 0 ? 0.95 * b : 0, quick, dt);
  if (to.since < 0.09) s[FLOOD] = 1;
  else if (to.since > 6 && (to.energy < 0.62 || b > 0.1)) s[FLOOD] = ease(s[FLOOD], 0, 0.9, dt);
  s[CLOSE] = ease(s[CLOSE], b, to.since < 1.2 ? 14 : 1.6, dt);
  s[NEAR] = ease(s[NEAR], b > 0 ? 0.25 + 0.3 * b : 0.75 * quiet, to.since < 1.2 ? 10 : 1, dt);
  s[TURN] += dt * (0.1 + 0.5 * e + 1.3 * b + 2.6 * to.gust * Math.exp(-to.since * 0.8));
}

export const clayOrb = defineThreeScene({
  id: 'clay-orb',
  name: 'Clay Orb',
  description:
    'A matte clay blob on a studio backdrop. Sub slowly inflates it, kicks punch dents that ring out as ripples, mids ripple the skin, air adds fine grain and a drop briefly shatters it into spikes. The song can also work it like a piece on a wheel: a rough lump, wrung tall in a build, leaping on the drop into an open fluted form.',
  category: 'form',
  style: 'form',
  tags: ['calm', 'organic', 'soft', 'minimal', 'warm', 'bouncy', 'playful', 'tactile'],
  light: true,
  params,
  modulations: [
    { source: 'bass', param: 'blob', amount: 0.2 },
    { source: 'brightness', param: 'glaze', amount: 0.3 },
    { source: 'energy', param: 'spin', amount: 0.25 },
  ],
  build(init) {
    const scene = new THREE.Scene();
    const bg = new THREE.Color();
    scene.background = bg;
    const camera = new THREE.PerspectiveCamera(30, init.width / Math.max(1, init.height), 0.1, 50);
    camera.position.set(0, 0.35, 5.8);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();

    // indexed icosphere (~64k shared verts) so the displacement runs once per vertex
    const ico = new THREE.IcosahedronGeometry(1, 80);
    ico.deleteAttribute('normal');
    ico.deleteAttribute('uv');
    const geo = mergeVertices(ico);
    ico.dispose();
    const mat = makeMaterial({
      params,
      shared: init.shared,
      vertex: VERT,
      fragment: FRAG,
      extra: {
        uT: { value: 0 },
        uInfl: { value: 0 },
        uPunch: { value: 0 },
        uDent: { value: 0 },
        uRip: { value: 0 },
        uSpike: { value: 0 },
        uDentDir: { value: new THREE.Vector3(0, 0, 1) },
        uWork: { value: new THREE.Vector4(0, 0, 0, 0) }, // (left out, the last would be 1)
        uPinch: { value: 0 },
        uFloor: { value: -99 },
        uSweep: { value: new THREE.Color() },
        uClay: { value: new THREE.Color() },
        uShadow: { value: new THREE.Color() },
        uLightCol: { value: new THREE.Color() },
        uRimCol: { value: new THREE.Color() },
        uGrainAmt: { value: 0 },
      },
    });
    const orb = new THREE.Mesh(geo, mat);
    orb.frustumCulled = false;
    scene.add(orb);

    const bgMat = makeMaterial({
      params,
      shared: init.shared,
      vertex: BACKDROP_VERT,
      fragment: BG_FRAG,
      extra: {
        uShadowCol: { value: new THREE.Color() },
        uShadowP: { value: new THREE.Vector3(0, -0.4, 0.3) },
        uShadowA: { value: 0.3 },
        uEye: { value: new THREE.Vector3() },
        uRight: { value: new THREE.Vector3() },
        uUp: { value: new THREE.Vector3() },
        uFwd: { value: new THREE.Vector3() },
        uBall: { value: new THREE.Vector4(0, 0, 0, 1) },
        uSweep: { value: new THREE.Color() },
        uFloor: { value: -99 },
        uClose: { value: 0 },
      },
    });
    scene.add(makeBackdrop(bgMat));

    /* ── crumbs: where each starts, how it is thrown and turned ── */
    const crumbGeo = new THREE.IcosahedronGeometry(1, 1);
    const crumbMat = makeMaterial({
      params,
      shared: init.shared,
      vertex: CRUMB_VERT,
      fragment: CRUMB_FRAG,
      extra: { uClay: mat.uniforms.uClay, uShadow: mat.uniforms.uShadow, uSweep: mat.uniforms.uSweep },
    });
    const crumbs = new THREE.InstancedMesh(crumbGeo, crumbMat, CRUMBS);
    crumbs.frustumCulled = false;
    crumbs.visible = false;
    const spotGeo = new THREE.PlaneGeometry(2, 2);
    const spotMat = makeMaterial({
      params,
      shared: init.shared,
      vertex: SPOT_VERT,
      fragment: SPOT_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      extra: { uShadowCol: { value: new THREE.Color() } },
    });
    const spots = new THREE.InstancedMesh(spotGeo, spotMat, CRUMBS);
    spots.frustumCulled = false;
    spots.visible = false;
    spots.renderOrder = -5;
    scene.add(crumbs, spots);
    const dice = mulberry(5150);
    const thrown = Array.from({ length: CRUMBS }, () => {
      const a = dice() * Math.PI * 2;
      const up = dice();
      const out = 0.7 + 2.1 * dice();
      return {
        x: Math.cos(a), z: Math.sin(a), y: -0.3 + 1.1 * up, out, vy: 1.2 + 3.4 * dice() * (0.4 + 0.6 * up),
        size: 0.018 + 0.075 * Math.pow(dice(), 3), axis: new THREE.Vector3(dice() - 0.5, dice() - 0.5, dice() - 0.5).normalize(), turn: 3 + 9 * dice(),
      };
    });
    const at = new THREE.Vector3();
    const M = new THREE.Matrix4();
    const Q = new THREE.Quaternion();
    const S = new THREE.Vector3();
    /** every crumb `age` seconds after the drop: thrown, two bounces, then it lies where it stopped */
    const lay = (age: number, r: number) => {
      for (let i = 0; i < CRUMBS; i++) {
        const c = thrown[i];
        const y0 = c.y * r - (FLOOR + c.size * 0.6);
        let t = age;
        let run = 0; // seconds of travel along the floor so far
        let y = 0;
        let vy = c.vy;
        const t1 = (vy + Math.sqrt(vy * vy + 2 * GRAVITY * Math.max(y0, 0.01))) / GRAVITY;
        if (t < t1) {
          y = y0 + vy * t - 0.5 * GRAVITY * t * t;
          run = t;
        } else {
          t -= t1;
          run = t1;
          vy = (GRAVITY * t1 - vy) * 0.34;
          for (let k = 0, slow = 0.45; k < 3; k++, slow *= 0.5, vy *= 0.34) {
            const hop = (2 * vy) / GRAVITY;
            const u = Math.min(t, hop);
            if (t < hop) y = vy * u - 0.5 * GRAVITY * u * u;
            run += u * slow;
            if (t < hop) break;
            t -= hop;
          }
        }
        const far = r * 0.9 + c.out * run;
        const x = c.x * far;
        const z = c.z * far;
        const s = c.size * Math.min(1, age * 12);
        at.set(x, FLOOR + c.size * 0.6 + y, z);
        M.compose(at, Q.setFromAxisAngle(c.axis, c.turn * run), S.setScalar(s));
        crumbs.setMatrixAt(i, M);
        // (the lamp throws its shade away to the right and back)
        const wide = s * (1.7 + y * 1.4);
        M.makeScale(wide, 0.6 / (1 + y * 3), 1).setPosition(x + 0.84 * (y + s * 0.5), FLOOR, z - 0.7 * (y + s * 0.5));
        spots.setMatrixAt(i, M);
      }
      crumbs.instanceMatrix.needsUpdate = true;
      spots.instanceMatrix.needsUpdate = true;
    };

    const told = new Journey([0.12, 0, 0, -0.1, 0, 0, 0, 0.75, 0], (s, m, dt) => work(s, m, dt));
    const live = [0.12, 0, 0, -0.1, 0, 0, 0, 0.75, 0];
    let shown = false; // is the clay being shaped by the song

    const infl = new Spring(30, 7);
    const dent = new Spring(140, 9);
    const punch = new Spring(220, 14);
    let rip = 0;
    let spike = 0;
    let air = 0;
    let t = 0;
    let bob = 0;
    const dirWorld = new THREE.Vector3();
    const invQ = new THREE.Quaternion();
    const tmp = new THREE.Color();
    const proj = new THREE.Vector3();
    const WHITE = new THREE.Color(1, 1, 1);
    const BLACK = new THREE.Color(0, 0, 0);

    return {
      scene,
      camera,
      update(frame) {
        const dt = stepDt(frame);
        const a = frame.audio;
        const p = frame.params;
        const pal = frame.palette.c;
        const light = isLightPalette(frame.palette);
        syncMaterial(mat, frame, params);
        syncMaterial(bgMat, frame, params);
        bg.copy(pal.bg);

        t += dt * (0.55 + a.energy * 1.1 + a.flux * 0.4);
        infl.step(a.sub, dt);
        dent.step(a.kick, dt);
        punch.step(a.kick * a.kick, dt);
        rip = approach(rip, a.mid + a.lowMid * 0.4, 6, dt);
        spike = a.drop > spike ? approach(spike, a.drop, 25, dt) : approach(spike, a.drop, 3, dt);
        air = approach(air, a.air + a.hat * 0.5, 10, dt);

        // new dent direction on each kick, biased toward the camera so it reads
        if (a.kickHit) {
          // (picked by the time of the kick, so the same moment always has the same dent)
          const pick = mulberry(Math.imul(Math.round(frame.audio.time * 10) + 1, 0x9e3779b1));
          dirWorld.set(pick() * 2 - 1, pick() * 1.6 - 0.6, 1.3 + pick()).normalize();
          invQ.copy(orb.quaternion).invert();
          (mat.uniforms.uDentDir.value as THREE.Vector3).copy(dirWorld).applyQuaternion(invQ).normalize();
        }

        const u = mat.uniforms;
        u.uT.value = t;
        u.uInfl.value = Math.max(0, infl.value);
        u.uPunch.value = punch.value;
        u.uDent.value = dent.value;
        u.uRip.value = rip + 0.12; // tiny idle ripple
        u.uSpike.value = spike;
        u.uGrainAmt.value = num(p, 'grain', 0.35) * (0.05 + air * 0.35);

        // colours: clay is built from the "paper" side of the palette
        const paper = light ? pal.bg : pal.fg;
        const clay = u.uClay.value as THREE.Color;
        clay.copy(paper).lerp(pal.muted, 0.3).lerp(pal.accent, num(p, 'tint', 0.25) * 0.85);
        tmp.copy(light ? pal.fg : pal.bg);
        (u.uShadow.value as THREE.Color).copy(clay).multiplyScalar(0.5).lerp(tmp, 0.12).lerp(pal.accent, 0.06);
        (u.uLightCol.value as THREE.Color).copy(paper).lerp(WHITE, 0.5);
        (u.uRimCol.value as THREE.Color).copy(pal.bg).lerp(pal.accent2, 0.25);

        /* ── the song works the clay ── */
        const size = num(p, 'size', 1);
        const form = p.form === true;
        const song = frame.analysis?.sections.length ? frame.analysis : null;
        const since = frame.feel.sinceDrop;
        if (!song) work(live, { energy: a.energy, build: a.build * (1 - a.drop), since, gust: a.drop }, dt);
        const w = song ? told.at(song, a.time) : live;
        const sweep = (u.uSweep.value as THREE.Color).copy(pal.bg).lerp(pal.accent, 0.88 * w[FLOOD] * num(p, 'flood', 0));
        (bgMat.uniforms.uSweep.value as THREE.Color).copy(sweep);
        bgMat.uniforms.uClose.value = w[CLOSE];
        u.uFloor.value = bgMat.uniforms.uFloor.value = form ? FLOOR * size : -99;
        const flung = form && since < 98;
        crumbs.visible = spots.visible = flung;
        if (form) {
          shown = true;
          syncMaterial(crumbMat, frame, params);
          syncMaterial(spotMat, frame, params);
          // the leap, and the way it lands: pressed flat, then springing back
          const up = since < LEAP ? 4 * LEAP_H * (since / LEAP) * (1 - since / LEAP) : 0;
          const land = since - LEAP;
          const press = land > 0 && land < 2.5 ? -0.42 * Math.exp(-land * 4.2) * Math.cos(land * 11) : 0;
          (u.uWork.value as THREE.Vector4).set(w[EVEN], w[FLUTE], w[TWIST] + a.sway * 0.1, w[TALL] + press + up * 0.3);
          u.uPinch.value = w[PINCH];
          const r = size * (1 + infl.value * num(p, 'inflate', 0.55) * 0.26 + 0.08 * (1 - w[NEAR]));
          const high = 1 + 0.62 * (w[TALL] + press + up * 0.3);
          orb.scale.setScalar(size * (0.9 + 0.12 * (1 - w[NEAR])));
          orb.rotation.set(0, w[TURN] * (0.4 + num(p, 'spin', 0.25) * 2.4), 0);
          orb.position.y = FLOOR * size + r * high * 0.9 + up;
          // the camera: close and low on the lump, in on the wringing, back and up to see where the crumbs fall
          const near = w[NEAR];
          const wide = Math.max(1, 0.98 / Math.max(0.3, frame.aspect)); // a tall frame needs more room each side
          const dist = (6.9 - 1.75 * near - 0.4 * Math.min(1, since < 20 ? w[CLOSE] : 0)) * (1 + (wide - 1) * 0.82);
          const swing = 0.22 * Math.sin((song ? a.time : frame.time) * 0.11);
          const eyeY = 0.95 - 0.7 * near;
          camera.position.set(Math.sin(swing) * dist, eyeY, Math.cos(swing) * dist);
          camera.lookAt(0, 0.02 + 0.42 * Math.max(0, w[TALL]) + up * 0.35, 0);
          camera.updateMatrixWorld();
          const b = bgMat.uniforms;
          const half = Math.tan((camera.fov * Math.PI) / 360);
          b.uEye.value.copy(camera.position);
          b.uRight.value.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(half * frame.aspect);
          b.uUp.value.setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(half);
          b.uFwd.value.setFromMatrixColumn(camera.matrixWorld, 2).multiplyScalar(-1);
          b.uBall.value.set(0, orb.position.y, 0, r * (1 - 0.15 * w[TALL]));
          (b.uShadowCol.value as THREE.Color).copy(pal.bg).lerp(light ? pal.fg : BLACK, 0.62);
          (spotMat.uniforms.uShadowCol.value as THREE.Color).copy(b.uShadowCol.value).multiply(sweep);
          if (flung) lay(since, size);
          return;
        }
        if (shown) {
          // switched off while it plays: back to the plain ball and the still camera
          shown = false;
          (u.uWork.value as THREE.Vector4).set(0, 0, 0, 0);
          u.uPinch.value = 0;
          camera.position.set(0, 0.35, 5.8);
          camera.lookAt(0, 0, 0);
          camera.updateMatrixWorld();
        }

        // object motion
        orb.scale.setScalar(size);
        orb.rotation.y += dt * (0.05 + num(p, 'spin', 0.25) * 0.7);
        orb.rotation.x = a.sway * 0.12;
        bob = Math.sin(frame.time * 0.7) * 0.05 + a.sway * 0.03;
        orb.position.y = bob;

        // contact shadow under the orb
        const r = size * (1 + infl.value * num(p, 'inflate', 0.55) * 0.26);
        proj.set(0, -r * 1.06, 0).project(camera);
        const sy = proj.y * 0.5;
        proj.set(r * 0.9, 0, 0).project(camera);
        const sw = proj.x * 0.5 * frame.aspect;
        const sp = bgMat.uniforms.uShadowP.value as THREE.Vector3;
        sp.set(0, sy - 0.01, sw);
        bgMat.uniforms.uShadowA.value = (light ? 0.36 : 0.6) * (1 - bob * 2.5);
        (bgMat.uniforms.uShadowCol.value as THREE.Color).copy(pal.bg).lerp(light ? pal.fg : BLACK, 0.55);
      },
    };
  },
});
