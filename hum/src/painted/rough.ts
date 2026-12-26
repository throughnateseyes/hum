/**
 * The rough cut: a place in a few big shapes, playing like a finished one.
 *
 *   roughSet    a blocked-in place → an ordinary PaintedSet, in the style's own colours on its own paper. It
 *               plays, is checked and is exported like any other, so the whole song can be watched with its
 *               real words, camera and story before anything dear is drawn
 *   onStage     a world with every place that isn't drawn yet standing in as its rough
 *   agreed      a finished drawing of a place holds what was said yes to: its shots and where its words are
 */
import { bestCover } from './cleanWords';
import type { Block, Box, Item, Layer, Move, PaintedSet, PaintedWorld, RoughSet, SetBrief, Style, Surface, XY } from './format';
import { pathBox } from './stage/path';

/** a share of the song so short that it reads as a cut */
const AT_ONCE = 0.004;

/** it comes and goes at shares of the song: what is there from the start doesn't arrive, what stays to the end doesn't leave */
function during([from, to]: XY): Pick<Item, 'moves' | 'faint'> {
  const moves: Move[] = [];
  const comes = from > 0.005;
  if (comes) moves.push({ do: 'fade', by: 1, on: { of: 'story', from, to: Math.min(1, from + AT_ONCE) } });
  if (to < 0.995) moves.push({ do: 'fade', by: -1, on: { of: 'story', from: to, to: Math.min(1, to + AT_ONCE) } });
  return moves.length ? { moves, ...(comes ? { faint: 0 } : {}) } : {};
}

function layerOf(b: Block, paint: string): Layer {
  return { id: b.id, kind: 'drawn', z: b.z, air: 0, items: [{ id: `${b.id}-block`, shapes: [{ d: b.d, fill: { colour: b.colour, paint } }], ...(b.during ? during(b.during) : {}) }] };
}

/** what is written on something goes when that goes */
function withIts(s: Surface, blocks: Block[]): Surface {
  const gone = blocks.find((b) => b.id === s.layer)?.during;
  const leaves = gone && during(gone).moves?.filter((m) => m.do === 'fade' && (m.by ?? 0) < 0);
  return leaves?.length && !s.moves?.length ? { ...s, moves: leaves } : s;
}

/** `place`: what the board says about it, for its name */
export function roughSet(r: RoughSet, style: Style, place?: Pick<SetBrief, 'name' | 'brief' | 'changes'>): PaintedSet {
  const paint = bestCover(style);
  const far = r.blocks[0];
  return {
    id: r.id,
    name: place?.name ?? r.id,
    what: place?.brief.split(/(?<=[.!?])\s/)[0].slice(0, 300) ?? '',
    changes: place?.changes.slice(0, 600) ?? '',
    light: r.light,
    // (the farthest shape is what words and panels are set against)
    air: { colour: far?.colour ?? r.light.dark, amount: 0 },
    layers: r.blocks.map((b) => layerOf(b, paint)),
    shots: r.shots,
    ...(r.surfaces.length ? { surfaces: r.surfaces.map((s) => withIts(s, r.blocks)) } : {}),
  };
}

/** every place, drawn or blocked in, in the order of the board. (What is kept with the song has only the drawn ones in `sets`.) */
export function onStage(w: PaintedWorld): PaintedWorld {
  if (!w.rough?.length) return w;
  const sets = [...w.sets];
  for (const r of w.rough) if (!sets.some((s) => s.id === r.id)) sets.push(roughOf(r, w));
  return { ...w, sets };
}

/** the same rough gives the same set, so a place that didn't change isn't painted again */
const made = new WeakMap<RoughSet, { style: Style; set: PaintedSet }>();
function roughOf(r: RoughSet, w: PaintedWorld): PaintedSet {
  const had = made.get(r);
  if (had?.style === w.pitch.style) return had.set;
  const set = roughSet(r, w.pitch.style, w.board.sets.find((s) => s.id === r.id));
  made.set(r, { style: w.pitch.style, set });
  return set;
}

/**
 * The drawing keeps the shots and the surfaces of the rough cut, whatever it says itself: they were watched
 * with the song and said yes to. It decides only which of its layers a surface is on and what stands in
 * front of it, what the words are written with there, and how they move. And what doesn't fit is said.
 */
export function agreed(set: PaintedSet, r: RoughSet): { set: PaintedSet; faults: string[] } {
  const faults: string[] = [];
  const surfaces = r.surfaces.map((s): Surface => {
    const own = set.surfaces?.find((x) => x.id === s.id);
    const z = r.blocks.find((b) => b.id === s.layer)?.z ?? 0;
    const named = set.layers.find((l) => l.id === (own?.layer ?? s.layer));
    const near = set.layers.reduce((a, b) => (Math.abs(b.z - z) < Math.abs(a.z - z) ? b : a));
    // a wall that was drawn deeper or nearer than agreed slides away from where the camera looks for it
    const on = named && (own || Math.abs(named.z - z) < 0.5) ? named : near;
    if (!own) faults.push(`The place for words "${s.id}" (${s.what.slice(0, 80)}) isn't in the drawing's surfaces; layer "${on.id}" was taken for it.`);
    if (Math.abs(on.z - z) > Math.max(0.15, Math.abs(z) * 0.3)) faults.push(`The words "${s.id}" were agreed at depth ${z} and are drawn on layer "${on.id}" at depth ${on.z}: the camera will miss them. Put what they are on at z ${z}.`);
    const { behind: _behind, ...rest } = s;
    return { ...rest, layer: on.id, ...(own?.behind && on.id === own.layer ? { behind: own.behind } : {}), ...(own?.paint ? { paint: own.paint } : {}), ...(own?.moves ? { moves: own.moves } : {}), ...(own?.shadow ? { shadow: own.shadow } : {}) };
  });
  const { surfaces: _own, ...rest } = set;
  return { set: { ...rest, shots: r.shots, ...(surfaces.length ? { surfaces } : {}) }, faults };
}

/** where the layers of a drawn place are, for blocking in the place whose picture there is already */
export function outlineOf(set: PaintedSet): { id: string; z: number; box: Box | null }[] {
  return set.layers.map((l) => {
    // (what stands somewhere of its own is left out: only the big fixed things are asked about)
    const shapes = l.kind === 'drawn' ? l.items.flatMap((i) => (i.at ? [] : (i.shapes ?? []))) : [];
    const boxes = shapes.map((s) => pathBox(s.d)).filter((b) => b !== null);
    if (!boxes.length) return { id: l.id, z: l.z, box: null };
    const x = Math.min(...boxes.map((b) => b[0]));
    const y = Math.min(...boxes.map((b) => b[1]));
    return { id: l.id, z: l.z, box: [x, y, Math.max(...boxes.map((b) => b[0] + b[2])) - x, Math.max(...boxes.map((b) => b[1] + b[3])) - y] };
  });
}
