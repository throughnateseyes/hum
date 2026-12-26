/**
 * One place, finished, before the others: it has the song's biggest line in it. If the way it is drawn isn't
 * right, that is found out here, once, and not in every place at the end.
 */
import { useState } from 'react';
import { useStudio } from '../../state/store';
import { Large } from './Large';
import { showPaintView } from './page';
import { Player } from './Player';
import { approveFirst, redrawSet, usePainting } from './seam';
import { minutes, picture, songParts, WHY } from './words';
import { YesBar } from './YesBar';

export function FirstView() {
  const p = usePainting();
  const analysis = useStudio((s) => s.analysis);
  const lines = useStudio((s) => s.lyrics?.lines);
  const [large, setLarge] = useState(false);
  const s = p.sets.find((x) => x.id === p.first);
  const look = p.stage === 'look';
  const busy = s?.state === 'drawing' || s?.state === 'checking';
  const still = picture(s?.still);
  const m = minutes(p);
  const rest = p.sets.filter((x) => x.state !== 'ready' && x.id !== p.first).length;
  const words = p.board?.words?.filter((w) => w.set === p.first) ?? [];
  // where the song is taken to: its biggest line here, a breath before
  const line = p.brief?.lines?.filter((l) => l.carries && words.some((w) => w.line === l.line)).sort((a, b) => a.carries! - b.carries!)[0]?.line ?? words[0]?.line;
  const part = songParts(analysis, p).find((x) => x.set === p.first);
  const from = Math.max(0, (line !== undefined && lines?.[line] ? lines[line].t : (part?.start ?? 0)) - 2);
  const hard = [...new Map((s?.left ?? []).map((u) => [u.line, u])).values()];
  return (
    <>
      <div className="dw-view">
        <header className="dw-title">
          <h2>{s?.name ?? 'First place'}</h2>
          <p>
            {look
              ? `Finished. The other ${rest} are drawn in the same way, so say now what should be different.`
              : busy && still && !s?.rough
                ? 'Being changed.'
                : `Being drawn now, before the others, since the song’s biggest line is in it. About ${m.first} minutes.`}
          </p>
        </header>
        <div className="dw-watch">
          {still && s && !s.rough ? (
            <Player still={still} name={s.name} from={from} />
          ) : (
            <div className="dw-sheet dw-rough-still">
              {still && <img src={still} alt="" />}
              <span className="dw-wait">{s?.state === 'checking' ? 'Looking it over' : 'Drawing it'}</span>
            </div>
          )}
          <div className="dw-watch-t">
            {look && <p>{`After your yes the rest takes about ${m.rest} minutes. A change here takes about ${m.change}.`}</p>}
            {still && s && !s.rough && (
              <button type="button" className="btn ghost" onClick={() => setLarge(true)}>
                See the picture large
              </button>
            )}
          </div>
        </div>
        {hard.length > 0 && look && (
          <section className="dw-part dw-unread">
            <h3>{hard.length === 1 ? 'One line is hard to read' : `${hard.length} lines are hard to read`}</h3>
            <ul>
              {hard.map((u) => (
                <li key={u.line}>
                  <span>
                    {lines?.[u.line]?.text ?? `Line ${u.line + 1}`}
                    <small>{WHY[u.what]}</small>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {look && s && (
        <YesBar
          label="Is it right?"
          hint="Change something? Warmer light"
          yes={rest === 1 ? 'Yes, draw the last one' : `Yes, draw the other ${rest}`}
          busy={busy}
          onYes={() => {
            approveFirst();
            showPaintView('places');
          }}
          onChange={(note) => redrawSet(s.id, note)}
          onAnew={(note) => redrawSet(s.id, note, true)}
        />
      )}
      {large && still && s && <Large shots={[{ id: s.id, src: still, name: s.name }]} at={s.id} onAt={() => undefined} onClose={() => setLarge(false)} />}
    </>
  );
}
