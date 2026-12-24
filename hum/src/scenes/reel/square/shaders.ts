/**
 * The night square's surfaces. The screens are the only lamps: every surface works out what each of them
 * throws on it (`fromScreens`), and glass and wet stone give them back (`inGlass`, and the square drawn
 * again upside down for the ground). Linear light throughout; the last pass puts it back to the screen's.
 */
import { HEAD, light } from '../light';

/** the most screens there can be */
export const MAX_SCREENS = 9;
const LIGHT = light(MAX_SCREENS);


/** a world position straight through: the meshes' own matrices, then the camera */
const WORLD = /* glsl */ `
varying vec3 vP;
varying vec3 vN;
varying vec3 vL;
`;

/* ───────── the screens ───────── */

export const SCREEN_VERT = /* glsl */ `
precision highp float;
attribute float aI;
#define NS ${MAX_SCREENS}
uniform vec4 uAt[NS], uU[NS], uV[NS];
varying vec3 vP;
varying vec2 vQ;
varying float vI;
void main() {
  int i = int(aI + 0.5);
  vQ = position.xy;
  vI = aI;
  vP = uAt[i].xyz + uU[i].xyz * position.x + uV[i].xyz * position.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}
`;
export const SCREEN_FRAG = /* glsl */ `
${HEAD}
${LIGHT}
varying vec3 vP;
varying vec2 vQ;
varying float vI;
uniform float uWake[NS]; // how far a screen has come on, module by module
uniform float uPitch;    // one lamp of the wall (m)
void main() {
  int i = int(vI + 0.5);
  vec2 q = vQ * 0.5 + 0.5;
  vec2 size = 2.0 * vec2(length(uU[i].xyz), length(uV[i].xyz));
  vec2 m = q * size;
  float slot = uU[i].w;
  // how big one lamp is on the picture being drawn, in its pixels
  vec2 w = fwidth(m);
  float dots = smoothstep(3.0, 7.0, uPitch / max(length(w) * 0.8, 1e-5));
  vec2 cell = m / uPitch;
  vec2 mid = (floor(cell) + 0.5) * uPitch / size;
  vec3 c = picture(slot, cropped(i, q));
  if (dots > 0.0) {
    vec2 f = (fract(cell) - 0.5) * 2.0;
    float r = length(f);
    float lamp = smoothstep(0.86, 0.5, r) * 1.75 + 0.05 * smoothstep(1.3, 0.8, r);
    c = mix(c, picture(slot, cropped(i, mid)) * lamp, dots);
  }
  // the wall is made of square modules, no two quite alike, and they wake one after another
  float unit = max(size.x, size.y) / 16.0;
  vec2 mod2 = floor(m / unit);
  float mine = h21(mod2 + vI * 17.0);
  float wake = smoothstep(mine * 0.86, mine * 0.86 + 0.1, uWake[i]);
  c *= wake * (0.985 + 0.03 * mine);
  vec2 seam = abs(fract(m / unit) - 0.5) * unit;
  float line = smoothstep(0.5 * unit - 0.012 - w.x, 0.5 * unit - 0.004, max(seam.x, seam.y));
  c *= 1.0 - 0.12 * line * smoothstep(0.02, 0.006, w.x);
  c *= uAt[i].w * lifted(slot);
  // switched off it is black glass
  vec3 n = normalize(cross(uU[i].xyz, uV[i].xyz));
  vec3 d = normalize(vP - uCam);
  c += uNight * 0.05 + 0.03 * inGlass(vP + n * 0.05, reflect(d, n), 0.2);
  gl_FragColor = vec4(c, distance(vP, uCam));
}
`;

/* ───────── buildings, frames, posts: boxes ───────── */

export const BOX_VERT = /* glsl */ `
precision highp float;
attribute vec3 aAt;
attribute vec3 aSize;
attribute vec4 aKind; // what it is, its share of lit windows, its seed, its turn about the upright
${WORLD}
varying vec4 vKind;
varying vec3 vSize;
void main() {
  vec3 l = position * aSize;
  float c = cos(aKind.w), s = sin(aKind.w);
  mat3 r = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
  vL = l;
  vP = aAt + r * l;
  vN = r * normal;
  vKind = vec4(aKind.xyz, normal.y);
  vSize = vec3(abs(normal.x) > 0.5 ? l.z : l.x, l.y, 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}
`;
export const BOX_FRAG = /* glsl */ `
${HEAD}
${LIGHT}
${WORLD}
varying vec4 vKind;
varying vec3 vSize;
void main() {
  vec3 n = normalize(vN);
  vec3 d = normalize(vP - uCam);
  float far = distance(vP, uCam);
  vec3 c;
  if (vKind.x > 0.5) {
    // dark painted steel: the frames of the screens, and what holds them up
    c = 0.05 * fromScreens(vP, n, 0.0) + 0.10 * inGlass(vP + n * 0.02, reflect(d, n), 0.5) * pow(1.0 - clamp(dot(-d, n), 0.0, 1.0), 2.0);
    gl_FragColor = vec4(c, far);
    return;
  }
  vec3 lit = fromScreens(vP + n * 0.05, n, 0.12);
  float seed = vKind.z;
  // concrete, darker where the rain runs down it
  float stain = 0.72 + 0.5 * nz(vec2(vSize.x * 1.7 + seed * 40.0, vP.y * 0.16)) * nz(vSize.xy * 0.6 + seed * 9.0);
  c = lit * uStone * 1.25 * stain;
  if (abs(vKind.w) < 0.5) {
    // windows, floor by floor
    vec2 grid = vec2(mix(1.15, 1.9, h11(seed * 7.1)), mix(2.9, 3.4, h11(seed * 3.3)));
    vec2 g = vec2(vSize.x, vP.y - 0.6) / grid;
    vec2 id = floor(g);
    vec2 f = abs(fract(g) - 0.5);
    vec2 w = fwidth(g);
    vec2 half2 = vec2(mix(0.28, 0.44, h11(seed * 5.7)), mix(0.22, 0.34, h11(seed * 9.1)));
    vec2 e = smoothstep(half2 + w, half2 - w * 0.3, f);
    float pane = e.x * e.y * step(0.0, g.y) * smoothstep(0.7, 0.25, max(w.x, w.y));
    float k = h21(id + seed * 31.0);
    // no two panes hang quite straight, so each gives back another bit of the screens
    vec3 nn = normalize(n + 0.035 * (vec3(h21(id + 3.1), h21(id + 7.7), h21(id + 1.3)) - 0.5));
    float fres = 0.12 + 0.88 * pow(1.0 - clamp(dot(-d, nn), 0.0, 1.0), 4.0);
    vec3 glass = uNight * 0.03 + inGlass(vP + n * 0.05, reflect(d, nn), 0.12) * fres * 1.1 + lit * 0.03;
    // someone is still up
    float up = step(1.0 - vKind.y, k);
    float blind = smoothstep(0.0, 0.12, fract(g.y) - 0.5 + half2.y - h21(id + 5.0) * 0.8);
    // (a lamp somewhere in the room, brighter toward the ceiling)
    vec3 room = mix(uWarm, uCold, step(0.8, h21(id + 11.0))) * (0.03 + 0.2 * pow(h21(id + 2.0), 2.0)) * mix(0.35, 1.0, blind) * (0.5 + 0.9 * fract(g.y));
    c = mix(c, glass + room * up, pane);
  }
  // the air between: far things sink into the night, lifted a little by the light
  vec3 air = uNight * 0.9 + thrownAll(uU[0].w) * uAt[0].w * 0.06;
  c = mix(c, air, 1.0 - exp(-far * 0.009));
  gl_FragColor = vec4(c, far);
}
`;

/* ───────── people under umbrellas ───────── */

export const FOLK_VERT = /* glsl */ `
precision highp float;
attribute float aPart; // 0 coat, 1 umbrella, 2 its shaft
attribute vec4 aAt;    // where they stand (x, z), how tall, which way they face
attribute vec4 aSeed;
uniform float uSwing;  // how far everyone nods with the kick
uniform float uClock;
${WORLD}
varying float vPart;
varying vec4 vSeed;
void main() {
  vec3 p = position;
  float nod = uSwing * (0.03 + 0.03 * aSeed.y);
  p.y -= nod * smoothstep(0.0, 1.2, p.y);
  if (aPart > 0.5) {
    // held a little over one shoulder, never quite still
    float a = (aSeed.x - 0.5) * 0.5 + 0.03 * sin(uClock * (0.6 + 0.5 * aSeed.z) + aSeed.w * 6.28);
    vec3 q = p - vec3(0.12, 1.35, 0.0);
    q.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * q.xy;
    p = q + vec3(0.12, 1.35, 0.0);
  } else p.x += 0.012 * sin(uClock * 0.7 + aSeed.w * 6.28) * p.y;
  float c = cos(aAt.w), s = sin(aAt.w);
  mat3 r = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
  vL = p;
  vP = r * (p * aAt.z) + vec3(aAt.x, 0.0, aAt.y);
  vN = r * normal;
  vPart = aPart;
  vSeed = aSeed;
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}
`;
export const FOLK_FRAG = /* glsl */ `
${HEAD}
${LIGHT}
${WORLD}
varying float vPart;
varying vec4 vSeed;
void main() {
  vec3 n = normalize(vN);
  vec3 d = normalize(vP - uCam);
  if (dot(n, d) > 0.0) n = -n;
  vec3 c;
  if (vPart > 0.5 && vPart < 1.5) {
    // the cloth lets some light through: an umbrella in front of a screen glows with it
    vec3 cloth = vSeed.y > 0.82 ? vec3(0.62) : vSeed.y > 0.7 ? uWarm * 0.5 : vec3(0.05, 0.055, 0.065);
    float clear = vSeed.y > 0.7 ? 0.55 : 0.12;
    float a = atan(vL.z, vL.x - 0.12);
    float rib = smoothstep(0.93, 1.0, abs(cos(a * 4.0)));
    vec3 through = fromScreens(vP, -n, 0.35);
    c = cloth * (fromScreens(vP, n, 0.2) + through * clear * 1.6);
    c *= 1.0 - 0.45 * rib;
    float wet = pow(1.0 - clamp(dot(-d, n), 0.0, 1.0), 3.0);
    c += inGlass(vP + n * 0.02, reflect(d, n), 0.35) * (0.05 + 0.5 * wet);
  } else {
    vec3 coat = mix(vec3(0.03, 0.032, 0.04), vec3(0.09, 0.075, 0.06), vSeed.z * vSeed.z);
    c = coat * fromScreens(vP, n, 0.25);
    // the light catches the edge of them
    c += 0.22 * fromScreens(vP, normalize(n + d * 0.9), 0.0) * pow(1.0 - clamp(dot(-d, n), 0.0, 1.0), 2.2);
  }
  gl_FragColor = vec4(c, distance(vP, uCam));
}
`;

/* ───────── the wet ground ───────── */

export const GROUND_VERT = /* glsl */ `
precision highp float;
varying vec3 vP;
void main() { vP = vec3(position.x, 0.0, position.y); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }
`;
export const GROUND_FRAG = /* glsl */ `
${HEAD}
${LIGHT}
varying vec3 vP;
uniform sampler2D tMirror;
uniform float uClock, uRain, uCalm; // rain falling now, and how far the water has settled into a mirror
uniform vec4 uRing;                 // a ring of light running out from the big screen: how far, how strong
/** rings where drops land: the slope of the water */
vec2 rings(vec2 p) {
  vec2 s = vec2(0.0);
  for (int k = 0; k < 2; k++) {
    float size = k == 0 ? 0.55 : 0.9;
    vec2 g = p / size + float(k) * 7.3;
    vec2 id = floor(g);
    float o = h21(id + float(k) * 31.0);
    float t = uClock * (0.9 + 0.5 * o) + o * 9.0;
    vec2 at = 0.5 + 0.44 * (h22(id + floor(t) * 1.7) - 0.5);
    vec2 r = fract(g) - at;
    float d = length(r), a = fract(t);
    float wave = sin((d - a * 0.5) * 46.0) * smoothstep(0.09, 0.0, abs(d - a * 0.5)) * (1.0 - a) * (1.0 - a);
    s += r / max(d, 0.02) * wave * step(h21(id + floor(t) + 3.0), uRain);
  }
  return s;
}
void main() {
  vec3 v = vP - uCam;
  float far = length(v);
  vec3 d = v / far;
  vec2 p = vP.xz;
  // big slabs, a little uneven, with water lying in the low ones
  vec2 slab = vec2(2.4, 1.6);
  vec2 g = p / slab + vec2(0.5 * mod(floor(p.y / slab.y), 2.0), 0.0);
  vec2 id = floor(g), f = abs(fract(g) - 0.5) * slab;
  vec2 fw = fwidth(p);
  float w = max(fw.x, fw.y);
  float gap = max(smoothstep(slab.x * 0.5 - 0.016 - w, slab.x * 0.5 - 0.004, f.x), smoothstep(slab.y * 0.5 - 0.016 - w, slab.y * 0.5 - 0.004, f.y)) * smoothstep(0.2, 0.03, w);
  float low = cloud(p * 0.13) + 0.10 * (h21(id) - 0.5);
  float pool = smoothstep(0.50, 0.42, low - 0.02 - 0.09 * uCalm);
  float grain = nz(p * 9.0) * 0.6 + nz(p * 23.0) * 0.4;
  float rough = mix(mix(0.62, 0.5, grain), 0.05, pool) * mix(1.0, 0.45, uCalm);
  float near = smoothstep(38.0, 4.0, far);
  vec2 slope = rings(p) * (0.35 + 0.65 * pool) * near * 0.09;
  slope += (vec2(nz(p * 1.1 + uClock * 0.22), nz(p * 1.1 + 40.0 - uClock * 0.2)) - 0.5) * 0.010 * pool * (1.0 - 0.7 * uCalm);
  slope += (vec2(nz(p * 7.0), nz(p * 7.0 + 31.0)) - 0.5) * 0.05 * (1.0 - pool) * near;
  slope += (h22(id) - 0.5) * 0.012 * (1.0 - pool);
  slope *= 1.0 - 0.55 * uCalm;
  // the square upside down, broken up by the water: rough stone draws it out toward us
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 back = vec3(0.0);
  float n = 0.0;
  float jig = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float reach = rough * mix(0.34, 0.16, clamp(-d.y * 2.0, 0.0, 1.0));
  for (int k = 0; k < 9; k++) {
    float o = (float(k) + jig) / 9.0 * 2.0 - 1.0;
    vec2 at = uv + vec2(slope.x * 0.9 + o * o * o * reach * 0.12, slope.y * 1.2 + o * reach);
    float wgt = 1.0 - 0.75 * abs(o);
    // what would come from beyond the edge of the picture is left out
    wgt *= smoothstep(-0.02, 0.02, at.y) * smoothstep(1.02, 0.98, at.y) + 0.02;
    back += textureLod(tMirror, clamp(at, 0.002, 0.998), rough * 5.0).rgb * wgt;
    n += wgt;
  }
  back /= n;
  float face = clamp(-d.y, 0.0, 1.0);
  float fres = 0.04 + 0.96 * pow(1.0 - face, 4.0);
  float shine = mix(0.26, 0.55, pool) + fres * mix(0.6, 0.42, pool);
  vec3 lit = fromScreens(vP + vec3(0.0, 0.04, 0.0), normalize(vec3(-slope.x * 3.0, 1.0, -slope.y * 3.0)), 0.0);
  vec3 stone = uStone * (0.34 + 0.3 * grain) * (0.85 + 0.3 * h21(id + 9.0)) * (1.0 - 0.55 * pool) * (1.0 - 0.6 * gap);
  vec3 c = lit * stone + back * shine * (1.0 - 0.6 * gap);
  // the drop runs out across the wet square
  float r = length((p - uAt[0].xz) * vec2(1.0, 0.9));
  float ring = exp(-pow((r - uRing.x) / (0.5 + uRing.x * 0.05), 2.0)) * uRing.y;
  c += thrownAll(uU[0].w) * ring * (0.35 + pool);
  vec3 air = uNight * 0.9 + thrownAll(uU[0].w) * uAt[0].w * 0.018;
  c = mix(c, air, 1.0 - exp(-far * 0.0075));
  gl_FragColor = vec4(c, far);
}
`;

/* ───────── the sky, the rain ───────── */

export const SKY_VERT = /* glsl */ `
precision highp float;
varying vec2 vQ;
void main() { vQ = position.xy; gl_Position = vec4(position.xy, 0.9999, 1.0); }
`;
export const SKY_FRAG = /* glsl */ `
${HEAD}
${LIGHT}
varying vec2 vQ;
uniform mat4 uUnproject;
uniform float uClock;
void main() {
  vec4 a = uUnproject * vec4(vQ, 1.0, 1.0);
  vec3 d = normalize(a.xyz / a.w - uCam);
  float up = max(d.y, 0.02);
  // low cloud, lit from under by whatever is on the screens
  vec2 q = d.xz / (up + 0.18) * 1.4 + uClock * 0.006;
  float c = cloud(q * 1.6);
  vec3 glow = thrownAll(uU[0].w) * uAt[0].w;
  float near = pow(max(dot(normalize(vec3(d.x, d.y * 0.7, d.z)), normalize(vec3(uAt[0].x - uCam.x, 9.0, uAt[0].z - uCam.z))), 0.0), 5.0);
  vec3 col = uNight * (0.75 + 0.9 * c * c) + glow * (0.16 * c * c + 0.45 * near * c * c);
  gl_FragColor = vec4(col, 400.0);
}
`;

export const RAIN_VERT = /* glsl */ `
precision highp float;
attribute vec4 aDrop; // where in the box of rain, and its own number
uniform float uClock, uRain, uFreeze;
uniform vec3 uCam;
uniform vec3 uBox;    // the middle of the rain (x, z) and how far it reaches
varying float vGo;
varying vec3 vP;
varying vec2 vQ;
void main() {
  float fall = 10.0 + 3.0 * aDrop.w;
  float y = 19.0 - mod(aDrop.y * 19.0 + uClock * fall, 19.0);
  vec2 xz = uBox.xy + (aDrop.xz - 0.5) * 2.0 * uBox.z;
  vec3 a = vec3(xz.x + 0.06 * y, y, xz.y);
  vec3 dir = normalize(vec3(0.06, 1.0, 0.0));
  vec3 side = normalize(cross(dir, a - uCam));
  float far = distance(a, uCam);
  // a drop is thinner than a pixel from a few steps away: never narrower than one, only fainter
  float wide = max(0.004, far * 0.0011);
  vP = a + dir * (position.y * 0.55) + side * position.x * wide;
  vQ = position.xy;
  vGo = step(aDrop.w * 0.999, uRain) * smoothstep(1.0, 3.0, far) * 0.004 / wide * smoothstep(60.0, 20.0, far);
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}
`;
export const RAIN_FRAG = /* glsl */ `
${HEAD}
${LIGHT}
varying float vGo;
varying vec3 vP;
varying vec2 vQ;
void main() {
  if (vGo < 0.001) discard;
  vec3 l = fromScreens(vP, normalize(uCam - vP), 1.0) + fromScreens(vP, normalize(vP - uCam), 1.0) * 1.5;
  // (a streak is hardly a pixel wide: at its edge vQ runs past 1)
  gl_FragColor = vec4(l * vGo * max(1.0 - vQ.x * vQ.x, 0.0) * max(1.0 - abs(vQ.y), 0.0) * 0.32, 0.0);
}
`;
