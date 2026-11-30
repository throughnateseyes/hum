/** small helpers shared by the bottom bar's timeline and the breakdown view */
import type { Preset, TrackAnalysis } from '../core/types';
import { STATIC_THUMBS } from './Library';

export const fmtTime = (t: number) => {
  if (!isFinite(t)) return '0:00';
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
};

/* sections that sound alike share a colour. The colours are tokens in index.css (--group-N, a strong
   colour for dots and text, and --group-tint-N, a soft fill behind it), so each has a dark-theme
   variant: use the var() strings in styles, and cssVar() on a canvas */
export const GROUP_COUNT = 8;
export const groupInk = (group: number) => `var(--group-${group % GROUP_COUNT})`;
export const groupInkVar = (group: number) => `--group-${group % GROUP_COUNT}`;
export const groupTintVar = (group: number) => `--group-tint-${group % GROUP_COUNT}`;

/** each drop with its strength (0..1): the analysis' own numbers when it has them, else every drop is full size */
export function dropList(a: TrackAnalysis): { t: number; strength: number; why: string }[] {
  if (a.dropInfo?.length) return a.dropInfo;
  return a.drops.map((t) => ({ t, strength: 1, why: '' }));
}

/** a look's picture: its thumbnail, else a gradient of its palette */
export function lookBg(p: Preset): { backgroundImage: string } {
  const url = STATIC_THUMBS[p.id];
  if (url) return { backgroundImage: `url(${url})` };
  const { bg, accent, accent2 } = p.palette;
  return { backgroundImage: `linear-gradient(135deg, ${bg} 0%, ${accent} 60%, ${accent2} 100%)` };
}
