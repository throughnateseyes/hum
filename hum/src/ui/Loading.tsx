import { useEffect, useRef, useState } from 'react';
import { tapToPlay } from '../state/oneTap';
import { wakeScene } from '../state/startScene';
import { useStudio } from '../state/store';
import { Play } from './Icons';

/** the picture is already partly awake when Hum starts to listen, and fully awake as the video starts */
const WAKE_FROM = 0.3;

/**
 * Shown over the stage while Hum listens to a new song for how it feels. It is the start screen carried
 * on: the same scene (state/startScene.ts), which lights up as Hum gets through the song, so the light in
 * the picture is the progress. A thin line under the words says the same thing plainly. It is paced by
 * the song's length (about 4% of it to listen on a computer, more on a phone; planning is quick). One
 * line says what's happening; the lyrics lookup that runs alongside gets a quiet second one, never a toast.
 */
export function LoadingStage() {
  const track = useStudio((s) => s.track);
  const analyzing = useStudio((s) => s.analyzing);
  const startup = useStudio((s) => s.startup);
  const lyricsStatus = useStudio((s) => s.lyricsStatus);
  const show = !!track && track.source !== 'mic' && (analyzing || !!startup);
  const [mounted, setMounted] = useState(show);
  const bar = useRef<HTMLSpanElement>(null);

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
    if (!show) return;
    let raf = 0;
    let shown = 0;
    const since = performance.now();
    const step = () => {
      raf = requestAnimationFrame(step);
      const st = useStudio.getState().startup;
      // eases toward where this step should be by now, never quite reaching the end
      const secs = (performance.now() - (st?.since ?? since)) / 1000;
      const est = st?.step === 'plan' ? 1.2 : Math.max(1.5, (st?.duration || 180) * (coarse ? 0.07 : 0.04));
      const k = 1 - Math.exp(-secs / est);
      // the length is only known once the song is decoded: the line never steps back for it
      shown = Math.max(shown, st?.step === 'plan' ? 0.82 + 0.16 * k : 0.06 + 0.74 * k);
      if (bar.current) bar.current.style.transform = `scaleX(${shown.toFixed(4)})`;
      wakeScene(WAKE_FROM + (1 - WAKE_FROM) * shown);
    };
    step();
    return () => {
      cancelAnimationFrame(raf);
      wakeScene(0);
    };
  }, [show]);

  if (!mounted) return null;
  const step = startup?.step ?? 'listen';
  const lyricLine = track?.source === 'file' ? (lyricsStatus === 'searching' ? 'Finding the lyrics' : lyricsStatus === 'found' || lyricsStatus === 'plain' ? 'Lyrics found' : '') : '';
  return (
    <div className={`loading-stage ${show ? 'in' : 'out'}`} role="status" aria-live="polite">
      <div className="ld-shade" aria-hidden />
      <div className="ld-main">
        <p className="ld-now">{step === 'listen' ? 'Listening' : 'Planning the video'}</p>
        <p className="ld-sub">{lyricLine || '\u00a0'}</p>
        <div className="ld-line" aria-hidden>
          <span ref={bar} />
        </div>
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
