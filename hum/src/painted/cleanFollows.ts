/**
 * What follows the words as they are written (format.ts Item.follows): a hand with a brush, a lamp, a bird.
 *
 *   cleanFollows   as it is written on an item: where its point is, what it bends at
 *   checkFollows   in a finished place: is there such a surface, and does the point get there?
 *
 * A member of the cast is drawn once for all places, so its arm may name a surface only some of them have:
 * that can only be checked in the place, and where there is none the arm just hangs.
 */
import { get, isObj, oneOf, slug, text, xy, type Faults } from './clean';
import { CAST, type Item, type PaintedSet, type Quad, type XY } from './format';

type Follows = NonNullable<Item['follows']>;

const long = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const within = (items: Item[] | undefined): Item[] => (items ?? []).flatMap((i) => [i, ...within(i.items)]);
/** an item's id may have been changed when the name was taken */
const named = (items: Item[], id: string) => items.find((i) => i.id === id) ?? items.find((i) => i.id.startsWith(`${id}-`) && /^-\d+$/.test(i.id.slice(id.length)));

/** `it`: the item as it is so far, with what is in it. `cast`: for one that stands for a member of it */
export function cleanFollows(raw: unknown, it: Item, cast: Record<string, Item> | null, f: Faults): Follows | undefined {
  if (raw === undefined || raw === null) return undefined;
  const where = `"${it.id}"`;
  const surface = isObj(raw) ? slug(raw.surface, '') : '';
  const tip = isObj(raw) ? xy(raw.tip, 3000) : undefined;
  if (!isObj(raw) || !surface || !tip) {
    f.say(`${where} follows the words, but doesn't say on which surface or with which point of it: follows { surface, tip: [x, y], how, joint? }.`);
    return undefined;
  }
  if (it.many && it.many.n > 1) {
    f.say(`${where} follows the words and is drawn many times: only one thing can write.`);
    return undefined;
  }
  let how = oneOf(raw.how, ['touch', 'point', 'carry'] as const, 'touch');
  const pivot = it.pivot ?? [0, 0];
  if (how !== 'carry' && long(tip, pivot) < 10) {
    f.say(`${where} follows the words, but its tip is at its pivot, so there is nothing to reach with: tip is the end of the brush or the finger, pivot the shoulder. It is carried there whole instead.`);
    how = 'carry';
  }
  const said = text(raw.joint, 48);
  const member = it.id.startsWith(CAST) && cast ? get(cast, it.id.slice(CAST.length)) : undefined;
  const joint = said ? named(within(member ? [member] : it.items), said) : undefined;
  if (said && !joint) f.say(`${where} bends at "${said.slice(0, 30)}", which is not an item in it; it reaches without bending.`);
  return { surface, tip, how, ...(joint && how === 'touch' ? { joint: joint.id } : {}) };
}

/** a point in an item's own space, in the space it stands in (as stage/tree.ts puts it there, with nothing moving) */
function out(item: Item, [x, y]: XY): XY {
  const [px, py] = item.pivot ?? [0, 0];
  const r = ((item.turn ?? 0) * Math.PI) / 180;
  const s = item.size ?? 1;
  const u = (x - px) * s * (item.flip ? -1 : 1);
  const v = (y - py) * s;
  const at = item.at ?? [0, 0];
  return [at[0] + px + u * Math.cos(r) - v * Math.sin(r), at[1] + py + u * Math.sin(r) + v * Math.cos(r)];
}

/** the nearest a surface comes to a point: 0 inside it */
function away(q: Quad, p: XY): number {
  let inside = true;
  let near = Infinity;
  q.forEach((a, i) => {
    const b = q[(i + 1) % 4];
    const d: XY = [b[0] - a[0], b[1] - a[1]];
    if (d[0] * (p[1] - a[1]) - d[1] * (p[0] - a[0]) < 0) inside = false;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1)));
    near = Math.min(near, long(p, [a[0] + d[0] * t, a[1] + d[1] * t]));
  });
  return inside ? 0 : near;
}

/** what can't follow stops doing so, in the place itself (it has just been built, so it is changed where it stands) */
export function checkFollows(set: PaintedSet, f: Faults) {
  // `taken`: the surface that whoever holds these items goes along as it writes
  const walk = (items: Item[], up: (p: XY) => XY, taken = '') => {
    for (const it of items) {
      const mine = (p: XY) => up(out(it, p));
      if (it.follows) {
        const { surface, tip, how } = it.follows;
        const on = set.surfaces?.find((s) => s.id === surface);
        if (!on) {
          f.say(`"${it.id}" follows the words on "${surface}", which this place doesn't have (${(set.surfaces ?? []).map((s) => s.id).join(', ') || 'it has no surfaces'}).`);
          delete it.follows;
        } else if (how === 'touch' && taken !== surface) {
          // (an arm whose owner walks along the surface gets there, wherever it stands at rest)
          const from = mine(it.pivot ?? [0, 0]);
          const reach = long(from, mine(tip));
          const gap = away(on.quad, from);
          if (gap > reach) {
            f.say(`"${it.id}" should write on "${surface}" but its point reaches ${Math.round(reach)} from its pivot and the surface is ${Math.round(gap)} away: put it nearer, or the arm longer.`);
            delete it.follows;
          }
        }
      }
      if (it.items) walk(it.items, mine, it.follows?.how === 'carry' ? it.follows.surface : taken);
    }
  };
  for (const l of set.layers) if (l.kind === 'drawn') walk(l.items, (p) => p);
}
