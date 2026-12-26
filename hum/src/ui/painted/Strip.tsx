/** the whole song as one strip: every part as wide as it is long, showing the picture it plays in */
import { useEffect, useRef } from 'react';
import { audioEngine } from '../../audio/engine';
import { onFrame } from '../../state/live';
import { fmtTime } from '../song';
import type { SetSlot } from './seam';
import { picture, type SongPart } from './words';

export function Strip({ parts, sets, paper, lit, onLit, onPick }: { parts: SongPart[]; sets: SetSlot[]; paper?: string; lit: string | null; onLit: (id: string | null) => void; onPick: (id: string) => void }) {
  const head = useRef<HTMLElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const end = parts[parts.length - 1]?.end ?? 0;
  // where the song is, without redrawing the page for it
  useEffect(() => {
    if (!end) return;
    return onFrame(() => {
      const h = head.current;
      const w = box.current?.clientWidth ?? 0;
      if (h && audioEngine.kind === 'file') h.style.transform = `translateX(${(Math.min(1, audioEngine.currentTime / end) * w).toFixed(1)}px)`;
    });
  }, [end]);
  if (!parts.length) return null;
  return (
    <div className="dw-strip" ref={box} role="group" aria-label="The song, part by part">
      {parts.map((x, i) => {
        const s = sets.find((y) => y.id === x.set);
        const still = picture(s?.still);
        return (
          <button
            key={i}
            type="button"
            className={`dw-seg ${lit && lit === x.set ? 'lit' : ''}`}
            style={{ flexGrow: Math.max(1, x.end - x.start) }}
            disabled={!s}
            onClick={() => s && onPick(s.id)}
            onPointerEnter={() => onLit(x.set || null)}
            onPointerLeave={() => onLit(null)}
            aria-label={s ? `${x.name}, ${fmtTime(x.start)}: ${s.name}` : `${x.name}, ${fmtTime(x.start)}`}
            data-tip-title={s ? s.name : undefined}
            data-tip={s ? x.why || x.name : undefined}
          >
            <span className="dw-seg-p" style={{ ['--paper' as string]: still ? undefined : paper }}>
              {still && <img src={still} alt="" />}
            </span>
            <span className="dw-seg-n">{x.name}</span>
          </button>
        );
      })}
      <i className="dw-head" ref={head} aria-hidden />
    </div>
  );
}
