/**
 * The drawing job, wherever the person is in the app: a small line in the top bar (over the picture on a
 * phone) that says where it stands and opens its page. When it needs them, for a yes,
 * it says so here, in a note and in the browser tab's title, since they may well be elsewhere by then.
 */
import { useEffect, useRef } from 'react';
import { useStudio } from '../../state/store';
import { openPaintPage, usePaintPage } from './page';
import { usePainting, type PaintStage } from './seam';
import { shortLine, waiting, working } from './words';
import './painted.css';

/** the three times it waits */
const SAYS: Partial<Record<PaintStage, { flash: string; title: string }>> = {
  choose: { flash: 'The directions are drawn. Pick one and it goes on.', title: 'Pick a direction' },
  watch: { flash: 'The rough cut is ready. Watch it, and say yes or what to change.', title: 'Watch the rough cut' },
  look: { flash: 'The first place is finished. Say yes and the rest is drawn like it.', title: 'One place is finished' },
};

export function PaintChip() {
  const stage = usePainting((s) => s.stage);
  const line = usePainting(shortLine);
  const busy = usePainting(working);
  const open = usePaintPage((s) => s.open);
  // from here on nothing happens without the person
  const waits = usePainting(waiting);
  const says = SAYS[stage];
  const was = useRef(stage);

  useEffect(() => {
    const before = was.current;
    was.current = stage;
    if (before === stage || usePaintPage.getState().open) return;
    const { flash } = useStudio.getState();
    if (stage === 'done' && before === 'drawing') flash('Your song is drawn.');
    else if (stage === 'failed') flash('The drawing got stuck. What’s drawn is kept.');
  }, [stage]);
  // (`waits` is also true when a song is opened that was left here: said then too, it is still what's next)
  useEffect(() => {
    if (waits && says && !usePaintPage.getState().open) useStudio.getState().flash(says.flash);
  }, [waits, says]);

  // the page is fetched before it is asked for, so it opens at once
  const any = stage !== 'idle';
  useEffect(() => {
    if (any) void import('./PaintPage').catch(() => undefined);
  }, [any]);

  // the browser tab, for someone who went to do something else
  useEffect(() => {
    if (!waits || !says) return;
    const title = document.title;
    document.title = `${says.title} · ${title}`;
    return () => {
      document.title = title;
    };
  }, [waits, says]);

  if (!line || open) return null;
  return (
    <button type="button" className={`dw-chip ${waits ? 'wait' : ''}`} onClick={() => openPaintPage()} data-tip="Open the drawing">
      {(busy || (stage === 'choose' && !waits)) && <span className="spin" aria-hidden />}
      <span role="status">{line}</span>
    </button>
  );
}
