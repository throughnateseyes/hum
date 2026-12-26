/**
 * Canned answers for "Draw this song", so the screens and the job can be worked on without asking Claude.
 * Dev only, never in a built Hum (src/painted/ask.ts):
 *
 *   ?paintfake=1                 a whole run, with waits about a tenth of the real ones
 *   &paintfast=1                 hardly any waits
 *   &paintfail=set:2,board       these fail: research, pitch:<0..2>, board, rough, cast, set:<n-th place, from
 *                                0>, review, fix, or limit:<step> (the usage limit is reached at that step)
 *                                ("once:" in front: only the first time)
 *   &paintusage=0                the answers don't say how many tokens they took (it is worked out then)
 *
 * The answers have the shapes of server/steps/painted.ts. What was asked is in window.__paintAsks.
 */
import type { StepReply } from '../director/client';
import type { LineIdea } from '../painted/cleanWords';
import type { Block, Board, CameraShot, Hand, Item, Layer, PaintedSet, Quad, RoughSet, SetBrief, SongBrief, Staging, Style, Surface } from '../painted/format';
import type { PaintMode } from '../painted/ask';
import hill from './paintedPlaces/hill';
import kitchen from './paintedPlaces/kitchen';

const q = new URLSearchParams(location.search);
const FAST = q.get('paintfast') === '1';
const FAILS = (q.get('paintfail') ?? '').split(',').filter(Boolean);
const failed = new Set<string>();

const WAIT: Record<PaintMode, number> = { paintResearch: 6, paintPitch: 9, paintBoard: 5, paintRough: 6, paintCast: 4, paintSet: 9, paintReview: 6, paintFix: 3 };

/** about what each took on a real song, in tokens */
const TOOK: Record<PaintMode, [written: number, read: number]> = { paintResearch: [11_000, 60_000], paintPitch: [38_000, 30_000], paintBoard: [12_000, 16_000], paintRough: [13_000, 14_000], paintCast: [21_000, 17_000], paintSet: [58_000, 27_000], paintReview: [12_000, 60_000], paintFix: [6_000, 40_000] };

const asked: { mode: PaintMode; what: string; at: number }[] = [];
(window as unknown as { __paintAsks: typeof asked }).__paintAsks = asked;

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((ok, no) => {
    const stop = () => {
      clearTimeout(t);
      no(new DOMException('Cancelled', 'AbortError'));
    };
    const t = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      ok();
    }, ms);
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop, { once: true });
  });

function mishap(key: string): StepReply | null {
  const [step] = key.split(':');
  for (const f of FAILS) {
    const once = f.startsWith('once:');
    const name = once ? f.slice(5) : f;
    if (![key, step, `limit:${key}`, `limit:${step}`].includes(name) || (once && failed.has(f))) continue;
    failed.add(f);
    if (name.startsWith('limit:')) return { ok: false, reason: 'Your Claude plan’s usage limit is reached for now.', kind: 'limit' };
    return { ok: false, reason: 'This step was told to fail.', kind: 'request' };
  }
  return null;
}

type Sung = { line: number; part: number; text: string };
type Body = Record<string, unknown> & { sung?: Sung[]; board?: Board; rough?: RoughSet; asked?: string; note?: string; errors?: string; song?: { title?: string; artist?: string; sections?: { label: string; energy: number }[] }; style?: Style; set?: SetBrief; member?: { id: string }; now?: PaintedSet & RoughSet[]; slot?: number; round?: number; key?: SetBrief & Partial<PaintedSet> };

export async function answer(mode: PaintMode, raw: Record<string, unknown>, signal: AbortSignal): Promise<StepReply> {
  const b = raw as Body;
  const n = mode === 'paintSet' ? PLACES.findIndex((p) => p.id === b.set?.id) + 1 : (b.slot ?? 0);
  const what = b.set?.id ?? b.member?.id ?? b.now?.id ?? '';
  asked.push({ mode, what: `${what}${mode === 'paintPitch' ? n : ''}`, at: Date.now() });
  await wait((FAST ? 0.12 : 1) * WAIT[mode] * (0.7 + 0.2 * (asked.length % 4)) * 1000, signal);
  const short = mode.slice(5).toLowerCase();
  const bad = mishap(mode === 'paintPitch' || mode === 'paintSet' ? `${short}:${n}` : short);
  if (bad) return bad;
  const [written, read] = TOOK[mode];
  return { ok: true, via: 'subscription', json: { ...(structuredClone(made(mode, b)) as Record<string, unknown>), ...(q.get('paintusage') === '0' ? {} : { usage: { written, read } }) } };
}

function made(mode: PaintMode, b: Body): object {
  switch (mode) {
    case 'paintResearch':
      return { brief: brief(b), starts: IDEAS.map((i) => ({ name: i.name, from: i.idea, words: i.words, hand: i.hand })) };
    case 'paintPitch': {
      const i = (b.slot ?? 0) % 3;
      const { name, idea } = IDEAS[i];
      const from = i === 1 ? kitchen : hill;
      const key = i === 2 ? place(from.style, { id: 'pier', name: 'The end of the pier', brief: '', changes: '' }, 5) : { ...from.set, id: 'key' };
      const surfaces = i === 2 ? withWords(key, from.style) : from === hill ? ON_HILL : ON_WALL;
      const style = { ...from.style, hand: HAND[i](from.style), ...(i === 2 ? { name: 'Loose and dry' } : {}) };
      const first = b.sung?.[0]?.line ?? 0;
      return { pitch: { id: `x-${i + 1}`, name: Array.isArray(b.before) ? `${name}, another way` : name, idea, style, key: { ...key, surfaces }, words: b.sung?.length ? [{ line: first, surface: surfaces[0].id, idea: 'It is the first thing one reads.' }] : [] }, faults: [] };
    }
    case 'paintBoard':
      return { board: board(b) };
    case 'paintRough':
      return rough(b);
    case 'paintCast':
      return { item: figure(b.style!, b.member!.id), faults: [] };
    case 'paintSet': {
      const i = Math.max(0, PLACES.findIndex((p) => p.id === b.set!.id));
      if (b.now && !b.note) return { set: b.now, faults: [] };
      const set = place(b.style!, b.set!, i + 1 + (b.note ? 7 : 0));
      if (b.rough) onTop(set, b.rough, b.style!);
      // one that doesn't compile, for the mending
      if (i === 1 && !b.note) (set.layers[0] as Layer & { kind: 'shader' }).code = 'vec4 layer(vec2 page, vec2 uv) { return vec4(nothing, 1.0); }';
      return { set, faults: [] };
    }
    case 'paintReview': {
      const good = !b.asked && (b.round === 2 || b.set!.id === 'key');
      if (good) return { good: true, best: 'now', say: 'It reads at once.', changed: [], faults: [] };
      const set = structuredClone(b.now!);
      const spot = set.layers.find((l) => l.kind === 'light');
      if (spot?.kind === 'light') spot.strength = Math.min(1, spot.strength + 0.25);
      return { good: false, best: 'now', say: 'The light is too weak.', changed: ['A stronger light'], faults: ['The light is too weak'], set };
    }
    case 'paintFix':
      return b.now ? { set: { ...b.now, layers: b.now.layers.map((l) => (l.kind === 'shader' ? { ...l, code: sky(b.style!) } : l)) }, faults: [] } : { item: raw(b), faults: [] };
  }
}
const raw = (b: Body) => b.item as Item;

const IDEAS = [
  { name: 'One hill, one year', words: 'They are laid out on the grass, and the seasons take them away again.', idea: 'The same hill all song long, while the seasons go over it and somebody comes back to it.', hand: 'A dry brush on rough paper.' },
  { name: 'The kitchen light', words: 'Somebody writes them on the kitchen wall because there is no paper left.', idea: 'A small kitchen at night that slowly fills with the people who are missing from it.', hand: 'Cut paper and gouache.' },
  { name: 'Out at the pier', words: 'The wind has them: on boards, on sails, on wet planks.', idea: 'A walk out to the end of a pier; the town behind gets smaller and the sky gets bigger.', hand: 'Loose and dry, a lot of bare paper.' },
];

const brief = (b: Body): SongBrief => ({
  title: b.song?.title ?? '',
  artist: b.song?.artist ?? '',
  about: 'A made-up brief for working on the screens. Somebody keeps a promise that nobody asked them to keep.',
  feeling: 'Tender, and a little afraid of how much it wants.',
  arc: 'It starts close and quiet, opens up in the middle, and ends in the same place with the lights on.',
  look: 'Soft evening colours, second-hand clothes, a small town by the water.',
  motifs: [
    { thing: 'A hill with one tree', why: 'where the two of them met' },
    { thing: 'A lit window', why: 'somebody is still up' },
    { thing: 'Wind over water', why: 'the sound of the second half' },
  ],
  avoid: ['Hearts', 'A sunset kiss'],
  facts: [{ text: 'This is a canned answer, not a fact about the song.', url: 'https://example.com/one' }],
  sources: [{ title: 'An example page', url: 'https://example.com/one' }],
  refs: [{ title: 'An example picture', page: 'https://example.com/two', credit: 'Nobody', what: 'how evening light falls on a hill' }],
  researched: true,
  lines: readings(b.sung ?? []),
} as SongBrief);
const BE = ['chalked on a gate by whoever closes it', 'in lamps along a wall, one goes out', 'on a sheet hung out to dry, the wind folds it', 'trodden into wet ground, rain fills it'];
const readings = (sung: Sung[]): LineIdea[] => sung.map((l, i) => ({ line: l.line, be: BE[i % BE.length], ...(i % 3 === 1 && i < 14 ? { carries: Math.floor(i / 3) + 1 } : {}) }));

const HAND: ((s: Style) => Hand)[] = [
  (s) => ({ base: 'brush', manner: 'a broad wet brush, quickly', case: 'small', weight: 0.6, wide: 1, slant: 8, contrast: 0.5, loose: 0.4, gap: 0.12, paint: Object.keys(s.paints)[0] }),
  (s) => ({ base: 'signpainter', manner: 'house paint, somebody who has never done this', case: 'caps', weight: 0.6, wide: 1, slant: 0, contrast: 0.2, loose: 0.45, gap: 0.14, paint: Object.keys(s.paints)[0] }),
  (s) => ({ base: 'block', manner: 'stencilled on a boat', case: 'caps', weight: 0.7, wide: 0.9, slant: 0, contrast: 0.1, loose: 0.15, gap: 0.16, paint: Object.keys(s.paints)[0] }),
];
const ON_HILL: Surface[] = [{ id: 'slope', what: 'The bare slope, the words laid out on it in pale stones', layer: 'hill', quad: [[40, 330], [520, 300], [560, 450], [60, 500]], tall: [[-250, 330], [200, 330], [230, 480], [-260, 490]], rows: 2, align: 'middle', colours: ['flare', 'pitch'], arrive: 'grow', leave: 'fade' }];
const ON_WALL: Surface[] = [{ id: 'plaster', what: 'The bare plaster over the stove, written on with a finger in flour', layer: 'wall', quad: [[190, -420], [700, -420], [700, -215], [190, -215]], tall: [[-250, -470], [200, -470], [200, -400], [-250, -400]], rows: 2, align: 'middle', colours: ['cream', 'ink'], arrive: 'written', leave: 'stays' }];

const PLACES: SetBrief[] = [
  { id: 'road', name: 'The road out of town', brief: 'A road over low hills, one lamp, a long wall. The walker stands by it.', changes: 'The lamps come on.' },
  { id: 'window', name: 'The lit window', brief: 'A house from outside, at dusk. The walker looks up.', changes: 'More windows light up.' },
  { id: 'shore', name: 'Down at the shore', brief: 'Water, wind, a sea wall. The dog runs.', changes: 'The wind drops.' },
  { id: 'roof', name: 'Up on the roof', brief: 'The whole town from above, a parapet.', changes: 'The sky clears.' },
];

function board(b: Body): Board {
  const secs = b.song?.sections ?? [];
  const key: SetBrief = { id: b.key?.id ?? 'key', name: b.key?.name ?? 'The key picture', brief: b.key?.brief ?? 'What was picked.', changes: 'It gets darker.' };
  const sets = [PLACES[0], PLACES[1], key, PLACES[2], PLACES[3]];
  return {
    title: 'Somebody still up',
    story: 'They leave town, see the light on, go back, and stay till morning.',
    sets,
    words: (b.sung ?? []).map((l, i): Staging => {
      const s = secs[l.part];
      const at = sets[s && /chorus|drop/i.test(s.label) ? 2 : l.part % sets.length];
      const own = at.id === key.id ? (b.key?.surfaces?.[0]?.id ?? 'wall') : i % 3 === 2 ? 'ground' : 'wall';
      return { line: l.line, print: '', set: at.id, surface: own, idea: BE[i % BE.length], ...(i % 3 === 1 ? { strong: [1] } : {}) };
    }),
    parts: secs.map((s, i) => ({ set: sets[/chorus|drop/i.test(s.label) ? 2 : i % sets.length].id, why: /chorus|drop/i.test(s.label) ? 'The picture the whole song turns on.' : 'The walk goes on.' })),
    cast: [
      { id: 'walker', name: 'The one who walks', brief: 'A long coat, no face.' },
      { id: 'dog', name: 'The other one', brief: 'Low and long, always a step behind.' },
    ],
  };
}

/* ───────── places made up from whatever style was picked ───────── */

const names = (s: Style) => {
  const c = Object.keys(s.colours);
  const p = Object.keys(s.paints);
  return { c: (i: number) => c[i % c.length], p: (i: number) => p[i % p.length] };
};
const sky = (s: Style) => {
  const { c } = names(s);
  return `vec4 layer(vec2 page, vec2 uv) { float k = smoothstep(-500.0, 200.0, page.y + 60.0 * sin(page.x * 0.004 + uTime * 0.2)); return vec4(mix(c_${c(0)}, c_${c(2)}, k), 1.0); }`;
};

function figure(s: Style, id: string): Item {
  const { c, p } = names(s);
  const f = (colour: string) => ({ colour, paint: p(0), shade: 0.4 });
  return {
    id,
    shapes: [
      { d: 'M-34 0 L-26 -190 Q0 -230 26 -190 L34 0 Z', fill: f(c(3)), line: { colour: c(1) } },
      { d: 'M-20 -226 A20 24 0 1 1 20 -226 A20 24 0 1 1 -20 -226 Z', fill: f(c(4)), line: { colour: c(1) } },
    ],
    moves: [{ do: 'lean', by: 0.04, on: { of: 'sway' } }],
  };
}

function place(s: Style, b: SetBrief, seed: number): PaintedSet {
  const { c, p } = names(s);
  const r = (i: number) => Math.abs(Math.sin(seed * 12.9 + i * 78.2)) % 1;
  const ridge = (y: number, up: number, i: number) => `M-1700 900 L-1700 ${y} C-900 ${y - up * r(i)} -500 ${y + up * 0.5} 0 ${y - up * 0.4 * r(i + 1)} S1000 ${y - up * r(i + 2)} 1700 ${y} L1700 900 Z`;
  const box = (x: number, y: number, w: number, h: number) => `M${x} ${y} h${w} v${h} h${-w} Z`;
  const houses: Item[] = [0, 1, 2, 3].map((i) => {
    const w = 120 + 90 * r(i + 9);
    const h = 130 + 140 * r(i + 14);
    return {
      id: `house${i}`,
      at: [-700 + i * 420 + 120 * r(i), 230],
      shapes: [
        { d: box(-w / 2, -h, w, h), fill: { colour: c(seed + i), paint: p(0), shade: 0.5 }, line: { colour: c(1) } },
        { d: `M${-w / 2 - 14} ${-h} L0 ${-h - 80} L${w / 2 + 14} ${-h} Z`, fill: { colour: c(seed + i + 3), paint: p(1), shade: 0.4 }, line: { colour: c(1) } },
        { d: box(-16, -h * 0.6, 32, 40), fill: { colour: c(4), paint: p(0) }, glow: 0.8 },
      ],
    };
  });
  return {
    id: b.id,
    name: b.name,
    what: b.brief || b.name,
    changes: b.changes,
    light: { from: [-600, -500], colour: c(4), dark: c(1), strength: 0.6 },
    air: { colour: c(2), amount: 0.4 },
    layers: [
      { id: 'sky', kind: 'shader', z: 40, code: sky(s) },
      { id: 'far', kind: 'drawn', z: 5, items: [{ id: 'hills', shapes: [{ d: ridge(60, 220, 1), fill: { colour: c(seed + 5), paint: p(1), shade: 0.4 } }] }] },
      { id: 'light', kind: 'light', z: 1, at: [-300 + 600 * r(3), -150], radius: 500, colour: c(4), strength: 0.4, moves: [{ do: 'light', by: 0.6, on: { of: 'story' } }] },
      { id: 'mid', kind: 'drawn', z: 0, items: [{ id: 'ground', shapes: [{ d: ridge(220, 60, 4), fill: { colour: c(seed + 2), paint: p(0), shade: 0.4 }, line: { colour: c(1) } }] }, ...houses, ...(b.brief ? [{ id: 'cast:walker', at: [-200 + 500 * r(6), 330] as [number, number] }] : [])] },
      { id: 'near', kind: 'drawn', z: -0.4, items: [{ id: 'grass', shapes: [{ d: 'M-5 0 Q0 -60 14 -110 Q10 -50 7 0 Z', fill: { colour: c(seed + 6), paint: p(0) } }], many: { n: 60, in: [-1500, 420, 3000, 90], size: 0.5, turn: 16, seed }, moves: [{ do: 'lean', by: 0.25, on: { of: 'wind' } }] }] },
      { id: 'dust', kind: 'air', z: -0.2, item: { id: 'mote', shapes: [{ d: 'M-4 0 A4 4 0 1 1 4 0 A4 4 0 1 1 -4 0 Z', fill: { colour: c(4), paint: p(0) } }] }, n: 40, go: 'drift', speed: 0.4, near: -0.5, far: 3 },
    ],
    shots: [
      { id: 'all', size: 1, serves: { 'part-start': 2, 'part-end': 1 }, from: { hold: [-760, -400, 1520, 800] }, to: { hold: [-680, -360, 1360, 740] }, tall: { from: { hold: [-280, -420, 560, 860] }, to: { hold: [-240, -400, 500, 820] } }, move: 'creep' },
      { id: 'walker', size: 3, serves: { beat: 1 }, from: { hold: [-320, -80, 640, 460] }, to: { hold: [-220, -60, 600, 440] } },
      { id: 'house', size: 4, serves: { hit: 2 }, from: { hold: [-520, -120, 460, 380] }, to: { hold: [-480, -110, 420, 350] } },
      { id: 'hills', size: 2, serves: { calm: 2 }, from: { hold: [-200, -420, 1100, 620] }, to: { hold: [-60, -420, 1050, 600] } },
    ],
  };
}

/* ───────── blocked in, and drawn on top of that ───────── */

const light = (hex: string) => [1, 3, 5].reduce((n, i, k) => n + parseInt(hex.slice(i, i + 2), 16) * [0.3, 0.6, 0.1][k], 0);
const byLight = (colours: Record<string, string>) => Object.keys(colours).sort((a, b) => light(colours[a]) - light(colours[b]));

const WALL: Quad = [[-600, -290], [150, -215], [150, 150], [-600, 215]];
const GROUND: Quad = [[-340, 300], [340, 300], [470, 470], [-470, 470]];
const FILMED: CameraShot[] = [
  { id: 'all', size: 1, serves: { reveal: 3, drift: 2, aftermath: 2, float: 2 }, from: { hold: [-760, -430, 1520, 900] }, to: { hold: [-700, -420, 1440, 880] }, tall: { from: { hold: [-280, -460, 560, 960] }, to: { hold: [-270, -450, 540, 940] } } },
  { id: 'wall', size: 3, serves: { glow: 3, lift: 2, release: 2, rush: 2 }, from: { hold: [-680, -350, 900, 620] }, to: { hold: [-672, -346, 886, 612] }, tall: { from: { hold: [-460, -330, 440, 600] }, to: { hold: [-456, -326, 432, 592] } } },
  { id: 'ground', size: 3, serves: { hush: 3, ache: 2, drift: 2 }, from: { hold: [-520, 230, 1040, 310] }, to: { hold: [-514, 232, 1028, 306] }, tall: { from: { hold: [-220, 180, 440, 400] }, to: { hold: [-216, 184, 432, 392] } } },
  { id: 'them', size: 4, serves: { ache: 3, held: 3, fury: 2 }, from: { hold: [250, -170, 380, 520] }, to: { hold: [262, -150, 356, 490] } },
];

function rough(b: Body): object {
  const now = b.now as RoughSet[] | undefined;
  if (now?.length) {
    // what is wrong, by place: everything there gets more room; what the person says changes the first place
    const at = now.filter((r) => b.errors?.includes(`"${r.id}"`) || (b.note && r === now[0]));
    return { sets: (at.length ? at : [now[0]]).map((r) => ({ ...r, blocks: [...r.blocks.filter((x) => x.id !== 'sun'), { id: 'sun', what: 'a low sun', z: 30, d: 'M320 -300A90 90 0 1 1 500 -300A90 90 0 1 1 320 -300Z', colour: byLight(b.style!.colours).at(-1)! }] })), changed: 'A low sun stands behind it now.' };
  }
  const c = byLight(b.style!.colours);
  const tone = (share: number) => c[Math.round(share * (c.length - 1))];
  const person = (x: number, y: number) => `M${x - 60} ${y}L${x - 48} ${y - 250}C${x - 70} ${y - 330} ${x - 30} ${y - 350} ${x - 18} ${y - 352}C${x - 40} ${y - 420} ${x + 40} ${y - 420} ${x + 20} ${y - 352}C${x + 60} ${y - 340} ${x + 66} ${y - 300} ${x + 50} ${y - 240}L${x + 64} ${y}Z`;
  const sets = b.board!.sets.map((s, i): RoughSet => {
    const dark = i % 2 === 1;
    const blocks: Block[] = [
      { id: 'sky', what: 'sky', z: 40, d: 'M-1700 -900H1700V900H-1700Z', colour: tone(dark ? 0.2 : 0.75) },
      { id: 'far', what: 'far hills', z: 5, d: `M-1700 ${120 - 30 * i}L-900 ${-60 + 40 * i}L-200 60L500 ${-40 - 20 * i}L1100 40L1700 -20V900H-1700Z`, colour: tone(dark ? 0.35 : 0.55) },
      { id: 'ground', what: 'the ground', z: 0.1, d: 'M-1700 210L1700 190V900H-1700Z', colour: tone(dark ? 0.1 : 0.4) },
      { id: 'wall', what: 'the wall', z: 0.15, d: 'M-1700 -420L230 -260V250L-1700 420Z', colour: tone(dark ? 0.6 : 0.95) },
      { id: 'one', what: 'somebody, standing', z: 0, d: person(420, 330), colour: tone(dark ? 0.98 : 0.02), during: [0, 0.6] },
      { id: 'one-later', what: 'the same one, nearer to the wall', z: 0, d: person(330, 340), colour: tone(dark ? 0.98 : 0.02), during: [0.6, 1] },
      { id: 'near', what: 'a post close by', z: -0.4, d: 'M700 -900L820 -900L840 900L690 900Z', colour: tone(0.05) },
    ];
    const surfaces: Surface[] = [
      { id: 'wall', what: 'The long wall, painted on by hand', layer: 'wall', quad: WALL, tall: [[-420, -272], [-50, -235], [-50, 175], [-420, 200]], rows: 3, align: 'left', colours: dark ? [tone(0), tone(1)] : [tone(0.05), tone(1)], arrive: 'written', leave: 'stays' },
      { id: 'ground', what: 'The wet ground, the words lie on it like light', layer: 'ground', quad: GROUND, tall: [[-170, 250], [170, 250], [200, 500], [-200, 500]], rows: 2, align: 'middle', colours: dark ? [tone(1), tone(0)] : [tone(0), tone(1)], arrive: 'light', leave: 'fade', opacity: 0.95 },
    ];
    if (s.id === b.key?.id && b.key?.surfaces?.length) {
      const on = b.key.surfaces.map((x) => ({ ...x, layer: 'wall', behind: undefined }));
      return { id: s.id, light: b.key.light!, blocks: blocks.map((x) => (x.id === 'wall' ? { ...x, d: 'M-1700 -900H900V520H-1700Z', colour: tone(0.5) } : x)), surfaces: on, shots: b.key.shots! };
    }
    return { id: s.id, light: { from: [-600, -600], colour: tone(1), dark: tone(0), strength: 0.5 }, blocks, surfaces, shots: FILMED };
  });
  return { sets };
}

/** what the words are on, in a made-up place, and one thing in front of them */
function onTop(set: PaintedSet, r: RoughSet, s: Style) {
  const { c, p } = names(s);
  // (its houses and its ground go behind what is agreed)
  for (const l of set.layers) if (l.id === 'mid') l.z = 0.6;
  for (const b of r.blocks) {
    if (!r.surfaces.some((x) => x.layer === b.id)) continue;
    const layer: Layer = {
      id: b.id,
      kind: 'drawn',
      z: b.z,
      air: 0,
      items: [
        { id: 'face', shapes: [{ d: b.d, fill: { colour: b.colour, paint: p(0) }, line: { colour: c(1), weight: 1.4 } }] },
        { id: 'twig', at: [120, -60], pivot: [80, 0], moves: [{ do: 'turn', by: 4, on: { of: 'wind' } }], shapes: [{ d: 'M90 0C40 -10 0 -30 -40 -34M50 -8C40 -30 30 -40 10 -56', line: { colour: c(1), weight: 1.6 } }] },
      ],
    };
    const at = set.layers.findIndex((l) => l.z < b.z);
    set.layers.splice(at < 0 ? set.layers.length : at, 0, layer);
  }
  const who = set.layers.find((l) => l.id === 'mid');
  if (who?.kind === 'drawn') {
    const cast = who.items.filter((i) => i.id.startsWith('cast:'));
    who.items = who.items.filter((i) => !cast.includes(i));
    const near = set.layers.findIndex((l) => l.z < 0);
    set.layers.splice(near < 0 ? set.layers.length : near, 0, { id: 'who', kind: 'drawn', z: 0, items: cast.map((i) => ({ ...i, at: [430, 330], size: 1.5 })) });
  }
  set.surfaces = r.surfaces.map((x) => ({ ...x, behind: x.layer === 'wall' ? 'twig' : undefined }));
}

/** a made-up key picture with a wall to write on */
function withWords(set: PaintedSet, s: Style): Surface[] {
  const c = byLight(s.colours);
  set.layers.splice(3, 0, { id: 'board', kind: 'drawn', z: 0.1, air: 0, items: [{ id: 'plank', shapes: [{ d: 'M-330 -300L330 -280L322 -60L-326 -70Z', fill: { colour: c[c.length - 1], paint: Object.keys(s.paints)[0] } }] }] });
  return [{ id: 'board', what: 'A board at the end of the pier, stencilled', layer: 'board', quad: [[-300, -280], [300, -262], [294, -80], [-296, -88]], tall: [[-220, -270], [220, -262], [216, -80], [-216, -88]], rows: 2, align: 'middle', colours: [c[0], c[c.length - 1]], arrive: 'cut', leave: 'cut' }];
}
