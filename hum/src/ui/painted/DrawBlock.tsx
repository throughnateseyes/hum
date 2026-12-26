/**
 * "Draw this song" in the Video tab, beside Make: the button and what it takes, then, once it is under
 * way, where it stands and the way back to its page (PaintPage.tsx).
 */
import { useState } from 'react';
import { useAccessGate } from '../../director/access';
import { useStudio } from '../../state/store';
import { openPaintPage } from './page';
import { drawThisSong, resumePainting, usePainting } from './seam';
import { useCan } from './useCan';
import { useNow } from './useNow';
import { count, HOSTED, HOW_LONG, picture, pitching, shortLine, spent, TO_ROUGH, waiting, workedFor, working } from './words';
import './painted.css';

export function DrawBlock() {
  const track = useStudio((s) => s.track);
  // (not in the middle of planning the ordinary video)
  const ready = useStudio((s) => !!s.analysis?.sections.length && !s.planning);
  const stage = usePainting((s) => s.stage);
  if (!track || track.source === 'mic') return null;
  return <div className="dw-block">{stage === 'idle' ? <Start ready={ready} /> : <Under />}</div>;
}

function Start({ ready }: { ready: boolean }) {
  const via = useAccessGate((s) => s.via);
  const words = useStudio((s) => s.lyricsStatus);
  const [wishing, setWishing] = useState(false);
  const [wish, setWish] = useState('');
  const hosted = via === 'api';
  const can = useCan() && ready;
  const start = () => {
    if (!can) return;
    drawThisSong(wish.trim() ? { wish: wish.trim() } : undefined);
    openPaintPage('song');
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        start();
      }}
    >
      <button
        className="btn dw-go"
        disabled={!can}
        aria-describedby="dw-note"
        data-tip-title="Draw this song"
        data-tip="Claude looks the song up, makes up a style for it and paints a video with the words in it. You pick from three directions, then watch a rough cut before the long part begins."
      >
        Draw this song
      </button>
      <p className="field-note" id="dw-note">
        {hosted ? HOSTED : `Takes ${HOW_LONG} on this computer, with your Claude plan. After ${TO_ROUGH} there is a rough cut of the whole song to watch.`}
        {!hosted && ready && words === 'none' && ' There are no lyrics yet, so it goes by the sound and what it can look up.'}
      </p>
      {!hosted &&
        (wishing ? (
          <input className="txt dw-wish" autoFocus maxLength={300} value={wish} onChange={(e) => setWish(e.target.value)} placeholder="In winter. No people." aria-label="Your wish for the drawing" />
        ) : (
          <button type="button" className="dw-link" disabled={!can} onClick={() => setWishing(true)}>
            Add a wish
          </button>
        ))}
    </form>
  );
}

/** under way, waiting, stopped or done: one row that says so and opens the page */
function Under() {
  const p = usePainting();
  const now = useNow(p.since !== null);
  const chosen = p.pitches.find((x) => x.id === p.chosen);
  const still = picture(p.sets.find((s) => s.still)?.still ?? (chosen ?? p.pitches.find((x) => x.still))?.still);
  const title = p.stage === 'done' ? (chosen?.pitch?.name ?? 'The drawing') : shortLine(p);
  const ready = p.pitches.filter((x) => x.state === 'ready').length;
  const sub =
    p.stage === 'done'
      ? `Drawn, ${p.sets.length} places`
      : p.stage === 'choose'
        ? pitching(p)
          ? `${count(ready)} to look at already`
          : `${count(ready)} to look at. It waits for you.`
        : p.stage === 'stopped' || p.stage === 'failed'
          ? 'What’s drawn is kept'
          : waiting(p)
            ? 'It waits for you'
          : `${spent(workedFor(p, now))}${p.stage === 'drawing' || p.stage === 'first' ? '' : ' · goes on by itself'}`;
  return (
    <>
      <button type="button" className="dw-row" onClick={() => openPaintPage()} aria-label={`${title}. ${sub}. Open the drawing`}>
        {still && <img src={still} alt="" />}
        <span className="dw-row-t">
          <b>{title}</b>
          <span>{sub}</span>
        </span>
        {working(p) || (p.stage === 'choose' && pitching(p) > 0) ? <span className="spin" aria-hidden /> : null}
        <span className={`btn sm ${p.stage === 'choose' || waiting(p) ? 'primary' : ''}`} aria-hidden>
          {p.stage === 'choose' ? 'Choose' : p.stage === 'watch' ? 'Watch' : p.stage === 'look' ? 'Look' : 'Open'}
        </span>
      </button>
      {(p.stage === 'stopped' || p.stage === 'failed') && (
        <div className="dw-row-more">
          {p.stage === 'failed' && p.error && <p className="field-note">{p.error}</p>}
          {p.resumable && (
            <button type="button" className="btn sm" onClick={resumePainting}>
              {p.stage === 'failed' ? 'Try again' : 'Go on drawing'}
            </button>
          )}
        </div>
      )}
    </>
  );
}
