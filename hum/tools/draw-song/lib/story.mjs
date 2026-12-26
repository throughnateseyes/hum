/** Where a job stands, what comes next, and what is undone when a step is taken back. All of it read off the state. */
import { Sorry } from './files.mjs';

const has = (v) => Array.isArray(v) && v.length > 0;

/** the slots of the directions that aren't in yet: each starts from its own idea out of the research */
export function keepSlots(state) {
  if (!state?.brief || state.board) return;
  for (const p of state.pitches) if (p.error && !p.pitch) delete p.error;
  for (const i of [0, 1, 2]) {
    const id = `p${i + 1}`;
    if (!state.pitches.some((p) => p.id === id)) state.pitches.push({ id, ...(state.ideas?.[i] ? { start: state.ideas[i] } : {}) });
  }
  state.pitches.sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
}

const UNDRAWN = ['rough', 'roughOk', 'roughNote', 'roughFix', 'roughLeft', 'first', 'firstOk', 'finished', 'plan', 'off'];
/** back to before a step: it and all that rests on it is open again */
export function takeBack(state, to) {
  const drop = (keys) => keys.forEach((k) => delete state[k]);
  const waiting = () => (state.sets = state.sets.map((s) => ({ id: s.id, state: 'waiting' })));
  switch (to) {
    case 'research':
      return null;
    case 'direction':
      drop([...UNDRAWN, 'board', 'chosen', 'note']);
      return Object.assign(state, { pitches: [], sets: [], cast: {}, without: [] });
    case 'pick':
      drop([...UNDRAWN, 'board', 'chosen', 'note']);
      return Object.assign(state, { sets: [], cast: {}, without: [] });
    case 'board':
      drop([...UNDRAWN, 'board']);
      return Object.assign(state, { sets: [], cast: {}, without: [] });
    case 'rough':
      drop(UNDRAWN);
      waiting();
      return state;
    case 'places':
      drop(['firstOk', 'finished', 'plan', 'off']);
      waiting();
      return state;
    default:
      throw new Sorry('Back to before what? research, direction, pick, board, rough or places.');
  }
}

/** what a job has, for the steps that come after */
export function standing(job) {
  const s = job.state;
  const m = job.meta;
  const drawn = (id) => !!s?.sets.find((x) => x.id === id)?.set;
  const cast = s?.board?.cast.map((c) => c.id) ?? [];
  return {
    s,
    words: m.words?.phase === 'ready',
    ready: s?.pitches.filter((p) => p.ready).map((p) => p.id) ?? [],
    open: s?.pitches.filter((p) => !p.ready).map((p) => p.id) ?? [],
    first: s?.first ?? m.first,
    drawn,
    castLeft: cast.filter((id) => !s.cast[id] && !s.without?.includes(id)),
    placesLeft: s?.sets.filter((x) => !x.set).map((x) => x.id) ?? [],
  };
}
/** of the cast of a place, who isn't drawn yet */
export const castFor = (job, place) => (job.meta.who?.[place] ?? []).filter((id) => !job.state.cast[id] && !job.state.without?.includes(id));

/** the next thing to do: { say, run: [commands], stop?: the owner is asked here } */
export function next(job) {
  const { s, words, ready, open, first, drawn, castLeft, placesLeft } = standing(job);
  const w = job.meta.words;
  if (!s?.brief && w?.verdict === 'wrong' && !words) return { say: 'These seem to be the wrong words for this recording. Ask the owner for the right ones, as text.', run: ['words JOB --text <file>', 'words JOB all ok   (they are right all the same)'], stop: true };
  if (!s?.brief && !w?.count) return { say: 'No words were found. If the song has some, ask for them as text; if it is instrumental, go on.', run: ['words JOB --text <file>', 'ask JOB research'], stop: true };
  if (!words && !s?.brief) {
    if (w.phase === 'unchecked') return { say: 'The words aren’t checked against the sound yet.', run: ['words JOB check'] };
    const n = w.ask.length + w.gaps.length;
    return { say: `${n ? `${n === 1 ? 'One place needs' : `${n} places need`} an ear` : `${w.say || 'Hum isn’t sure of the words.'} They need an ear`}: the owner listens, or says it is fine.`, run: ['listen JOB', 'listen JOB --clips   (a small video of them instead)', 'words JOB all ok   (they are fine as they are)'], stop: true };
  }
  if (!s?.brief) return { say: 'The words are settled. Now the research.', run: ['ask JOB research'] };
  if (!s.chosen && job.has('world/shots.js')) return { say: 'The song is being made as a 3D world (world/). A picture of every shot shows how far it is.', run: ['world JOB still', 'world JOB check', 'world JOB rough'] };
  if (!s.chosen) {
    if (!ready.length) return { say: 'The brief is in. Now three ideas for a 3D world, each with one picture (or, for flat painted places, three directions).', run: ['world JOB new', 'ask JOB direction all   (painted)', 'take JOB direction p1   (and p2, p3)'] };
    return { say: `${ready.length} of ${ready.length + open.length} directions ${ready.length === 1 ? 'is' : 'are'} in. Show them; the owner picks one.`, run: [...(open.length ? [`take JOB direction ${open[0]}`] : []), 'look JOB directions', `pick JOB ${ready[0]} [--note "what they added"]`], stop: !open.length };
  }
  if (!s.board) return { say: `${s.chosen} is picked. Now the places, and where every line is written.`, run: ['ask JOB board'] };
  if (!has(s.rough) && s.board.words !== undefined) return { say: 'The board is in. Now the rough cut of the whole song.', run: ['ask JOB rough'] };
  if (has(s.rough) && !s.roughOk) {
    const mend = job.meta.mendable ? [`ask JOB rough   (first: ${job.meta.mendable === 1 ? 'one line' : 'some lines'} can’t be read well yet, see faults/rough.txt)`] : [];
    return { say: 'The rough cut is on. Look at it, film it small, show it; the owner says yes or what should be different.', run: [...mend, 'look JOB words', 'film JOB --rough --small', 'yes JOB rough', 'ask JOB rough --note "what should be different"'], stop: !mend.length };
  }
  if (!s.finished && !s.sets.some((x) => x.set)) {
    const who = castFor(job, first);
    return { say: `One place is finished first: "${first}"${who.length ? `, after who is in it (${who.join(', ')})` : ''}.`, run: [...who.map((id) => `ask JOB cast ${id}`), `ask JOB place ${first}`] };
  }
  if (!s.finished && !s.firstOk && drawn(first)) return { say: `"${first}" is finished. Look at it, film a stretch of it, show it; the owner says yes or what should be different.`, run: [`look JOB place ${first}`, `film JOB --place ${first} --small`, 'yes JOB first', `ask JOB change ${first} --note "what should be different"`], stop: true };
  if (castLeft.length && placesLeft.length) return { say: `Now the rest, side by side: who is still missing first (${castLeft.join(', ')}), then the places (${placesLeft.join(', ')}).`, run: ['ask JOB cast all', 'ask JOB place all   (once they are in)'] };
  if (placesLeft.length) return { say: `Still to draw: ${placesLeft.join(', ')}.`, run: ['ask JOB place all'] };
  return { say: 'Everything is drawn. Look through it, mend what isn’t right, film it, show it, hand it over.', run: ['look JOB story', 'look JOB words', 'film JOB --small', 'save JOB --to <folder>'], stop: true };
}
