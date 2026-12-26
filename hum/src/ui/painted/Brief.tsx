/**
 * What Claude found out about the song and means to draw from: a page to read in a minute. Everything on
 * it can be changed where it stands, and the job goes on meanwhile.
 */
import { useState } from 'react';
import type { Brief } from '../../painted/cleanWords';
import { nameInFile } from '../../state/songName';
import { useStudio } from '../../state/store';
import { Plus, X } from '../Icons';
import { Edit } from './Edit';
import { stageOf } from './page';
import { Ways } from './Ways';
import { editBrief, usePainting } from './seam';
import { webPage } from './words';

export function BriefView() {
  const brief = usePainting((s) => s.brief);
  const stage = usePainting((s) => stageOf(s));
  const wish = usePainting((s) => s.wish);
  const typed = useStudio((s) => s.songName);
  const file = useStudio((s) => s.track?.name ?? '');
  const known = typed?.title ? typed : nameInFile(file);
  const title = brief?.title || known.title || 'This song';
  const by = [brief?.artist || known.artist, brief?.year].filter(Boolean).join(', ');
  const later = stage !== 'words' && stage !== 'research' && stage !== 'pitching';

  return (
    <div className="dw-brief" aria-busy={!brief}>
      <header className="dw-title">
        <h2>{title}</h2>
        {by && <p>{by}</p>}
      </header>
      {!brief ? (
        <Looking wish={wish} />
      ) : (
        <>
          <div className="dw-main">
            <Edit className="lead" label="What it’s about" value={brief.about} onSave={(about) => editBrief({ about })} />
            <Part name="What’s under it">
              <Edit label="What’s under it" value={brief.feeling} onSave={(feeling) => editBrief({ feeling })} />
            </Part>
            <Part name="How it moves">
              <Edit label="How it moves" value={brief.arc} onSave={(arc) => editBrief({ arc })} />
            </Part>
            <Lines brief={brief} />
            <Motifs brief={brief} />
            <Avoid brief={brief} />
            <p className="field-note dw-hint">
              {later ? 'Click any of it to change it. Changes count for what’s drawn from here on.' : 'Click any of it to change it. The drawing goes by what it says here.'}
            </p>
          </div>
          <aside className="dw-side" aria-label="Where this comes from">
            {wish && (
              <Part name="Your wish">
                <p>{wish}</p>
              </Part>
            )}
            <Part name="How it looks">
              <Edit label="How it looks" value={brief.look} onSave={(look) => editBrief({ look })} />
            </Part>
            <Ways />
            <Sources brief={brief} />
          </aside>
        </>
      )}
    </div>
  );
}

/** before there is anything to read: the page it will be, still empty */
function Looking({ wish }: { wish?: string }) {
  return (
    <>
      <div className="dw-main dw-blank">
        <p className="lead">Claude is reading about it: who made it, what it’s about, what people say it means.</p>
        {['What’s under it', 'How it moves', 'What belongs to it', 'What we won’t draw'].map((n) => (
          <Part key={n} name={n} />
        ))}
      </div>
      <aside className="dw-side">
        {wish && (
          <Part name="Your wish">
            <p>{wish}</p>
          </Part>
        )}
        <Part name="Meanwhile">
          <p>You can close this page. The song plays on, and Hum tells you when there are directions to pick from.</p>
        </Part>
        <Ways />
      </aside>
    </>
  );
}

function Part({ name, children }: { name: string; children?: React.ReactNode }) {
  return (
    <section className="dw-part">
      <h3>{name}</h3>
      {children}
    </section>
  );
}

function Motifs({ brief }: { brief: Brief }) {
  const list = brief.motifs;
  const put = (i: number, patch: Partial<Brief['motifs'][number]>) => editBrief({ motifs: list.map((m, k) => (k === i ? { ...m, ...patch } : m)).filter((m) => m.thing) });
  return (
    <Part name="What belongs to it">
      <ul className="dw-motifs">
        {list.map((m, i) => (
          <li key={`${i}-${m.thing}`}>
            <Edit className="thing" label={`Thing ${i + 1}`} value={m.thing} onSave={(thing) => put(i, { thing })} />
            <Edit className="why" label={`Why ${m.thing}`} placeholder="Why it belongs" value={m.why} onSave={(why) => put(i, { why })} />
            <Out what={m.thing} onClick={() => editBrief({ motifs: list.filter((_, k) => k !== i) })} />
          </li>
        ))}
      </ul>
      <Add label="Add something that belongs to it" onAdd={(thing) => editBrief({ motifs: [...list, { thing, why: '' }] })} />
    </Part>
  );
}

/** what the lines that carry the song could be in a picture; all the others when they are asked for */
function Lines({ brief }: { brief: Brief }) {
  const lyrics = useStudio((s) => s.lyrics?.lines);
  const [all, setAll] = useState(false);
  const list = brief.lines ?? [];
  const main = list.filter((l) => l.carries);
  const shown = all || !main.length ? list : main;
  if (!list.length || !lyrics) return null;
  const put = (line: number, be: string) => editBrief({ lines: list.map((l) => (l.line === line ? { ...l, be } : l)) });
  return (
    <Part name={all || !main.length ? 'What its lines could be' : 'The lines that carry it, and what they could be'}>
      <ul className="dw-motifs dw-lines">
        {shown.map((l) => (
          <li key={l.line} className={l.carries && all ? 'main' : ''}>
            <span className="thing">{lyrics[l.line]?.text}</span>
            <Edit className="why" label={`What line ${l.line + 1} could be`} value={l.be} onSave={(be) => be && put(l.line, be)} />
          </li>
        ))}
      </ul>
      {main.length > 0 && main.length < list.length && (
        <button type="button" className="dw-link" onClick={() => setAll(!all)}>
          {all ? 'Only those that carry it' : `All ${list.length} lines`}
        </button>
      )}
    </Part>
  );
}

function Avoid({ brief }: { brief: Brief }) {
  const list = brief.avoid;
  return (
    <Part name="What we won’t draw">
      <ul className="dw-avoid">
        {list.map((x, i) => (
          <li key={`${i}-${x}`}>
            <Edit label={`Not drawn, ${i + 1}`} value={x} onSave={(v) => editBrief({ avoid: list.map((y, k) => (k === i ? v : y)).filter(Boolean) })} />
            <Out what={x} onClick={() => editBrief({ avoid: list.filter((_, k) => k !== i) })} />
          </li>
        ))}
      </ul>
      <Add label="Add something to leave out" onAdd={(v) => editBrief({ avoid: [...list, v] })} />
    </Part>
  );
}

const Out = ({ what, onClick }: { what: string; onClick: () => void }) => (
  <button
    type="button"
    className="btn icon sm ghost dw-out"
    aria-label={`Take out ${what}`}
    data-tip="Take it out"
    onClick={(e) => {
      // (this button goes with it, so focus moves to the list's own)
      e.currentTarget.closest('section')?.querySelector<HTMLElement>('.dw-add')?.focus();
      onClick();
    }}
  >
    <X width={12} height={12} />
  </button>
);

function Add({ label, onAdd }: { label: string; onAdd: (v: string) => void }) {
  const [text, setText] = useState<string | null>(null);
  const take = () => {
    const v = text?.trim();
    if (v) onAdd(v);
    setText(null);
  };
  if (text === null)
    return (
      <button type="button" className="dw-link dw-add" onClick={() => setText('')} aria-label={label}>
        <Plus width={12} height={12} /> Add
      </button>
    );
  return (
    <input
      className="txt dw-add-in"
      autoFocus
      maxLength={160}
      value={text}
      aria-label={label}
      onChange={(e) => setText(e.target.value)}
      onBlur={take}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) take();
        else if (e.key === 'Escape') {
          e.stopPropagation();
          setText(null);
        }
      }}
    />
  );
}

/** links go to the page they name, in a new tab, and only ever to the web */
function WebLink({ url, children, className = '' }: { url: string; children: React.ReactNode; className?: string }) {
  const page = webPage(url);
  if (!page) return <span className={className}>{children}</span>;
  return (
    <a className={className} href={page.href} target="_blank" rel="noopener noreferrer nofollow">
      {children}
    </a>
  );
}

function Sources({ brief }: { brief: Brief }) {
  if (!brief.researched)
    return (
      <Part name="Where this comes from">
        <p>Nothing could be looked up for this song, so this was read from its words and its sound.</p>
      </Part>
    );
  return (
    <>
      {brief.facts.length > 0 && (
        <Part name="What it rests on">
          <ul className="dw-facts">
            {brief.facts.map((f, i) => {
              const page = webPage(f.url);
              return (
                <li key={i}>
                  {f.text}{' '}
                  {page && (
                    <WebLink className="dw-src" url={page.href}>
                      {page.host}
                    </WebLink>
                  )}
                </li>
              );
            })}
          </ul>
        </Part>
      )}
      {brief.sources.length > 0 && (
        <Part name="Pages read">
          <ul className="dw-links">
            {brief.sources.map((s, i) => (
              <li key={i}>
                <WebLink url={s.url}>{s.title || webPage(s.url)?.host || 'A page'}</WebLink>
              </li>
            ))}
          </ul>
        </Part>
      )}
      {brief.refs.length > 0 && (
        <Part name="Pictures looked at">
          <ul className="dw-links">
            {brief.refs.map((r, i) => (
              <li key={i}>
                <WebLink url={r.page}>{r.title}</WebLink>
                {r.credit && <span className="dw-credit">{r.credit}</span>}
              </li>
            ))}
          </ul>
          <p className="field-note">For colour, clothes and light only. None of them is in the video, and no real person is drawn.</p>
        </Part>
      )}
    </>
  );
}
