/**
 * Which of the person's files show nearly the same thing: photos taken in a row, a clip added twice, two
 * takes of one view. Worked out from the tiny pictures in their logs, by shape and not by colour, so a
 * graded copy counts too. Pure.
 */
import { heldOf, unpackSmall, type Small } from './cuts';

/** a file, with a few tiny pictures of each of its takes (one take for a photo) */
export interface AlikeIn {
  id: string;
  /** wide, tall or square: only pictures of one shape are held against each other */
  shape: number;
  takes: { seconds: number; prints: Uint8Array[] }[];
}

/** the groups found: a name for every take that has company (missing: it stands alone), and for a file that is mostly one with another */
export type Alike = Record<string, { like?: string; takes: (string | undefined)[] }>;

/** this much of one picture in another, and they are the same view (different places come to a quarter at the most) */
const SAME = 0.5;
/** this much of a file's length shared with another, and the files are the same thing */
const MOSTLY = 0.6;

const same = (a: Small, b: Small) => Math.abs(a.mean - b.mean) < 0.45 && Math.min(heldOf(a, b), heldOf(b, a)) >= SAME;

export function groupAlike(files: AlikeIn[]): Alike {
  const all = files.flatMap((f) => f.takes.map((t, k) => ({ f, k, t, pics: t.prints.map(unpackSmall).filter((p) => p.dev > 0.03) })));
  const up = all.map((_, i) => i);
  const root = (i: number): number => (up[i] === i ? i : (up[i] = root(up[i])));
  const alike = (a: (typeof all)[number], b: (typeof all)[number]) => {
    const [few, many] = a.pics.length <= b.pics.length ? [a.pics, b.pics] : [b.pics, a.pics];
    if (!few.length) return false;
    // most of the pictures of the one with fewer are found in the other
    let n = 0;
    for (const p of few) if (many.some((q) => same(p, q))) n++;
    return n >= few.length * 0.6;
  };
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++) if (all[i].f.shape === all[j].f.shape && root(i) !== root(j) && alike(all[i], all[j])) up[Math.max(root(i), root(j))] = Math.min(root(i), root(j));
  const size = new Map<number, number>();
  all.forEach((_, i) => size.set(root(i), (size.get(root(i)) ?? 0) + 1));
  // a group is called after the first file in it (files come in the order they were added)
  const nameOf = (i: number) => ((size.get(root(i)) ?? 0) > 1 ? `${all[root(i)].f.id}/${all[root(i)].k}` : undefined);
  const out: Alike = {};
  files.forEach((f) => (out[f.id] = { takes: [] }));
  all.forEach((x, i) => (out[x.f.id].takes[x.k] = nameOf(i)));
  // whole files: each mostly made of what the other shows
  const long = (f: AlikeIn) => f.takes.reduce((s, t) => s + Math.max(0.1, t.seconds), 0);
  const shared = (a: AlikeIn, b: AlikeIn) => {
    const theirs = new Set(out[b.id].takes.filter(Boolean));
    return a.takes.reduce((s, t, k) => s + (theirs.has(out[a.id].takes[k]) ? Math.max(0.1, t.seconds) : 0), 0) / long(a);
  };
  files.forEach((a, i) => {
    for (const b of files.slice(i + 1)) {
      if (out[b.id].like || shared(a, b) < MOSTLY || shared(b, a) < MOSTLY) continue;
      out[a.id].like ??= a.id;
      out[b.id].like = out[a.id].like;
    }
  });
  return out;
}
