/**
 * The log of the person's footage: a clip's own shots, how good each second is, and which files show
 * nearly the same thing. Measured in this browser; it needs nobody's notes.
 *
 *   cuts.ts    where a clip's own shots begin and end
 *   look.ts    how good one picture is
 *   takes.ts   the two put together: a clip's log
 *   set.ts     files that are nearly the same
 *   read.ts    going through the files (log.worker.ts, or seek.ts) and keeping what was found
 *   stay.ts    keeping a stretch of a clip inside one of its shots
 */
export type { ClipLog, LoggedTake, PhotoLog } from './types';
export { allLogged, clipLogOf, logClip, logOf, type MediaLog } from './read';
export { bestSeconds, clearParts, hiddenIn, stayClear, stayIn, takeAt } from './stay';
