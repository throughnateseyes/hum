/**
 * The pictures an inside shot is made of, back to front:
 *
 *   NEARNESS  how near everything in the frame is, at full size: the clip's small depth map laid over
 *             the frame and pulled to the picture's own edges, with thin dark things against the sky
 *             (cables, branches, poles) put back, which a small map loses
 *   BED       the clip, with layers of it turned into flat fields that keep the light's own shapes
 *   (the words and shapes are drawn over it by the materials below, each point tested against NEARNESS)
 *   FINISH    the whole picture, smeared toward the vanishing point when it jumps, with the flash
 */
import { FULLSCREEN_VERT } from '../core/glsl';

export { FULLSCREEN_VERT };

export const CLIP = /* glsl */ `
uniform sampler2D tFootage;
uniform vec4 uCrop;
// (past the clip's own edge it goes back the way it came: better than its last pixels drawn out)
vec2 clipUv(vec2 f) { return 1.0 - abs(1.0 - abs(uCrop.xy + (f - 0.5) * uCrop.zw)); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
`;

export const NEARNESS = /* glsl */ `
precision highp float;
varying vec2 vUv;
${CLIP}
uniform sampler2D tMapA, tMapB;
uniform float uMapMix, uHasMap;
uniform vec2 uMapSize, uClipTexel;
// how far the picture in each map lies from this frame's (a shaky clip that is held steady)
uniform vec4 uOff;
float mapAt(vec2 q) {
  float b = mix(texture2D(tMapA, q + uOff.xy).r, texture2D(tMapB, q + uOff.zw).r, uMapMix);
  return b * b;
}
void main() {
  if (uHasMap < 0.5) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  vec2 uv = clipUv(vUv);
  vec3 c = texture2D(tFootage, uv).rgb;
  vec2 px = 1.0 / uMapSize;
  vec2 home = (floor(uv * uMapSize) + 0.5) * px;
  float ns[25];
  vec3 cs[25];
  float sum = 0.0, ws = 0.0, sky = 0.0, all = 25.0;
  vec3 skyC = vec3(0.0);
  for (int j = 0; j < 5; j++) for (int i = 0; i < 5; i++) {
    vec2 q = home + vec2(float(i - 2), float(j - 2)) * px;
    float m = mapAt(q);
    vec3 s = texture2D(tFootage, q).rgb;
    vec3 d = s - c;
    vec2 off = (q - uv) * uMapSize;
    float w = exp(-dot(d, d) * 55.0) * exp(-dot(off, off) * 0.32) + 1e-5;
    sum += m * w;
    ws += w;
    float k = step(m, 0.0035);
    sky += k;
    skyC += s * k;
    ns[j * 5 + i] = m;
    cs[j * 5 + i] = s;
  }
  float n = sum / ws;
  // where the small map has both sky and something in front of it, the picture's own colours say which
  // this point is: the sky's, or those of the thing least like the sky
  if (sky > 2.5 && sky < 24.5) {
    skyC /= sky;
    float most = 0.0, m = 0.0, mw = 0.0;
    vec3 thing = skyC;
    for (int k = 0; k < 25; k++) {
      if (ns[k] <= 0.0035) continue;
      vec3 d = cs[k] - skyC;
      float e = dot(d, d);
      m += ns[k] * e;
      mw += e;
      if (e > most) { most = e; thing = cs[k]; }
    }
    vec3 d = thing - skyC;
    float a = dot(c - skyC, d) / max(most, 1e-4);
    n = mix(n, (mw > 0.0 ? m / mw : n) * smoothstep(0.3, 0.6, a), smoothstep(0.006, 0.02, most));
  }
  // something thin and dark against the sky: darker than what is on both sides of it, a little way off
  if (sky > all * 0.3 && n < 0.02) {
    float l = luma(c);
    float thin = 0.0;
    for (int k = 0; k < 8; k++) {
      float a = float(k) * 0.3927;
      vec2 d = vec2(cos(a), sin(a)) * uClipTexel;
      for (int r = 0; r < 2; r++) {
        vec2 o = d * (r == 0 ? 4.5 : 9.0);
        float b = min(luma(texture2D(tFootage, uv + o).rgb), luma(texture2D(tFootage, uv - o).rgb));
        thin = max(thin, smoothstep(0.2, 0.34, (b - l) / (b + 0.08)));
      }
    }
    n = max(n, 0.02 * thin);
  }
  gl_FragColor = vec4(n, 0.0, 0.0, 1.0);
}
`;

export const BED = /* glsl */ `
precision highp float;
varying vec2 vUv;
${CLIP}
uniform sampler2D tNear;
uniform vec2 uTexel, uClipTexel;
uniform vec2 uCuts;
uniform vec3 uField0, uLight0, uField1, uLight1, uFigure, uLine, uInk;
// the depth the new colour has swept to (0 sky .. 1 nearest, as the square root of nearness), and its edge
uniform float uFront, uEdge;
// how far each layer is painted: what is beyond uFarCut, between the cuts, and what is in front
uniform vec3 uPaint;
uniform float uFarCut, uNearCut;
uniform float uFigureK, uGroundK, uGrade, uLineK;
// each colour's word is darker than it: its shades stay light, so the word reads on all of them
uniform float uAiry0, uAiry1;
uniform vec3 uGround;
float near(vec2 f) { return texture2D(tNear, f).r; }
void main() {
  vec2 uv = clipUv(vUv);
  vec3 f = texture2D(tFootage, uv).rgb;
  float n = near(vUv);
  float q = sqrt(n);
  float l = luma(f);
  // the light, softened, so the sky's colour has no grain in it
  float bl = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.7854;
    bl += luma(texture2D(tFootage, uv + vec2(cos(a), sin(a)) * uClipTexel * 2.6).rgb);
    bl += luma(texture2D(tFootage, uv + vec2(cos(a + 0.39), sin(a + 0.39)) * uClipTexel * 5.0).rgb);
  }
  bl = mix(l, bl / 16.0, 0.9);
  float fw = max(fwidth(q), 0.004);
  float swept = smoothstep(uFront + fw, uFront - fw, q);
  vec3 field = mix(uField0, uField1, swept);
  vec3 light = mix(uLight0, uLight1, swept);
  float airy = mix(uAiry0, uAiry1, swept);
  // the picture as it is, held back a little when it is quiet
  vec3 nat = mix(f, f * f * (3.0 - 2.0 * f), 0.4);
  vec3 dim = mix(nat, vec3(l) * vec3(0.88, 0.96, 1.08), 0.35) * 0.6;
  nat = mix(nat, dim, uGrade);
  // the sky as one clean shape: the field, a little lighter where the sky itself is
  vec3 skyC = mix(field, light, smoothstep(uCuts.x, 1.0, bl) * 0.55);
  // everything else printed in the field's colour, dark to light through all its tones, so what is there still reads
  float t = clamp((l - uCuts.x * 0.25) / max(0.12, min(1.0, uCuts.y * 1.3) - uCuts.x * 0.25), 0.0, 1.0);
  t = mix(t, t * t * (3.0 - 2.0 * t), 0.5);
  vec3 deep = mix(mix(field * 0.22, uInk, 0.6), mix(field * 0.34, uInk, 0.42), airy);
  vec3 print = t < 0.5 ? mix(deep, field, t * 2.0) : mix(field, light, t * 2.0 - 1.0);
  bool open = uFarCut < 0.06;
  // the sky ends where something stands in front of it; farther and nearer in a street run into each other
  // (between thin dark things, cables and branches, the depth is a blur of both: what is as light as the sky there is sky)
  float sky = uFarCut * (1.0 + 1.6 * smoothstep(-0.12, 0.02, l - uCuts.y * 0.9));
  float far = open ? 1.0 - smoothstep(sky * 0.92, sky * 1.08, q) : 1.0 - smoothstep(uFarCut * 0.72, uFarCut * 1.12, q);
  if (open && far < 0.99 && l > uCuts.y * 0.8) {
    // a light gap with sky on both sides of it is sky (an edge of a building has it on one side only)
    float gap = 0.0;
    for (int k = 0; k < 8; k++) {
      float a = float(k % 4) * 0.7854 + 0.2;
      vec2 d = vec2(cos(a), sin(a)) * (k < 4 ? 0.02 : 0.045) * uTexel / uTexel.y;
      gap = max(gap, step(max(near(vUv + d), near(vUv - d)), uFarCut * uFarCut * 1.2));
    }
    far = max(far, gap * smoothstep(uCuts.y * 0.8, uCuts.y * 0.95, l));
  }
  float front = smoothstep(uNearCut * 0.9, uNearCut * 1.04, q);
  // the colour thins out toward what is close, which stays as filmed
  float mid = clamp(1.0 - far, 0.0, 1.0) * (1.0 - smoothstep(mix(uFarCut, uNearCut, 0.45), uNearCut, q));
  vec3 c = mix(nat, open ? skyC : print, clamp(far * uPaint.x, 0.0, 1.0));
  c = mix(c, mix(print, uInk, 0.12 * (1.0 - airy)), clamp(mid * uPaint.y, 0.0, 1.0));
  c = mix(c, mix(print, nat, 0.25), front * uPaint.z);
  // the people picked out: they stay as filmed, and what is behind them goes down to a dark print
  c = mix(c, mix(uInk, uFigure, 0.1 + 0.75 * t) * (0.45 + 0.4 * t), (1.0 - front) * uFigureK * (1.0 - far * uPaint.x));
  // the ground: where the picture is as near as flat ground would be there
  float g = uGround.x * vUv.x + uGround.y * vUv.y + uGround.z;
  float on = step(0.0005, g) * (1.0 - smoothstep(0.16, 0.3, abs(n / max(g, 1e-4) - 1.0))) * smoothstep(0.05, 0.13, l);
  vec3 gt = mix(field, uField1, 0.5);
  c = mix(c, gt * (0.32 + l * 1.5), on * uGroundK * (1.0 - front));
  // a line along the edges of things, on a hit
  if (uLineK > 0.001) {
    vec2 d = uTexel * 1.4;
    float e0 = sqrt(near(vUv + vec2(d.x, 0.0))) - sqrt(near(vUv - vec2(d.x, 0.0)));
    float e1 = sqrt(near(vUv + vec2(0.0, d.y))) - sqrt(near(vUv - vec2(0.0, d.y)));
    float e = smoothstep(0.035, 0.09, length(vec2(e0, e1)) / max(0.25, q + 0.12));
    c = mix(c, uLine, e * uLineK);
  }
  // the edge of the sweep, a thin bright front running through the place
  c = mix(c, uLine, uEdge * (1.0 - smoothstep(0.0, 0.016 + fw, abs(q - uFront))) * step(0.0, uFront));
  gl_FragColor = vec4(c, 1.0);
}
`;

/** put into every material drawn in the place: is the point behind something in the picture? */
export const HIDE = /* glsl */ `
uniform sampler2D tNear;
uniform vec2 uRes;
uniform float uZScale;
varying float vW;
float showingAt(vec2 at) {
  float n = texture2D(tNear, at / uRes).r;
  float me = uZScale / vW;
  return 1.0 - smoothstep(me + max(0.0025, 0.05 * me), me + max(0.0055, 0.15 * me), n);
}
float showing() { return showingAt(gl_FragCoord.xy); }
`;

const PLACE_VERT = /* glsl */ `
varying vec2 vUv;
varying float vW;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vW = gl_Position.w;
}
`;

export const MAX_LETTERS = 28;

export const WORD_VERT = PLACE_VERT;
export const WORD_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
${HIDE}
${CLIP}
uniform sampler2D tText;
uniform float uWhole;
uniform vec3 uColor;
uniform float uAlpha, uShade, uBleed, uBleedX;
uniform float uEdges[${MAX_LETTERS}];
uniform float uShow[${MAX_LETTERS}];
uniform float uHide;
uniform sampler2D tBed;
// what goes behind a letter the picture under it would swallow (the palette's ink behind light words, its paper behind dark)
uniform vec3 uAround;
float lum709(vec3 c) { return dot(pow(c, vec3(2.2)), vec3(0.2126, 0.7152, 0.0722)); }
void main() {
  float x = (vUv.x - uBleedX) / (1.0 - 2.0 * uBleedX);
  float s = uShow[0];
  for (int i = 1; i < ${MAX_LETTERS}; i++) if (x > uEdges[i - 1]) s = uShow[i];
  // a letter rises from behind its own baseline
  vec2 q = vec2(vUv.x, vUv.y + (1.0 - s) * 0.9);
  float cut = step(uBleed * 0.4, vUv.y) + step(0.999, s);
  float a = texture2D(tText, q).a * step(q.y, 1.0) * min(cut, 1.0) * uAlpha;
  // the picture just here, a little blurred, against the word's colour: a soft edge in the palette's own
  // ink where they come too close, nothing where the word already reads
  vec2 at = gl_FragCoord.xy / uRes;
  vec2 bl = vec2(0.006 * uRes.y) / uRes;
  vec3 bed = (texture2D(tBed, at).rgb * 2.0 + texture2D(tBed, at + bl).rgb + texture2D(tBed, at - bl).rgb + texture2D(tBed, at + vec2(bl.x, -bl.y)).rgb + texture2D(tBed, at + vec2(-bl.x, bl.y)).rgb) / 6.0;
  float lw = lum709(uColor), lb = lum709(bed);
  float need = smoothstep(3.3, 1.7, (max(lw, lb) + 0.05) / (min(lw, lb) + 0.05));
  float halo = 0.0;
  if (need > 0.01 && uAlpha > 0.0) {
    for (int k = 0; k < 8; k++) {
      float t = float(k) * 0.7854;
      vec2 d = vec2(cos(t) * uBleedX, sin(t) * uBleed);
      halo += texture2D(tText, vUv + d * 0.22).a * 0.085 + texture2D(tText, vUv + d * 0.45).a * 0.06;
    }
    halo = min(1.0, halo) * smoothstep(0.85, 1.0, s) * need * uAlpha;
  }
  float show = showing();
  if (show < 0.99 && uHide > 0.0) {
    // something thin (a cable, a wire) only dims the word, so a lot of them can't cut it to pieces
    float open = 0.0;
    float r = 0.017 * uRes.y;
    for (int k = 0; k < 8; k++) {
      float t = float(k) * 0.7854 + 0.3;
      open += showingAt(gl_FragCoord.xy + vec2(cos(t), sin(t)) * r);
    }
    show = max(show, mix(0.85 * smoothstep(0.52, 0.7, open / 8.0), smoothstep(0.35, 0.55, open / 8.0), uWhole));
    if (uWhole > 0.5 && show < 0.99) {
      // over a bundle of cables, too: what has the word on both sides of it is thin
      float both = 0.0;
      for (int k = 0; k < 4; k++) {
        float t = float(k) * 0.7854;
        vec2 d = vec2(cos(t), sin(t)) * r * 2.1;
        both = max(both, min(showingAt(gl_FragCoord.xy + d), showingAt(gl_FragCoord.xy - d)));
      }
      show = max(show, both * 0.95);
    }
  }
  a *= mix(1.0, show, uHide);
  halo *= mix(1.0, show, uHide) * (1.0 - a);
  if (a + halo < 0.004) discard;
  vec3 c = uColor;
  if (uShade > 0.001) {
    float l = luma(texture2D(tFootage, clipUv(gl_FragCoord.xy / uRes)).rgb);
    c *= mix(1.0, clamp(0.5 + l * 1.35, 0.35, 1.12), uShade);
    a *= mix(1.0, smoothstep(0.03, 0.12, l), uShade * 0.8);
  }
  gl_FragColor = vec4(c * a + uAround * halo, a + halo);
}
`;

/** a drawing cut out and stood in the place: hidden by what is nearer, lit the way the picture is lit there */
export const DRAWN_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
${HIDE}
${CLIP}
uniform sampler2D tText;
uniform float uAlpha, uLight, uHide;
void main() {
  vec4 d = texture2D(tText, vUv);
  // a soft look at the neighbours, so the edge where something crosses it isn't a saw
  float show = showing() * 0.5;
  float r = 0.0016 * uRes.y;
  show += (showingAt(gl_FragCoord.xy + vec2(r, 0.0)) + showingAt(gl_FragCoord.xy - vec2(r, 0.0)) + showingAt(gl_FragCoord.xy + vec2(0.0, r)) + showingAt(gl_FragCoord.xy - vec2(0.0, r))) * 0.125;
  show = mix(1.0, show, uHide);
  float a = d.a * show * uAlpha;
  if (a < 0.004) discard;
  // the light round it, well blurred, and a little of its colour
  vec3 near = vec3(0.0);
  for (int k = 0; k < 8; k++) {
    float t = float(k) * 0.7854;
    near += texture2D(tFootage, clipUv(gl_FragCoord.xy / uRes + vec2(cos(t), sin(t)) * (k < 4 ? 0.02 : 0.05))).rgb;
  }
  near /= 8.0;
  float l = luma(near);
  vec3 lit = clamp(0.48 + l * 1.15, 0.42, 1.1) * mix(vec3(1.0), clamp(near / max(l, 0.06), 0.7, 1.3), 0.35);
  // darker toward its foot, the way anything that stands somewhere is
  lit *= mix(0.86, 1.0, smoothstep(0.0, 0.35, vUv.y));
  vec3 c = d.rgb * mix(vec3(1.0), lit, uLight);
  gl_FragColor = vec4(c * show * uAlpha, a);
}
`;

/** the pool of shade where a drawing meets the ground */
export const SHADOW_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
${HIDE}
uniform float uAlpha;
void main() {
  float r = length((vUv - 0.5) * 2.0);
  float a = (1.0 - smoothstep(0.25, 1.0, r)) * uAlpha * showing();
  if (a < 0.004) discard;
  gl_FragColor = vec4(0.0, 0.0, 0.0, a);
}
`;

/** lines drawn along what is in the picture (sceneLines.ts): flat, hidden by what is nearer */
export const STROKE_VERT = /* glsl */ `
attribute vec4 aColor;
varying vec4 vColor;
varying float vW;
void main() {
  vColor = aColor;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vW = gl_Position.w;
}
`;
export const STROKE_FRAG = /* glsl */ `
precision highp float;
varying vec4 vColor;
${HIDE}
void main() {
  float a = showing() * vColor.a;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor.rgb * a, a);
}
`;

export const FLAT_VERT = PLACE_VERT;
export const FLAT_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
${HIDE}
uniform vec3 uColor;
uniform float uAlpha;
void main() {
  float a = showing() * uAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(uColor * a, a);
}
`;

export const RIBBON_VERT = /* glsl */ `
attribute vec3 aSide;
attribute float aAlong;
uniform float uWidth, uSlide;
varying float vAlong;
varying float vW;
void main() {
  vAlong = aAlong;
  vec3 p = position + aSide * uWidth;
  p.z += uSlide;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  vW = gl_Position.w;
}
`;
export const RIBBON_FRAG = /* glsl */ `
precision highp float;
${HIDE}
varying float vAlong;
uniform vec3 uColor;
uniform float uHead, uTail;
void main() {
  if (vAlong < uHead || vAlong > uTail) discard;
  float a = showing();
  if (a < 0.01) discard;
  vec3 c = gl_FrontFacing ? uColor : uColor * 0.8;
  gl_FragColor = vec4(c * a, a);
}
`;

export const RAYS_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tNear;
uniform vec2 uFrom;
uniform float uAspect, uReach, uTurn, uSeed, uCut;
uniform vec3 uA, uB;
float h(float n) { return fract(sin(n * 91.7 + uSeed * 7.1) * 4375.5); }
void main() {
  vec2 p = (vUv - uFrom) * vec2(uAspect, 1.0);
  float r = length(p);
  float n = 22.0;
  float x = (atan(p.y, p.x) + uTurn) / 6.2831853 * n;
  float i = mod(floor(x), n);
  float f = fract(x);
  float w = 0.16 + 0.5 * h(i);
  float px = n / (6.2831853 * max(r, 1e-3)) * 0.0014;
  float k = smoothstep(0.0, px, f - 0.5 + w * 0.5) * smoothstep(0.0, px, 0.5 + w * 0.5 - f);
  float len = uReach * 2.2 * (0.5 + 0.8 * h(i + 40.0));
  k *= smoothstep(len, len - 0.004, r) * smoothstep(0.05, 0.053, r) * step(0.2, h(i + 9.0));
  k *= 1.0 - smoothstep(uCut, uCut + max(0.002, uCut * 0.2), texture2D(tNear, vUv).r);
  if (k < 0.004) discard;
  gl_FragColor = vec4(mix(uA, uB, step(0.62, h(i + 3.0))) * k, k);
}
`;

export const OVER = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tBed, tOver;
void main() {
  vec4 o = texture2D(tOver, vUv);
  gl_FragColor = vec4(texture2D(tBed, vUv).rgb * (1.0 - o.a) + o.rgb, 1.0);
}
`;

export const FINISH = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tPicture;
uniform vec2 uVp;
uniform float uSmear, uZoom, uFlash;
uniform vec3 uFlashC;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec3 c = vec3(0.0);
  vec2 base = uVp + (vUv - uVp) / uZoom;
  if (uSmear > 0.002) {
    float j = hash(gl_FragCoord.xy);
    for (int i = 0; i < 12; i++) {
      float k = (float(i) + j) / 12.0;
      c += texture2D(tPicture, uVp + (base - uVp) * (1.0 - uSmear * k)).rgb;
    }
    c /= 12.0;
  } else c = texture2D(tPicture, base).rgb;
  gl_FragColor = vec4(mix(c, uFlashC, uFlash), 1.0);
}
`;

/**
 * The picture as the shot's own camera sees it, once it has moved away from the clip's (cameraIds.ts).
 * Each frame point looks back along its ray into the clip as it was: from the nearest it could be to the
 * farthest, the first point of the clip that is at least that near is what it sees. What is near slides
 * further than what is far, and the near things hide what is behind them. Draws the nearness (uMode 0,
 * as near as it now is) or the picture (1).
 */
export const WARP = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tNearSrc, tBedSrc;
// the clip lens's vanishing terms, the slide across in frame units at nearness 1, the turn back, the push
uniform vec2 uE, uA, uC;
uniform float uPush, uMode, uWide;
vec2 back(vec2 base, float n) { return (base * (1.0 - uPush * n) + uA * n - uE) * 0.5 / uWide + 0.5; }
void main() {
  vec2 base = vUv * 2.0 - 1.0 + uE - uC;
  const int N = 40;
  float was = 1.0 + 1.0 / float(N - 1);
  float hit = 0.0;
  for (int i = 0; i < N; i++) {
    float n = 1.0 - float(i) / float(N - 1);
    if (texture2D(tNearSrc, back(base, n)).r >= n) { hit = n; break; }
    was = n;
  }
  // between the last miss and the first hit
  float lo = hit, hi = was;
  for (int i = 0; i < 5; i++) {
    float m = (lo + hi) * 0.5;
    if (texture2D(tNearSrc, back(base, m)).r >= m) lo = m; else hi = m;
  }
  vec2 uv = back(base, lo);
  if (uMode < 0.5) {
    float n = texture2D(tNearSrc, uv).r;
    gl_FragColor = vec4(n / max(0.1, 1.0 - uPush * n), 0.0, 0.0, 1.0);
  } else gl_FragColor = texture2D(tBedSrc, uv);
}
`;
