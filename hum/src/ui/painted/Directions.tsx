/**
 * Three ways this song could be drawn, each with one real finished picture. This is the one place the job
 * waits for the person: nothing more is drawn until they pick one, change something about it, or ask for
 * others.
 */
import { useEffect, useRef, useState } from 'react';
import { Expand } from '../Icons';
import { Large } from './Large';
import { showPaintView } from './page';
import { choosePitch, morePitches, retryPitch, usePainting, type PitchSlot } from './seam';
import { count, hexes, materials, minutes, paperOf, picture } from './words';

const NTH = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth'];

export function DirectionsView() {
  const stage = usePainting((s) => s.stage);
  const pitches = usePainting((s) => s.pitches);
  const chosen = usePainting((s) => s.chosen);
  const rough = usePainting((s) => minutes(s).rough);
  const [pick, setPick] = useState<string | null>(null);
  const [large, setLarge] = useState<string | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const ready = pitches.filter((p) => p.state === 'ready');
  const drawing = pitches.filter((p) => p.state === 'drawing').length;
  const open = !chosen;
  const canPick = open && stage === 'choose';

  // three more were asked for: bring them into view
  const seen = useRef(pitches.length);
  useEffect(() => {
    if (pitches.length > seen.current && seen.current > 0) grid.current?.children[seen.current]?.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' });
    seen.current = pitches.length;
  }, [pitches.length]);

  const move = (from: string, by: number) => {
    const at = ready.findIndex((p) => p.id === from);
    const to = ready[(at + by + ready.length) % ready.length];
    if (!to) return;
    setPick(to.id);
    grid.current?.querySelector<HTMLElement>(`[data-pitch="${CSS.escape(to.id)}"]`)?.focus();
  };

  const shots = ready.flatMap((p) => (picture(p.still) ? [{ id: p.id, src: p.still!, name: p.pitch?.name ?? '' }] : []));
  return (
    <>
      <div className="dw-view">
        <header className="dw-title">
          <h2>{chosen ? 'The directions' : ready.length ? 'Pick a direction' : `${count(pitches.length || 3)} directions`}</h2>
          <p>
            {chosen
              ? 'The one you picked is what everything is drawn in.'
              : canPick
                ? `It waits here for you. ${drawing ? `${count(drawing)} more ${drawing === 1 ? 'is' : 'are'} still being drawn.` : `From the one you pick a rough cut of the whole song is made next, in about ${rough} minutes.`}`
                : 'Each is a style made up for this song, and its own way for the words to be in the picture. You pick one, and the whole song is made in it.'}
          </p>
        </header>
        <div className={`dw-pitches ${pick ? 'picked' : ''}`} ref={grid} role={canPick ? 'radiogroup' : 'list'} aria-label="Directions">
          {pitches.map((p, i) => (
            <PitchCard
              key={p.id}
              p={p}
              nth={i}
              on={canPick ? pick === p.id : chosen === p.id}
              first={!pick && ready[0]?.id === p.id}
              canPick={canPick}
              onPick={() => setPick(p.id)}
              onMove={(by) => move(p.id, by)}
              onLarge={() => setLarge(p.id)}
            />
          ))}
        </div>
      </div>
      {open && stage !== 'pitching' && ready.length > 0 && <PickBar pick={ready.find((p) => p.id === pick) ?? null} canPick={canPick} busy={drawing > 0} />}
      {large && <Large shots={shots} at={large} onAt={setLarge} onClose={() => setLarge(null)} pick={canPick ? setPick : undefined} />}
    </>
  );
}

const sentence = (s: string) => `${s[0].toUpperCase()}${s.slice(1).replace(/[.\s]+$/, '')}.`;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function PitchCard({ p, nth, on, first, canPick, onPick, onMove, onLarge }: { p: PitchSlot; nth: number; on: boolean; first: boolean; canPick: boolean; onPick: () => void; onMove: (by: number) => void; onLarge: () => void }) {
  const still = picture(p.still);
  const pickable = canPick && p.state === 'ready';
  const name = p.pitch?.name ?? `${NTH[nth] ?? nth + 1} direction`;
  const body = (
    <>
      <div className="dw-sheet" style={{ ['--paper' as string]: still ? undefined : paperOf(p.pitch) }}>
        {still ? <img src={still} alt={`${name}: its finished picture`} /> : p.state === 'drawing' && <span className="dw-wait">{p.pitch ? 'Drawing its picture' : 'Thinking of a style'}</span>}
      </div>
      <div className="dw-says">
        <div className="dw-pitch-t">
          <h3>{name}</h3>
          {on && !canPick && <span className="dw-mark">Picked</span>}
        </div>
        {p.pitch && <p className="dw-idea">{p.pitch.idea}</p>}
        {p.pitch && (p.words?.[0]?.idea || p.pitch.style.hand) && (
          <p className="dw-idea dw-hand">
            <b>Its words</b> {[p.pitch.style.hand?.manner, p.words?.[0]?.idea].filter(Boolean).map((x) => sentence(x!)).join(' ')}
          </p>
        )}
        {p.pitch && (
          <div className="dw-made">
            <span className="dw-colours" role="img" aria-label={`Colours: ${hexes(p.pitch.style).map(([n]) => n).join(', ')}`}>
              {hexes(p.pitch.style).map(([n, hex]) => (
                <i key={n} style={{ background: hex }} />
              ))}
            </span>
            <span>{materials(p.pitch.style)}</span>
          </div>
        )}
      </div>
    </>
  );
  return (
    <article className={`dw-pitch ${on ? 'on' : ''} ${p.state}`} role={canPick ? 'presentation' : 'listitem'}>
      {pickable ? (
        <div
          className="dw-pick"
          role="radio"
          aria-checked={on}
          aria-label={`${name}. ${p.pitch?.idea ?? ''}`}
          data-pitch={p.id}
          tabIndex={on || first ? 0 : -1}
          onClick={onPick}
          onKeyDown={(e) => {
            if (e.key === ' ' || e.key === 'Enter') {
              e.preventDefault();
              onPick();
            } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
              e.preventDefault();
              onMove(1);
            } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
              e.preventDefault();
              onMove(-1);
            }
          }}
        >
          {body}
        </div>
      ) : (
        <div className="dw-pick still">{body}</div>
      )}
      {still && (
        <button type="button" className="dw-large-btn" onClick={onLarge} aria-label={`See ${name} large`} data-tip="See it large">
          <Expand width={14} height={14} />
        </button>
      )}
      {p.state === 'failed' && (
        <div className="dw-failed">
          <span>{p.error || 'This one didn’t work out.'}</span>
          <button type="button" className="btn sm" onClick={() => retryPitch(p.id)}>
            Try again
          </button>
        </div>
      )}
    </article>
  );
}

/** what happens with the one picked, at the foot of the page; always the same height, so nothing moves */
function PickBar({ pick, canPick, busy }: { pick: PitchSlot | null; canPick: boolean; busy: boolean }) {
  const [note, setNote] = useState('');
  const [others, setOthers] = useState<string | null>(null);
  // focus goes back to the button that asked
  const [asked, setAsked] = useState(false);
  const go = () => {
    if (!pick || !canPick) return;
    choosePitch(pick.id, note.trim() ? { note: note.trim() } : undefined);
    showPaintView('rough');
  };
  if (others !== null)
    return (
      // (a key each: as one form that changes, the field wouldn't take focus)
      <form
        key="others"
        className="dw-bar"
        onSubmit={(e) => {
          e.preventDefault();
          morePitches(others.trim() || undefined);
          setOthers(null);
        }}
      >
        <label className="dw-bar-l" htmlFor="dw-others">
          Three others
        </label>
        <input id="dw-others" className="txt" autoFocus maxLength={300} value={others} onChange={(e) => setOthers(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setOthers(null))} placeholder="What should be different? You can leave this empty." />
        <div className="dw-bar-a">
          <button type="button" className="btn lg ghost" onClick={() => setOthers(null)}>
            Never mind
          </button>
          <button type="submit" className="btn lg primary">
            Draw three others
          </button>
        </div>
      </form>
    );
  return (
    <form
      key="pick"
      className={`dw-bar ${pick ? '' : 'none'}`}
      onSubmit={(e) => {
        e.preventDefault();
        go();
      }}
    >
      <label className="dw-bar-l" htmlFor="dw-note-in">
        {pick?.pitch?.name ?? 'None picked yet'}
      </label>
      <input id="dw-note-in" className="txt" maxLength={300} disabled={!pick} value={note} onChange={(e) => setNote(e.target.value)} placeholder={pick ? 'Any change? Same but at night' : 'Pick one of the pictures above'} />
      <div className="dw-bar-a">
        <button type="button" className="btn lg ghost" disabled={busy} autoFocus={asked} onClick={() => (setAsked(true), setOthers(''))}>
          Three others
        </button>
        <button type="submit" className="btn lg primary" disabled={!pick || !canPick}>
          Make this one
        </button>
      </div>
    </form>
  );
}
