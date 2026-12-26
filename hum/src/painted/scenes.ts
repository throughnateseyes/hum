/**
 * A painted world on stage: each finished place is a scene and a look of its own.
 *
 * A place can be drawn again while it plays. The app holds one scene per place, which never changes; what
 * it draws with is a version (`<id>@<n>`), and a new version is painted in the background and takes over
 * where it is once it's ready.
 *
 *   putWorld    put these places in use (those that didn't change are left alone)
 *   dropWorld   another song: the looks go at once, the scenes as soon as nothing draws them
 *   tend        paints the places ahead of their part, and lets go of those far off when they take much room
 */
import { audioEngine } from '../audio/engine';
import type { FrameContext, Preset, SceneDef, SceneInit, SceneInstance } from '../core/types';
import { isRendering } from '../render/timeline';
import { dryRun } from '../render/warmup';
import { registerScene, unregisterScene } from '../scenes';
import { live } from '../state/live';
import { useStudio } from '../state/store';
import { paletteOf } from './direct';
import { engine, type Engine } from './engine';
import type { Item, PaintedSet, PaintedWorld, Style } from './format';
import { dropStaging, putStaging } from './letters/lines';
import { dropPaintedLooks, isPainted, paintedId, setPaintedLook } from './looks';

interface Version {
  id: string;
  def: SceneDef;
  /** how many are drawing with it */
  uses: number;
  /** its pictures were let go of: it is set up again before it is used */
  away: boolean;
}
interface Place {
  id: string;
  /** what the app holds */
  def: SceneDef;
  now: Version;
  rev: number;
  from: { set: PaintedSet; cast: Record<string, Item>; style: Style };
  /** the song it belonged to is gone */
  gone: boolean;
}
const places = new Map<string, Place>();
let E: Engine | null = null;

const letGo = (v: Version) => {
  E?.forget(v.id);
  v.away = true;
};
const release = (p: Place, v: Version) => {
  if (v.uses <= 0 && (v !== p.now || p.gone)) letGo(v);
};
/** ready to be painted (again) */
function here(p: Place, v: Version): Version {
  if (v.away && v === p.now) {
    v.def = E!.paintedScene({ id: v.id, name: p.def.name, ...p.from });
    v.away = false;
  }
  return v;
}

/** draws the version there was when it came on; a newer one is painted meanwhile, then takes over */
function playing(p: Place, init: SceneInit): SceneInstance {
  let size = { width: init.width, height: init.height };
  const start = (v: Version) => {
    here(p, v).uses++;
    return { v, inst: v.def.create({ ...init, ...size }), ready: false };
  };
  const stop = (x: { v: Version; inst: SceneInstance }) => {
    x.inst.dispose();
    x.v.uses--;
    release(p, x.v);
  };
  let on = start(p.now);
  let next: ReturnType<typeof start> | null = null;
  return {
    render(frame: FrameContext, target) {
      if (next && next.v !== p.now) {
        stop(next);
        next = null;
      }
      if (!next && on.v !== p.now && !isRendering()) {
        const made = (next = start(p.now));
        void E!.warm(made.v.id, init.renderer)
          .then(() => (next === made ? dryRun(frame.renderer, () => made.inst.render(frame, target)) : undefined))
          .then(() => (made.ready = true))
          .catch((e: unknown) => console.warn('[painted] the new version could not be painted', e));
      }
      if (next?.ready) {
        const was = on;
        on = next;
        next = null;
        stop(was);
      }
      on.inst.render(frame, target);
    },
    prepare: (t, frame) => on.inst.prepare?.(t, frame) ?? Promise.resolve(),
    resize(width, height) {
      size = { width, height };
      on.inst.resize?.(width, height);
      next?.inst.resize?.(width, height);
    },
    dispose() {
      if (next) stop(next);
      next = null;
      stop(on);
    },
  };
}

export async function putWorld(w: PaintedWorld): Promise<void> {
  E = await engine();
  const { style } = w.pitch;
  // where the words go: read when they are written, so a line put elsewhere paints nothing again
  const { lettersOf } = await import('./stage/hand');
  dropStaging();
  if (w.board.words?.length) putStaging(w.id, { words: w.board.words, sets: w.sets, style, letters: lettersOf(style) });
  for (const set of w.sets) {
    const id = paintedId(w.id, set.id);
    const from = { set, cast: w.cast, style };
    const had = places.get(id);
    if (had) had.gone = false;
    const name = set.name;
    if (had && ((had.from.set === set && had.from.cast === w.cast && had.from.style === style) || JSON.stringify(had.from) === JSON.stringify(from))) {
      had.from = from;
    } else {
      const rev = (had?.rev ?? 0) + 1;
      const v: Version = { id: `${id}@${rev}`, def: E.paintedScene({ id: `${id}@${rev}`, name, style, set, cast: w.cast }), uses: 0, away: false };
      if (had) {
        const old = had.now;
        Object.assign(had, { now: v, rev, from });
        Object.assign(had.def, v.def, { id, softHits: true, create: had.def.create });
        release(had, old);
      } else {
        const p: Place = { id, def: { ...v.def, id, softHits: true }, now: v, rev, from, gone: false };
        p.def.create = (init) => playing(p, init);
        places.set(id, p);
      }
    }
    registerScene(places.get(id)!.def);
    setPaintedLook(lookOf(w, set, id));
  }
  if (!timer) timer = window.setInterval(() => void tend(), 700);
}

function lookOf(w: PaintedWorld, set: PaintedSet, id: string): Preset {
  return {
    id,
    name: set.name,
    description: set.what,
    tags: ['drawn'],
    sceneId: id,
    // drawn things of paper and paint
    style: 'print',
    effects: [],
    modulations: [],
    palette: paletteOf(w.pitch.style, set, id),
    // made for this song: no list of looks to pick, mix or suggest from has it
    custom: true,
  };
}

export function dropWorld() {
  dropStaging();
  dropPaintedLooks();
  for (const p of places.values()) p.gone = true;
}

/* ───────── ahead of their part ───────── */

/** a place is painted this long before it comes on */
const AHEAD = 30;
/** past this, places that aren't about to play are let go of (they are painted again when they are) */
const ROOM = 1.4e9;
let timer = 0;
let busy = false;

/** the painted looks playing now and next, soonest first */
function coming(): string[] {
  const { plan, planOn, analysis: a, sceneId } = useStudio.getState();
  const out = new Set<string>();
  if (isPainted(sceneId)) out.add(sceneId);
  if (planOn && plan && a && plan.looks.length === a.sections.length) {
    const t = audioEngine.currentTime;
    a.sections.forEach((sec, i) => {
      const id = plan.looks[i];
      if (isPainted(id) && sec.end > t && sec.start < t + AHEAD) out.add(id);
    });
  }
  return [...out];
}

async function tend() {
  if (busy || !E || isRendering()) return;
  busy = true;
  try {
    const on = useStudio.getState().sceneId;
    for (const p of [...places.values()]) {
      if (!p.gone || p.now.uses > 0 || on === p.id) continue;
      letGo(p.now);
      unregisterScene(p.id);
      places.delete(p.id);
    }
    if (!places.size) {
      clearInterval(timer);
      timer = 0;
      return;
    }
    const r = live.stage?.renderer;
    if (!r) return;
    const soon = coming();
    let used = 0;
    for (const p of places.values()) used += E.bytesOf(p.now.id, r);
    for (const p of places.values()) {
      if (used < ROOM) break;
      if (p.now.uses > 0 || soon.includes(p.id)) continue;
      used -= E.bytesOf(p.now.id, r);
      letGo(p.now);
    }
    for (const id of soon) {
      const p = places.get(id);
      if (p) await E.warm(here(p, p.now).id, r);
    }
  } catch (e) {
    console.warn('[painted] could not paint ahead', e);
  } finally {
    busy = false;
  }
}

/** for the first frames of a video: this place painted now */
export async function warmNow(id: string): Promise<void> {
  const p = places.get(id);
  const r = live.stage?.renderer;
  if (p && r && E) await E.warm(here(p, p.now).id, r).catch(() => undefined);
}
