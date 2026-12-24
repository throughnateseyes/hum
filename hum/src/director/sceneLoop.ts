/**
 * New scene, checked by whoever drew it: write, draw off to the side, look, mend, look again.
 *
 *   makeScene(prompt)   a first version goes on stage as soon as it compiles and draws something; then
 *                       Claude looks at it through the song and redraws it, up to `rounds` times (the
 *                       server says how many: two on your own subscription, none on a hosted site)
 *   useSceneMaking      what it is doing, in one plain line, and the versions of each scene
 *   showVersion         puts an earlier version back (or a later one)
 *
 * It never ends up worse than it was: every version that draws is kept, each look at two of them says
 * which is better, a version nobody has looked at yet is put against the best one without saying which is
 * newer, and when anything goes wrong (a timeout, code that won't compile) the best so far stays.
 *
 * A written shader is text from outside. It goes through validateShader and then only to the GLSL compiler.
 */
import { create } from 'zustand';
import type { CustomShaderSpec, DirectorRequest, ParamValues } from '../core/types';
import { lookToPreset } from '../presets/apply';
import { isRendering } from '../render/timeline';
import { getScene, registerScene } from '../scenes';
import { makeCustomShaderScene } from '../scenes/custom';
import { pickScene } from '../state/plan';
import { sceneLook, useStudio } from '../state/store';
import { direct, requestStep, validateShader } from './client';
import { HEAVY, SceneRoom, TOO_SLOW, type Look } from './sceneSheet';

// Scenes written earlier are saved, and state/store.ts puts them back as the page opens. It is loaded in the
// middle of the scenes' own list, though, before there is anywhere to put them, so they are put back here.
for (const spec of useStudio.getState().customShaders) if (!getScene(spec.id)) registerScene(makeCustomShaderScene(spec));

type Drawn = Extract<Look, { ok: true }>;

export interface SceneVersion {
  spec: CustomShaderSpec;
  /** what is different in it, in a few words ('' for the first) */
  changed: string;
}

interface Making {
  /** what is going on, one line (null: nothing is) */
  line: string | null;
  /** the scene being worked on is on stage already */
  showing: boolean;
  stop: (() => void) | null;
  /** the versions of each scene written since the page was opened, and which one is in use */
  versions: Record<string, { list: SceneVersion[]; at: number }>;
}
export const useSceneMaking = create<Making>(() => ({ line: null, showing: false, stop: null, versions: {} }));

export interface MadeScene {
  /** null: nothing came of it (`note` says why) */
  sceneId: string | null;
  name: string;
  note: string;
  source: 'claude' | 'local';
  via?: 'api' | 'subscription';
}

const say = (line: string) => useSceneMaking.setState({ line });
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Put a version in use. On stage it takes over where it is (scenes/custom.ts compiles it first), with the
 * sliders the person has moved since left where they are; anywhere else it is only kept.
 */
function put(spec: CustomShaderSpec) {
  const st = useStudio.getState();
  const was = getScene(spec.id);
  const old = was ? was.params.map((d) => ({ id: d.id, type: d.type, default: d.default })) : [];
  st.addCustomShader(spec);
  const s = useStudio.getState();
  if (!was || s.sceneId !== spec.id) return;
  const look = sceneLook(spec.id, s.modulations);
  if (!look) return;
  const params: ParamValues = { ...look.sceneParams };
  for (const d of old) {
    const now = spec.params.find((p) => p.id === d.id && p.type === d.type);
    const set = s.sceneParams[d.id];
    if (!now || set === undefined || set === d.default) continue;
    params[d.id] = now.type === 'number' ? Math.min(now.max, Math.max(now.min, Number(set))) : set;
  }
  // (as a look of its own it keeps its own modulations; bare, it takes the ones it was written with)
  useStudio.setState({ sceneParams: params, shaderError: null, ...(s.presetId ? {} : { modulations: look.modulations }) });
}

/** a video being rendered keeps the version it started with */
async function notWhileRendering(signal: AbortSignal) {
  while (isRendering() && !signal.aborted) await wait(500);
}

function remember(id: string, list: SceneVersion[], at: number) {
  useSceneMaking.setState((s) => ({ versions: { ...s.versions, [id]: { list: [...list], at } } }));
}

export function showVersion(id: string, at: number) {
  const v = useSceneMaking.getState().versions[id];
  if (!v?.list[at] || isRendering()) return;
  put(v.list[at].spec);
  remember(id, v.list, at);
  const s = useStudio.getState();
  if (s.sceneId !== id) pickScene(id);
}

/** what goes up of a version */
const sent = (s: CustomShaderSpec) => ({ name: s.name, description: s.description, fragment: s.fragment, params: s.params, modulations: s.modulations });

/** Never throws for trouble with Claude: `note` says what happened. */
export async function makeScene(prompt: string): Promise<MadeScene> {
  const ctl = new AbortController();
  const { signal } = ctl;
  const s0 = useStudio.getState();
  const list: SceneVersion[] = [];
  /** the pictures of each version in `list` */
  const looks: Drawn[] = [];
  let id = '';
  let best = 0;
  let room: SceneRoom | null = null;
  let note = '';
  /** the first version, before anything was tried on it */
  let raw: CustomShaderSpec | null = null;
  let via: MadeScene['via'];
  useSceneMaking.setState({ line: 'Drawing a first version', showing: false, stop: () => ctl.abort() });

  const show = async (at: number) => {
    await notWhileRendering(signal);
    if (signal.aborted) return;
    put(list[at].spec);
    remember(id, list, at);
    // the first one comes on stage by itself; after that the person may have gone somewhere else, and stays there
    if (!useSceneMaking.getState().showing) {
      pickScene(id);
      useSceneMaking.setState({ showing: true });
    }
  };
  const end = (text: string): MadeScene => ({ sceneId: list.length ? id : null, name: list[best]?.spec.name ?? '', note: text, source: 'claude', via });
  const song = () => room?.heard.about ?? '';

  /**
   * draw a version; code that doesn't compile (or draws nothing, or is heavy) goes back with the reason,
   * `tries` times. One still heavy after that is let through up to `most` ms a frame
   */
  const drawn = async (spec: CustomShaderSpec, tries: number, most = TOO_SLOW): Promise<{ spec: CustomShaderSpec; look: Drawn } | null> => {
    let now = spec;
    for (let i = 0; ; i++) {
      const look = await room!.look(now, via === 'subscription' ? (i < tries ? Math.min(HEAVY, most) : most) : TOO_SLOW);
      if (look.ok) return { spec: now, look };
      if (import.meta.env?.DEV) console.info('[scene] sent back:', look.why);
      if (i >= tries) return null;
      say(look.slow ? 'It was too slow, making it lighter' : 'It didn’t draw, mending the code');
      const r = await requestStep('sceneFix', { prompt, scene: sent(now), errors: look.why }, { signal });
      const fixed = r.ok ? validateShader(r.json.shader) : null;
      if (!fixed) return null;
      now = { ...fixed, id: spec.id };
    }
  };

  try {
    const req: DirectorRequest = {
      prompt,
      mode: 'shader',
      track: s0.analysis ? { summary: s0.analysis.summary, bpm: s0.analysis.bpm, mood: s0.analysis.mood, tags: s0.analysis.tags } : null,
      current: s0.sceneId ? lookToPreset(s0, { id: s0.presetId ?? 'current', name: 'Current look', description: '', tags: [] }) : null,
    };
    const draft = await direct(req, { signal });
    note = draft.note;
    via = draft.via;
    if (!draft.shader) return { sceneId: null, name: '', note: note || 'Nothing came back.', source: draft.source, via };
    id = draft.shader.id;
    raw = draft.shader;
    if (draft.source === 'local') {
      // the offline director's templates are known to work
      list.push({ spec: draft.shader, changed: '' });
      await show(0);
      return { ...end(note), source: 'local' };
    }

    say('Trying it out');
    room = await SceneRoom.open(signal);
    if (!room) {
      list.push({ spec: draft.shader, changed: '' });
      await show(0);
      return end(note);
    }
    const first = await drawn(draft.shader, via === 'subscription' ? 2 : 1);
    if (!first) return end('Claude wrote a scene, but it wouldn’t draw, even after mending. Try asking for it again, or a little differently.');
    list.push({ spec: first.spec, changed: '' });
    looks.push(first.look);
    await show(0);

    const rounds = draft.rounds ?? 0;
    let said: string[] = [];
    let stopped = '';
    /** the last version hasn't been looked at yet */
    let unseen = false;
    for (let round = 1; round <= rounds; round++) {
      const now = list.length - 1;
      const two = now !== best;
      say(round === 1 ? 'Drew a first version. Looking at it' : 'Looking at the new one');
      const r = await requestStep(
        'sceneReview',
        {
          round,
          prompt,
          song: song(),
          said,
          scene: sent(list[now].spec),
          numbers: looks[now].numbers,
          ...(two ? { before: sent(list[best].spec), beforeNumbers: looks[best].numbers } : {}),
          images: two ? [looks[best].sheet, looks[now].sheet] : [looks[now].sheet],
        },
        { signal },
      );
      if (!r.ok) {
        stopped = r.reason;
        break;
      }
      unseen = false;
      const line = typeof r.json.say === 'string' ? r.json.say : '';
      if (!two || r.json.best !== 'before') best = now;
      // (the earlier one was better: it goes back on while the next is written)
      else await show(best);
      if (r.json.good === true) break;
      if (line) say(line.replace(/[.\s]+$/, ''));
      said = Array.isArray(r.json.faults) ? (r.json.faults as string[]) : [];
      const next = validateShader(r.json.shader);
      // (the last one isn't looked at again, so it has to run well, or no worse than what it replaces)
      const most = round < rounds ? TOO_SLOW : Math.max(HEAVY, looks[best].cost);
      const better = next && (await drawn({ ...next, id, name: list[0].spec.name }, 1, most));
      if (!better) break;
      list.push({ spec: better.spec, changed: typeof r.json.changed === 'string' ? r.json.changed : '' });
      looks.push(better.look);
      unseen = true;
      await show(list.length - 1);
    }

    // is the last one really better than the best before it?
    const last = list.length - 1;
    if (unseen) {
      say('Choosing between the last two');
      // (which is A is as good as chance, and the same for the same scene)
      const swap = id.charCodeAt(id.length - 1) % 2 === 1;
      const [a, b] = swap ? [last, best] : [best, last];
      const r = await requestStep('sceneJudge', { round: rounds, prompt, song: song(), a: looks[a].numbers, b: looks[b].numbers, images: [looks[a].sheet, looks[b].sheet] }, { signal });
      // (no answer: the one that was looked at)
      const pick = r.ok ? (r.json.pick === 'A' ? a : b) : best;
      if (pick !== last) await show(pick);
      best = pick;
    }
    const why = stopped ? ` (Claude stopped looking at it: ${stopped.replace(/[.\s]+$/, '')}.)` : '';
    if (best) return end(`${note} Since the first version: ${list[best].changed || 'redrawn after a look at it.'}${why}`);
    return end(`${note}${list.length > 1 ? ` The first of ${list.length} versions was the best, so it stays.` : ''}${why}`);
  } catch (e) {
    if (!signal.aborted) {
      // looking at it went wrong, not the scene: it is shown as it came
      console.warn('[scene] could not be looked at', e);
      if (!list.length && raw) {
        list.push({ spec: raw, changed: '' });
        await show(0);
      }
      return end(list.length ? note : `Couldn’t draw that: ${e instanceof Error ? e.message : String(e)}`);
    }
    // stopped: what is on stage stays
    if (!list.length) return end('Stopped before there was anything to show.');
    best = useSceneMaking.getState().versions[id]?.at ?? best;
    return end(`${note} Stopped there, this version stays.`);
  } finally {
    room?.close();
    useSceneMaking.setState({ line: null, showing: false, stop: null });
  }
}
