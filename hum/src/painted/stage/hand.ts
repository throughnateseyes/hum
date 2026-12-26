/** The song's hand, ready to write with. One per style. */
import type { Hand, Style } from '../format';
import type { Letters } from '../letters/types';
import { glyphsFor, usualHand } from '../letters/hands';

const kept = new WeakMap<Style, Letters>();

/** a style from before hands: written with its fullest paint, plainly */
function handOf(style: Style): Hand {
  if (style.hand) return style.hand;
  const full = Object.entries(style.paints).sort(([, a], [, b]) => (b.opacity ?? 1) - (a.opacity ?? 1))[0]?.[0] ?? '';
  return { ...usualHand('signpainter'), paint: full };
}

export function lettersOf(style: Style): Letters {
  let l = kept.get(style);
  if (!l) kept.set(style, (l = glyphsFor(handOf(style), style)));
  return l;
}
