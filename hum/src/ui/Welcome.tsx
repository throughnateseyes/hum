/**
 * The start screen: one of Hum's own scenes, live and filling the window, and one question.
 *
 * The scene is picked by the time of day and plays quietly to nothing (state/startScene.ts). A pointer
 * on "Choose a song", or a file held over the page, wakes it: the lights come up as they will for the
 * song. Everything else stays small and in the bottom corner: "Choose a song" (or drop one anywhere),
 * your clips or photos (optional, YourMedia) and the two demo songs. The song is the Make: its video is
 * made as soon as it's in, from the clips already here, and loading carries on in the same scene
 * (Loading.tsx). Until a song is in, the rest of the studio stays hidden (.app.bare). The microphone and
 * another tab are in the song menu in the top right corner. The AI access section (AccessSection) is one
 * quiet line above the demos, only where a site wants a code or has Claude off.
 *
 * After a reload the song from last time comes back on its own (restoreSession in state/tracks.ts).
 * That takes a moment, and the start screen must not flash up in between: WelcomeLayer first asks
 * whether a song was saved, and while one is coming back it shows a short "Bringing back" note.
 */
import { useEffect, useRef, useState } from 'react';
import { audioEngine } from '../audio/engine';
import { DEMO_TRACKS } from '../audio/demoTracks';
import { recallSong } from '../state/saved';
import { startLook, wakeScene } from '../state/startScene';
import { useStudio } from '../state/store';
import { learnNeed, useAccessGate } from '../director/access';
import { addMediaFiles, handleFiles, loadDemo } from '../state/tracks';
import { AccessSection } from './AccessSection';
import { Chevron, X } from './Icons';
import { PhotoImg } from './Library';
import './welcome.css';

/** plain-words descriptions of the demo songs (the ids are from audio/demoTracks.ts), shown on hover */
const DEMO_LINE: Record<string, string> = {
  pressure: 'Heavy bass, a big drop',
  driftwood: 'Slow piano and rain',
};

export function Welcome() {
  const input = useRef<HTMLInputElement>(null);
  const layer = useRef<HTMLElement>(null);

  // ask the server once whether it wants a code (free, no Claude call), so the access line knows
  // what to say before anyone presses anything
  useEffect(() => {
    void learnNeed();
  }, []);

  // a file held over the page wakes the scene, wherever on the page it is (App.tsx sets the class)
  useEffect(() => {
    const app = layer.current?.closest('.app');
    if (!app) return;
    const see = () => wakeScene(app.classList.contains('dropzone-over') ? 1 : 0);
    const mo = new MutationObserver(see);
    mo.observe(app, { attributes: true, attributeFilter: ['class'] });
    return () => {
      mo.disconnect();
      // with a song on its way the loading screen takes the light from here
      if (!useStudio.getState().track) wakeScene(0);
    };
  }, []);

  const wake = () => wakeScene(1);
  const rest = () => wakeScene(0);

  return (
    <section className="welcome" aria-labelledby="wl-title" ref={layer}>
      <div className="wl-main">
        <h2 className="wl-title" id="wl-title">
          <span className="wl-idle">What are you listening to?</span>
          <span className="wl-over" aria-hidden>
            Let go, and Hum will listen
          </span>
        </h2>

        <div className="wl-row">
          <div className="wl-actions">
            <button
              className="wl-choose"
              onPointerEnter={wake}
              onPointerLeave={rest}
              onFocus={(e) => e.currentTarget.matches(':focus-visible') && wake()}
              onBlur={rest}
              onClick={() => {
                // this tap is the gesture that lets the song play once it's planned (the picker's own
                // change event doesn't count as one on iPhone)
                audioEngine.unlock();
                input.current?.click();
              }}
              aria-description="MP3, WAV, M4A, FLAC, or a video with sound. Or drop one anywhere on the page."
            >
              Choose a song
            </button>
            <YourMedia />
          </div>
          <div className="wl-side">
            <AccessLine />
            <div className="wl-demos">
              {DEMO_TRACKS.map((d) => (
                <button key={d.id} type="button" className="wl-link" data-tip-title={d.name} data-tip={DEMO_LINE[d.id] ?? d.description} onClick={() => void loadDemo(d.id)}>
                  Try {d.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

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
          {busy && <span className="spin" aria-hidden />}
          <span className="wl-media-text">Add clips or photos</span>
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
 * The AI access section, folded into one quiet line. A site that needs no code has nothing to say. A
 * saved code is already one calm line, so it shows as it is; a site that wants a code, or has Claude
 * off, gets a line that opens the section over it.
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
  if ((need === 'unknown' || need === 'open') && !saved) return null;
  if (saved) {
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

  // a song is in: from here on the start screen is the plain one. A song closed again: back to its scene
  const had = useRef(false);
  useEffect(() => {
    if (track) {
      had.current = true;
      bootSeen = 'none';
    } else if (had.current) {
      had.current = false;
      const look = startLook();
      if (look) useStudio.getState().applyPreset(look);
    }
  }, [track]);

  if (track) return null;
  return (
    <div className="empty wl-layer">
      <div className="wl-shade" aria-hidden />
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
