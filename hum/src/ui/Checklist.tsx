import { useRef } from 'react';
import { useAccessGate } from '../director/access';
import { makeVideo, validPlan } from '../state/plan';
import { useStudio, type StudioState } from '../state/store';
import { handleFiles } from '../state/tracks';
import { Lock, Sparkle } from './Icons';
import { changeLyrics } from './lyricsOpen';

type StepId = 'song' | 'lyrics' | 'made' | 'rendered';

interface Step {
  id: StepId;
  label: string;
  done: boolean;
  /** under way: listening to the song, looking for the words, making the video */
  busy: boolean;
  /** optional steps are never the next one (plenty of videos go without words) */
  optional?: boolean;
  /** said under the rail when this is the next step */
  next: string;
  tip: string;
}

const LYRICS_DONE = new Set(['found', 'plain', 'instrumental']);

function steps(s: StudioState): Step[] {
  const song = !!s.track && !!s.analysis;
  const lyricsDone = LYRICS_DONE.has(s.lyricsStatus);
  const made = validPlan(s.plan, s.analysis);
  const rendered = !!s.track && s.rendered === s.track;
  return [
    {
      id: 'song',
      label: 'Song',
      done: song,
      busy: !!s.track && !song && s.track.source !== 'mic',
      next: s.track ? 'Listening to the song…' : 'Next: choose a song.',
      tip: s.track ? (song ? s.track.name : 'Listening to the song…') : 'Choose a song file',
    },
    {
      id: 'lyrics',
      label: 'Lyrics',
      done: lyricsDone,
      busy: s.lyricsStatus === 'searching',
      // once the video is made, missing words aren't what's next any more (plenty of videos go without)
      optional: made,
      next: s.lyricsStatus === 'searching' ? 'Looking for the words…' : 'Next: add the lyrics (or make the video without them).',
      tip: s.lyricsStatus === 'found' ? 'Synced lyrics. Click to change them.' : s.lyricsStatus === 'plain' ? 'Words without timing. Click to change them.' : s.lyricsStatus === 'instrumental' ? 'No words: an instrumental.' : s.lyricsStatus === 'searching' ? 'Looking for the words…' : 'No lyrics yet. Click to add them.',
    },
    {
      id: 'made',
      label: 'Made',
      done: made,
      busy: s.planning,
      next: s.planning ? 'Making the video…' : 'Next: make the video.',
      tip: made ? 'The video is made. Remake it with the button below.' : 'Make the video',
    },
    {
      id: 'rendered',
      label: 'Render',
      done: rendered,
      busy: !!s.clip,
      next: 'Next: render it to a file in the Render tab.',
      tip: rendered ? 'Saved to a file this visit. Click to render again.' : 'Render it to a file',
    },
  ];
}

/**
 * Where the video stands, at the top of the Video tab: a thin rail of Song · Lyrics · Made · Render, the
 * done ones filled in the accent and the next one's name in it. Each name goes where that step is done
 * (a file picker, the lyrics, Make, the Render tab). Under it, one button that is whatever comes next:
 * Choose a song, Make video, then Render video with a quieter Remake beside it. `children` sit between
 * the rail and the button (a note about what Make will send).
 */
export function Checklist({ children }: { children?: React.ReactNode }) {
  // redrawn only when what the rail says changes (the store changes many times a second while it plays)
  useStudio((st) => `${steps(st).map((x) => `${+x.done}${+x.busy}${x.tip}`).join('|')}|${!!st.clip}|${st.planning}|${!!st.making}|${!!st.analysis?.sections.length}|${st.track?.source}`);
  // without a code on a site that wants one, Make wears a lock (it still works: it asks first)
  const locked = useAccessGate((g) => g.need === 'code' && !g.saved);
  const s = useStudio.getState();
  const songInput = useRef<HTMLInputElement>(null);
  const list = steps(s);
  const next = list.find((x) => !x.done && !x.optional);
  const busy = !!s.clip || s.planning;
  const parts = s.analysis?.sections.length ?? 0;
  const hasPlan = validPlan(s.plan, s.analysis);

  const go = (id: StepId) => {
    const st = useStudio.getState();
    if (id === 'song') return songInput.current?.click();
    if (id === 'lyrics') return changeLyrics();
    if (id === 'made') return void makeVideo('', { fresh: validPlan(st.plan, st.analysis) });
    st.set({ inspectorTab: 'render' });
  };
  const canGo = (x: Step) => {
    if (busy) return false;
    if (x.id === 'song') return !s.track;
    if (x.id === 'lyrics') return !!s.analysis;
    if (x.id === 'made') return !x.done && !!parts;
    if (x.id === 'rendered') return hasPlan;
    return true;
  };
  // the line under the rail only when it says more than the button does
  const say = next && (next.id === 'lyrics' || next.next.endsWith('…')) ? next.next : '';

  const make = (remake: boolean) => (
    <button
      className={`btn ${remake ? '' : 'primary'} vp-go ${remake ? 'vp-remake' : ''} ${locked ? 'locked' : ''}`}
      disabled={s.planning || !parts}
      // locked: the press goes through the access gate first (postDirector opens it straight away,
      // since the server's answer is already known), then plans once the code is in
      onClick={() => void makeVideo('', { fresh: hasPlan })}
      data-tip-title={locked ? 'Needs an access code' : remake ? 'Remake' : 'Make video'}
      data-tip={
        locked
          ? `Claude’s version needs an access code. Press to enter one. ${hasPlan ? 'The video playing now was made by Hum’s built-in director.' : 'Without a code, Hum’s built-in director makes it.'}`
          : hasPlan
            ? 'A fresh take on this song: new looks for every part, played from the top.'
            : 'Gives every part of the song a look (calm intro, big drops, the chorus coming back) and plays it from the top. A song you made a video for before plays its saved video.'
      }
    >
      {s.planning ? <span className="spin" /> : locked ? <Lock width={13} height={13} aria-hidden /> : <Sparkle width={13} height={13} />}
      {s.planning ? (s.making ? 'Making your video' : 'Planning…') : remake ? 'Remake' : 'Make video'}
    </button>
  );

  return (
    <div className="vp-check">
      <ol className="vp-rail" aria-label="Where the video stands">
        {list.map((x) => {
          const isNext = next?.id === x.id;
          return (
            <li key={x.id} className={`${x.done ? 'done' : ''} ${isNext ? 'next' : ''} ${x.busy ? 'busy' : ''}`}>
              <button type="button" className="vp-railbtn" disabled={!canGo(x)} onClick={() => go(x.id)} data-tip-title={x.label} data-tip={x.tip} aria-label={`${x.label}: ${x.tip}`} aria-current={isNext ? 'step' : undefined}>
                <i aria-hidden />
                <span>{x.label}</span>
              </button>
            </li>
          );
        })}
      </ol>
      {say && <p className="vp-nextstep">{say}</p>}
      {children}
      <div className="vp-actions">
        {!s.track ? (
          <button className="btn primary vp-go" onClick={() => songInput.current?.click()}>
            Choose a song
          </button>
        ) : hasPlan && !s.planning ? (
          <>
            <button
              className="btn primary vp-go"
              disabled={!!s.clip}
              onClick={() => useStudio.getState().set({ inspectorTab: 'render' })}
              data-tip={list[3].tip}
            >
              Render video
            </button>
            {make(true)}
          </>
        ) : (
          make(false)
        )}
      </div>
      <input
        ref={songInput}
        type="file"
        accept="audio/*,video/*,.hum"
        hidden
        onChange={(e) => {
          if (e.target.files) void handleFiles(e.target.files);
          e.target.value = '';
        }}
      />
    </div>
  );
}
