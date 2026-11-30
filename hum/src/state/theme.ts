/**
 * The colour theme: light, dark, or 'auto' (follows the system). It's a preference of this browser,
 * not part of a project, so it lives in its own localStorage key and never in undo history.
 * Applied as data-theme="light" | "dark" on <html>; the tokens in index.css do the rest. index.html
 * runs the same few lines inline before first paint, so the page never flashes the wrong theme.
 */
import { create } from 'zustand';

export type Theme = 'light' | 'dark' | 'auto';
export type ResolvedTheme = 'light' | 'dark';

/** keep in step with the inline script in index.html */
export const THEME_KEY = 'hum.theme';

const darkQuery = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;

function readTheme(): Theme {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (v === 'light' || v === 'dark' || v === 'auto') return v;
  } catch {
    /* storage blocked (private windows): use the default */
  }
  return 'light';
}

const resolve = (t: Theme): ResolvedTheme => (t === 'auto' ? (darkQuery?.matches ? 'dark' : 'light') : t);

const initial = readTheme();
export const useTheme = create<{ theme: Theme; resolved: ResolvedTheme }>(() => ({ theme: initial, resolved: resolve(initial) }));

function apply() {
  if (typeof document !== 'undefined') document.documentElement.dataset.theme = useTheme.getState().resolved;
}

/** choose a theme; remembered in this browser */
export function setTheme(theme: Theme) {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* not remembered, but still applied */
  }
  useTheme.setState({ theme, resolved: resolve(theme) });
  apply();
}

// 'auto' follows the system as it changes (say, at sunset)
darkQuery?.addEventListener('change', () => {
  const { theme } = useTheme.getState();
  if (theme !== 'auto') return;
  useTheme.setState({ resolved: resolve(theme) });
  apply();
});

apply();
