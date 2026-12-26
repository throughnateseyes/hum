/** The GLSL the painter and the stage share, and the painter's own library. */

/**
 * Shared with the stage, which declares `uPaper` (Painter.paper) itself. Names are prefixed or few, so they
 * can stand after core/glsl.ts.
 */
export const PAPER_SPAN = 512;
export const SHARED_GLSL = /* glsl */ `
// how high the paper stands at a page point, 0..1 (about 0.5 on average)
float paper(vec2 page) { return texture(uPaper, page / ${PAPER_SPAN.toFixed(1)}).r; }
float paperFibre(vec2 page) { return texture(uPaper, page / ${PAPER_SPAN.toFixed(1)}).g; }
float ptHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 ptHash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
vec2 ptNoise2(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(ptHash2(i), ptHash2(i + vec2(1.0, 0.0)), f.x), mix(ptHash2(i + vec2(0.0, 1.0)), ptHash2(i + 1.0), f.x), f.y) - 0.5;
}
// drawn again: how far, in page units, this drawing's lines are from the last one's. frame: floor(time * rate)
vec2 boil(vec2 page, float frame, float amount) {
  vec2 k = ptHash2(vec2(frame, frame * 1.7 + 3.0)) * 97.0;
  return (ptNoise2(page / 46.0 + k) * 7.0 + ptNoise2(page / 13.0 - k) * 2.4) * amount;
}
// the picture part way through being painted (t 0..1): bare, then blocked in, then finished. Premultiplied
vec4 drawnOn(sampler2D colour, sampler2D info, vec2 uv, float t) {
  vec4 i = texture(info, uv);
  float first = 1.0 - smoothstep(t - 0.004, t + 0.004, i.a * 0.98 + 0.004);
  float last = 1.0 - smoothstep(t - 0.004, t + 0.004, i.r * 0.98 + 0.004);
  vec4 done = texture(colour, uv);
  vec4 block = textureLod(colour, uv, 4.5);
  block *= done.a / max(block.a, 0.02);
  return mix(block, done, last) * first * smoothstep(0.0, 0.004, t);
}
`;

/** the head of every painter shader */
export const HEAD = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D uPaper, uNoise;
#define PI 3.14159265
${SHARED_GLSL}
// four smooth noises at once, 0..1, one cell a unit; repeats every 256
vec4 n4(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return texture(uNoise, (i + f + 0.5) / 256.0);
}
float n1(vec2 p) { return n4(p).r; }
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
// clouds, -1..1
float cloud(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * (n1(p) * 2.0 - 1.0); p = turn(0.7) * p * 2.03 + 19.7; a *= 0.5; }
  return s;
}
vec2 cloud2(vec2 p) {
  vec2 s = vec2(0.0); float a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * (n4(p).ba * 2.0 - 1.0); p = turn(0.7) * p * 2.03 + 19.7; a *= 0.5; }
  return s;
}
vec3 mixPaint(vec3 a, vec3 b, float t) {
  vec3 deep = pow(max(a, 0.02), vec3(1.0 - t)) * pow(max(b, 0.02), vec3(t));
  return mix(a, b, t) * 0.5 + deep * 0.5;
}
float luma3(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
`;

/** a rectangle of the page (uRect) seen through a view of it (uView); v grows down the page */
export const QUAD_VERT = /* glsl */ `
precision highp float;
in vec2 position;
uniform vec4 uRect, uView;
out vec2 vP;
void main() {
  vP = uRect.xy + position * uRect.zw;
  gl_Position = vec4((vP - uView.xy) / uView.zw * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const RIBBON_VERT = /* glsl */ `
precision highp float;
in vec2 position;
in vec2 aRun;   // along the stroke in page units, across it -1..1
in vec4 aHand;  // length, half width, seed, when 0..1
in vec4 aPaint; // colour, load
uniform vec4 uView;
out vec2 vP; out vec2 vRun; out vec4 vHand; out vec4 vPaint;
void main() {
  vP = position; vRun = aRun; vHand = aHand; vPaint = aPaint;
  gl_Position = vec4((position - uView.xy) / uView.zw * 2.0 - 1.0, 0.0, 1.0);
}
`;

/** what the fill, stroke and laying shaders know about the shape */
export const SHAPE = /* glsl */ `
uniform sampler2D uMask;    // r the shape, g softened a little, b softened a lot
uniform sampler2D uField;   // distance to the edge, normal x, y, height
uniform vec4 uBox;          // the tile on the page
uniform vec4 uFieldBox;     // what the field covers
uniform vec4 uFit;          // how much of the mask's texture the tile fills, and its last texel
uniform float uPx;          // pixels a page unit
uniform float uSeed;
uniform vec3 uCol, uInto, uShade, uPaperCol, uLightCol;
uniform vec4 uIntoWay;      // direction, from, to (page units along it)
uniform float uHasInto;
uniform vec3 uLight;        // the way to the light
uniform float uShadeAmt;    // how strongly it is shaded (0: not at all)
uniform float uBlock;       // shaded in two flat tones
uniform float uGrain, uRough, uEdge, uBleed, uVary, uLit;
uniform vec2 uTime;         // when this layer starts, how long it takes

vec2 tileUv(vec2 p) { return (p - uBox.xy) / uBox.zw; }
vec3 maskAt(vec2 p) { return texture(uMask, clamp(tileUv(p) * uFit.xy, vec2(0.0), uFit.zw)).rgb; }
vec4 fieldAt(vec2 p) { return texture(uField, (p - uFieldBox.xy) / uFieldBox.zw); }
float intoAt(vec2 p) { return uHasInto * smoothstep(uIntoWay.z, uIntoWay.w, dot(p, uIntoWay.xy)); }
// when a wide brush gets to this place: across and down, unevenly
float sweep(vec2 p) {
  vec2 q = tileUv(p);
  float s = q.x * 0.35 + q.y * 0.65 + cloud(p / 70.0 + uSeed) * 0.16;
  return uTime.x + uTime.y * clamp(s, 0.0, 1.0);
}
// 0 lit .. 1 turned from the light; y is the highlight
vec2 formRaw(vec2 n) {
  float d = dot(vec3(n, sqrt(max(0.0, 1.0 - dot(n, n)))), uLight);
  return vec2(0.5 - 0.5 * d, d);
}
vec2 formAt(vec2 n) {
  vec2 g = formRaw(n);
  return vec2(mix(smoothstep(0.27, 0.86, g.x), smoothstep(0.50, 0.545, g.x), uBlock), smoothstep(0.84, 1.0, g.y));
}
// the colour with the light on it: brighter and a little toward the light's own colour, still itself
vec3 lift(vec3 c) { return mix(c, 1.0 - (1.0 - c) * (1.0 - 0.42 * uLightCol), 0.85); }
`;
