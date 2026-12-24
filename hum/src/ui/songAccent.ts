/**
 * Hum has no colour of its own: the UI takes its colour from the look on the stage. The accent is the
 * look's accent, tuned so it reads on the panels in the theme on screen, and the surfaces (the canvas,
 * the panels, the wells) keep their lightness but lean a little toward the look's ground, so a navy night
 * and a peach autumn each make their own room. Both are tokens set on <html>. A look with no colour to
 * speak of leaves the neutrals in index.css.
 *
 * It changes only when the look or the theme does (never per frame), a moment after the change so a
 * pointer passing over looks doesn't flicker the panels, and index.css eases the tokens (600ms, the surfaces slower)
 * (they're registered with @property), so the UI warms from one colour to the next as the video moves
 * through its parts. It never touches the stage or a render: those draw from the palette itself.
 */
import { useStudio } from '../state/store';
import { useTheme, type ResolvedTheme } from '../state/theme';

const PANEL: Record<ResolvedTheme, string> = { light: '#f6f6f6', dark: '#17171a' };
/** each surface: how light it is (index.css's own value) and how much of the look's hue it takes (OKLCH chroma) */
const SURFACES = {
  '--canvas': { light: ['#ebebeb', 0.011], dark: ['#0e0e10', 0.014] },
  '--panel': { light: ['#f6f6f6', 0.005], dark: ['#17171a', 0.016] },
  '--panel-2': { light: ['#f0f0f0', 0.007], dark: ['#1d1d21', 0.018] },
  '--sel': { light: ['#e3e3e3', 0.012], dark: ['#2a2a2f', 0.022] },
  '--well': { light: ['#e7e7e7', 0.01], dark: ['#232327', 0.02] },
  '--well-hover': { light: ['#dfdfdf', 0.013], dark: ['#2a2a2f', 0.022] },
} as const satisfies Record<string, Record<ResolvedTheme, readonly [string, number]>>;
/** below this the look's ground is a black, a white or a grey, with no hue worth taking */
const MIN_GROUND = 0.012;
/** text in the accent (the next step, a chosen tile) wants this much contrast on the panel */
const MIN_CONTRAST = 4.5;
/** below this OKLCH chroma a colour reads as a grey: keep the neutral accent */
const MIN_CHROMA = 0.045;
const TOKENS = ['--accent', '--accent-soft', '--accent-hover', '--accent-tint', '--on-accent'] as const;

/* ── colour maths: sRGB ⇄ OKLab, and WCAG contrast ── */

type RGB = [number, number, number];
const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGam = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function hexRgb(hex: string): RGB | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as RGB;
}
const rgbHex = (c: RGB) => '#' + c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('');

function oklch(c: RGB): [number, number, number] {
  const [r, g, b] = c.map(toLin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), Math.atan2(B, A)];
}

/** OKLCH → linear sRGB (may be out of gamut) */
function fromOklch(L: number, C: number, h: number): RGB {
  const A = C * Math.cos(h);
  const B = C * Math.sin(h);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}

/** the colour at this lightness and hue, its chroma cut back until it fits in sRGB */
function inGamut(L: number, C: number, h: number): RGB {
  const fits = (c: number) => fromOklch(L, c, h).every((v) => v >= -0.0005 && v <= 1.0005);
  let lo = 0;
  let hi = C;
  if (!fits(hi)) {
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid;
      else hi = mid;
    }
    C = lo;
  }
  return fromOklch(L, C, h).map((v) => toGam(Math.min(1, Math.max(0, v)))) as RGB;
}

const lum = (c: RGB) => {
  const [r, g, b] = c.map(toLin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: RGB, b: RGB) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const mix = (a: RGB, b: RGB, t: number): RGB => a.map((v, i) => v + (b[i] - v) * t) as RGB;

/** the five tokens for a palette accent in a theme, or null to keep the neutral one */
export function accentTokens(hex: string | undefined, theme: ResolvedTheme): Record<(typeof TOKENS)[number], string> | null {
  const src = hex ? hexRgb(hex) : null;
  if (!src) return null;
  let [L, C, h] = oklch(src);
  if (C < MIN_CHROMA) return null;
  const panel = hexRgb(PANEL[theme])!;
  // keep it a colour, not a neon: a ceiling on chroma, and a band of lightness that reads on the panel
  C = Math.min(C, theme === 'light' ? 0.2 : 0.15);
  const dark = theme === 'dark';
  L = dark ? Math.min(0.86, Math.max(0.7, L)) : Math.min(0.6, Math.max(0.4, L));
  let c = inGamut(L, C, h);
  for (let i = 0; i < 40 && contrast(c, panel) < MIN_CONTRAST; i++) {
    L += dark ? 0.01 : -0.01;
    c = inGamut(L, C, h);
  }
  const white: RGB = [1, 1, 1];
  const black: RGB = [0.07, 0.07, 0.06];
  return {
    '--accent': rgbHex(c),
    '--accent-hover': rgbHex(inGamut(L + (dark ? 0.05 : -0.06), C, h)),
    '--accent-soft': rgbHex(mix(panel, c, dark ? 0.22 : 0.13)),
    '--accent-tint': rgbHex(mix(panel, c, dark ? 0.3 : 0.18)),
    '--on-accent': contrast(c, white) >= contrast(c, black) ? '#ffffff' : '#121210',
  };
}

/** the surfaces for a look in a theme, leaning toward its ground (or its accent, on a plain ground); null for neutral */
export function surfaceTokens(ground: string, accent: string, theme: ResolvedTheme): Record<keyof typeof SURFACES, string> | null {
  const g = hexRgb(ground);
  const a = hexRgb(accent);
  const [, gc, gh] = g ? oklch(g) : [0, 0, 0];
  const [, ac, ah] = a ? oklch(a) : [0, 0, 0];
  if (gc < MIN_GROUND && ac < MIN_CHROMA) return null;
  const h = gc >= MIN_GROUND ? gh : ah;
  return Object.fromEntries(
    Object.entries(SURFACES).map(([k, v]) => {
      const [base, chroma] = v[theme];
      return [k, rgbHex(inGamut(oklch(hexRgb(base)!)[0], chroma, h))];
    }),
  ) as Record<keyof typeof SURFACES, string>;
}

/* ── keeping <html> in step ── */

let shown = '';
let wait: ReturnType<typeof setTimeout> | undefined;
let settle: ReturnType<typeof setTimeout> | undefined;

function want(): string {
  const s = useStudio.getState();
  return `${s.palette.accent}|${s.palette.bg}|${useTheme.getState().resolved}`;
}

function apply() {
  const key = want();
  if (key === shown) return;
  shown = key;
  const [hex, ground, theme] = key.split('|') as [string, string, ResolvedTheme];
  const t = accentTokens(hex, theme);
  const g = surfaceTokens(ground, hex, theme);
  const root = document.documentElement;
  for (const k of TOKENS) {
    if (t) root.style.setProperty(k, t[k]);
    else root.style.removeProperty(k);
  }
  for (const k of Object.keys(SURFACES) as (keyof typeof SURFACES)[]) {
    if (g) root.style.setProperty(k, g[k]);
    else root.style.removeProperty(k);
  }
  // canvases that read the tokens (themeColors.cssVar) cache them; a new key once the ease is over
  clearTimeout(settle);
  settle = setTimeout(() => (root.dataset.accent = `${t?.['--accent'] ?? 'plain'} ${g?.['--panel'] ?? ''}`), 650);
}

function schedule(delay: number) {
  clearTimeout(wait);
  wait = setTimeout(apply, delay);
}

if (typeof document !== 'undefined') {
  // cheap: only a string compare per store change, and the work happens when the look itself changes
  let last = want();
  useStudio.subscribe(() => {
    const k = want();
    if (k === last) return;
    last = k;
    schedule(220);
  });
  useTheme.subscribe(() => {
    last = want();
    schedule(0);
  });
  apply();
}
