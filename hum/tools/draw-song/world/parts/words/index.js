/**
 * Words at any speed, in any font and any alphabet: `import { solid, phrases, handover, block, face } from 'hum-world/words'`.
 *
 *   solid      letters of a real font as things: cut from a slab, or blown up like a balloon. Used like `cut`
 *   phrases    a fast line taken apart into groups that can be read
 *   handover   groups that follow each other in one place
 *   block      a group set as a poster: short rows, all as wide as each other, big and always in the same rectangle
 */
import { T, mesh, C, G, LINES } from 'hum-world';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// ---------- a font's letters
/**
 * A font file, ready before the first shot. At the top of shots.js:
 *   import url from '@fontsource/shrikhand/files/shrikhand-latin-400-normal.woff2';  await face('Shrik', url);
 * (or a file beside shots.js). Fonts that are installed need nothing: 'Futura', 'Apple SD Gothic Neo'.
 */
export const face = async (name, url, o = {}) => { const f = new FontFace(name, `url(${url})`, { weight: '100 900', ...o }); await f.load(); document.fonts.add(f); };
const cv = document.createElement('canvas'), pen = cv.getContext('2d', { willReadFrequently: true }), kept = new Map();
const spec = (f, px) => `${f.style ?? ''} ${f.weight ?? 700} ${px}px ${/[",]/.test(f.font) ? f.font : `"${f.font}"`}, sans-serif`;
/** how black each point of a letter is, on a grid of `px` to the font's size: g(i, j), with the letter's foot at row `base` */
function inked(ch, f, px) {
  pen.font = spec(f, px); const m = pen.measureText(ch), pad = 3, l = Math.ceil(Math.max(0, m.actualBoundingBoxLeft)) + pad, up = Math.ceil(m.actualBoundingBoxAscent) + pad, w = l + Math.ceil(m.actualBoundingBoxRight) + pad, h = up + Math.ceil(Math.max(0, m.actualBoundingBoxDescent)) + pad;
  cv.width = Math.max(1, w); cv.height = Math.max(1, h); pen.font = spec(f, px); pen.fillStyle = '#000'; pen.fillText(ch, l, up); const d = pen.getImageData(0, 0, cv.width, cv.height).data;
  return { w: cv.width, h: cv.height, l, up, at: (i, j) => (i < 0 || j < 0 || i >= w || j >= h ? 0 : d[(j * w + i) * 4 + 3] / 255) };
}
/** the edge of a letter as closed lines, in font sizes, y up */
export function outline(ch, f) {
  const key = `o|${ch}|${spec(f, 1)}`; if (kept.has(key)) return kept.get(key);
  const P = 200, g = inked(ch, f, P), next = new Map(), pt = new Map(), cross = (i, j, a, b) => { const A = g.at(i, j), B = g.at(a, b), u = (0.5 - A) / (B - A), id = `${Math.min(i, a)},${Math.min(j, b)},${j === b ? 'h' : 'v'}`; pt.set(id, [(i + (a - i) * u - g.l) / P, (g.up - (j + (b - j) * u)) / P]); return id; };
  for (let j = 0; j < g.h - 1; j++) for (let i = 0; i < g.w - 1; i++) {
    const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], on = c.map(([a, b]) => g.at(a, b) > 0.5), into = [], out = [];
    for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; if (on[k] !== on[n]) (on[k] ? out : into).push(cross(...c[k], ...c[n])); }
    into.forEach((a, k) => next.set(out[(k + (into.length > 1 ? 1 : 0)) % out.length], a));
  }
  const loops = []; while (next.size) { const l = []; let k = next.keys().next().value; while (next.has(k)) { l.push(pt.get(k)); const q = next.get(k); next.delete(k); k = q; } if (l.length > 8) loops.push(corners(thin(l, 0.0011))); }
  kept.set(key, loops); return loops;
}
/** fewer points for the same line */
function thin(l, e) {
  const keep = new Uint8Array(l.length), far = l.reduce((b, p, i) => (Math.hypot(p[0] - l[0][0], p[1] - l[0][1]) > Math.hypot(l[b][0] - l[0][0], l[b][1] - l[0][1]) ? i : b), 0); keep[0] = keep[far] = 1;
  const go = (a, b) => { const A = l[a], B = l[b % l.length], dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy) || 1e-9; let m = 0, k = -1; for (let i = a + 1; i < b; i++) { const d = Math.abs((l[i][0] - A[0]) * dy - (l[i][1] - A[1]) * dx) / L; if (d > m) { m = d; k = i; } } if (m > e || b - a > 14) { if (k < 0) k = (a + b) >> 1; keep[k] = 1; go(a, k); go(k, b); } };
  go(0, far); go(far, l.length); return l.filter((_, i) => keep[i]);
}
/** a corner that the grid of dots has cut off is made a corner again: a run of tiny steps between two straight lines goes, for the point where the lines meet */
function corners(l) {
  const n = l.length, d = (i) => Math.hypot(l[(i + 1) % n][0] - l[i % n][0], l[(i + 1) % n][1] - l[i % n][1]), out = []; let s = 0; while (s < n && d(s) < 0.025) s++; if (s === n) return l;
  for (let i = s; i < s + n; i++) {
    let j = i + 1; while (j < s + n && d(j) < 0.012) j++; if (j === i + 1 || d(j) < 0.025 || d(i) < 0.025) { out.push(l[(i + 1) % n]); continue; }
    const a = l[i % n], b = l[(i + 1) % n], c = l[j % n], e = l[(j + 1) % n], ux = b[0] - a[0], uy = b[1] - a[1], vx = e[0] - c[0], vy = e[1] - c[1], X = ux * vy - uy * vx, k = ((c[0] - b[0]) * vy - (c[1] - b[1]) * vx) / X, p = [b[0] + ux * k, b[1] + uy * k];
    if (Math.abs(X) > 0.3 * Math.hypot(ux, uy) * Math.hypot(vx, vy) && Math.hypot(p[0] - b[0], p[1] - b[1]) < 0.015) { out.push(p); i = j - 1; } else out.push(b);
  }
  return out;
}
const area = (l) => l.reduce((s, p, i) => { const q = l[(i + 1) % l.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
const inside = (p, l) => { let c = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) if (l[i][1] > p[1] !== l[j][1] > p[1] && p[0] < ((l[j][0] - l[i][0]) * (p[1] - l[i][1])) / (l[j][1] - l[i][1]) + l[i][0]) c = !c; return c; };
/** is the face of this slab the letter, with nothing beside it? */
function whole(g, loops) {
  const p = g.attributes.position; g.computeBoundingBox(); const top = g.boundingBox.max.z - 1e-6, on = (x, y) => loops.reduce((c, a) => c !== inside([x, y], a.l), false);
  for (let i = 0; i < p.count; i += 3) { if (p.getZ(i) < top || p.getZ(i + 1) < top || p.getZ(i + 2) < top) continue; for (let a = 1; a < 6; a++) for (let b = 1; b < 6 - a; b++) { const c = 6 - a - b, m = (f) => (a * p[f](i) + b * p[f](i + 1) + c * p[f](i + 2)) / 6; if (!on(m('getX'), m('getY'))) return false; } } return true;
}
/** a slab of the letter's shape, its edges a little rounded. All in font sizes; its middle is z 0 */
function slab(ch, f, deep, edge) {
  const key = `s|${ch}|${spec(f, 1)}|${deep}|${edge}`; if (kept.has(key)) return kept.get(key);
  const loops = outline(ch, f).map((l) => ({ l, n: 0 })); for (const a of loops) a.n = loops.filter((b) => b !== a && inside(a.l[0], b.l)).length;
  const shapes = loops.filter((a) => a.n % 2 === 0).map((a) => { const s = new T.Shape((area(a.l) > 0 ? a.l : a.l.toReversed()).map((p) => new T.Vector2(...p))); s.holes = loops.filter((b) => b.n === a.n + 1 && inside(b.l[0], a.l)).map((b) => new T.Path((area(b.l) < 0 ? b.l : b.l.toReversed()).map((p) => new T.Vector2(...p)))); return s; });
  const cutAt = (e) => new T.ExtrudeGeometry(shapes, { depth: Math.max(0.002, deep - 2 * e), bevelEnabled: e > 0, bevelThickness: e, bevelSize: e, bevelOffset: -e, bevelSegments: 3, curveSegments: 1 }).translate(0, 0, e - deep / 2);
  // (an edge rounder than a letter's smallest part spoils its face: then it is made less round)
  let g = new T.BufferGeometry(); if (shapes.length) { let e = edge; for (g = cutAt(e); e > 0 && !whole(g, loops); g = cutAt(e)) e = e > 0.003 ? e / 2 : 0; g = toCreasedNormals(g, 0.62); }
  kept.set(key, g); return g;
}
/** the letter blown up: as thick as each stroke is wide, times `puff` */
function balloon(ch, f, puff) {
  const key = `b|${ch}|${spec(f, 1)}|${puff}`; if (kept.has(key)) return kept.get(key);
  const P = 76, g = inked(ch, f, P), { w, h } = g, u = new Float32Array(w * h), on = new Uint8Array(w * h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) on[j * w + i] = g.at(i, j) > 0.5 ? 1 : 0;
  // (what a skin does that is held at its edge and pressed from inside: each point the mean of its neighbours, and a little more)
  for (let n = 0; n < 150; n++) for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const k = j * w + i; if (on[k]) u[k] += 1.86 * ((u[k - 1] + u[k + 1] + u[k - w] + u[k + w] + 2) / 4 - u[k]); }
  const pos = [], ix = [], id = new Map(), vert = (key, x, y, z) => { if (!id.has(key)) { id.set(key, pos.length / 3); pos.push((x - g.l) / P, (g.up - y) / P, z / P); } return id.get(key); };
  for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
    const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], q = []; if (!c.some(([a, b]) => on[b * w + a])) continue;
    c.forEach(([a, b], k) => { const [a2, b2] = c[(k + 1) % 4], A = on[b * w + a], B = on[b2 * w + a2]; if (A) q.push([`${a},${b}`, a, b, Math.sqrt(Math.max(0, u[b * w + a])) * puff]); if (A !== B) { const va = g.at(a, b), t = (0.5 - va) / (g.at(a2, b2) - va); q.push([`e${Math.min(a, a2)},${Math.min(b, b2)},${b === b2 ? 'h' : 'v'}`, a + (a2 - a) * t, b + (b2 - b) * t, 0]); } });
    for (const s of [1, -1]) { const v = q.map(([k, x, y, z]) => vert(z ? k + s : k, x, y, z * s)); for (let k = 1; k < v.length - 1; k++) ix.push(...(s > 0 ? [v[0], v[k + 1], v[k]] : [v[0], v[k], v[k + 1]])); }
  }
  const o = new T.BufferGeometry(); o.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); o.setIndex(ix); o.computeVertexNormals(); kept.set(key, o); return o;
}
/**
 * The words of a row (or a group from `phrases`) in a font, as things: used, moved and checked like `cut`.
 *   em: height of a small letter    font, weight, style    caps: all capitals    tight: extra space between letters, in ems
 *   deep: how thick, edge: how round its edges, in font sizes    puff: blown up instead (1: round, 0.6: flat)
 *   mat: a material, [front, sides], or (n, nth, c) => either    by: 'word' keeps words whole (Arabic, Devanagari, handwriting)
 * Each entry of `l` also has s: its edge as lines to walk along (lamps, stitches, a tube), and h: how high it is.
 */
export function solid(R, { em, x = 0, y = 0, z = 0, font = 'Futura', weight = 700, style = '', caps = false, tight = 0, space, deep = 0.16, edge = 0.012, puff = 0, mat, by = 'letter', to, cast = true }) {
  const f = { font, weight, style }, text = caps ? R.text.toUpperCase() : R.text; pen.font = spec(f, 1000);
  const long = (s) => pen.measureText(s).width / 1000, xh = pen.measureText('x').actualBoundingBoxAscent / 1000, size = em / xh, add = tight * xh, gap = space ? space * xh : long(' ') * 1.05, at = []; let X = 0;
  text.split(' ').forEach((word, n) => { if (n) X += gap; if (by === 'word') { at.push([word, X, n, 0, long(word)]); X += long(word); return; } const cs = [...new Intl.Segmenter().segment(word)].map((q) => q.segment); let run = ''; cs.forEach((c, i) => { at.push([c, X + long(run + c) - long(c) + i * add, n, i, long(c)]); run += c; }); X += long(word) + add * cs.length; });
  X -= add; if (/^\P{L}*[\u0590-\u08ff]/u.test(text)) for (const q of at) q[1] = X - q[1] - q[4]; // (written from the right)
  const hold = G([x, y, z], to), out = at.map(([c, lx, n, nth, w]) => {
    const g = G([(lx + w / 2 - X / 2) * size, 0, 0], hold), m = typeof mat === 'function' ? mat(n, nth, c) : mat, geo = puff ? balloon(c, f, puff) : slab(c, f, deep, edge), b = geo.attributes.position ? mesh(geo, m, [(-w / 2) * size, 0, 0], g) : null;
    if (b) { b.scale.setScalar(size); b.castShadow = cast; geo.computeBoundingBox(); } g.userData.live = true;
    return { g, c, n, nth, at: R.at[n], end: R.end[n], x: g.position.x, w: w * size, h: b ? geo.boundingBox.max.y * size : 0, em, get s() { return outline(c, f).map((l) => ({ c: true, q: l.map(([p, q]) => [(p - w / 2) * size, q * size]) })); } };
  });
  for (let n = 0; n < R.at.length; n++) { const l = out.filter((q) => q.n === n); C.words.push({ line: R.line, n: (R.first ?? 0) + n, at: R.at[n], end: R.end[n], em: Math.max(em, Math.min(...l.map((q) => q.h)) * 0.7), l: l.map((q) => q.g) }); }
  return { hold, l: out, w: X * size, em, n: R.at.length };
}
/** how wide words would be, for em 1 */
export const wide = (text, { font = 'Futura', weight = 700, style = '', caps = false, tight = 0 } = {}) => { pen.font = spec({ font, weight, style }, 1000); const xh = pen.measureText('x').actualBoundingBoxAscent; return pen.measureText(caps ? text.toUpperCase() : text).width / xh + tight * Math.max(0, text.length - 1); };

// ---------- groups
/** some words of a row or group as one of its own (a group broken by hand; give it from and to) */
export const part = (g, a, b) => ({ ...g, first: g.first + a, text: g.text.split(' ').slice(a, b).join(' '), at: g.at.slice(a, b), end: g.end.slice(a, b) });
/**
 * Fast lines in groups of a few words. Each group is a row (for `cut`, `solid`, `written`, `block`) with from and to: when
 * it is there to be read. It is broken where the voice pauses, stands at least `least` seconds, and goes when the next one
 * comes. `loud` is the word it leans on. lines: a number or a list of them.
 */
export function phrases(lines, { most = 4, chars = 18, least = 0.65, early = 0.14, stay = 0.6 } = {}) {
  const out = [];
  for (const line of [lines].flat()) {
    const w = LINES[line]; if (!w) throw new Error(`There is no line ${line}.`); C?.lines.add(Number(line));
    // of all ways to break it, the one with the best places: at pauses, evenly long, none too short to be read
    const best = [{ c: 0, a: -1 }]; for (let b = 1; b <= w.length; b++) { best[b] = { c: Infinity }; for (let a = Math.max(0, b - most - 2); a < b; a++) { const n = b - a, len = w.slice(a, b).reduce((s, q) => s + q[0].length + 1, -1), dur = (w[b]?.[1] ?? w[b - 1][2] + stay) - w[a][1], rest = b < w.length ? w[b][1] - w[b - 1][2] : 1; const c = best[a].c + 1 + (n > most ? (n - most) * 4 : 0) + Math.max(0, len - chars) * 2.5 + Math.max(0, least - dur) * 14 + (rest > 0.12 ? 0 : 0.7) + (w[b - 1][0].length < 3 && b < w.length ? 0.9 : 0) + Math.abs(n - most * 0.8) * 0.15; if (c < best[b].c) best[b] = { c, a }; } }
    const cut = []; for (let b = w.length; b > 0; b = best[b].a) cut.unshift([best[b].a, b]);
    for (const [a, b] of cut) { const q = w.slice(a, b), len = q.map((o) => o[2] - o[1] + o[0].length * 0.03); out.push({ line: Number(line), first: a, text: q.map((o) => o[0]).join(' '), at: q.map((o) => o[1]), end: q.map((o) => o[2]), loud: len.indexOf(Math.max(...len)) }); }
  }
  out.forEach((g) => (g.from = g.at[0] - early)); out.forEach((g, i) => { const n = out[i + 1]; g.to = n && n.from < g.end.at(-1) + 1.4 ? n.from : g.end.at(-1) + stay; }); return out;
}
/**
 * One group set as a poster of the size w × h: one to three rows, each as wide as the whole. `make(row, { em, y })` makes a
 * row and gives it back (`solid`, `cut` …); font etc. as in `solid`, so that the widths are right.
 */
export function block(g, { w, h, x = 0, y = 0, z = 0, gap = 0.16, rows = 3, to, ...font }, make = (r, o) => solid(r, { ...font, ...o })) {
  const words = g.text.split(' '), tall = font.caps ? 1.42 : 1.62, ways = []; const go = (a, l) => { if (a === words.length) return void ways.push(l); if (l.length < rows) for (let b = a + 1; b <= words.length; b++) go(b, [...l, [a, b]]); }; go(0, []);
  const set = ways.map((l) => { const e = l.map(([a, b]) => w / wide(words.slice(a, b).join(' '), font)), H = e.reduce((s, q) => s + q * tall, 0) * (1 + gap * (l.length - 1) / l.length), k = Math.min(1, h / H); return { l, e: e.map((q) => q * k), H: H * k, k, s: Math.min(...e) * k * (k < 1 ? 0.6 + 0.4 * k : 1) }; }).sort((a, b) => b.s - a.s)[0];
  const hold = G([x, y, z], to), all = []; let Y = set.H / 2; set.l.forEach(([a, b], i) => { const e = set.e[i]; Y -= e * tall; const W = make(part(g, a, b), { em: e, y: Y, to: hold }); Y -= e * tall * gap; all.push(...W.l.map((q) => ({ ...q, n: q.n + a, row: i }))); }); return { hold, l: all, n: words.length, em: Math.min(...set.e), h: set.H };
}
const ease = (x) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
/**
 * Groups that take over from each other in one place. build(group, i) makes one and gives it back (what `solid`, `cut` or
 * `block` give). way: 'push' the new one pushes the old one up; 'turn' a bar that rolls on; 'slam' it comes from the camera;
 * 'cut' it is simply there; or (hold, a, b, group, i) => … with a, b: how far it has come and gone, 0 … 1. `far`: how far it moves
 */
export function handover(groups, build, { way = 'push', go = 0.15, far = 0.8 } = {}) {
  const F = { push: (h, a, b, p) => { h.position.y = p.y + far * (b - (1 - a)); h.scale.y = Math.max(0.02, Math.min(a, 1 - b)); }, turn: (h, a, b, p) => { const r = (1 - a - b) * Math.PI / 2; h.rotation.x = r; h.position.set(p.x, p.y - Math.sin(r) * far, p.z - (1 - Math.cos(r)) * far); }, slam: (h, a, b, p) => { h.scale.setScalar(1 + (1 - a) * 0.7); h.position.z = p.z + (1 - a) * far; }, cut: () => {} };
  return groups.map((g, i) => {
    const W = build(g, i), H = W.hold, p = H.position.clone(), old = groups[i - 1] && Math.abs(groups[i - 1].to - g.from) < 0.01, more = groups[i + 1] && Math.abs(groups[i + 1].from - g.to) < 0.01, move = typeof way === 'function' ? way : F[way];
    C.moves.push((t) => { const a = ease((t - g.from) / go), b = more ? ease((t - g.to) / go) : t < g.to ? 0 : 1; H.visible = t >= g.from && b < 1 && !(way === 'slam' && t >= g.to); if (H.visible) move(H, a, b, p, g, i); }); return Object.assign(W, { group: g, old });
  });
}
