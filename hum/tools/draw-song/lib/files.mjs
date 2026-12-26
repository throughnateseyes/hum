/**
 * The job folder: everything about one song as plain files, so that work outlives the chat it was done in and any
 * step can be done again alone.
 *
 *   job.json        this tool's notes: the song, what was asked and taken, what each step took
 *   state.json      the drawing as Hum keeps it (src/painted/keep.ts Job): the one that counts
 *   project.hum     the song, its words and the drawing so far, as Hum opens it
 *   words/          the lyrics and how sure each line is (the only place where their text is)
 *   asks/           what each step is told        answers/   what came back (answers/kept: every one that was taken)
 *   pictures/       to look at                    faults/    what the checks said
 *   films/          videos                        log.txt    what the page said
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { CACHE, PROJECT } from './server.mjs';

/** something the person (or Claude) can put right: said without a stack */
export class Sorry extends Error {}

export const write = (path, data) => {
  mkdirSync(dirname(path), { recursive: true });
  const part = `${path}.part`;
  writeFileSync(part, data);
  renameSync(part, path);
  return path;
};
const read = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null);
const pretty = (v) => `${JSON.stringify(v, null, 1)}\n`;
export const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const safe = (s) => s.replace(/[/\\:*?"<>|\0]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 80) || 'Untitled';

/** where finished songs live: the `videos` folder next to the project (kept out of git), else one in Documents */
export function videosHome() {
  for (let d = dirname(PROJECT); d !== dirname(d); d = dirname(d)) if (existsSync(join(d, 'videos')) && !d.includes('.claude/')) return join(d, 'videos');
  return join(homedir(), 'Documents', 'Hum videos');
}

export class Job {
  constructor(dir) {
    this.dir = resolve(dir);
    this.reload();
  }
  static make(dir, meta) {
    mkdirSync(dir, { recursive: true });
    // the song and its words are in here: never into git
    writeFileSync(join(dir, '.gitignore'), '*\n');
    write(join(dir, 'job.json'), pretty({ v: 1, made: new Date().toISOString(), asked: {}, took: [], ...meta }));
    return new Job(dir);
  }
  /** the folder itself, or the song's folder around it */
  static open(dir) {
    if (!dir) throw new Sorry('Which job? Name its folder.');
    for (const d of [dir, join(dir, 'drawing'), join(videosHome(), dir, 'drawing')]) if (existsSync(join(d, 'job.json'))) return new Job(d);
    const home = videosHome();
    const there = existsSync(home) ? readdirSync(home).filter((d) => existsSync(join(home, d, 'drawing', 'job.json'))) : [];
    throw new Sorry(`There is no drawing job "${dir}", neither as a folder nor in ${home}.${there.length ? ` There are: ${there.join(', ')}.` : ''} Begin one with: start <audio file>`);
  }
  reload() {
    this.meta = read(this.at('job.json'));
    this.state = read(this.at('state.json'));
    this.kept = read(this.at('words/kept.json'));
  }
  at(...p) {
    return join(this.dir, ...p);
  }
  has(...p) {
    return existsSync(this.at(...p));
  }
  read(...p) {
    return read(this.at(...p));
  }
  write(name, data) {
    return write(this.at(name), typeof data === 'string' || Buffer.isBuffer(data) ? data : pretty(data));
  }
  remove(...p) {
    rmSync(this.at(...p), { force: true, recursive: true });
  }
  save() {
    this.write('job.json', this.meta);
    if (this.state) this.write('state.json', this.state);
    else this.remove('state.json');
  }
  get title() {
    return this.meta.title || basename(dirname(this.dir));
  }
}

/* ───────── one at a time ───────── */

const LOCK = join(CACHE, 'busy.json');
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
};
/** a browser one of us left behind when it was killed. (Its number may be somebody else's by now: only ours has our folder) */
function sweep(pid) {
  if (!pid || !alive(pid)) return;
  try {
    if (execFileSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' }).includes(join(CACHE, 'profile'))) process.kill(pid, 'SIGKILL');
  } catch {
    /* it is gone */
  }
}

/** one browser at a time on this computer, whoever asks: the next one waits its turn */
export async function turn(what, say) {
  mkdirSync(CACHE, { recursive: true });
  const mine = { pid: process.pid, what, since: Date.now() };
  let told = 0;
  for (;;) {
    try {
      writeFileSync(LOCK, JSON.stringify(mine), { flag: 'wx' });
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
    let other = null;
    try {
      other = JSON.parse(readFileSync(LOCK, 'utf8'));
    } catch {
      /* being written, or gone just now */
    }
    if (other && !alive(other.pid)) {
      sweep(other.chrome);
      rmSync(LOCK, { force: true });
      continue;
    }
    if (other && Date.now() - told > 60_000) {
      told = Date.now();
      say(`Waiting for "${other.what}" to finish (one browser at a time).`);
    }
    await new Promise((r) => setTimeout(r, 300 + Math.random() * 300));
  }
  return {
    chrome: (pid) => writeFileSync(LOCK, JSON.stringify({ ...mine, chrome: pid })),
    end: () => {
      try {
        if (JSON.parse(readFileSync(LOCK, 'utf8')).pid === process.pid) rmSync(LOCK, { force: true });
      } catch {
        /* already gone */
      }
    },
  };
}
