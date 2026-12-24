/**
 * How a clip moves and what happens in it. It is read in the same pass that logs the clip (src/log), by
 * the clip's content, so a clip is gone through once ever. Nothing is sent anywhere.
 */
import type { ClipAsset } from '../core/types';
import { logClip } from '../log/read';
import type { ClipMotion } from './types';

export { standAside } from '../log/read';

const known = new Map<string, ClipMotion>();

/** how a clip moves, if it has been read */
export const motionOf = (id: string): ClipMotion | undefined => known.get(id);

/** how a clip moves; null when it can't be read. One reading at a time; asked for twice, it is read once. */
export async function readMotion(c: Pick<ClipAsset, 'id' | 'url' | 'file' | 'duration' | 'width' | 'height'>): Promise<ClipMotion | null> {
  const got = await logClip(c);
  if (got) known.set(c.id, got.motion);
  return got?.motion ?? null;
}
/** Read several clips, one after the other. Stops waiting (the reading itself carries on) when `signal` says so. */
export async function readMotions(clips: ClipAsset[], signal?: AbortSignal, say?: (done: number, of: number) => void): Promise<void> {
  let done = 0;
  const all = Promise.all(
    clips.map(async (c) => {
      await readMotion(c);
      say?.(++done, clips.length);
    }),
  );
  if (!signal) return void (await all);
  let stop = () => {};
  const cancelled = new Promise<never>((_, no) => {
    stop = () => no(new DOMException('Cancelled', 'AbortError'));
    if (signal.aborted) stop();
    signal.addEventListener('abort', stop);
  });
  try {
    await Promise.race([all, cancelled]);
  } finally {
    signal.removeEventListener('abort', stop);
  }
}
