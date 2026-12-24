/**
 * Developing: what a colourist does to each clip and photo before anything is drawn over it.
 *
 * What was measured of a picture (developMeasure.ts, once per file) becomes a recipe, in three steps:
 *
 *   balance   towards a well lit, neutral picture, and only as far as it is off: grey log-like footage gets
 *             its black and white back, a dark clip is lifted, a colour cast comes out. What was meant stays:
 *             a night is let up a little but stays a night, a sunset stays warm (its cast isn't on everything,
 *             see castOf), neon stays vivid, a figure against the light stays dark. A good clip gets next to nothing
 *   match     then towards the other clips of the video, by a limited amount, so a cut between two of them
 *             looks like one person filmed and graded both
 *   grade     one film-like look over the whole video, or one that follows the song (gradeAt)
 *
 * `developed` does to one colour what the shader does to every pixel (developPass.ts): the two are kept alike,
 * so a clip's palette can be taken from the picture people see.
 *
 * Pure maths: no store, no three.js. Values are as the file has them (0..1, not linear light).
 */
import type { Measure } from './developMeasure';

export type Rgb = [number, number, number];

export interface Grade {
  /** added to the shadows, and multiplied into the lights */
  shade: Rgb;
  light: Rgb;
  contrast: number;
  sat: number;
  /** how far black is lifted */
  fade: number;
}

export interface Recipe {
  /** what each channel is multiplied by */
  gain: Rgb;
  /** what becomes black, and white */
  black: number;
  white: number;
  /** the middle: over 0 lifts it, under 0 lowers it, the ends stay (y = x(1+k)/(1+kx)) */
  lift: number;
  contrast: number;
  pivot: number;
  /** how hard the top is bent so that what was pushed over white still shows (0: nothing was), and how bright white then is */
  roll: number;
  top: number;
  sat: number;
  /** grain to take out (its size as it was filmed: brightness, colour), and how much of it */
  grain: number;
  grainColour: number;
  clean: number;
  /** pixels the sharpest edges take, and how willing it is to be sharpened (0..1) */
  edge: number;
  crisp: number;
  grade: Grade | null;
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const clamp01 = (x: number) => clamp(x, 0, 1);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (a: number, b: number, x: number) => {
  const u = clamp01((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};
const lum = (c: Rgb) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/* ───────── one colour through a recipe ───────── */

/** the tone curve, after black and white are set */
export function toned(r: Recipe, x: number): number {
  let y = Math.max(0, x);
  y = (y * (1 + r.lift)) / (1 + r.lift * y);
  const u = Math.min(1, y);
  y += r.contrast * (u - r.pivot) * u * (1 - u) * 4;
  const over = Math.max(0, y - KNEE);
  y = Math.min(y, KNEE) + over / (1 + r.roll * over);
  return clamp01(y) * r.top;
}

/** where the top starts to bend */
const KNEE = 0.78;

/** the bend that brings the brightest there can be to just white */
function rolled(r: Recipe): Recipe {
  const l = lum(r.gain);
  const x = Math.max(1, (l + 0.3 * (Math.max(...r.gain) - l) - r.black) / (r.white - r.black));
  const top = (x * (1 + r.lift)) / Math.max(0.2, 1 + r.lift * x);
  return { ...r, roll: Math.max(0, 1 / (1 - KNEE) - 1 / (Math.min(3, top) - KNEE)) };
}

const S = (x: number, k: number) => x + k * (x - 0.45) * x * (1 - x) * 4;

export function graded(g: Grade, c: Rgb): Rgb {
  const l = clamp01(lum(c));
  const dark = (1 - l) * (1 - l);
  const lit = smooth(0.3, 1, l);
  const out = c.map((v, i) => S(clamp01(v), g.contrast) * mix(1, g.light[i], lit) + g.shade[i] * dark * 4 * Math.min(l + 0.08, 0.25)) as Rgb;
  const m = lum(out);
  return out.map((v) => clamp01(g.fade + (m + (v - m) * g.sat) * (1 - g.fade))) as Rgb;
}

/** a colour as it comes out (0..1 each) */
export function developed(r: Recipe, rgb: Rgb): Rgb {
  // where a channel had nothing left, its colour is a guess: it goes to grey as it nears the top
  const burnt = smooth(0.95, 1, Math.max(...rgb)) * smooth(0.02, 0.12, Math.max(...r.gain) - Math.min(...r.gain));
  let c = rgb.map((v, i) => Math.max(0, (v * r.gain[i] - r.black) / (r.white - r.black))) as Rgb;
  const l0 = lum(c);
  c = c.map((v) => mix(v, l0, burnt * 0.8)) as Rgb;
  const l = Math.max(1e-4, l0);
  const k = toned(r, l) / l;
  // mostly by brightness, so colours keep; partly channel by channel, as film does
  c = c.map((v) => mix(v * k, toned(r, v), 0.35)) as Rgb;
  const m = lum(c);
  const own = Math.max(...c) - Math.min(...c);
  const s = r.sat > 1 ? mix(r.sat, 1, smooth(0.25, 0.7, own)) : r.sat;
  c = c.map((v) => m + (v - m) * s) as Rgb;
  // a colour too bright to show keeps its hue and loses strength
  const hi = Math.max(...c);
  if (hi > 1) c = c.map((v) => mix(v, Math.min(m, 1), clamp01((hi - 1) / Math.max(1e-4, hi - Math.min(m, 1))))) as Rgb;
  c = c.map(clamp01) as Rgb;
  return r.grade ? graded(r.grade, c) : c;
}

/* ───────── balance ───────── */

/** 0 a day .. 1 a night: mostly dark, whatever lights there are in it */
export const nightOf = (m: Measure) => (1 - smooth(0.14, 0.3, m.p[4])) * (1 - smooth(0.42, 0.62, m.p[5]));

const PLAIN: Recipe = { gain: [1, 1, 1], black: 0, white: 1, lift: 0, contrast: 0, pivot: 0.45, roll: 0, top: 1, sat: 1, grain: 0, grainColour: 0, clean: 0, edge: 0, crisp: 0, grade: null };

/** how the middle of the picture is lit */
const keyOf = (p: number[]) => 0.5 * p[4] + 0.25 * (p[3] + p[5]);
/** the lift that takes x to y */
const liftFor = (x: number, y: number) => (y - x) / Math.max(1e-3, x * (1 - y));

/** the share of the way towards what a picture should be that it is taken */
const LEVELS = 0.85;
const MIDDLE = 0.6;

/** a picture put right by itself (how it sits with the others: `match`) */
export function balance(m: Measure): Recipe {
  const [lo, , , , , , , , hi] = m.p;
  const night = nightOf(m);
  // log-like: neither black nor white anywhere, and little colour
  const flat = smooth(0.08, 0.2, lo) * (1 - smooth(0.78, 0.92, hi)) * (1 - smooth(0.2, 0.4, m.vivid));
  // lifted by being overexposed: the top is gone and the bottom came up with it
  const washed = smooth(0.06, 0.15, lo) * smooth(0.02, 0.1, m.white);

  // the light's colour. A small cast is a place's own; a warm one keeps some of its warmth
  const size = Math.hypot(m.cast[0], m.cast[1]);
  const warm = m.cast[0] > 0 && m.cast[1] < 0;
  const how = m.sure * smooth(0.03, 0.14, size) * (warm ? 0.86 : 0.92);
  const g = [Math.exp(-m.cast[0] * how), 1, Math.exp(-m.cast[1] * how)] as Rgb;
  // (a grey as it was lit stays as bright as it was)
  const grey: Rgb = [Math.exp(m.cast[0]), 1, Math.exp(m.cast[1])];
  const keep = lum(grey) / lum([grey[0] * g[0], g[1], grey[2] * g[2]]);
  const gain = g.map((x) => x * keep) as Rgb;

  const black = Math.max(0, lo - 0.03) * mix(0.35, 0.95, Math.max(flat, washed * 0.8));
  // white: a picture whose brightest thing is dull has room above it. By night the brightest thing is a lamp,
  // by day it may only be a grey sky
  const want = mix(0.955, 0.9, night);
  const at = (hi - black) / (1 - black);
  const to = at < want ? mix(at, want, LEVELS * mix(0.55, 1, Math.max(flat, night, smooth(0.9, 0.75, hi)))) : at;
  const white = black + (hi - black) / to;
  const level = (x: number) => clamp01((x - black) / (white - black));
  const p = m.p.map(level);

  const r: Recipe = { ...PLAIN, gain, black, white };
  // the middle: into the range where faces are seen, from whichever side it is off
  const key = keyOf(p);
  const from = mix(0.33, 0.17, night);
  const upto = mix(0.52, 0.34, night);
  let aim = key < from ? mix(key, from, MIDDLE) : key > upto ? mix(key, upto, MIDDLE) : key;
  // a figure against the light, or a hard sun: the dark is meant
  const against = smooth(0.45, 0.7, p[6] - p[2]) * (1 - night);
  aim = mix(aim, key, aim > key ? against * 0.6 : 0);
  // grain comes up with the dark
  const grain = Math.max(0, m.noise[0], m.noise[1] * 0.8);
  r.lift = clamp(liftFor(Math.max(0.01, key), aim), -0.55, mix(1.5, 0.7, smooth(0.006, 0.02, grain)));

  // contrast: what is still flat once it has its ends back
  const spread = toned(r, p[6]) - toned(r, p[2]);
  r.pivot = clamp(toned(r, key), 0.25, 0.55);
  r.contrast = clamp((mix(0.5, 0.42, night) - spread) * 0.7, 0, 0.22);
  // a sky that is gone altogether is a shade less than a lamp
  r.top = mix(1, 0.955, smooth(0.04, 0.2, m.white));

  // colour: grey log footage gets back what the camera held down; a picture without any colour stays without
  const some = smooth(0.02, 0.05, m.vivid);
  const now = m.vivid / (white - black);
  r.sat = 1 + some * flat * clamp(0.3 / Math.max(0.05, now) - 1, 0, 0.6) - 0.08 * smooth(0.008, 0.02, grain) * smooth(0, 0.3, r.lift);

  // grain: by how much of it would show once lifted
  const up = (1 + Math.max(0, r.lift)) / (white - black);
  r.grain = Math.max(0, m.noise[0], m.noise[1]);
  r.grainColour = Math.max(0, m.noise[2]);
  r.clean = smooth(0.004, 0.014, Math.max(r.grain, r.grainColour * 1.6) * up);
  r.edge = m.edge < 0 ? 0 : m.edge;
  r.crisp = 1 - 0.75 * smooth(0.004, 0.014, r.grain * up);
  return rolled(r);
}

/* ───────── match ───────── */

/** how a balanced picture sits: what the clips of one video are held against each other by */
export interface Sits {
  key: number;
  black: number;
  spread: number;
  /** what is left of the light's colour, and how sure that is */
  tint: [number, number];
  sure: number;
  vivid: number;
  /** how much of the video's material it is */
  weight: number;
}

export function sits(m: Measure, r: Recipe, weight = 1): Sits {
  const at = (x: number) => toned(r, clamp01((x - r.black) / (r.white - r.black)));
  const p = m.p.map(at);
  const lit = [Math.exp(m.cast[0]), 1, Math.exp(m.cast[1])];
  const cast = Math.max(...lit) - Math.min(...lit);
  return {
    key: keyOf(p),
    black: p[1],
    spread: p[6] - p[2],
    tint: [m.cast[0] + Math.log(r.gain[0] / r.gain[1]), m.cast[1] + Math.log(r.gain[2] / r.gain[1])],
    sure: m.sure,
    // (a cast makes everything look vivid, and it is gone now)
    vivid: (Math.max(m.vivid * 0.4, m.vivid - cast * m.sure * 0.5) / (r.white - r.black)) * r.sat,
    weight,
  };
}

/**
 * A balanced picture brought towards the others it is cut with. Only like is drawn to like: a night stays
 * apart from a noon, but two noons, or two nights, meet.
 */
export function match(r: Recipe, me: Sits, all: Sits[]): Recipe {
  if (all.length < 2) return r;
  let w = 0;
  let key = 0;
  let black = 0;
  let spread = 0;
  let vivid = 0;
  let tw = 0;
  let tu = 0;
  let tv = 0;
  for (const s of all) {
    const near = s.weight * Math.exp(-(((s.key - me.key) / 0.16) ** 2));
    w += near;
    key += s.key * near;
    spread += s.spread * near;
    vivid += s.vivid * near;
    black += s.black * near;
    tw += s.weight * s.sure;
    tu += s.tint[0] * s.weight * s.sure;
    tv += s.tint[1] * s.weight * s.sure;
  }
  const out = { ...r };
  const x = clamp(me.key, 0.02, 0.95);
  const y = x + clamp((key / w - x) * 0.6, -0.06, 0.06);
  // one lift after another is a lift again: (1+a)(1+b)-1
  out.lift = clamp((1 + r.lift) * (1 + liftFor(x, y)) - 1, -0.6, 1.6);
  out.contrast = clamp(r.contrast + clamp((spread / w - me.spread) * 0.35, -0.08, 0.08), -0.1, 0.25);
  out.black = r.black + clamp((me.black - black / w) * 0.4, -0.012, 0.012) * (r.white - r.black);
  out.sat = r.sat * clamp(1 + ((vivid / w) / Math.max(0.04, me.vivid) - 1) * 0.25, 0.94, 1.06);
  if (tw > 0.05) {
    const pull = 0.6 * me.sure;
    const u = clamp((tu / tw - me.tint[0]) * pull, -0.04, 0.04);
    const v = clamp((tv / tw - me.tint[1]) * pull, -0.04, 0.04);
    const g: Rgb = [Math.exp(u), 1, Math.exp(v)];
    const k = 1 / lum(g);
    out.gain = out.gain.map((c, i) => c * g[i] * k) as Rgb;
  }
  return rolled(out);
}

/** part of the way from one recipe to another (a clip whose light changes as it goes) */
export function between(a: Recipe, b: Recipe, k: number): Recipe {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const out = { ...a };
  for (const key of ['black', 'white', 'lift', 'contrast', 'pivot', 'roll', 'top', 'sat', 'grain', 'grainColour', 'clean', 'edge', 'crisp'] as const) out[key] = mix(a[key], b[key], k);
  out.gain = a.gain.map((x, i) => mix(x, b.gain[i], k)) as Rgb;
  return out;
}

/* ───────── grade ───────── */

/** the grades to pick from: `auto` follows the song, `none` leaves the pictures balanced and no more */
export const GRADE_IDS = ['auto', 'none', 'warm', 'cool', 'faded', 'rich', 'muted'] as const;
export type GradeSetting = (typeof GRADE_IDS)[number];
export type GradeId = Exclude<GradeSetting, 'auto' | 'none'>;
export const GRADE_NAMES: Record<GradeSetting, string> = { auto: 'With the song', none: 'None', warm: 'Warm', cool: 'Cool', faded: 'Faded', rich: 'Rich', muted: 'Muted' };

const LOOKS: Record<GradeId, Grade> = {
  // late sun: honey in the lights, a little brown in the shadows
  warm: { shade: [0.028, 0.008, -0.018], light: [1.045, 1.0, 0.9], contrast: 0.07, sat: 1.03, fade: 0.012 },
  // an overcast evening: blue-green shadows, the lights left almost white so skin stays skin
  cool: { shade: [-0.024, 0.008, 0.032], light: [0.955, 1.0, 1.02], contrast: 0.08, sat: 0.92, fade: 0.01 },
  // an old print: black gone soft and a little warm, everything quieter
  faded: { shade: [0.018, 0.008, 0.014], light: [1.0, 0.985, 0.935], contrast: -0.05, sat: 0.82, fade: 0.055 },
  // slide film: deep, dense, full of colour
  rich: { shade: [-0.006, -0.002, 0.012], light: [1.015, 1.0, 0.97], contrast: 0.17, sat: 1.14, fade: 0 },
  // bleached: hard and nearly colourless, but never quite
  muted: { shade: [-0.006, 0.004, 0.012], light: [0.995, 1.0, 0.98], contrast: 0.15, sat: 0.58, fade: 0.008 },
};

/** `much` 0..1 of a grade */
export function weaker(g: Grade, much: number): Grade {
  return { shade: g.shade.map((x) => x * much) as Rgb, light: g.light.map((x) => mix(1, x, much)) as Rgb, contrast: g.contrast * much, sat: mix(1, g.sat, much), fade: g.fade * much };
}

/**
 * The song's own grade: `tone` 0 dark .. 1 bright (what the whole song feels like, with the part leaning it a
 * little either way) goes from cool to warm, and `energy` 0..1 from soft and quiet to dense and full.
 */
export function songGrade(tone: number, energy: number): Grade {
  const t = clamp((tone - 0.5) * 2.6, -1, 1);
  const e = clamp((energy - 0.5) * 2, -1, 1);
  const c = weaker(t < 0 ? LOOKS.cool : LOOKS.warm, Math.abs(t) * 0.85);
  return {
    shade: c.shade,
    light: c.light,
    contrast: 0.05 + 0.055 * e + c.contrast * 0.4,
    sat: 1 + 0.05 * e - (t < 0 ? 0.07 * -t : 0),
    fade: 0.012 * (1 - e) + c.fade * 0.5,
  };
}

export const gradeOf = (id: GradeId): Grade => LOOKS[id];
