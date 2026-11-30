import type { PeekLook } from '../render/stage';
import { hideTip, registerPeek } from './Tip';

/**
 * Hover a look or scene (in the Library, on the timeline, in the Part tab) and it plays live in a
 * preview card beside it. The card is the tooltip layer's own (Tip.tsx), so it has the same look,
 * timing and placement as every other tip; when there is nothing to play (the stage already shows
 * it, or a clip is loaded) the card shows the look's picture instead.
 */

export function hidePeek() {
  hideTip(true);
}

/**
 * Props for a hoverable look. `getLook` returns null when there is nothing to play live (for example,
 * the row is what the stage is already showing).
 */
export function peekHandlers(opts: { key: string; title: string; hint: string; poster?: string; place?: 'right' | 'above'; keycap?: string; getLook: () => PeekLook | null }) {
  registerPeek(opts);
  return { 'data-tip-peek': opts.key };
}
