/**
 * The stage's shaders. All of them write two pictures at once: the picture itself, and the light in it
 * (what glows, spread out afterwards). Both are laid over what is there with the same "over" blending, so
 * something dark in front of a lamp hides its light too.
 */
import { GLSL_COMMON, GLSL_HEADER } from '../../core/glsl';
import { SHARED_GLSL } from '../paint/glsl';

/** numbers of one row of the table that says where every picture stands: 4 texels, read by instance */
export const ROW = 16;
export const TABLE_W = 256;

const TOP = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
`;

/** the camera: from the page of a layer to the frame and back. Frame: x -aspect..aspect, y -1..1, y down */
const CAMERA = /* glsl */ `
uniform vec4 uView;   // the shot's middle on the page, and how far the camera has gone from it
uniform vec4 uLens;   // 1 + the depth it follows, into, half the picture's height, aspect
uniform vec2 uTilt;   // cos, sin
uniform vec2 uFlip;   // clip y = x * y + y (upside down for reflections)
float slideAt(float d) { return min(3.5, uLens.x / d); }
float shrinkAt(float d) { return uLens.z * max(0.02, d - uLens.y) / d; }
vec2 toFrame(vec2 p, float d) {
  vec2 q = (p - uView.xy - uView.zw * slideAt(d)) / shrinkAt(d);
  return vec2(uTilt.x * q.x + uTilt.y * q.y, -uTilt.y * q.x + uTilt.x * q.y);
}
vec2 toPage(vec2 f, float d) {
  vec2 q = vec2(uTilt.x * f.x - uTilt.y * f.y, uTilt.y * f.x + uTilt.x * f.y);
  return q * shrinkAt(d) + uView.xy + uView.zw * slideAt(d);
}
vec4 clipOf(vec2 f) { return vec4(f.x / uLens.w, uFlip.x * -f.y + uFlip.y, 0.0, 1.0); }
`;

const OUT = /* glsl */ `
layout(location = 0) out vec4 oCol;
layout(location = 1) out vec4 oLit;
`;

/* ───────── a painted picture ───────── */

export const ITEM_VERT = /* glsl */ `${TOP}
in vec2 position;
uniform highp sampler2D uTable;
uniform float uRow;
uniform vec4 uBox;       // what the picture covers, in its own space
uniform vec2 uLamp;      // where the light stands on the page
${CAMERA}
out vec2 vP;
out vec2 vPage;
flat out vec4 vA;        // alpha, light, drawn, air
flat out vec4 vB;        // soft (own units), luck, -, own units a page unit
flat out vec2 vLight;    // the way to the light, in its own space
vec4 row(int r, int k) { int i = r * 4 + k; return texelFetch(uTable, ivec2(i % ${TABLE_W}, i / ${TABLE_W}), 0); }
void main() {
  int r = int(uRow) + gl_InstanceID;
  vec4 m = row(r, 0), n = row(r, 1);
  vA = row(r, 2); vB = row(r, 3);
  float pad = vB.x * 1.2;
  vP = uBox.xy - pad + position * (uBox.zw + pad * 2.0);
  vec2 page = vec2(m.x * vP.x + m.z * vP.y, m.y * vP.x + m.w * vP.y) + n.xy;
  vPage = page;
  vec2 mid = uBox.xy + uBox.zw * 0.5;
  vec2 l = uLamp - vec2(m.x * mid.x + m.z * mid.y, m.y * mid.x + m.w * mid.y) - n.xy;
  float det = m.x * m.w - m.y * m.z;
  vec2 li = vec2(m.w * l.x - m.z * l.y, -m.y * l.x + m.x * l.y) * sign(det);
  vLight = li / max(length(li), 1e-4);
  gl_Position = clipOf(toFrame(page, 1.0 + n.z));
}`;

export const ITEM_FRAG = /* glsl */ `${TOP}
uniform sampler2D uPaper;
${SHARED_GLSL}
uniform sampler2D uPic, uInfo;
uniform vec4 uBox;
uniform vec3 uAir;
uniform float uAll;       // how solid the whole group is
uniform vec3 uBoil;       // which drawing, how much each differs
uniform float uRake;      // how much the light catches the paint
uniform float uPx;        // texels a unit of its own space
in vec2 vP;
in vec2 vPage;
flat in vec4 vA;
flat in vec4 vB;
flat in vec2 vLight;
${OUT}
void main() {
  vec2 p = vP;
  if (uBoil.y > 0.0) p += boil(vP * vB.w, uBoil.x + floor(vB.y * 31.0), uBoil.y) / max(vB.w, 1e-3);
  vec2 uv = (p - uBox.xy) / uBox.zw;
  vec4 c;
  vec4 info;
  if (vB.x > 0.0) {
    // out of focus: a disc of reads from a smaller copy
    float lod = max(0.0, log2(vB.x * uPx * 0.55));
    // (while it is being drawn, only the strokes that are down already)
    bool part = vA.z < 0.999;
    c = part ? drawnOn(uPic, uInfo, uv, vA.z) : textureLod(uPic, uv, lod);
    info = textureLod(uInfo, uv, max(0.0, lod - 1.0));
    float n = 1.0;
    float a0 = ptHash(gl_FragCoord.xy) * 6.2832;
    for (int i = 1; i < 13; i++) {
      float a = a0 + float(i) * 2.39996;
      vec2 o = vec2(cos(a), sin(a)) * sqrt(float(i) / 12.0) * vB.x;
      vec2 u = uv + o / uBox.zw;
      vec2 e = step(abs(u - 0.5), vec2(0.5));
      c += (part ? drawnOn(uPic, uInfo, u, vA.z) : textureLod(uPic, u, lod)) * e.x * e.y;
      n += 1.0;
    }
    c /= n;
  } else {
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) discard;
    c = vA.z < 0.999 ? drawnOn(uPic, uInfo, uv, vA.z) : texture(uPic, uv);
    info = texture(uInfo, uv);
    if (uRake > 0.0) {
      vec2 st = vLight / max(uPx, 0.01) * 1.6 / uBox.zw;
      float h = texture(uInfo, uv + st).b - texture(uInfo, uv - st).b;
      c.rgb *= 1.0 - clamp(h * uRake, -0.22, 0.22);
    }
  }
  if (c.a < 0.002) discard;
  float lit = clamp(info.g, 0.0, 1.0);
  // far things take the colour of the air; a light shines through it
  c.rgb = mix(c.rgb, uAir * c.a, vA.w * (1.0 - 0.6 * lit));
  c.rgb += c.rgb * max(vA.y, -1.0) * mix(0.55, 1.0, lit);
  float all = vA.x * uAll;
  oCol = c * all;
  oLit = vec4(c.rgb * clamp(lit * (1.0 + vA.y) + max(vA.y, 0.0) * 0.35, 0.0, 1.0), c.a) * all;
}`;

/* ───────── layers that fill the frame ───────── */

export const FULL_VERT = /* glsl */ `${TOP}
in vec2 position;
${CAMERA}
out vec2 vUv;
out vec2 vFrame;
void main() {
  vUv = position;
  vec2 at = position.xy * 2.0 - 1.0;
  // it always covers the frame; upside down, it is what it looks at that is turned over
  vFrame = vec2(at.x * uLens.w, (uFlip.y - at.y) / uFlip.x);
  gl_Position = vec4(at, 0.0, 1.0);
}`;

const LIBRARY = `#define varying in
#define texture2D texture
${GLSL_HEADER.replace('precision highp float;', '')}
uniform sampler2D uPaper;
${GLSL_COMMON}
${SHARED_GLSL}
// (written without its octaves often enough)
float fbm(vec2 p) { return fbm(p, 5); }
float tfbm(vec2 p) { return tfbm(p, 5); }
`;

const colourDecls = (names: string[]) => names.map((n) => `uniform vec3 c_${n};`).join('\n');

export interface Written {
  source: string;
  /** lines before the written code starts, to say where in it an error is */
  before: number;
  /** how many lines it is */
  lines: number;
}
const joined = (head: string, code: string, tail: string): Written => ({ source: `${head}\n${code}\n${tail}`, before: head.split('\n').length, lines: code.split('\n').length });

/** a written layer: `vec4 layer(vec2 page, vec2 uv)`, straight alpha */
export const layerFrag = (code: string, names: string[]): Written =>
  joined(
    `${TOP}${LIBRARY}${colourDecls(names)}
${CAMERA}
uniform float uDepth, uAll, uVeilAmount, uBright;
uniform vec3 uVeil;
uniform vec4 uShift;
in vec2 vFrame;
${OUT}
float giveLight = 0.0;`,
    code,
    `void main() {
  vec2 page = (toPage(vFrame, uDepth) - uShift.xy) / uShift.zw;
  vec4 c = layer(page, (page + vec2(1600.0, 800.0)) / vec2(3200.0, 1600.0));
  if (any(isnan(c)) || any(isinf(c))) c = vec4(0.0);
  c = clamp(c, 0.0, 1.0);
  float lit = clamp(giveLight, 0.0, 1.0);
  c.rgb = mix(c.rgb, uVeil, uVeilAmount * (1.0 - 0.6 * lit)) * (1.0 + uBright);
  c.a *= uAll;
  oCol = vec4(c.rgb * c.a, c.a);
  oLit = vec4(c.rgb * lit * c.a, c.a);
}`,
  );

/** light over what is behind it, screened on */
export const LIGHT_FRAG = /* glsl */ `${TOP}
uniform sampler2D uPaper;
${SHARED_GLSL}
${CAMERA}
uniform float uDepth, uAll, uTime;
uniform vec4 uBeam;    // from, to
uniform vec4 uShift;
uniform float uRadius, uIsBeam;
uniform vec3 uColour;
in vec2 vFrame;
${OUT}
void main() {
  vec2 p = (toPage(vFrame, uDepth) - uShift.xy) / uShift.zw;
  // its edge is painted, not airbrushed
  p += ptNoise2(p / 90.0 + uTime * 0.02) * uRadius * 0.22 + ptNoise2(p / 17.0) * uRadius * 0.05;
  float v;
  if (uIsBeam > 0.5) {
    vec2 a = uBeam.xy, ab = uBeam.zw - uBeam.xy;
    float len = max(length(ab), 1.0);
    vec2 dir = ab / len;
    vec2 q = p - a;
    float along = dot(q, dir) / len;
    float wide = uRadius * mix(0.18, 1.0, clamp(along, 0.0, 1.2));
    float off = abs(dot(q, vec2(-dir.y, dir.x))) / wide;
    v = smoothstep(1.0, 0.25, off) * smoothstep(-0.03, 0.03, along) * (1.0 - smoothstep(0.55, 1.15, along)) * mix(1.0, 0.6, along);
  } else {
    float d = length(p - uBeam.xy) / uRadius;
    v = exp(-d * d * 2.4) * smoothstep(1.35, 0.8, d);
  }
  v *= 0.9 + 0.2 * paper(p);
  vec3 c = clamp(uColour * v * uAll, 0.0, 1.0);
  oCol = vec4(c, 0.0);
  oLit = vec4(c * 0.12, 0.0);
}`;

/** what stands above a line, upside down below it */
export const MIRROR_FRAG = /* glsl */ `${TOP}
uniform sampler2D uPaper, uPic, uLit, uMask;
${SHARED_GLSL}
${CAMERA}
uniform float uDepth, uAll, uTime, uLine, uRipple, uHasMask, uTint2;
uniform vec4 uMaskBox;
uniform vec3 uTint;
in vec2 vFrame;
in vec2 vUv;
${OUT}
void main() {
  vec2 page = toPage(vFrame, uDepth);
  float down = page.y - uLine;
  float in1 = smoothstep(0.0, 2.0, down);
  if (uHasMask > 0.5) {
    vec2 m = (page - uMaskBox.xy) / uMaskBox.zw;
    vec2 e = step(abs(m - 0.5), vec2(0.5));
    in1 = texture(uMask, m).a * e.x * e.y;
  }
  if (in1 < 0.004) discard;
  // the nearer the water the longer its ripples
  float near = 0.35 + clamp(abs(down) / 420.0, 0.0, 1.6);
  vec2 w = ptNoise2(vec2(page.x / (190.0 * near), page.y / (11.0 * near) - uTime * 0.55)) + 0.6 * ptNoise2(vec2(page.x / (70.0 * near) + 9.0, page.y / (5.0 * near) + uTime * 0.8));
  vec2 off = vec2(w.x * 0.055, w.y * 0.028) * uRipple * near;
  vec2 uv = clamp(vUv + off, 0.002, 0.998);
  vec4 c = texture(uPic, uv);
  vec3 lit = texture(uLit, uv).rgb;
  float crest = smoothstep(0.32, 0.5, w.x) * uRipple;
  c.rgb = mix(c.rgb / max(c.a, 0.02), uTint, uTint2);
  c.rgb += (c.rgb * 0.35 + uTint * 0.1) * crest;
  float a = in1 * uAll;
  oCol = vec4(c.rgb * a, a);
  oLit = vec4(lit * 0.7 * a, a);
}`;

/** the bare page, and a group laid down as one */
export const FILL_FRAG = /* glsl */ `${TOP}
uniform vec3 uColour;
${OUT}
void main() { oCol = vec4(uColour, 1.0); oLit = vec4(0.0, 0.0, 0.0, 1.0); }`;

export const GROUP_FRAG = /* glsl */ `${TOP}
uniform sampler2D uPic, uLit;
uniform float uAll;
in vec2 vUv;
${OUT}
void main() {
  oCol = texture(uPic, vUv) * uAll;
  oLit = texture(uLit, vUv) * uAll;
}`;

/* ───────── the finished picture ───────── */

/** light spreads: `uStep` one texel along or across, sized to the frame's height so every output glows alike */
export const SPREAD_FRAG = /* glsl */ `${TOP}
uniform sampler2D uPic;
uniform vec2 uStep;
in vec2 vUv;
out vec4 oCol;
void main() {
  vec3 s = texture(uPic, vUv).rgb * 0.196;
  s += (texture(uPic, vUv + uStep * 1.411).rgb + texture(uPic, vUv - uStep * 1.411).rgb) * 0.2969;
  s += (texture(uPic, vUv + uStep * 3.294).rgb + texture(uPic, vUv - uStep * 3.294).rgb) * 0.0945;
  s += (texture(uPic, vUv + uStep * 5.176).rgb + texture(uPic, vUv - uStep * 5.176).rgb) * 0.0106;
  oCol = vec4(s, 1.0);
}`;

export const lastFrag = (finish: string | undefined, names: string[]): Written =>
  joined(
    `${TOP}${LIBRARY}${colourDecls(names)}
${CAMERA}
uniform sampler2D uPic, uNear, uWide;
uniform float uGrain, uZoom, uLampAmount;
uniform vec3 uLampCol, uDarkCol;
uniform vec2 uLamp;
in vec2 vFrame;
out vec4 oCol;
#define HAS_FINISH ${finish ? 1 : 0}`,
    finish ?? '',
    `void main() {
  vec2 page = toPage(vFrame, 1.0);
  vec3 col = texture(uPic, vUv).rgb;
  // light comes from one place: a little warmer and brighter towards it, deeper away from it
  float d = length(page - uLamp) / 1500.0;
  float lamp = exp(-d * d * 1.8);
  col = mix(col, col * mix(uDarkCol, vec3(1.0), 0.72), uLampAmount * 0.55 * (1.0 - lamp));
  col += (1.0 - col) * uLampCol * uLampAmount * 0.07 * lamp;
  vec3 near = texture(uNear, vUv).rgb, wide = texture(uWide, vUv).rgb;
  vec3 glow = clamp(near * 0.75 + wide * 1.0, 0.0, 1.0);
  col = col + glow * (1.0 - clamp(col, 0.0, 1.0) * 0.75);
  // the paper, fixed to the page. Close up there is always finer grain to see
  float z = max(0.0, log2(max(uZoom, 0.25)) + 1.0);
  float s = exp2(floor(z));
  float g = mix(paper(page * s), paper(page * s * 2.0 + 71.0), fract(z)) - 0.5;
  float l = luma(clamp(col, 0.0, 1.0));
  col *= 1.0 + g * uGrain * (0.34 - 0.14 * l);
  col += g * uGrain * 0.025;
#if HAS_FINISH
  vec3 done = finish(clamp(col, 0.0, 1.0), page, vUv);
  if (!(any(isnan(done)) || any(isinf(done)))) col = done;
#endif
  col += (ptHash(gl_FragCoord.xy) - 0.5) / 255.0;
  oCol = vec4(clamp(col, 0.0, 1.0), 1.0);
}`,
  );
