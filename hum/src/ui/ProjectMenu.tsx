/**
 * The project: its name, whether it is saved, and everything that opens or keeps one. Lives in the
 * hum menu under the brand (HumMenu.tsx); these are its parts. What saving means is src/project/project.ts.
 */
import { useEffect, useState } from 'react';
import { useStudio } from '../state/store';
import { canKeepFolders, forgetRecent, recents, type Recent } from '../project/places';
import { closeAsk, hasWork, keepDisk, keepHere, openFolder, openRecent, openVersion, reconnect, rename, save, saveFile, saveInFolder, shownName, startNew, unsaved, useProject, versions, type ProjectState, type Version } from '../project/project';
import { Chevron, Film, Folder, Plus, Save, Upload } from './Icons';
import './project.css';

const when = (t: number) => {
  const d = new Date(t);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const ago = Math.round((day(new Date()) - day(d)) / 86400e3);
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return ago === 0 ? `Today, ${time}` : ago === 1 ? `Yesterday, ${time}` : `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${time}`;
};

/** "just now", "2m ago", "3h ago", then the day */
const ago = (t: number) => {
  const s = (Date.now() - t) / 1000;
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m ago`;
  if (s < 6 * 3600) return `${Math.round(s / 3600)}h ago`;
  return when(t);
};

/** one or two words for the project's state (what the old top-bar pill said) */
function word(p: ProjectState, work: boolean): string {
  if (p.busy) return `${Math.round(p.busy.frac * 100)}%`;
  if (!work && !p.place) return '';
  if (p.status === 'saving') return 'Saving…';
  if (p.status === 'saved') return 'Saved';
  if (p.status === 'locked') return 'Reconnect';
  if (p.status === 'newer') return 'Which one?';
  if (p.status === 'error') return 'Not saved';
  return p.status === 'dirty' && p.place === 'folder' ? 'Saving…' : 'Not saved';
}

/** the project as the brand shows it with the menu closed: name, state, and whether it needs a look */
export function useProjectSignal() {
  const p = useProject();
  const work = useStudio((s) => hasWork(s));
  useStudio((s) => s.track); // the name follows the song until it's given one
  const name = work || p.place ? shownName(p) : '';
  const state = word(p, work);
  const wants = p.status === 'locked' || p.status === 'newer' || p.status === 'error';
  /** the state in a few words, with when it was saved or what it's busy with */
  const line = p.busy ? `${p.busy.text}… ${state}` : p.status === 'saved' && p.savedAt ? `Saved ${ago(p.savedAt)}` : state;
  return { p, work, name, state, line, wants, busy: !!p.busy };
}

/** the recent projects and the folder's earlier versions, fetched while the menu is open */
export function useProjectLists(shown: boolean) {
  const savedAt = useProject((s) => s.savedAt);
  const [recent, setRecent] = useState<Recent[]>([]);
  const [older, setOlder] = useState<Version[]>([]);
  useEffect(() => {
    if (!shown) return;
    void recents().then(setRecent);
    void versions().then(setOlder);
  }, [shown, savedAt]);
  const forget = (id: string) => void forgetRecent(id).then(() => recents().then(setRecent));
  return { recent, older, forget };
}

export type ProjectList = '' | 'recent' | 'versions';
type Pick = (fn: () => void) => () => void;

const isMac = typeof navigator !== 'undefined' && /Mac|iP/.test(navigator.platform);

/** the menu's Project group: name, state, save, open, new */
export function ProjectSection({ pick, go, openHum, setList, recent, older }: { pick: Pick; go: Pick; openHum: () => void; setList: (l: ProjectList) => void; recent: Recent[]; older: Version[] }) {
  const { p, work, line, wants, busy } = useProjectSignal();
  const folders = canKeepFolders();
  const has = work || !!p.place;
  return (
    <div className="hm-group proj" role="group" aria-label="Project">
      <div className="hm-h">Project</div>
      {has ? (
        <div className="proj-head">
          <input
            key={p.id + shownName(p)}
            className="proj-name"
            defaultValue={shownName(p)}
            aria-label="Project name"
            spellCheck={false}
            onBlur={(e) => rename(e.target.value || shownName(p))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
          />
          {line && (
            <span className={`proj-state ${wants ? 'wants' : ''} ${busy ? 'busy' : ''}`} role="status">
              {line}
            </span>
          )}
        </div>
      ) : (
        <p className="proj-note">Nothing to keep yet. Open a song, then save it as a project.</p>
      )}
      {has && (
        <>
          {p.note && <p className={`proj-note ${wants ? 'wants' : ''}`}>{p.note}</p>}
          {p.status === 'locked' && (
            <div className="proj-btns">
              <button className="btn primary" onClick={pick(() => void reconnect())}>
                Reconnect
              </button>
            </div>
          )}
          {p.status === 'newer' && (
            <div className="proj-btns">
              <button className="btn primary" onClick={pick(() => void keepDisk())}>
                Open the saved one
              </button>
              <button className="btn" onClick={pick(() => void keepHere())}>
                Keep this one
              </button>
            </div>
          )}
          {!p.note && (
            <p className="proj-note">
              {p.place === 'folder' ? (p.savedAt ? `Saves itself in its folder. Last: ${when(p.savedAt)}` : 'Saves itself in its folder.') : p.place === 'file' ? 'Saved as one file. Save again to keep changes.' : 'Not saved yet. Only this browser remembers it.'}
            </p>
          )}
          <button className="hm-item" disabled={busy} onClick={pick(() => void save())}>
            <Save width={14} height={14} />
            <b>{p.place === 'folder' ? 'Save a version' : folders && p.place !== 'file' ? 'Save project…' : 'Save project'}</b>
            <span className="hm-key">{isMac ? '⌘S' : 'Ctrl S'}</span>
          </button>
          {folders && p.place && (
            <button className="hm-item" disabled={busy} onClick={pick(() => void saveInFolder(true))}>
              <Folder width={14} height={14} />
              <b>{p.place === 'file' ? 'Save in a folder…' : 'Save a copy in another folder…'}</b>
            </button>
          )}
          {folders && (
            <button className="hm-item" disabled={busy} onClick={pick(() => void saveFile())}>
              <Film width={14} height={14} />
              <b>Save as one file…</b>
            </button>
          )}
          {p.place === 'folder' && older.length > 0 && (
            <button className="hm-item" disabled={busy} onClick={() => setList('versions')} aria-haspopup="true">
              <Chevron width={14} height={14} className="proj-fwd" />
              <b>Earlier versions</b>
              <span className="hm-key">{older.length}</span>
            </button>
          )}
          <div className="proj-gap" />
        </>
      )}
      {recent.length > 0 && (
        <button className="hm-item" disabled={busy} onClick={() => setList('recent')} aria-haspopup="true">
          <Chevron width={14} height={14} className="proj-fwd" />
          <b>Recent projects</b>
        </button>
      )}
      {folders && (
        <button className="hm-item" disabled={busy} onClick={go(() => void openFolder())}>
          <Folder width={14} height={14} />
          <b>Open a project folder…</b>
        </button>
      )}
      {/* any file: iOS greys out an extension it doesn't know */}
      <button className="hm-item" disabled={busy} onClick={go(openHum)}>
        <Upload width={14} height={14} />
        <b>Open a .hum file…</b>
      </button>
      {has && (
        <button className="hm-item" disabled={busy} onClick={go(() => void startNew())}>
          <Plus width={14} height={14} />
          <b>New project</b>
        </button>
      )}
    </div>
  );
}

/** Recent projects or Earlier versions: takes the whole menu, with a way back */
export function ProjectListView({ list, setList, pick, go, recent, older, forget }: { list: Exclude<ProjectList, ''>; setList: (l: ProjectList) => void; pick: Pick; go: Pick; recent: Recent[]; older: Version[]; forget: (id: string) => void }) {
  const p = useProject();
  return (
    <div className="hm-group">
      <button className="hm-item hm-back" onClick={() => setList('')}>
        <Chevron width={14} height={14} className="proj-back" />
        <b>{list === 'recent' ? 'Recent projects' : 'Earlier versions'}</b>
      </button>
      <div className="proj-list">
        {list === 'recent'
          ? recent.map((r) => (
              <button
                key={r.id}
                className={`hm-item two ${r.id === p.id && p.place ? 'on' : ''}`}
                aria-current={r.id === p.id && p.place ? 'true' : undefined}
                onClick={go(() => void openRecent(r))}
                onContextMenu={(e) => {
                  e.preventDefault();
                  forget(r.id);
                }}
              >
                <b>{r.name}</b>
                <span>{when(r.at)}</span>
              </button>
            ))
          : older.map((v) => (
              <button key={v.file} className="hm-item" onClick={pick(() => void openVersion(v))}>
                <b>{when(v.at)}</b>
              </button>
            ))}
      </div>
      {list === 'versions' && <p className="proj-note quiet">The video on now is kept as a version too.</p>}
    </div>
  );
}

/** "Save first?": shown when something else asks to put the project away (p.asking) */
export function ProjectAsk() {
  const p = useProject();
  const goOn = () => {
    const g = p.asking;
    closeAsk();
    g?.();
  };
  return (
    <div className="hm-group proj-ask">
      <p className="proj-note">{unsaved(p) ? `“${shownName(p)}” isn’t saved. Opening another puts it away.` : 'Saved.'}</p>
      {unsaved(p) ? (
        <div className="proj-btns">
          <button className="btn primary" onClick={() => void save()}>
            Save first
          </button>
          <button className="btn" onClick={goOn}>
            Don’t save
          </button>
          <button className="btn ghost" onClick={closeAsk}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="proj-btns">
          <button className="btn primary" onClick={goOn}>
            Continue
          </button>
        </div>
      )}
    </div>
  );
}
