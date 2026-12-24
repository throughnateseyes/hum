import type { PrepareContext } from '../core/types';

/** wait for part of a frame: as part of drawing it, or held for once a busy computer takes over a second (the picture is wrong without it) */
export async function patiently(p: Promise<unknown>, frame: PrepareContext) {
  let done = false;
  const q = p.finally(() => (done = true));
  let late: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([q, new Promise((r) => (late = setTimeout(r, 1000)))]);
  clearTimeout(late);
  if (!done) await frame.hold(q);
}
