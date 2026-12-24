import * as THREE from 'three';
import type { FrameContext, ParamDef, SceneDef, TrackAnalysis } from '../../core/types';
import { bool, num } from '../../core/uniforms';
import { TONEMAP_LIB } from '../nature/volume';
import { Coverage, type Setup } from '../three/coverage';
import { Story } from '../three/story';
import { BACKDROP_VERT, makeBackdrop, makeMaterial, stepDt, syncMaterial } from '../three/common';
import { GLASS_LIB } from './lib';

/**
 * Shatter: a leaded window that breaks on the drop and builds itself again as a new window.
 *
 *   - each window is real pieces of glass (a mesh per pattern, one polygon per pane): irregular
 *     cathedral panes, a rose of rings, angled strips or a Mondrian of rectangles, cycling
 *   - every pane carries its own copper-foil rim, so a flying piece still reads as cut glass. Glass is
 *     shaded for real as it turns: light from behind tinted by the thickness it passes through (more
 *     at a slant), Fresnel reflection of the room and a key light that glints off tumbling shards
 *   - behind the window is the light itself, seen only through the cracks and the gaps
 *
 * Music: whole, the window breathes: kicks push a scatter of panes forward and light them, and every
 * new section re-colours it with panes turning over in a wave. A build makes it tremble and the
 * cracks between panes open and glow. The drop bursts it outward from the point of impact into a
 * slow-motion cloud of tumbling shards that kicks keep nudging, and when the part ends the pieces of
 * a new window fly in from behind the viewer and land one by one, each with a flash.
 *
 * The Story setting (see lifeOf below): the song opens on a plain leaded window at night, a few big panes lit
 * by the moon. Day comes up behind it as the song builds. Each time the window breaks it is mended with gold:
 * the seams run gold from where it was struck, further with every break, and the glass is cut finer. The
 * window that ends the song is always the rose, gold in every join, whole, in full sun.
 */

/*
 * The camera setups of the directed camera (three/coverage.ts), measured against the window so they fit any
 * frame. Whole, the window is all there is, so no setup looks past its edge.
 */
type Cam =
  | 'x' // across the window, -1 the left edge .. 1 the right
  | 'y' // up it, the same way
  | 'z' // back from it: 1 is where the window just fills the frame
  | 'yaw' // + looks left
  | 'pitch' // + looks up
  | 'fov'
  | 'roll';

const SETUPS: Setup<Cam>[] = [
  {
    // the whole window, square on
    id: 'window',
    size: 1,
    serves: { reveal: 3, glow: 3, drift: 2, fury: 2, aftermath: 1 },
    from: { x: 0, y: 0, z: 0.98, yaw: 0, pitch: 0, fov: 38, roll: 0 },
    to: { z: 0.88 },
  },
  {
    // a few panes, near enough to see into the glass
    id: 'panes',
    size: 5,
    serves: { hush: 3, ache: 3, float: 2, aftermath: 2 },
    from: { x: -0.42, y: 0.3, z: 0.42, yaw: -0.12, pitch: 0.05, fov: 26, roll: 0 },
    to: { x: -0.16, y: 0.18, yaw: 0.06, pitch: 0 },
  },
  {
    // raking along it, the light catching the foil
    id: 'rake',
    size: 3,
    serves: { drift: 3, rush: 3, ache: 2, glow: 2, float: 1 },
    from: { x: -0.92, y: -0.12, z: 0.28, yaw: -0.88, pitch: 0.06, fov: 27, roll: 0.06 },
    to: { x: -0.62, y: 0, yaw: -0.76, pitch: 0, roll: 0 },
  },
  {
    // closing on the middle as the cracks open
    id: 'close',
    size: 4,
    move: 'creep',
    serves: { held: 3, lift: 3 },
    from: { x: 0.12, y: -0.08, z: 0.78, yaw: 0.05, pitch: 0.02, fov: 36, roll: 0 },
    to: { x: 0, y: 0, z: 0.34, yaw: 0, pitch: 0, roll: 0.07 },
  },
  {
    // the drop: thrown back by it, the pieces coming past the lens
    id: 'blast',
    size: 2,
    move: 'settle',
    serves: { release: 3, fury: 1 },
    from: { x: 0, y: -0.1, z: 0.4, yaw: 0, pitch: 0.06, fov: 66, roll: -0.08 },
    to: { z: 0.74, y: -0.04, pitch: 0.02, fov: 44, roll: 0 },
  },
  {
    // up at it from below
    id: 'below',
    size: 3,
    serves: { fury: 3, release: 1, rush: 2, glow: 2, float: 2, reveal: 1 },
    from: { x: 0.3, y: -0.86, z: 0.32, yaw: 0.16, pitch: 0.72, fov: 38, roll: -0.08 },
    to: { x: 0.1, y: -0.7, yaw: 0.06, pitch: 0.58, roll: 0 },
  },
];

const params: ParamDef[] = [
  { id: 'panes', label: 'Panes', group: 'Shape', type: 'number', min: 30, max: 220, step: 1, default: 110, hint: 'Roughly how many pieces of glass in a window' },
  { id: 'lead', label: 'Foil', group: 'Shape', type: 'number', min: 0.3, max: 2.5, step: 0.01, default: 1, hint: 'Width of the dark rim round each piece' },
  { id: 'force', label: 'Burst', group: 'Reactivity', type: 'number', min: 0.2, max: 2, step: 0.01, default: 1, hint: 'How hard the drop throws the pieces' },
  { id: 'hold', label: 'Float', group: 'Motion', type: 'number', min: 2, max: 20, step: 0.1, default: 9, hint: 'Longest the pieces float before a new window gathers (seconds; a new part gathers it sooner)' },
  { id: 'shots', label: 'Directed camera', group: 'Motion', type: 'bool', default: false, hint: 'Cuts between camera angles with the song: close on a few panes in the quiet, closing on the cracks through a build, thrown back by the drop' },
  { id: 'story', label: 'Story', group: 'Motion', type: 'bool', default: false, hint: 'One window across the song: plain and moonlit at first, mended with more gold each time it breaks while day comes up behind it, whole and sunlit at the end' },
  { id: 'pop', label: 'Kick pop', group: 'Reactivity', type: 'number', min: 0, max: 1.5, step: 0.01, default: 1 },
  { id: 'exposure', label: 'Exposure', group: 'Color', type: 'number', min: 0.4, max: 2, step: 0.01, default: 1 },
];

/* ───────────────────────── patterns (CPU) ───────────────────────── */

interface Poly {
  pts: number[];
  t: number;
}

type Rnd = () => number;
const mulberry = (seed: number): Rnd => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** keep the side of a polygon where nx*x + ny*y <= d (Sutherland–Hodgman, one plane) */
function clip(pts: number[], nx: number, ny: number, d: number): number[] {
  const out: number[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i += 2) {
    const ax = pts[i];
    const ay = pts[i + 1];
    const j = (i + 2) % n;
    const bx = pts[j];
    const by = pts[j + 1];
    const da = nx * ax + ny * ay - d;
    const db = nx * bx + ny * by - d;
    if (da <= 0) out.push(ax, ay);
    if (da <= 0 !== db <= 0) {
      const t = da / (da - db);
      out.push(ax + (bx - ax) * t, ay + (by - ay) * t);
    }
  }
  return out;
}
const clipRect = (pts: number[], hw: number, hh: number) => clip(clip(clip(clip(pts, 1, 0, hw), -1, 0, hw), 0, 1, hh), 0, -1, hh);
const rect = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, x1, y0, x1, y1, x0, y1];

/** the window's design: a composition value 0..1 per pane */
function composer(rnd: Rnd, hw: number, hh: number) {
  const mode = Math.floor(rnd() * 3);
  const cx = (rnd() - 0.5) * hw;
  const cy = (rnd() - 0.5) * hh;
  const a = rnd() * Math.PI * 2;
  const R = Math.hypot(hw, hh);
  return (x: number, y: number) => {
    if (mode === 0) return Math.min(1, Math.hypot(x - cx, y - cy) / R);
    if (mode === 1) return Math.min(1, Math.max(0, ((x * Math.cos(a) + y * Math.sin(a)) / R) * 0.9 + 0.5));
    const ang = Math.atan2(y - cy, x - cx) / (Math.PI * 2) + 0.5;
    return Math.min(1, 0.5 * Math.abs(((ang * 3) % 1) - 0.5) * 2 + 0.5 * (Math.hypot(x - cx, y - cy) / R));
  };
}

function voronoi(rnd: Rnd, hw: number, hh: number, n: number): Poly[] {
  const cols = Math.max(2, Math.round(Math.sqrt((n * hw) / hh)));
  const rows = Math.max(2, Math.round(n / cols));
  const sx = (2 * hw) / cols;
  const sy = (2 * hh) / rows;
  const seeds: number[] = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) seeds.push(-hw + (i + 0.5 + (rnd() - 0.5) * 0.85) * sx, -hh + (j + 0.5 + (rnd() - 0.5) * 0.85) * sy);
  const reach = 3.2 * Math.max(sx, sy);
  const comp = composer(rnd, hw, hh);
  const out: Poly[] = [];
  for (let i = 0; i < seeds.length; i += 2) {
    const px = seeds[i];
    const py = seeds[i + 1];
    let pts = rect(-hw, -hh, hw, hh);
    for (let j = 0; j < seeds.length && pts.length >= 6; j += 2) {
      if (j === i) continue;
      const qx = seeds[j];
      const qy = seeds[j + 1];
      if (Math.abs(qx - px) > reach || Math.abs(qy - py) > reach) continue;
      pts = clip(pts, qx - px, qy - py, (qx * qx + qy * qy - px * px - py * py) / 2);
    }
    if (pts.length >= 6) out.push({ pts, t: comp(px, py) });
  }
  return out;
}

function rose(rnd: Rnd, hw: number, hh: number, n: number): Poly[] {
  const out: Poly[] = [];
  const R = Math.hypot(hw, hh) * 1.02;
  const r0 = Math.min(hw, hh) * 0.12;
  const rings = Math.max(4, Math.round(Math.sqrt(n) * 0.75));
  const g = Math.pow(R / r0, 1 / rings);
  // the oculus
  const oc: number[] = [];
  for (let k = 0; k < 14; k++) oc.push(Math.cos((k / 14) * Math.PI * 2) * r0, Math.sin((k / 14) * Math.PI * 2) * r0);
  out.push({ pts: oc, t: 0.05 });
  const toff = rnd() * 0.3;
  for (let k = 0; k < rings; k++) {
    const ra = r0 * Math.pow(g, k);
    const rb = ra * g;
    const segs = Math.max(6, Math.round((Math.PI * 2 * (ra + rb) * 0.5) / ((rb - ra) * (0.9 + rnd() * 0.8))));
    const off = rnd() * Math.PI * 2;
    const ringT = Math.min(1, k / (rings - 1)) * 0.85 + toff;
    for (let s = 0; s < segs; s++) {
      const a0 = off + (s / segs) * Math.PI * 2;
      const a1 = off + ((s + 1) / segs) * Math.PI * 2;
      const pts: number[] = [];
      for (let m = 0; m <= 2; m++) {
        const a = a0 + ((a1 - a0) * m) / 2;
        pts.push(Math.cos(a) * ra, Math.sin(a) * ra);
      }
      for (let m = 2; m >= 0; m--) {
        const a = a0 + ((a1 - a0) * m) / 2;
        pts.push(Math.cos(a) * rb, Math.sin(a) * rb);
      }
      const c = clipRect(pts, hw, hh);
      if (c.length >= 6) out.push({ pts: c, t: Math.min(1, ringT + (s % 2) * 0.12) });
    }
  }
  return out;
}

function strips(rnd: Rnd, hw: number, hh: number, n: number): Poly[] {
  const out: Poly[] = [];
  const ang = (rnd() - 0.5) * 0.9;
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const R = Math.hypot(hw, hh);
  const w = (2 * R) / Math.max(6, Math.round(Math.sqrt(n) * 1.3));
  const comp = composer(rnd, hw, hh);
  for (let u = -R; u < R; ) {
    const sw = w * (0.6 + rnd() * 0.8);
    const slant = (rnd() - 0.5) * 0.9;
    for (let v = -R - rnd() * w * 3; v < R; ) {
      const L = w * (1.5 + rnd() * 4.5);
      // a parallelogram in strip space, cut on the slant
      const q = [u, v, u + sw, v + sw * slant, u + sw, v + L + sw * slant, u, v + L];
      const pts: number[] = [];
      for (let i = 0; i < 8; i += 2) pts.push(q[i] * ca - q[i + 1] * sa, q[i] * sa + q[i + 1] * ca);
      const c = clipRect(pts, hw, hh);
      if (c.length >= 6) {
        const mx = (u + sw / 2) * ca - (v + L / 2) * sa;
        const my = (u + sw / 2) * sa + (v + L / 2) * ca;
        out.push({ pts: c, t: comp(mx, my) * 0.7 + rnd() * 0.25 });
      }
      v += L;
    }
    u += sw;
  }
  return out;
}

function mondrian(rnd: Rnd, hw: number, hh: number, n: number): Poly[] {
  const out: Poly[] = [];
  const comp = composer(rnd, hw, hh);
  const minS = Math.sqrt((4 * hw * hh) / n) * 1.1;
  const split = (x0: number, y0: number, x1: number, y1: number, depth: number) => {
    const w = x1 - x0;
    const h = y1 - y0;
    if (depth > 12 || (Math.max(w, h) < minS * (0.7 + rnd() * 0.8) && depth > 1)) {
      // now and then a rectangle cut on its diagonal
      if (rnd() < 0.12) {
        out.push({ pts: [x0, y0, x1, y0, x1, y1], t: comp(x0 + w * 0.6, y0 + h * 0.4) });
        out.push({ pts: [x0, y0, x1, y1, x0, y1], t: Math.min(1, comp(x0 + w * 0.4, y0 + h * 0.6) + 0.3) });
      } else out.push({ pts: rect(x0, y0, x1, y1), t: comp((x0 + x1) / 2, (y0 + y1) / 2) });
      return;
    }
    const t = 0.25 + rnd() * 0.5;
    if (w > h * (0.6 + rnd() * 0.8)) {
      const s = x0 + w * t;
      split(x0, y0, s, y1, depth + 1);
      split(s, y0, x1, y1, depth + 1);
    } else {
      const s = y0 + h * t;
      split(x0, y0, x1, s, depth + 1);
      split(x0, s, x1, y1, depth + 1);
    }
  };
  split(-hw, -hh, hw, hh, 0);
  return out;
}

const KINDS = [voronoi, rose, strips, mondrian];

/** one window as a mesh: a fan of triangles per pane, everything a pane needs on its vertices */
function buildGeometry(polys: Poly[], rnd: Rnd) {
  let nTri = 0;
  for (const p of polys) nTri += p.pts.length / 2;
  const pos = new Float32Array(nTri * 9);
  const cen = new Float32Array(nTri * 9);
  const dice = new Float32Array(nTri * 12);
  const edge = new Float32Array(nTri * 3);
  let v = 0;
  for (const p of polys) {
    const m = p.pts.length / 2;
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < m; i++) {
      cx += p.pts[i * 2];
      cy += p.pts[i * 2 + 1];
    }
    cx /= m;
    cy /= m;
    // inradius: nearest edge to the centre
    let inr = 1e9;
    for (let i = 0; i < m; i++) {
      const ax = p.pts[i * 2] - cx;
      const ay = p.pts[i * 2 + 1] - cy;
      const bx = p.pts[((i + 1) % m) * 2] - cx;
      const by = p.pts[((i + 1) % m) * 2 + 1] - cy;
      const ex = bx - ax;
      const ey = by - ay;
      const L = Math.hypot(ex, ey);
      if (L > 1e-6) inr = Math.min(inr, Math.abs(ax * ey - ay * ex) / L);
    }
    inr = Math.max(inr, 1e-3);
    const d = [p.t, rnd(), rnd(), rnd()];
    for (let i = 0; i < m; i++) {
      const tri = [cx, cy, 1, p.pts[i * 2], p.pts[i * 2 + 1], 0, p.pts[((i + 1) % m) * 2], p.pts[((i + 1) % m) * 2 + 1], 0];
      for (let k = 0; k < 3; k++) {
        pos[v * 3] = tri[k * 3] - cx;
        pos[v * 3 + 1] = tri[k * 3 + 1] - cy;
        pos[v * 3 + 2] = 0;
        cen[v * 3] = cx;
        cen[v * 3 + 1] = cy;
        cen[v * 3 + 2] = inr;
        dice.set(d, v * 4);
        edge[v] = tri[k * 3 + 2];
        v++;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aCenter', new THREE.BufferAttribute(cen, 3));
  g.setAttribute('aDice', new THREE.BufferAttribute(dice, 4));
  g.setAttribute('aEdge', new THREE.BufferAttribute(edge, 1));
  return g;
}

/* ───────────────────────── shaders ───────────────────────── */

const SHARD_VERT = /* glsl */ `
attribute vec3 aCenter;
attribute vec4 aDice;
attribute float aEdge;
uniform float uMode, uT, uGap, uKickE, uKc, uFlip, uCamZ, uForce, uSpread;
uniform vec2 uImpact, uFlipO;
varying vec3 vN, vW;
varying vec2 vLocal;
varying float vEdge, vInr, vFlash, vSide;
varying vec4 vDice;
#ifdef STORY
varying vec2 vRest; // where in the window this belongs
varying float vPour; // gold in the seams: < 0 not poured yet, then the seconds since
uniform float uLeave; // how far the old pieces have fallen away while the new ones gather
#endif

mat3 rotAxis(vec3 a, float ang) {
  float c = cos(ang), s = sin(ang), t = 1.0 - c;
  return mat3(t * a.x * a.x + c, t * a.x * a.y + s * a.z, t * a.x * a.z - s * a.y,
              t * a.x * a.y - s * a.z, t * a.y * a.y + c, t * a.y * a.z + s * a.x,
              t * a.x * a.z + s * a.y, t * a.y * a.z - s * a.x, t * a.z * a.z + c);
}

void main() {
  vec2 c = aCenter.xy;
  vec4 h = aDice;
  vec3 local = position * (1.0 - uGap);
  vec3 pos = vec3(c, 0.0);
  mat3 R = mat3(1.0);
  float flash = 0.0;
  float side = 0.0;
  #ifdef STORY
  vRest = c + position.xy;
  vPour = 99.0;
  #endif
  vec3 axis = normalize(vec3(h.y - 0.5, h.z - 0.5, (h.w - 0.5) * 0.6) + 0.001);
  if (uMode > 1.5) {
    // gathering: pieces fly in from behind the viewer and land one by one
    float delay = length(c) * 0.35 + h.y * 0.9;
    float k = clamp((uT - delay) / 1.2, 0.0, 1.0);
    float e = 1.0 - pow(1.0 - k, 3.0);
    vec3 start = vec3(c * (1.4 + h.z) + (h.yw - 0.5) * 2.5, uCamZ + 0.5 + h.w * 2.0);
    #ifdef STORY
    // (they come in past the sides of the frame, never across the lens)
    start.xy += normalize(c + (h.zw - 0.5) * 0.3 + 1e-3) * 2.2;
    #endif
    pos = mix(start, pos, e);
    R = rotAxis(axis, (1.0 - e) * (5.0 + 7.0 * h.w));
    float landed = uT - delay - 1.2;
    flash = landed > 0.0 ? exp(-landed * 4.0) : 0.0;
    #ifdef STORY
    vPour = landed - 0.1;
    #endif
  } else if (uMode > 0.5) {
    // burst: thrown out from the impact, slowing into a floating cloud
    vec2 d = c - uImpact;
    float dist = length(d);
    float tt = max(uT - dist * 0.1, 0.0);
    vec2 dir = d / max(dist, 1e-3);
    // (a narrow frame throws them less far sideways, so a phone still sees the cloud)
    vec3 vel = vec3(dir * uSpread * (0.35 + 0.7 * h.y) / (0.5 + dist * 0.45), 0.3 + 1.6 * h.z * h.z) * uForce;
    float s = (1.0 - exp(-tt * 1.3)) / 1.3;
    pos += vel * s * 1.5 + vec3(h.y - 0.5, h.w - 0.5, 0.1) * tt * 0.06;
    pos += vec3(dir, 0.3) * uKickE * 0.08 * (0.5 + h.y);
    R = rotAxis(axis, (5.0 + 8.0 * h.w) * s * uForce + tt * (0.25 + 0.6 * h.y) + uKickE * 0.15);
    flash = uT > dist * 0.1 ? 0.55 * exp(-tt * 3.5) : 0.0;
    #ifdef STORY
    float gone = max(uLeave - 0.3 * h.w, 0.0);
    pos.y -= gone * gone * 14.0;
    #endif
  } else {
    // whole: re-colour flips in a wave, kicks pop panes forward
    float fd = length(c - uFlipO);
    float fp = clamp((uFlip * 5.0 - fd) / 0.6, 0.0, 1.0);
    // a full turn: the back shows half way, the pane comes round in its new colour
    R = rotAxis(vec3(0.0, 1.0, 0.0), fp * TAU);
    side = step(0.5, fp);
    float pop = step(fract(h.z * 13.7 + uKc * 0.618), 0.1) * uKickE;
    pos.z += pop * 0.08;
    flash = pop * 0.5 + (fp > 0.0 && fp < 1.0 ? 0.4 : 0.0);
    pos.xy += (vec2(hash11(h.y * 91.0 + floor(uTime * 30.0)), hash11(h.z * 37.0 + floor(uTime * 30.0))) - 0.5) * uGap * 0.04;
  }
  vec3 wp = pos + R * local;
  vN = R * vec3(0.0, 0.0, 1.0);
  vW = wp;
  vLocal = position.xy;
  vEdge = aEdge;
  vInr = aCenter.z;
  vFlash = flash;
  vSide = side;
  vDice = h;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const SHARD_FRAG = /* glsl */ `
${GLASS_LIB}
${TONEMAP_LIB}
uniform vec3 uCamPos, uKey;
uniform vec2 uSun;
uniform float uGlow, uLeadW, uExposure, uSeedC, uSeedN;
varying vec3 vN, vW;
varying vec2 vLocal;
varying float vEdge, vInr, vFlash, vSide;
varying vec4 vDice;
#ifdef STORY
varying vec2 vRest;
varying float vPour;
// the sun's colour and strength (0 before dawn), the moon (place, strength), and how far the gold has run from where the glass was struck
uniform vec3 uSunlight, uMoon;
uniform vec4 uGold;
uniform float uDay;
const vec3 NIGHT = vec3(0.3, 0.46, 0.85);
#endif
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(uCamPos - vW);
  if (dot(N, V) < 0.0) N = -N;
  float cosv = max(dot(N, V), 0.0);
  vec4 h = vDice;
  float seed = vSide > 0.5 ? uSeedN : uSeedC;
  float t = fract(h.x + seed * 0.137) ;
  t = seed < 1.5 ? h.x : t;
  vec3 hh = fract(h.yzw + seed * vec3(0.31, 0.53, 0.71));
  vec3 ink = gPaneInk(t, hh.x, hh.y, hh.z, 0.35);
  if (fract(hh.x * 31.7) < 0.1) ink = mix(vec3(0.92), uFg, 0.35);
  #ifdef STORY
  // the heart of a rose is the sun's own colour, and the glass is clearer in every window it becomes
  if (length(vRest - vLocal) < 0.01) ink = mix(uFg, vec3(1.0, 0.72, 0.25), 0.55);
  ink = pow(max(ink, 0.0), vec3(1.0 - 0.22 * uGold.w));
  // (the near-black glass a palette may have turns to deep amber, so a mended window lets light through all over)
  ink = mix(ink, uMuted * 0.62, 0.7 * min(1.0, uGold.w * 2.2) * (1.0 - smoothstep(0.12, 0.42, max(ink.r, max(ink.g, ink.b)))));
  #endif
  vec3 tint = gLin(ink);
  float kind = floor(hh.z * 5.0);
  vec3 S = gSurface(vLocal * 1.4 + hh.x * 10.0, kind, hh.x);
  // the light behind, seen through the turned glass
  vec3 tr = refract(-V, N, 0.67);
  vec2 behind = vW.xy + tr.xy * 1.2 + S.xy * 4.0;
  vec3 B = gLin(uFg) * uGlow * (0.4 + 1.3 * exp(-length(behind - uSun) * 0.9));
  #ifdef STORY
  // night: only the panes round the moon are lit; day: the light spreads from where the sun has come up
  B = gLin(uFg) * uGlow * uSunlight * (0.4 * uDay + 1.3 * exp(-length(behind - uSun) * mix(1.5, 0.9, uDay)));
  float md = length(behind - uMoon.xy);
  B += gLin(uFg) * NIGHT * uMoon.z * (0.035 + 1.5 * exp(-md * md * 0.9) + 0.35 * exp(-md * 0.8));
  vec3 room = mix(NIGHT * 0.5, vec3(1.0), uDay);
  #else
  const vec3 room = vec3(1.0);
  #endif
  // the world outside, soft through the glass: dark boughs, bright sky between
  B *= 1.0 - 0.55 * smoothstep(-0.1, 0.45, tfbm(behind * 0.55 + 3.0, 4) - behind.y * 0.12);
  float F = 0.04 + 0.96 * pow(1.0 - cosv, 5.0);
  float thick = (0.8 + 0.5 * hh.y + 0.3 * S.z) * (0.7 + 0.6 * tnoise(vLocal * 2.0 + hh.y * 30.0));
  vec3 col = B * pow(tint, vec3(thick / max(cosv, 0.3))) * (1.0 - F);
  vec3 Rr = reflect(-V, N);
  float spec = pow(max(dot(Rr, uKey), 0.0), 50.0);
  #ifdef STORY
  col += gLin(uFg) * room * (spec * 2.5 + F * 0.12);
  #else
  col += gLin(uFg) * (spec * 2.5 + F * 0.12);
  #endif
  // copper foil rim
  float e = vEdge * vInr;
  float aa = fwidth(e) * 1.2;
  float lead = 1.0 - smoothstep(uLeadW - aa, uLeadW + aa, e);
  vec3 leadCol = gLin(uBg) * 0.06 + vec3(0.006) + gLin(uFg) * spec * 0.6;
  leadCol += col * 0.2 * smoothstep(uLeadW * 0.5, uLeadW, e);
  #ifdef STORY
  // the mended joins: gold laid into the seam, rounded, running out from where the glass was struck
  float run = uGold.w * 1.3 - length(vRest - uGold.xy) / uGold.z + (tnoise(vRest * 1.7 + 5.0) - 0.5) * 0.5;
  float gold = uGold.w > 0.0 ? smoothstep(0.0, 0.12, run) * smoothstep(0.0, 0.25, vPour) : 0.0;
  if (gold > 0.0) {
    float across = clamp(e / (uLeadW * 0.86), 0.0, 1.0);
    vec2 g2 = vec2(dFdx(e), dFdy(e));
    // hand-laid: rounded over the seam and a little uneven along it
    vec2 wob = vec2(tnoise(vRest * 6.0), tnoise(vRest * 6.0 + 19.0)) - 0.5;
    vec3 dome = normalize(N + vec3(g2 / max(length(g2), 1e-6), 0.0) * across * 1.5 + vec3(wob, 0.0) * 0.5);
    vec3 gr = reflect(-V, dome);
    // a soft room to reflect: brighter above, a bright band that slides along the seams as you move
    float band = pow(0.5 + 0.5 * sin(gr.x * 3.0 + gr.y * 4.0 + vRest.x * 1.3 - vRest.y * 0.9 + uTime * 0.35), 10.0);
    float lit = 0.05 + 0.24 * pow(clamp(gr.y * 0.6 + 0.5, 0.0, 1.0), 2.0) + 0.5 * band + 1.8 * pow(max(dot(gr, uKey), 0.0), 30.0);
    vec3 metal = vec3(1.0, 0.47, 0.085) * lit * (0.6 + 0.8 * tnoise(vRest * 9.0)) * mix(NIGHT * 0.5, vec3(1.0), uDay);
    metal += vec3(1.0, 0.5, 0.12) * 0.25 * vFlash;
    // just poured it is still molten
    metal += vec3(1.0, 0.36, 0.06) * 2.6 * exp(-max(vPour, 0.0) * 1.3);
    metal *= 1.0 - 0.9 * smoothstep(0.72, 1.0, across);
    leadCol = mix(leadCol, metal, gold);
  }
  #endif
  col = mix(col, leadCol, lead);
  #ifdef STORY
  col += gLin(uFg) * room * vFlash * 1.6 * (1.0 - lead * 0.6);
  #else
  col += gLin(uFg) * vFlash * 1.6 * (1.0 - lead * 0.6);
  #endif
  gl_FragColor = vec4(clamp(ntToDisplay(col, uExposure), 0.0, 1.0), 1.0);
}
`;

const BACK_FRAG = /* glsl */ `
${TONEMAP_LIB}
uniform float uBack, uExposure;
uniform vec2 uSunUv;
#ifdef STORY
uniform vec3 uSunlight, uMoonUv;
uniform float uDay;
#endif
void main() {
  vec2 p = (vUv - uSunUv) * vec2(uAspect, 1.0);
  float d = length(p);
  float a = atan(p.y, p.x);
  float rays = 0.6 + 0.4 * tnoise(vec2(a * 6.0, uTime * 0.2));
  vec3 lf = uFg * uFg;
  #ifdef STORY
  lf *= uSunlight;
  #endif
  vec3 col = lf * (exp(-d * 2.2) * 2.2 * rays + exp(-d * 9.0) * 6.0) * uBack;
  // a dim room the floating shards glow in: dust in the light, a cool haze
  #ifdef STORY
  float md = length((vUv - uMoonUv.xy) * vec2(uAspect, 1.0));
  col += uFg * uFg * vec3(0.3, 0.46, 0.85) * uMoonUv.z * (0.35 * exp(-md * 2.4) + 1.2 * exp(-md * 11.0)) * uBack;
  #endif
  col += (uAccent * uAccent) * 0.05 * (0.6 + 0.4 * tnoise(vUv * 3.0 + uTime * 0.05));
  col += lf * 0.05 * smoothstep(0.7, 1.0, tnoise(vUv * vec2(uAspect, 1.0) * 40.0 + uTime * 0.3)) * exp(-d * 1.5);
  col += uBg * uBg * 0.25;
  gl_FragColor = vec4(clamp(ntToDisplay(col, uExposure), 0.0, 1.0), 1.0);
}
`;

/* ───────────────────────── scene ───────────────────────── */

const FOV = 38;
/** the middle of the cloud of pieces after a burst */
const CLOUD = new THREE.Vector3(0, 0, 0.9);
const CAM_Z = 6;

/* ───────────────────────── the window's life (the Story setting) ───────────────────────── */

/** a stretch of the song with the window whole, in pieces, or gathering. `win` counts the windows from 0 */
interface Stretch {
  start: number;
  state: 'whole' | 'burst' | 'gather';
  win: number;
}
interface Life {
  stretches: Stretch[];
  /** when the panes turn over to new colours */
  flips: number[];
  /** how many times it is mended in the whole song */
  mends: number;
}
const GATHER = 4.2;
const FLIP = 2.4;

/**
 * The window's whole life, worked out from the song: broken by the drops, gathered when a new part comes (or it
 * has floated `hold` seconds), its colours turned at the quiet changes of part. The same rules as the live
 * window goes by, but known ahead, so a scene that comes back late in a song shows the window it has become.
 */
function lifeOf(a: TrackAnalysis, hold: number): Life {
  const stretches: Stretch[] = [{ start: 0, state: 'whole', win: 0 }];
  const last = () => stretches[stretches.length - 1];
  for (const d of [...a.drops].sort((x, y) => x - y)) {
    if (d <= 0) continue;
    while (stretches.length > 1 && last().start > d) stretches.pop();
    if (last().state === 'burst') {
      // still in pieces: this drop finds nothing whole to break, and the gathering goes on as planned
      const g = stretches.length - 1;
      stretches.splice(g + 1, 0, ...gathering(stretches[g]));
      continue;
    }
    // (a window still gathering breaks too)
    stretches.push({ start: d, state: 'burst', win: last().win });
    stretches.push(...gathering(last()));
  }
  function gathering(b: Stretch): Stretch[] {
    const part = a.sections.find((s) => s.start > b.start + 3 && s.start <= b.start + hold);
    // the song never ends on pieces, if there is time to mend them
    const at = Math.min(part?.start ?? b.start + hold, Math.max(b.start + 2.5, a.duration - 7));
    return [
      { start: at, state: 'gather', win: b.win + 1 },
      { start: at + GATHER, state: 'whole', win: b.win + 1 },
    ];
  }
  const flips = a.sections
    .map((s) => s.start)
    .filter((t) => t > 0.5 && stretchAt(stretches, t).state === 'whole' && !a.drops.some((d) => Math.abs(d - t) < FLIP));
  return { stretches, flips, mends: last().win };
}
function stretchAt(list: Stretch[], t: number): Stretch {
  let k = list.length - 1;
  while (k > 0 && t < list[k].start - 1e-4) k--;
  return list[k];
}
const nextSeed = (s: number) => (s * 31 + 7) % 997;
const nextColour = (c: number) => (c % 50) + 1.7;
const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** the sun's light from first dawn (0) to full day (1): rose, then gold, then all but white */
function sunlight(day: number, out: THREE.Vector3) {
  const k = day < 0.5 ? day * 2 : day * 2 - 1;
  const from = day < 0.5 ? [1, 0.34, 0.26] : [1, 0.7, 0.42];
  const to = day < 0.5 ? [1, 0.7, 0.42] : [1.08, 1, 0.88];
  const level = 1.12 * Math.pow(smooth(0, 0.95, day), 0.55);
  return out.set(from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, from[2] + (to[2] - from[2]) * k).multiplyScalar(level);
}

export const glassShatter: SceneDef = {
  id: 'glass-shatter',
  name: 'Shatter',
  description:
    'A leaded window of real glass pieces that breaks on the drop: it trembles through the build with light glowing in the opening cracks, bursts outward into a slow-motion cloud of tumbling, glinting shards on the drop, and when the part ends the pieces of a new window (cathedral panes, a rose, strips or a Mondrian) fly in from behind the viewer and land one by one. Whole, kicks pop panes forward and each new section re-colours it in a wave of turning panes.',
  category: 'form',
  style: 'light',
  tags: ['epic', 'cinematic', 'intense', 'euphoric', 'dramatic', 'edm', 'dubstep', 'rock', 'anthemic', 'colourful', 'dynamic', 'energetic', 'explosive'],
  params,
  modulations: [],
  handInks: 4,
  create(init) {
    const { shared } = init;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(FOV, init.width / init.height, 0.05, 60);
    camera.position.set(0, 0, CAM_Z);

    const backMat = makeMaterial({ params, shared, vertex: BACKDROP_VERT, fragment: BACK_FRAG, extra: { uBack: { value: 0.3 }, uExposure: { value: 1 }, uSunUv: { value: new THREE.Vector2(0.5, 0.55) }, uSunlight: { value: new THREE.Vector3(1, 1, 1) }, uMoonUv: { value: new THREE.Vector3() }, uDay: { value: 1 } } });
    scene.add(makeBackdrop(backMat));

    const shots = new Coverage(SETUPS);
    let directed = false;
    const sunAt = new THREE.Vector3();
    const orbit = new THREE.Vector3();
    let open = 0;
    const sun = new THREE.Vector2(0, 0.3);
    const key = new THREE.Vector3(0.4, 0.6, 0.7).normalize();
    /** the Story setting is on (its shader code is only compiled in then) */
    let told = false;
    const daylight = new THREE.Vector3(1, 1, 1);
    const moon = new THREE.Vector3();
    const mkShardMat = () =>
      makeMaterial({
        defines: told ? { STORY: '' } : {},
        params,
        shared,
        vertex: SHARD_VERT,
        fragment: SHARD_FRAG,
        side: THREE.DoubleSide,
        extra: {
          uMode: { value: 0 },
          uT: { value: 0 },
          uGap: { value: 0 },
          uKickE: { value: 0 },
          uKc: { value: 0 },
          uFlip: { value: 1 },
          uFlipO: { value: new THREE.Vector2() },
          uImpact: { value: new THREE.Vector2() },
          uCamZ: { value: CAM_Z },
          uForce: { value: 1 },
          uSpread: { value: 1 },
          uCamPos: { value: camera.position },
          uKey: { value: key },
          uSun: { value: sun },
          uGlow: { value: 1 },
          uLeadW: { value: 0.012 },
          uExposure: { value: 1 },
          uSeedC: { value: 1 },
          uSeedN: { value: 1 },
          uSunlight: { value: daylight },
          uMoon: { value: moon },
          uGold: { value: new THREE.Vector4(0, 0, 1, 0) },
          uDay: { value: 1 },
          uLeave: { value: 0 },
        },
      });

    interface Win {
      mesh: THREE.Mesh;
      mat: THREE.ShaderMaterial;
      seed: number;
      /** with the story on: how much of the seams is gold, and where from */
      gold: number;
      struck: THREE.Vector2;
      win: number;
    }
    let kindIdx = 0;
    let winSeed = 1;
    let built = { hw: 0, hh: 0, n: 0 };
    const extents = (aspect: number) => {
      const hh = Math.tan(((FOV / 2) * Math.PI) / 180) * CAM_Z * 1.03;
      return { hw: hh * aspect, hh };
    };
    const makeWin = (aspect: number, n: number): Win => {
      const { hw, hh } = extents(aspect);
      const rnd = mulberry(winSeed * 7919 + kindIdx * 104729);
      const polys = KINDS[kindIdx % KINDS.length](rnd, hw, hh, n);
      const mat = mkShardMat();
      const mesh = new THREE.Mesh(buildGeometry(polys, rnd), mat);
      mesh.frustumCulled = false;
      scene.add(mesh);
      built = { hw, hh, n };
      return { mesh, mat, seed: 1, gold: 0, struck: new THREE.Vector2(), win: 0 };
    };
    const struckAt = (seed: number, out: THREE.Vector2) => out.set(Math.sin(seed * 3.7) * 0.4 * built.hw, Math.cos(seed * 1.3) * 0.3 * built.hh);
    /** the story's window number `win` of a song that mends it `mends` times (0: nobody knows) */
    const makeStoryWin = (win: number, mends: number, first: number, aspect: number, n: number, known: boolean): Win => {
      const on = known ? (mends ? win / mends : 1) : 1 - Math.exp(-win * 0.6);
      // plain irregular panes first, the rose last of all
      kindIdx = known && win === mends ? 1 : known ? [0, 2, 3][win % 3] : win % KINDS.length;
      winSeed = first;
      let before = first;
      for (let k = 0; k < win; k++) {
        before = winSeed;
        winSeed = nextSeed(winSeed);
      }
      // cut finer every time
      const w = makeWin(aspect, Math.round(n * (0.62 + 0.7 * on)));
      built.n = n;
      w.win = win;
      w.gold = win ? on : 0;
      struckAt(before, w.struck);
      return w;
    };
    const dropWin = (w: Win | null) => {
      if (!w) return;
      scene.remove(w.mesh);
      w.mesh.geometry.dispose();
      w.mat.dispose();
    };

    let cur: Win | null = null;
    let next: Win | null = null;
    let state: 'whole' | 'burst' | 'gather' = 'whole';
    let stateT = 0;
    let gatherT = 0;
    let prevSince = 99;
    let prevSec = -2;
    let kickE = 0;
    let kc = 0;
    let gap = 0;
    let flip = 1;
    let colorSeed = 1;
    const impact = new THREE.Vector2();
    const flipO = new THREE.Vector2();
    let glow = 0.8;

    const story = new Story();
    let life: Life | null = null;
    let lifeFor: TrackAnalysis | null = null;
    let lifeHold = 0;
    const moonAt = new THREE.Vector3();

    const songSeed = (f: FrameContext) => Math.floor(((f.analysis?.duration ?? 61.7) * 13.37 + (f.analysis?.bpm ?? 117) * 3.1) % 997) + 1;

    return {
      render(frame, target) {
        const dt = stepDt(frame);
        const a = frame.audio;
        const feel = frame.feel;
        const p = frame.params;
        const n = Math.round(num(p, 'panes', 110));
        if (Math.abs(camera.aspect - frame.aspect) > 1e-4) {
          camera.aspect = frame.aspect;
          camera.updateProjectionMatrix();
        }
        if (told !== bool(p, 'story')) {
          told = !told;
          dropWin(cur);
          dropWin(next);
          cur = next = null;
          state = 'whole';
          stateT = 0;
          flip = 1;
          colorSeed = 1;
          kindIdx = 0;
          prevSec = -2;
          if (told) backMat.defines.STORY = '';
          else delete backMat.defines.STORY;
          backMat.needsUpdate = true;
        }
        const now = told ? story.at(frame) : null;
        const song = told && frame.analysis?.sections.length ? frame.analysis : null;
        // how far day has come: a long slow dawn, and a stride at every strong drop
        let come = !now ? 1 : now.turnsInAll ? Math.max(0.62 * now.rise + 0.38 * (now.turns / now.turnsInAll), smooth(0, 0.25, now.peak)) : 1 - (1 - now.rise) * Math.pow(0.7, now.turns);
        // the first break always lets the morning in: a long song has more windows to come, and the one mended
        // after its first chorus used to stand in the dark, with the moon down and the sun not yet up
        if (now) come += (1 - come) * 0.4 * smooth(0, 1, now.turns);
        const fresh = !cur;
        if (!cur) winSeed = songSeed(frame);
        // a new size of frame or pane count: rebuild what is whole
        const ext = extents(frame.aspect);
        const resized = !!cur && (Math.abs(ext.hw - built.hw) > 1e-3 || n !== built.n);
        if (!song && (!cur || (state === 'whole' && resized))) {
          dropWin(cur);
          cur = told ? makeStoryWin(cur?.win ?? 0, 0, songSeed(frame), frame.aspect, n, false) : makeWin(frame.aspect, n);
        }

        // triggers
        const dropped = feel.sinceDrop < prevSince - 0.05 && feel.sinceDrop < 0.6;
        prevSince = feel.sinceDrop;
        const newSec = feel.sectionIndex !== prevSec && prevSec !== -2 && feel.sectionIndex >= 0;
        prevSec = feel.sectionIndex;
        stateT += dt;

        if (song) {
          // the story: where the window is in its life is a matter of the song's time alone
          const hold = num(p, 'hold', 9);
          if (song !== lifeFor || hold !== lifeHold || !life) {
            life = lifeOf(song, hold);
            lifeFor = song;
            lifeHold = hold;
          }
          const s = stretchAt(life.stretches, a.time);
          const first = songSeed(frame);
          const showing = s.state === 'gather' ? s.win - 1 : s.win;
          if (next && next.win === showing && !resized) {
            dropWin(cur);
            cur = next;
            next = null;
          }
          if (!cur || cur.win !== showing || resized) {
            dropWin(cur);
            cur = makeStoryWin(showing, life.mends, first, frame.aspect, n, true);
          }
          if (s.state !== 'gather' || next?.win !== s.win || resized) {
            dropWin(next);
            next = s.state === 'gather' ? makeStoryWin(s.win, life.mends, first, frame.aspect, n, true) : null;
          }
          state = s.state;
          stateT = a.time - s.start;
          gatherT = stateT;
          let seed = first;
          for (let k = 0; k < showing; k++) seed = nextSeed(seed);
          struckAt(seed, impact);
          if (state === 'gather') {
            // the old pieces are still adrift behind the new ones
            const b = [...life.stretches].reverse().find((x) => x.state === 'burst' && x.start < s.start);
            stateT = b ? a.time - b.start : 9;
          }
          colorSeed = 1;
          flip = 1;
          for (const at of life.flips) {
            if (a.time < at) break;
            flip = Math.min(1, (a.time - at) / FLIP);
            flipO.set(Math.sin(at * 7.1) * 0.5 * ext.hw, Math.cos(at * 3.3) * 0.5 * ext.hh);
            if (flip >= 1) colorSeed = nextColour(colorSeed);
          }
        } else if (dropped && state !== 'burst') {
          // burst whatever is whole (a window still gathering bursts too)
          if (state === 'gather' && next) {
            dropWin(cur);
            cur = next;
            next = null;
          }
          state = 'burst';
          stateT = 0;
          impact.set((Math.sin(winSeed * 3.7) * 0.4) * ext.hw, (Math.cos(winSeed * 1.3) * 0.3) * ext.hh);
        } else if (state === 'burst' && ((newSec && stateT > 3) || stateT > num(p, 'hold', 9))) {
          state = 'gather';
          gatherT = 0;
          if (told) next = makeStoryWin((cur?.win ?? 0) + 1, 0, songSeed(frame), frame.aspect, n, false);
          else {
            kindIdx++;
            winSeed = nextSeed(winSeed);
            next = makeWin(frame.aspect, n);
          }
        } else if (state === 'gather') {
          gatherT += dt;
          if (gatherT > 4.2) {
            dropWin(cur);
            cur = next;
            next = null;
            state = 'whole';
            stateT = 0;
          }
        } else if (state === 'whole' && newSec && !dropped) {
          // a quiet new part: the panes turn over to new colours
          flip = 0;
          flipO.set((Math.sin(stateT * 7.1 + colorSeed) * 0.5) * ext.hw, (Math.cos(stateT * 3.3) * 0.5) * ext.hh);
        }
        if (!song && flip < 1) {
          flip = Math.min(1, flip + dt / FLIP);
          if (flip >= 1) colorSeed = nextColour(colorSeed);
        }

        if (a.kickHit) {
          kc = (kc + 1) % 997;
          kickE = 1;
        }
        if (song) kc = a.beatCount % 997;
        kickE *= Math.exp(-dt * 6);
        gap += ((state === 'whole' ? Math.min(1, feel.tension) * 0.06 : 0) - gap) * (1 - Math.exp(-dt * 6));
        glow += (0.45 + 0.75 * feel.intensity + 0.25 * a.level + 0.4 * feel.release - glow) * (1 - Math.exp(-dt * 2.5));

        // the sun moves with the shared day; the camera drifts a little and leans in on a burst
        sun.set(Math.cos(feel.light) * ext.hw * 0.6, -0.2 + Math.sin(feel.light) * ext.hh * 0.6);
        const day = smooth(0.06, 1, come);
        if (now) {
          // the moon goes down as the sun comes up, from under the sill to the middle of the window
          sun.set((0.35 - 0.35 * day) * ext.hw, (-1.25 + 1.4 * smooth(0, 0.95, day)) * ext.hh);
          sunlight(day, daylight);
          // whatever hour it is, breaking the window lets the light in
          const letIn = state === 'burst' ? 1 : state === 'gather' ? 1 - smooth(0, 3.5, gatherT) : 0;
          daylight.multiplyScalar(1 + (0.75 * letIn * (1 - day)) / Math.max(0.12, daylight.x));
          sun.y += (0.05 * ext.hh - sun.y) * letIn * (1 - day);
          moon.set(-0.26 * ext.hw, (0.3 - 0.25 * come) * ext.hh, 1.1 * (1 - smooth(0.12, 0.62, come)));
        }
        const push = state === 'burst' ? 0.6 * (1 - Math.exp(-stateT * 0.8)) : 0;
        camera.position.set(Math.sin(frame.time * 0.13) * 0.12, Math.cos(frame.time * 0.11) * 0.08, CAM_Z - push);
        camera.lookAt(0, 0, 0);
        const was = directed;
        directed = bool(p, 'shots');
        if (directed) {
          const c = shots.at(frame).pose;
          if (now && now.fall > 0) {
            // the end is the whole window, square on, whatever the edit was looking at
            const home = state === 'burst' ? 0 : smooth(0.35, 0.95, now.fall);
            c.x -= c.x * home;
            c.y -= c.y * home;
            c.z += (0.97 - c.z) * home;
            c.yaw -= c.yaw * home;
            c.pitch -= c.pitch * home;
            c.roll -= c.roll * home;
            c.fov += (FOV - c.fov) * home;
          }
          if (fresh && song) open = state === 'burst' ? 1 : 0;
          // a narrow window is seen from nearer the middle, and less from the side
          const side = Math.min(1, ext.hw / ext.hh);
          camera.rotation.set(c.pitch, c.yaw * side, c.roll * side, 'YXZ');
          // once it has burst there is no window to look along: the same angles circle the cloud of pieces
          open += ((state === 'burst' ? 1 : 0) - open) * (1 - Math.exp(-dt * (state === 'burst' ? 1.6 : 0.9)));
          const k = open * open;
          const steady = c.z * 0.6;
          camera.position.set(c.x * ext.hw + camera.position.x * steady, c.y * ext.hh + camera.position.y * steady, c.z * CAM_Z);
          camera.position.lerp(orbit.set(0, 0, 5.2).applyQuaternion(camera.quaternion).add(CLOUD), k);
          camera.fov = c.fov + (44 - c.fov) * k;
          camera.updateProjectionMatrix();
        } else if (was) {
          camera.fov = FOV;
          camera.updateProjectionMatrix();
        }

        const exposure = num(p, 'exposure', 1) * (0.9 + 0.2 * feel.intensity);
        const flood = Math.exp(-feel.sinceDrop * 1.4) * (feel.sinceDrop < 20 ? 1 : 0);
        // the last window stands in full sun, however quietly the song goes out
        const shine = now ? Math.max(glow, 0.95 * smooth(0, 0.8, now.fall)) : glow;
        const sync = (w: Win | null, mode: number, t: number) => {
          if (!w) return;
          syncMaterial(w.mat, frame, params);
          const u = w.mat.uniforms;
          u.uMode.value = mode;
          u.uT.value = t;
          u.uGap.value = gap;
          u.uKickE.value = kickE * num(p, 'pop', 1);
          u.uKc.value = kc;
          u.uFlip.value = mode === 0 ? flip : 1;
          // (the wave has to reach the far corner, or the last panes stay half turned)
          if (told) u.uFlip.value *= Math.max(1, (2 * Math.hypot(ext.hw, ext.hh) + 0.6) / 5);
          (u.uFlipO.value as THREE.Vector2).copy(flipO);
          (u.uImpact.value as THREE.Vector2).copy(impact);
          u.uForce.value = num(p, 'force', 1);
          u.uSpread.value = Math.min(1, Math.max(0.45, Math.min(ext.hw, ext.hh) / ext.hh));
          u.uGlow.value = shine * (1 + flood * 0.7);
          u.uLeadW.value = 0.026 * num(p, 'lead', 1) * (ext.hh / 2.1);
          u.uExposure.value = exposure;
          u.uSeedC.value = colorSeed;
          u.uSeedN.value = flip < 1 ? nextColour(colorSeed) : colorSeed;
          if (now) {
            u.uDay.value = day;
            u.uLeave.value = state === 'gather' ? gatherT / 3 : 0;
            // (a song that never breaks it has the gold creep in by itself)
            const gold = life && song && !life.mends ? smooth(0.1, 1, now.rise) : w.gold;
            (u.uGold.value as THREE.Vector4).set(w.struck.x, w.struck.y, Math.hypot(ext.hw, ext.hh) * 1.2, gold);
          }
        };
        sync(cur, state === 'whole' ? 0 : 1, state === 'whole' ? 0 : stateT);
        sync(next, 2, gatherT);

        syncMaterial(backMat, frame, params);
        const bu = backMat.uniforms;
        // behind the glass: the light floods through the burst, then settles to a glow the shards float in
        bu.uBack.value = glow * (state === 'whole' ? 0.6 + 1.6 * feel.tension : 0.1) + flood * 1.1;
        bu.uExposure.value = exposure;
        (bu.uSunUv.value as THREE.Vector2).set(0.5 + sun.x / (2 * ext.hw), 0.5 + sun.y / (2 * ext.hh));
        if (directed) {
          camera.updateMatrixWorld();
          sunAt.set(sun.x, sun.y, 0).project(camera);
          (bu.uSunUv.value as THREE.Vector2).set(0.5 + sunAt.x / 2, 0.5 + sunAt.y / 2);
        }
        if (now) {
          moonAt.set(moon.x, moon.y, 0);
          if (directed) moonAt.project(camera);
          else moonAt.set(moon.x / ext.hw, moon.y / ext.hh, 0);
          (bu.uMoonUv.value as THREE.Vector3).set(0.5 + moonAt.x / 2, 0.5 + moonAt.y / 2, moon.z);
          (bu.uSunlight.value as THREE.Vector3).copy(daylight);
          bu.uDay.value = day;
        }

        frame.renderer.setRenderTarget(target);
        frame.renderer.render(scene, camera);
      },
      dispose() {
        dropWin(cur);
        dropWin(next);
        backMat.dispose();
        scene.traverse((o) => {
          const m = o as THREE.Mesh;
          m.geometry?.dispose?.();
        });
      },
    };
  },
};
