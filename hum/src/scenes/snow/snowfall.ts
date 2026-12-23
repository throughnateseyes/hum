import * as THREE from 'three';
import type { ParamDef, SceneDef, TrackAnalysis } from '../../core/types';
import { bool, num, str } from '../../core/uniforms';
import { quality } from '../../render/quality';
import { DropTimer } from '../nature/volume';
import { BACKDROP_VERT, approach, makeBackdrop, makeMaterial, stepDt, syncMaterial } from '../three/common';
import { Coverage, type Pose, type Setup } from '../three/coverage';
import { Journey, Telling, lastTake, mix, smooth01 } from '../three/telling';
import { isCoarse } from './common';

/**
 * Snowfall: walking down a snowy street at night (or a road through the woods at dusk) while it snows.
 *
 *   - a small 3D world: a snow-covered road with tyre tracks, bare trees with snow along the tops of
 *     their branches and snow-laden pines (drawn once on a canvas, stood up as cards), a row of street
 *     lamps; fog that thickens when the snow gets heavy
 *   - thousands of flakes in 3D falling on the shared wind; every flake is lit by the lamps it passes,
 *     so the snow glows in the cones of light and goes dark between them, with soft bokeh close to
 *     the lens. Lamps light the snow on the branches and pool on the road
 *   - the song is the weather: the quiet is a few big lazy flakes in still air and one lamp on; the
 *     lamps come on one per beat down the street as the verse starts; a build picks up the wind and
 *     the snow streams sideways; the drop is a gust, a white-out and every lamp flaring; a breakdown
 *     goes still, the flakes hang in the air. The walk quickens with the song
 *
 * Story (a switch): over the song one night goes by and the street is snowed in. It starts with a dusting on
 * a wet black road and lights in the windows; the snow takes the verges, the branches and then the road,
 * most of all on the strong drops, while the windows go dark one by one; somebody has walked home through
 * the deep of it. It ends at first light: the snow stops, the lamps go out, and one window comes on.
 *
 * Palette roles: bg = night sky, muted = fog and the glow on the horizon, fg = snow, accent = lamp
 * light, accent2 = the cold sky light on the snow (and the dusk glow in the woods).
 */

/*
 * The camera setups of the directed camera (three/coverage.ts). The road slides past under a camera that
 * stays put, so a setup is a place beside, above or down on the road. The lamps stand 3.5 m either side and
 * the trees from 5.6 m out; the snow falls in a box 14 m wide and 8 m high round the road.
 */
type Cam = 'x' | 'y' | 'yaw' /* + turns left */ | 'pitch' /* + looks up */ | 'fov' | 'roll';

const SETUPS: Setup<Cam>[] = [
  {
    // walking down the middle of the road
    id: 'road',
    size: 2,
    serves: { drift: 3, hush: 2, glow: 2, ache: 1 },
    from: { x: -0.5, y: 1.6, yaw: -0.05, pitch: 0, fov: 50, roll: 0 },
    to: { x: 0.5, yaw: 0.04 },
  },
  {
    // the drop: down in the tyre tracks, the lamps towering, the snow coming straight at the lens
    id: 'tracks',
    size: 1,
    move: 'settle',
    serves: { release: 3, fury: 2 },
    from: { x: 0.9, y: 0.2, yaw: 0.05, pitch: 0.34, fov: 76, roll: -0.06 },
    to: { x: 0.7, y: 0.45, pitch: 0.2, fov: 58, roll: 0 },
  },
  {
    // a long lens down the road, the lamps stacked one behind the other
    id: 'lamps',
    size: 4,
    move: 'creep',
    serves: { held: 3, lift: 3, ache: 2 },
    from: { x: -0.6, y: 1.7, yaw: 0, pitch: 0.03, fov: 28, roll: 0 },
    to: { x: 0, fov: 18, pitch: 0.03 },
  },
  {
    // under a lamp, watching the flakes come down through its light
    id: 'under',
    size: 5,
    serves: { ache: 3, float: 3, hush: 2, glow: 2 },
    from: { x: 1.9, y: 1.2, yaw: -0.16, pitch: 0.4, fov: 40, roll: 0 },
    to: { x: 1.5, yaw: -0.1, pitch: 0.46 },
  },
  {
    // from the verge, across the road
    id: 'verge',
    size: 3,
    serves: { ache: 2, rush: 3, drift: 2, aftermath: 2 },
    from: { x: 4.7, y: 1.3, yaw: 0.62, pitch: 0.06, fov: 44, roll: 0 },
    to: { x: 4.5, yaw: 0.48 },
  },
  {
    // from a window above the street
    id: 'window',
    size: 1,
    serves: { reveal: 3, aftermath: 3, hush: 2, float: 1, glow: 2, fury: 1 },
    from: { x: -2.4, y: 6.4, yaw: -0.14, pitch: -0.34, fov: 52, roll: 0 },
    to: { x: -1.8, y: 7.2, yaw: -0.08, pitch: -0.3 },
  },
  {
    // running, low and leaning
    id: 'run',
    size: 2,
    serves: { fury: 3, rush: 2, glow: 1 },
    from: { x: -1.9, y: 0.8, yaw: -0.14, pitch: 0.12, fov: 70, roll: 0.09 },
    to: { x: -1.2, yaw: -0.04, y: 0.95, roll: 0.02 },
  },
];

/** the story's last shot: over the footprints, rising to look down the white road at the morning */
const FAREWELL = {
  from: { x: 0.1, y: 1.25, yaw: 0.01, pitch: -0.03, fov: 46, roll: 0 },
  to: { x: 0.3, y: 2.9, yaw: 0, pitch: -0.1, fov: 42, roll: 0 },
};

const params: ParamDef[] = [
  {
    id: 'setting',
    label: 'Setting',
    group: 'Shape',
    type: 'select',
    default: 'street',
    options: [
      { value: 'street', label: 'Night street' },
      { value: 'woods', label: 'Woods at dusk' },
    ],
  },
  { id: 'snow', label: 'Snowfall', group: 'Shape', type: 'number', min: 0.2, max: 1.6, step: 0.01, default: 1, hint: 'How heavy the snow gets at full song' },
  { id: 'flake', label: 'Flake size', group: 'Shape', type: 'number', min: 0.5, max: 2, step: 0.01, default: 1 },
  { id: 'wind', label: 'Wind', group: 'Motion', type: 'number', min: 0, max: 2, step: 0.01, default: 1, hint: 'Gusts on the builds, stillness in the breaks' },
  { id: 'walk', label: 'Walk', group: 'Motion', type: 'number', min: 0, max: 2, step: 0.01, default: 1 },
  { id: 'shots', label: 'Directed camera', group: 'Motion', type: 'bool', default: false, hint: 'Cuts between camera angles with the song: under a lamp in the quiet, a long lens down the road through a build, down in the tyre tracks for the drop' },
  { id: 'story', label: 'Story', group: 'Motion', type: 'bool', default: false, hint: 'One night goes by over the song: a dusting on a wet road, the snow deepening with every drop, then first light and the lamps going out' },
  { id: 'lamps', label: 'Lamp light', group: 'Color', type: 'number', min: 0, max: 2, step: 0.01, default: 1 },
  { id: 'fog', label: 'Fog', group: 'Color', type: 'number', min: 0, max: 2, step: 0.01, default: 1 },
  { id: 'focus', label: 'Bokeh', group: 'Color', type: 'number', min: 0, max: 1.5, step: 0.01, default: 1, hint: 'Flakes close to the lens soften into discs of light' },
];

const LAMP_SP = 13; // m between lamps on one side
const LAMP_H = 4.3;
const NL = 9; // lamps drawn per side
const TREE_LEN = 96; // trees repeat every this many metres
/** a number as a GLSL float literal */
const F = (v: number) => v.toFixed(3);

/** houses behind the trees (the story): how far apart, and how many a side */
const HOUSE_SP = 12;
const HOUSES = TREE_LEN / HOUSE_SP;

/**
 * How far the walk, the wind and the falling snow have come, and which lamps are lit, for a whole song at once
 * (the story). State: walk, wind drift, fall, flutter, lamp reach; then the walk's, wind's and fall's speeds.
 */
const night = () =>
  new Journey([0, 0, 0, 0, 14, 0.5, 0, 0.5], (s, m, dt) => {
    const still = Math.max(m.hush * (1 - m.energy), 1 - THREE.MathUtils.smoothstep(m.energy, 0.08, 0.3)) * (1 - m.build);
    const stand = smooth01((m.left - 0.5) / 7);
    s[5] = approach(s[5], (0.35 + 1.1 * m.energy + 0.8 * m.gust) * stand, 0.8, dt);
    s[6] = approach(s[6], 0.15 + 0.7 * m.energy * (1 - still) + 3.5 * m.build * m.build + 4 * m.gust, 1.6, dt);
    s[7] = approach(s[7], (0.35 + 0.6 * m.energy) * (1 - 0.65 * still * m.hush) + 1.2 * m.gust, 1.5, dt);
    s[0] += s[5] * dt;
    s[1] += s[6] * dt;
    s[2] += s[7] * dt;
    s[3] += (0.5 + 0.8 * m.energy + 1.2 * m.build) * dt;
    // a lamp a beat down the street, up to as many as this part asks for; a drop lights them all
    const want = 14 + 110 * THREE.MathUtils.smoothstep(m.energy, 0.2, 0.7);
    if (m.since < 0.1) s[4] = 130;
    else if (s[4] < want) s[4] = Math.min(want, s[4] + ((LAMP_SP / 2) * dt) / m.beat);
    else s[4] = approach(s[4], want, 0.15, dt);
  });

/** lamps, light and fog, shared by every part of the world */
const WORLD_LIB = /* glsl */ `
uniform float uWalk, uLampReach, uLampK, uLampsOn, uFogK, uFlare;
uniform vec3 cLamp, cFog, cSky, cSnow, cCold, cWood;
#ifdef STORY
uniform float uCover; // 0 a dusting .. 1 snowed in
uniform float uDawn;  // 0 night .. 1 first light
uniform float uPrints; // where on the road somebody's footprints begin (metres along the walk)
uniform vec3 cMorning; // the warm of the coming sun
// how deep the snow lies: over the verges first, the road last
float sfDeep(vec2 g) {
  float ax = abs(g.x);
  float verge = smoothstep(2.5, 3.7, ax);
  float roll = 0.65 + 0.22 * sin(g.y * 0.63 + g.x * 0.8) + 0.13 * sin(g.y * 1.71 - g.x * 1.3);
  return uCover * (0.05 + verge * 0.36 * roll * (0.75 + 0.35 * smoothstep(5.0, 9.0, ax)));
}
#endif
float sfLampOn(float ahead) {
  return uLampsOn * smoothstep(uLampReach + 1.0, uLampReach - 1.0, ahead);
}
float sfLampZ0(float side) { return mod(uWalk, ${F(LAMP_SP)}) - (side > 0.0 ? 0.0 : ${F(LAMP_SP / 2)}); }
// light from the two nearest lamps on each side of the road
vec3 sfLampLight(vec3 wp, float spread) {
  if (uLampsOn <= 0.0) return vec3(0.0);
  float acc = 0.0;
  for (int s = 0; s < 2; s++) {
    float side = s == 0 ? 1.0 : -1.0;
    float zo = sfLampZ0(side);
    float k0 = floor((zo - wp.z) / ${F(LAMP_SP)});
    for (int j = 0; j < 2; j++) {
      float k = k0 + float(j);
      vec3 L = vec3(side > 0.0 ? 3.45 : -3.75, ${F(LAMP_H)} - 0.1, zo - k * ${F(LAMP_SP)});
      vec3 v = L - wp;
      float d2 = dot(v, v);
      float down = v.y / sqrt(d2 + 1e-4);
      float cone = mix(0.12, 1.0, smoothstep(0.45, 0.85, down));
      acc += sfLampOn(-L.z) * mix(cone, 1.0, spread) * (1.0 / (1.0 + d2 * 0.15) + 0.05 / (1.0 + d2 * 0.05));
    }
  }
  return cLamp * acc * uLampK * (1.0 + uFlare);
}
vec3 sfFog(vec3 col, float depth) {
  return mix(col, cFog, 1.0 - exp(-depth * uFogK));
}
`;

const SKY_FRAG = /* glsl */ `
uniform vec3 cTop, cHor, cGlow;
uniform float uWoods, uGlowK, uHaze;
uniform vec3 uView; // where the plain view's picture lies in this one: offset, scale
uniform vec3 cMist;
uniform float uMelt;
void main() {
  vec2 uv = vUv * uView.z + uView.xy;
  float hor = 0.53;
  float t = smoothstep(hor - 0.05, 1.0, uv.y);
  vec3 col = mix(cHor, cTop, pow(t, 0.6));
  // the glow at the end of the road: city light at night, the last of the day in the woods
  vec2 g = (uv - vec2(0.5, hor + 0.02)) * vec2(uAspect, 1.0);
  col += cGlow * exp(-dot(g, g) * mix(9.0, 4.0, uWoods)) * uGlowK;
  // snow haze in the air: slow streaks of falling snow far away
  float n = tnoise(vec2(uv.x * 40.0, uv.y * 7.0 + uTime * 0.6)) * tnoise(vec2(uv.x * 13.0 + 3.0, uv.y * 3.0 + uTime * 0.25));
  col += cGlow * n * 0.05 * uHaze;
  // (a long lens would find the hard edge where the ground stops: there the sky melts into its fog)
  col = mix(col, cMist, uMelt * (1.0 - smoothstep(hor, hor + 0.09, uv.y)));
  gl_FragColor = vec4(col, 1.0);
}
`;

const GROUND_VERT = /* glsl */ `
varying vec3 vWp;
#ifdef STORY
${WORLD_LIB}
#endif
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
#ifdef STORY
  w.y += sfDeep(vec2(w.x, w.z - uWalk));
#endif
  vWp = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const GROUND_FRAG = /* glsl */ `
${WORLD_LIB}
uniform float uSparkle, uWoods;
varying vec3 vWp;
void main() {
  vec3 wp = vWp;
  float zr = wp.z - uWalk; // road coordinate (moves with the walk)
  float ax = abs(wp.x);
  // snow, lightly uneven, banked up at the road's edges
  float n = tnoise(vec2(wp.x * 2.0, zr * 0.8)) * 0.6 + tnoise(vec2(wp.x * 9.0, zr * 4.0)) * 0.4;
  float bank = smoothstep(2.8, 3.4, ax) * (1.0 - smoothstep(4.2, 6.0, ax));
  float alb = 0.72 + 0.12 * n + 0.12 * bank;
  // tyre tracks: two pairs of grooves, trodden darker and bluer
  float wob = 0.08 * sin(zr * 0.07) + 0.05 * sin(zr * 0.19 + 1.3);
  float tr = 0.0;
  for (int i = 0; i < 2; i++) {
    float cx = (i == 0 ? -0.75 : 0.75) + wob;
    tr = max(tr, 1.0 - smoothstep(0.06, 0.3, abs(wp.x - cx)));
  }
  tr *= (1.0 - bank) * (0.5 + 0.5 * tnoise(vec2(wp.x * 30.0, zr * 2.0))) * (1.0 - uWoods * 0.5);
  alb *= 1.0 - 0.2 * tr;
  vec3 light = cSky * (0.3 + 0.25 * uWoods) + cCold * 0.08 + sfLampLight(wp, 0.0) * 1.8;
  vec3 col = cSnow * alb * light;
  col = mix(col, col * cCold * 1.4, tr * 0.5);
  // glitter where the light catches crystals in the snow
  vec2 gc = floor(vec2(wp.x, zr) * 40.0);
  float gl = step(0.996, hash21(gc + floor(uTime * 3.0 + hash21(gc) * 3.0)));
  col += cSnow * gl * (0.25 + 1.2 * uSparkle) * (0.15 + length(sfLampLight(wp, 0.0))) * smoothstep(30.0, 4.0, -wp.z);
#ifdef STORY
  {
    vec2 g = vec2(wp.x, zr);
    float verge = smoothstep(2.6, 3.5, ax);
    // where it has settled: patches that join up, the verges long before the road, the wheel tracks last
    float grain = tnoise(g * vec2(1.3, 0.6) + 5.0) * 0.5 + tnoise(g * vec2(5.0, 3.0)) * 0.3 + tnoise(g * 17.0) * 0.2;
    float need = 0.1 + 0.5 * grain + 0.2 * (1.0 - verge);
    float traffic = smoothstep(0.12, 0.3, uCover) * (1.0 - smoothstep(0.55, 0.85, uCover));
    float groove = 0.0;
    for (int i = 0; i < 2; i++) {
      float cx = (i == 0 ? -0.75 : 0.75) + wob;
      groove = max(groove, 1.0 - smoothstep(0.1, 0.24, abs(wp.x - cx)));
    }
    need += 0.75 * groove * traffic * (1.0 - verge);
    float set = smoothstep(need - 0.1, need + 0.08, uCover * 1.25 + 0.06);
    // wet asphalt under it: near black, with the lamps and the sky lying in it
    vec3 lampHere = sfLampLight(wp, 0.0);
    float wet = 0.55 + 0.45 * tnoise(g * vec2(2.2, 0.5) + 9.0);
    vec3 dirn = normalize(wp - cameraPosition);
    vec3 away = reflect(dirn, normalize(vec3((tnoise(g * 9.0) - 0.5) * 0.1, 1.0, (tnoise(g * 9.0 + 40.0) - 0.5) * 0.1)));
    vec3 shine = vec3(0.0);
    for (int s = 0; s < 2; s++) {
      float side = s == 0 ? 1.0 : -1.0;
      float zo = sfLampZ0(side);
      for (int j = 0; j < 4; j++) {
        vec3 L = vec3(side > 0.0 ? 3.45 : -3.75, ${F(LAMP_H)}, zo - float(j) * ${F(LAMP_SP)});
        vec3 v = L - wp;
        vec3 vd = normalize(v);
        float a2 = (vd.x - away.x) * (vd.x - away.x) * 60.0 + (vd.y - away.y) * (vd.y - away.y) * 9.0;
        shine += cLamp * exp(-a2) * step(0.0, -v.z) * sfLampOn(-L.z) / (1.0 + dot(v, v) * 0.004);
      }
    }
    vec3 road = cWood * 0.9 + cSky * 0.1 + cSnow * lampHere * 0.14 + shine * 0.8 * wet * uLampK * (1.0 + uFlare) * (1.0 - verge);
    // in the woods, a dirt track: puddles in the ruts, holding the light at the end of it
    float ruts = 0.0;
    for (int i = 0; i < 2; i++) ruts = max(ruts, 1.0 - smoothstep(0.12, 0.42, abs(wp.x - (i == 0 ? -0.75 : 0.75) - wob) + 0.3 * tnoise(g * vec2(3.0, 1.1))));
    float pud = uWoods * ruts * smoothstep(0.42, 0.56, tnoise(g * vec2(1.1, 0.42) + 20.0));
    road = mix(road + cSky * 0.16 * uWoods * (0.6 + 0.8 * tnoise(g * vec2(6.0, 2.5))), cCold * (0.25 + 0.75 * exp(-away.x * away.x * 18.0)), pud * 0.85);
    road = mix(road, cWood * 0.7 + cSnow * (cSky * 0.12 + lampHere * 0.2), verge);
    // fresh snow: smooth, rounded by the light it faces
    vec2 ee = vec2(0.12, 0.0);
    vec3 nn = normalize(vec3(sfDeep(g - ee.xy) - sfDeep(g + ee.xy), 2.0 * ee.x, sfDeep(g - ee.yx) - sfDeep(g + ee.yx)));
    float face = 1.0 + 1.6 * nn.z * -uDawn - 0.5 * abs(nn.x) * (1.0 - uDawn);
    vec3 sn = cSnow * (0.76 + 0.12 * n) * (cSky * (0.32 + 0.25 * uWoods + (0.42 - 0.3 * uWoods) * uDawn) + cCold * 0.08 + lampHere * 1.7) * clamp(face, 0.4, 1.4);
    // first light lies along the road
    sn += cMorning * uDawn * (0.1 + 0.42 * pow(max(-dirn.z, 0.0), 10.0) * smoothstep(-2.0, -40.0, wp.z)) * (0.8 + 0.4 * tnoise(g * vec2(0.6, 0.18)));
    sn += cSnow * gl * (0.25 + 1.2 * uSparkle) * (0.12 + length(lampHere) + 0.5 * uDawn) * smoothstep(30.0, 4.0, -wp.z);
    // somebody's way home: off the verge, across, and on down the road
    float on = -zr - uPrints;
    if (on > 0.0) {
      float line = mix(3.4, 0.55, smoothstep(0.0, 11.0, on)) + 0.16 * sin(on * 0.33) + 0.07 * sin(on * 0.9);
      float stp = floor(on / 0.36);
      float foot = mod(stp, 2.0) * 2.0 - 1.0;
      vec2 q = vec2(wp.x - line - foot * 0.12, on - (stp + 0.5) * 0.36);
      q.x += (hash11(stp) - 0.5) * 0.05;
      float d = length(q * vec2(9.5, 4.2) + vec2(0.0, 0.25 * sign(q.y)));
      float hole = (1.0 - smoothstep(0.55, 0.85, d)) * smoothstep(0.0, 0.5, on);
      float rim = smoothstep(0.75, 1.0, d) * (1.0 - smoothstep(1.0, 1.5, d));
      sn = mix(sn, sn * mix(vec3(0.42), cCold * 0.75, 0.5), hole * 0.9);
      sn *= 1.0 + 0.08 * rim;
    }
    col = mix(road, sn, set);
  }
#endif
  float depth = length(wp - cameraPosition);
  gl_FragColor = vec4(sfFog(col, depth), 1.0);
}
`;

const CARD_VERT = /* glsl */ `
${WORLD_LIB}
attribute vec4 aCard; // x, z (0..1 along the repeat, or lamp slot), height, atlas cell
uniform float uRepeat, uIsLamp;
varying vec2 vUv2;
varying vec3 vWp;
varying float vCell;
void main() {
  float z;
  float x = aCard.x;
  if (uIsLamp > 0.5) {
    float side = x > 0.0 ? 1.0 : -1.0;
    z = mod(uWalk, ${F(LAMP_SP)}) - (side > 0.0 ? 0.0 : ${F(LAMP_SP / 2)}) - aCard.y * ${F(LAMP_SP)};
  } else z = mod(aCard.y * uRepeat + uWalk, uRepeat) - uRepeat + 4.0;
  float h = aCard.z;
  // cards stand upright and turn to face the camera about their trunk
  vec3 toCam = cameraPosition - vec3(x, 0.0, z);
  vec2 f = normalize(toCam.xz + vec2(1e-4));
  vec3 right = vec3(f.y, 0.0, -f.x);
  vec3 wp = vec3(x, 0.0, z) + right * position.x * h * 0.5 + vec3(0.0, (position.y * 0.5 + 0.5) * h - 0.05, 0.0);
  vWp = wp;
  vUv2 = position.xy * 0.5 + 0.5;
  vCell = aCard.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const CARD_FRAG = /* glsl */ `
${WORLD_LIB}
uniform sampler2D tCards;
varying vec2 vUv2;
varying vec3 vWp;
varying float vCell;
void main() {
  // canvas row 0 (cells 0–3) is the top of the texture
  vec2 cell = vec2(mod(vCell, 4.0), 1.0 - floor(vCell / 4.0));
  vec4 t = texture2D(tCards, (cell + vUv2) / vec2(4.0, 2.0));
#ifdef STORY
  // snow heaps up on what it lands on: the line along each branch thickens, upward
  float heap = 0.0;
  for (int i = 1; i <= 7; i++) heap = max(heap, texture2D(tCards, (cell + clamp(vUv2 - vec2(0.0, 0.0017 * float(i) * uCover), 0.002, 0.998)) / vec2(4.0, 2.0)).g);
  float lies = smoothstep(0.0, 0.3, uCover * 1.3 + 0.12 - tnoise(vWp.xy * 3.1 + vWp.z) * 0.9);
  t.r = max(t.r, t.g);
  t.g = max(t.g, heap * smoothstep(0.1, 0.4, uCover)) * lies;
#endif
  float a = max(t.r, t.g);
  if (a < 0.45) discard;
  vec3 light = cSky * 0.6 + cCold * 0.1 + sfLampLight(vWp + vec3(0.0, 0.0, 0.0), 0.35) * 1.6;
  float snow = smoothstep(0.2, 0.8, t.g);
  vec3 col = mix(cWood * (0.6 + 0.6 * length(light)), cSnow * light * 0.95, snow);
#ifdef STORY
  // first light through the branches
  col += (snow * 0.34 + 0.05) * cMorning * uDawn * smoothstep(2.0, 30.0, -vWp.z);
#endif
  // the lantern glass glows (lamp card, blue channel)
  col += cLamp * t.b * 3.0 * (1.0 + uFlare) * sfLampOn(-vWp.z);
  float depth = length(vWp - cameraPosition);
  gl_FragColor = vec4(sfFog(col, depth), 1.0);
}
`;

/** the houses (the story): plain gabled fronts behind the trees, windows lit in the evening, roofs that whiten */
const HOUSE_VERT = /* glsl */ `
${WORLD_LIB}
attribute vec4 aHouse; // x of its front, z (0..1 along the repeat), width along the road, height of its walls
attribute float aHouseSeed;
varying vec3 vWp, vN, vIn;
varying vec4 vHouse;
void main() {
  float side = sign(aHouse.x);
  float z = mod(aHouse.y * ${F(TREE_LEN)} + uWalk, ${F(TREE_LEN)}) - ${F(TREE_LEN)} + 14.0;
  float deep = 6.0;
  // position: x 0 the front .. 1 the back, y 0 the ground .. 1 the eaves .. 2 the ridge, z -0.5..0.5
  float up = min(position.y, 1.0) * aHouse.w + max(position.y - 1.0, 0.0) * 2.7;
  vec3 wp = vec3(aHouse.x + side * position.x * deep, up, z + position.z * aHouse.z);
  vWp = wp;
  vN = vec3(normal.x * side, normal.y, normal.z);
  vIn = vec3(position.x * deep, up, position.z * aHouse.z);
  vHouse = vec4(aHouseSeed, aHouse.w, aHouse.z, position.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const HOUSE_FRAG = /* glsl */ `
${WORLD_LIB}
uniform float uLate, uWake; // how many windows have gone dark, and the first one of the morning
varying vec3 vWp, vN, vIn;
varying vec4 vHouse;
void main() {
  float seed = vHouse.x;
  float shines = 0.0;
  float depth = length(vWp - cameraPosition);
  vec3 lampHere = sfLampLight(vWp, 0.6);
  vec3 light = cSky * 0.55 + cCold * 0.06 + lampHere * 0.9;
  bool roof = vHouse.w > 1.001 && abs(vN.y) > 0.2;
  vec3 wall = cWood * (1.1 + 0.8 * hash11(seed * 9.0)) + cSky * 0.16;
  vec3 col = wall * (0.5 + 1.2 * length(light));
  if (roof) {
    float course = smoothstep(0.75, 1.0, abs(fract(vIn.y * 3.2) * 2.0 - 1.0));
    float lies = smoothstep(-0.1, 0.2, uCover * 1.35 + 0.04 - tnoise(vec2(vIn.z * 0.9, vIn.y * 2.0) + seed * 20.0) * 0.7 - course * 0.12);
    col = mix(col * 0.8, cSnow * light * 1.05 + cMorning * uDawn * 0.22, lies);
  } else {
    // windows: on the front along the road, and in the gable that faces us
    float along = abs(vN.x) > 0.5 ? vIn.z + vHouse.z * 0.5 : vIn.x;
    float span = abs(vN.x) > 0.5 ? vHouse.z : 6.0;
    float cols = floor(span / 2.1);
    float cw = span / cols;
    vec2 cell = vec2(floor(along / cw), floor((vIn.y - 0.5) / 2.7));
    vec2 q = vec2((fract(along / cw) - 0.5) * cw, (fract((vIn.y - 0.5) / 2.7) - 0.52) * 2.7);
    vec2 half2 = vec2(0.46, 0.66);
    vec2 d = abs(q) - half2;
    float box = max(d.x, d.y);
    float aa = max(fwidth(along) + fwidth(vIn.y), 0.01);
    bool there = cell.y >= 0.0 && vIn.y < vHouse.y - 0.25;
    if (there) {
      float id = hash21(cell + seed * 71.0 + (abs(vN.x) > 0.5 ? 0.0 : 31.0));
      // they go dark one by one through the night; one comes on in the morning
      float on = step(uLate, id * 0.999) * step(0.35, fract(id * 17.3));
      on = max(on, uWake * step(0.93, fract(id * 41.7)));
      float in_ = 1.0 - smoothstep(-aa, aa, box);
      float frame = smoothstep(0.05 + aa, 0.05 - aa, abs(q.x)) + smoothstep(0.04 + aa, 0.04 - aa, abs(q.y - 0.16));
      // a room behind: brighter toward the lamp in it, curtains at the sides
      float room = 0.62 + 0.38 * smoothstep(0.7, -0.4, length(q - vec2((fract(id * 7.7) - 0.5) * 0.5, 0.2)));
      room *= 1.0 - 0.45 * smoothstep(0.2, 0.4, abs(q.x)) * step(0.4, fract(id * 5.3));
      vec3 lit = mix(cLamp, cLamp * vec3(1.0, 0.82, 0.62), fract(id * 3.1)) * (0.95 + 0.5 * fract(id * 11.0)) * room;
      vec3 dark = cSky * 0.5 + cWood * 0.3 + cMorning * uDawn * 0.18;
      col = mix(col, mix(dark, lit, on), in_ * (1.0 - 0.75 * clamp(frame, 0.0, 1.0)));
      shines = on * in_;
      // light on the wall round it, and snow along the sill
      col += cLamp * on * 0.16 * exp(-max(box, 0.0) * 3.2) * (1.0 - in_);
      float sill = (1.0 - smoothstep(0.0, aa * 1.5, abs(q.y + half2.y + 0.07) - 0.035 - 0.05 * uCover)) * step(abs(q.x), half2.x + 0.1);
      col = mix(col, cSnow * light * 1.1, sill * smoothstep(0.1, 0.3, uCover));
    }
  }
  gl_FragColor = vec4(sfFog(col, depth * mix(0.85, 0.4, shines)), 1.0);
}
`;

/** lamp heads: a glow halo and the cone of light (additive) */
const GLOW_VERT = /* glsl */ `
${WORLD_LIB}
attribute vec4 aCard;
uniform float uCone;
varying vec2 vQ;
varying float vOn, vDepth;
void main() {
  float side = aCard.x > 0.0 ? 1.0 : -1.0;
  float z = mod(uWalk, ${F(LAMP_SP)}) - (side > 0.0 ? 0.0 : ${F(LAMP_SP / 2)}) - aCard.y * ${F(LAMP_SP)};
  vec3 head = vec3(side > 0.0 ? 3.45 : -3.75, ${F(LAMP_H)} - 0.1, z);
  vec3 toCam = cameraPosition - head;
  vec2 f = normalize(toCam.xz + vec2(1e-4));
  vec3 right = vec3(f.y, 0.0, -f.x);
  vec3 wp;
  if (uCone > 0.5) {
    // a trapezoid from the lantern down to the snow
    float yy = position.y * 0.5 + 0.5; // 1 at the top
    float w = mix(2.6, 0.25, yy);
    wp = vec3(head.x, 0.0, head.z) + right * position.x * w + vec3(0.0, yy * head.y, 0.0);
  } else {
    wp = head + (right * position.x + vec3(0.0, position.y, 0.0)) * 1.6;
  }
  vQ = position.xy;
  vOn = sfLampOn(-z);
  vDepth = length(wp - cameraPosition);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const GLOW_FRAG = /* glsl */ `
${WORLD_LIB}
uniform float uCone, uSnowAmt;
varying vec2 vQ;
varying float vOn, vDepth;
void main() {
  float a;
  if (uCone > 0.5) {
    float yy = vQ.y * 0.5 + 0.5;
    a = (1.0 - smoothstep(0.3, 1.0, abs(vQ.x))) * smoothstep(1.0, 0.75, yy) * (0.25 + 0.75 * yy) * 0.11 * (0.4 + 0.9 * uSnowAmt);
  } else {
    float r = length(vQ);
    a = exp(-r * r * 9.0) * 0.9 + exp(-r * 3.5) * 0.18;
    a *= 1.0 - smoothstep(0.8, 1.0, r);
  }
  float fog = exp(-vDepth * uFogK * 0.6);
  vec3 col = cLamp * a * vOn * uLampK * (1.0 + uFlare * 1.5) * fog;
  gl_FragColor = vec4(col, 1.0);
}
`;

const SNOW_VERT = /* glsl */ `
${WORLD_LIB}
attribute vec4 aSeed;
uniform vec3 uBox, uDrift;
uniform float uFlutter, uDensity, uPointK, uFocus, uAper, uSizeK, uStreak;
varying vec3 vCol;
varying float vSoft, vA;
void main() {
  float rank = fract(aSeed.w * 7.31);
  float vis = clamp((uDensity - rank) * 14.0, 0.0, 1.0);
  vec3 p = aSeed.xyz * uBox + vec3(uDrift.x * (0.8 + 0.4 * aSeed.w), -uDrift.y * (0.8 + 0.4 * aSeed.w), uDrift.z);
  p.x += sin(uFlutter * (0.7 + aSeed.w) + aSeed.y * 40.0) * 0.18;
  p.z += cos(uFlutter * (0.5 + aSeed.w * 0.6) + aSeed.x * 30.0) * 0.12;
  p = mod(p, uBox);
  p -= vec3(uBox.x * 0.5, 0.0, uBox.z - 1.2);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float depth = max(0.05, -mv.z);
  gl_Position = projectionMatrix * mv;
  float size = (0.03 + 0.05 * aSeed.w * aSeed.w) * uSizeK;
  float px = size * uPointK / depth;
  float coc = uAper * abs(depth - uFocus) / depth * 26.0;
  float ps = clamp(max(px, 1.2) + coc, 1.0, 110.0);
  gl_PointSize = ps;
  // lit by the sky and the lamps it is passing
  vec3 light = cSky * 0.28 + cCold * 0.1 + sfLampLight(p, 0.1) * 2.2;
  float energy = min(1.0, (px * px + 1.0) / (ps * ps));
#ifdef STORY
  light += cMorning * uDawn * 0.35;
#endif
  vCol = cSnow * light * energy * vis * 1.6;
  vCol = sfFog(vCol, depth) * smoothstep(0.15, 0.6, depth);
#ifdef STORY
  // (a flake that has stopped falling is gone, fog and all: in the bright morning air it would still show)
  vCol *= mix(1.0, vis, uDawn);
#endif
  // the fog itself doesn't add light to a flake
  vCol = max(vCol - cFog * (1.0 - exp(-depth * uFogK)) * 0.0, 0.0);
  vSoft = smoothstep(2.0, 12.0, coc);
  vA = vis;
}
`;

const SNOW_FRAG = /* glsl */ `
varying vec3 vCol;
varying float vSoft, vA;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float d = length(q);
  float a = 1.0 - smoothstep(mix(0.35, 0.7, vSoft), 1.0, d);
  a *= mix(1.0, 0.75 + 0.35 * smoothstep(0.5, 0.95, d), vSoft);
  if (a <= 0.002) discard;
  gl_FragColor = vec4(vCol * a, 1.0);
}
`;

/* ───────────────────────── the cards (trees, lamp) drawn once ───────────────────────── */

function drawCards(cell: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = cell * 4;
  c.height = cell * 2;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  let sd = 11;
  const rnd = () => {
    sd = (sd * 16807) % 2147483647;
    return sd / 2147483647;
  };
  const WOOD = 'rgb(255,0,0)';
  const SNOW = 'rgb(0,255,0)';
  const LIGHT = 'rgb(0,0,255)';

  const bare = (cx: number, by: number) => {
    const s = cell;
    const branch = (x: number, y: number, len: number, ang: number, w: number, depth: number) => {
      const bend = (rnd() - 0.5) * 0.35;
      const mx = x + Math.cos(ang + bend) * len * 0.5;
      const my = y - Math.sin(ang + bend) * len * 0.5;
      const x2 = x + Math.cos(ang) * len;
      const y2 = y - Math.sin(ang) * len;
      g.globalCompositeOperation = 'source-over';
      g.strokeStyle = WOOD;
      g.lineWidth = Math.max(0.8, w);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(mx, my, x2, y2);
      g.stroke();
      // snow lies along the top of the branches that lean over
      const flat = Math.abs(Math.cos(ang));
      if (depth < 7 && flat > 0.25 && w > 1.2) {
        g.globalCompositeOperation = 'lighter';
        g.strokeStyle = SNOW;
        g.lineWidth = Math.max(0.8, w * 0.75 * flat);
        g.beginPath();
        g.moveTo(x, y - w * 0.45);
        g.quadraticCurveTo(mx, my - w * 0.5, x2, y2 - w * 0.4);
        g.stroke();
      }
      if (depth <= 0 || len < 3) return;
      const n = rnd() < 0.3 ? 3 : 2;
      for (let k = 0; k < n; k++) {
        const spread = (k - (n - 1) / 2) * (0.45 + rnd() * 0.25);
        const na = ang + spread + (rnd() - 0.5) * 0.35 + (Math.PI / 2 - ang) * 0.12;
        branch(x2, y2, len * (0.66 + rnd() * 0.16), na, w * 0.66, depth - 1);
      }
    };
    branch(cx, by, s * (0.24 + rnd() * 0.06), Math.PI / 2 + (rnd() - 0.5) * 0.15, s * 0.04, 8);
    // a little snow at the foot
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = SNOW;
    g.beginPath();
    g.ellipse(cx, by, s * 0.08, s * 0.02, 0, 0, Math.PI * 2);
    g.fill();
  };

  const pine = (cx: number, by: number) => {
    const s = cell;
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = WOOD;
    g.fillRect(cx - s * 0.012, by - s * 0.12, s * 0.024, s * 0.12);
    const top = by - s * (0.86 + rnd() * 0.1);
    const bot = by - s * 0.07;
    // the trunk runs up the middle
    g.strokeStyle = WOOD;
    g.lineWidth = s * 0.016;
    g.beginPath();
    g.moveTo(cx, by);
    g.lineTo(cx, top);
    g.stroke();
    // the dark mass of the crown: ragged drooping tiers
    g.fillStyle = WOOD;
    const tiers = 9 + Math.floor(rnd() * 3);
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1);
      const yb = bot + (top - bot) * t;
      const w = (s * 0.3 * Math.pow(1 - t, 1.05) + s * 0.02) * (0.85 + rnd() * 0.25);
      const hgt = s * (0.12 - 0.05 * t);
      g.beginPath();
      g.moveTo(cx, yb - hgt * 1.3);
      for (let k = 0; k <= 12; k++) {
        const u = k / 12;
        g.lineTo(cx + w * u, yb - hgt * (1 - u) * 1.1 + (k % 2 ? hgt * 0.25 * rnd() : -hgt * 0.1 * rnd()));
      }
      g.lineTo(cx, yb - hgt * 0.2);
      for (let k = 12; k >= 0; k--) {
        const u = k / 12;
        g.lineTo(cx - w * u, yb - hgt * (1 - u) * 1.1 + (k % 2 ? hgt * 0.25 * rnd() : -hgt * 0.1 * rnd()));
      }
      g.closePath();
      g.fill();
      // snow lying along the top of the tier: a ragged band of small lumps that follows the bough
      g.globalCompositeOperation = 'lighter';
      g.fillStyle = SNOW;
      for (const side of [-1, 1]) {
        const lumps = 34 + Math.floor(rnd() * 16);
        for (let k = 0; k < lumps; k++) {
          const u = Math.pow(rnd(), 0.9) * 0.92;
          if (rnd() < 0.18) continue; // gaps where the dark needles show through
          const px = cx + side * w * u;
          const py = yb - hgt * (1 - u) * 1.1 + hgt * (0.05 + 0.12 * rnd());
          const rr = s * (0.0035 + 0.0065 * rnd()) * (1 - t * 0.4) * (1.15 - u * 0.5);
          g.beginPath();
          g.arc(px, py, rr, 0, Math.PI * 2);
          g.fill();
        }
      }
      g.globalCompositeOperation = 'source-over';
      g.fillStyle = WOOD;
    }
    // a cap of snow on the top
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = SNOW;
    g.beginPath();
    g.ellipse(cx, top + s * 0.02, s * 0.01, s * 0.02, 0, 0, Math.PI * 2);
    g.fill();
  };

  const lamp = (cx: number, by: number) => {
    const s = cell;
    // a classic street lamp: post with a collar, a lantern with a snow cap
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = WOOD;
    g.fillRect(cx - s * 0.012, by - s * 0.86, s * 0.024, s * 0.86);
    g.fillRect(cx - s * 0.03, by - s * 0.06, s * 0.06, s * 0.06);
    g.fillRect(cx - s * 0.02, by - s * 0.5, s * 0.04, s * 0.02);
    // lantern
    const ly = by - s * 0.965;
    g.beginPath();
    g.moveTo(cx - s * 0.045, ly - s * 0.02);
    g.lineTo(cx + s * 0.045, ly - s * 0.02);
    g.lineTo(cx + s * 0.03, ly + s * 0.08);
    g.lineTo(cx - s * 0.03, ly + s * 0.08);
    g.closePath();
    g.fill();
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = LIGHT;
    g.fillRect(cx - s * 0.03, ly, s * 0.06, s * 0.065);
    g.fillStyle = SNOW;
    g.beginPath();
    g.ellipse(cx, ly - s * 0.024, s * 0.05, s * 0.012, 0, 0, Math.PI * 2);
    g.fill();
  };

  for (let i = 0; i < 8; i++) {
    const cx = (i % 4) * cell + cell / 2;
    const by = Math.floor(i / 4) * cell + cell * 0.995;
    g.save();
    g.beginPath();
    g.rect((i % 4) * cell, Math.floor(i / 4) * cell, cell, cell);
    g.clip();
    if (i < 4) bare(cx, by);
    else if (i < 7) pine(cx, by);
    else lamp(cx, by);
    g.restore();
  }
  return c;
}

/* ───────────────────────── the scene ───────────────────────── */

export const snowfall: SceneDef = {
  id: 'snowfall',
  name: 'Snowfall',
  description:
    'Walking down a snowy street at night while it snows: flakes in 3D glowing in the cones of the street lamps, snow along the tops of bare branches, tyre tracks in the road, soft bokeh close to the lens. The quiet is still air and one lamp; lamps come on one per beat down the street, a build picks up the wind until the snow streams sideways, the drop is a white-out gust with every lamp flaring, and breakdowns go still with flakes hanging in the air. Or the same snow on a road through the woods at dusk.',
  category: 'form',
  style: 'world',
  tags: ['calm', 'melancholic', 'nostalgic', 'tender', 'cold', 'winter', 'snow', 'night', 'cinematic', 'lofi', 'acoustic', 'piano', 'indie', 'ambient', 'slow', 'nature', 'city', 'realistic'],
  params,
  handInks: 3,
  prefersClean: true,
  modulations: [],
  create(init) {
    const { renderer, shared } = init;
    const coarse = isCoarse();
    const NSNOW = coarse ? 6000 : 16000;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(52, init.width / Math.max(1, init.height), 0.05, 200);
    camera.position.set(0, 1.6, 0);

    const world = {
      uWalk: { value: 0 },
      uLampReach: { value: 8 },
      uLampK: { value: 1 },
      uLampsOn: { value: 1 },
      uFogK: { value: 0.03 },
      uFlare: { value: 0 },
      cLamp: { value: new THREE.Vector3(1, 0.8, 0.5) },
      cFog: { value: new THREE.Vector3(0.2, 0.2, 0.25) },
      cSky: { value: new THREE.Vector3(0.2, 0.2, 0.3) },
      cSnow: { value: new THREE.Vector3(1, 1, 1) },
      cCold: { value: new THREE.Vector3(0.5, 0.6, 0.9) },
      cWood: { value: new THREE.Vector3(0.05, 0.05, 0.06) },
      uCover: { value: 0 },
      uDawn: { value: 0 },
      uPrints: { value: 1e5 },
      cMorning: { value: new THREE.Vector3() },
    };

    // sky
    const skyMat = makeMaterial({
      params,
      shared,
      vertex: BACKDROP_VERT,
      fragment: SKY_FRAG,
      extra: { cTop: { value: new THREE.Vector3() }, cHor: { value: new THREE.Vector3() }, cGlow: { value: new THREE.Vector3() }, uWoods: { value: 0 }, uGlowK: { value: 0.5 }, uHaze: { value: 1 }, uView: { value: new THREE.Vector3(0, 0, 1) }, cMist: { value: new THREE.Vector3() }, uMelt: { value: 0 } },
    });
    scene.add(makeBackdrop(skyMat));

    // ground
    const groundMat = makeMaterial({ params, shared, vertex: GROUND_VERT, fragment: GROUND_FRAG, extra: { ...world, uSparkle: { value: 0 }, uWoods: { value: 0 } } });
    const flatGeo = new THREE.PlaneGeometry(120, 160);
    // the story's ground has depth, so it is cut finer near the road and near the camera
    const deepGeo = new THREE.PlaneGeometry(2, 1, 120, 150);
    const dg = deepGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < dg.count; i++) {
      const u = dg.getX(i);
      const v = dg.getY(i) + 0.5; // 0 behind the camera .. 1 far off
      dg.setX(i, Math.abs(u) < 0.8 ? u * 12 : Math.sign(u) * (9.6 + ((Math.abs(u) - 0.8) / 0.2) ** 2 * 50));
      dg.setY(i, -80 + (v < 0.8 ? v * 45 : 36 + ((v - 0.8) / 0.2) ** 2 * 124));
    }
    const ground = new THREE.Mesh(flatGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, -70);
    ground.frustumCulled = false;
    scene.add(ground);

    // cards
    const cardCanvas = drawCards(coarse ? 256 : 512);
    const cardTex = new THREE.CanvasTexture(cardCanvas);
    cardTex.colorSpace = THREE.NoColorSpace;
    cardTex.generateMipmaps = true;
    cardTex.minFilter = THREE.LinearMipmapLinearFilter;
    const quad = new THREE.PlaneGeometry(2, 2);
    const cardGeo = (data: Float32Array) => {
      const gg = new THREE.InstancedBufferGeometry();
      gg.index = quad.index;
      gg.setAttribute('position', quad.getAttribute('position'));
      gg.setAttribute('aCard', new THREE.InstancedBufferAttribute(data, 4));
      gg.instanceCount = data.length / 4;
      return gg;
    };
    // trees on both sides, at a few depths back from the road (pines are cells 4–6)
    const treeData: number[] = [];
    let sd = 5;
    const rnd = () => {
      sd = (sd * 16807) % 2147483647;
      return sd / 2147483647;
    };
    const NT = coarse ? 70 : 120;
    for (let i = 0; i < NT; i++) {
      const side = i % 2 ? 1 : -1;
      const row = rnd();
      const x = side * (5.6 + row * row * 16);
      treeData.push(x, rnd(), 6.5 + rnd() * 5 + row * 4, row);
    }
    const treeArr = new Float32Array(treeData);
    const treeRow = Array.from({ length: NT }, (_, i) => treeArr[i * 4 + 3]);
    const treeGeo = cardGeo(treeArr);
    const cardMat = (isLamp: boolean) =>
      makeMaterial({
        params,
        shared,
        vertex: CARD_VERT,
        fragment: CARD_FRAG,
        extra: { ...world, tCards: { value: cardTex }, uRepeat: { value: TREE_LEN }, uIsLamp: { value: isLamp ? 1 : 0 } },
      });
    const treeMat = cardMat(false);
    const trees = new THREE.Mesh(treeGeo, treeMat);
    trees.frustumCulled = false;
    scene.add(trees);
    // lamps: slot k on each side
    const lampData: number[] = [];
    for (let k = -1; k < NL; k++) {
      lampData.push(3.45, k, LAMP_H + 0.25, 7);
      lampData.push(-3.75, k, LAMP_H + 0.25, 7);
    }
    const lampArr = new Float32Array(lampData);
    const lampMat = cardMat(true);
    const lamps = new THREE.Mesh(cardGeo(lampArr), lampMat);
    lamps.frustumCulled = false;
    scene.add(lamps);
    const glowMat = (cone: boolean) =>
      makeMaterial({
        params,
        shared,
        vertex: GLOW_VERT,
        fragment: GLOW_FRAG,
        extra: { ...world, uCone: { value: cone ? 1 : 0 }, uSnowAmt: { value: 0.5 } },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
    const coneMat = glowMat(true);
    const haloMat = glowMat(false);
    const cones = new THREE.Mesh(cardGeo(lampArr), coneMat);
    const halos = new THREE.Mesh(cardGeo(lampArr), haloMat);
    cones.frustumCulled = halos.frustumCulled = false;
    cones.renderOrder = 3;
    halos.renderOrder = 4;
    scene.add(cones, halos);

    // houses (the story): a front, a back, two gable ends and two slopes of roof
    const houseGeo = new THREE.InstancedBufferGeometry();
    {
      const pos: number[] = [];
      const nor: number[] = [];
      const face = (n: number[], ...v: number[][]) => {
        for (let k = 1; k < v.length - 1; k++) for (const q of [v[0], v[k], v[k + 1]]) {
          pos.push(...q);
          nor.push(...n);
        }
      };
      const e = 0.06; // the eaves stand out a little
      face([-1, 0, 0], [0, 0, -0.5], [0, 1, -0.5], [0, 1, 0.5], [0, 0, 0.5]);
      face([0, 0, 1], [0, 0, 0.5], [0, 1, 0.5], [0.5, 2, 0.5], [1, 1, 0.5], [1, 0, 0.5]);
      face([0, 0, -1], [0, 0, -0.5], [0, 1, -0.5], [0.5, 2, -0.5], [1, 1, -0.5], [1, 0, -0.5]);
      face([-0.6, 0.8, 0], [-e, 1.002, -0.53], [0.5, 2.03, -0.53], [0.5, 2.03, 0.53], [-e, 1.002, 0.53]);
      face([0.6, 0.8, 0], [1 + e, 1.002, -0.53], [0.5, 2.03, -0.53], [0.5, 2.03, 0.53], [1 + e, 1.002, 0.53]);
      houseGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      houseGeo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      const at = new Float32Array(HOUSES * 2 * 4);
      const own = new Float32Array(HOUSES * 2);
      const h = (i: number, k: number) => {
        const x = Math.sin(i * 127.1 + k * 311.7 + 3.3) * 43758.5453;
        return x - Math.floor(x);
      };
      for (let i = 0; i < HOUSES * 2; i++) {
        const side = i % 2 ? 1 : -1;
        const k = Math.floor(i / 2);
        at.set([side * (10.5 + 2.6 * h(i, 1)), (k + (side > 0 ? 0.5 : 0) + 0.2 * h(i, 2)) / HOUSES, HOUSE_SP * (0.62 + 0.22 * h(i, 3)), h(i, 4) > 0.45 ? 6.1 : 3.5], i * 4);
        own[i] = h(i, 5);
      }
      houseGeo.setAttribute('aHouse', new THREE.InstancedBufferAttribute(at, 4));
      houseGeo.setAttribute('aHouseSeed', new THREE.InstancedBufferAttribute(own, 1));
      houseGeo.instanceCount = HOUSES * 2;
    }
    const houseMat = makeMaterial({ params, shared, vertex: HOUSE_VERT, fragment: HOUSE_FRAG, extra: { ...world, uLate: { value: 0 }, uWake: { value: 0 } }, side: THREE.DoubleSide });
    houseMat.defines = { STORY: 1 };
    const houses = new THREE.Mesh(houseGeo, houseMat);
    houses.frustumCulled = false;
    houses.visible = false;
    scene.add(houses);

    // snow
    const seedArr = new Float32Array(NSNOW * 4);
    for (let i = 0; i < seedArr.length; i++) seedArr[i] = rnd();
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NSNOW * 3), 3));
    snowGeo.setAttribute('aSeed', new THREE.BufferAttribute(seedArr, 4));
    const snowMat = makeMaterial({
      params,
      shared,
      vertex: SNOW_VERT,
      fragment: SNOW_FRAG,
      extra: {
        ...world,
        uBox: { value: new THREE.Vector3(14, 8, 26) },
        uDrift: { value: new THREE.Vector3() },
        uFlutter: { value: 0 },
        uDensity: { value: 0.5 },
        uPointK: { value: 600 },
        uFocus: { value: 6 },
        uAper: { value: 0.5 },
        uSizeK: { value: 1 },
        uStreak: { value: 0 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const snow = new THREE.Points(snowGeo, snowMat);
    snow.frustumCulled = false;
    snow.renderOrder = 5;
    scene.add(snow);

    const mats = [skyMat, groundMat, treeMat, lampMat, coneMat, haloMat, snowMat, houseMat];
    const drop = new DropTimer();
    const shots = new Coverage(SETUPS);
    let directed = false;
    const telling = new Telling(3);
    const journey = night();
    const ending = { of: null as TrackAnalysis | null, from: 0, prints: 1e5 };
    let toldWas = false;
    const drift = snowMat.uniforms.uDrift.value as THREE.Vector3;
    let walk = 0;
    let walkV = 0.6;
    let fallV = 0.6;
    let windV = 0;
    let flutter = 0;
    let reach = 14;
    let flare = 0;
    let dens = 0.3;
    let fog = 0.03;
    let lastWoods = -1;
    const tc = new THREE.Color();
    const setV = (u: THREE.IUniform, c: THREE.Color, k = 1) => (u.value as THREE.Vector3).set(c.r * k, c.g * k, c.b * k);

    return {
      render(frame, target) {
        const dt = stepDt(frame);
        const p = frame.params;
        const f = frame.feel;
        const a = frame.audio;
        const pal = frame.palette.c;
        drop.step(frame);
        const I = f.intensity;
        const T = f.tension;
        const woods = str(p, 'setting', 'street') === 'woods';
        if ((woods ? 1 : 0) !== lastWoods) {
          lastWoods = woods ? 1 : 0;
          // the woods: pines and a few bare trees, no lamps; the street: bare trees and lamps
          for (let i = 0; i < NT; i++) {
            const row = treeRow[i];
            const pine = woods ? rnd() < 0.72 : row > 0.6 && rnd() < 0.3;
            treeArr[i * 4 + 3] = pine ? 4 + Math.floor(rnd() * 3) : Math.floor(rnd() * 4);
          }
          (treeGeo.getAttribute('aCard') as THREE.InstancedBufferAttribute).needsUpdate = true;
          lamps.visible = cones.visible = halos.visible = !woods;
        }

        // the story: how far the night has gone, how deep the snow is, how near morning
        const told = bool(p, 'story');
        const now = told ? telling.at(frame, dt) : null;
        const song = now?.song ?? null;
        const cover = now ? smooth01(now.sofar / 0.86) * 0.7 + 0.3 * Math.min(1, now.sofar / 0.86) : 0;
        const dawn = now ? smooth01((now.sofar - 0.86) / 0.14) : 0;
        const way = song ? journey.at(song, a.time) : journey.now;
        if (told !== toldWas) {
          // the story's part of the shaders is only compiled in with the switch on, so off is the scene as it was
          toldWas = told;
          for (const m of mats) {
            if (m === houseMat || m === skyMat) continue;
            if (told) m.defines = { ...m.defines, STORY: 1 };
            else delete m.defines?.STORY;
            m.needsUpdate = true;
          }
          ground.geometry = told ? deepGeo : flatGeo;
        }
        if (song && ending.of !== song) {
          ending.of = song;
          ending.from = lastTake(song, SETUPS);
          // the footprints start a little way ahead of where the last shot begins
          ending.prints = journey.at(song, ending.from)[0] * num(p, 'walk', 1) + 5;
          journey.at(song, a.time);
        }
        world.uCover.value = cover;
        world.uDawn.value = dawn;
        world.uPrints.value = song ? ending.prints : 1e5;
        houses.visible = told && !woods;
        if (told) {
          // the lights go out house by house from late evening on; one is up before the sun
          houseMat.uniforms.uLate.value = mix(0.3, 1, smooth01(((now?.sofar ?? 0) - 0.12) / 0.66));
          houseMat.uniforms.uWake.value = smooth01((dawn - 0.45) / 0.1);
        }

        // weather: the quiet is still air, a build picks up the wind, the drop gusts, a break hangs
        const breakdown = f.section === 'break' ? 1 : 0;
        const still = Math.max(breakdown * (1 - I), 1 - THREE.MathUtils.smoothstep(I, 0.08, 0.3)) * (1 - T);
        const windK = num(p, 'wind', 1);
        const windTarget = f.windX * windK * (0.15 + 1.4 * f.gust * (1 - still) + 3.5 * T * T + 4.0 * drop.env);
        windV = approach(windV, windTarget, 1.6, dt);
        fallV = approach(fallV, (0.35 + 0.6 * I) * (1 - 0.65 * still * breakdown) + 1.2 * drop.env, 1.5, dt);
        drift.x += windV * dt;
        drift.y += fallV * dt;
        flutter += dt * (0.5 + 0.8 * I + 1.2 * T);
        walkV = approach(walkV, num(p, 'walk', 1) * (0.35 + 1.1 * I + 0.8 * drop.env) * (a.playing ? 1 : 0.3), 0.8, dt);
        walk += walkV * dt;
        if (song) {
          walk = way[0] * num(p, 'walk', 1);
          drift.x = way[1] * windK;
          drift.y = way[2];
          flutter = way[3];
        }
        drift.z = walk;
        const su = snowMat.uniforms;
        su.uFlutter.value = flutter;
        dens = approach(dens, Math.min(1, num(p, 'snow', 1) * (0.18 + 0.7 * I + 0.25 * T + 0.5 * drop.env)), 1.2, dt);
        const rung = quality.current();
        su.uDensity.value = dens * (rung.sceneScale < 0.7 ? 0.6 : 1) * (1 - 0.985 * smooth01((dawn - 0.1) / 0.75)); // (by morning it has all but stopped)
        su.uSizeK.value = num(p, 'flake', 1) * (1.25 - 0.35 * I);
        su.uPointK.value = frame.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
        su.uFocus.value = 3 + 4 * I;
        su.uAper.value = 0.06 * num(p, 'focus', 1) * (frame.height / 720);

        // lamps come on one per beat down the street; the drop flares them all
        const want = 14 + 110 * THREE.MathUtils.smoothstep(I, 0.2, 0.7);
        if (a.beat && reach < want) reach = Math.min(want, Math.ceil((reach + 0.01) / (LAMP_SP / 2)) * (LAMP_SP / 2) + 0.5);
        if (reach > want + 8) reach = approach(reach, want, 0.15, dt);
        if (drop.since === 0) reach = 200;
        if (song) reach = way[4];
        flare = Math.max(flare * Math.exp(-dt * 1.2), drop.since < 0.05 ? 1.2 : 0, a.kick * 0.12 * I);
        // fog thickens with the snow, white-out on the drop
        fog = approach(fog, (0.022 + 0.03 * dens + 0.12 * drop.env * drop.env) * num(p, 'fog', 1), 2, dt);

        // the camera walks, with a little sway
        camera.position.set(0.25 * Math.sin(walk * 0.05), 1.6 + 0.02 * Math.sin(walk * 1.7), 0);
        camera.rotation.set(-0.035 + 0.008 * Math.sin(flutter * 0.4) + 0.03 * T, 0.03 * Math.sin(walk * 0.03) + 0.01 * Math.sin(flutter * 0.3), 0.004 * Math.sin(flutter * 0.25));
        const was = directed;
        directed = bool(p, 'shots');
        const view = skyMat.uniforms.uView.value as THREE.Vector3;
        if (directed) {
          // carried on the walk: its sway stays, smaller on a long lens
          let c: Pose<Cam> = shots.at(frame).pose;
          if (song && a.time >= ending.from - 1e-3) {
            // the last shot of the song is always the same one: the road in the morning
            const u = smooth01((a.time - ending.from) / Math.max(1, song.duration - ending.from));
            const { from, to } = FAREWELL;
            c = { x: mix(from.x, to.x, u), y: mix(from.y, to.y, u), yaw: mix(from.yaw, to.yaw, u), pitch: mix(from.pitch, to.pitch, u), fov: mix(from.fov, to.fov, u), roll: 0 };
          }
          const steady = Math.min(1, c.fov / 50);
          camera.position.set(camera.position.x * steady + c.x, c.y + (camera.position.y - 1.6) * steady, 0);
          camera.rotation.set(c.pitch + 0.008 * steady * Math.sin(flutter * 0.4), c.yaw + 0.01 * steady * Math.sin(flutter * 0.3), c.roll, 'YXZ');
          const wide = frame.aspect < 1 ? Math.min(1.4, Math.pow(frame.aspect, -0.55)) : 1;
          const tan = Math.tan((c.fov * Math.PI) / 360) * wide;
          camera.fov = (Math.atan(tan) * 360) / Math.PI;
          camera.aspect = frame.aspect;
          camera.updateProjectionMatrix();
          su.uPointK.value = frame.height / (2 * tan);
          // the sky is a picture hung at the end of the road: slide it to where that is from here
          const z = tan / Math.tan((52 * Math.PI) / 360);
          const vx = 0.5 + Math.tan(camera.rotation.y) / (2 * tan * frame.aspect);
          const vy = 0.5 - Math.tan(camera.rotation.x) / (2 * tan);
          view.set(0.5 - vx * z, 0.53 - vy * z, z);
        } else view.set(0, 0, 1);
        if (!directed && (was || Math.abs(camera.aspect - frame.aspect) > 1e-4)) {
          camera.aspect = frame.aspect;
          // upright phones: a wider field so the road and lamps still fit
          camera.fov = frame.aspect < 1 ? 68 : 52;
          camera.updateProjectionMatrix();
        }

        // colours (display values straight through)
        const morning = (u: THREE.IUniform, c: THREE.Color, k = 1) => {
          const v = u.value as THREE.Vector3;
          v.set(mix(v.x, c.r * k, dawn), mix(v.y, c.g * k, dawn), mix(v.z, c.b * k, dawn));
        };
        const lampK = num(p, 'lamps', 1);
        for (const m of mats) {
          syncMaterial(m, frame, params);
          const u = m.uniforms;
          if (!u.uWalk) continue;
          u.uWalk.value = walk;
          u.uLampReach.value = reach;
          u.uLampK.value = lampK * (0.85 + 0.25 * I);
          u.uLampsOn.value = woods ? 0 : 1;
          u.uFogK.value = fog;
          u.uFlare.value = flare;
          setV(u.cLamp, pal.accent, 1);
          tc.copy(pal.muted).lerp(pal.fg, 0.08 + 0.35 * drop.env);
          setV(u.cFog, tc);
          tc.copy(pal.bg).lerp(pal.accent2, woods ? 0.45 : 0.25).lerp(pal.muted, 0.3);
          setV(u.cSky, tc, woods ? 1.6 : 1.1);
          setV(u.cSnow, pal.fg);
          setV(u.cCold, pal.accent2);
          tc.copy(pal.bg).multiplyScalar(0.45);
          setV(u.cWood, tc);
          if (dawn > 0) {
            // first light: the air and the snow lift from night to a cold blue, warm where the sun will be
            tc.copy(pal.muted).lerp(pal.accent2, 0.62).lerp(pal.fg, 0.24);
            morning(u.cFog, tc);
            tc.copy(pal.accent2).lerp(pal.fg, 0.45);
            morning(u.cSky, tc, woods ? 1.15 : 1.75);
            tc.copy(pal.bg).lerp(pal.muted, 0.7);
            morning(u.cWood, tc, 0.75);
            u.uFogK.value = fog * (1 - 0.35 * dawn);
            u.uLampK.value *= 1 - 0.75 * dawn;
            // the lamps go out, the far ones first
            u.uLampReach.value = reach * (1 - smooth01((dawn - 0.35) / 0.5)) + 4 * (1 - smooth01((dawn - 0.9) / 0.1)) - 3;
          }
          setV(u.cMorning, pal.accent, woods ? 0.7 : 1);
        }
        const sk = skyMat.uniforms;
        sk.uMelt.value = directed ? 1 : 0;
        tc.copy(pal.muted).lerp(pal.fg, 0.08 + 0.35 * drop.env);
        setV(sk.cMist, tc);
        // looking up into it, the white-out has to reach the sky too
        if (directed) setV(sk.cTop, tc.lerp(pal.bg, 1 - 0.55 * drop.env));
        else setV(sk.cTop, pal.bg);
        tc.copy(pal.muted).lerp(pal.fg, 0.1 * drop.env);
        setV(sk.cHor, tc);
        tc.copy(woods ? pal.accent2 : pal.accent).lerp(pal.muted, 0.4);
        setV(sk.cGlow, tc);
        if (dawn > 0) {
          tc.copy(pal.muted).lerp(pal.accent2, 0.62).lerp(pal.fg, 0.24);
          morning(sk.cMist, tc);
          tc.copy(pal.accent2).lerp(pal.bg, 0.3);
          morning(sk.cTop, tc);
          tc.copy(pal.accent2).lerp(pal.accent, 0.5).lerp(pal.fg, 0.2);
          morning(sk.cHor, tc);
          morning(sk.cGlow, pal.accent, woods ? 0.55 : 1);
        }
        sk.uWoods.value = woods ? 1 : 0;
        sk.uGlowK.value = woods ? 0.8 : 0.35 + 0.3 * flare;
        if (dawn > 0) sk.uGlowK.value = mix(sk.uGlowK.value, 0.62, dawn);
        sk.uHaze.value = dens;
        groundMat.uniforms.uSparkle.value = a.hat;
        groundMat.uniforms.uWoods.value = woods ? 1 : 0;
        coneMat.uniforms.uSnowAmt.value = dens;

        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
      },
      dispose() {
        cardTex.dispose();
        quad.dispose();
        flatGeo.dispose();
        deepGeo.dispose();
        for (const m of mats) m.dispose();
        scene.traverse((o) => (o as THREE.Mesh).geometry?.dispose?.());
      },
    };
  },
};
