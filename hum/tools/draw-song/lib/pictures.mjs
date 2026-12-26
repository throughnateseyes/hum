/** What there is to see: look, film, save. */
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { clock, Job, safe, Sorry } from './files.mjs';
import { called, list, ME, number, said, stillFile, tellNext, withHum } from './hum.mjs';
import { standing } from './story.mjs';

/** full size, then small */
const SIZES = { wide: [1920, 1080, 960, 540], tall: [1080, 1920, 540, 960], square: [1080, 1080, 720, 720] };
const shapes = (v, or) => {
  const all = v ? list(v) : or;
  for (const s of all) if (!SIZES[s]) throw new Sorry(`There is no shape "${s}": wide, tall, square.`);
  return all;
};
/** a moment to look at near t, between two others: when a line that is sung there is whole, if there is one */
const calm = (lines, t, from, to) => {
  const ends = lines.map((l) => l.end + 0.05).filter((e) => e > from && e < to && Math.abs(e - t) < 8);
  return ends.length ? ends.reduce((a, e) => (Math.abs(e - t) < Math.abs(a - t) ? e : a)) : t;
};
const spread = (all, n) => (all.length <= n ? all : Array.from({ length: n }, (_, i) => all[Math.round((i * (all.length - 1)) / (n - 1))]));

export async function look([dir, what, id], o) {
  const job = Job.open(dir);
  const { s } = standing(job);
  what ??= s?.board ? 'story' : 'directions';
  if (what === 'directions') return directions(job, s);
  if (!s?.board) throw new Sorry('Nothing is blocked in or drawn yet.');
  if (what === 'cast') return castSheet(job, s, id, o);
  const places = s.board.sets.map((x) => x.id);
  if (what === 'words') {
    if (id && !places.includes(id)) throw new Sorry(`There is no place "${id}". There are: ${places.join(', ')}.`);
    const got = await withHum('look', job, (hum) => hum.call('look', 'lines', { only: id ?? '', to: Object.fromEntries((id ? [id] : places).map((x) => [x, hum.url(job.at('pictures', `words-${x}.jpg`))])) }));
    for (const x of got.sheets) said(job.at('pictures', `words-${x}.jpg`));
    said(got.said.length ? `Not easy to read:\n${got.said.map((x) => `  - ${x}`).join('\n')}` : 'Every line can be read in all three shapes of frame.');
    return;
  }
  const { sections } = job.meta.song;
  const lines = job.read('words/lines.json') ?? [];
  const at = o.at ? list(o.at).map((x) => number(x, '--at')) : null;
  let stops, high, to;
  if (what === 'story') {
    const [shape] = shapes(o.shape, ['wide']);
    const part = (t) => Math.max(0, sections.findLastIndex((x) => x.start <= t + 0.001));
    const times = at ?? sections.flatMap((x) => (x.end - x.start > 24 ? [0.25, 0.75] : [0.5]).map((k) => calm(lines, x.start + k * (x.end - x.start), x.start, x.end)));
    stops = times.map((t) => ({ t, set: s.board.parts[part(t)].set, shape, label: `${sections[part(t)].label} · ${s.board.parts[part(t)].set}` }));
    [high, to] = [270, job.at('pictures', `story${shape === 'wide' ? '' : `-${shape}`}.jpg`)];
  } else {
    const place = what === 'place' ? id : what;
    if (!places.includes(place)) throw new Sorry(`There is no place "${place ?? ''}". There are: ${places.join(', ')}.`);
    const on = sections.filter((_, i) => s.board.parts[i].set === place);
    const times = at ?? [...new Set(spread(on.flatMap((x) => [0.2, 0.5, 0.85].map((k) => calm(lines, x.start + k * (x.end - x.start), x.start, x.end))), 5))];
    stops = shapes(o.shape, ['wide', 'tall', 'square']).flatMap((shape) => times.map((t, i) => ({ t, set: place, shape, label: shape, newRow: i === 0 })));
    [high, to] = [320, job.at('pictures', `place-${place}-times.jpg`)];
  }
  await withHum('look', job, (hum) => hum.call('look', 'moments', { stops, high, to: hum.url(to) }));
  said(to);
}

/** who is drawn, in the real paint: large, from far off, and moving */
async function castSheet(job, s, id, o) {
  const drawn = Object.keys(s.cast);
  if (id && !drawn.includes(id)) throw new Sorry(`"${id}" isn't drawn. There are: ${drawn.join(', ') || 'none yet'}.`);
  if (!drawn.length) throw new Sorry('Nobody of the cast is drawn yet.');
  // a bar or so, close together: how it moves; then the quietest and a late one
  const mid = job.meta.song.sections[Math.floor(job.meta.song.sections.length / 2)].start;
  const times = o.at ? list(o.at).map((x) => number(x, '--at')) : Array.from({ length: 16 }, (_, i) => mid + i * 0.25);
  for (const x of id ? [id] : drawn) {
    const to = job.at('pictures', `cast-${x}.jpg`);
    await withHum('look', job, (hum) => hum.call('look', 'cast', { who: [x], times, to: hum.url(to) }));
    said(to);
  }
}

async function directions(job, s) {
  const has = s?.pitches.filter((p) => p.ready && job.has(stillFile(`p|${p.id}`))) ?? [];
  if (!has.length) throw new Sorry('No direction is in yet.');
  const to = job.at('pictures/directions.jpg');
  await withHum('look', null, (hum) => hum.call('look', 'together', { pictures: has.map((p) => ({ url: hum.url(job.at(stillFile(`p|${p.id}`))), label: `${p.id}  ${p.pitch.name}` })), to: hum.url(to) }));
  said(`Side by side: ${to}`);
  for (const p of has) said(`\n${p.id}  “${p.pitch.name}”  ${job.at(stillFile(`p|${p.id}`))}\n  ${p.pitch.idea}\n  Drawn like: ${p.pitch.style.name}. Its words: ${p.pitch.style.hand?.manner ?? '-'}`);
  tellNext(job);
}

/** one real export. Under 25 MB when `small` */
async function shoot(job, { shape, from, to, small, rough, fps, path }) {
  const state = structuredClone(job.state);
  if (rough) {
    for (const s of state.sets) if (s.set) for (const k of ['set', 'words', 'left']) delete s[k];
    for (const s of state.sets) s.state = 'waiting';
    delete state.plan;
    state.finished = false;
  }
  const [W, H, w, h] = SIZES[shape];
  const seconds = to - from;
  const audio = 128_000;
  const began = Date.now();
  let got = null;
  await withHum(
    'film',
    job,
    async (hum) => {
      for (const share of small ? [1, 0.6] : [1]) {
        const video = Math.round(Math.max(200_000, Math.min(3_500_000, (23e6 * 8) / seconds - audio)) * share);
        let done = false;
        const run = hum.call('job', 'film', { to: hum.url(path), start: from, end: to, w: small ? w : W, h: small ? h : H, fps, small: small ? { video, audio } : null }).finally(() => (done = true));
        run.catch(() => {});
        for (let told = 0.25, n = 1; !done; n++) {
          await new Promise((r) => setTimeout(r, 250));
          if (n % 20) continue;
          const f = await hum.call('job', 'filmed').catch(() => null);
          if (!f || f < told) continue;
          said(`  ${Math.round(f * 100)}%, ${Math.round((Date.now() - began) / 1000)} s`);
          told = Math.floor(f * 4) / 4 + 0.25;
        }
        got = await run;
        if (!small || got.bytes < 25e6) return;
      }
    },
    { state },
  );
  said(`${path}  (${clock(seconds)}, ${small ? `${w}×${h}` : `${W}×${H}`}, ${(got.bytes / 1e6).toFixed(1)} MB, made in ${Math.round((Date.now() - began) / 1000)} s)`);
}

export async function film([dir], o) {
  const job = Job.open(dir);
  const { s } = standing(job);
  if (!s?.rough?.length && !s?.sets.some((x) => x.set)) throw new Sorry('There is nothing to film yet: the rough cut comes first.');
  if (o.rough && !s.rough?.length) throw new Sorry('This song has no rough cut.');
  const { duration, sections } = job.meta.song;
  let [from, to] = [o.from ? number(o.from, '--from') : 0, o.to ? number(o.to, '--to') : duration];
  if (o.place) {
    // the longest stretch it is on, at most half a minute of it
    const own = sections.filter((_, i) => s.board.parts[i].set === o.place).sort((a, b) => b.end - b.start - (a.end - a.start))[0];
    if (!own) throw new Sorry(`"${o.place}" is on in no part of the song.`);
    [from, to] = [own.start, Math.min(own.end, own.start + 30)];
  }
  to = Math.min(to, duration);
  if (!(from >= 0 && to - from >= 1)) throw new Sorry(`From ${from} to ${to}? The song is ${duration.toFixed(1)} seconds long.`);
  const [shape] = shapes(o.shape, ['wide']);
  const part = from > 0 || to < duration ? ` ${clock(from).replace(':', '.')} to ${clock(to).replace(':', '.')}` : '';
  await shoot(job, { shape, from, to, small: !!o.small, rough: !!o.rough, fps: Number(o.fps ?? 30), path: job.at('films', `${o.rough || !s.sets.some((x) => x.set) ? 'rough' : 'film'} ${shape}${part}${o.small ? ' (small)' : ''}.mp4`) });
  tellNext(job);
}

export async function save([dir], o) {
  const job = Job.open(dir);
  if (!job.state?.board) throw new Sorry('There is nothing to hand over yet.');
  const { placesLeft } = standing(job);
  if (placesLeft.length) said(`NOTE: not finished yet: ${placesLeft.join(', ')} ${placesLeft.length === 1 ? 'is' : 'are'} still in rough blocks.`);
  const to = resolve(o.to ?? dirname(job.dir));
  mkdirSync(to, { recursive: true });
  const all = shapes(o.shape, ['wide', 'tall']);
  // what lies there and isn't ours stays: it may be an earlier video of this song
  const ours = job.meta.saved ?? {};
  const files = (n) => [`${n}.hum`, ...(o['no-film'] ? [] : all.map((x) => `${n} - ${x}.mp4`))].map((f) => join(to, f));
  let name = safe(job.title);
  for (let n = 2; files(name).some((f) => existsSync(f) && !ours[f]); n++) name = `${safe(job.title)} ${n}`;
  // made anew: the state may have moved on since the last answer
  await withHum('save', job, async () => {}, { keep: true });
  const file = join(to, `${name}.hum`);
  copyFileSync(job.at('project.hum'), file);
  job.meta.saved = { ...job.meta.saved, [file]: 'project' };
  job.save();
  said(`${file}  (${(statSync(file).size / 1e6).toFixed(1)} MB: opens in Hum, on the Draw page)`);
  if (!o['no-film'])
    for (const shape of all) {
      const path = join(to, `${name} - ${shape}.mp4`);
      // (when it was stopped half way, it goes on with what isn't there yet)
      const print = createHash('sha1').update(JSON.stringify([job.state.sets.map((x) => x.set), job.state.rough, job.state.board, job.state.cast, job.read('words/lines.json')])).digest('hex');
      if (!o.again && existsSync(path) && job.meta.saved[path] === print) {
        said(`${path}  (is there already; --again makes it anew)`);
        continue;
      }
      await shoot(job, { shape, from: 0, to: job.meta.song.duration, fps: Number(o.fps ?? 30), path });
      job.meta.saved = { ...job.meta.saved, [path]: print };
      job.save();
    }
  said(`\nAll there. Something to change?  node "${ME}" ask ${called(job)} change <place> --note "…"`);
}
