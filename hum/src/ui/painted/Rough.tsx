/**
 * The rough cut: the whole song in flat shapes, with its real words, camera and story. Everything after it
 * is drawn on top of it and takes long, so here is where things are changed: in words, in a few minutes.
 */
import { useState } from 'react';
import { mendable } from '../../painted/draw';
import { useStudio } from '../../state/store';
import { closePanel } from '../layout';
import { fmtTime } from '../song';
import { Large } from './Large';
import { closePaintPage, showPaintView, stageOf } from './page';
import { Player } from './Player';
import { approveRough, backToDirections, changeRough, mendRough, usePainting, type Painting } from './seam';
import { Strip } from './Strip';
import { minutes, paperOf, picture, songParts, WHY } from './words';
import { YesBar } from './YesBar';

export function RoughView() {
  const p = usePainting();
  const analysis = useStudio((s) => s.analysis);
  const [large, setLarge] = useState<string | null>(null);
  const [lit, setLit] = useState<string | null>(null);
  const chosen = p.pitches.find((x) => x.id === p.chosen);
  const pitch = chosen?.pitch;
  const picked = picture(chosen?.still);
  const parts = songParts(analysis, p);
  const stage = stageOf(p);
  const watch = p.stage === 'watch';
  const m = minutes(p);
  const still = picture(p.sets.find((s) => s.id === parts[0]?.set)?.still ?? p.sets.find((s) => s.still)?.still);
  const shots = p.sets.flatMap((s) => (s.rough && picture(s.still) ? [{ id: s.id, src: s.still!, name: s.name }] : []));
  const over = stage !== 'board' && stage !== 'rough' && stage !== 'watch';
  return (
    <>
      <div className="dw-view">
        <header className="dw-title">
          <h2>Rough cut</h2>
          <p>
            {over
              ? 'You said yes to this one. What is finished takes its place, piece by piece.'
              : p.hasRough
                ? `The whole song in flat shapes, with its real words and camera. Watch it through. A change takes about ${m.rough - 2} minutes here and much longer once it is drawn.`
                : 'First the whole song in flat shapes, with its real words and camera, so you can judge it before the long part begins.'}
          </p>
        </header>
        {p.hasRough && p.hasVideo ? (
          <div className="dw-watch">
            <Player still={still} name="the rough cut" />
            <div className="dw-watch-t">
              {watch && <p>{`If it is right, one place is finished next, the one with the song’s biggest line. That takes about ${m.first} minutes.`}</p>}
              <button
                type="button"
                className="btn ghost"
                onClick={() => {
                  closePaintPage();
                  closePanel();
                }}
              >
                Watch it large
              </button>
            </div>
          </div>
        ) : (
          <div className="dw-watch">
            <div className="dw-sheet dw-rough-still" style={{ ['--paper' as string]: paperOf(pitch) }}>
              {picked && <img src={picked} alt="" />}
              <span className="dw-wait">{p.board ? 'Blocking in the places' : 'Choosing the places'}</span>
            </div>
          </div>
        )}
        <Strip parts={parts} sets={p.sets} paper={paperOf(pitch)} lit={lit} onLit={setLit} onPick={setLarge} />
        {p.hasRough && !over && <Unreadable p={p} />}
        {p.board?.story && (
          <section className="dw-part dw-story">
            <h3>The story it tells</h3>
            <p>{p.board.story}</p>
          </section>
        )}
      </div>
      {watch && (
        <YesBar
          label="Is it right?"
          hint="Change something? More rain"
          yes="Yes, finish one place"
          busy={false}
          onYes={() => {
            approveRough();
            showPaintView('first');
          }}
          onChange={changeRough}
          more={
            <button
              type="button"
              className="btn lg ghost"
              data-tip="Nothing long has been drawn yet, so this costs only the rough cut."
              onClick={() => {
                backToDirections();
                showPaintView('directions');
              }}
            >
              Another direction
            </button>
          }
        />
      )}
      {large && shots.some((s) => s.id === large) && <Large shots={shots} at={large} onAt={setLarge} onClose={() => setLarge(null)} />}
    </>
  );
}

/** what the checks couldn't put right by themselves, one row a line */
function Unreadable({ p }: { p: Painting }) {
  const lines = useStudio((s) => s.lyrics?.lines);
  const parts = [...new Map(p.roughLeft.map((u) => [u.line, u])).values()];
  if (!parts.length) return p.board?.words?.length ? <p className="dw-checked">Every line can be read, on a wide screen, a square one and a phone.</p> : null;
  const can = p.stage === 'watch' && mendable(p.roughLeft).length > 0;
  return (
    <section className="dw-part dw-unread">
      <h3>{parts.length === 1 ? 'One line is hard to read' : `${parts.length} lines are hard to read`}</h3>
      <ul>
        {parts.map((u) => (
          <li key={u.line}>
            <span className="t">{fmtTime(lines?.[u.line]?.t ?? 0)}</span>
            <span>
              {lines?.[u.line]?.text ?? `Line ${u.line + 1}`}
              <small>{WHY[u.what]}</small>
            </span>
          </li>
        ))}
      </ul>
      {can && (
        <button type="button" className="btn" onClick={mendRough}>
          Have them put right
        </button>
      )}
    </section>
  );
}
