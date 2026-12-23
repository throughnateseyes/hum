import * as THREE from 'three';
import { defineThreeScene } from '../../core/sceneHelpers';
import { bool, num } from '../../core/uniforms';
import type { ParamDef, TrackAnalysis } from '../../core/types';
import { BACKDROP_VERT, approach, beatsPerSecond, isLightPalette, makeBackdrop, makeMaterial, Spring, stepDt, syncMaterial } from '../three/common';
import { Coverage, type Setup } from '../three/coverage';
import { Story, storyAt, type StoryNow } from '../three/story';

/*
 * Orrery: something vast turns in the sky, and it is looking at you. The feeling is sacred awe, the
 * "be not afraid" kind: being seen by a thing far too big to understand, dread and love at once, the
 * swell in a song that is too big for your chest.
 *
 * The picture:
 * - A backdrop quad paints a bright, overexposed sky of layered `tfbm` clouds lit from the shared
 *   `feel.light`, with rays pouring from behind the object, and the burst ring of light on a drop.
 * - Five armillary bands (lathed rounded-rectangle profiles, matte rose-gold) turn like clockwork,
 *   each on its own tempo-locked clock (one turn per bar, per two bars, per phrase…). Kicks tick
 *   them forward like an escapement, bass adds a slow precession wobble.
 * - Every band is studded with small eyes in metal bezels (one instanced quad per eye, shaded as a
 *   dome with an iris that can look anywhere). Hats, snares and kicks each send a blink rippling
 *   round their own band, starting at the point nearest you.
 * - At the heart one great eye, half wrapped in torn paper lids. The low end dilates its pupil, the
 *   mids shimmer its iris fibres, its gaze drifts, and at each phrase it looks straight at you.
 * - A front quad lays the cloud sea over the bottom of the frame (calm, for the lyrics), a few veils
 *   of cloud across the object when it is quiet, and a rock ledge with one tiny, still witness.
 *
 * The arc: quiet = rings nearly still and sunk in cloud, the eyes asleep, the great eye half-lidded.
 * Chorus = everything turning, the cloud parted, light pouring. Tension swings the rings into one
 * plane like a halo, spinning faster, every small eye turning to the centre, the clouds darkening
 * and drawing in. The drop opens the great eye wide, throws the rings onto wild new axes and bursts
 * a ring of light through the cloud; the release keeps the glow while they spin down.
 *
 * The Story setting: it wakes, once, across the song. Before dawn the bands lie folded flat as a plate round a
 * shut eye, tarnished, half sunk in dark cloud. Band by band, from the innermost out, they lift out of the
 * fold and their eyes open while day comes; the great eye opens on the drops, and at the peak everything is
 * awake, polished and in full light. Then the eyes shut again from the outside in, the bands close into one
 * ring, and it draws away into an evening sky until it is a small sun over the witness.
 *
 * Palette roles: bg = bright cloud white (and the paper, the sclera), muted = cloud shadow and rock,
 * fg = the dark of pupils and the figure, accent = rose-gold metal, accent2 = iris blue.
 * Dark palettes work too: the clouds are then lit by the accent, like a gilded night.
 *
 * Nothing multiplies time by an audio level: every turn, shimmer and drift is integrated in update().
 */

const MAX_RINGS = 5;
const RING_R = [1.52, 1.29, 1.07, 0.87, 0.69]; // band centre radius
const BAND_W = 0.085; // radial thickness
const BAND_HH = 0.118; // half height (along the ring's axis)
const EYE_R = 0.108; // eye + bezel radius
const EYE_GAP = 0.25; // spacing round a band
const GREAT_R = 0.5;
const SPIN_BARS = [4, 2, 8, 1, 16]; // bars per turn of a band about its own axis (the eyes travel)
const TUMBLE_BARS = [16, 8, 32, 6, 12]; // bars per turn about a diameter
const R_EXT = 1.66; // object extent incl. eyes

/*
 * The camera setups of the directed camera (three/coverage.ts). The object is real 3D; the witness's
 * ledge and the sea are one painted layer in front of it and the sky one behind, so a setup places all
 * three: it frames the object, says where the witness's feet stand and how large they are, and how
 * far the sky has turned. Moving each by its own amount is what gives the shots their depth.
 */
type Cam =
  | 'near' // how far away the object is, against the plain framing (1); smaller is closer
  | 'fov' // the lens: long is flat and calm, wide is close and towering
  | 'el' // the camera's height on its orbit (radians, below 0 looks up)
  | 'az'
  | 'roll'
  | 'ox' // where the object's centre sits: x as a share of the frame's width, y of its height
  | 'oy'
  | 'fx' // where the witness stands on screen, the same way
  | 'fy'
  | 'fs' // how large the witness, the ledge and the sea are, against the plain framing
  | 'sky' // how far up the sky the camera has turned
  | 'sink'; // how much the object still sinks into the sea in the quiet

const SETUPS: Setup<Cam>[] = [
  {
    // the whole thing over the sea, the witness small beside it
    id: 'vigil',
    size: 2,
    serves: { drift: 3, reveal: 3, aftermath: 3, hush: 2, glow: 2 },
    from: { near: 1.12, fov: 32, el: 0, az: 0, roll: 0, ox: -0.05, oy: 0.06, fx: 0.24, fy: -0.2, fs: 1, sky: 0, sink: 1 },
    to: { near: 0.94, ox: -0.02, fx: 0.27, fy: -0.21, fs: 1.1 },
  },
  {
    // beside the witness: their back to us, what they are looking at too big for the frame
    id: 'witness',
    size: 3,
    serves: { ache: 3, hush: 3, drift: 2, float: 2, aftermath: 2, reveal: 1, glow: 1 },
    from: { near: 0.66, fov: 32, el: -0.12, az: 0.1, roll: 0, ox: 0.13, oy: 0.2, fx: -0.27, fy: -0.36, fs: 6.4, sky: 0.12, sink: 0 },
    to: { near: 0.6, ox: 0.1, fx: -0.22, fs: 7.2 },
  },
  {
    // the slow walk into the great eye; the sea and the witness fall away under the frame
    id: 'eye',
    size: 5,
    move: 'creep',
    serves: { held: 3, lift: 3, ache: 2 },
    from: { near: 0.86, fov: 32, el: 0, az: 0, roll: 0, ox: 0, oy: 0.05, fx: 0.27, fy: -0.26, fs: 1.3, sky: 0.02, sink: 1 },
    to: { near: 0.24, oy: 0, fx: 0.75, fy: -1.15, fs: 4, sky: 0.1, sink: 0 },
  },
  {
    // the drop: the smallest the witness ever is, under the largest thing there is
    id: 'colossus',
    size: 1,
    move: 'settle',
    serves: { release: 3, glow: 2, fury: 1, aftermath: 1 },
    from: { near: 0.5, fov: 50, el: -0.2, az: 0, roll: 0, ox: 0, oy: 0.2, fx: 0.3, fy: -0.37, fs: 0.75, sky: 0.14, sink: 0 },
    to: { near: 0.68, oy: 0.17, fx: 0.27, fy: -0.335, fs: 0.5 },
  },
  {
    // underneath, the bands turning overhead
    id: 'under',
    size: 3,
    serves: { fury: 3, rush: 3, glow: 2, float: 2, release: 1 },
    from: { near: 0.6, fov: 74, el: -0.95, az: -0.25, roll: -0.1, ox: 0.04, oy: 0.1, fx: 0, fy: -2.5, fs: 2, sky: 0.45, sink: 0 },
    to: { near: 0.52, az: 0.25, roll: 0.08, ox: -0.04 },
  },
  {
    // along the bands, one small eye after another
    id: 'bands',
    size: 5,
    serves: { fury: 3, float: 3, rush: 2, glow: 1 },
    from: { near: 0.34, fov: 40, el: 0.14, az: 0.5, roll: 0.16, ox: -0.46, oy: -0.3, fx: 0, fy: -2.5, fs: 3, sky: 0.2, sink: 0 },
    to: { ox: -0.3, oy: -0.42, az: 0.75 },
  },
];
/** how far the witness's feet are above the sea's edge in the plain framing (share of the height) */
const LEDGE_UP = 0.075;

const params: ParamDef[] = [
  { id: 'size', label: 'Size', group: 'Shape', type: 'number', min: 0.7, max: 1.2, step: 0.01, default: 1 },
  { id: 'rings', label: 'Rings', group: 'Shape', type: 'number', min: 3, max: 5, step: 1, default: 5 },
  { id: 'shots', label: 'Directed camera', group: 'Motion', type: 'bool', default: false, hint: 'Cuts between camera angles with the song: beside the witness in the verse, into the eye through a build, a huge wide on the drop' },
  { id: 'story', label: 'Story', group: 'Motion', type: 'bool', default: false, hint: 'It wakes once across the song: folded and shut before dawn, a ring of eyes opening at a time, all awake at the peak, then it closes and withdraws' },
  { id: 'turn', label: 'Turn speed', group: 'Motion', type: 'number', min: 0.25, max: 2, step: 0.01, default: 1, hint: 'Multiplies every band clock (they stay locked to the tempo)' },
  { id: 'tick', label: 'Kick tick', group: 'Reactivity', type: 'number', min: 0, max: 1, step: 0.01, default: 0.6, hint: 'Each kick ticks the bands forward like an escapement' },
  { id: 'blink', label: 'Blink ripples', group: 'Reactivity', type: 'number', min: 0, max: 1, step: 0.01, default: 0.8, hint: 'Hats, snares and kicks ripple blinks round their own band' },
  { id: 'halo', label: 'Build halo', group: 'Reactivity', type: 'number', min: 0, max: 1, step: 0.01, default: 0.85, hint: 'Tension swings the bands into one plane and turns every eye to the centre' },
  { id: 'burst', label: 'Drop burst', group: 'Reactivity', type: 'number', min: 0, max: 1, step: 0.01, default: 0.8, hint: 'The drop flings the bands onto new axes and bursts light through the cloud' },
  { id: 'cloud', label: 'Cloud', group: 'Color', type: 'number', min: 0, max: 1, step: 0.01, default: 0.55 },
  { id: 'glow', label: 'Light rays', group: 'Color', type: 'number', min: 0, max: 1, step: 0.01, default: 0.6 },
  { id: 'sheen', label: 'Metal sheen', group: 'Color', type: 'number', min: 0, max: 1, step: 0.01, default: 0.45, hint: 'Matte rose-gold → polished' },
];

/* shared metal + haze shading for the bands and the bezels / lids of the small eyes */
const GLSL_METAL = /* glsl */ `
uniform vec3 uMetal, uMetalShade, uMetalHi, uSkyCol, uGroundCol, uHazeCol, uKey;
uniform float uHaze, uSheen, uSeaY;
vec3 orMetal(vec3 n, vec3 wp, float ao) {
  vec3 V = normalize(cameraPosition - wp);
  float w = 0.65;
  float diff = clamp((dot(n, uKey) + w) / (1.0 + w), 0.0, 1.0);
  diff = diff * diff * (3.0 - 2.0 * diff);
  vec3 col = mix(uMetalShade, uMetal, diff);
  col *= mix(0.86, 1.04, 0.5 + 0.5 * n.y);
  // satin metal: tinted reflection of a bright sky over a darker cloud floor
  vec3 R = reflect(-V, n);
  vec3 env = mix(uGroundCol, uSkyCol, smoothstep(-0.35, 0.55, R.y));
  col = mix(col, uMetal * env * 1.25, 0.18 + 0.3 * uSheen);
  vec3 H = normalize(uKey + V);
  float nh = max(dot(n, H), 0.0);
  col += uMetalHi * (pow(nh, 18.0) * (0.12 + 0.35 * uSheen) + pow(nh, 160.0) * uSheen * 0.9);
  col *= ao;
  float fres = pow(1.0 - max(dot(n, V), 0.0), 3.0);
  col = mix(col, uSkyCol, fres * 0.45); // overexposed rim from the white world
  return col;
}
vec3 orHaze(vec3 col, vec3 wp) {
  float h = uHaze + (1.0 - uHaze) * 0.85 * smoothstep(uSeaY + 0.15, uSeaY - 0.55, wp.y);
  return mix(col, uHazeCol, clamp(h, 0.0, 1.0));
}
`;

const RING_VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vW;
varying vec3 vL;
void main() {
  vL = position;
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const RING_FRAG = /* glsl */ `
${GLSL_METAL}
uniform float uR;
varying vec3 vN;
varying vec3 vW;
varying vec3 vL;
void main() {
  vec3 n = normalize(vN);
  float rr = length(vL.xz);
  float yy = vL.y / ${BAND_HH.toFixed(4)};
  // engraved grooves along the outer face, graduation ticks on the flat faces
  float outer = smoothstep(uR + ${(BAND_W * 0.3).toFixed(4)}, uR + ${(BAND_W * 0.46).toFixed(4)}, rr);
  float gy = abs(abs(yy) - 0.9);
  float groove = outer * (1.0 - smoothstep(0.0, fwidth(yy) * 1.2 + 0.035, gy));
  float side = smoothstep(0.9, 0.99, abs(yy)) * (1.0 - outer);
  float ang = atan(vL.z, vL.x);
  float tk = abs(fract(ang * 72.0 / TAU) - 0.5);
  float tw = fwidth(ang * 72.0 / TAU) + 0.04;
  float major = step(0.5, fract(ang * 8.0 / TAU + 0.02)) ;
  float tick = side * (1.0 - smoothstep(0.5 - tw * (1.0 + major), 0.5 - tw * 0.3, tk)) * smoothstep(uR + 0.02, uR - 0.012, rr);
  float ao = 1.0 - groove * 0.4 - tick * 0.3;
  vec3 col = orMetal(n, vW, ao);
  col = orHaze(col, vW);
  col += (hash21(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`;

const EYE_VERT = /* glsl */ `
attribute vec4 aEye; // ring, angle, seed, tint
uniform mat4 uRingM[${MAX_RINGS}];
uniform float uRipT[${MAX_RINGS}];
uniform float uRipA[${MAX_RINGS}];
uniform float uRings, uInward, uBlinkAmt, uIdleT, uSmallOpen;
uniform vec3 uCenter;
#ifdef STORY
uniform float uAwake[${MAX_RINGS}];
#endif
varying vec2 vQ;
varying vec3 vN;
varying vec3 vT;
varying vec3 vB;
varying vec3 vW;
varying vec3 vG;
varying float vBlink;
varying float vTint;
void main() {
  int ri = int(aEye.x + 0.5);
  if (aEye.x > uRings - 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  mat4 M = uRingM[ri];
  float R = 0.0;
  ${RING_R.map((r, i) => `if (ri == ${i}) R = ${r.toFixed(4)};`).join('\n  ')}
  float a = aEye.y;
  vec3 rad = vec3(cos(a), 0.0, sin(a));
  vec3 tan = vec3(sin(a), 0.0, -cos(a)); // so the quad faces outward
  vec3 ax = vec3(0.0, 1.0, 0.0);
  vec3 c = rad * (R + ${(BAND_W * 0.5 + 0.004).toFixed(4)});
  vec3 lp = c + (tan * position.x + ax * position.y) * ${(EYE_R * 2).toFixed(4)};
  vec4 w = M * vec4(lp, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(M) * rad);
  vT = normalize(mat3(M) * tan);
  vB = normalize(mat3(M) * ax);
  vQ = position.xy * 2.0;
  vec3 wc = (M * vec4(c, 1.0)).xyz;
  vec3 toCam = normalize(cameraPosition - wc);
  vec3 toC = normalize(uCenter - wc);
  vec3 g = normalize(mix(mix(vN, toCam, 0.65), toC, uInward));
  // keep at least part of the iris on the visible dome
  g = normalize(g + vN * max(0.0, 0.45 - dot(g, vN)));
  vG = g;
  // blink: a ripple round the band from the start point, plus slow idle blinks
  float d = abs(mod(a - uRipA[ri] + PI, TAU) - PI);
  float tt = uRipT[ri] - d / 8.0;
  float rip = exp(-pow((tt - 0.08) / 0.06, 2.0));
  float P = 3.0 + aEye.z * 6.0;
  float ph = fract(uIdleT / P + aEye.z * 7.31);
  float idle = exp(-pow((ph - 0.5) / 0.018, 2.0));
  vBlink = clamp(max(rip * uBlinkAmt, idle), 0.0, 1.0);
  #ifdef STORY
  // a band's eyes open one here, one there
  vBlink = 1.0 - (1.0 - vBlink) * smoothstep(aEye.z * 0.6, aEye.z * 0.6 + 0.4, uAwake[ri]);
  #endif
  vTint = aEye.w;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const EYE_FRAG = /* glsl */ `
${GLSL_METAL}
uniform vec3 uSclera, uIrisA, uIrisB, uPupilCol;
uniform float uSmallOpen;
varying vec2 vQ;
varying vec3 vN;
varying vec3 vT;
varying vec3 vB;
varying vec3 vW;
varying vec3 vG;
varying float vBlink;
varying float vTint;
void main() {
  vec2 q = vQ;
  float r = length(q);
  if (r > 1.0) discard;
  vec3 N = normalize(vN);
  vec3 T = normalize(vT);
  vec3 B = normalize(vB);
  float px = fwidth(r) * 1.5;
  float er = 0.74;
  vec3 col;
  if (r > er) {
    // bezel: a rounded metal collar, a dark seat where it meets the eye
    float s = (r - er) / (1.0 - er);
    vec3 n = normalize(N + (T * q.x + B * q.y) / max(r, 1e-3) * (s - 0.45) * 1.6);
    col = orMetal(n, vW, mix(0.55, 1.0, smoothstep(0.0, 0.3, s)));
  } else {
    vec2 e = q / er;
    float e2 = min(dot(e, e), 1.0);
    vec3 n = normalize(N * sqrt(1.0 - e2) + T * e.x + B * e.y);
    vec3 V = normalize(cameraPosition - vW);
    // eyeball
    float c = dot(n, normalize(vG));
    float irisM = smoothstep(0.80, 0.80 + 0.04, c);
    float pupM = smoothstep(0.955, 0.965, c);
    vec3 iris = mix(uIrisA, uIrisB, vTint);
    iris = mix(iris * 0.45, iris, smoothstep(0.80, 0.9, c));
    vec3 eye = mix(uSclera * mix(0.78, 1.0, 0.5 + 0.5 * dot(n, uKey)), iris, irisM);
    eye = mix(eye, uPupilCol, pupM);
    float sp = pow(max(dot(reflect(-V, n), uKey), 0.0), 60.0);
    eye += uSclera * sp * 0.8;
    // metal lids close along the band's axis
    float open = uSmallOpen * (1.0 - vBlink);
    float edge = open * sqrt(max(1.0 - e.x * e.x, 0.0));
    float lid = smoothstep(edge - px * 2.0, edge + px * 2.0, abs(e.y));
    vec3 ln = normalize(N * 0.7 + B * sign(e.y) * 0.5 + T * e.x * 0.4);
    vec3 lc = orMetal(ln, vW, 0.92 - 0.35 * (1.0 - smoothstep(0.0, 0.25, abs(abs(e.y) - edge))));
    col = mix(eye * (1.0 - 0.35 * exp(-abs(abs(e.y) - edge) * 14.0)), lc, lid);
  }
  col = orHaze(col, vW);
  gl_FragColor = vec4(col, 1.0);
}
`;

const GREAT_VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vO;
varying vec3 vW;
void main() {
  vO = normalize(position);
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const GREAT_FRAG = /* glsl */ `
${GLSL_METAL}
uniform vec3 uGaze, uSclera, uIrisA, uIrisB, uPupilCol, uPaper, uPaperShade;
uniform float uOpen, uPupil, uShim, uLowOpen;
varying vec3 vN;
varying vec3 vO;
varying vec3 vW;
void main() {
  vec3 n = normalize(vN);
  vec3 o = normalize(vO);
  vec3 V = normalize(cameraPosition - vW);
  vec3 g = normalize(uGaze);
  float diff = clamp((dot(n, uKey) + 0.6) / 1.6, 0.0, 1.0);

  // eyeball
  float c = dot(n, g);
  vec3 qv = n - g * c;
  float r = length(qv) * step(0.0, c) + step(c, 0.0) * 2.0;
  vec3 t1 = normalize(cross(g, vec3(0.0, 1.0, 0.0)) + vec3(1e-4, 0.0, 0.0));
  vec3 t2 = cross(g, t1);
  vec2 dir = vec2(dot(qv, t1), dot(qv, t2)) / max(r, 1e-4);
  float IR = 0.42;
  float aa = fwidth(r) * 1.5;
  float fib = tnoise(dir * 18.0 + vec2(r * 3.0 - uShim * 0.4, uShim * 0.15));
  float fib2 = tnoise(dir * 41.0 + vec2(r * 6.0, uShim * 0.3));
  float rn = r / IR;
  vec3 iris = mix(uIrisB, uIrisA, smoothstep(0.25, 0.95, rn));
  iris *= 0.72 + 0.5 * fib + 0.22 * fib2;
  // collarette and a dark limbal ring
  iris = mix(iris, mix(uIrisA, uMetal, 0.35) * 1.15, exp(-pow((rn - uPupil / IR * 1.55) / 0.08, 2.0)) * 0.6);
  iris *= 1.0 - 0.75 * smoothstep(0.78, 1.0, rn);
  vec3 sclera = uSclera * mix(0.74, 1.02, diff);
  // faint warm veins toward the edges
  float vein = smoothstep(0.62, 0.9, tnoise(vec2(atan(o.x, o.z) * 9.0, o.y * 9.0))) * smoothstep(0.55, 1.4, r);
  sclera = mix(sclera, uMetal, vein * 0.12);
  vec3 col = mix(sclera, iris * mix(0.85, 1.05, diff), 1.0 - smoothstep(IR - aa, IR + aa, r));
  col = mix(col, uPupilCol, 1.0 - smoothstep(uPupil - aa, uPupil + aa, r));
  // wet cornea: a sharp window highlight and the sky across the top
  vec3 Rf = reflect(-V, n);
  col += uSclera * (pow(max(dot(Rf, uKey), 0.0), 220.0) * 1.4 + pow(max(dot(Rf, uKey), 0.0), 14.0) * 0.08);
  col = mix(col, uSkyCol, pow(1.0 - max(dot(n, V), 0.0), 3.0) * 0.2);

  // torn paper lids, fixed to the head while the eyeball turns under them
  float az = atan(o.x, o.z);
  float tearU = (tnoise(vec2(az * 2.6, 3.0)) - 0.5) * 0.2 + (tnoise(vec2(az * 13.0, 7.0)) - 0.5) * 0.07;
  float tearL = (tnoise(vec2(az * 2.4, 11.0)) - 0.5) * 0.18 + (tnoise(vec2(az * 12.0, 19.0)) - 0.5) * 0.06;
  float yU = mix(-0.04, 0.95, uOpen) + tearU;
  float yL = -mix(0.06, 0.82, uLowOpen) + tearL;
  float pa = fwidth(o.y) * 1.5;
  float up = smoothstep(yU - pa, yU + pa, o.y);
  float lo = 1.0 - smoothstep(yL - pa, yL + pa, o.y);
  // the paper casts a soft shadow onto the eye just under its torn edge
  float sh = exp(-max(yU - o.y, 0.0) / 0.07) * 0.45 + exp(-max(o.y - yL, 0.0) / 0.05) * 0.25;
  col *= 1.0 - sh;
  float crease = tfbm(vec2(az * 3.0, o.y * 5.0), 3);
  float fibre = tnoise(o.xy * 90.0 + o.z * 31.0);
  vec3 paper = mix(uPaperShade, uPaper, clamp(diff + crease * 0.25, 0.0, 1.0));
  paper *= 0.95 + 0.08 * fibre;
  float edgeU = exp(-max(o.y - yU, 0.0) / 0.012);
  float edgeL = exp(-max(yL - o.y, 0.0) / 0.012);
  paper = mix(paper, uPaper * 1.04, max(edgeU * up, edgeL * lo) * 0.5); // the torn fibres catch the light
  col = mix(col, paper, clamp(up + lo, 0.0, 1.0));
  col = orHaze(col, vW);
  col += (hash21(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`;

/* the sky behind everything */
const BG_FRAG = /* glsl */ `
uniform vec3 uSkyTop, uSkyLow, uCloudLit, uCloudShade, uGlow, uDark;
uniform vec2 uSun, uLdir, uPar;
uniform float uSkyUp;
uniform vec3 uObj; // object centre (aspect units) and radius
uniform float uCover, uDarkAmt, uRays, uBurstT, uBurstA, uRel, uOpenSky, uWind, uDraw, uT;
void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0) + vec2(0.0, uSkyUp);
  vec3 col = mix(uSkyLow, uSkyTop, smoothstep(-0.1, 0.55, p.y));
  float sd = length(p - uSun);
  col += uGlow * (exp(-sd * 1.6) * 0.3 + exp(-sd * 7.0) * 0.35);

  vec2 dp = p - uObj.xy;
  float dl = length(dp);
  vec2 dir = dp / max(dl, 1e-4);
  float R = uObj.z;
  // light pouring from behind the object
  float ray = tnoise(dir * 6.0 + vec2(uT * 0.02, 0.0)) * tnoise(dir * 13.0 - vec2(0.0, uT * 0.03));
  float rays = ray * ray * 3.0 * smoothstep(R * 0.2, R * 0.9, dl) * exp(-max(dl - R, 0.0) * 2.2);
  float halo = exp(-max(dl - R * 0.4, 0.0) * 3.0);
  float glowAmt = uRays + uRel * 0.6;
  col += uGlow * (rays * 0.55 + halo * 0.3) * glowAmt;

  // burst ring on the drop
  float br = R * 0.9 + uBurstT * 1.5;
  float bw = 0.03 + uBurstT * 0.12;
  float ring = exp(-pow((dl - br) / bw, 2.0)) * uBurstA;
  float inside = (1.0 - smoothstep(br - bw, br + bw, dl)) * uBurstA;

  // clouds: three layers, far to near, a little parallax each
  float clear = uOpenSky * exp(-pow(max(dl - R * 0.5, 0.0) / (R * 1.4), 2.0)) + inside * 0.7;
  vec2 toO = uObj.xy - p;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float sc = 1.5 + fi * 0.8;
    vec2 q = p * sc + vec2(uWind * (0.025 + 0.02 * fi), 0.0) + vec2(fi * 13.7, fi * 7.1) + uPar * (0.25 + 0.35 * fi);
    q += toO * uDraw * (0.4 + 0.3 * fi) * sc;
    float nz = tfbm(q, 5) * 0.5 + 0.5;
    float cov = uCover * 0.75 + 0.42 * smoothstep(0.1, -0.4, p.y) - clear * (1.0 - fi * 0.2) + uDraw * 0.25 + ring * 0.5;
    float d = smoothstep(1.0 - cov, 1.0 - cov + 0.13, nz);
    float n2 = tfbm(q + uLdir * 0.09, 4) * 0.5 + 0.5;
    float lit = clamp(0.5 + (nz - n2) * 7.0, 0.0, 1.0);
    // billows: brighter as you climb into the body of the cloud from its edge
    lit = mix(lit * 0.75, lit, smoothstep(1.0 - cov, 1.0 - cov + 0.3, nz));
    lit = mix(lit, 1.0, 0.25 * smoothstep(-0.3, 0.4, p.y));
    vec3 cc = mix(uCloudShade, uCloudLit, lit);
    // cloud edges near the object catch its light
    cc += uGlow * (1.0 - d) * 0.0 + uGlow * halo * glowAmt * 0.25 * lit;
    col = mix(col, cc, d * (0.6 + 0.18 * fi));
  }
  col += uGlow * ring * 1.6;
  col = mix(col, uDark, uDarkAmt * (0.5 + 0.5 * smoothstep(0.0, 0.8, dl)) * (1.0 - inside * 0.85));
  col += uGlow * ring * 0.8 * uDarkAmt;
  col += (hash21(gl_FragCoord.xy + fract(uT) * 100.0) - 0.5) / 160.0;
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

/* the cloud sea, the veils over the object, the ledge and the witness */
const FRONT_FRAG = /* glsl */ `
uniform vec3 uCloudLit, uCloudShade, uRock, uRockLit, uFigure, uDark, uGlow;
uniform vec2 uLdir, uLedge, uPar;
uniform vec3 uObj;
uniform vec3 uView; // the painted front layer on screen: p * z + xy is where a pixel falls in it
uniform float uSeaTop, uVeil, uWind, uDarkAmt, uArms, uFig, uT;
vec4 over(vec4 acc, vec3 c, float a) {
  return vec4(c * a + acc.rgb * (1.0 - a), a + acc.a * (1.0 - a));
}
float capsule(vec2 p, vec2 a, vec2 b, float r) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - r;
}
float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}
/** the witness seen from close by: a person from behind in a long coat, head back a little, the hem in the wind */
float person(vec2 f) {
  float low = max(0.62 - f.y, 0.0);
  vec2 b = f - vec2(low * low * (0.10 + 0.05 * sin(uWind * 2.3 + f.y * 5.0)), 0.0);
  // the coat: narrow at the neck, square at the shoulder, in at the waist, out at the hem
  float w = mix(0.128, 0.074, smoothstep(0.24, 0.55, b.y));
  w = mix(w, 0.112, smoothstep(0.55, 0.73, b.y));
  w = mix(w, 0.03, smoothstep(0.745, 0.83, b.y));
  float hem = 0.235 + 0.012 * sin(b.x * 38.0 + uWind * 1.7);
  float coat = max((abs(b.x) - w) * 0.85, max(b.y - 0.83, hem - b.y));
  float vent = max(abs(b.x - 0.01) - 0.05 * max(0.36 - b.y, 0.0), b.y - 0.36);
  float d = max(coat, -vent);
  vec2 h = f - vec2(-0.004, 0.9);
  d = smin(d, (length(h / vec2(0.05, 0.063)) - 1.0) * 0.05, 0.02);
  d = min(d, capsule(f, vec2(0.0, 0.79), vec2(-0.002, 0.86), 0.026));
  // arms: at the sides, thrown up on the drop
  vec2 eL = mix(vec2(-0.114, 0.6), vec2(-0.2, 0.86), uArms), eR = mix(vec2(0.117, 0.6), vec2(0.2, 0.86), uArms);
  vec2 hL = mix(vec2(-0.102, 0.46), vec2(-0.27, 1.06), uArms), hR = mix(vec2(0.108, 0.46), vec2(0.27, 1.06), uArms);
  d = smin(d, min(capsule(f, vec2(-0.086, 0.735), eL, 0.03), capsule(f, vec2(0.086, 0.735), eR, 0.03)), 0.025);
  d = min(d, min(capsule(f, eL, hL, 0.024), capsule(f, eR, hR, 0.024)));
  // legs and boots
  d = min(d, min(capsule(f, vec2(-0.04, 0.3), vec2(-0.046, 0.03), 0.028), capsule(f, vec2(0.04, 0.3), vec2(0.05, 0.03), 0.028)));
  d = min(d, min(capsule(f, vec2(-0.046, 0.018), vec2(-0.064, 0.016), 0.022), capsule(f, vec2(0.05, 0.018), vec2(0.07, 0.016), 0.022)));
  return d;
}
void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0) * uView.z + uView.xy;
  float px = uView.z / uResolution.y;
  vec4 acc = vec4(0.0);
  vec3 shade = mix(uCloudShade, uDark, uDarkAmt * 0.6);

  // veils drifting across the object when the song is quiet
  vec2 dp = p - uObj.xy;
  float vr = length(dp * vec2(0.8, 1.4)) / max(uObj.z, 0.05);
  float vmask = exp(-vr * vr * 0.7) * smoothstep(0.35, -0.2, dp.y / max(uObj.z, 0.05)) ;
  vec2 vq = p * vec2(1.4, 3.2) + vec2(uWind * 0.06, 0.0) + uPar * 1.2 + 31.0;
  float vn = tfbm(vq, 4) * 0.5 + 0.5;
  float va = smoothstep(0.42, 0.72, vn) * uVeil * vmask;
  acc = over(acc, mix(shade, uCloudLit, 0.75 + 0.25 * vn), va * 0.85);

  // the ledge: a crag poking out of the sea
  vec2 lp = p - uLedge;
  float s = uFig;
  float edgeN = (tnoise(vec2(lp.x * 140.0, 3.0)) - 0.5) * 0.006;
  float width = s * 1.1 + max(-lp.y, 0.0) * 0.42 + (tnoise(vec2(lp.y * 60.0, 9.0)) - 0.5) * 0.025;
  float rockD = max(max(lp.y - edgeN - s * 0.02 * sin(lp.x * 90.0), abs(lp.x + s * 0.5 + lp.y * 0.3) - width), -lp.y - 0.25);
  float ra = 1.0 - smoothstep(-px, px, rockD);
  float facet = tnoise(lp * vec2(50.0, 26.0)) + 0.5 * tnoise(lp * 120.0);
  float close = smoothstep(0.6, 0.3, uView.z); // the camera is standing by the witness
  // up close the crag has strata and grit
  facet += close * ((tnoise(vec2(lp.x * 90.0 + lp.y * 260.0, lp.y * 420.0 - lp.x * 60.0)) - 0.5) * 0.9 + (tnoise(lp * vec2(700.0, 1100.0)) - 0.5) * 0.6);
  float rlit = clamp(0.35 + dot(normalize(vec2(lp.x + s * 0.5, 0.25)), uLdir) * 0.5 + (facet - 0.75) * 0.6, 0.0, 1.0);
  vec3 rock = mix(uRock, uRockLit, rlit);
  rock = mix(rock, uCloudLit, smoothstep(-0.05, -0.16, lp.y) * 0.6); // aerial fade into the sea
  acc = over(acc, rock, ra);

  // the cloud sea
  float top = uSeaTop + tfbm(vec2(p.x * 1.3 + uWind * 0.04, 2.0) + uPar.x * 1.5, 4) * 0.05;
  vec2 sq = p * vec2(2.2, 4.5) + vec2(uWind * 0.05, 0.0) + uPar * 1.6;
  float bill = tfbm(sq, 5);
  float bill2 = tfbm(sq + uLdir * 0.12, 5);
  float sa = 1.0 - smoothstep(top - 0.06, top + 0.03 + bill * 0.04, p.y);
  float slit = clamp(0.6 + (bill - bill2) * 3.5 + 0.25 * smoothstep(top - 0.25, top, p.y), 0.0, 1.0);
  acc = over(acc, mix(shade, uCloudLit, slit), sa);

  // the witness: tiny, still, looking up
  vec2 f = lp / s;
  float d = length(f - vec2(0.0, 0.88)) - 0.11;              // head
  d = min(d, capsule(f, vec2(0.0, 0.42), vec2(0.0, 0.7), 0.11)); // body
  d = min(d, capsule(f, vec2(-0.05, 0.02), vec2(-0.04, 0.42), 0.055));
  d = min(d, capsule(f, vec2(0.05, 0.02), vec2(0.04, 0.42), 0.055));
  // a long coat flaring a little
  d = min(d, max(abs(f.x) - (0.1 + (0.62 - f.y) * 0.18), abs(f.y - 0.4) - 0.24));
  vec2 sh = vec2(0.0, 0.7);
  vec2 hL = mix(vec2(-0.14, 0.3), vec2(-0.42, 1.18), uArms);
  vec2 hR = mix(vec2(0.14, 0.3), vec2(0.42, 1.18), uArms);
  d = min(d, capsule(f, sh + vec2(-0.08, 0.0), hL, 0.045));
  d = min(d, capsule(f, sh + vec2(0.08, 0.0), hR, 0.045));
  if (close > 0.5) d = person(f);
  float fa = 1.0 - smoothstep(-px / s, px / s, d);
  // light comes round the edges of someone standing in front of it
  acc = over(acc, mix(uFigure, uRockLit, close * 0.4 * smoothstep(-0.022, 0.0, d)), fa);

  // one wisp in front of the rock's foot
  float wn = tfbm(p * vec2(3.0, 9.0) + vec2(uWind * 0.08, 5.0), 4) * 0.5 + 0.5;
  float wa = smoothstep(0.45, 0.75, wn) * smoothstep(-0.02, -0.07, lp.y) * (1.0 - smoothstep(top - 0.02, top + 0.06, p.y) * 0.0) * exp(-abs(lp.x) * 6.0);
  acc = over(acc, mix(shade, uCloudLit, 0.8), wa * 0.8);

  gl_FragColor = vec4(acc.a > 1e-4 ? acc.rgb / acc.a : vec3(0.0), acc.a);
}
`;

/** a small seeded generator so the layout is the same every time */
function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** a band: rounded-rectangle profile lathed round Y (axis = local Y, eyes on the outer face) */
function bandGeometry(R: number) {
  const pts: THREE.Vector2[] = [];
  const x0 = R - BAND_W / 2;
  const x1 = R + BAND_W / 2;
  const y0 = -BAND_HH;
  const y1 = BAND_HH;
  const rc = 0.018;
  const arc = (cx: number, cy: number, a0: number, a1: number) => {
    for (let i = 0; i <= 4; i++) {
      const a = a0 + ((a1 - a0) * i) / 4;
      pts.push(new THREE.Vector2(cx + Math.cos(a) * rc, cy + Math.sin(a) * rc));
    }
  };
  // clockwise in (x, y) so the lathe's normals face outward: bottom → outer → top → inner → bottom
  pts.push(new THREE.Vector2(R, y0));
  arc(x1 - rc, y0 + rc, -Math.PI / 2, 0);
  arc(x1 - rc, y1 - rc, 0, Math.PI / 2);
  arc(x0 + rc, y1 - rc, Math.PI / 2, Math.PI);
  arc(x0 + rc, y0 + rc, Math.PI, Math.PI * 1.5);
  pts.push(new THREE.Vector2(R, y0));
  return new THREE.LatheGeometry(pts, 200);
}

/* ───────── waking (the Story setting) ───────── */

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ease = THREE.MathUtils.smoothstep;
/** how far the song has come when each band starts to wake, outermost first in the list, last to wake */
const WAKES = [0.8, 0.52, 0.38, 0.24, 0.1];
/**
 * How far it has woken: a slow climb, and a stride at every strong drop. It is all the way there early in the
 * part the song was building to, even if strong drops are still to come.
 */
function comeOf(n: StoryNow): number {
  if (!n.turnsInAll) return 1 - (1 - n.rise) * Math.pow(0.7, n.turns);
  return Math.max(0.62 * n.rise + 0.38 * (n.turns / n.turnsInAll), ease(n.peak, 0, 0.25));
}
/** 0 a band folded away with its eyes shut, 1 awake. They shut again from the outside in */
const wakeOf = (i: number, come: number, fall: number) => ease(come, WAKES[i], WAKES[i] + 0.16) * (1 - ease(fall, 0.05 + i * 0.09, 0.22 + i * 0.09));
/** a steady 0..1 for a pair of numbers */
const dice = (a: number, b: number) => {
  const x = Math.sin(a * 127.1 + b * 311.7 + 74.7) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * How far the clockwork has turned by any moment of the song (in turns of a band that goes round once a beat
 * at full speed): the same speeds the live clocks run at, added up ahead from the analysis, so the bands stand
 * where they should wherever the song is picked up.
 */
interface Clockwork {
  wound: Float32Array;
  kicks: number[];
}
const works = new WeakMap<TrackAnalysis, Clockwork>();
const STEPS = 1024;
function clockwork(a: TrackAnalysis): Clockwork {
  let c = works.get(a);
  if (!c) {
    const wound = new Float32Array(STEPS + 1);
    const n = a.energyCurve.length;
    const step = (a.duration / STEPS) * (Math.max(50, a.bpm || 120) / 60);
    for (let i = 1; i <= STEPS; i++) {
      const e = n ? a.energyCurve[Math.min(n - 1, Math.floor(((i - 0.5) / STEPS) * n))] : 0.5;
      wound[i] = wound[i - 1] + step * (0.04 + 0.96 * Math.pow(clamp01(e), 1.4));
    }
    c = { wound, kicks: a.layers?.kick ?? [] };
    works.set(a, c);
  }
  return c;
}
function woundAt(c: Clockwork, a: TrackAnalysis, t: number, burst: number): number {
  const x = clamp01(t / Math.max(0.01, a.duration)) * STEPS;
  const i = Math.min(STEPS - 1, Math.floor(x));
  let w = c.wound[i] + (c.wound[i + 1] - c.wound[i]) * (x - i);
  const bps = Math.max(50, a.bpm || 120) / 60;
  for (const d of a.drops) {
    // winding up through the last seconds before a drop, thrown on by it
    w += bps * 1.2 * (6 / 2.6) * Math.pow(clamp01(1 - (d - t) / 6), 2.6);
    if (t > d) w += (bps * 3.5 * burst * (1 - Math.exp(-0.45 * (t - d)))) / 0.45;
  }
  return w;
}

/** where a band's axis points while `by` drops have gone by */
const axisX = (i: number, by: number) => (dice(i, by) * 2 - 1) * 1.5;
const axisZ = (i: number, by: number) => (dice(i + 9, by) * 2 - 1) * 1.3;
/** asleep: folded flat and standing on edge, a column of shut eyes down the front */
const PLATE = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.36, Math.PI / 2 - 0.1, 'YXZ'));
/** lined up under a build */
const LINED = new THREE.Quaternion().setFromEuler(new THREE.Euler(1.05, 0, 0));
const ACROSS = new THREE.Vector3(1, 0, 0);
/** at the end: one ring, face on */
const RING = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2 - 0.12, 0, 0));

/**
 * How the bands leave the fold and go back into it. A band only tumbles as far as it is awake, so `tumbled`
 * is added up ahead with that in it. There are two ways round between any two poses, and taking the shorter one
 * frame by frame would flip a half unfolded band over, so the way each band goes is settled once, from
 * how it stands halfway: `out` for leaving the fold, `back` for closing, `lined` for lining up before each drop.
 */
interface Folding {
  burst: number;
  turn: number;
  tumbled: Float32Array[];
  out: number[];
  back: number[];
  /** [drop][band] */
  lined: number[][];
}
const foldings = new WeakMap<TrackAnalysis, Folding>();
function foldingOf(a: TrackAnalysis, burst: number, turn: number): Folding {
  const had = foldings.get(a);
  if (had && had.burst === burst && had.turn === turn) return had;
  const c = clockwork(a);
  const fold: Folding = { burst, turn, tumbled: [], out: [], back: [], lined: a.drops.map(() => []) };
  const stories: StoryNow[] = [];
  const wound: number[] = [];
  for (let k = 0; k <= STEPS; k++) {
    const t = (k / STEPS) * a.duration;
    stories.push(storyAt(a, t));
    wound.push(woundAt(c, a, t, burst));
  }
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (let i = 0; i < MAX_RINGS; i++) {
    const roll = new Float32Array(STEPS + 1);
    let mid = -1;
    let shut = -1;
    for (let k = 1; k <= STEPS; k++) {
      const up = wakeOf(i, comeOf(stories[k]), stories[k].fall);
      roll[k] = roll[k - 1] + ((wound[k] - wound[k - 1]) * turn * up) / (4 * TUMBLE_BARS[i]);
      if (mid < 0 && up >= 0.5) mid = k;
      if (shut < 0 && mid >= 0 && stories[k].fall > 0 && up < 0.5) shut = k;
    }
    const pose = (k: number) => {
      const t = (k / STEPS) * a.duration;
      const by = a.drops.filter((d) => d <= t).length;
      return q.setFromEuler(e.set(axisX(i, by), 0, axisZ(i, by))).multiply(new THREE.Quaternion().setFromAxisAngle(ACROSS, tumbleAngle(i, roll[k])));
    };
    const side = (k: number, home: THREE.Quaternion) => (k >= 0 && pose(k).dot(home) < 0 ? -1 : 1);
    fold.tumbled.push(roll);
    fold.out.push(side(mid, PLATE));
    fold.back.push(side(shut, RING));
    a.drops.forEach((d, j) => {
      const k = Math.round(clamp01((d - 3) / a.duration) * STEPS);
      const { fall } = stories[k];
      const up = wakeOf(i, comeOf(stories[k]), fall);
      turnTo(pose(k), fall > 0 ? RING : PLATE, 1 - up * up * (3 - 2 * up), fall > 0 ? fold.back[i] : fold.out[i]);
      fold.lined[j].push(q.dot(LINED) < 0 ? -1 : 1);
    });
  }
  foldings.set(a, fold);
  return fold;
}
/** the tumble in radians, from turns wound */
const tumbleAngle = (i: number, turns: number) => (dice(i, 47) + turns * (i % 3 ? 1 : -1)) * Math.PI * 2;
/** turn q towards `to` by k, going the way round that `side` says even when it is the longer one */
function turnTo(q: THREE.Quaternion, to: THREE.Quaternion, k: number, side: number) {
  const cos = THREE.MathUtils.clamp(q.dot(to) * side, -1, 1);
  const angle = Math.acos(cos);
  const sin = Math.sin(angle);
  const far = sin < 1e-3 ? k : Math.sin(angle * k) / sin;
  const near = sin < 1e-3 ? 1 - k : Math.sin(angle * (1 - k)) / sin;
  q.set(q.x * near + to.x * far * side, q.y * near + to.y * far * side, q.z * near + to.z * far * side, q.w * near + to.w * far * side).normalize();
}
/** how many of a sorted list of times have gone by */
function countBefore(list: number[], t: number): number {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid] <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export const orrery = defineThreeScene({
  id: 'orrery',
  name: 'Orrery',
  description:
    'A colossal armillary of rose-gold rings studded with small eyes turns over a bright sea of cloud, a great paper-lidded eye at its heart and one tiny figure on a ledge below. The rings keep the tempo like clockwork and tick on the kick, blinks ripple round them on hats and snares, the great eye dilates with the bass; a build swings the rings into a halo and the drop throws them apart in a burst of light.',
  category: 'form',
  style: 'world',
  tags: ['cinematic', 'dreamy', 'spacious', 'euphoric', 'uplifting', 'ambient', 'experimental', 'psychedelic', 'calm', 'intense', 'slow'],
  light: true,
  params,
  modulations: [
    { source: 'energy', param: 'glow', amount: 0.2 },
    { source: 'air', param: 'blink', amount: 0.15 },
  ],
  build(init) {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, init.width / Math.max(1, init.height), 0.1, 80);
    const tanH = Math.tan(THREE.MathUtils.degToRad(16));

    /* uniforms shared by every metal surface (one object, assigned into each material) */
    const metalU = {
      uMetal: { value: new THREE.Color() },
      uMetalShade: { value: new THREE.Color() },
      uMetalHi: { value: new THREE.Color() },
      uSkyCol: { value: new THREE.Color() },
      uGroundCol: { value: new THREE.Color() },
      uHazeCol: { value: new THREE.Color() },
      uKey: { value: new THREE.Vector3(0, 1, 0) },
      uHaze: { value: 0 },
      uSheen: { value: 0.4 },
      uSeaY: { value: -2 },
    };
    const eyeCols = {
      uSclera: { value: new THREE.Color() },
      uIrisA: { value: new THREE.Color() },
      uIrisB: { value: new THREE.Color() },
      uPupilCol: { value: new THREE.Color() },
    };

    const group = new THREE.Group();
    scene.add(group);

    /* bands */
    const ringMats: THREE.ShaderMaterial[] = [];
    const rings: THREE.Mesh[] = [];
    for (let i = 0; i < MAX_RINGS; i++) {
      const m = makeMaterial({
        params,
        shared: init.shared,
        vertex: RING_VERT,
        fragment: RING_FRAG,
        extra: { ...metalU, uR: { value: RING_R[i] } },
      });
      const mesh = new THREE.Mesh(bandGeometry(RING_R[i]), m);
      mesh.frustumCulled = false;
      group.add(mesh);
      rings.push(mesh);
      ringMats.push(m);
    }

    /* small eyes: one instanced quad each */
    const rnd = mulberry(0x0e7e5);
    const eyeData: number[] = [];
    for (let i = 0; i < MAX_RINGS; i++) {
      const n = Math.round((Math.PI * 2 * RING_R[i]) / EYE_GAP);
      for (let k = 0; k < n; k++) {
        const t = rnd();
        eyeData.push(i, (k / n) * Math.PI * 2, rnd(), t * t);
      }
    }
    const eyeCount = eyeData.length / 4;
    const quad = new THREE.PlaneGeometry(1, 1);
    const eyeGeo = new THREE.InstancedBufferGeometry();
    eyeGeo.index = quad.index;
    eyeGeo.setAttribute('position', quad.getAttribute('position'));
    eyeGeo.setAttribute('aEye', new THREE.InstancedBufferAttribute(new Float32Array(eyeData), 4));
    eyeGeo.instanceCount = eyeCount;
    const ringM = Array.from({ length: MAX_RINGS }, () => new THREE.Matrix4());
    const ripT = new Array<number>(MAX_RINGS).fill(99);
    const ripA = new Array<number>(MAX_RINGS).fill(0);
    const ringWake = new Array<number>(MAX_RINGS).fill(1);
    const eyeMat = makeMaterial({
      params,
      shared: init.shared,
      vertex: EYE_VERT,
      fragment: EYE_FRAG,
      extra: {
        ...metalU,
        ...eyeCols,
        uRingM: { value: ringM },
        uRipT: { value: ripT },
        uRipA: { value: ripA },
        uRings: { value: 5 },
        uInward: { value: 0 },
        uBlinkAmt: { value: 0.8 },
        uIdleT: { value: 0 },
        uSmallOpen: { value: 0.5 },
        uCenter: { value: new THREE.Vector3() },
        uAwake: { value: ringWake },
      },
    });
    const eyes = new THREE.Mesh(eyeGeo, eyeMat);
    eyes.frustumCulled = false;
    scene.add(eyes);

    /* the great eye */
    const greatMat = makeMaterial({
      params,
      shared: init.shared,
      vertex: GREAT_VERT,
      fragment: GREAT_FRAG,
      extra: {
        ...metalU,
        ...eyeCols,
        uGaze: { value: new THREE.Vector3(0, 0, 1) },
        uPaper: { value: new THREE.Color() },
        uPaperShade: { value: new THREE.Color() },
        uOpen: { value: 0.3 },
        uLowOpen: { value: 0.3 },
        uPupil: { value: 0.15 },
        uShim: { value: 0 },
      },
    });
    const great = new THREE.Mesh(new THREE.SphereGeometry(GREAT_R, 96, 64), greatMat);
    group.add(great);

    /* sky and front */
    const bgMat = makeMaterial({
      params,
      shared: init.shared,
      vertex: BACKDROP_VERT,
      fragment: BG_FRAG,
      extra: {
        uSkyTop: { value: new THREE.Color() },
        uSkyLow: { value: new THREE.Color() },
        uCloudLit: { value: new THREE.Color() },
        uCloudShade: { value: new THREE.Color() },
        uGlow: { value: new THREE.Color() },
        uDark: { value: new THREE.Color() },
        uSun: { value: new THREE.Vector2() },
        uLdir: { value: new THREE.Vector2() },
        uPar: { value: new THREE.Vector2() },
        uObj: { value: new THREE.Vector3() },
        uCover: { value: 0.5 },
        uDarkAmt: { value: 0 },
        uRays: { value: 0 },
        uBurstT: { value: 9 },
        uBurstA: { value: 0 },
        uRel: { value: 0 },
        uOpenSky: { value: 0 },
        uSkyUp: { value: 0 },
        uWind: { value: 0 },
        uDraw: { value: 0 },
        uT: { value: 0 },
      },
    });
    scene.add(makeBackdrop(bgMat));
    const frontMat = makeMaterial({
      params,
      shared: init.shared,
      vertex: BACKDROP_VERT,
      fragment: FRONT_FRAG,
      transparent: true,
      extra: {
        uCloudLit: bgMat.uniforms.uCloudLit,
        uCloudShade: bgMat.uniforms.uCloudShade,
        uDark: bgMat.uniforms.uDark,
        uGlow: bgMat.uniforms.uGlow,
        uLdir: bgMat.uniforms.uLdir,
        uPar: bgMat.uniforms.uPar,
        uObj: { value: new THREE.Vector3() },
        uView: { value: new THREE.Vector3(0, 0, 1) },
        uWind: bgMat.uniforms.uWind,
        uDarkAmt: bgMat.uniforms.uDarkAmt,
        uT: bgMat.uniforms.uT,
        uRock: { value: new THREE.Color() },
        uRockLit: { value: new THREE.Color() },
        uFigure: { value: new THREE.Color() },
        uLedge: { value: new THREE.Vector2() },
        uSeaTop: { value: -0.3 },
        uVeil: { value: 0 },
        uArms: { value: 0 },
        uFig: { value: 0.03 },
      },
    });
    const front = makeBackdrop(frontMat);
    front.renderOrder = 10;
    scene.add(front);

    /* state */
    const spin = new Float64Array(MAX_RINGS).map(() => rnd());
    const tumble = new Float64Array(MAX_RINGS).map(() => rnd());
    const axX: Spring[] = [];
    const axZ: Spring[] = [];
    const tgtX: number[] = [];
    const tgtZ: number[] = [];
    for (let i = 0; i < MAX_RINGS; i++) {
      tgtX.push((rnd() * 2 - 1) * 1.3);
      tgtZ.push((rnd() * 2 - 1) * 1.1);
      axX.push(new Spring(9, 3.2, tgtX[i]));
      axZ.push(new Spring(9, 3.2, tgtZ[i]));
    }
    const tickS = new Spring(260, 15);
    let tickTarget = 0;
    const scaleS = new Spring(40, 5, 1);
    const bassS = new Spring(10, 5);
    const openS = new Spring(28, 8, 0.2);
    const pupilS = new Spring(60, 10, 0.14);
    const gaze = new THREE.Vector3(0, -0.2, 1);
    const gazeT = new THREE.Vector3(0, -0.2, 1);
    let nextSaccade = 0;
    let lookAtYou = 0;
    let lastPhrase = -1;
    let lastSection = -99;
    let awake = 0.2;
    let precess = 0;
    let shim = 0;
    let halo = 0;
    let inward = 0;
    let lastSince = 99;
    let burstT = 9;
    let spinBoost = 0;
    let greatBlink = 0;
    let nextBlink = 4;
    let wind = 0;
    let darkS = 0;
    let first = true;
    const story = new Story();
    let told = false;
    let dropsBy = -1;

    const qBase = new THREE.Quaternion();
    const qT = new THREE.Quaternion();
    const qS = new THREE.Quaternion();
    const qW = new THREE.Quaternion();
    const qFree = new THREE.Quaternion();
    const qHalo = new THREE.Quaternion();
    const qHaloBase = new THREE.Quaternion().setFromEuler(new THREE.Euler(1.05, 0, 0));
    /** which way round each band is going between the fold and its own turning, when there is no song to ask */
    const liveSide = new Array<number>(MAX_RINGS).fill(1);
    const liveLined = new Array<number>(MAX_RINGS).fill(1);
    const hour = new THREE.Color();
    const c2 = new THREE.Color();
    const eul = new THREE.Euler();
    const X = new THREE.Vector3(1, 0, 0);
    const Y = new THREE.Vector3(0, 1, 0);
    const wobAxis = new THREE.Vector3();
    const tmpV = new THREE.Vector3();
    const camLocal = new THREE.Vector3();
    const inv = new THREE.Matrix4();
    const c1 = new THREE.Color();
    const shots = new Coverage(SETUPS, 1.2);
    const frontView = new THREE.Vector3(0, 0, 1);
    const WHITE = new THREE.Color(1, 1, 1);
    const BLACK = new THREE.Color(0, 0, 0);

    return {
      scene,
      camera,
      update(frame) {
        const dt = stepDt(frame);
        const a = frame.audio;
        const f = frame.feel;
        const p = frame.params;
        const pal = frame.palette.c;
        const light = isLightPalette(frame.palette);
        for (const m of ringMats) syncMaterial(m, frame, params);
        syncMaterial(eyeMat, frame, params);
        syncMaterial(greatMat, frame, params);
        syncMaterial(bgMat, frame, params);
        syncMaterial(frontMat, frame, params);

        /* the story: how far it has woken, and how far it has closed and gone again */
        if (told !== bool(p, 'story')) {
          told = !told;
          if (told) eyeMat.defines.STORY = '';
          else delete eyeMat.defines.STORY;
          eyeMat.needsUpdate = true;
          dropsBy = -1;
        }
        const now = told ? story.at(frame) : null;
        const song = told && frame.analysis?.sections.length ? frame.analysis : null;
        const come = now ? comeOf(now) : 1;
        const fall = now ? now.fall : 0;
        const away = ease(fall, 0.5, 1);
        for (let i = 0; i < MAX_RINGS; i++) ringWake[i] = now ? wakeOf(i, come, fall) : 1;
        // (what only drifts keeps the song's own time, so it is the same wherever the song is picked up)
        const time = song ? a.time : frame.time;

        /* big state from the shared feel */
        awake = first ? f.intensity : approach(awake, f.intensity, 1.1, dt);
        const tension = f.tension * num(p, 'halo', 0.85);
        const burst = num(p, 'burst', 0.8);
        const rel = f.release * burst;
        const haloT = THREE.MathUtils.smoothstep(f.tension, 0.12, 0.65) * Math.min(1, num(p, 'halo', 0.85) * 1.15);
        halo = approach(halo, haloT, haloT > halo ? 2.2 : 6, dt);
        inward = approach(inward, Math.min(1, tension * 1.4), 3, dt);
        const dropHit = f.sinceDrop < lastSince - 0.5 && f.sinceDrop < 0.3;
        lastSince = f.sinceDrop;
        first = false;

        /* layout from the aspect: the object fills the upper two thirds in portrait, the centre in landscape */
        const asp = frame.aspect;
        const size = num(p, 'size', 1);
        const fit = Math.min(0.7, 0.8 * asp, 0.24 + 0.34 * asp);
        const k = THREE.MathUtils.clamp(0.08 + (1.2 - asp) * 0.4, 0.08, 0.24);
        const dist = R_EXT / (tanH * fit);
        const hh = dist * tanH;
        const sway = Math.sin(time * 0.05) * 0.12;
        // (asleep it lies low in the cloud; going, it rises out of it)
        const sink = ((1 - Math.min(1, awake * 1.4)) * 0.42 + (now ? 0.3 * (1 - ease(come, 0, 0.45)) : 0)) * (1 - away) + halo * -0.08 - 0.45 * away;
        group.position.set(0, k * hh - sink + Math.sin(time * 0.31) * 0.03, 0);
        const span = size * (1 - 0.66 * away);
        group.scale.setScalar(span);
        const seaTop = asp >= 1 ? -0.27 : -0.27 - (1 - asp) * 0.12;
        const ledgeX = asp >= 1 ? 0.26 * asp : 0.14 * asp;
        const ledgeY = seaTop + LEDGE_UP;
        // the plain framing, or the directed camera's shot
        let halfH = hh; // half the frame's height at the object, world units
        let skyUp = 0;
        let seaY = seaTop * 2 * hh;
        frontView.set(0, 0, 1);
        camera.up.set(0, 1, 0);
        if (bool(p, 'shots')) {
          const c = shots.at(frame).pose;
          if (fall > 0) {
            // whatever the edit was looking at, the end is the witness watching it go
            const home = ease(fall, 0.3, 0.85);
            const end: typeof c = { near: 1, fov: 32, el: 0, az: 0, roll: 0, ox: 0, oy: 0.08, fx: 0, fy: -0.3, fs: 2.6, sky: 0, sink: 1 };
            for (const key of Object.keys(end) as (keyof typeof end)[]) c[key] += (end[key] - c[key]) * home;
          }
          const tan = Math.tan(THREE.MathUtils.degToRad(c.fov / 2));
          halfH = (R_EXT / fit) * c.near;
          const D = halfH / tan;
          camera.fov = c.fov;
          const az = c.az + sway * 0.12;
          tmpV.set(Math.sin(az) * Math.cos(c.el), Math.sin(c.el), Math.cos(az) * Math.cos(c.el));
          camera.position.copy(group.position).addScaledVector(tmpV, D);
          camera.up.set(Math.sin(c.roll), Math.cos(c.roll), 0);
          camera.lookAt(group.position);
          camera.updateProjectionMatrix();
          // slide the picture instead of turning the camera, so the object keeps its shape off centre
          const oy = c.oy - (c.sink * sink) / (2 * halfH);
          camera.projectionMatrix.elements[8] = -2 * c.ox;
          camera.projectionMatrix.elements[9] = -2 * oy;
          camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
          const z = 1 / c.fs;
          frontView.set(ledgeX - c.fx * asp * z, ledgeY - c.fy * z, z);
          skyUp = c.sky;
          // where the sea's edge crosses the object
          seaY = group.position.y + (c.fy - LEDGE_UP * c.fs - oy) * 2 * halfH;
        } else {
          camera.fov = 32;
          camera.position.set(sway, 0, dist);
          camera.lookAt(sway * 0.6, 0, 0);
          camera.updateProjectionMatrix();
        }
        camera.updateMatrixWorld();

        /* clocks: integrated, so speed changes never jump */
        const bps = beatsPerSecond(frame);
        const turn = num(p, 'turn', 1);
        spinBoost = dropHit ? 3.5 * burst : approach(spinBoost, 0, 0.45, dt);
        const m = (0.04 + 0.96 * Math.pow(awake, 1.4) + tension * 1.4 + spinBoost) * turn;
        if (a.kickHit) tickTarget += 1;
        tickS.step(tickTarget, dt);
        const work = song ? clockwork(song) : null;
        if (song && work) {
          tickTarget = countBefore(work.kicks, a.time);
          if (Math.abs(tickS.value - tickTarget) > 3) {
            tickS.value = tickTarget;
            tickS.vel = 0;
          }
        }
        const tick = tickS.value * num(p, 'tick', 0.6);
        bassS.step(a.bass + a.sub * 0.5, dt);
        precess += dt * (0.3 + 0.4 * awake);
        const ringCount = Math.round(num(p, 'rings', 5));
        const fold = song ? foldingOf(song, burst, turn) : null;
        // the drop the bands are lining up for (it stays that one until they have let go of it)
        const nextDrop = song ? song.drops.findIndex((d) => d > a.time - 1) : -1;
        if (song && work && fold) {
          precess = a.time * 0.55;
          // the axes belong to the number of drops gone by, not to when this began
          const by = song.drops.filter((d) => d <= a.time).length;
          if (by !== dropsBy) {
            for (let i = 0; i < MAX_RINGS; i++) {
              tgtX[i] = axisX(i, by);
              tgtZ[i] = axisZ(i, by);
              if (dropsBy < 0 || !dropHit) {
                axX[i].value = tgtX[i];
                axZ[i].value = tgtZ[i];
                axX[i].vel = axZ[i].vel = 0;
              }
            }
            dropsBy = by;
          }
          const w = woundAt(work, song, a.time, burst) * turn;
          const x = clamp01(a.time / Math.max(0.01, song.duration)) * STEPS;
          const at = Math.min(STEPS - 1, Math.floor(x));
          for (let i = 0; i < MAX_RINGS; i++) {
            spin[i] = dice(i, 31) + (w / (4 * SPIN_BARS[i])) * (i % 2 ? -1 : 1);
            const roll = fold.tumbled[i];
            tumble[i] = roll[at] + (roll[at + 1] - roll[at]) * (x - at);
          }
        }

        if (dropHit) {
          for (let i = 0; i < MAX_RINGS; i++) {
            if (!song) {
              tgtX[i] = (rnd() * 2 - 1) * 1.6;
              tgtZ[i] = (rnd() * 2 - 1) * 1.4;
            }
            // (the same throw at the same drop, when there is a song to tell them apart)
            axX[i].vel += ((song ? dice(i + 20, dropsBy) : rnd()) * 2 - 1) * 6 * burst;
            axZ[i].vel += ((song ? dice(i + 30, dropsBy) : rnd()) * 2 - 1) * 6 * burst;
          }
          scaleS.vel += 1.6 * burst;
          burstT = 0;
        }
        burstT = Math.min(9, burstT + dt);
        scaleS.step(1 + halo * -0.06, dt);

        for (let i = 0; i < MAX_RINGS; i++) {
          const ring = rings[i];
          ring.visible = i < ringCount;
          const dir = i % 2 ? -1 : 1;
          if (!song) {
            spin[i] += (dt * bps * m) / (4 * SPIN_BARS[i]) * dir;
            tumble[i] += (dt * bps * m) / (4 * TUMBLE_BARS[i]) * (i % 3 ? 1 : -1);
          }
          const sAng = (spin[i] + (tick / 60) * dir) * Math.PI * 2;
          const tAng = song ? tumbleAngle(i, tumble[i]) : (tumble[i] + tick / 110) * Math.PI * 2;
          axX[i].step(tgtX[i], dt);
          axZ[i].step(tgtZ[i], dt);
          eul.set(axX[i].value, 0, axZ[i].value);
          qBase.setFromEuler(eul);
          qT.setFromAxisAngle(X, tAng);
          qS.setFromAxisAngle(Y, sAng);
          wobAxis.set(Math.cos(precess + i * 1.3), 0, Math.sin(precess + i * 1.3));
          qW.setFromAxisAngle(wobAxis, Math.max(0, bassS.value) * 0.16 * Math.sin(precess * 1.7 + i));
          if (now) {
            // out of the fold, or into it again
            const up = ringWake[i];
            const home = fall > 0 ? RING : PLATE;
            qFree.copy(qW).multiply(qBase).multiply(qT);
            if (!fold && (up < 0.001 || up > 0.999)) liveSide[i] = qFree.dot(home) < 0 ? -1 : 1;
            turnTo(qFree, home, 1 - up * up * (3 - 2 * up), fold ? (fall > 0 ? fold.back[i] : fold.out[i]) : liveSide[i]);
            if (halo < 0.01) liveLined[i] = qFree.dot(LINED) < 0 ? -1 : 1;
            turnTo(qFree, LINED, halo, fold && nextDrop >= 0 ? fold.lined[nextDrop][i] : liveLined[i]);
            ring.quaternion.copy(qFree).multiply(qS);
          } else {
            qFree.copy(qW).multiply(qBase).multiply(qT).multiply(qS);
            qHalo.copy(qHaloBase).multiply(qS);
            ring.quaternion.copy(qFree).slerp(qHalo, halo);
          }
          ring.scale.setScalar(scaleS.value * (1 + halo * 0.025 * (MAX_RINGS - i)));
        }
        group.updateMatrixWorld(true);
        for (let i = 0; i < MAX_RINGS; i++) ringM[i].copy(rings[i].matrixWorld);

        /* blink ripples: hats → outer band, snare → second (and fourth), kick → third. They start nearest you */
        for (let i = 0; i < MAX_RINGS; i++) ripT[i] = Math.min(99, ripT[i] + dt);
        const trigger = (i: number) => {
          inv.copy(rings[i].matrixWorld).invert();
          camLocal.copy(camera.position).applyMatrix4(inv);
          ripA[i] = Math.atan2(camLocal.z, camLocal.x);
          ripT[i] = 0;
        };
        if (a.hatHit && ripT[0] > 0.4) trigger(0);
        if (a.snareHit) {
          trigger(1);
          if (ripT[3] > 0.6) trigger(3);
        }
        if (a.kickHit) trigger(2);
        if (dropHit) for (let i = 0; i < MAX_RINGS; i++) trigger(i);
        const eu = eyeMat.uniforms;
        eu.uRings.value = ringCount;
        eu.uInward.value = inward;
        eu.uBlinkAmt.value = num(p, 'blink', 0.8);
        eu.uIdleT.value = time;
        eu.uSmallOpen.value = THREE.MathUtils.clamp(0.08 + awake * 1.1 + rel * 0.3 + tension * 0.3, 0, 1);
        // an eye that has woken stays open, the quiet only makes it heavy
        if (now) eu.uSmallOpen.value += (1 - eu.uSmallOpen.value) * 0.45;
        (eu.uCenter.value as THREE.Vector3).copy(group.position);

        /* the great eye: gaze drifts in saccades; at each phrase (and section) it looks straight at you */
        const phrase = Math.floor(a.beatCount / 32);
        if ((phrase !== lastPhrase && lastPhrase >= 0) || (f.sectionIndex !== lastSection && lastSection > -99)) lookAtYou = 3.2;
        lastPhrase = phrase;
        lastSection = f.sectionIndex;
        if (dropHit) lookAtYou = 4;
        lookAtYou = Math.max(0, lookAtYou - dt);
        nextSaccade -= dt;
        if (lookAtYou > 0 || tension > 0.5) {
          tmpV.copy(camera.position).sub(group.position).normalize();
          gazeT.copy(tmpV);
        } else if (song) {
          // (the same glances at the same moments)
          const slot = Math.floor(a.time / 1.7 + 0.5 * dice(Math.floor(a.time / 1.7), 3));
          if (dice(slot, 5) < 0.3) gazeT.set(0.15, -0.75, 0.65);
          else gazeT.set((dice(slot, 7) * 2 - 1) * 0.6, (dice(slot, 11) * 2 - 1) * 0.35 - 0.05, 1);
        } else if (nextSaccade <= 0) {
          nextSaccade = 0.8 + rnd() * 2.4;
          // wander, and now and then look down at the witness
          if (rnd() < 0.25) gazeT.set(0.15, -0.75, 0.65);
          else gazeT.set((rnd() * 2 - 1) * 0.6, (rnd() * 2 - 1) * 0.35 - 0.05, 1);
        }
        gazeT.normalize();
        gaze.lerp(gazeT, 1 - Math.exp(-dt * 14)).normalize();
        great.rotation.z = Math.sin(time * 0.11) * 0.06;
        (greatMat.uniforms.uGaze.value as THREE.Vector3).copy(gaze).applyQuaternion(qW.copy(great.quaternion).invert());
        nextBlink -= dt;
        if (nextBlink <= 0) {
          greatBlink = 1;
          nextBlink = 4 + rnd() * 7;
        }
        greatBlink = approach(greatBlink, 0, 9, dt);
        let openT = 0.1 + 0.68 * Math.pow(awake, 1.2);
        openT = THREE.MathUtils.lerp(openT, 0.36, Math.min(1, tension) * 0.75);
        openT += rel * 0.45;
        if (now) {
          // shut until the first drop (or until the song is well on, if it has none); a crack of it shows as that nears
          const woken = now.turnsInAll ? clamp01(now.turns) : Math.max(ease(come, 0.45, 0.95), 0.7 * clamp01(now.turns));
          const shut = 0.2 * ease(tension, 0.3, 0.8) - 0.07;
          openT = shut + (openT + (1 - openT) * 0.25 * come - shut) * woken * (0.7 + 0.3 * come);
          openT += (-0.07 - openT) * ease(fall, 0.5, 0.68);
        }
        openT *= 1 - Math.min(1, greatBlink * 1.6) * 0.9;
        openS.step(openT, dt);
        const op = Math.max(now ? -0.1 : 0, openS.value);
        const gu = greatMat.uniforms;
        gu.uOpen.value = op;
        gu.uLowOpen.value = Math.min(1, op * 0.85 + 0.04);
        if (now && op < 0.05) gu.uLowOpen.value = -0.12;
        pupilS.step(0.1 + a.bass * 0.07 + a.sub * 0.06 + rel * 0.07 - tension * 0.035 + (1 - awake) * 0.03, dt);
        gu.uPupil.value = THREE.MathUtils.clamp(pupilS.value, 0.06, 0.3);
        shim += dt * (0.2 + a.mid * 2.2 + a.highMid * 0.8);
        gu.uShim.value = shim % 1000;

        /* light: from the shared sky */
        const L = f.light;
        const lx = Math.cos(L);
        const ly = Math.sin(L);
        (metalU.uKey.value as THREE.Vector3).set(lx * 0.8, 0.35 + ly * 0.7, 0.55).normalize();
        metalU.uSheen.value = num(p, 'sheen', 0.45);
        const dusk = Math.min(1, Math.abs(f.day - 0.5) * 2.2); // 0 noon … 1 dawn/dusk
        const warmth = f.warmth;

        // metal: rose-gold accent, warmed or cooled by the song's warmth
        const mc = metalU.uMetal.value;
        mc.copy(pal.accent).lerp(light ? pal.bg : pal.accent, 0.12).lerp(pal.muted, (1 - warmth) * 0.18);
        metalU.uMetalShade.value.copy(mc).multiplyScalar(light ? 0.5 : 0.35).lerp(pal.fg, 0.08);
        metalU.uMetalHi.value.copy(pal.bg).lerp(WHITE, 0.4).lerp(pal.accent, 0.25).multiplyScalar(1 + a.kick * 0.5); // a glint on each tick
        const tens = Math.min(1, tension);
        if (light) {
          c1.copy(pal.bg).lerp(WHITE, 0.35);
          metalU.uSkyCol.value.copy(c1);
          metalU.uGroundCol.value.copy(pal.bg).lerp(pal.muted, 0.6);
        } else {
          metalU.uSkyCol.value.copy(pal.muted).lerp(pal.accent, 0.35);
          metalU.uGroundCol.value.copy(pal.bg);
        }

        // sky + cloud colours
        const bu = bgMat.uniforms;
        const skyTop = bu.uSkyTop.value as THREE.Color;
        const skyLow = bu.uSkyLow.value as THREE.Color;
        const cLit = bu.uCloudLit.value as THREE.Color;
        const cShade = bu.uCloudShade.value as THREE.Color;
        const glow = bu.uGlow.value as THREE.Color;
        const dark = bu.uDark.value as THREE.Color;
        if (light) {
          skyLow.copy(pal.bg).lerp(WHITE, 0.25);
          skyTop.copy(pal.bg).lerp(pal.accent2, 0.16 + 0.1 * (1 - dusk)).lerp(pal.muted, 0.08);
          cLit.copy(pal.bg).lerp(WHITE, 0.55).lerp(pal.accent, dusk * 0.08);
          cShade.copy(pal.bg).lerp(pal.muted, 0.6).lerp(pal.accent2, 0.06);
          glow.copy(pal.bg).lerp(WHITE, 0.6).lerp(pal.accent, 0.2 + dusk * 0.25).multiplyScalar(0.4);
          dark.copy(pal.muted).lerp(pal.fg, 0.35);
        } else {
          skyLow.copy(pal.bg).lerp(pal.muted, 0.35).lerp(pal.accent, 0.08 + dusk * 0.06);
          skyTop.copy(pal.bg).multiplyScalar(0.85);
          cLit.copy(pal.muted).lerp(pal.accent, 0.35).lerp(pal.bg, 0.1);
          cShade.copy(pal.bg).lerp(pal.muted, 0.35);
          glow.copy(pal.accent).lerp(pal.accent2, 0.3).multiplyScalar(0.6);
          dark.copy(pal.bg).lerp(BLACK, 0.4);
        }
        metalU.uHazeCol.value.copy(cLit).lerp(skyLow, 0.5);
        metalU.uHaze.value = 0.08 + (1 - awake) * 0.22 + tens * 0.05;
        // the sea's top edge in world units, so bands dipping into it fade
        metalU.uSeaY.value = seaY;

        // eyes and paper
        eyeCols.uSclera.value.copy(pal.bg).lerp(WHITE, light ? 0.3 : 0.0);
        if (!light) eyeCols.uSclera.value.copy(pal.accent).lerp(WHITE, 0.5).lerp(pal.muted, 0.2);
        eyeCols.uIrisA.value.copy(pal.accent2).lerp(light ? pal.bg : pal.accent, 0.25);
        eyeCols.uIrisB.value.copy(pal.accent2).lerp(pal.accent, 0.35).lerp(pal.fg, 0.15);
        eyeCols.uPupilCol.value.copy(pal.fg).lerp(BLACK, 0.3);
        (gu.uPaper.value as THREE.Color).copy(light ? pal.bg : pal.muted).lerp(pal.muted, light ? 0.3 : 0).lerp(pal.accent, 0.14);
        (gu.uPaperShade.value as THREE.Color).copy(gu.uPaper.value as THREE.Color).lerp(pal.muted, 0.45).multiplyScalar(0.85);

        if (now) {
          /* the hour: slate before dawn, white day at the peak, rose evening as it goes. One light over everything */
          const night = 1 - ease(come, 0.02, 0.85);
          const late = ease(fall, 0.15, 1);
          hour.setRGB(1, 1, 1).lerp(light ? c2.setRGB(0.31, 0.36, 0.5) : c2.setRGB(0.5, 0.55, 0.72), night);
          hour.multiply(c2.setRGB(1 - 0.2 * late, 1 - 0.38 * late, 1 - 0.42 * late));
          // metal: dull and grey asleep, polished when it is all awake
          mc.lerp(c2.copy(pal.muted).multiplyScalar(0.8), 0.55 * night);
          metalU.uMetalShade.value.copy(mc).multiplyScalar(light ? 0.5 : 0.35).lerp(pal.fg, 0.08);
          metalU.uSheen.value = clamp01(metalU.uSheen.value + 0.4 * come * (1 - night) - 0.3 * night);
          for (const c of [skyTop, cShade, cLit, mc, metalU.uMetalShade.value, metalU.uMetalHi.value, metalU.uSkyCol.value, metalU.uGroundCol.value, eyeCols.uSclera.value, eyeCols.uIrisA.value, eyeCols.uIrisB.value, gu.uPaper.value as THREE.Color, gu.uPaperShade.value as THREE.Color]) c.multiply(hour);
          // the horizon keeps a warmth the rest of the sky has not got yet, or still has
          const ember = Math.max(night * ease(come, -0.3, 0.3), late * 0.8);
          // a bluer sky at the height of the day, violet overhead once the evening comes
          skyTop.lerp(c2.copy(pal.accent2).multiply(hour), light ? 0.24 * come * (1 - fall) : 0).multiply(c2.setRGB(1 - 0.3 * late, 1 - 0.3 * late, 1 - 0.02 * late));
          cShade.multiply(c2.setRGB(1 - 0.22 * late, 1 - 0.22 * late, 1));
          // (and the height of the day is warm, not blank white)
          const noon = light ? come * (1 - night) * (1 - fall) : 0;
          skyLow.lerp(c2.copy(pal.accent).lerp(WHITE, 0.45), 0.3 * noon);
          cShade.lerp(c2.copy(pal.accent2).lerp(pal.muted, 0.5), 0.25 * noon);
          // that light catches every edge turned to it
          metalU.uSkyCol.value.lerp(c2.copy(pal.accent).lerp(WHITE, 0.25), 0.7 * night);
          metalU.uMetalHi.value.lerp(c2.copy(pal.accent).lerp(WHITE, 0.4), 0.6 * night);
          skyLow.multiply(hour).lerp(c2.copy(pal.accent).multiplyScalar(light ? 0.95 : 0.6), 0.55 * ember);
          cLit.lerp(c2.copy(pal.accent), 0.22 * ember);
          glow.lerp(c2.copy(pal.accent).multiplyScalar(0.7), ember);
          dark.multiply(hour);
          // as it goes it turns to light itself
          metalU.uHazeCol.value.copy(cLit).lerp(skyLow, 0.5).lerp(c2.copy(pal.accent).lerp(WHITE, 0.82), away);
          metalU.uHaze.value = clamp01(metalU.uHaze.value + 0.06 * night + 0.8 * away);
        }

        // object on screen (aspect units) for the rays, the parting and the burst
        tmpV.copy(group.position).project(camera);
        const ox = tmpV.x * 0.5 * asp;
        const oy = tmpV.y * 0.5;
        const orad = ((R_EXT * span) / halfH) * 0.5;
        (bu.uObj.value as THREE.Vector3).set(ox, oy + skyUp, orad);
        bu.uSkyUp.value = skyUp;
        (bu.uSun.value as THREE.Vector2).set(lx * 0.75 * Math.max(asp, 0.8), 0.32 + ly * 0.3);
        (bu.uLdir.value as THREE.Vector2).set(lx, ly).normalize();
        (bu.uPar.value as THREE.Vector2).set(-sway * 0.4, Math.sin(time * 0.07) * 0.02);
        const cloudP = num(p, 'cloud', 0.55);
        bu.uCover.value = cloudP * (0.75 + (1 - awake) * 0.35) + tens * 0.12;
        bu.uOpenSky.value = Math.pow(awake, 1.5) * 0.32 + rel * 0.3;
        darkS = tens > darkS ? approach(darkS, tens, 4, dt) : approach(darkS, tens, 1.1, dt);
        bu.uDarkAmt.value = darkS * 0.55;
        bu.uDraw.value = tens * 0.35;
        bu.uRays.value = num(p, 'glow', 0.6) * (0.15 + Math.pow(awake, 1.6) * 0.9 + tens * 0.2);
        bu.uRel.value = rel;
        bu.uBurstT.value = burstT;
        bu.uBurstA.value = burst * Math.exp(-burstT * 0.9) * Math.min(1, burstT * 20);
        wind = song ? a.time * 0.8 : f.windPhase;
        bu.uWind.value = wind;
        bu.uT.value = time % 1000;
        if (now) {
          // overcast before it wakes, the cloud thrown open at the peak; the sun comes up from the sea and goes back
          const high = ease(come, 0.1, 1) * (1 - ease(fall, 0, 0.9));
          bu.uCover.value += 0.14 * (1 - come) + 0.05 * come;
          bu.uOpenSky.value += 0.06 * come * (1 - fall);
          bu.uRays.value = bu.uRays.value * (0.35 + 0.85 * come) + 0.9 * away;
          (bu.uSun.value as THREE.Vector2).y = -0.16 + 0.62 * high;
        }

        // front: sea, veils, ledge, witness
        const fu = frontMat.uniforms;
        fu.uSeaTop.value = seaTop;
        fu.uVeil.value = (1 - Math.min(1, awake * 1.5)) * cloudP * 1.4 + tens * 0.2;
        (fu.uObj.value as THREE.Vector3).set(ox * frontView.z + frontView.x, oy * frontView.z + frontView.y, orad * frontView.z);
        (fu.uView.value as THREE.Vector3).copy(frontView);
        (fu.uLedge.value as THREE.Vector2).set(ledgeX, ledgeY);
        fu.uFig.value = asp >= 1 ? 0.032 : 0.032 - (1 - asp) * 0.02;
        fu.uArms.value = THREE.MathUtils.clamp(rel * 1.6 - 0.2, 0, 1);
        if (now) fu.uArms.value *= 1 - ease(fall, 0, 0.2);
        // the witness is a dark silhouette in the white world, a figure caught in the glow at night
        if (light) {
          (fu.uRock.value as THREE.Color).copy(pal.muted).lerp(pal.fg, 0.62);
          (fu.uRockLit.value as THREE.Color).copy(pal.muted).lerp(pal.bg, 0.35);
          (fu.uFigure.value as THREE.Color).copy(pal.fg);
        } else {
          (fu.uRock.value as THREE.Color).copy(pal.bg).lerp(pal.fg, 0.4);
          (fu.uRockLit.value as THREE.Color).copy(pal.bg).lerp(pal.muted, 0.6).lerp(pal.accent, 0.12);
          (fu.uFigure.value as THREE.Color).copy(pal.accent).lerp(WHITE, 0.25);
        }
        if (now) {
          (fu.uRock.value as THREE.Color).multiply(hour);
          (fu.uRockLit.value as THREE.Color).multiply(hour);
        }
      },
      dispose() {
        quad.dispose();
      },
    };
  },
});
