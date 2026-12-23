/**
 * The marble machine's light: one studio, shared by every part.
 *
 * Colours are worked out in linear light and put back at the very end (LENS_FRAG). A key light throws
 * the machine's shadow (a shadow map, softer the further it falls) and each marble's own shadow is worked
 * out exactly from the sphere, so it tightens to a point as the marble comes down on something. Metal,
 * lacquer and glass reflect a plain studio: three light panels, the room and the plinth.
 */
export const MAX_NEAR = 36;

export const STUDIO = /* glsl */ `
#ifndef SCRIM
#define SCRIM 0.55
#endif
#define NM ${MAX_NEAR}
uniform vec4 uM[NM];    // every marble in play: centre, radius
uniform vec4 uMc[NM];   // its colour (linear), and what it is: 0 metal, 1 glass, 2 lamp, 3 enamel
uniform int uMn;
uniform vec3 uKeyDir, uKey, uSky, uGround;
uniform vec3 uRoom, uPanel, uPlinthLit;
uniform vec4 uPlinthBox; // half width, back z, front z, thickness
uniform vec4 uDrumBox;   // x, z, radius, underside
uniform sampler2D uShadow;
uniform mat4 uShadowMat;
uniform float uShadowTexel, uLamps, uSpot;

float lightPanel(vec3 d, vec3 n, vec3 u, vec2 half2, float soft) {
  float z = dot(d, n);
  if (z <= 0.02) return 0.0;
  vec3 w = cross(n, u);
  vec2 q = abs(vec2(dot(d, u), dot(d, w)) / z) - half2;
  vec2 e = 1.0 - smoothstep(vec2(-soft), vec2(soft), q);
  return e.x * e.y;
}

/** the studio seen in a surface: rough blurs it */
vec3 studio(vec3 p, vec3 d, float rough) {
  float s = 0.03 + rough * 0.9;
  vec3 c = mix(uRoom * 0.25, uRoom * 1.05, smoothstep(-0.5 - s, 0.35 + s, d.y));
  c *= 1.0 + 0.6 * smoothstep(0.2, -0.9, d.z) * (1.0 - rough);
  float a = lightPanel(d, normalize(vec3(-0.42, 0.8, 0.42)), normalize(vec3(0.88, 0.47, 0.0)), vec2(0.62, 0.3), s);
  float b = lightPanel(d, normalize(vec3(-0.93, 0.12, 0.34)), vec3(0.0, 1.0, 0.0), vec2(1.1, 0.3), s);
  float e = lightPanel(d, normalize(vec3(0.9, 0.28, -0.33)), vec3(0.0, 1.0, 0.0), vec2(1.1, 0.2), s);
  // a great pale scrim hung over the back of the set, fading toward the camera: what lies flat is lit by it
  float o = lightPanel(d, normalize(vec3(0.12, 0.62, -0.78)), vec3(0.988, 0.0, 0.152), vec2(1.7, 0.5), 0.35 + s);
  float k = 1.0 / (1.0 + 2.6 * rough);
  o *= 0.55 + 0.45 * smoothstep(0.55, -0.5, d.x);
  c += uPanel * (a * 1.0 + b * 0.55 + e * 0.75 + o * SCRIM) * k;
  if (d.y < -0.001 && p.y > 0.0) {
    vec2 q = p.xz - d.xz * (p.y / d.y);
    float soft = 0.06 + rough * 1.5;
    float in1 = smoothstep(uPlinthBox.x + soft, uPlinthBox.x - soft, abs(q.x)) * smoothstep(uPlinthBox.y - soft, uPlinthBox.y + soft, q.y) * smoothstep(uPlinthBox.z + soft, uPlinthBox.z - soft, q.y);
    c = mix(c, uPlinthLit, in1);
  }
  return c;
}

float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

/** the machine's own shadow: a wider blur the further away the thing that throws it is */
float castShadow(vec3 p, vec3 n) {
  vec4 q = uShadowMat * vec4(p + n * 0.03, 1.0);
  vec3 s = q.xyz * 0.5 + 0.5;
  if (s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0 || s.z > 1.0) return 1.0;
  float a0 = ign(gl_FragCoord.xy) * TAU;
  float near = 0.0, cnt = 0.0;
  for (int i = 0; i < 8; i++) {
    float r = sqrt((float(i) + 0.5) / 8.0) * uShadowTexel * 26.0;
    float a = a0 + float(i) * 2.39996;
    float z = texture2D(uShadow, s.xy + vec2(cos(a), sin(a)) * r).r;
    if (z < s.z - 0.0006) { near += s.z - z; cnt += 1.0; }
  }
  if (cnt < 0.5) return 1.0;
  float spread = clamp(near / cnt * 420.0, 1.6, 24.0) * uShadowTexel;
  float lit = 0.0;
  for (int i = 0; i < 18; i++) {
    float r = sqrt((float(i) + 0.5) / 18.0) * spread;
    float a = a0 + float(i) * 2.39996;
    lit += step(s.z - 0.0006, texture2D(uShadow, s.xy + vec2(cos(a), sin(a)) * r).r);
  }
  return lit / 18.0;
}

struct Surface { vec3 p, n, v, alb; float metal, rough, coat, occ; vec3 hot; };

/** light on a surface. A marble passes its own centre and radius, so it skips itself; the room passes -1: no marble is near enough to matter */
vec3 shade(Surface s, vec3 self, float selfR) {
  float ndl = dot(s.n, uKeyDir);
  float lit = max(ndl, 0.0);
  // the key light is a wide soft pool: it falls away from the machine
  float pool = mix(1.0, smoothstep(15.0, 3.5, length(s.p.xz * vec2(0.82, 1.0) - vec2(0.0, 0.0))), uSpot);
  vec3 key = uKey * lit * pool;
  if (lit > 0.0) key *= castShadow(s.p, s.n);
  float occ = s.occ;
  vec3 lamps = vec3(0.0);
  vec3 r = reflect(-s.v, s.n);
  vec3 seen = studio(s.p, r, s.rough);
  float gloss = max(s.metal, s.coat);
  for (int i = 0; i < NM; i++) {
    if (i >= uMn || selfR < 0.0) break;
    vec4 m = uM[i];
    vec3 d = m.xyz - s.p;
    float d2 = dot(d, d);
    if (selfR > 0.0 && dot(m.xyz - self, m.xyz - self) < 1e-5) continue;
    vec4 mc = uMc[i];
    float dist = sqrt(d2);
    float nd = dot(s.n, d) / dist;
    float r2 = m.w * m.w;
    if (mc.w > 1.5 && mc.w < 2.5) lamps += mc.rgb * uLamps * r2 / (d2 + r2 * 0.6) * max(nd * 0.8 + 0.2, 0.0);
    else occ *= 1.0 - clamp(r2 / d2, 0.0, 1.0) * clamp(nd * 0.75 + 0.3, 0.0, 1.0) * 0.85;
    // its shadow: the ray to the light passes this close to its middle
    float b = dot(d, uKeyDir);
    if (b > 0.0 && lit > 0.0 && !(mc.w > 1.5 && mc.w < 2.5)) {
      float off = sqrt(max(d2 - b * b, 0.0));
      float pen = m.w * 0.06 + b * 0.055;
      float cover = (1.0 - smoothstep(m.w - pen, m.w + pen, off)) * min(1.0, r2 / (pen * pen));
      if (mc.w > 0.5 && mc.w < 1.5) {
        // glass lets its colour through, gathered into a bright spot
        float focus = exp(-off * off / (r2 * 0.12)) * smoothstep(m.w * 5.0, m.w * 1.2, b);
        key *= mix(vec3(1.0), mc.rgb * (0.4 + 2.6 * focus), cover);
      } else key *= 1.0 - cover;
    }
    // and its reflection
    if (gloss > 0.02) {
      float c = dot(d, r);
      if (c > 0.0) {
        float off = sqrt(max(d2 - c * c, 0.0));
        float pen = m.w * 0.05 + c * s.rough * 0.7 + 0.004;
        float cover = (1.0 - smoothstep(m.w - pen, m.w + pen, off)) * min(1.0, r2 / (pen * pen));
        vec3 look = mc.rgb * (mc.w > 1.5 && mc.w < 2.5 ? 2.2 : 0.75) + uPanel * 0.05;
        seen = mix(seen, look, cover);
      }
    }
  }
  vec3 amb = mix(uGround, uSky, s.n.y * 0.5 + 0.5) * occ;
  vec3 dif = s.alb * (1.0 - s.metal) * (key + amb + lamps);
  float fr = pow(1.0 - max(dot(s.n, s.v), 0.0), 5.0);
  vec3 f0 = mix(vec3(0.04), s.alb, s.metal);
  vec3 f = f0 + (max(vec3(1.0 - s.rough), f0) - f0) * fr;
  // the key light itself, on anything with a shine
  vec3 h = normalize(uKeyDir + s.v);
  float pw = mix(900.0, 12.0, sqrt(s.rough));
  float spec = pow(max(dot(s.n, h), 0.0), pw) * (pw + 8.0) / 40.0;
  vec3 col = dif + f * gloss * (seen * mix(0.45, 1.0, occ) + min(key * spec, vec3(5.0)) + lamps * s.metal * 0.6);
  return min(col + s.hot, vec3(9.0));
}
`;

/* ───────────────────────── the parts ───────────────────────── */

export const PART_VERT = /* glsl */ `
varying vec3 vP, vN, vL;
uniform vec4 uBend;   // how far its middle dips, half its length, how far it tips, 0
void main() {
  vec3 q = position;
  float x = q.x / max(uBend.y, 0.01);
  q.y += uBend.x * (1.0 - x * x) + uBend.z * x;
  vec4 w = modelMatrix * vec4(q, 1.0);
  vP = w.xyz;
  vL = position;
  vec3 n = normal;
  n.x += n.y * uBend.x * 2.0 * x / max(uBend.y, 0.01);
  vN = mat3(modelMatrix) * n;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export const PART_FRAG = /* glsl */ `
varying vec3 vP, vN, vL;
uniform vec3 uAlb, uHot;
uniform float uMetal, uRough, uCoat, uGrain, uSeed, uHotSpread;
void main() {
  Surface s;
  s.p = vP;
  s.n = normalize(vN);
  s.v = normalize(cameraPosition - vP);
  s.alb = uAlb;
  s.metal = uMetal;
  s.rough = uRough;
  s.coat = uCoat;
  s.occ = 1.0;
  if (uGrain > 1.5) {
    // plaster: a trowelled surface, barely there
    float a = tfbm(vP.xz * 1.3 + vP.y * 1.7 + uSeed, 4);
    float b = tnoise(vP.xz * 21.0 + vP.y * 17.0);
    s.alb *= 0.93 + 0.1 * a + 0.03 * b;
    s.n = normalize(s.n + 0.05 * (vec3(tnoise(vP.xy * 5.0 + 3.1), tnoise(vP.yz * 5.0), tnoise(vP.xz * 5.0)) - 0.5));
  } else if (uGrain > 0.5) {
    // wood: long grain along x, cathedral arches where the cut runs through the rings
    vec3 q = vL + uSeed * 7.0;
    float warp = tfbm(vec2(q.x * 0.22, q.z * 0.9 + q.y * 0.9), 4);
    float ring = (q.z * 1.15 + q.y * 0.8) * 1.5 + warp * 4.2 + 0.5 * sin(q.x * 0.35);
    float g = 0.5 + 0.5 * sin(ring * 6.2831);
    g = pow(g, 1.6);
    float fine = tnoise(vec2(q.x * 2.4, (q.z + q.y) * 60.0));
    float pore = smoothstep(0.62, 0.95, tnoise(vec2(q.x * 5.0, (q.z - q.y) * 120.0)));
    float cloud = tfbm(vec2(q.x * 0.5, q.z * 0.7 + q.y), 3);
    s.alb *= mix(0.78, 1.12, g) * mix(0.84, 1.12, fine) * (0.8 + 0.4 * cloud) * (1.0 - 0.4 * pore);
    s.rough = clamp(uRough + 0.12 * (fine - 0.5) + 0.1 * pore, 0.05, 1.0);
  } else if (uMetal > 0.5) {
    // brushed the long way
    float brush = tnoise(vec2(vL.x * 46.0 + uSeed * 9.0, vL.z * 1.1)) + 0.6 * tnoise(vec2(vL.x * 110.0, vL.z * 2.3 + uSeed));
    float flat1 = smoothstep(0.7, 0.98, abs(s.n.y));
    s.alb *= 1.0 + flat1 * 0.26 * (brush - 0.8);
    s.rough = clamp(uRough * (0.8 + 0.5 * tfbm(vP.xy * 1.7 + vP.z, 3) + flat1 * 0.3 * (brush - 0.8)), 0.03, 1.0);
  }
  // a rod two pixels wide turns through half a circle from one pixel to the next: shade it as one tone,
  // or its highlights break into beads
  vec3 turnX = dFdx(vN), turnY = dFdy(vN);
  float thin = smoothstep(0.25, 0.9, sqrt(dot(turnX, turnX) + dot(turnY, turnY)));
  s.n = normalize(mix(s.n, normalize(s.v + vec3(0.0, 0.0, 0.35)), thin * 0.92));
  s.rough = mix(s.rough, max(s.rough, 0.6), thin);
  // dark where the parts stand on the plinth, and under the drum
  if (vP.y < 0.05 && s.n.y > 0.5) {
    float d = length(vP.xz - uDrumBox.xy) - uDrumBox.z;
    s.occ *= mix(0.25, 1.0, smoothstep(-0.5, 0.9, d));
  }
  if (vP.y < -0.02) s.occ *= mix(0.55, 1.0, smoothstep(-uPlinthBox.w, 0.0, vP.y));
  s.hot = uHot * (uHotSpread > 0.0 ? (0.22 + exp(-dot(vL.xz, vL.xz) / (uHotSpread * uHotSpread))) : 1.0);
  vec3 c = shade(s, vec3(0.0), 0.0);
  gl_FragColor = vec4(c, distance(cameraPosition, vP));
}
`;

/** the drum's skin: a taut sheet pressed down where marbles strike it, ringing after */
export const SKIN_COMMON = /* glsl */ `
uniform vec4 uHit[4];   // x, z on the skin, how far it is pressed now, how wide the marble is
uniform vec4 uRing[4];  // how far the middle swings now, how old the strike is (s), its force, 0
uniform float uSkinR;
float skinAt(vec2 p) {
  float y = 0.0;
  float edge = 1.0 - dot(p, p) / (uSkinR * uSkinR);
  for (int i = 0; i < 4; i++) {
    vec2 d = p - uHit[i].xy;
    float l = length(d);
    if (uHit[i].z < -0.0001) {
      // from the marble straight to the rim, like a tent hung upside down
      vec2 u = l > 1e-4 ? d / l : vec2(1.0, 0.0);
      float b = dot(uHit[i].xy, u);
      float rim = -b + sqrt(max(b * b + uSkinR * uSkinR - dot(uHit[i].xy, uHit[i].xy), 1e-4));
      float w = uHit[i].w * 0.55;
      float t = clamp((sqrt(l * l + w * w) - w) / max(sqrt(rim * rim + w * w) - w, 1e-3), 0.0, 1.0);
      y += uHit[i].z * (1.0 - t) * (1.0 - 0.35 * t);
    }
    y += uRing[i].x * edge;
    float age = uRing[i].y;
    if (age < 1.2 && uRing[i].z > 0.0) {
      // a ripple runs out to the rim and back
      float far = age * 5.2;
      float q = (l - far) * 7.0;
      y += 0.034 * uRing[i].z * exp(-q * q * 0.35) * sin(q * 1.6) * exp(-age * 3.4) * clamp(edge * 4.0, 0.0, 1.0);
    }
  }
  return y;
}
`;

export const SKIN_VERT = /* glsl */ `
varying vec3 vP;
varying vec2 vQ;
${SKIN_COMMON}
void main() {
  vQ = position.xz;
  vec3 q = position;
  q.y += skinAt(vQ);
  vec4 w = modelMatrix * vec4(q, 1.0);
  vP = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export const SKIN_FRAG = /* glsl */ `
varying vec3 vP;
varying vec2 vQ;
${SKIN_COMMON}
uniform vec3 uAlb, uLantern;
uniform vec4 uMarks[24];  // where the hardest strikes so far landed, how plain they are, how wide
uniform float uCoat, uRough;
void main() {
  float e = 0.012;
  float h0 = skinAt(vQ);
  vec3 n = normalize(vec3(h0 - skinAt(vQ + vec2(e, 0.0)), e, h0 - skinAt(vQ + vec2(0.0, e))));
  Surface s;
  s.p = vP;
  s.n = n;
  s.v = normalize(cameraPosition - vP);
  float r = length(vQ) / uSkinR;
  float mottle = tfbm(vQ * 1.6 + 4.0, 4);
  s.alb = uAlb * (0.9 + 0.16 * mottle) * (1.0 - 0.12 * smoothstep(0.86, 1.0, r));
  // a fine ring drawn on the skin, where the maker centred it
  s.alb *= 1.0 - 0.28 * smoothstep(0.008, 0.002, abs(r - 0.62)) - 0.28 * smoothstep(0.008, 0.002, abs(r - 0.6));
  for (int i = 0; i < 24; i++) {
    vec4 m = uMarks[i];
    if (m.z <= 0.0) break;
    float d = length(vQ - m.xy) / m.w;
    s.alb *= 1.0 - m.z * (0.5 * smoothstep(1.0, 0.2, d) + 0.5 * smoothstep(0.16, 0.0, abs(d - 0.9)));
  }
  s.metal = 0.0;
  s.rough = uRough;
  s.coat = uCoat;
  s.occ = mix(0.6, 1.0, smoothstep(1.0, 0.93, r));
  // light from inside, brightest round what has just struck it
  vec3 hot = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    float l = length(vQ - uHit[i].xy);
    float age = uRing[i].y;
    if (age > 2.0) continue;
    float ring = exp(-pow((l - age * 5.2) * 3.4, 2.0)) * exp(-age * 3.5);
    hot += uLantern * uRing[i].z * (exp(-l * l * 1.1) * exp(-age * 4.0) + 0.7 * ring);
  }
  s.hot = hot * s.alb;
  vec3 c = shade(s, vec3(0.0), 0.0);
  gl_FragColor = vec4(c, distance(cameraPosition, vP));
}
`;

/** the room: floor and wall in one sweep */
export const ROOM_FRAG = /* glsl */ `
varying vec3 vP, vN, vL;
uniform vec3 uAlb, uHot;
uniform vec4 uGlow; // where the light on the wall sits (x, y), how wide, how strong
uniform vec4 uSun; // daylight through a tall window: where it falls on the wall (x, y), its size, how strong
void main() {
  Surface s;
  s.p = vP;
  s.n = normalize(vN);
  s.v = normalize(cameraPosition - vP);
  s.alb = uAlb;
  s.metal = 0.0;
  s.rough = 1.0;
  s.coat = 0.0;
  // under and round the plinth
  vec2 q = abs(vP.xz - vec2(0.0, 0.5 * (uPlinthBox.y + uPlinthBox.z))) - vec2(uPlinthBox.x, 0.5 * (uPlinthBox.z - uPlinthBox.y));
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  s.occ = mix(0.12, 1.0, smoothstep(-0.4, 2.6, d + (vP.y + uPlinthBox.w + 0.4) * 1.5));
  s.hot = vec3(0.0);
  vec3 c = shade(s, vec3(0.0), -1.0);
  vec2 g = (vP.xy - uGlow.xy) / uGlow.z;
  c += uAlb * uGlow.w * exp(-dot(g, g)) * smoothstep(-2.0, -8.0, vP.z);
  if (uSun.w > 0.0) {
    vec2 w = (vP.xy - uSun.xy) / uSun.z;
    w.x += w.y * 0.32;
    // three panes, soft from the distance they have come
    vec2 pane = abs(vec2(fract(w.x * 1.5 + 0.5) - 0.5, w.y));
    float on = (1.0 - smoothstep(0.36, 0.47, pane.x)) * (1.0 - smoothstep(0.92, 1.12, pane.y)) * step(abs(w.x), 1.0);
    c += uAlb * vec3(1.0, 0.93, 0.8) * uSun.w * on * smoothstep(-4.0, -8.0, vP.z);
  }
  gl_FragColor = vec4(c, distance(cameraPosition, vP));
}
`;

/* ───────────────────────── the marbles ───────────────────────── */

export const MARBLE_VERT = /* glsl */ `
attribute vec4 aAt;    // centre, radius
attribute vec4 aTurn;  // which way up it is
attribute vec4 aTone;  // colour (linear), kind
varying vec3 vP;
varying vec4 vAt, vTurn, vTone;
void main() {
  vec3 w = aAt.xyz + position * aAt.w;
  vP = w;
  vAt = aAt;
  vTurn = aTurn;
  vTone = aTone;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}
`;

export const MARBLE_FRAG = /* glsl */ `
varying vec3 vP;
varying vec4 vAt, vTurn, vTone;
vec3 turnBack(vec3 v, vec4 q) { return v + 2.0 * cross(-q.xyz, cross(-q.xyz, v) + q.w * v); }
void main() {
  vec3 n = normalize(vP - vAt.xyz);
  float r = vAt.w;
  Surface s;
  s.p = vAt.xyz + n * r;
  s.n = n;
  s.v = normalize(cameraPosition - s.p);
  s.alb = vTone.rgb;
  s.metal = 0.0;
  s.rough = 0.04;
  s.coat = 1.0;
  s.occ = 1.0;
  s.hot = vec3(0.0);
  vec3 local = turnBack(n, vTurn);
  if (vTone.w < 0.5) {
    s.metal = 1.0;
    s.rough = 0.05 + 0.05 * tfbm(local.xy * 3.0 + local.z * 2.0, 3);
    // a fine turned line round its middle, so you can see it roll
    float l = abs(local.y);
    s.alb *= 1.0 - 0.55 * smoothstep(0.03, 0.018, abs(l - 0.05));
    s.occ = 0.8 + 0.2 * smoothstep(0.0, 0.3, l);
  } else if (vTone.w > 2.5) {
    // enamel, with one pale band
    float band = smoothstep(0.17, 0.155, abs(local.y + 0.02));
    s.alb = mix(s.alb, mix(vec3(0.82, 0.76, 0.66), s.alb, 0.12), band);
    s.rough = 0.06;
  } else if (vTone.w < 1.5) {
    s.alb = vec3(0.0);
  } else {
    float edge = max(dot(n, s.v), 0.0);
    // light through thick frosted glass: a bright heart, a clear skin, one slow swirl
    float swirl = 0.5 + 0.5 * sin(local.y * 5.0 + 2.2 * sin(local.x * 2.3) + 1.7 * local.z);
    s.hot = vTone.rgb * (0.35 + 1.9 * edge * edge) * (0.78 + 0.3 * swirl) + (vTone.rgb * 0.5 + 0.5) * 0.95 * pow(edge, 4.0) * max(max(vTone.r, vTone.g), vTone.b);
    s.alb *= 0.2;
  }
  vec3 c = shade(s, vAt.xyz, r);
  if (vTone.w > 0.5 && vTone.w < 1.5) {
    // glass: bend the view through it, colour it by how far it travels, and catch the ribbon inside
    vec3 t = refract(-s.v, n, 0.667);
    float chord = 2.0 * r * max(dot(t, -n), 0.0);
    vec3 p2 = s.p + t * chord;
    vec3 n2 = (p2 - vAt.xyz) / r;
    vec3 t2 = refract(t, -n2, 1.5);
    if (dot(t2, t2) < 0.1) t2 = reflect(t, -n2);
    vec3 behind = studio(p2, t2, 0.05);
    vec3 thick = pow(max(vTone.rgb, vec3(0.004)), vec3(0.75 * chord / r));
    vec3 body = behind * thick;
    vec3 mid = turnBack((s.p + t * chord * 0.5 - vAt.xyz) / r, vTurn);
    vec3 far = turnBack((s.p + t * chord * 0.72 - vAt.xyz) / r, vTurn);
    float a = mid.y * 2.6, b = far.y * 2.6;
    float rib = smoothstep(0.2, 0.05, abs(mid.x * cos(a) + mid.z * sin(a))) * smoothstep(0.8, 0.5, length(mid));
    float rib2 = smoothstep(0.2, 0.05, abs(far.x * cos(b + 1.6) + far.z * sin(b + 1.6))) * smoothstep(0.85, 0.5, length(far));
    float up = max(dot(uKeyDir, vec3(0.0, 1.0, 0.0)), 0.0);
    vec3 lit = uKey * 0.35 * up + uSky * 0.8;
    body = mix(body, mix(vTone.rgb, vec3(1.0), 0.6) * lit, rib * 0.7);
    body = mix(body, vTone.rgb * lit * 1.3, rib2 * 0.7);
    // light gathers on the side away from the lamp
    body += vTone.rgb * uKey * 0.5 * pow(max(dot(-n, uKeyDir), 0.0), 3.0);
    float fr = 0.04 + 0.96 * pow(1.0 - max(dot(n, s.v), 0.0), 5.0);
    c += body * (1.0 - fr);
  }
  gl_FragColor = vec4(min(c, vec3(9.0)), distance(cameraPosition, s.p));
}
`;

/** what a fast marble leaves on the film while the shutter is open */
export const STREAK_VERT = /* glsl */ `
attribute vec4 aFrom;  // where it was, radius
attribute vec4 aTo;    // where it is, how strong
attribute vec3 aHue;
varying vec2 vQ;
varying vec4 vHue;
varying float vLen;
void main() {
  vec4 a = viewMatrix * vec4(aFrom.xyz, 1.0);
  vec4 b = viewMatrix * vec4(aTo.xyz, 1.0);
  vec2 d = b.xy - a.xy;
  float l = length(d);
  vec2 u = l > 1e-4 ? d / l : vec2(0.0, 1.0);
  vec2 w = vec2(-u.y, u.x);
  float r = aFrom.w;
  vec4 c = mix(a, b, position.y);
  c.xy += w * position.x * r;
  vQ = position.xy;
  vLen = l / r;
  vHue = vec4(aHue, aTo.w);
  gl_Position = projectionMatrix * c;
}
`;
export const STREAK_FRAG = /* glsl */ `
varying vec2 vQ;
varying vec4 vHue;
varying float vLen;
void main() {
  float across = sqrt(max(1.0 - vQ.x * vQ.x, 0.0));
  float a = vHue.a * pow(clamp(vQ.y, 0.0, 1.0), 1.4) * across;
  gl_FragColor = vec4(vHue.rgb, a);
}
`;

export const DEPTH_VERT = /* glsl */ `
void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
export const DEPTH_FRAG = /* glsl */ `
void main() { gl_FragColor = vec4(1.0); }
`;

/* ───────────────────────── the lens ───────────────────────── */

const IGN2 = /* glsl */ `
float ign2(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;

/** focus: what is nearer or further than the subject spreads into soft discs */
export const FOCUS_FRAG = /* glsl */ `
${IGN2}
uniform sampler2D tScene;
uniform float uFocus, uOpen, uMaxBlur;
float blurOf(float z) { return clamp(uOpen * (z - uFocus) / max(z, 0.1), -1.0, 1.0) * uMaxBlur; }
void main() {
  vec4 here = texture2D(tScene, vUv);
  float mine = abs(blurOf(here.a));
  vec3 c = here.rgb;
  float n = 1.0;
  float widest = mine;
  if (uMaxBlur > 0.4) {
    // the same pattern at every pixel: turning it from pixel to pixel beads thin bright lines
    float a = 0.4;
    vec2 px = 1.0 / uResolution;
    // where the blur is wide, read a softer copy, so a thin rod can't fall between the samples
    float lod = clamp(log2(max(0.4 * mine, 1.0)), 0.0, 1.8);
    for (int i = 0; i < 56; i++) {
      float r = sqrt((float(i) + 0.6) / 56.0) * uMaxBlur;
      a += 2.39996323;
      vec4 t = textureLod(tScene, vUv + vec2(cos(a), sin(a)) * r * px, lod);
      float b = abs(blurOf(t.a));
      if (t.a > here.a) b = min(b, mine * 1.6);
      float m = smoothstep(r - 1.0, r + 1.0, b);
      c += mix(c / n, t.rgb, m);
      n += 1.0;
      widest = max(widest, m * b);
    }
    c /= n;
  }
  gl_FragColor = vec4(c, widest);
}
`;

/** the last of the grain out of the blur, a little falling off to the corners, and back from linear light to the screen */
export const PRINT_FRAG = /* glsl */ `
${IGN2}
uniform sampler2D tFocus;
uniform float uExpose, uFade;
void main() {
  vec4 here = texture2D(tFocus, vUv);
  vec3 c = here.rgb;
  float soft = smoothstep(0.8, 3.0, here.a);
  if (soft > 0.0) {
    vec2 px = (0.7 + 0.085 * min(here.a, 12.0)) / uResolution;
    vec3 sum = c;
    float n = 1.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      if (x == 0 && y == 0) continue;
      vec4 t = texture2D(tFocus, vUv + vec2(float(x), float(y)) * px);
      float w = smoothstep(0.5, 2.5, t.a);
      sum += t.rgb * w;
      n += w;
    }
    c = mix(c, sum / n, soft);
  }
  c *= uExpose;
  vec2 v = (vUv - 0.5) * vec2(min(uAspect, 1.3), min(1.0 / uAspect, 1.3));
  c *= 1.0 - uFade * smoothstep(0.25, 0.95, length(v) * 1.15);
  // bright light rolls off instead of clipping
  vec3 over = max(c - 0.62, 0.0);
  c = min(c, vec3(0.62)) + 0.38 * (1.0 - exp(-over / 0.38));
  c = pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));
  c += (ign2(gl_FragCoord.xy + 7.0) - 0.5) / 255.0;
  gl_FragColor = vec4(c, 1.0);
}
`;
