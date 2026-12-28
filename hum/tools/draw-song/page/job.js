/**
 * What the tool does inside Hum's own page (it is loaded there from the dev server, like any of Hum's files). Hum
 * itself hears the song, checks the answers, paints and films; this only hands things in and out.
 */
const src = (path) => import(/* @vite-ignore */ `/src/${path}`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const hum = () => window.__hum;
const studio = () => hum().useStudio.getState();

export const get = async (url) => (await fetch(url)).blob();
export async function put(url, blob) {
  const r = await fetch(url, { method: 'POST', body: blob.slice(0, blob.size, 'text/plain') });
  if (!r.ok) throw new Error('A file could not be handed over.');
}
const base64 = (b) => fetch(`data:image/jpeg;base64,${b}`).then((r) => r.blob());

async function until(ok, seconds, what) {
  const till = Date.now() + seconds * 1000;
  while (!(await ok())) {
    if (Date.now() > till) throw new Error(`${what} took longer than ${seconds} seconds.`);
    await wait(100);
  }
}
const quiet = () => {
  const s = studio();
  return s.analysis?.sections.length && !s.analyzing && !s.startup && !s.planning && !s.making && s.lyricsStatus !== 'searching' && !s.lyricsSync;
};

/* ───────── in ───────── */

/** a new song: heard and taken apart, its words found. (`text`: words that were given; nothing is looked up then) */
export async function startSong({ url, file, title, artist, text }) {
  const { readTags } = await src('audio/tags.ts');
  const blob = new File([await get(url)], file);
  const bare = file.replace(/\.[^.]+$/, '');
  const tags = title && artist ? {} : await readTags(blob).catch(() => ({}));
  const { nameInFile } = await src('state/songName.ts');
  const said = nameInFile(bare);
  const name = { title: title || tags.title || said.title, artist: artist || tags.artist || said.artist };
  studio().set({ lyricsAutoSync: false });
  await hum().tracks.loadTrack(blob, { name: [name.artist, name.title].filter(Boolean).join(' - ') || bare, source: 'file' }, { autoTheme: false });
  hum().engine.pause();
  const { analysis } = studio();
  if (!analysis) throw new Error('This file could not be read as a song.');
  if (!analysis.sections.length) throw new Error('No parts were found in it: is it a whole song?');
  studio().set({ songName: name });
  await until(quiet, 60, 'Looking the words up');
  if (text) await giveWords(text);
  return { ...name, duration: analysis.duration, bpm: Math.round(analysis.bpm), parts: analysis.sections.length };
}

/** the words as a file has them, timed ([mm:ss.xx]) or not */
export async function giveWords(text) {
  const { lyricsFrom } = await src('audio/hear.ts');
  const l = lyricsFrom(text, studio().analysis.duration);
  studio().set({ lyrics: l, lyricsStatus: l.synced ? 'found' : 'plain', lyricsNote: '' });
}

/**
 * A job as it was left: its state goes where Hum keeps drawings, then its project is opened. The project's own copy of
 * the drawing is left out when there is a state: that one counts.
 */
export async function openJob({ url, state, kept, stills }) {
  if (kept) localStorage.setItem('hum.words', JSON.stringify(kept));
  studio().set({ lyricsAutoSync: false });
  let file = await get(url);
  if (state) {
    const K = await src('painted/keep.ts');
    await K.keep(state);
    for (const [what, at] of stills ?? []) await K.keepStill(state.id, what, await get(at));
    const { zip, unzip } = await src('project/zip.ts');
    const { paintedPlan } = await src('painted/looks.ts');
    const all = await unzip(file);
    const p = JSON.parse(await all.get('project.json').text());
    p.painted = null;
    // (a video of places that are no more)
    if (!state.board && paintedPlan(p.video?.plan)) Object.assign(p.video, { plan: null, planOn: false });
    all.set('project.json', new Blob([JSON.stringify(p)]));
    file = await zip([...all].map(([path, blob]) => ({ path, blob })));
  }
  if (!(await hum().project.openFile(file))) throw new Error('This project could not be opened.');
  hum().engine.pause();
  await until(quiet, 60, 'Opening the song');
}

/* ───────── out ───────── */

async function words() {
  const W = await src('state/words.ts');
  const w = W.useWords.getState();
  const l = studio().lyrics;
  const ready = W.wordsReady();
  const left = W.placesLeft();
  return {
    phase: ready ? 'ready' : w.phase,
    by: ready?.by ?? null,
    say: w.check?.say ?? w.trouble,
    verdict: w.check?.verdict ?? null,
    from: l?.source ?? null,
    timed: !!l?.synced,
    /** why single words are only timed roughly, or null */
    roughly: W.timedRoughly(),
    lines: (l?.lines ?? []).map((x, i) => ({ n: i + 1, t: x.t, end: x.end, text: x.text, words: x.words?.map((y) => ({ t: y.t, end: y.end, text: y.text })), ...(w.check?.lines[i] ?? {}), ask: left.some((p) => p.line === i) })),
    gaps: ready ? [] : (w.check?.extra ?? []).map((g, i) => ({ n: i + 1, ...g })).filter((g) => !w.heardGaps.includes(g.t)),
    kept: JSON.parse(localStorage.getItem('hum.words') ?? '{}'),
  };
}

/** what a world can be moved by: the exact tempo, every hit and note, how loud, the drops. Times in seconds, the rest 0 … 99 */
function musicOf(a) {
  const c = (l) => l.map((t) => +t.toFixed(3)), n = (l) => (l ?? []).map((q) => [+q.t.toFixed(3), +q.end.toFixed(3), q.midi, Math.round(q.v * 99)]), step = 0.2;
  const thin = (l) => Array.from({ length: Math.ceil(a.duration / step) + 1 }, (_, i) => { const f = Math.max(1, (step / a.duration) * l.length), m = (i * step * l.length) / a.duration; let s = 0, k = 0; for (let j = Math.max(0, Math.round(m - f / 2)); j <= Math.min(l.length - 1, Math.round(m + f / 2)); j++) { s += l[j]; k++; } return k ? Math.round((s / k) * 99) : 0; });
  const L = a.layers;
  return { bpm: a.bpm, step, energy: thin(a.energyCurve), low: thin(a.lowCurve), mid: thin(a.midCurve), high: thin(a.highCurve), kick: c(L?.kick ?? []), snare: c(L?.snare ?? []), hat: c(L?.hat ?? []), bass: n(L?.bass), lead: n(L?.lead), drops: (a.dropInfo ?? a.drops.map((t) => ({ t, strength: 1 }))).map((d) => [+d.t.toFixed(3), +d.strength.toFixed(2)]), chords: (a.harmony?.chords ?? []).map((q) => [+q.t.toFixed(3), q.name]), kind: a.character?.genre ?? '', mood: a.character?.mood ?? '' };
}

/** everything that is to be kept of it. `hum`: where the project file goes */
export async function readBack({ hum: to, still }) {
  // (Hum puts small changes away a moment after they were made)
  await wait(900);
  const K = await src('painted/keep.ts');
  const { originalOf, songKey } = await src('state/planCache.ts');
  const s = studio();
  const a = originalOf(s.analysis);
  const state = await K.recall(songKey(s.track.name, a));
  const out = { state, words: await words() };
  if (state) for (const [what, b] of await K.recallStills(state.id)) if (still[what]) await put(still[what], b);
  if (state?.board) {
    const D = await src('painted/draw.ts');
    const { biggest } = await src('painted/sung.ts');
    out.first = biggest(state.board, state.brief?.lines, a);
    out.who = Object.fromEntries(state.board.sets.map((x) => [x.id, D.inPlace(state.board, x.id)]));
    out.mendable = D.mendable(state.roughLeft).length;
  }
  const { collect } = await src('project/format.ts');
  const { zip } = await src('project/zip.ts');
  const p = hum().project.useProject.getState();
  const c = await collect(s, p.id, p.name || s.track.name, hum().tracks.songFile());
  const files = [{ path: 'project.json', blob: new Blob([JSON.stringify(c.file, null, 1)]) }];
  for (const m of c.media) {
    const blob = await m.make();
    if (!blob) throw new Error(`${m.path} could not be read, so the project isn’t whole.`);
    files.push({ path: m.path, blob });
  }
  await put(to, await zip(files));
  out.song = { name: s.track.name, title: s.songName?.title ?? '', artist: s.songName?.artist ?? '', duration: a.duration, bpm: Math.round(a.bpm), sections: a.sections.map((x) => ({ start: x.start, end: x.end, energy: x.energy, label: x.label ?? '' })) };
  out.music = musicOf(a);
  return out;
}
/** where a still may go is only known once it is known which there are */
export async function stillsOf() {
  const { originalOf, songKey } = await src('state/planCache.ts');
  const K = await src('painted/keep.ts');
  const s = studio();
  await wait(700);
  const state = await K.recall(songKey(s.track.name, originalOf(s.analysis)));
  return state ? [...(await K.recallStills(state.id)).keys()] : [];
}

/* ───────── the words ───────── */

/** listen, and lock what is certain. `again`: also where it was certain before (never where a person said so) */
export async function checkWords(again = false) {
  const W = await src('state/words.ts');
  if (again && W.wordsReady()?.by === 'auto') return W.checkWords();
  await W.readyWords(undefined, { ask: false });
}

/** what somebody who listened said: [{ line, by }] (seconds the line is moved, 0: it is right), { line, word, text }, { gap }, 'all' */
export async function setWords(said) {
  const W = await src('state/words.ts');
  const notes = [];
  for (const x of said) {
    const { lines } = studio().lyrics;
    if (x === 'all') {
      W.lockWords('person');
      continue;
    }
    if (x.gap !== undefined) {
      const g = W.useWords.getState().check?.extra[x.gap - 1];
      if (g) W.fillGap(g, '');
      else notes.push(`There is no gap ${x.gap}.`);
      continue;
    }
    const l = lines[x.line - 1];
    if (!l) {
      notes.push(`There is no line ${x.line}: there are ${lines.length}.`);
      continue;
    }
    if (x.word) W.sayWord(x.line - 1, x.word - 1, x.text);
    if (x.by) W.setWord(x.line - 1, 0, (l.words?.[0]?.t ?? l.t) + x.by);
    if (x.by !== undefined) W.soundsRight(x.line - 1, x.by);
  }
  return notes;
}
export async function editWords(text) {
  hum().tracks.editLyrics(text);
  await wait(200);
  await until(quiet, 400, 'Timing the new words');
  await checkWords();
}
export async function openSheet() {
  await (await src('state/words.ts')).openWordCheck();
}
/** for looking in now and then while somebody listens */
export async function heardSoFar() {
  const w = await words();
  return { ready: w.phase === 'ready', open: document.getElementById('root').hasAttribute('inert'), lyrics: studio().lyrics, kept: w.kept, left: w.lines.filter((l) => l.ask).length + w.gaps.length };
}
export function bringWords({ lyrics, kept }) {
  localStorage.setItem('hum.words', JSON.stringify(kept));
  studio().set({ lyrics, lyricsStatus: 'found' });
}

/* ───────── the drawing ───────── */

/**
 * A change of place waits for the line that is being sung over it, or comes just before that line when most of it
 * is still to come: once, before the places are laid out. Where there is a beat in the gap it is on the beat.
 * What was moved, as [part, from, to], or null when nothing had to be.
 */
export async function waitForLines() {
  const { originalOf, songKey } = await src('state/planCache.ts');
  const K = await src('painted/keep.ts');
  const s = studio();
  const a = originalOf(s.analysis);
  if (!s.lyrics?.synced) return null;
  const lines = s.lyrics.lines.filter((l) => l.text.trim()).map((l) => ({ t: l.t, end: Math.max(l.t, l.words?.at(-1)?.end ?? l.end) }));
  const beats = (a.beats ?? []).map((b) => (typeof b === 'number' ? b : b.t));
  const moved = [];
  const starts = a.sections.map((x) => x.start);
  for (let i = 1; i < starts.length; i++) {
    const b = starts[i];
    const over = lines.filter((l) => l.t + 0.05 < b && l.end + 0.1 > b);
    if (!over.length) continue;
    const l = over.at(-1);
    const early = b - l.t < (l.end - l.t) / 2;
    const before = Math.max(0, ...lines.filter((x) => x.t < l.t - 0.01).map((x) => x.end));
    const after = Math.min(a.duration, ...lines.filter((x) => x.t > l.t + 0.01).map((x) => x.t));
    const [lo, hi] = early ? [before + 0.05, l.t - 0.08] : [l.end + 0.1, after - 0.08];
    // (lines that run into each other: nowhere to go)
    if (hi < lo) continue;
    const near = early ? hi : lo;
    const on = beats.filter((t) => t >= lo && t <= hi).sort((x, y) => Math.abs(x - near) - Math.abs(y - near))[0];
    const to = Math.round((on !== undefined && Math.abs(on - near) < 0.5 ? on : near) * 1000) / 1000;
    if (Math.abs(to - b) > 3 || to < starts[i - 1] + 2 || to > (starts[i + 1] ?? a.sections.at(-1).end) - 2) continue;
    starts[i] = to;
    moved.push([i + 1, b, to]);
  }
  if (!moved.length) return null;
  const sections = a.sections.map((x, i) => ({ ...x, start: starts[i], end: starts[i + 1] ?? x.end }));
  const now = { ...a, sections };
  const state = await K.recall(songKey(s.track.name, a));
  if (state) await K.keep({ ...state, key: songKey(s.track.name, now), starts: starts.map((t) => Math.round(t * 100) / 100) });
  studio().set({ analysis: now });
  await wait(1200);
  return moved;
}

/** what Hum's own page would send for a step */
export async function asked(step, id) {
  if (step !== 'paintReview') return hum().painting.asked(step, id);
  // a finished place that is to be changed: what drawing it anew is told, the drawing itself, and how it looks now
  const body = await hum().painting.asked('paintSet', id);
  if (typeof body === 'string') return body;
  const { set, sheet, notes } = await sheetFor(id);
  if (!set) return `"${id}" isn't drawn yet.`;
  const { now: _now, note, ...rest } = body;
  return { ...rest, now: set, asked: note, round: 1, said: [], numbers: notes, sheet };
}
async function desk() {
  const at = await (await src('painted/make.ts')).byHand();
  if (typeof at === 'string') throw new Error(at);
  return at.desk;
}
async function sheetFor(id) {
  const d = await desk();
  const D = await src('painted/draw.ts');
  const s = d.job.sets.find((x) => x.id === id);
  if (!s?.set) return {};
  const seen = await D.sheetOf(d, s.set);
  D.closeRoom();
  return seen.ok ? { set: s.set, sheet: seen.sheet, notes: [seen.notes, s.left?.length ? `Lines that can't be read well enough:\n${D.sayAll(s.left)}` : ''].filter(Boolean).join('\n') } : { set: s.set, sheet: '', notes: seen.errors };
}

/** an answer goes in. `all`: every direction there is so far, by number */
export async function take({ step, id, answer, all, sheet }) {
  const P = hum().painting;
  const got =
    step === 'paintResearch' ? await P.givenBrief(answer)
    : step === 'paintPitch' ? await P.givenPitches(all)
    : step === 'paintBoard' ? await P.givenBoard(answer)
    : step === 'paintRough' ? await P.givenRough(answer)
    : step === 'paintCast' ? await P.givenCast(id, answer)
    : await P.givenSet(id, answer);
  const D = await src('painted/draw.ts');
  if (got.sheet) await put(sheet, await base64(got.sheet));
  const ready = P.usePainting.getState().pitches.filter((p) => p.state === 'ready').map((p) => p.id);
  return { ok: got.ok, say: got.say, faults: got.faults, bad: D.broken(got.faults), notes: got.notes ?? '', ready };
}

/* ───────── films ───────── */

export async function film({ to, start, end, w, h, fps, small }) {
  const P = hum().painting;
  if (!P.usePainting.getState().hasVideo) throw new Error('There is nothing to film yet.');
  if (!P.usePainting.getState().playing) {
    P.playPainted();
    await until(() => P.usePainting.getState().playing, 60, 'Putting the video on');
  }
  await until(quiet, 60, 'Getting ready');
  hum().engine.pause();
  const { VideoEncoder: V, AudioEncoder: A } = window;
  const [vc, ac] = [V.prototype.configure, A.prototype.configure];
  if (small) {
    // the same export, written smaller
    V.prototype.configure = function (c) { return vc.call(this, { ...c, bitrate: small.video }); };
    A.prototype.configure = function (c) { return ac.call(this, { ...c, bitrate: small.audio }); };
  }
  try {
    const id = w > h ? '16:9' : w < h ? '9:16' : '1:1';
    const r = await hum().renderVideos({ start, end, sizes: [{ id, w, h, hint: '' }], fps, keep: true });
    const f = r.files[0];
    if (!f) throw new Error(r.failure || 'No video came out.');
    if (r.live) throw new Error('This Chrome can’t write video by itself.');
    await put(to, f.blob);
    return { bytes: f.blob.size, seconds: end - start };
  } finally {
    V.prototype.configure = vc;
    A.prototype.configure = ac;
  }
}
export const filmed = () => studio().clip?.frac ?? null;
