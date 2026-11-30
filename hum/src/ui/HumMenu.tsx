/**
 * The hum menu: the brand (orb and "hum") in the top bar is a button that opens it. Appearance
 * (light, dark, auto), the project (its name, whether it's saved, save and open), and who made Hum.
 * The project's parts are in ProjectMenu.tsx; what saving means is src/project/project.ts.
 */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type SVGProps } from 'react';
import { closeAsk, guarded, openFile } from '../project/project';
import { setTheme, useTheme, type Theme } from '../state/theme';
import { Seg } from './controls';
import { Chevron } from './Icons';
import { ProjectAsk, ProjectListView, ProjectSection, useProjectLists, useProjectSignal, type ProjectList } from './ProjectMenu';
import './humMenu.css';

/** who made Hum, at the foot of the menu. With an empty href it's plain text; with one, a link that opens in a new tab */
export const MADE_BY = { label: 'Made by Nate', href: 'https://throughnateseyes.com', x: 'https://x.com/NateBautista' };

const THEMES: { v: Theme; label: string; tip?: string }[] = [
  { v: 'light', label: 'Light' },
  { v: 'dark', label: 'Dark' },
  { v: 'auto', label: 'Auto', tip: 'Follows your system' },
];

const ExternalLink = (p: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>
    <path d="M14 5h5v5M19 5l-8 8M17 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h4" />
  </svg>
);

/** what can take focus in the menu, in order: of the theme choices only the chosen one */
const stops = (root: HTMLElement) =>
  Array.from(root.querySelectorAll<HTMLElement>('button, input, a[href]')).filter((el) => {
    if ((el as HTMLButtonElement).disabled) return false;
    if (el.getAttribute('role') === 'radio' && el.getAttribute('aria-checked') !== 'true') return false;
    return el.offsetParent !== null || el.getClientRects().length > 0;
  });

/** the brand, as the button that opens the menu. word: show "hum" beside the orb (not on the phone) */
export function HumMenu({ word = true }: { word?: boolean }) {
  const sig = useProjectSignal();
  const { p } = sig;
  const theme = useTheme((s) => s.theme);
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<ProjectList>('');
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const asking = !!p.asking;
  const shown = open || asking;
  const lists = useProjectLists(shown);

  const shut = (refocus: boolean) => {
    setOpen(false);
    setList('');
    closeAsk();
    if (refocus) btn.current?.focus();
  };

  // click outside or Esc closes
  useEffect(() => {
    if (!shown) return;
    const down = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) shut(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        shut(true);
      }
    };
    window.addEventListener('pointerdown', down);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', down);
      window.removeEventListener('keydown', esc);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);

  // focus goes into the menu as it opens, and to the top of a list when one takes over
  useLayoutEffect(() => {
    if (!shown || !pop.current) return;
    const first = asking ? pop.current.querySelector<HTMLElement>('.btn') : stops(pop.current)[0];
    first?.focus({ preventScroll: true });
  }, [shown, asking, list]);

  /** close, give focus back to the brand, then do it */
  const pick = (fn: () => void) => () => {
    setOpen(false);
    setList('');
    btn.current?.focus();
    fn();
  };
  /** the same, but asks to save first if opening something puts the project away */
  const go = (fn: () => void) => pick(() => guarded(fn));
  const openHum = () => input.current?.click();

  const keys = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const root = pop.current;
    if (!root) return;
    const all = stops(root);
    const at = all.indexOf(document.activeElement as HTMLElement);
    const move = (i: number) => {
      e.preventDefault();
      all[(i + all.length) % all.length]?.focus();
    };
    const el = e.target as HTMLElement;
    if (e.key === 'ArrowDown') return move(at + 1);
    if (e.key === 'ArrowUp') return move(at < 0 ? all.length - 1 : at - 1);
    if (e.key === 'Tab') return move(e.shiftKey ? (at < 0 ? all.length - 1 : at - 1) : at + 1);
    if (el.tagName === 'INPUT') return;
    if (e.key === 'Home') return move(0);
    if (e.key === 'End') return move(all.length - 1);
    // the theme choices: left and right move along and choose
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && el.getAttribute('role') === 'radio') {
      e.preventDefault();
      const i = THEMES.findIndex((t) => t.v === theme) + (e.key === 'ArrowRight' ? 1 : -1);
      const next = THEMES[(i + THEMES.length) % THEMES.length].v;
      setTheme(next);
      requestAnimationFrame(() => root.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus());
    }
  };

  const needs = sig.wants ? 'wants' : sig.busy ? 'busy' : '';
  const about = sig.name ? `${sig.name}${sig.line ? ` · ${sig.line}` : ''}` : '';
  const tip = sig.busy || sig.wants ? about : '';

  return (
    <div className="brand hum-brand" ref={box}>
      <button
        ref={btn}
        className={`hum-btn ${shown ? 'open' : ''}`}
        data-tip-title={shown ? undefined : tip ? sig.name : 'hum'}
        data-tip={shown ? undefined : tip ? sig.line || undefined : 'Appearance, your projects, and who made it'}
        onClick={() => (shown ? shut(false) : (setOpen(true), setList('')))}
        onKeyDown={(e) => {
          if (!shown && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        aria-haspopup="dialog"
        aria-expanded={shown}
        aria-label={`hum menu${about ? `. Project ${about}` : ''}`}
      >
        <span className="brand-mark">{needs && <span className={`hum-dot ${needs}`} />}</span>
        {word && <span className="brand-word">hum</span>}
        <Chevron width={12} height={12} className="hum-caret" />
      </button>
      {shown && (
        <div className={`hum-pop ${asking ? 'asking' : ''}`} ref={pop} role="dialog" aria-label={asking ? 'Save first?' : 'hum'} onKeyDown={keys}>
          {asking ? (
            <ProjectAsk />
          ) : list ? (
            <ProjectListView list={list} setList={setList} pick={pick} go={go} {...lists} />
          ) : (
            <>
              <div className="hm-group" role="group" aria-label="Appearance">
                <div className="hm-h">Appearance</div>
                <div className="hm-seg">
                  <Seg value={theme} options={THEMES} onChange={setTheme} label="Appearance" />
                </div>
              </div>
              <div className="hm-sep" />
              <ProjectSection pick={pick} go={go} openHum={openHum} setList={setList} recent={lists.recent} older={lists.older} />
              <div className="hm-sep" />
              <div className="hm-group hm-foot">
                {MADE_BY.href ? (
                  <a className="hm-made" href={MADE_BY.href} target="_blank" rel="noopener noreferrer">
                    {MADE_BY.label}
                    <ExternalLink width={12} height={12} />
                  </a>
                ) : (
                  <span className="hm-made">{MADE_BY.label}</span>
                )}
                {MADE_BY.x && (
                  <a className="hm-made hm-x" href={MADE_BY.x} target="_blank" rel="noopener noreferrer" aria-label="Nate on X">
                    <svg viewBox="0 0 24 24" width={11} height={11} fill="currentColor" aria-hidden>
                      <path d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.66l-5.21-6.82-5.97 6.82H1.67l7.73-8.84L1.25 2.25h6.83l4.71 6.23zm-1.16 17.52h1.83L7.08 4.13H5.12z" />
                    </svg>
                    X
                  </a>
                )}
              </div>
            </>
          )}
        </div>
      )}
      <input
        ref={input}
        type="file"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void openFile(f);
        }}
      />
    </div>
  );
}
