/**
 * The subject lifted out of the clip (src/cutout/mask.ts finds it). Three treatments, one program:
 *
 *   echo      the place stays clean and still while the subject leaves a trail of themselves, frames a
 *             half beat apart fading behind them, and on every kick clones of them step out to either
 *             side in the shot's colours and slide away over the beat
 *   stepout   over the first beat the picture closes into a window with a paper border, the part's look
 *             (or a field in the shot's colours) where the rest of the frame was; the subject is not cut
 *             by the window and stands out over its edge. On the shot's last beat the window crumbles
 *             away and they are left alone in the look
 *   cutouts   a sticker collage: the subject stays where they are, white-edged, on a field, and subjects
 *             cut out of the part's other clips land around them, two at the start of each bar and one
 *             more on each kick, re-dealt every bar
 *
 * The mask comes in two ways. For the shot's own clip it is drawn through the same footage pass as the
 * picture (tMaskBed), so it lines up with whatever the style and the shot's push-in do; the other clips'
 * subjects are their stills with masks of their own, placed here.
 *
 * Echo keeps a few past frames of the subject in a ring (each with its mask), so its trail is exact
 * when the video plays or renders straight through; after a jump the trail grows back over a beat.
 */
import * as THREE from 'three';
import { HEAD_GLSL, TAIL_GLSL, Quad, headUniforms, hitsBefore, makeMaterial, unit, type TreatFrame } from './common';

export const TRAIL = 5;
export const MAX_CLONES = 6;
export const MAX_CUTS = 7;

const FRAG = /* glsl */ `
${HEAD_GLSL}
${TAIL_GLSL}
uniform sampler2D tMaskBed, tLook;
uniform sampler2D tH0, tH1, tH2, tH3, tH4;
uniform sampler2D tP1, tP2, tP3, tK1, tK2, tK3;
uniform float uMode, uAspect, uHasLook, uTime, uBeat, uPulse;
uniform vec3 uInk, uAccent, uSecond;
uniform float uHA[${TRAIL}];
uniform vec4 uClone[${MAX_CLONES}];
uniform vec4 uWin;
uniform float uOpen, uFall;
uniform vec4 uPBox[3];
uniform vec3 uPAsp;
uniform vec4 uCut[${MAX_CUTS}];
uniform vec4 uCutK[${MAX_CUTS}];
uniform float uCuts;

float sm(vec2 uv) {
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 0.0;
  vec4 m = texture2D(tMaskBed, uv);
  return smoothstep(0.3, 0.7, m.r * m.a);
}
// the mask grown by r pixels (an outline is where this is and the mask is not)
float grown(vec2 uv, float r) {
  vec2 d = r / uRes;
  float g = sm(uv);
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.785398;
    g = max(g, sm(uv + d * vec2(cos(a), sin(a))));
  }
  return g;
}
vec4 hist(int k, vec2 uv) {
  if (k == 0) return texture2D(tH0, uv);
  if (k == 1) return texture2D(tH1, uv);
  if (k == 2) return texture2D(tH2, uv);
  if (k == 3) return texture2D(tH3, uv);
  return texture2D(tH4, uv);
}
vec3 duo(vec3 c, vec3 tint) {
  float l = luma(c);
  return mix(uInk, tint, smoothstep(0.05, 0.85, l));
}
// what stands behind the subject when the place falls away: the part's look, or a field in the shot's colours
vec3 field(vec2 uv) {
  if (uHasLook > 0.5) return texture2D(tLook, uv).rgb;
  vec2 p = (uv - 0.5) * vec2(uAspect, 1.0);
  float s = fract((p.x + p.y) * 3.5 - uTime * 0.25 / max(0.2, uBeat));
  vec3 c = s < 0.5 ? uAccent : mix(uAccent, uSecond, 0.85);
  // a halftone of the ink over it, heavier toward the bottom
  vec2 cell = fract(uv * uRes / 9.0) - 0.5;
  float dot1 = step(length(cell), 0.18 + 0.22 * (1.0 - uv.y));
  return mix(c, uInk, dot1 * 0.35);
}
float pmask(float src, vec2 uv) {
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 0.0;
  float v = src < 1.5 ? texture2D(tK1, uv).r : src < 2.5 ? texture2D(tK2, uv).r : texture2D(tK3, uv).r;
  return smoothstep(0.3, 0.7, v);
}
vec3 ppic(float src, vec2 uv) {
  uv = clamp(uv, 0.002, 0.998);
  return src < 1.5 ? texture2D(tP1, uv).rgb : src < 2.5 ? texture2D(tP2, uv).rgb : texture2D(tP3, uv).rgb;
}

void main() {
  vec4 b = bed(vUv);
  float m = sm(vUv);
  vec3 col = b.rgb;

  if (uMode < 0.5) {
    // ── echo: the trail, oldest first, then this beat's clones, then the subject itself
    for (int k = ${TRAIL - 1}; k >= 0; k--) {
      float a = uHA[k];
      if (a <= 0.0) continue;
      vec4 h = hist(k, vUv);
      float hm = smoothstep(0.3, 0.7, h.a) * a;
      vec3 tint = mod(float(k), 2.0) < 0.5 ? uAccent : uSecond;
      col = mix(col, mix(h.rgb, duo(h.rgb, tint), 0.35 + 0.1 * float(k)), hm);
    }
    for (int i = 0; i < ${MAX_CLONES}; i++) {
      vec4 c = uClone[i];
      if (c.w <= 0.0) continue;
      vec2 uv2 = (vUv - c.xy - vec2(0.5, 0.0)) / c.z + vec2(0.5, 0.0);
      float cm = sm(uv2) * c.w;
      vec3 tint = mod(float(i), 2.0) < 0.5 ? uAccent : uSecond;
      col = mix(col, duo(bed(uv2).rgb, tint), cm);
    }
    col = mix(col, b.rgb, m);
  } else if (uMode < 1.5) {
    // ── stepout: the window closes in, the look takes the rest, the subject stands over the edge
    bool inWin = vUv.x > uWin.x && vUv.x < uWin.z && vUv.y > uWin.y && vUv.y < uWin.w;
    vec2 bw = vec2(7.0) / uRes * uOpen;
    bool inFrame = vUv.x > uWin.x - bw.x && vUv.x < uWin.z + bw.x && vUv.y > uWin.y - bw.y && vUv.y < uWin.w + bw.y;
    // the window crumbles from its top as it falls away
    float crumble = vnoise(vUv * uRes / 14.0) * 0.6 + (1.0 - (vUv.y - uWin.y) / max(0.01, uWin.w - uWin.y)) * 0.4;
    bool gone = crumble < uFall * 1.15;
    vec3 back = field(vUv);
    // the subject's shadow, thrown onto whatever is behind them once they are out
    float sh = sm(vUv + vec2(-0.012, 0.02)) * 0.45 * uOpen;
    back *= 1.0 - sh;
    if (inWin && !gone) col = b.rgb;
    else if (inFrame && !gone) col = uPaper;
    else col = back;
    col = mix(col, b.rgb, m);
  } else {
    // ── cutouts: a field, the others' subjects landing round the edge, the subject on top
    col = field(vUv);
    for (int i = 0; i < ${MAX_CUTS}; i++) {
      if (float(i) >= uCuts) break;
      vec4 c = uCut[i];     // centre (uv), subject height on screen, turn
      vec4 k = uCutK[i];    // source, landed 0..1, mirrored, seed
      if (k.y <= 0.0) continue;
      int s = int(k.x + 0.5) - 1;
      vec4 box = s == 0 ? uPBox[0] : s == 1 ? uPBox[1] : uPBox[2];
      float pa = s == 0 ? uPAsp.x : s == 1 ? uPAsp.y : uPAsp.z;
      float size = c.z * (1.0 + 0.25 * (1.0 - k.y));
      float cr = cos(-c.w), sr = sin(-c.w);
      vec2 d = (vUv - c.xy) * vec2(uAspect, 1.0);
      d = vec2(cr * d.x - sr * d.y, sr * d.x + cr * d.y) / size;
      if (k.z > 0.5) d.x = -d.x;
      float bh = box.w - box.y;
      vec2 mid = vec2((box.x + box.z) * 0.5, (box.y + box.w) * 0.5);
      vec2 puv = mid + vec2(d.x * bh / pa, d.y * bh);
      // white sticker edge and a soft shadow
      float edge = 0.0;
      vec2 e = vec2(6.0 / (uRes.y * size)) * vec2(bh / pa, bh);
      for (int j = 0; j < 8; j++) {
        float a = float(j) * 0.785398;
        edge = max(edge, pmask(k.x, puv + e * vec2(cos(a), sin(a))));
      }
      float shade = pmask(k.x, puv + vec2(0.02, -0.03) * vec2(bh / pa, bh) / size);
      col *= 1.0 - shade * 0.35 * k.y;
      col = mix(col, uPaper, edge * k.y);
      col = mix(col, ppic(k.x, puv), pmask(k.x, puv) * k.y);
    }
    float g = grown(vUv, 7.0);
    col *= 1.0 - sm(vUv + vec2(-0.008, 0.014)) * 0.35;
    col = mix(col, uPaper, g);
    col = mix(col, b.rgb, m);
  }
  // with no subject found the picture plays as it is
  gl_FragColor = finish(col, b);
}
`;

/** past frames of the subject: rgb the picture, alpha the mask */
const CAPTURE = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tBed, tMaskBed;
void main() {
  vec4 m = texture2D(tMaskBed, vUv);
  gl_FragColor = vec4(texture2D(tBed, vUv).rgb, m.r * m.a);
}
`;

export interface SubjectPicture {
  texture: THREE.Texture;
  aspect: number;
  /** the subject in it (null: not found yet) */
  mask: THREE.Texture | null;
  box: [number, number, number, number];
}

export type SubjectKind = 'echo' | 'stepout' | 'cutouts';

/** the subject's mask, small, to find where they stand on screen (Step out places its window from it) */
const PEEK_W = 48;
const PEEK_H = 27;

export class Subject {
  readonly material: THREE.ShaderMaterial;
  readonly capture: THREE.ShaderMaterial;
  private peekRT: THREE.WebGLRenderTarget | null = null;
  private readonly peekPx = new Uint8Array(PEEK_W * PEEK_H * 4);
  /** where the subject stood on screen when the shot's window began to close: x0, y0, x1, y1 (uv, v up) */
  private placed: { key: string; box: [number, number, number, number] | null; tries: number } = { key: '', box: null, tries: 0 };
  private ring: { rt: THREE.WebGLRenderTarget; tick: number; key: string }[] = [];
  private readonly clone = Array.from({ length: MAX_CLONES }, () => new THREE.Vector4());
  private readonly cut = Array.from({ length: MAX_CUTS }, () => new THREE.Vector4());
  private readonly cutK = Array.from({ length: MAX_CUTS }, () => new THREE.Vector4());
  private readonly pbox = [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()];

  constructor() {
    this.material = makeMaterial(FRAG, {
      ...headUniforms(),
      tMaskBed: { value: null },
      tLook: { value: null },
      tH0: { value: null },
      tH1: { value: null },
      tH2: { value: null },
      tH3: { value: null },
      tH4: { value: null },
      tP1: { value: null },
      tP2: { value: null },
      tP3: { value: null },
      tK1: { value: null },
      tK2: { value: null },
      tK3: { value: null },
      uMode: { value: 0 },
      uAspect: { value: 16 / 9 },
      uHasLook: { value: 0 },
      uTime: { value: 0 },
      uBeat: { value: 0.5 },
      uPulse: { value: 0 },
      uInk: { value: new THREE.Color() },
      uAccent: { value: new THREE.Color() },
      uSecond: { value: new THREE.Color() },
      uHA: { value: new Array(TRAIL).fill(0) },
      uClone: { value: this.clone },
      uWin: { value: new THREE.Vector4(0, 0, 1, 1) },
      uOpen: { value: 0 },
      uFall: { value: 0 },
      uPBox: { value: this.pbox },
      uPAsp: { value: new THREE.Vector3(1, 1, 1) },
      uCut: { value: this.cut },
      uCutK: { value: this.cutK },
      uCuts: { value: 0 },
    });
    this.capture = makeMaterial(CAPTURE, { tBed: { value: null }, tMaskBed: { value: null } });
  }

  update(
    kind: SubjectKind,
    f: TreatFrame,
    w: number,
    h: number,
    o: { renderer: THREE.WebGLRenderer; quad: Quad; bed: THREE.Texture; maskBed: THREE.Texture; look: THREE.Texture | null; pictures: SubjectPicture[]; key: string },
  ) {
    const u = this.material.uniforms;
    u.uMode.value = kind === 'echo' ? 0 : kind === 'stepout' ? 1 : 2;
    u.tMaskBed.value = o.maskBed;
    u.uAspect.value = w / h;
    u.uTime.value = f.t;
    u.uBeat.value = f.beat;
    u.tLook.value = o.look;
    u.uHasLook.value = o.look ? 1 : 0;
    (u.uInk.value as THREE.Color).set(f.scheme.ink);
    (u.uAccent.value as THREE.Color).set(f.scheme.accent);
    (u.uSecond.value as THREE.Color).set(f.scheme.second);
    const kick = hitsBefore(f.kicks, f.t, f.shotStart);
    u.uPulse.value = Math.exp(-kick.since / (f.beat * 0.5));
    if (kind === 'echo') this.echo(f, w, h, o, kick);
    else if (kind === 'stepout') this.stepout(f, o);
    else this.cutouts(f, w, h, o.pictures, kick);
  }

  private echo(f: TreatFrame, w: number, h: number, o: { renderer: THREE.WebGLRenderer; quad: Quad; bed: THREE.Texture; maskBed: THREE.Texture; key: string }, kick: { n: number; since: number }) {
    const u = this.material.uniforms;
    // the trail: a frame every half beat, kept with its mask
    const gap = f.beat / 2;
    const tick = Math.floor((f.t + 1e-4) / gap);
    if (!this.ring.length)
      this.ring = Array.from({ length: TRAIL + 1 }, () => ({
        rt: new THREE.WebGLRenderTarget(Math.max(2, Math.round(w / 2)), Math.max(2, Math.round(h / 2)), { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }),
        tick: -1e9,
        key: '',
      }));
    const slot = this.ring[((tick % this.ring.length) + this.ring.length) % this.ring.length];
    if (slot.tick !== tick || slot.key !== o.key) {
      this.capture.uniforms.tBed.value = o.bed;
      this.capture.uniforms.tMaskBed.value = o.maskBed;
      const was = o.renderer.getRenderTarget();
      o.quad.draw(o.renderer, this.capture, slot.rt);
      o.renderer.setRenderTarget(was);
      slot.tick = tick;
      slot.key = o.key;
    }
    const names = ['tH0', 'tH1', 'tH2', 'tH3', 'tH4'];
    const ha = u.uHA.value as number[];
    // each echo comes up brighter on the kick
    const lift = 0.25 * Math.exp(-kick.since / (f.beat * 0.4));
    for (let k = 0; k < TRAIL; k++) {
      const want = tick - 1 - k;
      const s = this.ring.find((r) => r.tick === want && r.key === o.key);
      u[names[k]].value = s?.rt.texture ?? null;
      ha[k] = s ? Math.min(1, 0.62 * (1 - k / TRAIL) + lift) : 0;
    }
    // the clones: on each kick a pair steps out to either side and slides away over the beat
    for (const c of this.clone) c.set(0, 0, 1, 0);
    if (kick.n > 0 && kick.since < f.beat) {
      const p = kick.since / f.beat;
      const wide = kick.n % 2 === 0 ? 1.4 : 1;
      const ease = 1 - Math.pow(1 - Math.min(1, p * 1.6), 3);
      const fade = 1 - Math.pow(p, 2);
      const pairs = kick.n % 4 === 0 ? 3 : 2;
      for (let i = 0; i < pairs && i * 2 + 1 < MAX_CLONES; i++) {
        const d = (0.13 + 0.11 * i) * wide * ease;
        const s = 1 - 0.07 * (i + 1) * ease;
        const a = fade * (0.95 - 0.22 * i);
        this.clone[i * 2].set(-d, 0.012 * i, s, a);
        this.clone[i * 2 + 1].set(d, 0.012 * i, s, a);
      }
    }
  }

  /** the subject's box on screen, read once per shot from the mask as drawn (a few tries while it comes in) */
  private screenBox(o: { renderer: THREE.WebGLRenderer; quad: Quad; maskBed: THREE.Texture; key: string }): [number, number, number, number] | null {
    if (this.placed.key === o.key && (this.placed.box || this.placed.tries >= 12)) return this.placed.box;
    if (this.placed.key !== o.key) this.placed = { key: o.key, box: null, tries: 0 };
    this.placed.tries++;
    this.peekRT ??= new THREE.WebGLRenderTarget(PEEK_W, PEEK_H, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.capture.uniforms.tBed.value = o.maskBed;
    this.capture.uniforms.tMaskBed.value = o.maskBed;
    const was = o.renderer.getRenderTarget();
    o.quad.draw(o.renderer, this.capture, this.peekRT);
    o.renderer.readRenderTargetPixels(this.peekRT, 0, 0, PEEK_W, PEEK_H, this.peekPx);
    o.renderer.setRenderTarget(was);
    let x0 = PEEK_W;
    let x1 = -1;
    let y0 = PEEK_H;
    let y1 = -1;
    let n = 0;
    for (let y = 0; y < PEEK_H; y++)
      for (let x = 0; x < PEEK_W; x++) {
        const i = (y * PEEK_W + x) * 4;
        // (the capture writes the mask times the picture's alpha into alpha)
        if (this.peekPx[i + 3] < 128) continue;
        n++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    if (n >= 6) this.placed.box = [x0 / PEEK_W, y0 / PEEK_H, (x1 + 1) / PEEK_W, (y1 + 1) / PEEK_H];
    return this.placed.box;
  }

  private stepout(f: TreatFrame, o: { renderer: THREE.WebGLRenderer; quad: Quad; maskBed: THREE.Texture; key: string }) {
    const u = this.material.uniforms;
    const len = f.shotEnd - f.shotStart;
    const open = smooth(Math.min(f.beat * 1.5, len * 0.3), f.tau);
    const fallFrom = len > f.beat * 3 ? f.shotEnd - f.beat : f.shotEnd + 1;
    u.uOpen.value = open;
    u.uFall.value = clamp01((f.t - fallFrom) / (f.beat * 0.75));
    // the window cuts through the subject at the chest and is narrower than they are, so their head and
    // shoulders stand out over its top and whoever is at the sides steps out past its edges
    const box = this.screenBox(o);
    let cx: number;
    let top: number;
    let hw: number;
    if (box) {
      const [x0, y0, x1, y1] = box;
      cx = Math.min(0.75, Math.max(0.25, (x0 + x1) / 2));
      top = Math.min(0.6, Math.max(0.26, y0 + (y1 - y0) * 0.55));
      hw = Math.min(0.26, Math.max(0.13, (x1 - x0) * 0.32));
    } else {
      cx = Math.min(0.72, Math.max(0.28, f.focus.x));
      top = Math.min(0.55, Math.max(0.3, f.focus.y - 0.12));
      hw = 0.19 + 0.03 * unit(f.layout, 3);
    }
    const bottom = Math.min(0.1, top - 0.18);
    const target = [cx - hw, bottom, cx + hw, top];
    const ease = 1 - Math.pow(1 - open, 3);
    (u.uWin.value as THREE.Vector4).set(
      target[0] * ease,
      target[1] * ease,
      1 + (target[2] - 1) * ease,
      1 + (target[3] - 1) * ease,
    );
  }

  private cutouts(f: TreatFrame, w: number, h: number, pictures: SubjectPicture[], kick: { n: number; since: number }) {
    const u = this.material.uniforms;
    const usable = pictures.filter((p) => p.mask).slice(0, 3);
    const tex = ['tP1', 'tP2', 'tP3'];
    const masks = ['tK1', 'tK2', 'tK3'];
    const asp = u.uPAsp.value as THREE.Vector3;
    usable.forEach((p, i) => {
      u[tex[i]].value = p.texture;
      u[masks[i]].value = p.mask;
      this.pbox[i].set(...p.box);
      asp.setComponent(i, p.aspect);
    });
    if (!usable.length) {
      u.uCuts.value = 0;
      return;
    }
    const bar = Math.floor((f.t - f.partStart) / (f.beat * 4) + 1e-4);
    const barStart = f.partStart + bar * f.beat * 4;
    const inBar = f.kicks.filter((k) => k >= barStart - 1e-3 && k <= f.t);
    const landed = Math.min(MAX_CUTS, 2 + inBar.length);
    // the places round the edge, a different deal each bar; the middle is the subject's
    const spots: [number, number][] = [
      [0.13, 0.3],
      [0.87, 0.32],
      [0.24, 0.72],
      [0.78, 0.74],
      [0.06, 0.62],
      [0.94, 0.6],
      [0.5, 0.86],
    ];
    const order = spots.map((s, i) => ({ s, r: unit(f.layout, bar, i, 11) })).sort((a, b) => a.r - b.r);
    for (let i = 0; i < MAX_CUTS; i++) {
      const at = i < 2 ? barStart : inBar[i - 2];
      const since = at === undefined ? -1 : f.t - at;
      const land = since < 0 || i >= landed ? 0 : 1 - Math.pow(1 - Math.min(1, since / 0.09), 2);
      const [x, y] = order[i].s;
      const jx = (unit(f.layout, bar, i, 5) - 0.5) * 0.05;
      const jy = (unit(f.layout, bar, i, 6) - 0.5) * 0.05;
      // a sticker is as tall as a third to a half of the frame, and never wider than about two fifths of it
      const p = usable[(i + bar) % usable.length];
      const boxAspect = ((p.box[2] - p.box[0]) * p.aspect) / Math.max(0.02, p.box[3] - p.box[1]);
      const size = Math.min(0.34 + 0.16 * unit(f.layout, bar, i, 7), (0.42 * (w / h)) / Math.max(0.2, boxAspect));
      const turn = (unit(f.layout, bar, i, 8) - 0.5) * 0.35;
      this.cut[i].set(x + jx, y + jy - 0.08, size, turn);
      this.cutK[i].set(1 + ((i + bar) % usable.length), land, unit(f.layout, bar, i, 9) > 0.5 ? 1 : 0, i);
    }
    u.uCuts.value = MAX_CUTS;
    void kick;
  }

  dispose() {
    this.material.dispose();
    this.capture.dispose();
    for (const r of this.ring) r.rt.dispose();
    this.peekRT?.dispose();
    this.peekRT = null;
    this.ring = [];
  }
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (len: number, x: number) => {
  const t = clamp01(x / Math.max(1e-3, len));
  return t * t * (3 - 2 * t);
};
