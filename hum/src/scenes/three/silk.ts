import * as THREE from 'three';
import { defineThreeScene } from '../../core/sceneHelpers';
import { bool, num } from '../../core/uniforms';
import type { ParamDef } from '../../core/types';
import { approach, isLightPalette, makeMaterial, Spring, stepDt, syncMaterial } from './common';
import { Coverage, type Pose, type Setup } from './coverage';
import { Journey } from './telling';

// spectrum history carried across the sheet (rows flow from the near edge to the far edge)
const SROWS = 48;
const SBINS = 16;
const SRATE = 12; // rows / sec
const KSLOTS = 4;

/**
 * The camera setups of the directed camera (three/coverage.ts): where the camera is and what it looks at, in
 * the cloth's own units. The folds run from the far left toward the lens, so every setup has them leading in.
 */
type Cam = 'x' | 'y' | 'z' | 'tx' | 'ty' | 'tz' | 'fov' | 'roll';
const HOME: Pose<Cam> = { x: 0, y: 0.3, z: 7.2, tx: 0, ty: -0.2, tz: 0, fov: 34, roll: 0 };
const SETUPS: Setup<Cam>[] = [
  {
    // the whole length of it, coming out of the dark
    id: 'length',
    size: 1,
    serves: { reveal: 3, glow: 3, drift: 2, aftermath: 3, float: 2 },
    from: { ...HOME, x: -0.5, y: 0.7, z: 7.8, roll: -0.03 },
    to: { x: 0.3, z: 7.1, roll: 0 },
  },
  {
    // one fold, near enough to see the thread
    id: 'fold',
    size: 5,
    serves: { hush: 3, ache: 3, float: 2, aftermath: 1 },
    from: { x: -1.7, y: 0.9, z: 5.6, tx: -0.8, ty: -0.5, tz: 0.2, fov: 30, roll: 0.14 },
    to: { x: -0.6, tx: 0, ty: -0.4, roll: 0.05 },
  },
  {
    // low beside it, looking up the folds to where they are gathered
    id: 'along',
    size: 3,
    serves: { drift: 3, ache: 2, rush: 3, glow: 1, float: 3 },
    from: { x: 2.7, y: -0.7, z: 5.5, tx: -0.9, ty: 0.3, tz: -1.4, fov: 33, roll: 0.1 },
    to: { x: 1.8, y: -0.4, tx: -0.6 },
  },
  {
    // closing in while it is pulled tight
    id: 'taut',
    size: 4,
    move: 'creep',
    serves: { held: 3, lift: 3 },
    from: { x: 0.7, y: 0.5, z: 6.8, tx: 0, ty: -0.3, tz: 0, fov: 34, roll: 0.05 },
    to: { x: 0.1, y: 0.1, z: 4.9, ty: -0.5, fov: 28, roll: -0.05 },
  },
  {
    // the drop: thrown back and up as the wave goes through
    id: 'wave',
    size: 2,
    move: 'settle',
    serves: { release: 3, fury: 3, rush: 1 },
    from: { x: 0.2, y: -0.3, z: 5.6, tx: 0, ty: -0.2, tz: 0, fov: 46, roll: -0.1 },
    to: { x: -0.4, y: 1.5, z: 7.6, ty: -0.3, fov: 40, roll: 0.03 },
  },
];

const params: ParamDef[] = [
  { id: 'fold', label: 'Folds', group: 'Shape', type: 'number', min: 0, max: 1, step: 0.01, default: 0.55 },
  { id: 'scale', label: 'Scale', group: 'Shape', type: 'number', min: 0.4, max: 2, step: 0.01, default: 1 },
  { id: 'speed', label: 'Drift', group: 'Motion', type: 'number', min: 0, max: 1, step: 0.01, default: 0.25 },
  { id: 'swell', label: 'Mid swell', group: 'Reactivity', type: 'number', min: 0, max: 1, step: 0.01, default: 0.6 },
  { id: 'sheen', label: 'Sheen', group: 'Surface', type: 'number', min: 0, max: 1, step: 0.01, default: 0.7, hint: 'Anisotropic silk highlight' },
  { id: 'glitter', label: 'Air glitter', group: 'Surface', type: 'number', min: 0, max: 1, step: 0.01, default: 0.4 },
  { id: 'tint', label: 'Colour depth', group: 'Color', type: 'number', min: 0, max: 1, step: 0.01, default: 0.65, hint: 'Pearl → saturated accent' },
  { id: 'tilt', label: 'View tilt', group: 'Style', type: 'number', min: 0, max: 1, step: 0.01, default: 0.45 },
  { id: 'light', label: 'Light angle', group: 'Style', type: 'number', min: 0, max: 1, step: 0.01, default: 0.35 },
  { id: 'billow', label: 'Kick billow', group: 'Reactivity', type: 'number', min: 0, max: 1, step: 0.01, default: 0.6, hint: 'Each kick snaps a soft bump up through the cloth' },
  { id: 'ripple', label: 'Kick ripple', group: 'Reactivity', type: 'number', min: 0, max: 1, step: 0.01, default: 0.55, hint: 'Rings that travel out across the sheet from each kick' },
  { id: 'gust', label: 'Drop gust', group: 'Reactivity', type: 'number', min: 0, max: 1, step: 0.01, default: 0.75, hint: 'A big wave rolls through the silk when the drop hits' },
  { id: 'spectrum', label: 'Spectrum flow', group: 'Reactivity', type: 'number', min: 0, max: 1, step: 0.01, default: 0.45, hint: 'The spectrum rides across the sheet as soft ridges (bass in the middle)' },
  { id: 'tension', label: 'Build tension', group: 'Reactivity', type: 'number', min: 0, max: 1, step: 0.01, default: 0.6, hint: 'Build-ups pull the silk taut into fine trembling creases' },
  { id: 'heave', label: 'Sub heave', group: 'Reactivity', type: 'number', min: 0, max: 1, step: 0.01, default: 0.5, hint: 'Sub lifts the whole sheet in slow heavy swells' },
  { id: 'pool', label: 'Pool of light', group: 'Style', type: 'number', min: 0, max: 1, step: 0.01, default: 0.75, hint: 'Lights part of the cloth and leaves the rest in the dark; it opens up as the song gets bigger. 0 lights it evenly' },
  { id: 'shots', label: 'Directed camera', group: 'Motion', type: 'bool', default: false, hint: 'Cuts between camera angles with the song: close on one fold in the quiet, along the cloth in the verse, thrown back by the wave on the drop' },
];

const VERT = /* glsl */ `
uniform float uT, uAmp, uTrem, uTension, uHeave, uGustY, uGustA, uSpecAmt;
uniform vec4 uKX, uKY, uKAge, uKAmp;
uniform sampler2D uSpecHist;
uniform float uSpecHead, uSpecFrac;
varying vec3 vWPos;
varying vec3 vN;
varying vec3 vTan;
varying float vH;
varying float vRidge;
varying vec2 vCloth;

const float SROWS = ${SROWS.toFixed(1)};
const float SBINS = ${SBINS.toFixed(1)};

// smooth (C1) sample of the spectrum history: hides the bilinear kinks the sheen would show
float specHist(vec2 xy) {
  float bin = clamp(abs(xy.x) / 8.0, 0.0, 1.0) * (SBINS - 1.0);
  // spatial row (1 = newest, at the near edge); +frac keeps the flow continuous between pushes
  float row = 1.0 + clamp((xy.y + 6.0) / 12.0, 0.0, 1.0) * (SROWS - 2.0);
  float slot = uSpecHead + uSpecFrac - row;
  vec2 c = vec2(bin + 0.5, slot + 0.5);
  vec2 i = floor(c - 0.5);
  vec2 f = c - 0.5 - i;
  f = f * f * (3.0 - 2.0 * f);
  vec2 uv = (i + 0.5 + f) / vec2(SBINS, SROWS);
  return texture2D(uSpecHist, uv).r;
}

// impulse response of a plucked sheet: snaps up fast, overshoots below, settles
float snap(float age) {
  return (1.0 - exp(-age * 40.0)) * exp(-age * 3.5) * cos(age * 7.0);
}

// the cloth is gathered somewhere past its far edge, and its folds fan out from there toward the lens
const vec2 GATHER = vec2(-3.2, 10.5);
float gRidge;
float H(vec2 p) {
  vec2 q = p * 0.36 * u_scale;
  vec2 g = p - GATHER;
  float th = atan(g.x, -g.y), rho = length(g);
  // folds wander, part and run into each other, and the air moves slowly down them
  float w = snoise(vec3(th * 2.1, rho * 0.15 - uT * 0.11, uT * 0.05));
  float ph = th * 13.0 * u_scale + w * 1.5 + 0.55 * sin(rho * 0.42 - uT * 0.5);
  float ridge = sqrt(sin(ph) * sin(ph) + 0.035);
  float big = sin(ph * 0.43 + 1.3 + w * 0.8 + uT * 0.12);
  // near the gather the folds are small and close, and they open as they come toward us
  float open = smoothstep(2.5, 12.0, rho);
  float h = (ridge * (0.55 + 0.25 * big) + big * 0.42) * mix(0.35, 1.0, open);
  // small soft creases that lie along the folds
  h += 0.09 * snoise(vec3(th * 16.0, rho * 0.55 - uT * 0.16, uT * 0.12)) * open;
  gRidge = ridge * 0.75 + 0.25 * (0.5 + 0.5 * big);
  h *= uAmp;

  // build tension: fine parallel creases that tremble faster as the build climbs
  if (uTension > 0.001) {
    float cr = sin(q.x * 9.0 + q.y * 2.2 + uTrem) * 0.6 + sin(q.x * -5.5 + q.y * 7.0 - uTrem * 1.3) * 0.4;
    h += cr * uTension * 0.12;
  }

  // sub heave: a slow broad swell lifting the middle of the sheet
  h += uHeave * (0.55 + 0.45 * sin(p.x * 0.22 - uT * 0.3)) * exp(-dot(p, p) * 0.02);

  // spectrum riding across the sheet
  if (uSpecAmt > 0.001) {
    float edge = 1.0 - smoothstep(4.0, 9.0, abs(p.x));
    h += specHist(p) * uSpecAmt * edge;
  }

  // kicks: a snapping bump at the hit point + a ring that travels outward
  for (int i = 0; i < ${KSLOTS}; i++) {
    float age = uKAge[i];
    if (age < 3.0) {
      vec2 d = p - vec2(uKX[i], uKY[i]);
      float r2 = dot(d, d);
      h += uKAmp[i] * u_billow * 1.6 * snap(age) * exp(-r2 * 0.16);
      float front = sqrt(r2) - age * 4.2;
      h += uKAmp[i] * u_ripple * 0.5 * sin(front * 3.4) * exp(-front * front * 0.9) * exp(-age * 1.3) * smoothstep(0.0, 0.9, sqrt(r2));
    }
  }

  // drop gust: one big wave rolls from the near edge to the far edge
  if (uGustA > 0.001) {
    float g = p.y - uGustY;
    float crest = exp(-g * g * 0.28) * (1.0 + 0.35 * sin(p.x * 0.7 + uT));
    float wake = sin(g * 2.6) * exp(-max(-g, 0.0) * 0.5) * step(g, 0.0) * 0.28;
    h += uGustA * (crest * 1.6 + wake);
  }
  return h;
}

void main() {
  vUv = uv;
  vec2 xy = position.xy;
  float e = 0.03;
  float h = H(xy);
  vRidge = gRidge;
  vCloth = xy;
  float hx = H(xy + vec2(e, 0.0));
  float hy = H(xy + vec2(0.0, e));
  vec3 n = normalize(vec3(-(hx - h) / e, -(hy - h) / e, 1.0));
  vec3 tg = normalize(vec3(1.0, 0.0, (hx - h) / e));
  vH = h;
  vec4 wp = modelMatrix * vec4(xy, h, 1.0);
  vWPos = wp.xyz;
  vN = normalize(mat3(modelMatrix) * n);
  vTan = normalize(mat3(modelMatrix) * tg);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAG = /* glsl */ `
uniform vec3 uBase, uShade, uSheenCol, uLightDir;
uniform float uGlit, uBack, uIsLight;
uniform vec3 uPool;
varying float vRidge;
varying vec2 vCloth;
varying vec3 vWPos;
varying vec3 vN;
varying vec3 vTan;
varying float vH;

void main() {
  vec3 n = normalize(vN);
  vec3 V = normalize(cameraPosition - vWPos);
  if (dot(n, V) < 0.0) n = -n;
  vec3 T = normalize(vTan - n * dot(vTan, n));
  vec3 L = normalize(uLightDir);
  vec3 H = normalize(L + V);

  // one lamp, off to the side and low, so each fold has a lit flank and a dark one
  float nl = dot(n, L);
  float diff = pow(clamp((nl + 0.25) / 1.25, 0.0, 1.0), 1.5);
  // the lamp only reaches part of the cloth (u_pool): it opens as the song does
  vec2 off = (vCloth - uPool.xy) / uPool.z;
  float pool = mix(1.0, exp(-dot(off, off)), u_pool);
  // down between two folds it is dark whichever way they face
  float deep = mix(0.28, 1.0, smoothstep(0.2, 0.85, vRidge));
  float lit = 1.15 * diff * deep * mix(0.12, 1.0, pool);
  // (on paper the cloth is pale and it is the folds that are drawn, so unlit cloth stays pale and only the valleys take ink)
  float up = mix(lit, 0.08 + 0.6 * deep + 0.42 * diff * deep, uIsLight);
  vec3 col = mix(uShade * mix(0.35, 1.0, uIsLight), uBase, clamp(up, 0.0, 1.0));

  // satin: a broad soft band down every fold that faces the lamp, a tight one inside it, broken up by the thread
  float nh = max(dot(n, H), 0.0);
  float th = dot(T, H);
  float broad = pow(sqrt(max(1.0 - th * th, 0.0)), 10.0) * pow(nh, 9.0);
  float sharp = pow(nh, 60.0);
  float thread = 0.9 + 0.2 * tnoise(vec2(vCloth.x * 3.0, vCloth.y * 70.0));
  float dirAtten = smoothstep(-0.15, 0.35, nl);
  vec3 shine = uSheenCol * (broad * 0.5 + sharp * 0.6) * thread * u_sheen * dirAtten * deep * mix(0.05, 1.0, pool);
  // (paper is already near white: there the shine only lifts what is left of the way, and never burns out)
  col += shine * mix(vec3(1.0), clamp(1.0 - col, 0.0, 1.0) * 0.9, uIsLight);
  // the edge of a fold turned away from us picks up the room
  float fres = pow(1.0 - max(dot(n, V), 0.0), 3.0);
  col = mix(col, uSheenCol, fres * 0.3 * u_sheen * mix(0.25, 1.0, pool));
  // on a drop a light comes on behind it, and the thin parts of the cloth glow through
  col += uBase * uBack * (0.25 + 0.75 * vRidge) * mix(0.4, 1.0, pool) * mix(0.8, 0.0, uIsLight);
  col = mix(col, mix(col, uBg, 0.45), uIsLight * uBack * vRidge);

  // glitter: tiny cells that wink where the sheen catches
  vec2 cell = floor(vUv * vec2(900.0, 600.0));
  float r = hash21(cell);
  float tw = 0.5 + 0.5 * sin(uTime * (3.0 + r * 5.0) + r * 60.0);
  float g = step(1.0 - uGlit * 0.05 - 0.0015, r) * tw * (0.3 + 0.7 * broad);
  vec2 sub = fract(vUv * vec2(900.0, 600.0)) - 0.5;
  g *= smoothstep(0.5, 0.0, length(sub));
  col += mix(uSheenCol, vec3(1.0), 0.4) * g * (0.6 + 0.6 * u_glitter);

  // soft fade to the backdrop at the far edges + depth haze
  float edge = smoothstep(0.0, 0.1, vUv.x) * smoothstep(1.0, 0.9, vUv.x) * smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
  float haze = smoothstep(7.0, 16.0, length(cameraPosition - vWPos));
  col = mix(col, uBg, clamp((1.0 - edge) + haze * 0.6, 0.0, 1.0));
  col += (hash21(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`;

export const silk = defineThreeScene({
  id: 'silk',
  name: 'Silk',
  description:
    'A great length of silk gathered somewhere in the dark, its folds running out toward the lens and catching one low lamp. Kicks snap the cloth up and send rings across it, the spectrum rides over the sheet as soft ridges, sub heaves it, builds pull it taut and a drop sends a great wave rolling through. Made for sad, ambient and romantic tracks.',
  category: 'form',
  style: 'light',
  tags: ['sad', 'ambient', 'romantic', 'dreamy', 'slow', 'elegant', 'emotional', 'soft', 'luxurious'],
  params,
  modulations: [
    { source: 'lowMid', param: 'fold', amount: 0.15 },
    { source: 'brightness', param: 'sheen', amount: 0.2 },
  ],
  build(init) {
    const scene = new THREE.Scene();
    const bg = new THREE.Color();
    scene.background = bg;
    const camera = new THREE.PerspectiveCamera(34, init.width / Math.max(1, init.height), 0.1, 100);

    const geo = new THREE.PlaneGeometry(18, 12, 360, 240);

    // 8-bit so linear filtering is always available; rows wrap (ring buffer)
    const specData = new Uint8Array(SBINS * SROWS);
    const specTex = new THREE.DataTexture(specData, SBINS, SROWS, THREE.RedFormat, THREE.UnsignedByteType);
    specTex.minFilter = THREE.LinearFilter;
    specTex.magFilter = THREE.LinearFilter;
    specTex.wrapS = THREE.ClampToEdgeWrapping;
    specTex.wrapT = THREE.RepeatWrapping;
    specTex.colorSpace = THREE.NoColorSpace;
    specTex.generateMipmaps = false;
    specTex.unpackAlignment = 1;
    specTex.needsUpdate = true;
    const mat = makeMaterial({
      params,
      shared: init.shared,
      vertex: VERT,
      fragment: FRAG,
      side: THREE.DoubleSide,
      extra: {
        uT: { value: 0 },
        uAmp: { value: 0.5 },
        uTrem: { value: 0 },
        uTension: { value: 0 },
        uHeave: { value: 0 },
        uGustY: { value: -20 },
        uGustA: { value: 0 },
        uSpecAmt: { value: 0 },
        uKX: { value: new THREE.Vector4() },
        uKY: { value: new THREE.Vector4() },
        uKAge: { value: new THREE.Vector4(99, 99, 99, 99) },
        uKAmp: { value: new THREE.Vector4() },
        uSpecHist: { value: specTex },
        uSpecHead: { value: 0 },
        uSpecFrac: { value: 0 },
        uBase: { value: new THREE.Color() },
        uShade: { value: new THREE.Color() },
        uSheenCol: { value: new THREE.Color() },
        uLightDir: { value: new THREE.Vector3(-0.4, 0.8, 0.5) },
        uGlit: { value: 0 },
        uIsLight: { value: 0 },
        uBack: { value: 0 },
        uPool: { value: new THREE.Vector3(0, 0, 4) },
      },
    });
    const cloth = new THREE.Mesh(geo, mat);
    cloth.frustumCulled = false;
    scene.add(cloth);

    let t = 0;
    // how far the air has moved the cloth, worked out for a whole song at once so a jump lands on the same folds
    const drift = new Journey([0], (st, m, step) => {
      st[0] += step * (0.6 + 1.2 * m.energy + 1.6 * m.gust);
    });
    const shots = new Coverage(SETUPS);
    const swell = new Spring(10, 5);
    const heave = new Spring(9, 4.5);
    let glit = 0;
    let trem = 0;
    let tension = 0;
    let kSlot = 0;
    let specHead = 0;
    let specAcc = 0;
    const specSmooth = new Float32Array(SBINS);
    const kX = new THREE.Vector4();
    const kY = new THREE.Vector4();
    const kAge = new THREE.Vector4(99, 99, 99, 99);
    const kAmp = new THREE.Vector4();
    const tmp = new THREE.Color();
    const WHITE = new THREE.Color(1, 1, 1);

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
        bg.copy(pal.bg);

        // drift: integrated, calm in silence; the drop adds a short rush
        const pace = 0.15 + num(p, 'speed', 0.25) * 1.6;
        const song = frame.analysis?.sections.length ? frame.analysis : null;
        if (song) t = drift.at(song, a.time)[0] * pace;
        else t += dt * pace * (0.6 + a.energy * 1.2 + a.drop * 1.5);
        swell.step(a.mid * 0.8 + a.lowMid * 0.3, dt);
        heave.step(a.sub * 0.8 + a.bass * 0.25, dt);
        glit = approach(glit, a.air * 0.8 + a.hat * 0.6, 8, dt);
        tension = approach(tension, a.build * (1 - a.drop), 3, dt);
        trem += dt * (1.5 + tension * 14);

        // kicks: spawn a bump + travelling ring somewhere in the visible middle of the sheet
        for (let i = 0; i < KSLOTS; i++) kAge.setComponent(i, Math.min(99, kAge.getComponent(i) + dt));
        if (a.kickHit) {
          // where it lands is a matter of the beat it falls on, so an export hits the same places
          kX.setComponent(kSlot, (((a.beatCount * 0.61803) % 1) * 2 - 1) * 3.4);
          kY.setComponent(kSlot, (((a.beatCount * 0.75488) % 1) * 2 - 1) * 2.4 - 0.6);
          kAge.setComponent(kSlot, 0);
          kAmp.setComponent(kSlot, 0.55 + Math.min(1, a.kick) * 0.45);
          kSlot = (kSlot + 1) % KSLOTS;
        }

        // drop: one gust rolls from the near edge (y = -6) to the far edge
        const gustT = Math.min(frame.feel.sinceDrop, 99);
        const gustA = gustT < 3.5 ? Math.exp(-gustT * 0.45) * Math.min(1, (3.5 - gustT) * 2) : 0;

        // spectrum history (fixed rate, bins averaged down to SBINS)
        const spec = a.spectrum;
        const per = Math.max(1, Math.floor(spec.length / SBINS));
        for (let b = 0; b < SBINS; b++) {
          let sum = 0;
          for (let k = 0; k < per; k++) sum += spec[b * per + k] ?? 0;
          specSmooth[b] = approach(specSmooth[b], sum / per, 14, dt);
        }
        specAcc += dt * SRATE * (a.playing ? 1 : 0.35);
        let pushed = false;
        while (specAcc >= 1) {
          specAcc -= 1;
          specHead = (specHead + 1) % SROWS;
          for (let b = 0; b < SBINS; b++) specData[specHead * SBINS + b] = Math.round(Math.min(1, Math.max(0, specSmooth[b])) * 255);
          pushed = true;
        }
        if (pushed) specTex.needsUpdate = true;

        const u = mat.uniforms;
        u.uT.value = t;
        // build pulls the big folds flatter (taut) while the fine creases take over
        const taut = 1 - tension * num(p, 'tension', 0.6) * 0.45;
        u.uAmp.value = (0.3 + num(p, 'fold', 0.55) * 0.95) * (1 + Math.max(0, swell.value) * num(p, 'swell', 0.6) * 0.9) * taut * (1 + a.drop * 0.5);
        u.uTrem.value = trem % (Math.PI * 200); // 20π-periodic for every multiplier used in the shader
        u.uTension.value = tension * num(p, 'tension', 0.6);
        u.uHeave.value = Math.max(-0.2, heave.value) * num(p, 'heave', 0.5) * 1.6;
        u.uGustY.value = -8 + gustT * 7.5;
        u.uGustA.value = gustA * num(p, 'gust', 0.75);
        u.uSpecAmt.value = num(p, 'spectrum', 0.45) * 1.1;
        (u.uKX.value as THREE.Vector4).copy(kX);
        (u.uKY.value as THREE.Vector4).copy(kY);
        (u.uKAge.value as THREE.Vector4).copy(kAge);
        (u.uKAmp.value as THREE.Vector4).copy(kAmp);
        u.uSpecHead.value = specHead;
        u.uSpecFrac.value = specAcc;
        u.uGlit.value = Math.min(1, 0.05 + glit * num(p, 'glitter', 0.4) * 1.5);
        u.uIsLight.value = light ? 1 : 0;

        // colours
        const tint = num(p, 'tint', 0.65);
        const pearl = light ? tmp.copy(pal.bg).lerp(pal.muted, 0.5) : tmp.copy(pal.muted).lerp(pal.fg, 0.25);
        const base = u.uBase.value as THREE.Color;
        // an accent that is itself ink would make a black sheet on paper: there the cloth stays pale
        const ink = light ? Math.min(1, Math.max(0, (Math.max(pal.accent.r, pal.accent.g, pal.accent.b) - 0.15) / 0.45)) : 1;
        base.copy(pearl).lerp(pal.accent, tint * ink);
        const shade = u.uShade.value as THREE.Color;
        shade.copy(base).multiplyScalar(light ? 0.42 : 0.22);
        if (light) shade.lerp(pal.fg, 0.4);
        const sheen = u.uSheenCol.value as THREE.Color;
        sheen.copy(pal.accent2).lerp(light ? WHITE : pal.fg, 0.45);

        // the lamp stands to one side and swings a little nearer the lens as the song opens up
        const big = Math.min(1, Math.max(0, (frame.feel.intensity - 0.25) / 0.6));
        const la = (num(p, 'light', 0.35) - 0.5) * Math.PI * 1.4 - 0.45 + 0.25 * big;
        (u.uLightDir.value as THREE.Vector3).set(Math.sin(la), 0.5, Math.cos(la) * 0.55 + 0.1);
        u.uBack.value = 0.9 * Math.exp(-gustT * 0.7) + 0.14 * a.kick * big;
        // framing: tilt the sheet, drift the camera with the bar
        const tilt = num(p, 'tilt', 0.45);
        cloth.rotation.set(-(0.55 + tilt * 0.75), 0, 0.12 + a.sway * 0.02);
        const c = bool(p, 'shots') ? shots.at(frame).pose : HOME;
        // a tall picture steps back a little and looks up the folds, so it still holds several of them
        const tall = Math.min(1, Math.max(0, (1 - frame.aspect) / 0.44));
        const back = 1 + 0.3 * tall;
        camera.position.set(c.x + a.sway * 0.2, c.y + 0.5 * tall, c.z * back);
        camera.lookAt(c.tx * (1 - 0.4 * tall), c.ty, c.tz);
        camera.rotateZ(c.roll);
        camera.fov = c.fov * (1 + 0.16 * tall);
        camera.updateProjectionMatrix();
        // the pool of light travels slowly over whatever part of the cloth we are looking at, a little off to
        // one side of the frame; in the big parts it covers nearly all of it
        const lean = Math.cos(cloth.rotation.x);
        (u.uPool.value as THREE.Vector3).set(c.tx + 0.35 + 0.8 * Math.sin(t * 0.21), c.ty / lean + 0.3 + 0.7 * Math.cos(t * 0.17), 2.7 + 4.2 * big + 0.4 * a.level);
      },
      dispose() {
        specTex.dispose();
      },
    };
  },
});
