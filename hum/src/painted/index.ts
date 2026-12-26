/**
 * Painted worlds: a song drawn from scratch (docs/PAINTED.md). What the rest of the app needs of them.
 *
 *   make.ts     the job, and what the screens read
 *   keep.ts     what is drawn, put away in this browser
 *   scenes.ts   the places as scenes, painted ahead of their part
 *   direct.ts   the video plan that plays them; play.ts puts it on
 *   look.ts     a place looked at off to the side
 */
export { cleanGiven, drawnPlan, openPainted, usePainting, worldFor } from './make';
export { isPainted, paintedLooks, paintedPlan } from './looks';
