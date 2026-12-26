/**
 * The painted video on and off the timeline.
 *
 *   goOn       put it on: at the next part line while the song plays, else from the top
 *   takeIn     places finished since take their parts (never the part being watched, never one the person changed)
 *   leave      the video there was before it
 *   follow     keeps the plan as the person changes it, and notices when another video took its place
 */
import { audioEngine } from '../audio/engine';
import type { TrackAnalysis } from '../core/types';
import { putOn } from '../state/flatPlan';
import { onFrame } from '../state/live';
import { findLook, offlineVideoPlan, sectionIndexAt, startPlan, validPlan, withBase, type VideoPlan } from '../state/plan';
import { cutAnalysis, keepPlan, originalOf, planFits } from '../state/planCache';
import { useStudio } from '../state/store';
import { planFromWorld } from './direct';
import type { PaintedWorld } from './format';
import { isPainted, paintedPlan, worldIn } from './looks';

const LEAD = 1.8;

/** what is waiting for its moment in the song */
let waiting: (() => void) | null = null;
export function dropWaiting() {
  waiting?.();
  waiting = null;
}

/** run `then` as soon as `ok` holds while the song plays; asked again, the later one counts */
function when(ok: () => boolean, then: () => void) {
  dropWaiting();
  if (ok()) return then();
  const off = onFrame(() => {
    if (!ok()) return;
    dropWaiting();
    then();
  });
  waiting = off;
}

export const paintedOn = (world: string): boolean => {
  const { plan, planOn } = useStudio.getState();
  return planOn && paintedPlan(plan) && plan.looks.some((id) => isPainted(id) && worldIn(id) === world);
};

/** the painted plan the person left it at, if it still fits; else a new one */
export function planOf(w: PaintedWorld, a: TrackAnalysis, saved?: VideoPlan): VideoPlan {
  if (saved && planFits(saved, a, (id) => !!findLook(id))) {
    // (it may be from when only some of the places were drawn)
    const cut = cutAnalysis(a, saved.bounds);
    return (cut && taken(saved, cut, w, a)) || saved;
  }
  return planFromWorld(w, a, useStudio.getState().lyrics);
}

/**
 * Put it on. `now`: at once and from the top, playing (the person pressed for it). `before` hears which
 * video it took the place of.
 */
export function goOn(w: PaintedWorld, a: TrackAnalysis, o: { now?: boolean; /** nothing of it is drawn yet: it is the rough cut */ rough?: boolean; saved?: VideoPlan; before: (p: VideoPlan | null) => void; on: () => void }) {
  const s = useStudio.getState();
  const text = `${w.pitch.name}. ${w.pitch.idea}`;
  const it = o.rough ? 'rough cut' : 'drawn video';
  const take = () => {
    const was = useStudio.getState().plan;
    if (!paintedPlan(was)) o.before(was);
    return withBase(planOf(w, a, o.saved), a);
  };
  if (o.now || !audioEngine.playing) {
    dropWaiting();
    void startPlan(take(), a, `Your ${it} is on. ${text}`, { play: !!o.now, restore: !!o.saved });
    finish(o.on);
    return;
  }
  const secs = () => useStudio.getState().analysis?.sections ?? a.sections;
  when(
    () => {
      const t = audioEngine.currentTime;
      const list = secs();
      const i = sectionIndexAt(list, t);
      return !audioEngine.playing || (i < list.length - 1 && list[i].end - t <= LEAD && list[i].end - t > 0.2);
    },
    () => {
      putOn(take(), a, { restore: !!o.saved });
      s.pushChat({ role: 'director', mode: 'plan', title: w.board.title || w.pitch.name, text: `Your ${it} takes over. ${text}`, source: 'claude', via: 'subscription' });
      s.flash(`Your ${it} is on`);
      finish(o.on);
    },
  );
}

function finish(on: () => void) {
  const { plan } = useStudio.getState();
  if (plan) keepPlan(plan);
  on();
}

/** the plan `p` (of the song cut as `cut`) with every place there is now in the parts meant for it. Null: it has them */
function taken(p: VideoPlan, cut: TrackAnalysis, w: PaintedWorld, a: TrackAnalysis): VideoPlan | null {
  const fresh = planFromWorld(w, a, useStudio.getState().lyrics);
  const part = cut.sections.map((sec) => sectionIndexAt(a.sections, sec.start + 0.001));
  // (what the person put in a part stays there)
  const mine = p.looks.map((id, k) => isPainted(id) && (!p.base || p.base.looks[k] === id) && !p.kept?.[k]);
  const looks = p.looks.map((id, k) => (mine[k] ? fresh.looks[part[k]] : id));
  if (looks.every((id, k) => id === p.looks[k])) return null;
  const first = cut.sections.map((sec, k) => Math.abs(sec.start - a.sections[part[k]].start) < 0.02);
  return {
    ...p,
    looks,
    why: p.why.map((x, k) => (mine[k] ? (fresh.why[part[k]] ?? x) : x)),
    transitions: looks.map((_, k) => (mine[k] && first[k] ? (fresh.transitions?.[part[k]] ?? null) : (p.transitions?.[k] ?? null))),
    ...(p.base ? { base: { ...p.base, looks: p.base.looks.map((id, k) => (mine[k] ? looks[k] : id)) } } : {}),
    ...(p.flat ? { flat: { ...p.flat, src: withBase(fresh, a) } } : {}),
  };
}

/** places finished since the plan was made take the parts meant for them */
export function takeIn(w: PaintedWorld, a: TrackAnalysis) {
  const next = () => {
    const s = useStudio.getState();
    const p = s.plan;
    const cut = s.analysis;
    if (!cut || !p || !validPlan(p, cut) || !paintedOn(w.id)) return null;
    const plan = taken(p, cut, w, a);
    if (!plan) return null;
    const { looks } = plan;
    return { plan, changes: (t: number) => looks[sectionIndexAt(cut.sections, t)] !== p.looks[sectionIndexAt(cut.sections, t)] };
  };
  if (!next()) return;
  when(
    () => {
      const n = next();
      return !n || !audioEngine.playing || !n.changes(audioEngine.currentTime);
    },
    () => {
      const n = next();
      if (!n) return;
      useStudio.getState().set({ plan: n.plan });
      keepPlan(n.plan);
    },
  );
}

/** the video there was before the painted one, or one planned here for free */
export async function leave(a: TrackAnalysis, before?: VideoPlan) {
  dropWaiting();
  const ok = before && !paintedPlan(before) && planFits(before, a, (id) => !!findLook(id));
  const plan = ok ? before : withBase(await offlineVideoPlan(a, useStudio.getState().lyrics), a);
  const now = useStudio.getState().analysis;
  if (!now || originalOf(now) !== a) return;
  void startPlan(plan, a, 'The drawn video is off. It is kept with this song.', { restore: !!ok });
  const on = useStudio.getState().plan;
  if (on) keepPlan(on);
}
