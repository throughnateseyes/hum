/**
 * The places the video is made of. On top the whole song as one strip, each part as wide as it is long
 * and showing the picture it plays in: the strip filling up is the progress. Under it every place, with
 * what it is waiting for and a way to have it drawn again.
 */
import { useRef, useState } from 'react';
import { useStudio } from '../../state/store';
import { Expand, Redo } from '../Icons';
import { closePanel } from '../layout';
import { Large } from './Large';
import { closePaintPage, openPaintPage } from './page';
import { drawThisSong, leavePainted, playPainted, redrawSet, startOver, usePainting, type SetSlot } from './seam';
import { Strip } from './Strip';
import { useCan } from './useCan';
import { drawn, HOW_LONG, materials, minutes, paperOf, picture, songParts, spent, tokens, workedFor, working, type SongPart } from './words';

export function PlacesView() {
  const p = usePainting();
  const analysis = useStudio((s) => s.analysis);
  const can = useCan();
  const pitch = p.pitches.find((x) => x.id === p.chosen)?.pitch;
  const parts = songParts(analysis, p);
  const paper = paperOf(pitch);
  const bad = p.sets.filter((s) => s.state === 'failed').length;
  const [large, setLarge] = useState<string | null>(null);
  const [lit, setLit] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);
  // in the order the song gets to them
  const order = [...p.sets].sort((a, b) => first(parts, a.id) - first(parts, b.id));
  const shots = order.flatMap((s) => (picture(s.still) ? [{ id: s.id, src: s.still!, name: s.name }] : []));

  const show = (id: string) => {
    const el = list.current?.querySelector<HTMLElement>(`[data-set="${CSS.escape(id)}"]`);
    el?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    el?.focus({ preventScroll: true });
  };

  return (
    <div className="dw-view">
      <header className="dw-title dw-title-row">
        <div>
          <h2>{pitch?.name ?? 'The places'}</h2>
          <p>
            {!p.sets.length
              ? 'Working out which places the song needs, and who is in them.'
              : p.stage === 'done'
                ? `${p.sets.length} places${bad ? `, ${bad} of them didn’t work` : ''}. ${pitch ? `${materials(pitch.style)}.` : ''}${p.spent ? ` It took ${spent(workedFor(p, p.since ?? 0))}, ${tokens(p.spent)}.` : ''}`
                : `${drawn(p.sets)} of ${p.sets.length} places drawn. ${p.hasRough ? `The others play as they are in the rough cut, and change over as they are finished.${working(p) ? ` About ${minutes(p).rest} minutes more.` : ''}` : p.hasVideo || !working(p) ? '' : 'The video comes on by itself once the first ones are in.'}`}
          </p>
        </div>
        {p.hasVideo && (
          <button
            type="button"
            className={`btn lg ${p.playing ? '' : 'primary'}`}
            onClick={() => {
              if (!p.playing) playPainted();
              closePaintPage();
              // (on a phone the settings would still be over half of it)
              closePanel();
            }}
          >
            {p.playing ? 'Watch it' : 'Play this video'}
          </button>
        )}
      </header>

      <Strip parts={parts} sets={p.sets} paper={paper} lit={lit} onLit={setLit} onPick={show} />

      <ul className="dw-places" ref={list}>
        {order.map((s) => (
          <Place
            key={s.id}
            s={s}
            parts={parts.filter((x) => x.set === s.id)}
            brief={p.board?.sets.find((x) => x.id === s.id)?.brief ?? ''}
            paper={paper}
            lit={lit === s.id}
            onLit={setLit}
            can={can}
            resting={p.since === null}
            onLarge={() => setLarge(s.id)}
          />
        ))}
      </ul>

      {p.board?.story && (
        <section className="dw-part dw-story">
          <h3>The story it tells</h3>
          <p>{p.board.story}</p>
        </section>
      )}
      {p.stage === 'done' && <After can={can} playing={p.playing} />}
      {large && <Large shots={shots} at={large} onAt={setLarge} onClose={() => setLarge(null)} />}
    </div>
  );
}

const first = (parts: SongPart[], id: string) => {
  const i = parts.findIndex((x) => x.set === id);
  return i < 0 ? 99 : i;
};

const SAYS: Record<SetSlot['state'], string> = { waiting: 'Waiting its turn', drawing: 'Drawing', checking: 'Looking it over', ready: 'Drawn', failed: 'Didn’t work' };

function Place({ s, parts, brief, paper, lit, onLit, can, resting, onLarge }: { s: SetSlot; parts: SongPart[]; brief: string; paper?: string; lit: boolean; onLit: (id: string | null) => void; can: boolean; resting: boolean; onLarge: () => void }) {
  const [again, setAgain] = useState<string | null>(null);
  const still = picture(s.still);
  const busy = s.state === 'drawing' || s.state === 'checking';
  const hard = new Set(s.left?.map((u) => u.line)).size;
  const el = useRef<HTMLLIElement>(null);
  const close = () => {
    setAgain(null);
    el.current?.focus({ preventScroll: true });
  };
  return (
    <li ref={el} className={`dw-place ${lit ? 'lit' : ''} ${s.state}`} data-set={s.id} tabIndex={-1} onPointerEnter={() => onLit(s.id)} onPointerLeave={() => onLit(null)}>
      <div className="dw-pic">
        <div className="dw-sheet" style={{ ['--paper' as string]: still ? undefined : paper }}>
          {still && <img src={still} alt={s.name} />}
        </div>
        {still && (
          <button type="button" className="dw-large-btn" onClick={onLarge} aria-label={`See ${s.name} large`} data-tip="See it large">
            <Expand width={14} height={14} />
          </button>
        )}
      </div>
      <div className="dw-place-t">
        <h3>{s.name}</h3>
        <span className="dw-state">
          {busy && <span className="spin" aria-hidden />}
          {s.state === 'waiting' && resting ? (still && !s.rough ? 'Not finished' : 'Not drawn yet') : s.state === 'waiting' && s.rough ? 'Rough so far' : s.state === 'drawing' && still && !s.rough ? 'Drawing it again' : SAYS[s.state]}
        </span>
      </div>
      {parts.length > 0 && <p className="dw-when">{parts.map((x) => x.name).join(', ')}</p>}
      {s.state === 'failed' ? <p className="dw-error">{s.error || 'Claude couldn’t finish this one.'}</p> : brief && <p className="dw-what">{brief}</p>}
      {hard > 0 && s.state === 'ready' && <p className="dw-hard">{hard === 1 ? 'One line is hard to read here.' : `${hard} lines are hard to read here.`}</p>}
      {can &&
        (again !== null ? (
          <form
            className="dw-again"
            onSubmit={(e) => {
              e.preventDefault();
              // (with nothing said there is nothing to change: the other button draws it from scratch)
              if (!again.trim()) return;
              redrawSet(s.id, again.trim());
              close();
            }}
          >
            <input className="txt" autoFocus maxLength={300} value={again} aria-label={`What to change in ${s.name}`} placeholder="More rain, nobody in it" onChange={(e) => setAgain(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), close())} />
            <button type="submit" className="btn" disabled={!again.trim()} data-tip="Only that is changed. A few minutes.">
              Change
            </button>
            <button type="button" className="btn ghost" data-tip="The whole place from nothing. About ten minutes." onClick={() => (redrawSet(s.id, again.trim(), true), close())}>
              Draw anew
            </button>
            <button type="button" className="btn ghost" onClick={close}>
              Cancel
            </button>
          </form>
        ) : s.state === 'failed' ? (
          <div className="dw-again">
            <button type="button" className="btn sm" onClick={() => redrawSet(s.id, '')}>
              Try again
            </button>
            <button type="button" className="btn sm ghost" onClick={() => setAgain('')}>
              Change something
            </button>
          </div>
        ) : s.state === 'ready' ? (
          <div className="dw-again">
            <button type="button" className="btn sm ghost" onClick={() => setAgain('')} aria-label={`Change something in ${s.name}`}>
              <Redo width={12} height={12} /> Change something
            </button>
          </div>
        ) : null)}
    </li>
  );
}

/** the drawing is done: go back to an ordinary video, or start over (asked first, since it throws this one away) */
function After({ can, playing }: { can: boolean; playing: boolean }) {
  const [asking, setAsking] = useState(false);
  const [wish, setWish] = useState('');
  if (!asking)
    return (
      <div className="dw-after">
        {can && (
          <button type="button" className="btn ghost" onClick={() => setAsking(true)}>
            Draw a new one
          </button>
        )}
        {playing && (
          <button type="button" className="btn ghost" onClick={leavePainted} data-tip="Hum’s own video plays again. The drawing is kept.">
            Back to the other video
          </button>
        )}
      </div>
    );
  return (
    <form
      className="dw-after asking"
      role="alertdialog"
      aria-labelledby="dw-new-h"
      aria-describedby="dw-new-p"
      onSubmit={(e) => {
        e.preventDefault();
        // (thrown away first: asked while the old one is still there, it would only play that)
        const song = usePainting.getState().song;
        void startOver().then(() => {
          if (useStudio.getState().track?.name !== song) return;
          drawThisSong(wish.trim() ? { wish: wish.trim() } : undefined);
          // (with nothing drawn for a moment, the page had closed itself)
          openPaintPage('song');
        });
      }}
      onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setAsking(false))}
    >
      <div>
        <b id="dw-new-h">Draw this song from scratch?</b>
        <p id="dw-new-p">{`These places are thrown away and can’t be brought back. It takes ${HOW_LONG} again.`}</p>
      </div>
      <input className="txt" maxLength={300} value={wish} onChange={(e) => setWish(e.target.value)} placeholder="A wish for the new one, if you have one" aria-label="Your wish for the new drawing" />
      <div className="dw-bar-a">
        <button type="button" className="btn" autoFocus onClick={() => setAsking(false)}>
          Keep this one
        </button>
        <button type="submit" className="btn danger">
          Throw it away and draw
        </button>
      </div>
    </form>
  );
}
