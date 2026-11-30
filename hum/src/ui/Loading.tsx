import { useEffect, useRef, useState } from 'react';
import { audioEngine } from '../audio/engine';
import { tapToPlay } from '../state/oneTap';
import { useStudio } from '../state/store';
import { startHumLine } from './humLine';
import { Play } from './Icons';

/**
 * Shown over the stage while Hum listens to a new song for how it feels. It is the start screen
 * carried on: the same veiled stage and the same drawn line (humLine.ts), picking up the shape the
 * start screen was drawing. Here the line's dot is the progress, paced by the song's length (about 4%
 * of it to listen on a computer, more on a phone; planning is quick), the part behind it solid and the
 * part ahead faint; once the song plays the line lifts with it. One calm line under it says what's
 * happening; the lyrics lookup that runs alongside gets a quiet second line, never a toast.
 */
export function LoadingStage() {
  const track = useStudio((s) => s.track);
  const analyzing = useStudio((s) => s.analyzing);
  const startup = useStudio((s) => s.startup);
  const lyricsStatus = useStudio((s) => s.lyricsStatus);
  const show = !!track && track.source !== 'mic' && (analyzing || !!startup);
  const [mounted, setMounted] = useState(show);
  const line = useRef<HTMLCanvasElement>(null);

  // stay mounted briefly after analysis ends so it can fade out
  useEffect(() => {
    if (show) {
      setMounted(true);
      return;
    }
    const id = setTimeout(() => setMounted(false), 450);
    return () => clearTimeout(id);
  }, [show]);

  useEffect(() => {
    if (!mounted || !line.current) return;
    return startHumLine(line.current, null, {
      progress: () => {
        const st = useStudio.getState().startup;
        if (!st) return null;
        // eases toward where this step should be by now, never quite reaching the end
        const secs = (performance.now() - st.since) / 1000;
        const est = st.step === 'listen' ? Math.max(1.5, (st.duration || 180) * (coarse ? 0.07 : 0.04)) : 1.2;
        const k = 1 - Math.exp(-secs / est);
        return st.step === 'listen' ? 0.06 + 0.74 * k : 0.82 + 0.16 * k;
      },
      level: () => (audioEngine.playing ? audioEngine.frame.level * 1.6 + audioEngine.frame.kick * 0.5 : 0),
    });
  }, [mounted]);

  if (!mounted) return null;
  const step = startup?.step ?? 'listen';
  const lyricLine = track?.source === 'file' ? (lyricsStatus === 'searching' ? 'Finding the lyrics' : lyricsStatus === 'found' || lyricsStatus === 'plain' ? 'Lyrics found' : '') : '';
  return (
    <div className={`loading-stage ${show ? 'in' : 'out'}`} role="status" aria-live="polite">
      <div className="ld-veil" aria-hidden />
      <div className="ld-main">
        <p className="ld-now">{step === 'listen' ? 'Listening for how it feels' : 'Planning the video'}</p>
        <div className="ld-line" aria-hidden>
          <canvas ref={line} />
        </div>
        <p className="ld-sub">{lyricLine || '\u00a0'}</p>
      </div>
    </div>
  );
}

const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

/**
 * The song is planned but the browser wouldn't start sound without a tap (autoplay rules): one big
 * play button over the picture. One tap plays the video from the top.
 */
export function TapToPlay() {
  const needs = useStudio((s) => s.needsTap);
  const startup = useStudio((s) => s.startup);
  if (!needs || startup) return null;
  return (
    <button className="tap-play" onClick={() => void tapToPlay()} aria-label="Play the video">
      <span className="tap-play-ring">
        <Play width={30} height={30} style={{ marginLeft: 4 }} />
      </span>
      <span className="tap-play-l">Tap to play</span>
    </button>
  );
}
