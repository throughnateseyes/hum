/**
 * The words, before anything is made of them: they will stand in the picture, so a wrong one is a wrong
 * drawing. Hum listens first (state/words.ts); where it isn't sure, the person does, line by line, on the
 * sheet that opens over this page (src/ui/words).
 */
import { useState } from 'react';
import { useStudio } from '../../state/store';
import { openWordCheck, useWords } from '../../state/words';
import { fmtTime } from '../song';
import { usePainting } from './seam';

export function WordsView() {
  const { phase, by, frac, trouble } = useWords();
  const lyrics = useStudio((s) => s.lyrics);
  const status = useStudio((s) => s.lyricsStatus);
  const auto = usePainting((s) => s.auto);
  const begun = usePainting((s) => s.stage !== 'idle' && s.stage !== 'words' && !(s.stage === 'stopped' && !s.brief));
  const [opening, setOpening] = useState(false);
  const n = lyrics?.lines.length ?? 0;
  const open = () => {
    setOpening(true);
    void openWordCheck()
      .catch(() => useStudio.getState().flash('The words couldn’t be opened. Try again.'))
      .finally(() => setOpening(false));
  };
  const says =
    status === 'searching'
      ? 'Looking for the lyrics.'
      : !n
        ? 'This song has no lyrics here, so the video is drawn without words.'
        : phase === 'ready'
          ? by === 'person'
            ? `You went through all ${n} lines. They are right and on time.`
            : `Hum listened to all ${n} lines. They match what is sung.`
          : phase === 'checking'
            ? `Hum is listening to the song and comparing it with the ${n} lines.`
            : phase === 'ask'
              ? `${trouble ? `${trouble} ` : ''}Some of the ${n} lines need your ear: play them, and say if they are right.`
              : begun
                ? `${n} lines. The directions and the video are made from these.`
                : `${n} lines. ${auto ? 'They are listened to before the drawing starts.' : 'Hum listens to them before the drawing starts.'}`;
  return (
    <div className="dw-view">
      <header className="dw-title dw-title-row">
        <div>
          <h2>The words</h2>
          <p>They are painted into the video, so they have to be right first.</p>
        </div>
        {n > 0 && phase !== 'checking' && (
          <button type="button" className={`btn lg ${phase === 'ask' ? 'primary' : ''}`} disabled={opening} onClick={open}>
            {phase === 'ask' ? 'Listen through them' : 'Go through them'}
          </button>
        )}
      </header>
      <p className="dw-checked" role="status">
        {says}
      </p>
      {phase === 'checking' && <progress className="dw-progress" max={1} value={frac} aria-label="Listening" />}
      {n > 0 && (
        <ol className="dw-lyrics" aria-label="The lines">
          {lyrics!.lines.map((l, i) => (
            <li key={i}>
              <span className="t">{lyrics!.synced ? fmtTime(l.t) : ''}</span>
              {l.text}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
