/**
 * What the reel scenes' shaders share: noise, and the light of the pictures. Each picture is a rectangle
 * that shines (a screen, or a projected picture on a wall): `fromScreens` is what they all throw on a
 * surface, `inGlass` what is seen of them in something smooth. Linear light throughout.
 */
import { PICTURES } from './reel';

export const HEAD = /* glsl */ `
precision highp float;
#define PI 3.14159265359
uniform sampler2D uNoiseTex;
uniform vec2 uRes;
uniform vec3 uCam;
uniform vec3 uNight, uStone, uWarm, uCold; // the palette: sky, stone, lit windows, far lamps
float h11(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float nz(vec2 x) { vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return texture2D(uNoiseTex, (i + f + 0.5) / 256.0).r; }
float cloud(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * nz(p); p = mat2(0.82, 0.57, -0.57, 0.82) * p * 2.03 + 17.1; a *= 0.5; } return s; }
`;

/** pictures as lamps: `n` rectangles, each showing one of them */
export const light = (n: number) => /* glsl */ `
#define NS ${n}
uniform vec4 uAt[NS];   // centre, how bright (0 off)
uniform vec4 uU[NS];    // half its width along it, the picture it shows
uniform vec4 uV[NS];    // half its height up it, how much of its light reaches the square
uniform vec4 uCrop[NS]; // the part of the picture it shows
${PICTURES}
vec2 cropped(int i, vec2 q) { return uCrop[i].xy + uCrop[i].zw * q; }

/** what the screens throw on a surface; wrap lets it round the edges of soft things */
vec3 fromScreens(vec3 p, vec3 n, float wrap) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < NS; i++) {
    float on = uAt[i].w * uV[i].w;
    if (on < 0.002) continue;
    vec3 u = uU[i].xyz, v = uV[i].xyz, r = p - uAt[i].xyz;
    float uu = dot(u, u), vv = dot(v, v);
    vec3 face = cross(u, v) / sqrt(uu * vv);
    float d = dot(r, face);
    if (d < 0.02) continue;
    vec2 q = clamp(vec2(dot(r, u) / uu, dot(r, v) / vv), -1.0, 1.0);
    vec3 l = uAt[i].xyz + 0.7 * (u * q.x + v * q.y) - p;
    float d2 = dot(l, l);
    l /= sqrt(d2);
    float area = 4.0 * sqrt(uu * vv);
    float e = area * max(-dot(l, face), 0.0) * max((dot(n, l) + wrap) / (1.0 + wrap), 0.0) / (PI * d2 + area);
    // close to it, the colours of the nearest part; further off, all of them together
    q *= 1.0 - smoothstep(0.0, 1.6, d / sqrt(uu));
    sum += thrown(uU[i].w, cropped(i, q * 0.5 + 0.5)) * e * on;
  }
  return sum;
}
/** the screens seen in a pane of glass */
vec3 inGlass(vec3 p, vec3 d, float rough) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < NS; i++) {
    float on = uAt[i].w;
    if (on < 0.002) continue;
    vec3 u = uU[i].xyz, v = uV[i].xyz;
    float uu = dot(u, u), vv = dot(v, v);
    vec3 face = cross(u, v);
    float dn = dot(d, face);
    if (dn > -1e-4) continue;
    float t = dot(uAt[i].xyz - p, face) / dn;
    if (t < 0.0) continue;
    vec3 r = p + d * t - uAt[i].xyz;
    vec2 q = vec2(dot(r, u) / uu, dot(r, v) / vv);
    vec2 e = smoothstep(vec2(1.0 + rough), vec2(1.0 - rough), abs(q));
    if (e.x * e.y > 0.0) sum += thrown(uU[i].w, cropped(i, clamp(q, -1.0, 1.0) * 0.5 + 0.5)) * e.x * e.y * on;
  }
  return sum;
}
`;

