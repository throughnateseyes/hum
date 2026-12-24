/**
 * The projection room's surfaces. One projector at `uEye` throws the picture down the room; a depth map drawn
 * from the lens says what its light reaches first, for the surfaces, the dust and the beam alike. What it
 * lands on lights the room in turn (`fromScreens`, with the picture as the lamp). Linear light throughout.
 */
import { HEAD, light } from '../light';

/** the big picture and up to three more on the walls */
export const PICS = 4;
const LIGHT = light(PICS);

/** the projector: where a point is in its picture, whether its light gets there, and what it brings */
const THROW = /* glsl */ `
uniform vec3 uEye;       // the lens
uniform vec4 uPlane;     // the picture's middle (x, y), its z, and how far that is from the lens
uniform vec2 uHalf;      // half the picture's size there (m)
uniform float uLamp;     // how bright the lamp is
uniform sampler2D tDepth;
/** where in the picture (0..1), and how far along the beam (1: where the picture belongs) */
vec3 inBeam(vec3 p) {
  float s = (uEye.z - p.z) / uPlane.w;
  vec2 h = uEye.xy + (p.xy - uEye.xy) / max(s, 1e-3) - uPlane.xy;
  return vec3(h / uHalf * 0.5 + 0.5, s);
}
float reached(vec2 uv, float s, float bias) { return step(s - bias, textureLod(tDepth, uv, 0.0).r); }
vec3 fromProjector(vec3 p, vec3 n) {
  vec3 b = inBeam(p);
  vec2 w = max(fwidth(b.xy), 1e-4);
  // (masked a finger inside the blocks' outer edge, so none of it goes past them)
  vec2 e = smoothstep(-w * 0.5, w * 0.5, b.xy - 0.0045) * smoothstep(-w * 0.5, w * 0.5, 0.9955 - b.xy);
  vec3 to = normalize(uEye - p);
  // (a face square to the room gets the picture just as it is, corner to corner, so from the lens it is whole)
  float k = clamp(dot(n, to) / max(to.z, 0.05), 0.0, 1.0);
  vec2 dx = dFdx(b.xy), dy = dFdy(b.xy);
  if (e.x * e.y * k <= 0.0 || b.z < 0.03) return vec3(0.0);
  float sh = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 2.399963 + 1.0, r = sqrt((float(i) + 0.5) / 8.0) * 0.0022;
    sh += reached(b.xy + vec2(cos(a), sin(a)) * r, b.z, 0.012 + 0.03 * (1.0 - k));
  }
  vec4 crop = uCrop[0];
  vec2 uv = clamp(crop.xy + crop.zw * b.xy, 0.001, 0.999);
  vec3 c = textureGrad(tPic0, uv, dx * crop.zw, dy * crop.zw).rgb;
  // even black is a little light, from a projector
  return (c * lifted(0.0) + 0.004) * e.x * e.y * k * uLamp * sh / 8.0;
}
`;

const PLASTER = /* glsl */ `
float plaster(vec3 p, vec3 n) {
  vec2 q = abs(n.x) > 0.6 ? p.zy : abs(n.y) > 0.6 ? p.xz : p.xy;
  float s = smoothstep(26.0, 6.0, length(p - uCam));
  return 1.0 + s * (0.05 * (cloud(q * 1.7) - 0.5) + 0.035 * (nz(q * 38.0) - 0.5));
}
`;

/* ───────── what the lens sees first ───────── */

const BLOCK_AT = /* glsl */ `
attribute vec3 aSign;    // which corner a point belongs to
attribute vec3 aAt;
attribute vec3 aSize;
/** a block with softly broken edges, whatever its size */
vec3 blockAt(out vec3 n) {
  float r = min(0.022, 0.25 * min(aSize.x, min(aSize.y, aSize.z)));
  n = normalize(position);
  return aAt + aSign * (aSize * 0.5 - r) + n * r;
}
`;
export const DEPTH_VERT = /* glsl */ `
precision highp float;
${BLOCK_AT}
uniform vec3 uEye;
uniform vec4 uPlane;
uniform vec2 uHalf;
varying float vS;
void main() {
  vec3 n, p = blockAt(n);
  float w = uEye.z - p.z;
  vS = w / uPlane.w;
  vec2 xy = ((uEye.xy - uPlane.xy) * w + (p.xy - uEye.xy) * uPlane.w) / uHalf;
  gl_Position = vec4(xy, (vS * 0.8 - 0.5) * w, w);
}
`;
export const DEPTH_FRAG = /* glsl */ `
precision highp float;
varying float vS;
void main() { gl_FragColor = vec4(vS, 0.0, 0.0, 1.0); }
`;

/* ───────── the blocks ───────── */

export const BLOCK_VERT = /* glsl */ `
precision highp float;
${BLOCK_AT}
varying vec3 vP, vN;
void main() {
  vec3 n;
  vP = blockAt(n);
  vN = n;
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}
`;
export const BLOCK_FRAG = /* glsl */ `
${HEAD}
${LIGHT}
${THROW}
${PLASTER}
varying vec3 vP, vN;
uniform float uWhole; // 0 hanging apart .. 1 one wall
void main() {
  vec3 n = normalize(vN);
  vec3 c = fromProjector(vP, n) * plaster(vP, n);
  // the room's light, going round the edges; the backs only get what comes off the wall behind
  vec3 bent = fromScreens(vP + n * 0.1, n, 0.35) * mix(0.55, 0.2, uWhole) * (n.z > 0.5 ? 0.25 : 1.0);
  c += uStone * bent * 0.7 * plaster(vP, n);
  gl_FragColor = vec4(c, length(vP - uCam));
}
`;

/* ───────── the room ───────── */

export const ROOM_VERT = /* glsl */ `
precision highp float;
varying vec3 vP, vN;
void main() {
  vec4 p = modelMatrix * vec4(position, 1.0);
  vP = p.xyz;
  vN = -normal;
  gl_Position = projectionMatrix * viewMatrix * p;
}
`;
export const ROOM_FRAG = /* glsl */ `
${HEAD}
${LIGHT}
${THROW}
${PLASTER}
varying vec3 vP, vN;
uniform sampler2D tMirror;
uniform float uHaze;
void main() {
  vec3 n = normalize(vN), v = vP - uCam;
  float far = length(v);
  vec3 d = v / far;
  float skin = plaster(vP, n);
  vec3 lit = fromScreens(vP + n * 0.05, n, 0.0);
  vec3 c;
  if (n.y > 0.5) {
    // a poured floor, waxed: it gives the picture back, drawn out toward us
    vec2 uv = gl_FragCoord.xy / uRes;
    float worn = cloud(vP.xz * 0.35);
    float rough = mix(0.16, 0.42, smoothstep(0.35, 0.65, worn)) + 0.05 * nz(vP.xz * 21.0);
    float jig = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float reach = rough * mix(0.3, 0.12, clamp(-d.y * 2.0, 0.0, 1.0));
    vec3 back = vec3(0.0);
    float w = 0.0;
    for (int k = 0; k < 9; k++) {
      float o = (float(k) + jig) / 9.0 * 2.0 - 1.0;
      vec2 at = uv + vec2(o * o * o * reach * 0.15, o * reach);
      float g = (1.0 - 0.75 * abs(o)) * smoothstep(-0.02, 0.02, at.y) + 0.02;
      back += textureLod(tMirror, clamp(at, 0.002, 0.998), rough * 6.0).rgb * g;
      w += g;
    }
    float fres = 0.05 + 0.95 * pow(1.0 - clamp(-d.y, 0.0, 1.0), 4.0);
    c = uStone * 0.3 * (0.8 + 0.4 * worn) * (lit + fromProjector(vP, n)) + back / w * (0.12 + 0.62 * fres);
    // joints cut in it
    vec2 f = abs(fract(vP.xz / 3.0) - 0.5) * 3.0;
    float px = max(fwidth(vP.x), fwidth(vP.z));
    c *= 1.0 - 0.6 * max(smoothstep(1.492 - px, 1.5, f.x), smoothstep(1.492 - px, 1.5, f.y)) * smoothstep(0.08, 0.01, px);
  } else {
    // walls the light only reaches at second hand, darker the further up they go
    c = uStone * (n.y < -0.5 ? 0.16 : 0.34) * skin * lit + uStone * 0.6 * fromProjector(vP, n);
    vec2 q = abs(n.x) > 0.5 ? vP.zy : vP.xy;
    vec2 f = abs(fract(q / vec2(2.4, 3.2)) - 0.5) * vec2(2.4, 3.2);
    float px = fwidth(q.x) + fwidth(q.y);
    c *= 1.0 - 0.45 * max(smoothstep(1.19 - px, 1.2, f.x), smoothstep(1.59 - px, 1.6, f.y)) * smoothstep(0.1, 0.01, px);
  }
  c += uNight * uHaze * (1.0 - exp(-far * 0.03));
  gl_FragColor = vec4(c, far);
}
`;

/* ───────── the other pictures, straight on the walls ───────── */

export const HUNG_VERT = /* glsl */ `
precision highp float;
#define NS ${PICS}
attribute float aI;
uniform vec4 uAt[NS], uU[NS], uV[NS];
varying vec3 vP;
varying vec2 vQ;
varying float vI;
void main() {
  int i = int(aI + 0.5);
  vI = aI;
  vQ = position.xy;
  vP = uAt[i].xyz + uU[i].xyz * position.x + uV[i].xyz * position.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}
`;
export const HUNG_FRAG = /* glsl */ `
${HEAD}
${LIGHT}
varying vec3 vP;
varying vec2 vQ;
varying float vI;
void main() {
  int i = int(vI + 0.5);
  if (uAt[i].w < 0.004) discard;
  vec2 q = vQ * 0.5 + 0.5;
  vec3 c = picture(uU[i].w, cropped(i, q)) * lifted(uU[i].w) * uAt[i].w;
  vec2 m = vP.y < 0.1 ? vP.xz : abs(uU[i].x) > 0.01 ? vP.xy : vP.zy;
  c *= 0.96 + 0.08 * cloud(m * 1.7);
  gl_FragColor = vec4(c, length(vP - uCam));
}
`;

/* ───────── dust, and the lens itself ───────── */

export const DUST_VERT = /* glsl */ `
precision highp float;
attribute vec4 aDrop;
uniform vec3 uEye, uCam;
uniform vec4 uPlane;
uniform vec2 uHalf, uRes;
uniform float uLamp, uClock, uDust;
uniform vec4 uCrop[${PICS}];
uniform sampler2D tDepth, tPic0;
varying vec2 vQ;
varying vec3 vC;
void main() {
  // anywhere in the beam, drifting; it turns over as it goes, so it catches the light now and then
  float s = 0.16 + 0.8 * fract(aDrop.z + uClock * 0.004 * (aDrop.w - 0.5));
  vec2 q = fract(aDrop.xy + uClock * 0.006 * vec2(aDrop.w - 0.3, 0.6 - aDrop.z)) + 0.02 * sin(uClock * vec2(0.31, 0.23) * (0.6 + aDrop.w) + aDrop.yx * 40.0);
  vec3 p = vec3(uEye.xy + ((q * 2.0 - 1.0) * uHalf + uPlane.xy - uEye.xy) * s, uEye.z - uPlane.w * s);
  float lit = step(s - 0.012, textureLod(tDepth, q, 0.0).r) * step(0.0, min(q.x, q.y)) * step(max(q.x, q.y), 1.0);
  vC = textureLod(tPic0, uCrop[0].xy + uCrop[0].zw * q, 5.0).rgb + 0.01;
  float turn = pow(0.5 + 0.5 * sin(uClock * (0.7 + 1.6 * aDrop.w) + aDrop.x * 60.0), 6.0);
  vec4 clip = projectionMatrix * viewMatrix * vec4(p, 1.0);
  float size = mix(0.002, 0.007, aDrop.w * aDrop.w);
  float px = size * projectionMatrix[1][1] / max(clip.w, 0.05) * uRes.y * 0.5;
  float r = clamp(px, 0.8, 0.012 * uRes.y);
  float far = clip.w;
  vC *= lit * uLamp * uDust * (0.2 + 1.5 * turn) / (s * s + 0.25) * min(1.0, px * px / (r * r) * 5.0) * smoothstep(0.3, 1.2, far);
  vQ = position.xy;
  clip.xy += position.xy * r * 2.0 / uRes * clip.w;
  gl_Position = lit > 0.0 ? clip : vec4(2.0, 2.0, 2.0, 1.0);
}
`;
export const DUST_FRAG = /* glsl */ `
precision highp float;
varying vec2 vQ;
varying vec3 vC;
void main() { gl_FragColor = vec4(vC * smoothstep(1.0, 0.2, length(vQ)), 0.0); }
`;

/** the projector's glass, seen from down the room: a small sun with the picture's colours in it */
export const GLASS_VERT = /* glsl */ `
precision highp float;
uniform vec3 uEye;
uniform vec2 uRes;
varying vec2 vQ;
void main() {
  vec4 c = projectionMatrix * viewMatrix * vec4(uEye - vec3(0.0, 0.0, 0.06), 1.0);
  vQ = position.xy;
  float size = 1.5 * projectionMatrix[1][1] / max(c.w, 0.1);
  c.xy += position.xy * size * vec2(uRes.y / uRes.x, 1.0) * c.w;
  gl_Position = c;
}
`;
export const GLASS_FRAG = /* glsl */ `
${HEAD}
${LIGHT}
${THROW}
varying vec2 vQ;
void main() {
  vec3 b = inBeam(uCam);
  // only from inside the beam does it look straight at us
  vec2 in2 = smoothstep(-0.25, 0.2, b.xy) * smoothstep(-0.25, 0.2, 1.0 - b.xy);
  float on = in2.x * in2.y * step(0.12, b.z);
  float seen = 0.0;
  for (int i = 0; i < 6; i++) { float a = float(i) * 1.047; seen += reached(b.xy + vec2(cos(a), sin(a)) * 0.012, b.z, 0.02); }
  float r = length(vQ), a = atan(vQ.y, vQ.x + 1e-5);
  float star = pow(abs(cos(a * 3.0 + 0.4)), 40.0) * exp(-r * 6.0) * 0.6;
  float core = smoothstep(0.05, 0.03, r) * 6.0 + 0.10 / (r * r * 60.0 + 0.12) * exp(-r * 3.5);
  vec3 c = thrown(0.0, clamp(b.xy, 0.0, 1.0)) * 0.7 + 0.12;
  gl_FragColor = vec4(c * (core * (0.12 + on * seen / 6.0) + star * on * seen / 6.0) * uLamp * smoothstep(1.0, 0.75, r), 0.0);
}
`;

/* ───────── the beam ───────── */

export const AIR_FRAG = /* glsl */ `
${HEAD}
${LIGHT}
${THROW}
varying vec2 vUv;
uniform sampler2D tScene;
uniform mat4 uUnproject;
uniform float uClock, uSmoke;
uniform vec4 uFrom[NS]; // the lens each of the other pictures comes from (w: on)
const float G = 0.62;
float toward(float c) { return (1.0 - G * G) / pow(1.0 + G * G - 2.0 * G * c, 1.5) * 0.25; }
/** keep the part of a ray on the side of a plane where dot(n, p) <= k */
vec2 kept(vec2 t, vec3 n, float k, vec3 p, vec3 d) {
  float h = k - dot(n, p), m = dot(n, d);
  m = abs(m) < 1e-5 ? 1e-5 : m;
  return m > 0.0 ? vec2(t.x, min(t.y, h / m)) : vec2(max(t.x, h / m), t.y);
}
/** the stretch of a ray inside a pyramid of light from e to a rectangle: x..y */
vec2 through(vec3 o, vec3 d, vec3 e, vec3 at, vec3 u, vec3 v, float most) {
  vec3 c = at - e, p = o - e;
  vec2 t = vec2(0.02, most);
  vec3 n = cross(c + u, v);
  t = kept(t, dot(n, c) > 0.0 ? -n : n, 0.0, p, d);
  n = cross(c - u, v);
  t = kept(t, dot(n, c) > 0.0 ? -n : n, 0.0, p, d);
  n = cross(c + v, u);
  t = kept(t, dot(n, c) > 0.0 ? -n : n, 0.0, p, d);
  n = cross(c - v, u);
  t = kept(t, dot(n, c) > 0.0 ? -n : n, 0.0, p, d);
  n = cross(u, v);
  if (dot(n, c) < 0.0) n = -n;
  return kept(t, n, dot(n, c), p, d);
}
void main() {
  vec4 a = uUnproject * vec4(vUv * 2.0 - 1.0, -1.0, 1.0), b = uUnproject * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 d = normalize(b.xyz / b.w - a.xyz / a.w);
  float far = textureLod(tScene, vUv, 0.0).a;
  float jig = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 c = vec3(0.0);
  vec2 t = through(uCam, d, uEye, vec3(uPlane.xyz), vec3(uHalf.x, 0.0, 0.0), vec3(0.0, uHalf.y, 0.0), far);
  if (t.y > t.x && uLamp > 0.002) {
    const int N = 26;
    float dt = (t.y - t.x) / float(N);
    for (int i = 0; i < N; i++) {
      vec3 p = uCam + d * (t.x + (float(i) + jig) * dt);
      vec3 q = inBeam(p);
      if (q.z < 0.02) continue;
      float lit = reached(q.xy, q.z, 0.008);
      if (lit < 0.5) continue;
      float smoke = 0.35 + 1.3 * smoothstep(0.25, 0.75, 0.5 * nz(p.xy * 1.3 + vec2(uClock * 0.10, p.z * 0.9)) + 0.5 * nz(p.zy * 2.1 + vec2(7.0 - uClock * 0.13, p.x * 1.2)));
      vec3 pic = textureLod(tPic0, uCrop[0].xy + uCrop[0].zw * q.xy, 4.0).rgb;
      c += pic * smoke * toward(dot(-d, normalize(uEye - p)) * -1.0) / (q.z * q.z + 0.07) * dt;
    }
    c *= uLamp * lifted(0.0);
  }
  for (int i = 1; i < NS; i++) {
    if (!(uFrom[i].w > 0.004)) continue;
    vec2 k = through(uCam, d, uFrom[i].xyz, uAt[i].xyz, uU[i].xyz, uV[i].xyz, far);
    if (k.y <= k.x) continue;
    float dt = (k.y - k.x) / 7.0;
    vec3 f = normalize(cross(uU[i].xyz, uV[i].xyz));
    float deep = dot(uFrom[i].xyz - uAt[i].xyz, f);
    for (int j = 0; j < 7; j++) {
      vec3 p = uCam + d * (k.x + (float(j) + jig) * dt) - uFrom[i].xyz;
      float s = -dot(p, f) / deep;
      if (s < 0.03) continue;
      vec3 h = p / s + uFrom[i].xyz - uAt[i].xyz;
      vec2 q = vec2(dot(h, uU[i].xyz) / dot(uU[i].xyz, uU[i].xyz), dot(h, uV[i].xyz) / dot(uV[i].xyz, uV[i].xyz));
      c += thrown(uU[i].w, cropped(i, q * 0.5 + 0.5)) * 0.35 * toward(dot(d, normalize(p)) * -1.0) / (s * s + 0.15) * dt * uFrom[i].w;
    }
  }
  gl_FragColor = vec4(min(c * uSmoke, vec3(6.0)), 1.0);
}
`;
