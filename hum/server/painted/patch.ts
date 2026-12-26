/** Small things done to a drawing as data on the server: changes put in, and what a member of the cast measures. Nothing here trusts its input; src/painted/clean.ts has the last word */
type Obj = Record<string, unknown>;
export const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const objs = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);
const DEEP = 8;

/** Claude now and then hands a big object over as text with the JSON inside it */
export function open(v: unknown): unknown {
  if (typeof v !== 'string' || !/^\s*[[{]/.test(v)) return v;
  try {
    return JSON.parse(v) as unknown;
  } catch {
    return v;
  }
}
/** the same for each field of an answer */
export const openAll = (v: unknown): Obj | null => {
  const o = open(v);
  return isObj(o) ? Object.fromEntries(Object.entries(o).map(([k, x]) => [k, open(x)])) : null;
};

/** `item` in place of the one with its id, or null when there is none */
function swap(items: Obj[], item: Obj, deep = 0): Obj[] | null {
  const at = items.findIndex((i) => i.id === item.id);
  if (at >= 0) return items.map((i, n) => (n === at ? item : i));
  if (deep > DEEP) return null;
  for (let n = 0; n < items.length; n++) {
    const inner = swap(objs(items[n].items), item, deep + 1);
    if (inner) return items.map((i, m) => (m === n ? { ...i, items: inner } : i));
  }
  return null;
}
const without = (items: Obj[], gone: Set<unknown>, deep = 0): Obj[] =>
  items.filter((i) => !gone.has(i.id)).map((i) => (deep < DEEP && Array.isArray(i.items) ? { ...i, items: without(objs(i.items), gone, deep + 1) } : i));

const zOf = (l: Obj) => (typeof l.z === 'number' && Number.isFinite(l.z) ? l.z : 0);

/** the place with the changes in it. A patch that changes nothing gives null */
export function withPatch(set: Obj, raw: unknown): Obj | null {
  const p = openAll(raw);
  if (!p) return null;
  if (isObj(p.set) && objs(p.set.layers).length) return { ...set, ...p.set, id: set.id };
  let layers = objs(set.layers);
  let changed = false;
  const gone = new Set(Array.isArray(p.remove) ? p.remove : []);
  if (gone.size) {
    layers = layers.filter((l) => !gone.has(l.id)).map((l) => (l.kind === 'drawn' ? { ...l, items: without(objs(l.items), gone) } : l));
    changed = true;
  }
  for (const l of objs(p.layers)) {
    if (typeof l.id !== 'string') continue;
    const at = layers.findIndex((x) => x.id === l.id);
    if (at >= 0) layers = layers.map((x, n) => (n === at ? { ...l, z: l.z ?? x.z, kind: l.kind ?? x.kind } : x));
    else {
      // far to near: before the first one that is nearer
      const before = layers.findIndex((x) => zOf(x) < zOf(l));
      layers = before < 0 ? [...layers, l] : [...layers.slice(0, before), l, ...layers.slice(before)];
    }
    changed = true;
  }
  for (const c of objs(p.items)) {
    const item = open(c.item);
    if (!isObj(item)) continue;
    layers = layers.map((l) => (l.id === c.layer && l.kind === 'drawn' ? { ...l, items: swap(objs(l.items), item) ?? [...objs(l.items), item] } : l));
    changed = true;
  }
  const rest: Obj = {};
  if (isObj(p.light)) rest.light = { ...(isObj(set.light) ? set.light : {}), ...p.light };
  if (isObj(p.air)) rest.air = { ...(isObj(set.air) ? set.air : {}), ...p.air };
  if (objs(p.shots).length) rest.shots = objs(p.shots);
  // (where the words are was agreed: a surface is only moved to another layer or behind something else)
  const moved = objs(p.surfaces);
  if (moved.length && Array.isArray(set.surfaces)) rest.surfaces = objs(set.surfaces).map((x) => ({ ...x, ...(moved.find((m) => m.id === x.id) ?? {}) }));
  return changed || Object.keys(rest).length ? { ...set, ...rest, layers } : null;
}

/* ───────────────────────── how large a thing is ───────────────────────── */

type Span = [number, number, number, number];
const NUMBERS: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };

/** the points a path goes through and is pulled to: its box, a little too large at worst */
function pointsOf(d: string): [number, number][] {
  const out: [number, number][] = [];
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  for (const [, letter, tail] of d.slice(0, 20_000).matchAll(/([MLHVCSQTAZ])([^MLHVCSQTAZ]*)/gi)) {
    const k = letter.toLowerCase();
    const rel = letter === k;
    const n = (tail.match(/-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/gi) ?? []).map(Number);
    if (k === 'z') {
      x = sx;
      y = sy;
      continue;
    }
    for (let i = 0; i + NUMBERS[k] <= n.length; i += NUMBERS[k]) {
      const bx = rel ? x : 0;
      const by = rel ? y : 0;
      if (k === 'h') x = bx + n[i];
      else if (k === 'v') y = by + n[i];
      else {
        const pairs = k === 'a' ? [n[i + 5], n[i + 6]] : n.slice(i, i + NUMBERS[k]);
        for (let j = 0; j + 1 < pairs.length; j += 2) out.push([bx + pairs[j], by + pairs[j + 1]]);
        x = bx + pairs[pairs.length - 2];
        y = by + pairs[pairs.length - 1];
      }
      out.push([x, y]);
      if (k === 'm' && i === 0) {
        sx = x;
        sy = y;
      }
    }
  }
  return out;
}

const pair = (v: unknown): [number, number] => (Array.isArray(v) ? [Number(v[0]) || 0, Number(v[1]) || 0] : [0, 0]);

/** the box an item fills in its own space, at rest: x, y, width, height */
export function boxOf(item: unknown, deep = 0): Span | null {
  if (!isObj(item) || deep > DEEP) return null;
  const pts: [number, number][] = objs(item.shapes).flatMap((s) => (typeof s.d === 'string' && s.cut !== true ? pointsOf(s.d) : []));
  for (const child of objs(item.items)) {
    const b = boxOf(child, deep + 1);
    if (!b) continue;
    const [ax, ay] = pair(child.at);
    const [px, py] = pair(child.pivot);
    const size = Number(child.size ?? 1) || 1;
    const a = ((Number(child.turn) || 0) * Math.PI) / 180;
    for (const [cx, cy] of [[b[0], b[1]], [b[0] + b[2], b[1]], [b[0], b[1] + b[3]], [b[0] + b[2], b[1] + b[3]]]) {
      const dx = (cx - px) * size * (child.flip === true ? -1 : 1);
      const dy = (cy - py) * size;
      pts.push([ax + px + dx * Math.cos(a) - dy * Math.sin(a), ay + py + dx * Math.sin(a) + dy * Math.cos(a)]);
    }
  }
  const good = pts.filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  if (!good.length) return null;
  const xs = good.map((p) => p[0]);
  const ys = good.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return [x, y, Math.max(...xs) - x, Math.max(...ys) - y].map(Math.round) as Span;
}

/** the names of the parts inside an item: "head (hair, eyes), arm-near (hand)" */
export function partsOf(item: unknown, deep = 0): string {
  if (!isObj(item) || deep > 2) return '';
  return objs(item.items)
    .slice(0, 14)
    .map((i) => {
      const inner = partsOf(i, deep + 1);
      return `${typeof i.id === 'string' ? i.id.slice(0, 24) : 'part'}${inner ? ` (${inner})` : ''}`;
    })
    .join(', ');
}
