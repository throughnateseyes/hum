/**
 * Whether the drawing page is open and which of its views is up. There is one for every stage of the work:
 * the words, what the song is about, the directions, the rough cut, the first finished place, all of them. It never changes view by itself while someone may be reading: the bar at the
 * foot of the page says what is ready instead.
 */
import { create } from 'zustand';
import { usePainting, type Painting, type PaintStage } from './seam';

export type PaintView = 'words' | 'song' | 'directions' | 'rough' | 'first' | 'places';

interface Page {
  open: boolean;
  view: PaintView;
}
export const usePaintPage = create<Page>(() => ({ open: false, view: 'song' }));

/** the stage the job is at, or was at when it stopped */
export const stageOf = (s: Pick<Painting, 'stage' | 'from'>): PaintStage => (s.stage === 'stopped' || s.stage === 'failed' ? (s.from ?? 'research') : s.stage);

/** the view that has the most to say at a stage. While the directions are drawn there is the brief to read */
export function viewFor(stage: PaintStage): PaintView {
  if (stage === 'words') return 'words';
  if (stage === 'choose') return 'directions';
  if (stage === 'board' || stage === 'rough' || stage === 'watch') return 'rough';
  if (stage === 'first' || stage === 'look') return 'first';
  if (stage === 'drawing' || stage === 'done') return 'places';
  return 'song';
}

export function openPaintPage(view?: PaintView) {
  usePaintPage.setState({ open: true, view: view ?? viewFor(stageOf(usePainting.getState())) });
}
export const closePaintPage = () => usePaintPage.setState({ open: false });
export const showPaintView = (view: PaintView) => usePaintPage.setState({ view });
