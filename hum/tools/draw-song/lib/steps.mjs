/** The steps by the names this tool gives them, and the files a step is asked with. */
import { Sorry } from './files.mjs';
import { steps } from './server.mjs';

/** `who`: who does it best. `effort`: what Hum's own page asks for is said with it */
export const STEPS = {
  research: { mode: 'paintResearch', what: 'the brief: what the song is about, and what each line could be in a picture', who: 'yourself (it needs the web)' },
  direction: { mode: 'paintPitch', what: 'a direction, with its key picture really drawn', who: 'a subagent on Opus, one for each', shared: true },
  board: { mode: 'paintBoard', what: 'the places, and what every line is written on', who: 'yourself, or a subagent on Opus' },
  rough: { mode: 'paintRough', what: 'the rough cut: every place in flat blocks', who: 'yourself, or a subagent on Opus' },
  cast: { mode: 'paintCast', what: 'somebody who comes back', who: 'a subagent on Opus (Sonnet for a simple thing)', shared: true },
  place: { mode: 'paintSet', what: 'a finished place', who: 'a subagent on Opus, one for each', shared: true },
  change: { mode: 'paintReview', what: 'one thing changed in a finished place', who: 'a subagent on Opus', shared: true, images: 1 },
};
export const stepOf = (name) => {
  const s = STEPS[{ pitch: 'direction', set: 'place', brief: 'research' }[name] ?? name];
  if (!s) throw new Sorry(`There is no step "${name ?? ''}". There are: ${Object.keys(STEPS).join(', ')}.`);
  return { ...s, name: { pitch: 'direction', set: 'place', brief: 'research' }[name] ?? name };
};
export const nameOf = (step, id) => (id ? `${step.name}-${id}` : step.name);

export async function prepare(step, body) {
  const call = await (await steps())[step.mode].prepare(body, step.images ?? 0);
  if (typeof call === 'string') throw new Sorry(call);
  return call;
}

/* ───────── written so that it can be read ───────── */

const LONG = 900;
/** a file reader cuts very long lines off: data is broken where a line break means nothing, prose between words */
function broken(line) {
  if (line.length <= LONG) return line;
  const out = [];
  let from = 0;
  let quoted = false;
  let last = -1;
  const data = line.search(/[[{]["[{]/);
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (data >= 0 && i >= data) {
      if (c === '"' && line[i - 1] !== '\\') quoted = !quoted;
      if (!quoted && c === ',') last = i;
    } else if (c === ' ') last = i;
    if (i - from >= LONG && last < from) last = line.lastIndexOf(' ', i) > from ? line.lastIndexOf(' ', i) : i;
    if (i - from >= LONG * (last > from ? 0.7 : 1) && last >= from) {
      out.push(line.slice(from, last + 1));
      from = last + 1;
      last = -1;
    }
  }
  out.push(line.slice(from));
  return out.join('\n');
}
export const readable = (text) => text.split('\n').map(broken).join('\n');
/** about how many tokens a reader needs for it */
export const tokens = (text) => Math.round(text.length / 3.4 / 1000);

/** what comes before the request: the same to the letter for everybody who does this step, so it may come from the cache */
export const formOf = (call) => [readable(call.system), '# The form of the answer', `One JSON object for "${call.tool.name}" (${call.tool.description}), in this form:`, JSON.stringify(call.tool.input_schema, null, 1)].join('\n\n');

/** what the form asks for at its first level and the answer hasn't got */
export const missing = (call, answer) => (call.tool.input_schema.required ?? []).filter((k) => answer?.[k] === undefined);
