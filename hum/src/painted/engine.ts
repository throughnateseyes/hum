/**
 * The parts of drawing that are only loaded once a song is drawn (or a drawn one is opened): the painter,
 * the stage and the checks on what Claude writes. Everything here goes through this one door.
 */
import type * as THREE from 'three';
import type { SceneDef, SceneInstance } from '../core/types';
import type { Board, Box, Item, PaintedSet, PaintedWorld, Pitch, SongBrief, Style } from './format';

export interface Engine {
  paintedScene(o: { id: string; name: string; style: Style; set: PaintedSet; cast: Record<string, Item> }): SceneDef;
  warm(sceneId: string, renderer: THREE.WebGLRenderer, size?: { w: number; h: number }): Promise<void>;
  /** (it can only be warmed again after a new `paintedScene`) */
  forget(sceneId: string): void;
  isPaintedInstance(i: SceneInstance): i is SceneInstance & { player(): { readonly errors: string[] } };
  bytesOf(sceneId: string, renderer: THREE.WebGLRenderer): number;
  frameBox(set: PaintedSet, shot: number, through: number, aspect: number, cast?: Record<string, Item>): Box;
  fitOf(set: PaintedSet, shot: number, through: number, aspect: number, cast?: Record<string, Item>): { held: number };
  cleanBrief(raw: unknown): { brief: SongBrief; faults: string[] } | null;
  cleanPitch(raw: unknown): { pitch: Pitch; faults: string[] } | null;
  cleanBoard(raw: unknown): { board: Board; faults: string[] } | null;
  cleanItem(raw: unknown, style: Style): { item: Item; faults: string[] } | null;
  cleanSet(raw: unknown, style: Style, cast: Record<string, Item>): { set: PaintedSet; faults: string[] } | null;
  cleanWorld(raw: unknown): { world: PaintedWorld; faults: string[] } | null;
}

let loading: Promise<Engine> | null = null;
export function engine(): Promise<Engine> {
  return (loading ??= load().catch((e: unknown) => {
    loading = null;
    throw e;
  }));
}

async function load(): Promise<Engine> {
  const [stage, clean, shots] = await Promise.all([import('./stage'), import('./clean'), import('./shots')]);
  return { ...stage, ...clean, ...shots };
}
