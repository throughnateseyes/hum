/** What a surface is painted with, so that words can go under paint of its own colour. */
import type { PaintedSet, Shape, Style, Surface, XY } from '../format';
import { pathBox, pointsOf, readPath } from './path';
import { boxOf, ONE, type Mat, type Node } from './tree';

export interface Ground {
  colour: string;
  paint: string;
  /** it runs into another colour: which way, and where on the page that starts and ends (measured along that way) */
  into?: { colour: string; angle: number; from: number; to: number };
}

/** how far a path goes along a direction */
function reach(d: string, angle: number, m: Mat): [number, number] {
  const b = boxOf(m, pathBox(d) ?? [0, 0, 1, 1]);
  const [c, n] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
  const at = [[b[0], b[1]], [b[0] + b[2], b[1]], [b[0], b[1] + b[3]], [b[0] + b[2], b[1] + b[3]]].map(([x, y]) => x * c + y * n);
  return [Math.min(...at), Math.max(...at)];
}
/** a stroke of it at its own place, with the colour the surface has there */
export function fillOn(g: Ground, d: string): NonNullable<Shape['fill']> {
  if (!g.into) return { colour: g.colour, paint: g.paint };
  const { colour, angle } = g.into;
  const [lo, hi] = reach(d, angle, ONE);
  const share = (p: number) => (p - lo) / Math.max(1, hi - lo);
  return { colour: g.colour, paint: g.paint, into: { colour, angle, from: share(g.into.from), to: share(g.into.to) } };
}

const lines = new Map<string, XY[][]>();
const linesOf = (d: string) => {
  let l = lines.get(d);
  if (!l) {
    if (lines.size > 4000) lines.clear();
    const p = readPath(d);
    lines.set(d, (l = p ? pointsOf(p.segs, 8) : []));
  }
  return l;
};
/** is a point inside a path (wound round it at least once) */
function inside(d: string, [x, y]: XY): boolean {
  let wound = 0;
  for (const p of linesOf(d)) {
    for (let i = 0; i < p.length; i++) {
      const [ax, ay] = p[i];
      const [bx, by] = p[(i + 1) % p.length];
      if (ay <= y !== by <= y) {
        const at = ax + ((y - ay) / (by - ay)) * (bx - ax);
        if (at > x) wound += by > ay ? 1 : -1;
      }
    }
  }
  return wound !== 0;
}

function groundIn(s: Shape, m: Mat): Ground {
  const { colour, paint, into } = s.fill!;
  if (!into) return { colour, paint };
  // (a wall that stands turned turns its colours with it)
  const angle = into.angle + (Math.atan2(m[1], m[0]) * 180) / Math.PI;
  const [lo, hi] = reach(s.d, angle, m);
  return { colour, paint, into: { colour: into.colour, angle, from: lo + (hi - lo) * (into.from ?? 0), to: lo + (hi - lo) * (into.to ?? 1) } };
}

/** paints that hide what is under them, the best first */
const HIDES = ['gouache', 'oil', 'flat', 'paper', 'spray', 'crayon', 'ink', 'marker', 'pencil', 'wash'];

/**
 * The colour that lies uppermost over most of a quad, of what is painted before the words: big shapes that are
 * always there. A layer that isn't drawn (a sky, water) says nothing, and what is behind it is asked.
 */
export function groundOf(set: PaintedSet, style: Style, trees: Node[][], s: Surface, tall: boolean): Ground {
  const q = (tall && s.tall) || s.quad;
  const spots: XY[] = [];
  for (const u of [0.15, 0.5, 0.85])
    for (const v of [0.2, 0.5, 0.8]) {
      const top: XY = [q[0][0] + (q[1][0] - q[0][0]) * u, q[0][1] + (q[1][1] - q[0][1]) * u];
      const low: XY = [q[3][0] + (q[2][0] - q[3][0]) * u, q[3][1] + (q[2][1] - q[3][1]) * u];
      spots.push([top[0] + (low[0] - top[0]) * v, top[1] + (low[1] - top[1]) * v]);
    }
  const found: (Ground | null)[] = spots.map(() => null);
  const upto = set.layers.findIndex((l) => l.id === s.layer);
  let done = false;
  const look = (n: Node) => {
    if (done) return;
    if (s.behind && n.item.id === s.behind) {
      done = true;
      return;
    }
    // (what comes, goes or is one of many is not the wall)
    if (n.item.when || n.item.faint !== undefined || n.copies) return;
    const leaf = n.leaves[0];
    if (leaf) {
      const [a, b, c, d, e, f] = leaf.rest;
      const det = a * d - b * c || 1e-6;
      spots.forEach((p, i) => {
        const x = p[0] - e;
        const y = p[1] - f;
        const at: XY = [(d * x - c * y) / det, (a * y - b * x) / det];
        for (const sh of leaf.shapes) if (sh.fill && !sh.cut && (sh.fill.opacity ?? 1) > 0.55 && inside(sh.d, at)) found[i] = groundIn(sh, leaf.rest);
      });
    }
    n.kids.forEach(look);
  };
  for (let i = 0; i <= upto && !done; i++) if (set.layers[i].kind === 'drawn') trees[i].forEach(look);
  const votes = new Map<string, { n: number; g: Ground }>();
  for (const f of found) {
    if (!f) continue;
    const k = `${f.colour}|${f.paint}`;
    votes.set(k, { n: (votes.get(k)?.n ?? 0) + 1, g: f });
  }
  const best = [...votes.values()].sort((a, b) => b.n - a.n)[0]?.g ?? { colour: Object.hasOwn(style.colours, set.air.colour) ? set.air.colour : Object.keys(style.colours)[0], paint: '' };
  const hides = (id: string) => {
    const p = style.paints[id];
    return !!p && (p.opacity ?? 1) >= 0.85 && HIDES.indexOf(p.kind) < 4;
  };
  if (hides(best.paint)) return best;
  const full = Object.entries(style.paints).sort(([, a], [, b]) => HIDES.indexOf(a.kind) - HIDES.indexOf(b.kind) || (b.opacity ?? 1) - (a.opacity ?? 1))[0]?.[0];
  return { ...best, paint: full ?? best.paint };
}
