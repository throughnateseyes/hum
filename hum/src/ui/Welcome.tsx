/**
 * The start screen: what Hum is, in one headline and one line, and one button to get a song in, with
 * a quiet well beside it for your own clips and photos.
 *
 * "See what a song feels like" says what Hum does; under it a drawn line breathes across the stage
 * (humLine.ts), the start screen's one living thing; then your clips or photos (optional, YourMedia)
 * and "Choose a song" (or drop them anywhere on the page: the line lifts and the hint says to let go).
 * The song is the Make: its video is made as soon as it's in, from the clips already here. Until a
 * song is in, the rest of the studio stays hidden (.app.bare). The demo songs are a quiet row of text links,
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
import { addMediaFiles, handleFiles, loadDemo } from '../state/tracks';
import { AccessSection } from './AccessSection';
import { Chevron, Plus, X } from './Icons';
import { PhotoImg } from './Library';
import { useLayout } from './layout';
import { startHumLine } from './humLine';
import './welcome.css';

/** plain-words descriptions of the demo songs (the ids are from audio/demoTracks.ts), shown on hover */
const DEMO_LINE: Record<string, string> = {
  pressure: 'Heavy bass, a big drop',
  driftwood: 'Slow piano and rain',
};

export function Welcome() {
  const phone = useLayout((s) => s.phone);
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

        <div className="wl-actions">
          <YourMedia />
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
        </div>
        <p className="wl-hint" id="wl-hint">
          <span className="wl-idle">
            {phone ? (
              'A song from Files, or any video with sound'
            ) : (
              <>
                or drop them anywhere<span className="wl-formats"> · MP3, WAV, M4A, FLAC, or a video with sound</span>
              </>
            )}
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

/** how many tiles the well shows before it says "+3" */
const WELL_TILES = 4;

/**
 * Your own clips and photos, beside Choose a song: optional, and before the song, since the video is
 * made the moment the song is in (oneTap.ts) and is cut from whatever is here then. Picked files are
 * always footage (addMediaFiles), never the song. With some in, the well shows them and a way to
 * take them out again.
 */
function YourMedia() {
  const clips = useStudio((s) => s.clips);
  const allPhotos = useStudio((s) => s.photos);
  const photos = allPhotos.filter((p) => !p.builtin);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const n = clips.length + photos.length;

  const pick = () => input.current?.click();
  const clear = () => {
    const s = useStudio.getState();
    for (const c of clips) s.removeClip(c.id);
    for (const p of photos) s.removePhoto(p.id);
  };

  const tiles = [...clips.map((c) => ({ id: c.id, el: <img src={c.thumb} alt="" draggable={false} /> })), ...photos.map((p) => ({ id: p.id, el: <PhotoImg src={p.image} /> }))];
  const parts = [clips.length && `${clips.length} clip${clips.length > 1 ? 's' : ''}`, photos.length && `${photos.length} photo${photos.length > 1 ? 's' : ''}`].filter(Boolean).join(', ');

  return (
    <div className={`wl-media ${n ? 'has' : ''}`}>
      {n ? (
        <>
          <button type="button" className="wl-media-btn" onClick={pick} disabled={busy} data-tip="Add more clips or photos">
            <span className="wl-tiles" aria-hidden>
              {tiles.slice(0, WELL_TILES).map((t) => (
                <span key={t.id} className="wl-tile">
                  {t.el}
                </span>
              ))}
              {tiles.length > WELL_TILES && <span className="wl-tile wl-more">+{tiles.length - WELL_TILES}</span>}
            </span>
            <span className="wl-media-text">
              <b>{parts}</b>
              <span>in your video</span>
            </span>
          </button>
          <button type="button" className="wl-media-x" onClick={clear} aria-label={`Take out ${parts}`} data-tip="Take them out">
            <X width={12} height={12} />
          </button>
        </>
      ) : (
        <button type="button" className="wl-media-btn" onClick={pick} disabled={busy} data-tip="Claude cuts your own clips and photos to the song. Add them before the song.">
          {busy ? <span className="spin" aria-hidden /> : <Plus width={15} height={15} aria-hidden />}
          <span className="wl-media-text">
            <b>Your clips or photos</b>
            <span>optional</span>
          </span>
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept="video/*,image/*"
        multiple
        hidden
        onChange={(e) => {
          const files = e.target.files;
          if (files?.length) {
            setBusy(true);
            void addMediaFiles(files).finally(() => setBusy(false));
          }
          e.target.value = '';
        }}
      />
    </div>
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
