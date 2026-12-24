/**
 * Developing as the video has it: is it on, which grade, and the recipe for a moment of a clip or photo
 * (shot/develop.ts says what a recipe does; shot/developRead.ts reads how each file is lit).
 *
 *   developsNow   is the video's footage developed? What the person chose; else yes, but for a video made
 *                 before there was any of this, which stays as it was
 *   developDeck   the recipes for a set of pictures, brought towards each other
 */
import { audioEngine } from '../audio/engine';
import type { FinishId } from '../core/direction';
import type { ClipAsset, PhotoAsset, TrackAnalysis } from '../core/types';
import { curvesFor, curvesNow } from '../director/feeling';
import { balance, between, developed, gradeOf, match, sits, songGrade, weaker, type Grade, type GradeId, type Recipe, type Sits } from '../shot/develop';
import { TINY_H, TINY_W } from '../shot/developMeasure';
import { forgetLight, lightKey, lightOf, needLight, readQuietly, type Pace } from '../shot/developRead';
import type { Colour } from '../shot/kit';
import { paletteFromPixels, type ShotPalette } from '../shot/palette';
import { activeFinish } from './direction';
import { originalOf } from './planCache';
import { useStudio, type StudioState } from './store';

export function developsNow(s: Pick<StudioState, 'develop' | 'planOn' | 'plan'> = useStudio.getState()): boolean {
  if (s.develop !== null) return s.develop;
  return !s.planOn || !s.plan || !!s.plan.develop;
}

/** how much of a grade a finish leaves room for: film and tape bring colours of their own, ink replaces them all */
const ROOM: Record<FinishId, number> = { clean: 1, cinema: 0.6, film: 0.55, tape: 0.45, riso: 0, ink: 0, hand: 0 };

const grades = new Map<string, Grade | null>();
const means = new WeakMap<object, Map<number, number>>();

/** the grade for a shot starting at song time t: one for the whole of a section */
function gradeAt(a: TrackAnalysis, t: number): Grade | null {
  const s = useStudio.getState();
  if (s.grade === 'none') return null;
  const much = ROOM[activeFinish(s, t)] ?? 1;
  if (!much) return null;
  let key = `${s.grade}|${much}`;
  let make = (): Grade => gradeOf(s.grade as GradeId);
  if (s.grade === 'auto') {
    const song = originalOf(a);
    const i = Math.max(0, song.sections.findIndex((x) => t < x.end - 1e-3));
    const curves = curvesFor(s.plan, a, s.lyrics) ?? curvesNow(a, s.lyrics);
    let had = means.get(curves);
    if (!had) means.set(curves, (had = new Map()));
    const mean = (k: number, from: number, to: number) => {
      let m = had.get(k);
      if (m === undefined) {
        m = 0;
        for (let j = 0; j < 40; j++) m += curves.tone(from + ((to - from) * (j + 0.5)) / 40) / 40;
        had.set(k, m);
      }
      return m;
    };
    const sec = song.sections[i];
    const most = Math.max(0.01, ...song.sections.map((x) => x.energy));
    const tone = 0.65 * mean(-1, 0, song.duration) + 0.35 * (sec ? mean(i, sec.start, sec.end) : 0.5);
    const energy = sec ? sec.energy / most : 0.5;
    key += `|${tone.toFixed(3)}|${energy.toFixed(3)}`;
    make = () => songGrade(tone, energy);
  }
  let g = grades.get(key);
  if (g === undefined) {
    if (grades.size > 200) grades.clear();
    grades.set(key, (g = weaker(make(), much)));
  }
  return g;
}

/* ───────── a set of pictures ───────── */

interface Developed {
  from: number;
  to: number;
  recipe: Recipe;
  keys: { t: number; recipe: Recipe }[];
}

export interface DevelopDeck {
  /** changes when any of the recipes does */
  key: string;
  /** what is done to a picture at a second of it, in a shot starting at song time t (null: nothing) */
  recipe(id: string | undefined, second: number, a: TrackAnalysis, t: number, colour: Colour): Recipe | null;
  /** its colours once developed */
  palette(id: string): ShotPalette | null;
}

/** a recipe with a grade: the same object every time, so what was drawn with it can be kept */
const withGrade = new WeakMap<Recipe, WeakMap<Grade, Recipe>>();
function gradedWith(r: Recipe, g: Grade | null): Recipe {
  if (!g) return r;
  let m = withGrade.get(r);
  if (!m) withGrade.set(r, (m = new WeakMap()));
  let out = m.get(g);
  if (!out) m.set(g, (out = { ...r, grade: g }));
  return out;
}

const assetsOf = (ids: string[]) => {
  const s = useStudio.getState();
  return ids.flatMap((id): (ClipAsset | PhotoAsset)[] => {
    const x = s.clips.find((c) => c.id === id) ?? s.photos.find((p) => p.id === id);
    return x ? [x] : [];
  });
};

let last: { key: string; deck: DevelopDeck } | null = null;

/** the recipes for these pictures, as far as they have been read; null when nothing is developed */
export function developDeck(ids: string[]): DevelopDeck | null {
  if (!developsNow()) return null;
  const lights = ids.flatMap((id) => {
    const light = lightOf(id);
    return light ? [{ id, light }] : [];
  });
  if (!lights.length) return null;
  const key = lights.map((x) => lightKey(x.id)).join(',');
  if (last?.key === key) return last.deck;

  const all: Sits[] = [];
  for (const { light } of lights) {
    // every picture has the same say, and each stretch of a clip its share of the clip's
    const end = light.stretches[light.stretches.length - 1].from + 5;
    for (const x of light.stretches) all.push(sits(x.all, balance(x.all), light.stretches.length > 1 ? Math.max(0.05, (Math.min(end, x.to) - x.from) / end) : 1));
  }
  const settled = (m: Parameters<typeof balance>[0]) => {
    const r = balance(m);
    return match(r, sits(m, r), all);
  };
  const by = new Map<string, Developed[]>(lights.map(({ id, light }) => [id, light.stretches.map((x) => ({ from: x.from, to: x.to, recipe: settled(x.all), keys: x.keys.map((k) => ({ t: k.t, recipe: settled(k.m) })) }))]));
  const mixed = new Map<string, Recipe>();
  const at = (id: string, second: number): Recipe | null => {
    const list = by.get(id);
    if (!list) return null;
    let n = list.length - 1;
    // (a frame's second is a hair under or over what the clip says)
    while (n > 0 && second < list[n].from - 0.004) n--;
    const { recipe, keys } = list[n];
    if (!keys.length) return recipe;
    let i = 0;
    while (i < keys.length - 2 && second > keys[i + 1].t) i++;
    const k = Math.round(Math.max(0, Math.min(1, (second - keys[i].t) / Math.max(1e-3, keys[i + 1].t - keys[i].t))) * 48);
    if (k === 0 || k === 48) return keys[k ? i + 1 : i].recipe;
    const name = `${id}|${n}|${i}|${k}`;
    let r = mixed.get(name);
    if (!r) mixed.set(name, (r = between(keys[i].recipe, keys[i + 1].recipe, k / 48)));
    return r;
  };
  const palettes = new Map<string, ShotPalette>();
  const deck: DevelopDeck = {
    key,
    recipe: (id, second, a, t, colour) => {
      const r = id ? at(id, second) : null;
      // a shot printed in ink and paper has its colours already
      return r ? gradedWith(r, colour === 'clean' ? gradeAt(a, t) : null) : null;
    },
    palette: (id) => {
      const had = palettes.get(id);
      const light = lightOf(id);
      if (had || !light) return had ?? null;
      const n = TINY_W * TINY_H;
      const px = new Uint8ClampedArray(n * 4 * light.tiny.length);
      light.tiny.forEach(({ t, rgb }, k) => {
        const r = at(id, t);
        for (let i = 0; i < n; i++) {
          const c = [rgb[i * 3] / 255, rgb[i * 3 + 1] / 255, rgb[i * 3 + 2] / 255] as [number, number, number];
          const o = r ? developed(r, c) : c;
          px.set([o[0] * 255, o[1] * 255, o[2] * 255, 255], (k * n + i) * 4);
        }
      });
      const p = paletteFromPixels(px);
      palettes.set(id, p);
      return p;
    },
  };
  last = { key, deck };
  return deck;
}

/** a render waits until these pictures have been read (at once when they have, or when nothing is developed) */
export const developReady = (ids: string[]): Promise<void> => (developsNow() ? needLight(assetsOf(ids)) : Promise.resolve());

/* ───────── reading ahead ───────── */

const pace = (): Pace => {
  const s = useStudio.getState();
  return s.clip ? 'stop' : audioEngine.playing && !s.planning && !s.making ? 'slow' : 'go';
};

/** from now on, whatever clips and photos there are get read: slowly while the song plays, and not while a video renders */
export function developQuietly() {
  const soon = () =>
    setTimeout(() => {
      const s = useStudio.getState();
      if (developsNow(s)) readQuietly([...s.clips, ...s.photos.filter((p) => !p.builtin)], pace);
    }, 1200);
  useStudio.subscribe((s, was) => {
    if (s.clips === was.clips && s.photos === was.photos && developsNow(s) === developsNow(was)) return;
    if (s.clips !== was.clips || s.photos !== was.photos) forgetLight(new Set([...s.clips, ...s.photos].map((x) => x.id)));
    soon();
  });
  soon();
}
