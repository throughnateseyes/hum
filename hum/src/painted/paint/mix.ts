/** Colour as paint: hex to numbers, mixing the way pigment does, and the painter's own random numbers. */
export type RGB = [number, number, number];

export function rgb(hex: string | undefined, or: RGB = [0.5, 0.5, 0.5]): RGB {
  let h = (hex ?? '').trim().replace('#', '');
  if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
  const v = Number.parseInt(h.slice(0, 6), 16);
  if (h.length < 6 || !Number.isFinite(v)) return or;
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

export const luma = (c: RGB) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const soft = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a || 1e-6));
  return t * t * (3 - 2 * t);
};

/**
 * Two paints stirred together. Half way between mixing light (what a computer gradient does) and mixing
 * pigment (yellow and blue go green, and the middle is a little deeper than either). Same as `mixPaint` in glsl.ts.
 */
export function mixPaint(a: RGB, b: RGB, t: number): RGB {
  return [0, 1, 2].map((i) => {
    const light = a[i] + (b[i] - a[i]) * t;
    const deep = Math.pow(Math.max(a[i], 0.02), 1 - t) * Math.pow(Math.max(b[i], 0.02), t);
    return light * 0.5 + deep * 0.5;
  }) as RGB;
}

/** the colour a shape turns to away from the light: the shade colour, never lighter than the fill itself */
export function shadeOf(fill: RGB, shade: RGB): RGB {
  const stained = fill.map((v, i) => v * (0.35 + 0.65 * shade[i])) as RGB;
  let out = mixPaint(stained, shade, 0.45);
  const top = luma(fill) * 0.72;
  const l = luma(out);
  if (l > top) out = out.map((v) => (v * top) / Math.max(l, 1e-4)) as RGB;
  return out;
}

/** the colour with the light on it. Same as `lift` in glsl.ts */
export const lift = (c: RGB, light: RGB): RGB => c.map((v, i) => v + (1 - (1 - v) * (1 - 0.42 * light[i]) - v) * 0.85) as RGB;
/** as light mixes, not as paint */
export const mixLight = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export type Rand = () => number;
export function random(seed: number): Rand {
  let a = (Math.imul(Math.floor(seed * 1000) | 0, 0x9e3779b1) ^ 0x5bd1e995) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** a slow, smooth -1..1 along a line: how a hand drifts */
export function drift(rand: Rand): (x: number) => number {
  const v = Array.from({ length: 64 }, () => rand() * 2 - 1);
  return (x) => {
    const i = Math.floor(x);
    const f = x - i;
    const u = f * f * (3 - 2 * f);
    return v[((i % 64) + 64) % 64] * (1 - u) + v[(((i + 1) % 64) + 64) % 64] * u;
  };
}
