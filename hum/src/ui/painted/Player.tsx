/**
 * The video as it plays, small, on the page: the stage goes on drawing under it, and this shows the same
 * frames. A tap plays and pauses. `from`: where the song is taken to when it is put on here.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { audioEngine } from '../../audio/engine';
import { live, onFrame } from '../../state/live';
import { Play } from '../Icons';
import { playPainted, usePainting } from './seam';

export function Player({ still, name, from }: { still?: string; name: string; from?: number }) {
  const on = usePainting((s) => s.playing);
  const playing = useSyncExternalStore(onFrame, () => audioEngine.playing);
  const video = useRef<HTMLVideoElement>(null);
  // the still stands there until the song is first played from here
  const [begun, setBegun] = useState(false);
  const shown = on && (begun || playing);

  useEffect(() => {
    const v = video.current;
    const canvas = live.stage?.canvas;
    if (!shown || !v || !canvas?.captureStream) return;
    const stream = canvas.captureStream();
    v.srcObject = stream;
    void v.play().catch(() => undefined);
    return () => {
      stream.getTracks().forEach((t) => t.stop());
      v.srcObject = null;
    };
  }, [shown]);

  const press = () => {
    if (!on) playPainted();
    if (!begun && !playing && from !== undefined) audioEngine.seek(from);
    setBegun(true);
    if (!playing || on) audioEngine.toggle();
  };
  const goes = on && playing;
  return (
    <button type="button" className={`dw-player ${goes ? 'on' : ''}`} onClick={press} aria-label={goes ? 'Pause' : `Play ${name}`}>
      <span className="dw-sheet">
        {still && !shown && <img src={still} alt="" />}
        {shown && <video ref={video} muted playsInline aria-hidden />}
      </span>
      {!goes && (
        <span className="dw-play" aria-hidden>
          <Play width={18} height={18} />
        </span>
      )}
    </button>
  );
}
