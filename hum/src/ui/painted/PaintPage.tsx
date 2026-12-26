/**
 * The page a song is drawn on, a view for every stage: the words, what it's about, the directions, the rough
 * cut, the first finished place, all the places. Three of them end in a yes from the person. It covers the studio (under
 * the top bar on a computer, all of it on a phone) while the song plays on, and can be closed and opened
 * at any time: the job (src/painted/make.ts) goes on without it.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { audioEngine } from '../../audio/engine';
import { useStudio } from '../../state/store';
import { Pause, Play, X } from '../Icons';
import { onFrame } from '../../state/live';
import { useLayout } from '../layout';
import { BriefView } from './Brief';
import { WordsView } from './Checked';
import { DirectionsView } from './Directions';
import { FirstView } from './First';
import { closePaintPage, showPaintView, stageOf, usePaintPage, viewFor, type PaintView } from './page';
import { PlacesView } from './Places';
import { RoughView } from './Rough';
import { resumePainting, stopPainting, usePainting, type Painting } from './seam';
import { useNow } from './useNow';
import { count, drawn, pitching, shortLine, spent, tokens, workedFor, working } from './words';

const TABS: { id: PaintView; label: string }[] = [
  { id: 'words', label: 'Words' },
  { id: 'song', label: 'The song' },
  { id: 'directions', label: 'Directions' },
  { id: 'rough', label: 'Rough cut' },
  { id: 'first', label: 'First place' },
  { id: 'places', label: 'Places' },
];

/** the studio's keys that still work from this page: Space plays, ⌘S saves */
const ours = (e: { key: string; metaKey: boolean; ctrlKey: boolean }) => e.key === ' ' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's');

export function PaintPage() {
  const p = usePainting();
  const view = usePaintPage((s) => s.view);
  const phone = useLayout((s) => s.phone);
  const root = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);

  // nothing to show for this song (another one was opened, or it was started over and not begun again)
  useEffect(() => {
    if (p.stage === 'idle') closePaintPage();
  }, [p.stage]);

  // the studio under it is out of reach while it's up, and focus goes back where it was afterwards
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    root.current?.focus({ preventScroll: true });
    return () => {
      // (the button that opened it may have become the row that says how far it is; next frame, once that's there)
      requestAnimationFrame(() => {
        const to = before?.isConnected && before !== document.body ? before : document.querySelector<HTMLElement>('.dw-row, .dw-chip');
        to?.focus({ preventScroll: true });
      });
    };
  }, []);
  useEffect(() => {
    const under = [...document.querySelectorAll<HTMLElement>(`.app > :is(.library, .center, .right${phone ? ', .topbar, .ph-tabs, .sheet-track' : ''})`)];
    under.forEach((el) => el.setAttribute('inert', ''));
    return () => under.forEach((el) => el.removeAttribute('inert'));
  }, [phone]);
  // each view starts at its top
  useEffect(() => {
    body.current?.scrollTo(0, 0);
    if (document.activeElement === document.body) root.current?.focus({ preventScroll: true });
  }, [view]);
  // six of them don't fit on a phone: the open one is brought into sight
  useEffect(() => {
    root.current?.querySelector('.dw-tabs .on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [view, p.stage]);
  // the control that had focus may be gone (a row taken out, a form sent): the next key still belongs here
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.activeElement !== document.body || document.querySelector('.gate-scrim')) return;
      root.current?.focus({ preventScroll: true });
      if (e.key === 'Escape') closePaintPage();
      if (e.key !== 'Tab' && !ours(e)) e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  if (p.stage === 'idle') return null;
  const at = stageOf(p);
  const has: Record<PaintView, boolean> = {
    words: true,
    song: true,
    directions: p.pitches.length > 0,
    rough: p.hasRough || at === 'board' || at === 'rough',
    first: !!p.first,
    places: p.sets.length > 0 && (at === 'drawing' || at === 'done'),
  };
  // a finished video is its places; a song drawn before there were rough cuts never had one
  const tabs = TABS.filter((t) => (t.id !== 'rough' && t.id !== 'first') || (at !== 'done' && (has[t.id] || at !== 'drawing')));
  // (the view that was open may be gone by then)
  const shown = tabs.some((t) => t.id === view) && has[view] ? view : viewFor(at);
  const ready = p.pitches.filter((x) => x.state === 'ready').length;
  const call = CALLS[p.stage]?.(ready, pitching(p) > 0);

  return (
    <section
      ref={root}
      className="dw-page"
      role="dialog"
      aria-label="Draw this song"
      aria-modal={phone || undefined}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          return closePaintPage();
        }
        // the studio's keys (arrows change looks, letters do things) stay out of here; Space still plays
        const on = (e.target as HTMLElement).closest('button, input, textarea, a, [role=radio]');
        if (!ours(e) || (e.key === ' ' && on)) e.stopPropagation();
      }}
    >
      <header className="dw-top">
        <div className="seg dw-tabs" role="tablist" aria-label="Draw this song">
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" id={`dw-tab-${t.id}`} aria-controls="dw-body" aria-selected={shown === t.id} className={shown === t.id ? 'on' : ''} disabled={!has[t.id]} onClick={() => showPaintView(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
        <Now p={p} phone={phone} />
        <PlayButton />
        <button type="button" className="btn icon ghost dw-close" onClick={closePaintPage} aria-label="Close" data-tip="Close. The drawing goes on." data-tip-key="Esc">
          <X width={14} height={14} />
        </button>
      </header>
      {p.stage === 'failed' && (
        <div className="dw-trouble" role="alert">
          <span>{p.error || 'Something went wrong. What’s drawn is kept.'}</span>
          {p.resumable && (
            <button type="button" className="btn sm" onClick={resumePainting}>
              Try again
            </button>
          )}
        </div>
      )}
      <div className="dw-body" id="dw-body" role="tabpanel" aria-labelledby={`dw-tab-${shown}`} ref={body}>
        {shown === 'words' ? <WordsView /> : shown === 'song' ? <BriefView /> : shown === 'directions' ? <DirectionsView /> : shown === 'rough' ? <RoughView /> : shown === 'first' ? <FirstView /> : <PlacesView />}
      </div>
      {call && shown !== call.view && (
        <div className="dw-bar call">
          <span className="dw-bar-l">{call.what}</span>
          <span className="spacer">{call.why}</span>
          <button type="button" className="btn lg primary" onClick={() => showPaintView(call.view)}>
            {call.go}
          </button>
        </div>
      )}
    </section>
  );
}

/** it waits for the person, and they are looking at something else on this page */
const CALLS: Partial<Record<Painting['stage'], (ready: number, more: boolean) => { view: PaintView; what: string; why: string; go: string }>> = {
  choose: (n, more) => ({ view: 'directions', what: `${count(n)} direction${n === 1 ? '' : 's'} to pick from`, why: more ? 'You can pick already, or wait for the others.' : 'Nothing more is drawn until you pick one.', go: n === 1 ? 'See it' : 'See them' }),
  watch: () => ({ view: 'rough', what: 'The rough cut is ready', why: 'Watch the whole song through. Nothing more is drawn until you say yes.', go: 'Watch it' }),
  look: () => ({ view: 'first', what: 'One place is finished', why: 'The others are drawn like it once you say yes.', go: 'See it' }),
};

/** what is happening right now, how far it is and for how long, and Stop */
function Now({ p, phone }: { p: Painting; phone: boolean }) {
  const now = useNow(p.since !== null);
  // (in "choose" others may still be on their way)
  const busy = working(p) || (p.stage === 'choose' && p.since !== null);
  const redrawing = p.stage === 'done' && p.sets.some((s) => s.state === 'drawing' || s.state === 'checking');
  const line = (p.stage === 'choose' && !busy) || p.stage === 'watch' || p.stage === 'look' ? 'Waiting for you' : p.stage === 'stopped' ? 'Stopped. It’s all kept.' : p.stage === 'failed' ? 'Stuck' : p.stage === 'done' && !redrawing ? 'Done' : phone && p.stage === 'drawing' ? shortLine(p) : p.line;
  // (while it works the line has the count in it)
  const far = !busy && stageOf(p) === 'drawing' && p.sets.length ? `${drawn(p.sets)} of ${p.sets.length}` : '';
  return (
    <div className="dw-now">
      {(busy || redrawing) && <span className="spin" aria-hidden />}
      <span className="dw-line" role="status">
        {line}
      </span>
      <span className="dw-far">{[far, p.stage === 'done' ? '' : p.worked || p.since !== null ? spent(workedFor(p, now)) : '', p.stage === 'done' ? '' : tokens(p.spent)].filter(Boolean).join(' · ')}</span>
      {busy || redrawing ? (
        <button type="button" className="btn sm" onClick={stopPainting} data-tip="Stop here. What’s drawn is kept, and you can go on later.">
          Stop
        </button>
      ) : p.stage === 'stopped' && p.resumable ? (
        <button type="button" className="btn sm primary" onClick={resumePainting}>
          Go on
        </button>
      ) : null}
    </div>
  );
}

/** the song plays on under the page; the transport is covered, so its button is here too */
function PlayButton() {
  const file = useStudio((s) => !!s.track && s.track.source !== 'mic');
  const playing = useSyncExternalStore(onFrame, () => audioEngine.playing);
  if (!file) return null;
  return (
    <button type="button" className="btn icon ghost" onClick={() => audioEngine.toggle()} aria-label={playing ? 'Pause the song' : 'Play the song'} data-tip={playing ? 'Pause' : 'Play'} data-tip-key="Space">
      {playing ? <Pause width={13} height={13} /> : <Play width={13} height={13} />}
    </button>
  );
}
