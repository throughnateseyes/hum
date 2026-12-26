/**
 * A painted set as an ordinary scene.
 *
 *   paintedScene   the set as a SceneDef (it can be on several stages at once: the screen, an export, the look room)
 *   warm           paint everything a set needs, in slices, ahead of its cut
 *   forget         free a set's pictures everywhere
 *   bytesOf        what a set's pictures take on one renderer
 *
 * Pictures belong to a set and a renderer, not to an instance, so a set that comes back later in the song, or
 * that is on both sides of a cut, is painted once.
 */
import * as THREE from 'three';
import type { ParamDef, SceneDef, SceneInstance, SharedResources } from '../../core/types';
import { num } from '../../core/uniforms';
import { patiently } from '../../scenes/patiently';
import { useStudio } from '../../state/store';
import type { Item, PaintedSet, Style } from '../format';
import { Player, type PlayOptions } from './player';
import { Shelf } from './shelf';
import { treesOf } from './tree';
import { Lettering } from './words';

interface Place {
  id: string;
  style: Style;
  set: PaintedSet;
  cast: Record<string, Item>;
  shelves: Map<THREE.WebGLRenderer, Shelf>;
  /** instances playing it, and whether it was forgotten meanwhile: its pictures go when the last one does */
  on: number;
  gone: boolean;
}
const places = new Map<string, Place>();
/** what is written in a set, for the shelf its letters are on */
const written = new WeakMap<Shelf, Lettering>();

const params: ParamDef[] = [
  { id: 'hand', label: 'Life in the camera', type: 'number', min: 0, max: 1, step: 0.01, default: 1 },
  { id: 'shot', label: 'Hold one shot', group: 'Shots', type: 'number', min: 0, max: 8, step: 1, default: 0, hint: '0: the song picks the shots' },
  { id: 'through', label: 'Through that shot', group: 'Shots', type: 'number', min: 0, max: 1, step: 0.01, default: 0 },
];

function shelfOf(p: Place, r: THREE.WebGLRenderer): Shelf {
  let s = p.shelves.get(r);
  if (!s) {
    p.shelves.set(r, (s = new Shelf(p.set, p.cast, p.style, r)));
    // a graphics card that went away takes the pictures with it: they are painted again when it is back
    const canvas = r.domElement;
    const lost = () => {
      canvas.removeEventListener('webglcontextlost', lost);
      p.shelves.get(r)?.dispose();
      p.shelves.delete(r);
    };
    canvas.addEventListener('webglcontextlost', lost);
  }
  return s;
}

function letteringOf(p: Place, shelf: Shelf): Lettering {
  let l = written.get(shelf);
  if (!l) written.set(shelf, (l = new Lettering(p.set, p.style, shelf)));
  return l;
}
/** the letters of the words as they are now join what the shelf has to paint */
function spell(p: Place, shelf: Shelf, w: number, h: number) {
  const { lyrics, lyricStyle } = useStudio.getState();
  if (lyricStyle !== 'off') letteringOf(p, shelf).now(p.id, lyrics, w, h);
}

const sizeOf = (r: THREE.WebGLRenderer) => r.getDrawingBufferSize(new THREE.Vector2());

export interface PaintedInstance extends SceneInstance {
  /** for the look room and the dev page */
  player(): Player;
  shelf(): Shelf;
}
export const isPaintedInstance = (i: SceneInstance): i is PaintedInstance => 'shelf' in i && 'player' in i;

export function paintedScene(o: { id: string; name: string; style: Style; set: PaintedSet; cast: Record<string, Item> }): SceneDef {
  const had = places.get(o.id);
  if (had && (had.set !== o.set || had.style !== o.style || had.cast !== o.cast)) forget(o.id);
  const place: Place = places.get(o.id) ?? { id: o.id, style: o.style, set: o.set, cast: o.cast, shelves: new Map(), on: 0, gone: false };
  places.set(o.id, place);
  // the cast is put in once, here, so whoever asks about this set later (shots.ts) gets the same drawing
  treesOf(o.set, o.cast);
  return {
    id: o.id,
    name: o.name,
    description: o.set.what,
    category: 'form',
    tags: ['painted', 'drawn'],
    params,
    // a printed finish over it would flatten the paint
    prefersClean: true,
    create(init) {
      return play(place, init.renderer, init.shared, init.width, init.height);
    },
  };
}

function play(place: Place, renderer: THREE.WebGLRenderer, shared: SharedResources, w0: number, h0: number): PaintedInstance {
  let player: Player | null = null;
  let over = false;
  place.on++;
  let size = { w: w0, h: h0 };
  if (w0 > 16 && h0 > 16) {
    const shelf = shelfOf(place, renderer);
    spell(place, shelf, w0, h0);
    void shelf.want(w0, h0);
    void get().check();
  }
  function get(): Player {
    const shelf = shelfOf(place, renderer);
    // (the pictures were put away under it: the graphics card came back, or the set was forgotten while on)
    if (player && player.shelf !== shelf) {
      player.dispose();
      player = null;
    }
    return (player ??= new Player(place.set, place.cast, place.style, shelf, letteringOf(place, shelf), renderer, shared));
  }
  const options: PlayOptions = { shot: 0, through: 0, hand: 1 };
  return {
    render(frame, target) {
      if (renderer.getContext().isContextLost()) return;
      const p = get();
      size = { w: frame.width, h: frame.height };
      p.shelf.seen = true;
      spell(place, p.shelf, size.w, size.h);
      void p.shelf.want(size.w, size.h);
      void p.check();
      options.hand = num(frame.params, 'hand', 1);
      options.shot = num(frame.params, 'shot', 0);
      options.through = num(frame.params, 'through', 0);
      p.render(frame, target, options, place.id);
    },
    async prepare(_t, frame) {
      const p = get();
      const { x, y } = size.w > 16 ? { x: size.w, y: size.h } : sizeOf(renderer);
      spell(place, p.shelf, x, y);
      await patiently(Promise.all([p.shelf.want(x, y, true), p.check()]), frame);
    },
    player: get,
    shelf: () => shelfOf(place, renderer),
    dispose() {
      if (over) return;
      over = true;
      player?.dispose();
      player = null;
      if (--place.on <= 0 && place.gone) empty(place);
    },
  };
}

function empty(p: Place) {
  for (const s of p.shelves.values()) s.dispose();
  p.shelves.clear();
}

/**
 * Paint everything a set needs in slices of a few ms, so a playing song plays on. Called ahead by the pipeline.
 * Safe to call again: the same work isn't done twice. `size` (px): what it will be shown at, when known.
 */
export function warm(sceneId: string, renderer: THREE.WebGLRenderer, size?: { w: number; h: number; hurry?: boolean }): Promise<void> {
  const p = places.get(sceneId);
  if (!p) return Promise.resolve();
  const s = size ? { x: size.w, y: size.h } : sizeOf(renderer);
  const shelf = shelfOf(p, renderer);
  spell(p, shelf, s.x, s.y);
  return shelf.want(s.x, s.y, size?.hurry);
}

export function forget(sceneId: string): void {
  const p = places.get(sceneId);
  if (!p) return;
  places.delete(sceneId);
  p.gone = true;
  if (p.on <= 0) empty(p);
}

/** bytes of pictures a set holds on a renderer */
export function bytesOf(sceneId: string, renderer: THREE.WebGLRenderer): number {
  return places.get(sceneId)?.shelves.get(renderer)?.bytes ?? 0;
}
