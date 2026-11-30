/**
 * The start screen: what Hum is, in one headline and one line, and one button to get a song in.
 *
 * "See what a song feels like" says what Hum does; under it a drawn line breathes across the stage
 * (humLine.ts), the start screen's one living thing; then "Choose a song" (or drop one anywhere on
 * the page: the line lifts and the hint says to let go). The demo songs are a quiet row of text links,
 * not a second choice of the same weight, since your own song is the point. The AI access section
 * (AccessSection) sits folded into one quiet line at the bottom. The microphone and another tab live
 * in the song menu in the top bar. The live picture behind is veiled, so the text is what you read.
 *
 * After a reload the song from last time comes back on its own (restoreSession in state/tracks.ts).
 * That takes a moment, and the start screen must not flash up in between: WelcomeLayer first asks
 * whether a song was saved, and while one is coming back it shows a short "Bringing back" note.
 */
import { useEffect, useRef, useState } from 'react';
import { audioEngine } from '../audio/engine';
import { DEMO_TRACKS } from '../audio/demoTracks';
import { recallSong } from '../state/saved';
import { useStudio } from '../state/store';
import { learnNeed, useAccessGate } from '../director/access';
import { handleFiles, loadDemo } from '../state/tracks';
import { AccessSection } from './AccessSection';
import { Chevron } from './Icons';
import { startHumLine } from './humLine';
import './welcome.css';

/** plain-words descriptions of the demo songs (the ids are from audio/demoTracks.ts), shown on hover */
const DEMO_LINE: Record<string, string> = {
  pressure: 'Heavy bass, a big drop',
  driftwood: 'Slow piano and rain',
};

export function Welcome() {
  const input = useRef<HTMLInputElement>(null);
  const line = useRef<HTMLCanvasElement>(null);
  const choose = useRef<HTMLButtonElement>(null);

  // ask the server once whether it wants a code (free, no Claude call), so the bottom line knows
  // what to say before anyone presses anything
  useEffect(() => {
    void learnNeed();
  }, []);

  // the line draws itself outside React: one canvas, its own animation frame
  useEffect(() => {
    if (!line.current) return;
    return startHumLine(line.current, choose.current);
  }, []);

  return (
    <section className="welcome" aria-labelledby="wl-title">
      <div className="wl-main">
        <h2 className="wl-title" id="wl-title">
          See what a song <em>feels</em> like
        </h2>
        <p className="wl-lede">Drop a song. Hum listens, and draws its feeling line by line.</p>

        <div className="wl-line" aria-hidden>
          <canvas ref={line} />
        </div>

        <button
          ref={choose}
          className="wl-choose"
          onClick={() => {
            // this tap is the gesture that lets the song play once it's planned (the picker's own
            // change event doesn't count as one on iPhone)
            audioEngine.unlock();
            input.current?.click();
          }}
          aria-describedby="wl-hint"
        >
          Choose a song
        </button>
        <p className="wl-hint" id="wl-hint">
          <span className="wl-idle">
            or drop one anywhere<span className="wl-formats"> · MP3, WAV, M4A, FLAC, or a video with sound</span>
          </span>
          <span className="wl-over" aria-hidden>
            Let go, and Hum will listen
          </span>
        </p>

        <p className="wl-demos">
          <span>or try one of ours:</span>{' '}
          {DEMO_TRACKS.map((d, i) => (
            <span key={d.id}>
              {i > 0 && (
                <span className="wl-dot" aria-hidden>
                  {' · '}
                </span>
              )}
              <button type="button" className="wl-demo" data-tip-title={d.name} data-tip={DEMO_LINE[d.id] ?? d.description} onClick={() => void loadDemo(d.id)}>
                {d.name}
              </button>
            </span>
          ))}
        </p>
      </div>

      <AccessLine />

      <input
        ref={input}
        type="file"
        accept="audio/*,video/*,image/*,.hum"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files) void handleFiles(e.target.files);
          e.target.value = '';
        }}
      />
    </section>
  );
}

/**
 * The AI access section, folded into one quiet line at the bottom. A saved code or a site that needs
 * none is already one calm line, so it shows as it is; a site that wants a code, or has Claude off,
 * gets a line that opens the section right there.
 */
function AccessLine() {
  const need = useAccessGate((s) => s.need);
  const saved = useAccessGate((s) => s.saved);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // opened to type a code: the field is ready for it
  useEffect(() => {
    if (open) box.current?.querySelector<HTMLInputElement>('input')?.focus();
  }, [open]);

  // still asking the server: nothing yet, rather than a line that might change
  if (need === 'unknown' && !saved) return null;
  if (saved || need === 'open') {
    return (
      <div className="wl-foot">
        <AccessSection />
      </div>
    );
  }
  const label = need === 'off' ? 'Claude is off on this site' : 'Have an access code?';
  return (
    <div className={`wl-foot ${open ? 'open' : ''}`} ref={box}>
      <button type="button" className="wl-foot-toggle" aria-expanded={open} aria-controls="wl-access-body" onClick={() => setOpen((v) => !v)}>
        <span>{label}</span>
        <Chevron width={12} height={12} aria-hidden />
      </button>
      {open && (
        <div className="wl-foot-body" id="wl-access-body">
          <AccessSection />
        </div>
      )}
    </div>
  );
}

/** what the start-up check found: still asking, a saved song is coming back, or nothing was saved */
type Boot = 'asking' | 'restoring' | 'none';
/** the check runs once per page load; after that (a song closed, say) the start screen shows at once */
let bootSeen: Boot | null = null;
let bootName = '';
/** if a saved song hasn't appeared by now, something went wrong: show the start screen after all */
const RESTORE_GIVE_UP_MS = 9000;

/** the start screen only shows before there's a song */
export function WelcomeLayer() {
  const track = useStudio((s) => s.track);
  const [boot, setBoot] = useState<Boot>(bootSeen === 'none' ? 'none' : 'asking');

  useEffect(() => {
    if (bootSeen === 'none') return;
    let alive = true;
    const done = () => {
      bootSeen = 'none';
      if (alive) setBoot('none');
    };
    void recallSong().then((song) => {
      if (!alive) return;
      if (!song) return done();
      bootName = song.name;
      bootSeen = 'restoring';
      setBoot('restoring');
    }, done);
    const giveUp = window.setTimeout(done, RESTORE_GIVE_UP_MS);
    return () => {
      alive = false;
      window.clearTimeout(giveUp);
    };
  }, []);

  // a song is in: from here on the start screen is the plain one
  useEffect(() => {
    if (track) bootSeen = 'none';
  }, [track]);

  if (track) return null;
  return (
    <div className="empty wl-layer">
      <div className="wl-veil" aria-hidden />
      {boot === 'none' && <Welcome />}
      {boot === 'restoring' && (
        <div className="wl-back" role="status">
          <span className="spin" aria-hidden />
          <span>
            Bringing back <b>{bootName || 'your song'}</b>
          </span>
        </div>
      )}
    </div>
  );
}
