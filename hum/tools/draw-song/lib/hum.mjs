/** Hum, open on a job, for as long as something is done with it; and what a command says at its end. */
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openBridge } from './bridge.mjs';
import { openChrome } from './chrome.mjs';
import { clock, Sorry, turn, videosHome, write } from './files.mjs';
import { CACHE, findServer } from './server.mjs';
import { keepSlots, next } from './story.mjs';

export const ME = fileURLToPath(new URL('../draw.mjs', import.meta.url));
export const said = (...x) => console.log(...x);
export const list = (v) => String(v).split(',').map((x) => x.trim()).filter(Boolean);
/** seconds, or minutes and seconds */
export const number = (v, what) => {
  const n = String(v).includes(':') ? String(v).split(':').reduce((a, b) => a * 60 + Number(b), 0) : Number(v);
  if (v === undefined || v === '' || !Number.isFinite(n)) throw new Sorry(`${what}: "${v ?? ''}" is no number.`);
  return n;
};
/** the job as one would type it, for the commands that are suggested */
export const called = (job) => {
  const d = basename(job.dir) === 'drawing' ? dirname(job.dir) : job.dir;
  return `"${dirname(d) === videosHome() ? basename(d) : d}"`;
};
export function tellNext(job) {
  const n = next(job);
  said(`\nNEXT  ${n.say}${n.stop ? '  (ask the owner)' : ''}`);
  for (const c of n.run) said(`  draw ${c.replace('JOB', called(job))}`);
  said(`  (draw = node "${ME}")`);
}

/**
 * `go` gets the page, opened on the job. `keep`: what it leaves behind is put into the job's files. `state`: another
 * than the kept one, for this once.
 */
export async function withHum(what, job, go, { keep = false, show = false, block = [], state } = {}) {
  const at = await turn(what, said);
  let server, bridge, pg;
  const stop = () => process.exit(130);
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  process.once('exit', at.end);
  try {
    // (another command may have changed it while this one waited)
    if (state === undefined) job?.reload();
    server = await findServer(said);
    bridge = await openBridge();
    const lines = [];
    pg = await openChrome({ port: server.port, cache: CACHE, show, block, log: (l) => lines.push(l.slice(0, 2000)), onStart: at.chrome });
    const there = () => !!window.__hum?.painting;
    // (a server that has just begun may make the page load twice)
    if (!(await pg.go('/', there, 40)) && !(await pg.go('/', there, 60))) throw new Error(`Hum's page didn't open. ${lines.filter((l) => /^(ERROR|error)/.test(l)).slice(-2).join(' ')}`);
    const call = (file, fn, ...args) => pg.run(async (file, fn, args) => (await import(/* @vite-ignore */ `/tools/draw-song/page/${file}.js`))[fn](...args), file, fn, args);
    const hum = { call, url: bridge.url, pg };
    const s = state === undefined ? job?.state : state;
    try {
      if (job?.has('project.hum')) await call('job', 'openJob', { url: bridge.url(job.at('project.hum')), state: s ?? null, kept: job.kept, stills: s ? stillFiles(job, s).map(([k, path]) => [k, bridge.url(path)]) : [] });
      const out = await go(hum);
      if (keep) await putAway(job, hum);
      return out;
    } finally {
      if (job && lines.length) write(job.at('log.txt'), `${(job.has('log.txt') ? readFileSync(job.at('log.txt'), 'utf8') : '').slice(-200_000)}\n── ${new Date().toISOString()} ${what}\n${lines.join('\n')}\n`);
    }
  } finally {
    await pg?.close();
    bridge?.close();
    await server?.close();
    at.end();
    process.removeListener('SIGINT', stop);
    process.removeListener('SIGTERM', stop);
    process.removeListener('exit', at.end);
  }
}

export const stillFile = (what) => `pictures/${what.startsWith('p|') ? 'direction' : 'place'}-${what.slice(2)}.jpg`;
const stillFiles = (job, s) => [...s.pitches.map((p) => `p|${p.id}`), ...s.sets.map((x) => `s|${x.id}`)].map((k) => [k, job.at(stillFile(k))]).filter(([, path]) => existsSync(path));

/** the page's state into plain files */
export async function putAway(job, { call, url }) {
  const stills = Object.fromEntries((await call('job', 'stillsOf')).map((k) => [k, url(job.at(stillFile(k)))]));
  const got = await call('job', 'readBack', { hum: url(job.at('project.hum')), still: stills });
  const w = got.words;
  job.write('words/kept.json', w.kept);
  job.write('words/lines.json', w.lines);
  job.write('words/lines.txt', `${w.lines.map((l) => `${String(l.n).padStart(3)}  ${clock(l.t)}  ${l.text}`).join('\n')}\n`);
  Object.assign(job.meta, {
    title: got.song.title || got.song.name,
    artist: got.song.artist,
    song: got.song,
    words: { phase: w.phase, by: w.by, say: w.say, count: w.lines.length, timed: w.timed, roughly: w.roughly, from: w.from, verdict: w.verdict, ask: w.lines.filter((l) => l.ask).map((l) => l.n), gaps: w.gaps },
    ...(got.first ? { first: got.first, who: got.who, mendable: got.mendable } : {}),
  });
  if (got.music) job.write('words/music.json', got.music);
  if (got.state) keepSlots(got.state);
  job.state = got.state;
  job.kept = w.kept;
  job.save();
}
