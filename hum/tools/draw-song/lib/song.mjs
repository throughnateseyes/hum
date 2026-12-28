/** The song and its words: start, status, words, listen. */
import { existsSync, readFileSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import { clock, Job, plural, safe, Sorry, videosHome } from './files.mjs';
import { called, list, number, putAway, said, tellNext, withHum } from './hum.mjs';
import { standing } from './story.mjs';

const WHY = { early: 'its words light up before they are sung', late: 'its words light up after they are sung', elsewhere: 'it seems to be sung somewhere else', words: 'other words were heard here', unheard: 'nothing clear was heard here', guessed: 'not heard, so its time is a guess', after: 'it comes after the song has ended' };
const row = (l) => `  ${String(l.n).padStart(4)}  ${clock(l.t)}.${Math.floor((l.t % 1) * 10)}  ${l.sure === undefined ? '   ?' : `${String(Math.round(l.sure * 100)).padStart(3)}%`}${typeof l.off === 'number' && Math.abs(l.off) >= 0.1 ? `  may be ${Math.abs(l.off).toFixed(1)} s ${l.off > 0 ? 'early' : 'late'}` : ''}${l.why ? `  ${WHY[l.why] ?? l.why}` : ''}`;

export function tellWords(job, every = false) {
  const w = job.meta.words;
  if (!w?.count) return said('Words: none.');
  const lines = job.read('words/lines.json');
  const n = w.ask.length + w.gaps.length;
  said(`Words: ${plural(w.count, 'line')}${w.phase === 'ready' ? `, checked and locked (${w.by === 'person' ? 'by an ear' : 'by listening'})` : n ? `, ${n} to be heard by somebody` : `, not settled yet${w.say ? ` (${w.say})` : ''}`}. Their text: ${job.at('words/lines.txt')}`);
  // (a job from before Hum could hear letters doesn't say anything about it)
  const old = w.roughly === undefined && w.by === 'auto' && job.has('words', 'kept.json') && Object.values(job.read('words/kept.json')).some((k) => k.made && !k.check?.timing);
  const roughly = old ? { say: 'These words were timed before Hum could hear single letters, so some can be half a second off or more. To have them timed exactly:', before: true } : w.roughly;
  if (roughly) said(`  ${roughly.say}${roughly.before ? `  words ${called(job)} check` : ''}`);
  if (w.verdict === 'wrong') said('  WRONG WORDS, Hum thinks: they are for another song or another version. Give others:  words JOB --text <file>');
  const show = every ? lines : lines.filter((l) => l.ask);
  if (show.length) said(`  line  time    sure\n${show.map(row).join('\n')}`);
  for (const g of w.gaps) said(`  gap ${g.n}: singing at ${clock(g.t)} to ${clock(g.end)} that no line is for`);
}

export async function start([file], o) {
  if (!file || !existsSync(file)) throw new Sorry(file ? `There is no file ${file}.` : 'Start with which song? Name its file.');
  const text = o.lyrics ? readFileSync(o.lyrics, 'utf8') : '';
  const old = extname(file).toLowerCase() === '.hum';
  // (its folder is named after the song, which is known once the file has been read)
  const dir = (name) => {
    const d = o.job ? resolve(o.job) : join(videosHome(), safe(name), 'drawing');
    if (existsSync(join(d, 'job.json')) && !o.again) throw new Sorry(`There is a job for this song already. Go on with it:  status "${d}"\nOr give --job another folder, or --again to begin anew (what is in it is lost).`);
    return d;
  };
  if (o.job) dir('');
  let job = null;
  await withHum(
    'start',
    null,
    async (hum) => {
      let song;
      if (old) {
        await hum.call('job', 'openJob', { url: hum.url(resolve(file)) });
        song = { title: basename(file).replace(/\.hum$/i, ''), artist: '' };
        if (text) await hum.call('job', 'giveWords', text);
      } else song = await hum.call('job', 'startSong', { url: hum.url(resolve(file)), file: basename(file), title: o.title ?? '', artist: o.artist ?? '', text });
      const d = dir(song.title);
      const fresh = Job.make(d, { file: resolve(file), title: song.title, artist: song.artist });
      if (o.again) for (const x of ['state.json', 'words', 'asks', 'answers', 'pictures', 'faults', 'films', 'earlier']) fresh.remove(x);
      fresh.reload();
      await putAway(fresh, hum);
      job = fresh;
      const w = job.meta.words;
      if (w.phase !== 'ready' && !job.state?.brief) {
        said('Listening to the words (a minute or so; the very first time two models are fetched as well, 95 and 197 MB) …');
        await hum.call('job', 'checkWords');
        await putAway(job, hum);
      }
    },
    { block: text ? ['lrclib.net'] : [] },
  );
  // (a project that was saved on the way says of a cast that isn't drawn yet that it is to do without)
  if (job.state && !job.state.finished) {
    job.state.without = [];
    job.save();
  }
  const { song } = job.meta;
  said(`“${job.title}”${job.meta.artist ? ` by ${job.meta.artist}` : ''}, ${clock(song.duration)}, ${song.bpm} beats a minute, ${song.sections.length} parts.`);
  said(`Its job folder: ${job.dir}`);
  tellWords(job);
  if (job.state) said('It has a drawing already: that is taken up where it was.');
  tellNext(job);
}

export async function status([dir]) {
  const job = Job.open(dir);
  const { s, ready, castLeft, placesLeft, first } = standing(job);
  const hard = (left) => (left?.length ? plural(new Set(left.map((l) => l.line)).size, 'line') : '');
  said(`“${job.title}”${job.meta.artist ? ` by ${job.meta.artist}` : ''}   ${job.dir}`);
  tellWords(job);
  if (s?.brief) said(`Brief: in${s.brief.researched ? ', looked up' : ', read from the words and the sound only'}.`);
  if (ready.length) said(`Directions: ${s.pitches.filter((p) => p.pitch).map((p) => `${p.id} “${p.pitch.name}”${p.id === s.chosen ? ' (picked)' : ''}`).join(', ')}.`);
  if (s?.board) said(`Board: ${plural(s.board.sets.length, 'place')}, ${plural(s.board.words?.length ?? 0, 'line')} given a surface.`);
  if (s?.rough?.length) said(`Rough cut: ${s.roughOk ? 'agreed' : 'on, no yes yet'}${hard(s.roughLeft) ? `; ${hard(s.roughLeft)} not easy to read in it` : ''}.`);
  if (s?.board?.cast.length) said(`Cast: ${s.board.cast.map((c) => `${c.id}${castLeft.includes(c.id) ? ' (to draw)' : ''}`).join(', ')}.`);
  if (s?.board) said(`Places: ${s.sets.map((x) => `${x.id}${x.id === first ? ' (first)' : ''}${placesLeft.includes(x.id) ? ' (to draw)' : hard(x.left) ? ` (${hard(x.left)} not easy to read)` : ''}`).join(', ')}.`);
  if (s?.spent?.asks) said(`Taken so far: about ${Math.round(s.spent.written / 1000)}k tokens in ${plural(s.spent.asks, 'answer')}.`);
  const dark = job.meta.took.filter((t) => !t.tokens).length;
  if (dark) said(`(${plural(dark, 'answer')} came without --tokens, so ${dark === 1 ? 'it isn’t' : 'they aren’t'} counted.)`);
  const out = Object.entries(job.meta.asked).filter(([k, a]) => !job.meta.took.some((t) => t.name === k && t.ok && t.at > a.at));
  if (out.length) said(`Asked, not taken yet: ${out.map(([k]) => `${k}${job.has('answers', `${k}.json`) ? ' (an answer is there)' : ''}`).join(', ')}.`);
  tellNext(job);
}

/** 12 late 0.3 14 ok 12 word 3 "text" gap 1 nothing all ok */
function heardFrom(rest) {
  const out = [];
  while (rest.length) {
    const [a, how, x, y] = rest;
    /** this much was understood */
    const got = (what, many) => {
      out.push(what);
      rest = rest.slice(many);
    };
    if (a === 'all' && how === 'ok') got('all', 2);
    else if (a === 'gap' && x === 'nothing') got({ gap: number(how, 'gap') }, 3);
    else {
      const line = number(a, 'line');
      if (how === 'ok') got({ line, by: 0 }, 2);
      // late: they light up after they are sung, so they go earlier
      else if (how === 'late' || how === 'early') got({ line, by: number(x, how) * (how === 'late' ? -1 : 1) }, 3);
      else if (how === 'word' && y !== undefined) got({ line, word: number(x, 'word'), text: y }, 4);
      else throw new Sorry(`Line ${line} what? Say:  ${line} ok   ${line} late 0.3 (its words light up 0.3 s after they are sung)   ${line} early 0.3   ${line} word 3 "text"`);
    }
  }
  return out;
}

export async function words([dir, ...rest], o) {
  const job = Job.open(dir);
  if ((o.text || rest.length) && job.state?.brief) said('NOTE: a drawing was begun with the words as they were. Where lines are added or taken out, its lines no longer match; small moves in time are fine.');
  if (o.text) {
    const text = readFileSync(o.text, 'utf8');
    said('Timing and checking the new words …');
    await withHum('words', job, (hum) => hum.call('job', 'editWords', text), { keep: true });
  } else if (rest[0] === 'check') {
    said('Listening …');
    await withHum('words', job, (hum) => hum.call('job', 'checkWords', true), { keep: true });
  } else if (rest.length) {
    const heard = heardFrom(rest);
    const notes = await withHum('words', job, (hum) => hum.call('job', 'setWords', heard), { keep: true });
    for (const n of notes) said(n);
    if (notes.length) process.exitCode = 2;
  }
  tellWords(job, !rest.length && !o.text);
  tellNext(job);
}

export async function listen([dir], o) {
  const job = Job.open(dir);
  const w = job.meta.words;
  if (!w?.count) throw new Sorry('This song has no words to listen to.');
  const lines = job.read('words/lines.json');
  const some = o.lines ? list(o.lines).map(Number) : null;
  if (!some && w.phase === 'ready') throw new Sorry('The words are checked and locked. To hear some all the same: --lines 12,14');
  if (o.clips || some) {
    const places = [
      ...lines.filter((l) => (some ? some.includes(l.n) : l.ask)).map((l) => ({ label: `line ${l.n}`, t: l.t, end: l.end, words: l.words?.length ? l.words : [{ t: l.t, end: l.end, text: l.text }] })),
      ...(some ? [] : w.gaps.map((g) => ({ label: `gap ${g.n}: is a line missing here?`, t: g.t, end: g.end, words: [] }))),
    ].sort((a, b) => a.t - b.t);
    if (!places.length) throw new Sorry('There is no such line in doubt.');
    const to = job.at('words/listen.mp4');
    await withHum('listen', job, (hum) => hum.call('reel', 'reel', { places, to: hum.url(to) }));
    said(`${plural(places.length, 'place')}, each with its number: ${to}`);
    said('Show it to the owner. A word should light up as it is sung. What they say goes in with, for instance:');
    said(`  draw words ${called(job)} 12 late 0.3  14 ok  gap 1 nothing     (late: it lights up after it is sung)`);
    said(`  draw words ${called(job)} all ok`);
    return;
  }
  said(`A window opens with ${plural(w.ask.length + w.gaps.length, 'place')} to listen to. It closes by itself when they are done; closing it earlier keeps what was done.`);
  let last = null;
  await withHum(
    'listen',
    job,
    async (hum) => {
      await hum.call('job', 'openSheet');
      try {
        // (it takes a moment to come up: only one that was there can have been closed)
        for (let shut = -15; shut < 2; ) {
          await new Promise((r) => setTimeout(r, 1000));
          last = await hum.call('job', 'heardSoFar');
          shut = last.open ? 0 : shut + 1;
          if (last.ready) {
            // (a moment for the last screen to be read)
            await new Promise((r) => setTimeout(r, 2500));
            break;
          }
        }
      } catch (e) {
        if (!hum.pg.gone) throw e;
      }
    },
    { show: true },
  );
  if (last) await withHum('listen', job, (hum) => hum.call('job', 'bringWords', { lyrics: last.lyrics, kept: last.kept }), { keep: true });
  tellWords(job);
  tellNext(job);
}
