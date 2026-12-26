/** The steps themselves: ask, take, pick, yes, back. */
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import { resolve } from 'node:path';
import { Job, plural, Sorry, write } from './files.mjs';
import { called, list, ME, number, putAway, said, tellNext, withHum } from './hum.mjs';
import { words } from './song.mjs';
import { formOf, missing, nameOf, prepare, readable, stepOf, tokens } from './steps.mjs';
import { castFor, keepSlots, standing, takeBack } from './story.mjs';

/** what a step is asked now, from the page */
const bodyOf = async (hum, step, id) => {
  const body = await hum.call('job', 'asked', step.mode, id);
  if (typeof body === 'string') throw new Sorry(body);
  return body;
};
const sharedFile = (job, step) => (step.shared ? job.at('asks', `${step.name}-all.md`) : '');

/** which ones: named, or all that are left */
function idsFor(job, step, id, o) {
  const { s, open, ready, castLeft, placesLeft } = standing(job);
  const cast = s?.board?.cast.map((c) => c.id) ?? [];
  const sets = s?.board?.sets.map((x) => x.id) ?? [];
  const [known, left] = { direction: [s?.pitches.map((p) => p.id), open], cast: [cast, castLeft], place: [sets, placesLeft], change: [sets.filter((x) => !placesLeft.includes(x)), []] }[step.name] ?? [[''], ['']];
  if (step.name === 'direction' && /^p\d+$/.test(id) && !known.includes(id)) {
    // a further one: it is told what was shown already
    if (Number(id.slice(1)) !== known.length + 1) throw new Sorry(`The next one is p${known.length + 1}.`);
    s.pitches.push({ id, ...(o.note ? { note: o.note } : {}) });
    known.push(id);
  }
  if (step.name === 'change' && !id) throw new Sorry(`Which place? ${known.join(', ')}`);
  const ids = id === 'all' || (!id && step.name !== 'change') ? left : [id];
  for (const x of ids) if (!known.includes(x)) throw new Sorry(`There is no ${step.name === 'change' ? 'finished place' : step.name} "${x}". There are: ${known.join(', ') || 'none'}.`);
  if (!ids.length) throw new Sorry(step.name === 'direction' && ready.length ? `All of them are in. For another one:  ask ${called(job)} direction p${known.length + 1} --note "what it should be instead"` : 'None is left to ask for: name one to do it again.');
  return ids;
}

export async function ask([dir, name, id = ''], o) {
  const job = Job.open(dir);
  const step = stepOf(name);
  const { s, words: settled } = standing(job);
  const J = called(job);
  if (step.name !== 'research' && !s?.brief) throw new Sorry(`The research comes first:  ask ${J} research`);
  if (step.name === 'research' && s?.brief) throw new Sorry(`The brief is in. To do it again:  back ${J} research`);
  if (step.name === 'research' && !settled) said('NOTE: the words aren’t settled yet. What is drawn rests on them, so do that first unless the owner said to go on.');
  if (step.name === 'direction' && s.board) throw new Sorry(`The places are laid out after ${s.chosen} already. To see other directions, take that back first (it is kept):  back ${J} pick`);
  if (step.name === 'board' && !s.chosen) throw new Sorry(`No direction is picked yet:  pick ${J} p1`);
  if (['cast', 'place', 'change', 'rough'].includes(step.name) && !s.board) throw new Sorry(`There is no board yet:  ask ${J} board`);
  if (['cast', 'place'].includes(step.name) && s.board.words !== undefined && !s.rough?.length) throw new Sorry(`The rough cut comes before anything dear is drawn:  ask ${J} rough`);
  if (step.name === 'change' && !o.note) throw new Sorry('What should be different?  --note "…"');
  if (step.name === 'board' && !s.board) {
    // (nothing rests on the parts yet, so this is when they can still be moved)
    const moved = await withHum('place the changes', job, (hum) => hum.call('job', 'waitForLines'), { keep: true });
    if (moved) said(`So that no change of place cuts into a line: ${moved.map(([part, from, to]) => `part ${part} begins at ${to.toFixed(2)} s, not ${from.toFixed(2)}`).join('; ')}.`);
  }
  return askFor(job, step, id, o);
}

async function askFor(job, step, id, o) {
  const { s } = standing(job);
  const J = called(job);
  const ids = idsFor(job, step, id, o);
  if (['cast', 'place'].includes(step.name) && !s.roughOk) said(`NOTE: nobody has said yes to the rough cut yet (yes ${J} rough). What is drawn now rests on it.`);
  // what should be different goes into the state, as the page has it: only for the asking until its answer is in
  const state = structuredClone(s ?? null);
  if (step.name === 'rough') {
    if (o.anew) for (const k of ['rough', 'roughNote', 'roughFix', 'roughLeft']) delete state[k];
    else if (state.rough && o.note) state.roughNote = o.note;
    else if (state.rough && !job.meta.mendable) throw new Sorry('Every line can be read in it. What else should be different?  --note "…"  (or --anew for a new one)');
    else delete state.roughNote;
  }
  for (const x of ids) {
    const p = step.name === 'direction' && state.pitches.find((y) => y.id === x);
    if (p) {
      for (const k of ['ready', 'pitch', 'words', 'error']) delete p[k];
      if (o.note) p.note = o.note;
    }
    const set = ['place', 'change'].includes(step.name) && state.sets.find((y) => y.id === x);
    if (set) {
      if (o.note) set.note = o.note;
      else delete set.note;
      if (o.anew) {
        delete set.set;
        set.state = 'waiting';
      }
    }
  }
  // (what they add to the pick is what the board is told)
  if (step.name === 'board' && o.note) state.note = o.note.slice(0, 600);
  await withHum(
    `ask ${step.name}`,
    job,
    async (hum) => {
      for (const x of ids) await writeAsk(job, hum, step, x, o);
    },
    { state },
  );
  // (its slot, so that its answer has a place to go)
  if (step.name === 'direction') for (const x of ids) if (!job.state.pitches.some((p) => p.id === x)) job.state.pitches.push(s.pitches.find((p) => p.id === x));
  if (step.name === 'board' && o.note) job.state.note = state.note;
  job.save();
  said(`\nWhen ${ids.length === 1 ? 'the answer is' : 'an answer is'} there:\n  draw take ${J} ${step.name}${ids.length > 1 ? ' <id>' : ids[0] ? ` ${ids[0]}` : ''} [--tokens N]\n  (draw = node "${ME}")`);
}

async function writeAsk(job, hum, step, x, o) {
  const body = await bodyOf(hum, step, x);
  if (step.name === 'research' && o.note) body.wish = o.note.slice(0, 600);
  const file = nameOf(step, x);
  const pictures = [];
  if (body.sheet) pictures.push([write(job.at('asks', `${file}-sheet.jpg`), Buffer.from(body.sheet, 'base64')), 'this place as it is now']);
  delete body.sheet;
  const call = await prepare(step, body);
  if (step.name !== 'change')
    for (const [i, p] of (call.images ?? []).entries()) pictures.push([write(job.at('asks', `${file}-${i + 1}.jpg`), Buffer.from(p.data, 'base64')), `picture ${i + 1}`]);
  job.write(`asks/${file}.body.json`, body);
  const answer = job.at('answers', `${file}.json`);
  const form = formOf(call);
  const shared = sharedFile(job, step);
  if (shared) write(shared, `${form}\n`);
  const seen = { direction: 'It also paints the key picture:', place: 'It also makes a sheet of the place as it is painted:', change: 'It also makes a sheet of the place as it is painted:', cast: '' }[step.name];
  const mine = [
    '# How to hand it in',
    shared ? `Read ${shared} first: who you are here, how the work is done, and the form of the answer. This file is the request.` : '',
    pictures.length ? `Look at ${pictures.length === 1 ? 'this picture' : 'these pictures'} (Read opens them):\n${pictures.map(([p, what]) => `- ${p}  (${what})`).join('\n')}` : '',
    `Write the answer, one JSON object and nothing else, to:\n  ${answer}\nIt may be put together with a script when much repeats; the file must be plain JSON.`,
    `Then have it checked. That takes some seconds and says in plain words what can't stay as it is:\n  node "${ME}" take "${job.dir}" ${step.name}${x ? ` ${x}` : ''}`,
    `When it is refused, or something costs a part of the picture, mend that in the file and take it again, three times at the most.${seen ? ` ${seen} look at that as a hard art director would, and mend what isn't good enough before you say you are done.` : ''}`,
    step.name === 'cast' ? `Once it is taken, see it in the real paint, large, from far off and moving:\n  node "${ME}" look "${job.dir}" cast ${x}\nLook at ${job.at('pictures', `cast-${x}.jpg`)} as a hard art director would, and mend what isn't good enough. Don't build a preview of your own: this is what it will look like.` : '',
    step.name === 'research' ? `Write the address of every page you opened, or saw in the search results, to ${job.at('answers/research.saw.txt')}, one in a line: a fact whose page isn't in there is left out.` : '',
    'What it prints under NEXT is for whoever sent you: go no further than this step. Say at the end, in two or three sentences, what you made and what you are least happy with. No words of the song in it: name a line by its number.',
    shared ? '' : form,
    '# The request',
    readable(call.prompt),
    // (Hum's own page never draws one of the cast a second time, so its request has no place for this)
    step.name === 'cast' && o.note ? `It is drawn already, and this should be different, with everything else as it is: ${o.note}` : '',
    step.name === 'cast' && o.note && job.state.cast[x] ? `As it is now:\n${readable(JSON.stringify(job.state.cast[x]))}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
  const path = job.write(`asks/${file}.md`, `${mine}\n`);
  job.meta.asked[file] = { at: Date.now(), ...(o.note ? { note: o.note } : {}) };
  said(`${file}: ${path}`);
  if (shared) said(`  read first: ${shared}   (the same for ${step.name === 'direction' ? 'every direction' : 'every one'})`);
  said(`  ${step.what}. Best done by ${step.who}; effort ${call.effort}. About ${tokens(mine) + (shared ? tokens(form) : 0)}k tokens to read.`);
  const who = step.name === 'place' ? castFor(job, x) : [];
  if (who.length) said(`  NOTE: ${who.join(', ')} ${who.length === 1 ? 'is' : 'are'} in it and not drawn yet. Draw ${who.length === 1 ? 'that' : 'them'} first and ask again, or it is drawn without.`);
}

/** Claude's JSON as it was written: a fence round it is fine, a broken one is pointed at */
function readAnswer(path) {
  if (!existsSync(path)) throw new Sorry(`There is no answer in ${path} yet.`);
  const text = readFileSync(path, 'utf8').trim().replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, '');
  try {
    return { answer: JSON.parse(text) };
  } catch (e) {
    const at = /position (\d+)/.exec(e.message);
    const near = at ? text.slice(0, Number(at[1])).split('\n') : null;
    return { trouble: `The answer is no valid JSON: ${e.message.replace(/,? ?(\.\.\.)?".*$/s, '').replace(/ at position .*$/s, '')}${near ? ` (line ${near.length}, column ${near.at(-1).length + 1} of the file)` : ''}.` };
  }
}

export async function take([dir, name, id = '', file], o) {
  const job = Job.open(dir);
  const step = stepOf(name);
  if (/\.json$/i.test(id) && !file) [id, file] = ['', id];
  if (step.shared && !id) throw new Sorry(`Which ${step.name}?  take ${called(job)} ${step.name} <id>`);
  if (step.name === 'direction' && !/^p[1-9]\d?$/.test(id)) throw new Sorry(`A direction is called p1, p2, p3, not "${id}".`);
  const key = nameOf(step, id);
  const path = resolve(file ?? job.at('answers', `${key}.json`));
  const wrote = o.tokens ? Math.round(number(String(o.tokens).replace(/k$/i, '000'), '--tokens')) : 0;
  const { answer, trouble } = readAnswer(path);
  let got = trouble ? { ok: false, say: trouble, faults: [] } : null;
  let out = null;
  if (!got) {
    const saw = step.name === 'research' ? [o.saw, job.at('answers/research.saw.txt')].filter((p) => p && existsSync(p)).map((p) => readFileSync(p, 'utf8')).join('\n') : '';
    await withHum(`take ${key}`, job, async (hum) => {
      // the question as it was asked, so that a number or a change in the answer means what it meant then
      const call = await prepare(step, (job.meta.asked[key] && job.read('asks', `${key}.body.json`)) ?? (await bodyOf(hum, step, id)));
      out = await call.finish(answer, saw);
      const what = step.name === 'change' ? out?.set : out;
      if (!what) {
        const gone = missing(call, answer);
        got = { ok: false, say: step.name === 'change' && out ? 'It changes nothing.' : `It can't be used: ${gone.length ? `it has no ${gone.map((k) => `"${k}"`).join(', ')}` : 'what it holds is empty or not in the form'}. The form is in ${sharedFile(job, step) || job.at('asks', `${key}.md`)}.`, faults: out?.faults ?? [] };
        return;
      }
      got = await hum.call('job', 'take', { step: step.mode, id, answer: out, all: step.name === 'direction' ? directions(job, id, out) : null, sheet: hum.url(job.at('pictures', `place-${id}-sheet.jpg`)) });
      if (step.name === 'direction') onlyThis(got, id);
      if (got.ok) await putAway(job, hum);
    });
  }
  if (job.state) job.state.worked = (job.state.worked ?? 0) + sinceLast(job);
  job.meta.took.push({ name: key, at: Date.now(), ok: got.ok, ...(wrote ? { tokens: wrote } : {}) });
  if (job.state && wrote) job.state.spent = spent(job.state.spent, step.mode, wrote);
  if (got.ok) {
    if (step.name === 'research' && job.meta.asked.research?.note) job.state.wish = job.meta.asked.research.note;
    if (step.name === 'direction') job.write(`answers/ready/${key}.json`, out);
    mkdirSync(job.at('answers/kept'), { recursive: true });
    copyFileSync(path, job.at('answers/kept', `${key}.${job.meta.took.filter((t) => t.name === key && t.ok).length}.json`));
  }
  job.save();
  tellTaken(job, step, id, key, path, got);
}

/** all the directions there are, by number, with this one new: the page takes them together */
function directions(job, id, out) {
  const most = Math.max(Number(id.slice(1)), ...(job.state?.pitches ?? []).map((p) => Number(p.id.slice(1))));
  return Array.from({ length: most }, (_, i) => (`p${i + 1}` === id ? out : job.read('answers/ready', `direction-p${i + 1}.json`)));
}
/** the others were taken before, or aren't in yet: only what is said about this one */
function onlyThis(got, id) {
  const own = (l) => l.filter((f) => f.startsWith(`${id}: `)).map((f) => f.slice(id.length + 2));
  got.faults = own(got.faults);
  got.bad = own(got.bad ?? []);
  got.ok &&= got.ready.includes(id);
  if (got.ok) got.say = `${id} is in, and its picture is painted.`;
  else if (got.faults.length) got.say = 'This direction can’t be used yet.';
}
/** how long was worked on it since the last sign of life. (Longer than a while: the chat was closed meanwhile) */
function sinceLast(job) {
  const last = Math.max(0, ...Object.values(job.meta.asked).map((a) => a.at), ...job.meta.took.map((t) => t.at));
  return last ? Math.min(Date.now() - last, 25 * 60_000) : 0;
}
/** what an answer took goes on the song's bill, in Hum's own way (src/painted/ask.ts addCost) */
function spent(was, mode, written) {
  const s = was ?? { ms: 0, written: 0, read: 0, asks: 0, by: {} };
  const b = s.by?.[mode] ?? { n: 0, ms: 0, written: 0 };
  return { ...s, written: s.written + written, asks: s.asks + 1, by: { ...s.by, [mode]: { ...b, n: b.n + 1, written: b.written + written } } };
}

function tellTaken(job, step, id, key, path, got) {
  job.write(`faults/${key}.txt`, `${[got.say, ...got.faults, got.notes].filter(Boolean).join('\n')}\n`);
  const show = (l, most) => said(`${l.slice(0, most).map((f) => `  - ${f}`).join('\n')}${l.length > most ? `\n  … all ${l.length} are in ${job.at('faults', `${key}.txt`)}` : ''}`);
  if (!got.ok) {
    said(`REFUSED  ${key}: ${got.say}`);
    if (got.faults.length) show(got.faults, 40);
    said(`\nNothing was changed in the job. Mend it in ${path} and take it again.`);
    process.exitCode = 1;
    return;
  }
  const bad = got.bad ?? [];
  const mild = got.faults.filter((f) => !bad.includes(f));
  said(`TAKEN  ${key}: ${got.say}`);
  if (bad.length) {
    said('These cost something in the picture. Mend them in the answer and take it again:');
    show(bad, 24);
  }
  if (mild.length) {
    said('Changed by the checks, or not easy to read:');
    show(mild, 24);
  }
  if (got.notes) said(`Measured on it:\n${got.notes}`);
  if (step.name === 'direction') said(`Its picture: ${job.at('pictures', `direction-${id}.jpg`)}`);
  if (['place', 'change'].includes(step.name)) said(`Look at it:\n  ${job.at('pictures', `place-${id}-sheet.jpg`)}   (times, shots, shapes)\n  ${job.at('pictures', `place-${id}.jpg`)}   (with its biggest line)`);
  tellNext(job);
}

/** what a step took, told afterwards: a subagent that takes its own answer in can't know it yet */
export async function cost([dir, name, a, b]) {
  const job = Job.open(dir);
  const step = stepOf(name);
  const key = nameOf(step, b === undefined ? '' : a);
  const n = Math.round(number(String(b ?? a).replace(/k$/i, '000'), 'How many tokens'));
  const t = job.meta.took.findLast((x) => x.name === key && !x.tokens);
  if (!t || !job.state) throw new Sorry(`No answer of ${key} is waiting for its cost.`);
  t.tokens = n;
  job.state.spent = spent(job.state.spent, step.mode, n);
  job.save();
  said(`Noted. In all about ${Math.round(job.state.spent.written / 1000)}k tokens in ${plural(job.state.spent.asks, 'answer')}.`);
}

const keepEarlier = (job, why) => job.write(`earlier/${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '.')} before ${why}.json`, job.state);

export async function pick([dir, id], o) {
  const job = Job.open(dir);
  const { s, ready } = standing(job);
  if (!ready.includes(id)) throw new Sorry(`Pick one of: ${ready.join(', ') || 'none is in yet'}.`);
  if (s.board) {
    said(`What was drawn after the other pick is kept: ${keepEarlier(job, 'another pick')}`);
    takeBack(s, 'pick');
  }
  s.chosen = id;
  if (o.note) s.note = o.note.trim().slice(0, 600);
  else delete s.note;
  job.save();
  said(`Going on with ${id} “${s.pitches.find((p) => p.id === id).pitch.name}”.`);
  tellNext(job);
}

export async function yes([dir, what], o) {
  if (what === 'words') return words([dir, 'all', 'ok'], o);
  const job = Job.open(dir);
  const { s, first, drawn } = standing(job);
  if (what === 'rough') {
    if (!s?.rough?.length) throw new Sorry('There is no rough cut yet.');
    s.roughOk = true;
    delete s.roughNote;
  } else if (what === 'first') {
    if (!first || !drawn(first)) throw new Sorry(`"${first ?? 'the first place'}" isn't drawn yet.`);
    Object.assign(s, { roughOk: true, firstOk: true });
  } else throw new Sorry('Yes to what? words, rough or first.');
  s.first ??= first;
  job.save();
  said(what === 'rough' ? 'The rough cut is agreed: where the words are and how it is cut stay as they are from here on.' : `"${first}" is liked: the rest are drawn like it.`);
  tellNext(job);
}

/** one agreed shot looks somewhere else: the camera only, so that nothing has to be drawn again */
export async function shot([dir, place, id], o) {
  const job = Job.open(dir);
  const { s } = standing(job);
  if (!s?.rough?.length) throw new Sorry('There is no rough cut yet.');
  const r = s.rough.find((x) => x.id === place);
  if (!r) throw new Sorry(`There is no place "${place ?? ''}". There are: ${s.rough.map((x) => x.id).join(', ')}.`);
  const it = r.shots.find((x) => x.id === id);
  if (!it) throw new Sorry(`There is no shot "${id ?? ''}" there. There are: ${r.shots.map((x) => x.id).join(', ')}.`);
  const box = (v, what) => {
    const b = list(v).map((x) => number(x, what));
    if (b.length !== 4 || b[2] < 80 || b[3] < 80) throw new Sorry(`${what} is left,top,width,height in units of the page: --${what} -300,-200,900,506`);
    return b;
  };
  const wants = { view: o.view, end: o.end, tall: o.tall, 'tall-end': o['tall-end'] };
  if (Object.values(wants).every((v) => v === undefined)) return said(JSON.stringify(it, null, 1));
  said(`As it was: ${keepEarlier(job, `shot ${id}`)}`);
  for (const all of [r.shots, s.sets.find((x) => x.id === place)?.set?.shots ?? []]) {
    const x = all.find((y) => y.id === id);
    if (!x) continue;
    if (wants.view !== undefined) x.from = { ...x.from, hold: box(wants.view, 'view') };
    if (wants.end !== undefined) x.to = { ...x.to, hold: box(wants.end, 'end') };
    if (wants.tall !== undefined || wants['tall-end'] !== undefined) {
      x.tall ??= structuredClone({ from: x.from, to: x.to });
      if (wants.tall !== undefined) x.tall.from = { ...x.tall.from, hold: box(wants.tall, 'tall') };
      if (wants['tall-end'] !== undefined) x.tall.to = { ...x.tall.to, hold: box(wants['tall-end'], 'tall-end') };
    }
  }
  job.save();
  // (into the project file too)
  await withHum(`shot ${id}`, job, async () => {}, { keep: true });
  said(`"${id}" in "${place}" looks there now. What can be read in it:  look ${called(job)} words ${place}`);
}

export async function back([dir, to]) {
  const job = Job.open(dir);
  if (!job.state) throw new Sorry('Nothing is drawn yet.');
  const kept = structuredClone(job.state);
  const state = takeBack(job.state, to);
  job.state = kept;
  said(`What was there is kept: ${keepEarlier(job, to)}`);
  job.state = state;
  if (to === 'research' || to === 'direction') job.remove('answers/ready');
  const stay = { research: [], direction: ['research'] }[to] ?? ['research', 'direction', ...(['rough', 'places'].includes(to) ? ['board'] : []), ...(to === 'places' ? ['rough'] : [])];
  for (const k of Object.keys(job.meta.asked)) if (!stay.some((x) => k.startsWith(x))) {
      delete job.meta.asked[k];
      // (an old answer must not be taken for the new question)
      if (job.has('answers', `${k}.json`)) renameSync(job.at('answers', `${k}.json`), job.at('answers/kept', `${k}.before.json`));
    }
  if (job.state) keepSlots(job.state);
  if (!job.state?.board) for (const k of ['first', 'who', 'mendable']) delete job.meta[k];
  job.save();
  said(`Open again: ${plural(Object.keys(job.meta.asked).length, 'question')} asked before still stand${Object.keys(job.meta.asked).length === 1 ? 's' : ''}.`);
  tellNext(job);
}
