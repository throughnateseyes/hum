/**
 * Theme colours for the canvases that draw UI (the timeline's waveform, the breakdown): they read
 * the same CSS tokens as the stylesheets, so they follow the theme. Cached per theme, so reading
 * them every frame costs nothing.
 */

let cacheFor: string | undefined;
const cache = new Map<string, string>();

/** the theme now on the page ('light' | 'dark'); a canvas that caches drawings keys them on this */
export const themeKey = () => document.documentElement.dataset.theme ?? 'light';

/** a CSS custom property's value on <html>, e.g. cssVar('--ink') */
export function cssVar(name: string): string {
  // the accent follows the song (songAccent.ts), so it is part of the key too
  const k = `${themeKey()}|${document.documentElement.dataset.accent ?? ''}`;
  if (k !== cacheFor) {
    cache.clear();
    cacheFor = k;
  }
  let v = cache.get(name);
  if (v === undefined) {
    v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    cache.set(name, v);
  }
  return v;
}

/** a colour (#rgb, #rrggbb or rgb()/rgba()) at an opacity, as rgba() */
export function withAlpha(color: string, a: number): string {
  let r = 0;
  let g = 0;
  let b = 0;
  let base = 1;
  const hex = color.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join('') : hex[1];
    r = parseInt(h.slice(0, 2), 16);
    g = parseInt(h.slice(2, 4), 16);
    b = parseInt(h.slice(4, 6), 16);
  } else {
    const m = color.match(/rgba?\(([^)]+)\)/i);
    if (!m) return color;
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    [r, g, b] = p;
    if (p.length > 3) base = p[3];
  }
  return `rgba(${r},${g},${b},${+(a * base).toFixed(3)})`;
}
