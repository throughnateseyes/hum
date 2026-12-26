/**
 * The sing-along brings its own place in the page, so whatever needs the words checked can open it
 * (openWordCheck in state/words.ts) without a host in the app's layout, on a computer and on a phone.
 */
import { createRoot, type Root } from 'react-dom/client';
import { WordCheckSheet } from './WordCheckSheet';

let root: Root | null = null;
let place: HTMLDivElement | null = null;

export function openSheet() {
  if (root) return;
  const back = document.activeElement as HTMLElement | null;
  place = document.createElement('div');
  document.body.append(place);
  root = createRoot(place);
  root.render(
    <WordCheckSheet
      onClose={() => {
        const [r, p] = [root, place];
        root = place = null;
        // (not while it is still drawing itself)
        setTimeout(() => {
          r?.unmount();
          p?.remove();
          back?.focus?.();
        });
      }}
    />,
  );
}
