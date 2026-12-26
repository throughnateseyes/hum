/**
 * The painted places of the song that is loaded, as looks (src/painted). Kept apart from the person's own
 * looks: they belong to one song, come and go with it, and no planner may pick them for another video.
 *
 *   isPainted, worldIn, setIn    what a look's id says: `painted-<world>-<place>`
 *   paintedLooks, findPainted    the looks there are now (state/plan.ts findLook asks here too)
 *   stretchAt                    from when to when a place is on, for its camera (stage/)
 *
 * Small on purpose: the planner and every list of looks load it.
 */
import type { Preset, TrackAnalysis } from '../core/types';
import type { VideoPlan } from '../state/plan';
import { useStudio } from '../state/store';

const HEAD = 'painted-';

/** a world's id has no dash in it, so the rest is the place's */
export const paintedId = (world: string, set: string) => `${HEAD}${world}-${set}`;
export const isPainted = (id: string | null | undefined): id is string => !!id && id.startsWith(HEAD);
export const worldIn = (id: string): string => id.slice(HEAD.length).split('-')[0];
export const setIn = (id: string): string => id.slice(HEAD.length).split('-').slice(1).join('-').replace(/@.*$/, '');

const looks = new Map<string, Preset>();

export const paintedLooks = (): Preset[] => [...looks.values()];
export const findPainted = (id: string): Preset | undefined => looks.get(id);
export function setPaintedLook(p: Preset) {
  looks.set(p.id, p);
}
export function dropPaintedLooks() {
  looks.clear();
}

/** does this video play painted places (some of its parts may have been given other looks since)? */
export const paintedPlan = (p: Pick<VideoPlan, 'looks'> | null | undefined): p is VideoPlan => !!p?.looks.some(isPainted);

interface Stretch {
  start: number;
  end: number;
}
let kept: { plan: VideoPlan; a: TrackAnalysis; by: Map<string, Stretch[]> } | null = null;

/**
 * The stretch of the song a place is on for, nearest to song time t: parts next to each other that play
 * the same place are one. Null without a video. `sceneId` may be any version of it (`<id>@3`).
 */
export function stretchAt(sceneId: string, t: number): Stretch | null {
  const { plan, analysis: a, planOn } = useStudio.getState();
  if (!planOn || !plan || !a || plan.looks.length !== a.sections.length) return null;
  if (!kept || kept.plan !== plan || kept.a !== a) {
    const by = new Map<string, Stretch[]>();
    plan.looks.forEach((id, i) => {
      if (!isPainted(id)) return;
      const list = by.get(id) ?? [];
      const { start, end } = a.sections[i];
      if (plan.looks[i - 1] === id && list.length) list[list.length - 1].end = end;
      else list.push({ start, end });
      by.set(id, list);
    });
    kept = { plan, a, by };
  }
  const list = kept.by.get(sceneId.replace(/@.*$/, ''));
  if (!list?.length) return null;
  const off = (s: Stretch) => (t < s.start ? s.start - t : t >= s.end ? t - s.end : 0);
  return list.reduce((best, s) => (off(s) < off(best) ? s : best));
}
