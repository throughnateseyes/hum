/** one drawn frame as large as the window allows, with its neighbours a key or a tap away */
import { useEffect, useRef } from 'react';
import { Chevron, X } from '../Icons';

export function Large({ shots, at, onAt, onClose, pick }: { shots: { id: string; src: string; name: string }[]; at: string; onAt: (id: string) => void; onClose: () => void; pick?: (id: string) => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const i = Math.max(0, shots.findIndex((s) => s.id === at));
  const shot = shots[i];
  useEffect(() => {
    const d = box.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  if (!shot) return null;
  const go = (by: number) => onAt(shots[(i + by + shots.length) % shots.length].id);
  return (
    <dialog
      ref={box}
      className="dw-large"
      aria-label={shot.name}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'ArrowRight') go(1);
        else if (e.key === 'ArrowLeft') go(-1);
        else if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <img src={shot.src} alt={shot.name} />
      <div className="dw-large-bar">
        {shots.length > 1 && (
          <button type="button" className="btn icon ghost prev" aria-label="The one before" onClick={() => go(-1)}>
            <Chevron width={14} height={14} />
          </button>
        )}
        <b>{shot.name}</b>
        {shots.length > 1 && (
          <button type="button" className="btn icon ghost next" aria-label="The next one" onClick={() => go(1)}>
            <Chevron width={14} height={14} />
          </button>
        )}
        <span className="spacer" />
        {pick && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              pick(shot.id);
              onClose();
            }}
          >
            Pick this one
          </button>
        )}
        <button type="button" className="btn icon ghost" aria-label="Close" onClick={onClose}>
          <X width={15} height={15} />
        </button>
      </div>
    </dialog>
  );
}
