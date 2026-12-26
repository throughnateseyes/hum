/**
 * Can every line be read, and what can be put right about it for nothing (letters/check.ts, letters/mend.ts)?
 * `only`: the lines written in this place. The world comes back with its surfaces, shots and stagings mended.
 */
import type { TrackAnalysis } from '../core/types';
import { useStudio } from '../state/store';
import type { PaintedWorld } from './format';
import type { Unread } from './keep';
import type { LookRoom } from './look';

export async function readable(world: PaintedWorld, a: TrackAnalysis, room: LookRoom | null, only?: string): Promise<{ world: PaintedWorld; left: Unread[] }> {
  const { lyrics } = useStudio.getState();
  const all = world.board.words ?? [];
  const words = only ? all.filter((w) => w.set === only) : all;
  if (!lyrics?.synced || !words.length) return { world, left: [] };
  const { mendWords } = await import('./letters/mend');
  const { song, changes, left } = await mendWords({ world: { ...world, board: { ...world.board, words } }, analysis: a, lyrics }, room);
  if (import.meta.env.DEV && changes.length) console.info(`[painted] put right so that the words can be read${only ? ` in "${only}"` : ''}:`, changes.join('\n'));
  const now = [...all.filter((w) => !words.includes(w)), ...(song.world.board.words ?? [])].sort((x, y) => x.line - y.line);
  return {
    world: { ...world, sets: song.world.sets, board: { ...world.board, words: now } },
    left: left.map(({ line, set, shape, what, mend }) => ({ line, set, shape, what, mend })),
  };
}
