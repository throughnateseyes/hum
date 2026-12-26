/**
 * The sing-along: the few lines Hum isn't sure of, one at a time, large on the song's own picture while it plays on
 * behind them. Each lights up word by word at the times it has. If that is right you say so; if it isn't you tap along
 * and it is. What is asked and what is changed is in state/words.ts; this is the ear and the hand.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audioEngine } from '../../audio/engine';
import { indexAt } from '../../audio/lyrics';
import { layOut } from '../../audio/place';
import type { LyricLine } from '../../core/types';
import { live } from '../../state/live';
import { useStudio } from '../../state/store';
import { checkWords, fillGap, lockWords, placesLeft, sayWord, setWord, soundsRight, useWords, type Place } from '../../state/words';
import { X } from '../Icons';
import { changeLyrics } from '../lyricsOpen';
import './words.css';

/** heard before the line, to find your feet, and after it */
const LEAD = 2;
const TAIL = 0.8;
/** a hand is this much behind what it hears, when it knows what is coming */
const HAND = 0.05;
const NUDGE = 0.05;

const wordsIn = (l: LyricLine) => {
  const ws = l.text.split(/\s+/).filter(Boolean);
  return layOut(l, ws).map((w, i) => ({ ...w, text: ws[i] }));
};
const keyOf = (p: Place | undefined) => (!p ? '' : 'line' in p ? `l${p.line}` : `g${p.gap.t}`);
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const phone = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

/** the moment that is being heard now, not the one being sent to the speakers */
const heardNow = () => audioEngine.currentTime - (audioEngine.ctx?.outputLatency || 0);

export function WordCheckSheet({ onClose }: { onClose: () => void }) {
  const w = useWords();
  const lyrics = useStudio((s) => s.lyrics);
  const song = useStudio((s) => s.track);
  const sync = useStudio((s) => s.lyricsSync);
  const muted = useStudio((s) => s.muted || s.volume === 0);
  const lines = useMemo(() => lyrics?.lines ?? [], [lyrics]);
  const left = placesLeft(w, lines);
  const [all, setAll] = useState(false);
  const [total, setTotal] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const [first] = useState(song);

  // it covers the whole window: what's under it is out of reach meanwhile, and the song stops when it goes
  useEffect(() => {
    box.current?.focus();
    const under = document.getElementById('root');
    under?.setAttribute('inert', '');
    return () => {
      under?.removeAttribute('inert');
      audioEngine.pause();
    };
  }, []);
  useEffect(() => {
    if (song !== first) onClose();
  }, [song, first, onClose]);
  // opened before anything was listened to: that comes first
  useEffect(() => {
    if (w.phase === 'unchecked' && !sync) void checkWords();
  }, [w.phase, sync]);
  // the most there were: '2 of 5' counts from it
  if (left.length > total) setTotal(left.length);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || (e.target as HTMLElement).tagName === 'INPUT') return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [onClose]);

  const busy = w.phase === 'checking' || !!sync;
  const frac = sync ? (sync.stage === 'listening' ? sync.frac : 0) : w.frac;
  const place = left[0];
  const body = busy ? (
    <Say title="Listening to the words" more="Hum sings along in its head first, on this computer.">
      <div className="wc-bar" aria-hidden>
        <span style={{ transform: `scaleX(${Math.max(0.02, frac)})` }} />
      </div>
    </Say>
  ) : all && lines.length ? (
    <Singing key="all" lines={lines} whole onDone={() => (lockWords(), setAll(false))} />
  ) : w.phase === 'ready' ? (
    <Say title={w.by === 'person' ? 'That’s all of it. The words are yours.' : 'The words are right and in time.'} more="They’re locked until you change them.">
      <button className="wc-main" onClick={onClose} autoFocus>
        Done
      </button>
      <button className="wc-plain" onClick={() => setAll(true)}>
        Play it all
      </button>
    </Say>
  ) : w.check?.verdict === 'wrong' ? (
    <Say title="Are these the right words?" more="Hum hears something else. They may be from another song, or the singing is hard to make out.">
      <button
        className="wc-main"
        onClick={() => {
          onClose();
          changeLyrics();
        }}
      >
        Find others
      </button>
      <button className="wc-plain" onClick={() => setAll(true)}>
        They’re right, play it all
      </button>
    </Say>
  ) : place ? (
    <Singing key={keyOf(place)} lines={lines} place={place} why={'line' in place ? w.check?.lines[place.line]?.say : 'Hum hears singing here, but there’s no line for it'} count={total > 1 ? `${total - left.length + 1} of ${total}` : ''} onAll={() => setAll(true)} />
  ) : (
    <Say title="Sing along once" more={w.trouble || 'Hum couldn’t check these by itself.'}>
      <button className="wc-main" onClick={() => setAll(true)} disabled={!lines.length}>
        Play it all
      </button>
    </Say>
  );

  return (
    <div className="wc" role="dialog" aria-modal="true" aria-label="Check the words" ref={box} tabIndex={-1}>
      <Picture />
      <div className="wc-shade" aria-hidden />
      <button className="wc-x" onClick={onClose} aria-label="Close">
        <X width={20} height={20} />
      </button>
      {muted && !busy && (
        <button className="wc-muted" onClick={() => useStudio.getState().set({ muted: false, volume: Math.max(0.6, useStudio.getState().volume) })}>
          The sound is off. Turn it on
        </button>
      )}
      {body}
    </div>
  );
}

/** the song's picture as it plays, all round: out of focus, as the lyrics in it would be read along with these */
function Picture() {
  const el = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = el.current;
    const canvas = live.stage?.canvas;
    if (!v || !canvas?.captureStream) return;
    const stream = canvas.captureStream(30);
    v.srcObject = stream;
    void v.play().catch(() => undefined);
    return () => {
      stream.getTracks().forEach((t) => t.stop());
      v.srcObject = null;
    };
  }, []);
  return <video className="wc-picture" ref={el} muted playsInline aria-hidden tabIndex={-1} />;
}

/** something to say, large, with what can be done about it */
function Say({ title, more, children }: { title: string; more?: string; children?: React.ReactNode }) {
  return (
    <div className="wc-main-col">
      <h2 className="wc-title">{title}</h2>
      {more && <p className="wc-more">{more}</p>}
      <div className="wc-row">{children}</div>
    </div>
  );
}

interface SingingProps {
  lines: LyricLine[];
  /** the one place to listen to (without it: the whole song) */
  place?: Place;
  whole?: boolean;
  why?: string;
  count?: string;
  onAll?: () => void;
  onDone?: () => void;
}

function Singing({ lines, place, whole, why, count, onAll, onDone }: SingingProps) {
  const gap = place && 'gap' in place ? place.gap : null;
  const [now, setNow] = useState(() => audioEngine.currentTime);
  const [playing, setPlaying] = useState(false);
  const [picked, setPick] = useState(0);
  /** in the whole song: the hand has begun on this line (until then the word being sung is the one picked) */
  const [touched, setTouched] = useState(false);
  const [editing, setEditing] = useState(false);
  const [missing, setMissing] = useState('');
  const head = useRef<HTMLSpanElement>(null);

  const line = whole ? Math.max(0, indexAt(lines, now + 0.4)) : place && 'line' in place ? place.line : -1;
  const l = lines[line];
  const words = useMemo(() => (l && !gap ? wordsIn(l) : []), [l, gap]);
  const due = words.reduce((b, x, i) => (Math.abs(x.t - now) < Math.abs(words[b].t - now) ? i : b), 0);
  const pick = whole && playing && !touched ? due : Math.min(picked, Math.max(0, words.length - 1));
  /** where its first word was when it came up */
  const [came] = useState(() => words[0]?.t ?? 0);
  const [from, setFrom] = useState(() => (whole ? 0 : Math.max(0, (gap?.t ?? words[0]?.t ?? 0) - LEAD)));
  const to = whole ? Infinity : (gap?.end ?? (words.length ? words[words.length - 1].end : 0)) + TAIL;
  const tapped = useRef(false);
  const toRef = useRef(to);
  useEffect(() => {
    toRef.current = to;
  }, [to]);

  const play = useCallback(
    (at = from) => {
      tapped.current = false;
      if (!whole) setPick(0);
      audioEngine.seek(at);
      void audioEngine.play();
    },
    [from, whole],
  );
  // it plays by itself as it comes up
  const begun = useRef(false);
  useEffect(() => {
    if (begun.current) return;
    begun.current = true;
    play();
  }, [play]);

  // follow the song; stop after the line, and let what was tapped be heard once
  useEffect(() => {
    let raf = 0;
    let again: ReturnType<typeof setTimeout> | undefined;
    const step = () => {
      raf = requestAnimationFrame(step);
      const t = audioEngine.currentTime;
      if (!audioEngine.el.paused && t >= toRef.current && t < toRef.current + 1.5) {
        audioEngine.pause();
        if (tapped.current) again = setTimeout(() => play(), 450);
      }
      setNow(heardNow());
      setPlaying(!audioEngine.el.paused);
      if (head.current && !whole) head.current.style.left = `${Math.min(100, Math.max(0, ((t - from) / (toRef.current - from)) * 100))}%`;
    };
    step();
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(again);
    };
  }, [play, from, whole]);
  // in the whole song the hand starts each line at its first word
  const [on, setOn] = useState(line);
  if (on !== line) {
    setOn(line);
    setPick(0);
    setTouched(false);
    setEditing(false);
  }

  const tap = useCallback(() => {
    if (!words.length) return;
    const t = Math.max(0, heardNow() - HAND);
    // far from the word it would be: a slip, not a tap on it
    if (!whole && t < from + 0.1) return;
    setWord(line, pick, t);
    tapped.current = true;
    setTouched(true);
    setPick(Math.min(words.length - 1, pick + 1));
  }, [words.length, whole, from, line, pick]);

  const nudge = useCallback(
    (d: number, wholeLine: boolean) => {
      const at = wholeLine ? 0 : pick;
      if (!words[at]) return;
      setWord(line, at, words[at].t + d, wholeLine);
      if (words[0].t + d - LEAD < from) setFrom(Math.max(0, words[0].t + d - LEAD));
    },
    [words, pick, line, from],
  );

  const right = useCallback(() => {
    audioEngine.pause();
    if (whole) return onDone?.();
    if (gap) return fillGap(gap, missing);
    if (line >= 0) soundsRight(line, (words[0]?.t ?? came) - came);
  }, [whole, onDone, gap, missing, line, words, came]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === 'INPUT' || e.metaKey || e.ctrlKey || e.altKey || e.key === 'Tab' || e.key === 'Escape') return;
      // a button reached with Tab does what buttons do
      if ((e.key === 'Enter' || e.code === 'Space') && el.tagName === 'BUTTON' && el.matches(':focus-visible')) return void e.stopImmediatePropagation();
      e.stopImmediatePropagation();
      const go: Record<string, () => void> = {
        Enter: right,
        ArrowLeft: () => nudge(-NUDGE, e.shiftKey),
        ArrowRight: () => nudge(NUDGE, e.shiftKey),
        ArrowUp: () => (setTouched(true), setPick(Math.max(0, pick - 1))),
        ArrowDown: () => (setTouched(true), setPick(Math.min(words.length - 1, pick + 1))),
      };
      if (e.code === 'Space') {
        e.preventDefault();
        if (e.repeat) return;
        if (audioEngine.el.paused) play(whole ? audioEngine.currentTime : from);
        else if (!gap) tap();
      } else if (go[e.key]) {
        e.preventDefault();
        if (e.key === 'Enter' && e.repeat) return;
        go[e.key]();
      } else if (e.key.length === 1 && /[\p{L}\p{N}'’]/u.test(e.key) && words[pick]) {
        // typing over a word: the first letter is in it already
        setEditing(true);
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [right, nudge, tap, play, whole, from, gap, words, pick]);

  const upNext = whole ? lines[line + 1]?.text : '';
  const at = (t: number) => `${Math.min(100, Math.max(0, ((t - from) / (to - from)) * 100))}%`;
  return (
    <div className={`wc-main-col ${whole ? 'whole' : ''}`}>
      <p className="wc-k">
        {[count, whole ? `${clock(now)}  ·  Tap along where a word is off` : why].filter(Boolean).join('  ·  ')}
      </p>
      {gap ? (
        <form
          className="wc-gap"
          onSubmit={(e) => {
            e.preventDefault();
            right();
          }}
        >
          <input className="wc-gap-in" value={missing} onChange={(e) => setMissing(e.target.value)} placeholder="What is sung here?" aria-label="The words sung here" autoComplete="off" spellCheck={false} />
        </form>
      ) : (
        <p className="wc-words" data-long={l && l.text.length > 46 ? '' : undefined}>
          {words.map((x, i) =>
            editing && i === pick ? (
              <WordInput
                key={`e${i}`}
                text={x.text}
                onSay={(t) => {
                  setEditing(false);
                  if (t !== null) sayWord(line, i, t);
                }}
              />
            ) : (
              <button
                key={i}
                className={`wc-word ${now >= x.t ? 'sung' : ''} ${i === pick ? 'pick' : ''}`}
                aria-label={`${x.text}, at ${x.t.toFixed(2)} seconds${i === pick ? ', picked' : ''}`}
                onClick={(e) => {
                  if (i === pick && !playing) setEditing(true);
                  setTouched(true);
                  setPick(i);
                  if (e.detail) (e.currentTarget as HTMLElement).blur();
                }}
              >
                {x.text}
              </button>
            ),
          )}
        </p>
      )}
      {whole ? (
        <p className="wc-next">{upNext || '\u00a0'}</p>
      ) : (
        <div className="wc-track" aria-hidden>
          {words.map((x, i) => (
            <i key={i} className={i === pick ? 'pick' : ''} style={{ left: at(x.t) }} />
          ))}
          <span ref={head} />
        </div>
      )}
      <div className="wc-row">
        {!gap && (
          <button className="wc-tap" onPointerDown={(e) => (e.preventDefault(), playing ? tap() : play(whole ? audioEngine.currentTime : from))} onClick={(e) => e.detail === 0 && (playing ? tap() : play(whole ? audioEngine.currentTime : from))}>
            {playing ? 'Tap each word' : whole ? 'Play' : 'Play it again'}
          </button>
        )}
        {gap && (
          <button className="wc-tap" onClick={() => play()}>
            Play it again
          </button>
        )}
        <button className="wc-main" onClick={right}>
          {whole ? 'It’s all right' : gap ? (missing.trim() ? 'Add this line' : 'Nothing missing') : 'Sounds right'}
        </button>
        {!gap && words[pick] && !playing && (
          <span className="wc-nudge">
            <button onClick={() => nudge(-NUDGE, false)} aria-label="This word a little earlier">
              Earlier
            </button>
            <button onClick={() => nudge(NUDGE, false)} aria-label="This word a little later">
              Later
            </button>
            <button onClick={() => setEditing(true)}>Change the word</button>
          </span>
        )}
        {onAll && (
          <button className="wc-plain end" onClick={onAll}>
            Play it all
          </button>
        )}
      </div>
      {!phone() && !gap && (
        <p className="wc-keys">
          <span>
            <kbd>space</kbd> on each word as it’s sung
          </span>
          <span>
            <kbd>←</kbd>
            <kbd>→</kbd> move the word
          </span>
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> pick another, type to change it
          </span>
          <span>
            <kbd>return</kbd> {whole ? 'it’s all right' : 'sounds right'}
          </span>
        </p>
      )}
    </div>
  );
}

/** a word being changed, where it stands and as large as it is */
function WordInput({ text, onSay }: { text: string; onSay: (t: string | null) => void }) {
  const [v, setV] = useState(text);
  const done = useRef(false);
  const el = useRef<HTMLInputElement>(null);
  useEffect(() => {
    el.current?.focus();
    el.current?.select();
  }, []);
  const end = (t: string | null) => {
    if (done.current) return;
    done.current = true;
    onSay(t);
  };
  return (
    <span className="wc-edit" data-v={v || ' '}>
      <input
        ref={el}
        size={1}
        value={v}
        aria-label="The word that is sung"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => end(v)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') end(v);
          else if (e.key === 'Escape') end(null);
        }}
      />
    </span>
  );
}
