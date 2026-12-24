/**
 * Where in a video the person's footage is shown in a place (src/scenes/reel: a great screen over a square,
 * a projector's beam) instead of filling the frame. It is their footage all the same, so it takes the turn of
 * footage parts and never of a graphic look. Once in a song is a sight, twice is a habit:
 *
 *   the build and the drop it leads to, since a place changes on a drop
 *   or, in a song without a strong drop, the end
 *
 * Worked out from the song and its parts alone, so the same video always has it in the same seconds.
 */

/** a part as this needs to know it */
export interface PlacePart {
  start: number;
  end: number;
  /** a footage look fills the frame here (only these may be taken) */
  footage: boolean;
  /** it already plays in a place */
  place: boolean;
  /** how hard the song lands where it starts, 0..1 */
  drop: number;
}

/** a drop a place answers to (the same as the places' own, scenes/reel/song.ts) */
const LANDS = 0.35;
/** seconds of build before the drop, and of the drop itself: enough to see where we are, then what happens to it */
const BEFORE = [2.4, 7] as const;
const AFTER = [2, 6] as const;
/** an ending long enough to look round in, and never a long stretch of one thing */
const ENDING = [4, 12] as const;
/** the most of a song it may have */
const SHARE = 0.25;

/** the first and last part shown in a place, or null: nothing in this video asks for it */
export function placeRun(parts: PlacePart[]): [number, number] | null {
  const n = parts.length;
  // (one that was planned already is the one this video has)
  if (n < 5 || parts.some((p) => p.place)) return null;
  const total = parts[n - 1].end - parts[0].start;
  const long = (i: number, j: number) => parts[j].end - parts[i].start;
  const fits = (i: number, j: number) => long(i, j) <= total * SHARE;

  const drops = parts.map((_, i) => i).filter((i) => i > 0 && parts[i].drop >= LANDS && parts[i].footage).sort((a, b) => parts[b].drop - parts[a].drop || a - b);
  for (const d of drops) {
    // back over the build, never over another drop and never to the very first sight of the video
    let i = d;
    while (i - 1 > 0 && parts[i - 1].footage && long(i - 1, d - 1) <= BEFORE[1]) {
      i--;
      if (parts[i].drop >= LANDS) break;
    }
    let j = d;
    while (long(d, j) < AFTER[0] && j + 1 < n && parts[j + 1].footage && parts[j + 1].drop < LANDS) j++;
    if (i < d && long(i, d - 1) >= BEFORE[0] && long(d, j) >= AFTER[0] && long(d, j) <= AFTER[1] && fits(i, j)) return [i, j];
  }
  // the end: a song that lands hard somewhere keeps its picture to the last
  if (drops.length) return null;
  const e = n - 1;
  let i = e;
  while (i > 1 && long(i, e) < ENDING[0] && parts[i - 1].footage) i--;
  if (parts[e].footage && long(i, e) >= ENDING[0] && long(i, e) <= ENDING[1] && fits(i, e)) return [i, e];
  return null;
}

/** the looks with that stretch in a place: `choose` says which look, from the last part of it. As they were when none fits */
export function withPlace(looks: (string | null)[], parts: PlacePart[], choose: (part: number) => string | undefined): (string | null)[] {
  const run = placeRun(parts);
  const id = run ? choose(run[1]) : undefined;
  return run && id ? looks.map((x, i) => (i >= run[0] && i <= run[1] ? id : x)) : looks;
}
