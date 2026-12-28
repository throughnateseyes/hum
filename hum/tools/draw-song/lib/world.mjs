/**
 * A song as a small 3D world: the shots are code (world/shots.js in the job), the words are things that stand in them.
 *
 *   world/song.js    from Hum: every word with its time, the beat, the parts of the song    world/plan.md    the plan
 *   world/shots.js   the film                                                               world/stills/    pictures
 *   world/rough/, world/full/   the frames, kept, so that a film goes on where it stopped and only what changed is made again
 */
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openWorld } from '../world/shoot.mjs';
import { clock, Job, plural, Sorry, turn } from './files.mjs';
import { called, list, number, said } from './hum.mjs';

const HERE = fileURLToPath(new URL('../world/', import.meta.url));
const FPS = 24;
/** n: how many pictures make one; subs: at how many moments of it things are moved */
const HOW = {
  // (a shadow map under 1024 gives shadows with steps in them, which look like a coarse picture at any size)
  rough: { w: 1280, h: 720, n: 24, shadow: 1024, subs: 3, q: 0.92 },
  // (n 108 takes half as long again and is hardly to be told apart; at 54 soft lights begin to show a grid)
  full: { w: 2560, h: 1440, n: 72, shadow: 2048, subs: 12, q: 0.96 },
};
/** --size 1080, 1440 or 2160: how many lines the finished film has. It is drawn at that size, never blown up from the draft */
const SIZES = { 1080: 1920, 1440: 2560, 2160: 3840 };
/** changes when the light or the lens in main.js does: frames filmed before are then made again */
const LOOK = 2;
const how = (kind, o) => {
  if (kind !== 'full' || o.size === undefined) return HOW[kind];
  if (!SIZES[o.size]) throw new Sorry(`--size is ${Object.keys(SIZES).join(', ')}, not "${o.size}".`);
  return { ...HOW.full, w: SIZES[o.size], h: Number(o.size) };
};
const name = (f) => `${String(f).padStart(5, '0')}.jpg`;
const long = (s) => (s < 90 ? `${Math.round(s)} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`);
const next = (job, say, ...run) => said(`\nNEXT  ${say}${run.length ? `\n${run.map((c) => `  draw world ${called(job)} ${c}`).join('\n')}` : ''}`);

function ffmpeg(args) {
  try {
    execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
  } catch (e) {
    if (e.code === 'ENOENT') throw new Sorry('ffmpeg is not installed; it puts the pictures and the sound together. On a Mac with Homebrew: brew install ffmpeg');
    throw new Error(String(e.stderr || e.message).trim().split('\n').slice(-2).join(' '));
  }
}

function songFile(job) {
  const lines = job.read('words/lines.json') ?? [];
  const s = job.meta.song;
  if (!s) throw new Sorry('The song has not been heard yet: begin with  start <audio file>');
  const L = Object.fromEntries(lines.map((l) => [l.n, (l.words?.length ? l.words : [{ text: l.text, t: l.t, end: l.end }]).map((w) => [w.text.trim().toLowerCase().replace(/^["“(]+|[.,;:"”)…]+$/g, ''), +w.t.toFixed(3), +w.end.toFixed(3)]).filter((w) => w[0])]));
  return `// Written by \`draw world\` from what Hum heard. Don't change it here: \`draw words\` does, then \`draw world … song\`.
export const TITLE = ${JSON.stringify(job.title)}, DURATION = ${s.duration}, BPM = ${s.bpm}, BEAT = ${(60 / s.bpm).toFixed(4)};
export const SECTIONS = ${JSON.stringify(s.sections)};
export const LINES = ${JSON.stringify(L).replace(/\],"/g, '],\n"')};
${job.has('words/music.json') ? "export { MUSIC } from './music.js';\n" : ''}`;
}
/** song.js, and beside it what the music does (long, and only for hum-world/music to read) */
function writeSong(job) {
  if (job.has('words/music.json')) job.write('world/music.js', `// Every hit, note and loudness Hum heard. Not to be read: hum-world/music does.\nexport const MUSIC = ${JSON.stringify(job.read('words/music.json'))};\n`);
  job.write('world/song.js', songFile(job));
}

/** the first pictures: what there is, before anything is drawn */
function begin(job) {
  const dir = job.at('world');
  mkdirSync(dir, { recursive: true });
  writeSong(job);
  for (const f of ['shots.js', 'plan.md']) if (!job.has('world', f)) copyFileSync(join(HERE, 'start', f), join(dir, f));
  if (!job.has('world/plan.md') || readFileSync(job.at('world/plan.md'), 'utf8').includes('{{TIMES}}')) {
    const lines = job.read('words/lines.json') ?? [];
    const rows = lines.map((l) => `| ${l.n} | ${l.t.toFixed(2)} | ${l.end.toFixed(2)} | | | |`).join('\n');
    const parts = job.meta.song.sections.map((s) => `${s.label} ${s.start.toFixed(1)}–${s.end.toFixed(1)} (energy ${s.energy.toFixed(2)})`).join(', ');
    job.write('world/plan.md', readFileSync(join(HERE, 'start/plan.md'), 'utf8').replace('{{PARTS}}', parts).replace('{{TIMES}}', rows));
  }
  said(`The world of ${job.title} is begun in ${dir}\n  song.js   every word and its time, the beat (${job.meta.song.bpm} bpm)\n  plan.md   the lines and their times, to be filled in\n  shots.js  one shot, to be replaced`);
  next(job, 'Fill in plan.md, write the first shot, and look at it.', 'still');
}

/** all shots built once: which have changed, and what is wrong with them */
async function examine(w, only) {
  const shots = await w.pg.run(() => window.shots());
  const out = {};
  const seen = [], who = new Set();
  let posed = 0, stuck = 0, meant = 0;
  for (const [n] of shots) {
    if (only && !only.includes(n)) continue;
    out[n] = await w.pg.run((x) => window.examine(x), n);
    if (out[n].sign === 'broken') continue;
    const p = await w.pg.run((x) => window.poses(x), n);
    posed += p.n;
    for (const f of p.findings ?? []) seen.push({ shot: n, ...f });
    meant += p.meant?.length ?? 0;
    for (const x of p.who ?? []) who.add(x);
    for (const b of p.bad) {
      stuck += b.times;
      out[n].faults.unshift(`from ${b.from.toFixed(2)} to ${b.to.toFixed(2)} s (${plural(b.times, 'frame')}): ${b.m}`);
      out[n].stuck = true;
    }
  }
  said(`${plural(posed, 'frame')} moved into place${stuck ? `, ${stuck} of them can't be` : ', all of them can be filmed'}.`);
  return { shots, out, seen, meant, who: [...who], whole: await w.pg.run(() => window.whole()) };
}
function tellFaults({ out, whole, seen, meant, who }) {
  const n = Object.values(out).reduce((a, x) => a + x.faults.length, 0) + whole.length;
  for (const x of whole) said(`  the film: ${x}`);
  for (const [s, x] of Object.entries(out)) for (const f of x.faults) said(`  ${s}: ${f}`);
  said(n ? `${plural(n, 'thing')} to look at.` : 'Every line is written while it is sung, in the picture, large enough and in front.');
  // (measured, not seen: these warn, they don't stop the filming)
  const say = who.length ? `Measured: ${plural(who.length, 'person', 'people')}, their arms, hands and feet, what they carry, and the camera.` : 'Nobody in here says what they are made of, so only things and the camera were measured (references/selfcheck.md, "Your own figures").';
  said(`\n${say}${meant ? ` ${plural(meant, 'thing')} meant that way, left out.` : ''}`);
  for (const f of seen) said(`  ${f.shot}: ${f.say}.\n      Usually: ${f.mend}.`);
  said(seen.length ? `${plural(seen.length, 'place')} that ${seen.length === 1 ? 'looks' : 'look'} broken. Mend them, or say that they are meant with fine(). Then:  look` : 'Nothing goes through anything, hangs, jumps or freezes. What only eyes can tell:  look');
  return n + seen.length;
}
const broken = (e) => {
  const b = Object.entries(e.out).filter(([, x]) => x.sign === 'broken' || x.stuck);
  if (b.length) throw new Sorry(`${b.map(([n, x]) => `${n}: ${x.faults[0]}`).join('\n')}`);
};
const pickShots = (shots, v) => {
  const l = list(v), no = l.filter((n) => !shots.some((s) => s[0] === n));
  if (no.length) throw new Sorry(`There is no shot ${no.join(', ')}. There are: ${shots.map((s) => s[0]).join(', ')}`);
  return l;
};

async function still(job, o, w) {
  const dir = job.at('world/stills'), shots = await w.pg.run(() => window.shots());
  mkdirSync(dir, { recursive: true });
  const spread = (s, l) => l.map((k) => s[1] + (s[2] - s[1]) * k);
  const at = o.at ? list(o.at).map((t) => number(t, '--at')) : o.shot ? shots.filter((s) => pickShots(shots, o.shot).includes(s[0])).flatMap((s) => spread(s, [0.12, 0.5, 0.9])) : shots.flatMap((s) => spread(s, [0.8]));
  const set = o.big ? { ...how('full', o), subs: 6 } : HOW.rough, files = [];
  for (const t of at) {
    const r = await w.pg.run((x) => window.frame(x), { t, ...set }), f = join(dir, `${t.toFixed(2).padStart(6, '0')}${o.big ? ' big' : ''}.jpg`);
    writeFileSync(f, Buffer.from(r.url.split(',')[1], 'base64'));
    files.push(f);
  }
  const of = (t) => shots.find((s) => t >= s[1] - 0.001 && t < s[2])?.[0] ?? shots.at(-1)[0];
  if (files.length > 1) said(`${sheet(files, join(dir, 'sheet.jpg'))}\n  left to right, row by row: ${at.map((t) => `${of(t)} ${t.toFixed(1)}`).join(', ')}`);
  else said(files[0]);
}

/** pictures side by side, no larger than is needed to judge them */
function sheet(files, to, cols = files.length <= 4 ? 2 : files.length <= 12 ? 3 : 4) {
  const l = `${to}.txt`;
  writeFileSync(l, files.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join('\n'));
  ffmpeg(['-f', 'concat', '-safe', '0', '-i', l, '-vf', `scale=${Math.floor(1600 / cols / 2) * 2}:-2,tile=${cols}x${Math.ceil(files.length / cols)}:padding=4`, '-frames:v', '1', '-q:v', '3', to]);
  rmSync(l);
  return to;
}

/** what a fresh pair of eyes needs: small close pictures that follow every hand and face where it matters, and what to ask of each */
const PER = 6;
async function look(job, o, w) {
  const dir = job.at('world/look'), shots = await w.pg.run(() => window.shots()), only = o.shot && pickShots(shots, o.shot), found = [], faces = [], most = o.rows ? number(o.rows, '--rows') : 36;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const [n] of shots) {
    if (only && !only.includes(n)) continue;
    const p = await w.pg.run((x) => window.poses(x), n);
    for (const b of p.bad) said(`  ${n}: from ${b.from.toFixed(2)} s: ${b.m}`);
    (p.moments?.rows ?? []).slice(0, only ? 10 : 3).forEach((r, i) => found.push({ ...r, shot: n, nth: i }));
    faces.push(...(p.moments?.faces ?? []));
  }
  // the best row of every shot first, then the rest; and then in the order of the film
  const at = (r) => shots.findIndex((s) => s[0] === r.shot), rows = found.sort((a, b) => (b.heavy >= 9) - (a.heavy >= 9) || a.nth - b.nth || b.heavy - a.heavy).slice(0, most).sort((a, b) => at(a) - at(b) || a.at[0] - b.at[0]);
  for (let i = 0; i < faces.length; i += PER) rows.push({ title: 'faces', on: '', at: faces.slice(i, i + PER), ask: 'Do the eyes look at something, is anything over or through the face, hair or hat?' });
  if (!rows.length) return said('There is nobody to be seen from near in here. `still` shows the shots.');
  const text = [], files = [];
  for (let i = 0, k = 1; i < rows.length; i += PER, k++) {
    const part = rows.slice(i, i + PER), f = join(dir, `sheet-${k}.jpg`);
    writeFileSync(f, Buffer.from((await w.pg.run((r) => window.sheet(r), part)).split(',')[1], 'base64'));
    files.push(f);
    text.push(`sheet-${k}.jpg`, ...part.map((r, j) => `  row ${j + 1}: ${r.title}${r.title === 'faces' ? '' : ` (${r.at[0].toFixed(2)}–${r.at.at(-1).toFixed(2)} s)`}\n     ${r.ask}`), '');
  }
  writeFileSync(join(dir, 'look.txt'), `Each row follows one hand, arm, thing or face through a moment, left to right. On every picture: the shot and the second.\nThe pictures are what the film's own camera sees, from nearer; grain and hard shadows come from the haste, not from the film.\n\n${text.join('\n')}`);
  said(`${files.join('\n')}\n${join(dir, 'look.txt')}  (what to ask of each row)`);
  next(job, 'Give the sheets, look.txt and the reviewer\'s brief in references/selfcheck.md to a fresh pair of eyes, and nothing else. Mend what they name.', 'check');
}

/** frames in several lanes side by side; what is there already stays */
async function lanes(job, kind, frames, n, set) {
  const dir = job.at('world', kind), left = frames.filter((f) => !existsSync(join(dir, name(f))));
  if (!left.length) return;
  const k = Math.max(1, Math.min(n, Math.ceil(left.length / 24))), size = Math.ceil(left.length / k), t0 = Date.now();
  let done = 0, told = 0;
  const plain = [];
  if (process.platform === 'darwin') {
    spawn('caffeinate', ['-i', '-w', String(process.pid)], { stdio: 'ignore' }).on('error', () => {}).unref();
    try {
      if (execFileSync('pmset', ['-g', 'batt'], { encoding: 'utf8' }).includes('Battery Power')) said('This computer runs on its battery: plug it in for a long film.');
    } catch { /* no battery */ }
  }
  const kids = [];
  const stop = () => kids.forEach((c) => c.kill());
  process.once('exit', stop);
  // (ended to stop, this must take its helpers along: they would go on filming by themselves)
  const ended = () => process.exit(1);
  for (const g of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(g, ended);
  await Promise.all(Array.from({ length: k }, (_, i) => new Promise((ok, no) => {
    const part = left.slice(i * size, (i + 1) * size);
    if (!part.length) return ok();
    const c = spawn(process.execPath, [join(HERE, 'shoot.mjs'), JSON.stringify({ dir: job.at('world'), out: dir, frames: part, fps: FPS, lane: 'abcdef'[i], ...set })], { stdio: ['ignore', 'pipe', 'pipe'] });
    kids.push(c);
    let err = '';
    c.stderr.on('data', (d) => (err += d));
    c.stdout.on('data', (d) => {
      done += String(d).split('\n').length - 1;
      for (const [, f] of String(d).matchAll(/(\d+) plain/g)) plain.push(Number(f));
      const gone = (Date.now() - t0) / 1000;
      if (done >= 20 && gone - told > (told ? 300 : 20)) {
        told = gone;
        said(`  ${done} of ${left.length} pictures; about ${long(((left.length - done) * gone) / done)} left`);
      }
    });
    c.on('exit', (code) => (code ? no(new Error(`Filming stopped (what is done is kept; the same command goes on). ${err.trim().split('\n').slice(-3).join(' ').slice(0, 600)}`)) : ok()));
  })));
  process.off('exit', stop);
  for (const g of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.off(g, ended);
  said(`  ${plural(left.length, 'picture')} in ${long((Date.now() - t0) / 1000)}`);
  if (plain.length) {
    plain.sort((a, b) => a - b);
    said(`  ${plural(plain.length, 'picture')} black all over, drawn twice to be certain: ${plain.filter((f, i) => f !== plain[i - 1] + 1).map((f) => `from ${clock(f / FPS)}`).join(', ')}. If that isn't meant, look at the shot's light.`);
  }
}

function join_(job, kind, from, to, small) {
  const dir = job.at('world', kind), a = Math.round(from * FPS), len = to - from, sound = job.meta.file;
  if (!existsSync(sound)) throw new Sorry(`The song's file is no longer at ${sound}. Put it back, or name it in job.json ("file").`);
  mkdirSync(job.at('films'), { recursive: true });
  const part = from > 0.01 || to < job.meta.song.duration - 0.1 ? ` ${clock(from).replace(':', '.')}-${clock(to).replace(':', '.')}` : '';
  const out = job.at('films', `world ${kind}${part}${small ? ' (small)' : ''}.mp4`);
  // (small: under 29 MB whatever its length, so that it can be sent; two passes, so that the quiet shots leave room for the busy ones)
  const kbit = Math.min(3500, Math.floor((28 * 8192) / len) - 140), log = join(job.at('films'), '.pass');
  const film = (...more) => ffmpeg(['-framerate', String(FPS), '-start_number', String(a), '-i', join(dir, '%05d.jpg'), '-ss', from.toFixed(3), '-t', len.toFixed(3), '-i', sound, '-map', '0:v', '-map', '1:a', '-t', len.toFixed(3),
    // (the pictures are full-range; said here, or players show the colours a little off)
    '-vf', `scale=${!small ? 'iw' : kbit > 800 ? 1280 : 960}:-2:out_color_matrix=bt709:out_range=tv`, '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    ...(small ? ['-b:v', `${kbit}k`, '-maxrate', `${Math.round(kbit * 1.3)}k`, '-bufsize', `${kbit * 2}k`, '-preset', 'slow', '-passlogfile', log] : ['-crf', '17', '-preset', 'medium']),
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', small ? '128k' : '256k', '-movflags', '+faststart', ...more]);
  if (small) {
    film('-pass', '1', '-f', 'null', '-');
    film('-pass', '2', out);
    for (const f of ['-0.log', '-0.log.mbtree']) rmSync(log + f, { force: true });
  } else film(out);
  said(`${out}  (${(statSync(out).size / 1048576).toFixed(0)} MB, ${long(len)})`);
  return out;
}

async function shoot(job, kind, o, w, close) {
  const dir = job.at('world', kind), set = how(kind, o), as = `${set.w} ${LOOK}`, e = await examine(w);
  broken(e);
  tellFaults(e);
  await close();
  mkdirSync(dir, { recursive: true });
  const old = job.read('world', kind, 'made.json') ?? {}, again = o.shot ? pickShots(e.shots, o.shot) : [], span = ([, a, b]) => [Math.round(a * FPS), Math.round(b * FPS)];
  const changed = e.shots.filter((s) => old[s[0]]?.sign !== e.out[s[0]].sign || String(old[s[0]]?.at) !== String(span(s)) || old[s[0]]?.as !== as || again.includes(s[0]) || o.again);
  for (const s of changed) for (let [f, z] = span(s); f < z; f++) rmSync(join(dir, name(f)), { force: true });
  job.write(`world/${kind}/made.json`, Object.fromEntries(e.shots.map((s) => [s[0], { sign: e.out[s[0]].sign, at: span(s), as }])));
  const end = job.meta.song.duration, from = o.from ? number(o.from, '--from') : 0, to = Math.min(end, o.to ? number(o.to, '--to') : end);
  const frames = Array.from({ length: Math.max(1, Math.round(to * FPS) - Math.round(from * FPS)) }, (_, i) => Math.round(from * FPS) + i);
  if (Object.keys(old).length) said(changed.length ? `To be filmed again: ${changed.map((s) => s[0]).join(', ')}` : 'No shot has changed.');
  await lanes(job, kind, frames, Number(o.lanes ?? (kind === 'full' ? 2 : 3)), set);
  if (kind === 'full') join_(job, kind, from, to, false);
  join_(job, kind, from, to, true);
  if (kind === 'rough') {
    const every = Math.max(1, (to - from) / 40), l = [];
    for (let t = from + every / 2; t < to; t += every) l.push(join(dir, name(Math.round(t * FPS))));
    said(`This is the draft, ${set.w}x${set.h} and simpler light. The finished film is drawn anew at ${HOW.full.w}x${HOW.full.h}: show one picture of it beside the draft (still --at S --big).`);
    said(`${sheet(l.filter(existsSync), job.at('world/stills/film.jpg'), 5)}  (a picture every ${every.toFixed(1)} s)`);
    next(job, 'Look at film.jpg, mend what is wrong, then show the film with its sound. (ask the owner)', 'rough', 'full');
  } else next(job, 'Look at a few frames at full size, then hand it over.');
}

export async function world([dir, what = 'new'], o) {
  const job = Job.open(dir);
  if (what === 'new') return begin(job);
  if (!job.has('world/shots.js')) throw new Sorry(`There is no world for this song yet. Begin with: world ${called(job)} new`);
  if (what === 'song') return void (writeSong(job), said('song.js has the words as they are now.'));
  if (!['still', 'check', 'look', 'rough', 'full'].includes(what)) throw new Sorry(`world JOB what? There are: new, song, still, check, look, rough, full. Not "${what}".`);
  const at = await turn(`world ${what}`, said);
  process.once('exit', at.end);
  let w, open = false;
  const close = async () => { if (open) { open = false; await w.close(); } };
  try {
    w = await openWorld(job.at('world'), { lane: 'look', onStart: at.chrome });
    open = true;
    if (what === 'still') await still(job, o, w);
    else if (what === 'look') await look(job, o, w);
    else if (what === 'check') tellFaults(await examine(w, o.shot && pickShots(await w.pg.run(() => window.shots()), o.shot)));
    else await shoot(job, what, o, w, close);
  } finally {
    await close();
    at.end();
  }
}
