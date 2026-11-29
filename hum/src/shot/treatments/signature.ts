/**
 * Signature: the one treatment a video has only once, at the line or hit that matters most. Claude
 * invents it in the story step (director/footageDirector.ts) as a recipe of one to three ingredients and
 * a name; this draws the recipe. No other part may use it, and it is never offered as a choice.
 *
 *   mirror     the frame folds onto itself down the middle (or across), so the subject meets itself
 *   punch      the picture snaps in on every kick and eases back
 *   posterize  the picture in a few flat bands of its own colours
 *   isolate    everything goes grey but one colour (a hue, or the video's own accent)
 *   scan       a line crosses the frame over the part: colour behind it, ink and paper ahead
 *   strobe     on every beat the picture flips to two tones for an instant
 *   split      the colour channels pull apart on the kicks
 *   bloom      the light burns over to one colour (the accent or a named hue) and spills a halo
 *
 * The recipe is kept by the module (set from the plan in the store), so the stage needs no new plumbing.
 */
import * as THREE from 'three';
import { HEAD_GLSL, TAIL_GLSL, headUniforms, hitsBefore, makeMaterial, type TreatFrame } from './common';

export const SIGNATURE_OPS = ['mirror', 'punch', 'posterize', 'isolate', 'scan', 'strobe', 'split', 'bloom'] as const;
export type SignatureOp = (typeof SIGNATURE_OPS)[number];
export const SIGNATURE_HUES = ['accent', 'red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'magenta'] as const;
export type SignatureHue = (typeof SIGNATURE_HUES)[number];

export interface SignatureRecipe {
  /** what Claude called it, two to four words */
  name: string;
  ops: SignatureOp[];
  /** isolate: which colour stays; bloom: which colour the light burns to */
  hue?: SignatureHue;
  /** mirror: 'down' folds left onto right, 'across' top onto bottom; scan: which way the line goes */
  dir?: 'down' | 'across' | 'up' | 'left' | 'right';
}

/** one line each, for the story step */
export const SIGNATURE_LINES: Record<SignatureOp, string> = {
  mirror: 'the frame folds onto itself down the middle (dir down) or across (dir across), so the subject meets itself',
  punch: 'the picture snaps in on every kick and eases back',
  posterize: 'the picture in four flat bands of its own colours',
  isolate: 'everything goes grey but one colour (hue: accent or a named colour; leave it out to burn in the picture\'s own colours)',
  scan: 'a line crosses the frame over the part, colour behind it, ink and paper ahead (dir up, down, left or right)',
  strobe: 'on every beat the picture flips to two tones for an instant',
  split: 'the colour channels pull apart on the kicks',
  bloom: 'the light burns: bright areas go over to one colour and spill a halo round them (hue: accent or a named colour; left out, it burns in the picture’s own colours)',
};

const HUE_DEG: Record<Exclude<SignatureHue, 'accent'>, number> = { red: 0, orange: 30, yellow: 58, green: 120, cyan: 185, blue: 225, magenta: 300 };

let recipe: SignatureRecipe | null = null;
/** the video's signature now (null: none) */
export const setSignature = (r: SignatureRecipe | null | undefined) => {
  recipe = r ?? null;
};
export const signatureNow = () => recipe;

/** a recipe from anything, with only what is known kept; null when nothing is left */
export function readRecipe(x: unknown): SignatureRecipe | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const ops = [...new Set((Array.isArray(o.ops) ? o.ops : []).filter((v): v is SignatureOp => (SIGNATURE_OPS as readonly unknown[]).includes(v)))].slice(0, 3);
  if (!ops.length) return null;
  const name = typeof o.name === 'string' ? o.name.replace(/\s+/g, ' ').trim().slice(0, 40) : '';
  const hue = (SIGNATURE_HUES as readonly unknown[]).includes(o.hue) ? (o.hue as SignatureHue) : undefined;
  const dir = ['down', 'across', 'up', 'left', 'right'].includes(o.dir as string) ? (o.dir as SignatureRecipe['dir']) : undefined;
  return { name: name || 'the signature', ops, ...(hue ? { hue } : {}), ...(dir ? { dir } : {}) };
}

const FRAG = /* glsl */ `
${HEAD_GLSL}
${TAIL_GLSL}
uniform float uBloomOwn, uMirror, uMirrorAcross, uPunch, uPoster, uIsolate, uHue, uScan, uScanPos, uStrobe, uSplit, uBloom;
uniform vec2 uScanDir, uFocus;
uniform vec3 uAccent, uInk, uBloomCol;

vec3 rgb2hsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 1e-10)), d / (q.x + 1e-10), q.x);
}

void main() {
  vec2 uv = vUv;
  // where the picture is read from: folded, then pushed in toward the subject
  if (uMirror > 0.5) {
    if (uMirrorAcross > 0.5) uv.y = uv.y > 0.5 ? 1.0 - uv.y : uv.y;
    else uv.x = uv.x > 0.5 ? 1.0 - uv.x : uv.x;
  }
  uv = uFocus + (uv - uFocus) / (1.0 + uPunch);
  vec4 b = bed(uv);
  vec3 c = b.rgb;
  if (uSplit > 0.0) {
    vec2 o = vec2(uSplit, uSplit * 0.35);
    c = vec3(bed(uv + o).r, c.g, bed(uv - o).b);
  }
  float l = luma(c);
  if (uPoster > 0.5) c = floor(c * 4.0 + 0.5) / 4.0;
  if (uIsolate > 0.5) {
    vec3 h = rgb2hsv(c);
    float dh = abs(fract(h.x - uHue + 0.5) - 0.5);
    float keep = smoothstep(0.09, 0.04, dh) * smoothstep(0.12, 0.3, h.y);
    c = mix(vec3(l * 1.05), c * 1.15, keep);
  }
  if (uBloom > 0.0) {
    // the light burns: what is bright goes over to the bloom colour, and spills as a halo round it
    float hi = smoothstep(0.32, 0.85, l);
    float halo = 0.0;
    for (int k = 0; k < 12; k++) {
      float a = float(k) * 0.5236;
      vec2 o = vec2(cos(a), sin(a) * uRes.x / uRes.y) * (0.018 + 0.012 * float(k - (k / 2) * 2));
      halo += smoothstep(0.45, 0.9, luma(bed(uv + o).rgb));
    }
    halo /= 12.0;
    c = mix(c, c * 0.55, uBloom * 0.5 * (1.0 - hi));
    // (with no colour named, the light burns in the picture's own colours, pushed richer: gold for a sunset)
    vec3 own = clamp(mix(vec3(luma(bed(uv).rgb)), bed(uv).rgb, 2.6), 0.0, 1.0);
    vec3 col = mix(uBloomCol, own, uBloomOwn);
    c += col * (hi * 0.75 + halo * 0.9) * uBloom;
    c = min(c, vec3(1.0));
  }
  if (uScan > 0.5) {
    float s = dot(vUv - 0.5, uScanDir) + 0.5;
    vec3 two = mix(uInk, uPaper, step(0.48, l));
    float ahead = smoothstep(uScanPos - 0.004, uScanPos + 0.004, s);
    c = mix(c, two, ahead);
    c = mix(c, uAccent, smoothstep(0.006, 0.0, abs(s - uScanPos)));
  }
  if (uStrobe > 0.0) c = mix(c, mix(uInk, uPaper, step(0.5, l)), uStrobe);
  gl_FragColor = finish(c, b);
}
`;

export class Signature {
  readonly material: THREE.ShaderMaterial;

  constructor() {
    this.material = makeMaterial(FRAG, {
      ...headUniforms(),
      uMirror: { value: 0 },
      uMirrorAcross: { value: 0 },
      uPunch: { value: 0 },
      uPoster: { value: 0 },
      uIsolate: { value: 0 },
      uHue: { value: 0 },
      uScan: { value: 0 },
      uScanPos: { value: 0 },
      uScanDir: { value: new THREE.Vector2(0, 1) },
      uStrobe: { value: 0 },
      uSplit: { value: 0 },
      uBloom: { value: 0 },
      uFocus: { value: new THREE.Vector2(0.5, 0.5) },
      uAccent: { value: new THREE.Color('#ff3b30') },
      uInk: { value: new THREE.Color('#111111') },
      uBloomCol: { value: new THREE.Color('#ffb347') },
      uBloomOwn: { value: 1 },
    });
  }

  update(f: TreatFrame) {
    const r = recipe ?? { name: '', ops: ['posterize'] as SignatureOp[] };
    const on = (op: SignatureOp) => (r.ops.includes(op) ? 1 : 0);
    const u = this.material.uniforms;
    const kick = hitsBefore(f.kicks, f.t, f.shotStart).since;
    const beatIn = (f.t - f.partStart) / f.beat;
    const sinceBeat = (beatIn - Math.floor(beatIn)) * f.beat;
    u.uMirror.value = on('mirror');
    u.uMirrorAcross.value = r.dir === 'across' ? 1 : 0;
    // pushed in a little all through, and snapping further on every kick
    u.uPunch.value = on('punch') * (0.06 + 0.24 * Math.exp(-kick / 0.18));
    u.uPoster.value = on('posterize');
    u.uIsolate.value = on('isolate');
    const accent = new THREE.Color(f.scheme.accent);
    const hsl = { h: 0, s: 0, l: 0 };
    accent.getHSL(hsl);
    u.uHue.value = !r.hue || r.hue === 'accent' ? hsl.h : HUE_DEG[r.hue] / 360;
    u.uScan.value = on('scan');
    const span = Math.max(0.3, f.shotEnd - f.shotStart);
    const p = Math.min(1, Math.max(0, (f.t - f.shotStart) / span));
    // the line crosses over the first three quarters of the part, then everything is in colour
    u.uScanPos.value = Math.min(1.05, p / 0.75);
    const d = r.dir === 'down' ? [0, -1] : r.dir === 'left' ? [-1, 0] : r.dir === 'right' ? [1, 0] : [0, 1];
    (u.uScanDir.value as THREE.Vector2).set(d[0], d[1]);
    u.uStrobe.value = on('strobe') * (sinceBeat < f.beat * 0.12 ? 1 : 0);
    u.uSplit.value = on('split') * 0.012 * (0.35 + Math.exp(-kick / 0.12));
    u.uBloom.value = on('bloom') * (0.55 + 0.45 * f.loud);
    (u.uFocus.value as THREE.Vector2).set(f.focus.x, f.focus.y);
    (u.uAccent.value as THREE.Color).copy(accent);
    (u.uInk.value as THREE.Color).set(f.scheme.ink);
    u.uBloomOwn.value = r.hue ? 0 : 1;
    (u.uBloomCol.value as THREE.Color).copy(!r.hue || r.hue === 'accent' ? accent : new THREE.Color().setHSL(HUE_DEG[r.hue] / 360, 0.95, 0.55));
  }

  dispose() {
    this.material.dispose();
  }
}
