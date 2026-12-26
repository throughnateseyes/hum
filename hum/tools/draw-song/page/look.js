/** Pictures of what there is: contact sheets with the place, the time and the shape of each written on them. */
import { put } from './job.js';
const src = (path) => import(/* @vite-ignore */ `/src/${path}`);
const SHAPE = { wide: 16 / 9, tall: 9 / 16, square: 1 };
const clock = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

/** cells of one height (or their own) in rows, each with a label over it */
async function lay(cells, high, wide, to) {
  const GAP = 8;
  const BAR = 26;
  const rows = [[]];
  let x = 0;
  for (const c of cells) {
    const w = Math.round((c.picture.width * (c.high ?? high)) / c.picture.height);
    if ((x + w > wide || c.newRow) && rows.at(-1).length) {
      rows.push([]);
      x = 0;
    }
    rows.at(-1).push({ ...c, x, w });
    x += w + GAP;
  }
  const c = document.createElement('canvas');
  c.width = Math.max(...rows.flat().map((k) => k.x + k.w));
  const highs = rows.map((row) => Math.max(...row.map((k) => k.high ?? high)));
  c.height = highs.reduce((a, h) => a + h + BAR + GAP, -GAP);
  const g = c.getContext('2d');
  g.fillStyle = '#1b1b1b';
  g.fillRect(0, 0, c.width, c.height);
  g.font = '600 15px ui-monospace, Menlo, monospace';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff';
  let y = 0;
  rows.forEach((row, i) => {
    for (const k of row) {
      g.fillText(k.label, k.x + 4, y + BAR / 2 + 1, k.w - 8);
      g.drawImage(k.picture, k.x, y + BAR, k.w, k.high ?? high);
    }
    y += highs[i] + BAR + GAP;
  });
  await put(to, await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9)));
}

/** pictures that are there already, side by side */
export async function together({ pictures, to }) {
  const cells = [];
  for (const { url, label } of pictures) cells.push({ label, picture: await createImageBitmap(await (await fetch(url)).blob()) });
  await lay(cells, 450, 2440, to);
}

async function withRoom(go) {
  const { LookRoom } = await src('painted/look.ts');
  const { worldFor } = await src('painted/make.ts');
  const { onStage } = await src('painted/rough.ts');
  const { originalOf } = await src('state/planCache.ts');
  const { useStudio } = await src('state/store.ts');
  const analysis = originalOf(useStudio.getState().analysis);
  const world = worldFor(analysis);
  if (!world) throw new Error('Nothing is blocked in or drawn yet.');
  const room = await LookRoom.open(new AbortController().signal);
  if (!room) throw new Error('No room to draw in: too many pictures are open.');
  try {
    return await go({ room, analysis, world: onStage(world), lyrics: useStudio.getState().lyrics });
  } finally {
    room.close();
  }
}

/** moments of the song as they are on screen. `stops`: { t, set, shape, label } */
export const moments = ({ stops, high, to }) =>
  withRoom(async ({ room, world, analysis }) => {
    const cells = new Array(stops.length);
    for (const id of new Set(stops.map((s) => s.set))) {
      const set = world.sets.find((s) => s.id === id);
      if (!set) throw new Error(`There is no place "${id}". There are: ${world.sets.map((s) => s.id).join(', ')}.`);
      const own = stops.map((s, i) => ({ ...s, i })).filter((s) => s.set === id);
      // (all of them: a line in another place tells that this one was away meanwhile)
      const words = world.board.words ?? [];
      await room.visit({ style: world.pitch.style, set, cast: world.cast, words, analysis }, own, async (k, frame) => {
        const s = own[k];
        cells[s.i] = { label: `${clock(s.t)}  ${s.label ?? id}`, newRow: s.newRow, picture: await frame.picture(Math.round(high * SHAPE[s.shape]), high) };
      }, Math.max(480, high));
    }
    await lay(cells, high, 2000, to);
  });

/** every line that is written somewhere, in the three shapes of frame, what is wrong in red */
export const lines = ({ only, to }) =>
  withRoom(async (s) => {
    const C = await src('painted/letters/check.ts');
    const { wordSheets } = await src('painted/letters/sheet.ts');
    const { sayAll } = await src('painted/draw.ts');
    const song = { world: s.world, analysis: s.analysis, lyrics: s.lyrics };
    const sets = only ? new Set([only]) : undefined;
    const { films } = C.checkPlaces(song, { sets });
    const faults = await C.checkWords(song, s.room, { sets });
    const out = [];
    for (const x of await wordSheets(song, s.room, films, faults)) {
      if (!to[x.set]) continue;
      await put(to[x.set], await (await fetch(`data:image/jpeg;base64,${x.sheet}`)).blob());
      out.push(x.set);
    }
    return { sheets: out, said: sayAll(faults).split('\n').filter(Boolean) };
  });

/** about where a figure is, at rest: its shapes with where their parts stand (what turns or shrinks is left out) */
function sizeOf(item, pathBox) {
  let [l, t, r, b] = [Infinity, Infinity, -Infinity, -Infinity];
  const go = (it, x, y, size) => {
    const [ax, ay] = it.at ?? [0, 0];
    const [X, Y, k] = [x + ax * size, y + ay * size, size * (typeof it.size === 'number' ? it.size : 1)];
    for (const s of it.shapes ?? []) {
      const box = s.d && pathBox(s.d);
      if (!box) continue;
      [l, t] = [Math.min(l, X + box[0] * k), Math.min(t, Y + box[1] * k)];
      [r, b] = [Math.max(r, X + (box[0] + box[2]) * k), Math.max(b, Y + (box[1] + box[3]) * k)];
    }
    for (const c of it.items ?? []) go(c, X, Y, k);
  };
  go(item, 0, 0, 1);
  return Number.isFinite(l) ? [l, t, r - l, b - t] : [-300, -600, 600, 600];
}

/** the cast, in the real paint, standing on plain ground: large, moving with the song, and from far off */
export const cast = ({ who, times, to }) =>
  withRoom(async ({ room, world, analysis }) => {
    const { pathBox } = await src('painted/stage/path.ts');
    const { style } = world.pitch;
    // the lightest and the darkest of its colours for the wall: a figure has to stand out from both
    const lum = (c) => [1, 3, 5].reduce((a, i, k) => a + parseInt(c.slice(i, i + 2), 16) * [0.3, 0.6, 0.1][k], 0);
    const names = Object.entries(style.colours).filter(([, c]) => /^#[\da-f]{6}/i.test(c)).sort((a, b) => lum(a[1]) - lum(b[1])).map(([n]) => n);
    const [dark, mid, light] = [names[Math.floor(names.length * 0.2)], names[Math.floor(names.length / 2)], names[Math.floor(names.length * 0.8)]];
    const fill = (d, colour) => ({ d, fill: { colour } });
    const cells = [];
    for (const id of who) {
      const [x, y, w, h] = sizeOf(world.cast[id], pathBox);
      const m = Math.max(w, h);
      const [cx, cy] = [x + w / 2, y + h / 2];
      const views = [
        { label: 'large', wall: light, side: m * 1.25, times: [times[0]], shape: 'square', high: 900 },
        { label: 'on dark, far off', wall: dark, side: m * 4, times: [times[0]], shape: 'square', high: 900 },
        { label: '', wall: light, side: m * 1.35, times, shape: 'square', high: 300, newRow: true },
      ];
      for (const v of views) {
        const f = { hold: [cx - v.side / 2, cy - v.side / 2, v.side, v.side] };
        const set = {
          id: 'try', name: 'try', what: '', changes: '', air: { colour: light, amount: 0 }, light: { from: [-520, -700], colour: light, dark, strength: 0.25 },
          layers: [
            { id: 'bg', kind: 'drawn', z: 0, air: 0, items: [{ id: 'wall', shapes: [fill('M-4000 -4000H4000V4000H-4000Z', v.wall), fill(`M-4000 ${y + h - 0.08 * m}H4000V4000H-4000Z`, mid)] }] },
            { id: 'who', kind: 'drawn', z: 0, air: 0, items: [{ id: `cast:${id}`, at: [0, 0] }] },
          ],
          shots: [{ id: 's', size: 2, serves: {}, from: f, to: f, tall: { from: f, to: f }, move: 'even' }],
        };
        await room.visit({ style, set, cast: world.cast, words: [], analysis }, v.times.map((t) => ({ t, shape: v.shape })), async (k, frame) => {
          cells.push({ label: `${id}  ${v.label || clock(v.times[k])}`, newRow: (v.newRow || v.label === 'large') && k === 0, high: v.high, picture: await frame.picture(v.high, v.high) });
        }, v.high);
      }
    }
    await lay(cells, 300, 2440, to);
  });
