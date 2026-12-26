/**
 * Dev helper: ugly sets that use every part of the painted format at least once, to check the stage with
 * (painted.html?set=/src/dev/paintedProof.ts&export=PROOF&n=0). They are for finding mistakes, not for looking at.
 *
 *   0 moves    a grid, one kind of move or placing in each cell, with an F so a flip or a wrong turn shows
 *   1 weather  every kind of layer: shader, air four ways, mirror, light, beam, glow, soft, a finish
 *   2 heavy    as much as a set may hold, to see what it costs
 *   4 wings    the bird of paintedPeople with wings that swing right through flat and below its body
 *   3 broken   GLSL that doesn't compile, in a layer and in the finish
 */
import { flight } from './paintedPeople';
import type { Item, Layer, Move, PaintedSet, Shape, Signal, SignalId, Style } from '../painted/format';

const style: Style = {
  name: 'Proof',
  manner: '',
  people: '',
  paper: { colour: '#f3ead6', kind: 'cold', grain: 0.4 },
  colours: { ink: '#1c1a22', red: '#c8402f', blue: '#2f5d8c', gold: '#e6b040', green: '#4c7a4a', cream: '#f7ecd0', dusk: '#51426b', pink: '#e59a96' },
  paints: {
    flat: { kind: 'flat' },
    body: { kind: 'gouache', stroke: { length: 90, width: 14, show: 0.4 } },
    wash: { kind: 'wash', edge: 0.6, bleed: 0.3, vary: 0.5 },
  },
  line: { kind: 'ink', width: 3, taper: 0.4, wobble: 0.2, dry: 0.2 },
  shade: { kind: 'wash', colour: 'dusk', strength: 0.5 },
  boil: { rate: 6, amount: 0.3 },
  steps: 12,
};
const rect = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}Z`;
const oval = (x: number, y: number, a: number, b: number) => `M${x - a} ${y}A${a} ${b} 0 1 1 ${x + a} ${y}A${a} ${b} 0 1 1 ${x - a} ${y}Z`;
const fill = (d: string, colour: string, paint = 'body'): Shape => ({ d, fill: { colour, paint } });
/** an F, foot at (0,0): its arms point right */
const F = (colour: string): Shape => fill('M-12 0V-90H45V-68H12V-52H36V-32H12V0Z', colour, 'flat');
const on = (of: SignalId, more: Partial<Signal> = {}): Signal => ({ of, ...more });
const mv = (what: Move['do'], by: number, s: Signal): Move => ({ do: what, by, on: s });

const CELLS: Omit<Item, 'at'>[] = [
  { id: 'still', shapes: [F('ink')] },
  { id: 'turn90', turn: 90, shapes: [F('red')] },
  { id: 'flip', flip: true, shapes: [F('blue')] },
  { id: 'pivot-top', pivot: [0, -90], turn: 45, shapes: [F('green')] },
  { id: 'lean', moves: [mv('lean', 0.6, on('clock', { from: 0, to: 0.001 }))], shapes: [F('dusk')] },
  { id: 'sizes', items: [{ id: 'sz1', at: [-30, 0], size: 0.5, shapes: [F('ink')] }, { id: 'sz2', at: [20, 0], moves: [mv('high', 0.5, on('clock', { to: 0.001 })), mv('wide', -0.4, on('clock', { to: 0.001 }))], shapes: [F('red')] }] },
  { id: 'wind', moves: [mv('turn', 14, on('wind'))], shapes: [F('green')] },
  {
    id: 'legs',
    shapes: [fill(oval(0, -80, 16, 20), 'ink')],
    items: [0, 0.5].map((phase, i) => ({
      id: `thigh${i}`,
      at: [0, -62] as [number, number],
      moves: [mv('turn', 26, on('step', { phase }))],
      shapes: [fill(rect(-6, 0, 12, 34), i ? 'red' : 'blue')],
      items: [{ id: `shin${i}`, at: [0, 32] as [number, number], moves: [mv('turn', 24, on('step', { phase: phase + 0.25, from: 0 }))], shapes: [fill(rect(-5, 0, 10, 32), i ? 'pink' : 'gold')] }],
    })),
  },
  { id: 'story', moves: [mv('x', 60, on('story')), mv('y', -30, on('peak'))], shapes: [F('gold')] },
  { id: 'when', when: on('story', { from: 0.4, to: 0.41 }), enter: 'fade', shapes: [F('red')], items: [{ id: 'whenkid', at: [30, -20], shapes: [fill(oval(0, 0, 25, 25), 'blue')] }] },
  { id: 'when-drawn', when: on('chorus'), enter: 'drawn', shapes: [F('blue'), { d: 'M-50 10C-20 -20 20 40 60 5', line: { colour: 'ink', weight: 2 } }] },
  { id: 'when-grow', when: on('rise'), enter: 'grow', shapes: [F('green')] },
  { id: 'drawn', faint: 1, moves: [mv('drawn', 1, on('shot'))], shapes: [F('red')], items: [{ id: 'drawnkid', at: [40, 0], shapes: [fill(oval(0, -30, 20, 30), 'gold')] }] },
  { id: 'along', path: 'M-60 -10C-60 -90 60 -90 60 -10', moves: [mv('along', 1, on('clock', { every: 5 }))], shapes: [fill(oval(0, 0, 10, 6), 'red')] },
  { id: 'fade', moves: [mv('fade', -0.8, on('clock', { every: 3, ease: 'soft' }))], shapes: [F('ink')], items: [{ id: 'fk', at: [10, -40], shapes: [fill(oval(0, 0, 30, 30), 'pink', 'flat')] }] },
  { id: 'kick', moves: [mv('size', 0.4, on('kick')), mv('light', 1, on('snare'))], shapes: [F('red')] },
  { id: 'spring', moves: [mv('turn', 25, on('beat', { ease: 'spring' }))], shapes: [F('blue')] },
  { id: 'many-in', many: { n: 24, in: [-60, -90, 120, 90], size: 0.4, turn: 40, deep: 0.5, colours: ['red', 'blue', 'gold'], seed: 4 }, shapes: [fill(oval(0, 0, 9, 9), 'red', 'flat')] },
  { id: 'many-round', many: { n: 60, in: [-60, -100, 120, 100], round: true, turn: 180 }, shapes: [fill('M0 0C10 -10 20 -4 22 0C14 8 6 6 0 0Z', 'green', 'flat')] },
  { id: 'many-along', many: { n: 14, along: 'M-60 -20C-20 -90 20 40 60 -40', spread: 6 }, shapes: [fill(oval(0, 0, 5, 5), 'dusk', 'flat')], moves: [mv('y', 8, on('wind'))] },
  { id: 'clip', shapes: [{ ...fill(oval(0, -45, 45, 45), 'cream'), inside: 'start', line: { colour: 'ink' } }, fill(rect(-60, -50, 120, 20), 'red'), fill(rect(-60, -20, 120, 20), 'blue'), { d: 'M0 0L0 0', inside: 'end' }, { d: oval(20, -60, 10, 10), cut: true }] },
  { id: 'glow', shapes: [{ ...fill(rect(-20, -70, 40, 40), 'gold'), glow: 1 }], moves: [mv('light', 1, on('beat'))] },
  { id: 'cast:friend' },
  { id: 'lyric', moves: [mv('size', 0.5, on('word')), mv('turn', 10, on('line'))], shapes: [F('dusk')] },
];
const wide = { hold: [-520, -420, 1040, 840] as [number, number, number, number] };
const all: Layer[] = [
  { kind: 'drawn', id: 'page', z: 0.6, items: [{ id: 'card', shapes: [fill(rect(-1600, -800, 3200, 1600), 'cream', 'wash')] }] },
  { kind: 'drawn', id: 'grid', z: 0, air: 0, items: CELLS.map((c, i) => ({ ...c, at: [-420 + (i % 6) * 168, -250 + Math.floor(i / 6) * 190] as [number, number] })) },
];
const moves: PaintedSet = {
  id: 'proof-moves', name: 'Moves', what: '', changes: '',
  light: { from: [-600, -700], colour: 'cream', dark: 'dusk', strength: 0.3 },
  air: { colour: 'cream', amount: 0.1 },
  layers: all,
  shots: [
    { id: 'all', size: 1, serves: { drift: 3 }, from: wide, to: wide },
    { id: 'left', size: 3, serves: { lift: 3, release: 2 }, from: { hold: [-520, -380, 520, 380] }, to: { hold: [-420, -200, 420, 300], tilt: 3 }, move: 'settle' },
    { id: 'legs', size: 5, serves: { ache: 3, hush: 2 }, from: { hold: [-320, -180, 130, 130] }, to: { hold: [-320, -180, 120, 120] }, move: 'creep' },
    { id: 'right', size: 3, serves: { fury: 3, rush: 2 }, from: { hold: [0, -380, 520, 380], sit: [0.4, 0.5] }, to: { hold: [0, 0, 520, 380], into: 0.3 } },
  ],
};
const cast: Record<string, Item> = { friend: { id: 'friend', shapes: [fill(oval(0, -70, 20, 22), 'pink'), fill(rect(-18, -50, 36, 50), 'blue')], items: [{ id: 'arm', at: [18, -46], moves: [mv('turn', -40, on('wind'))], shapes: [fill(rect(-5, 0, 10, 40), 'red')] }] } };

const hills = (y: number, up: number, colour: string): Item => ({ id: `hill-${colour}-${y}`, shapes: [fill(`M-1700 900V${y}C-1100 ${y - up} -700 ${y + up} -200 ${y}S900 ${y - up} 1700 ${y}V900Z`, colour)] });
const tree = (id: string, x: number, y: number, size: number): Item => ({
  id, at: [x, y], size,
  shapes: [fill('M-9 0L-6 -120H6L9 0Z', 'ink')],
  items: [{ id: `${id}-crown`, at: [0, -120], moves: [mv('lean', 0.08, on('wind')), mv('turn', 3, on('gust'))], shapes: [fill(oval(0, -50, 70, 80), 'green')] }],
});
const SKY = `vec4 layer(vec2 page, vec2 uv) {
  float n = fbm(page * 0.0024 + vec2(uTime * 0.01, 0.0));
  vec3 c = mix(c_dusk, c_pink, smoothstep(-400.0, 250.0, page.y + n * 160.0));
  float sun = smoothstep(72.0, 66.0, length(page - vec2(260.0, 40.0 - 260.0 * uStory)));
  giveLight = sun;
  return vec4(mix(c, c_gold, sun), 1.0);
}`;
const weatherLayers: Layer[] = [
  { kind: 'shader', id: 'sky', z: 40, code: SKY },
  { kind: 'drawn', id: 'far', z: 8, items: [hills(120, 60, 'dusk')] },
  { kind: 'drawn', id: 'mid', z: 2.5, items: [hills(150, 40, 'blue'), tree('t1', -400, 150, 1), tree('t2', 300, 140, 1.3)] },
  { kind: 'mirror', id: 'lake', z: 0.8, y: 170, ripple: 0.5, tint: 'blue', amount: 0.8 },
  { kind: 'light', id: 'pool', z: 0.5, at: [260, 60], radius: 420, colour: 'gold', strength: 0.35 },
  { kind: 'drawn', id: 'bank', z: 0, items: [{ id: 'ground', shapes: [fill('M-1700 900V360C-800 300 200 420 1700 340V900Z', 'green')] }, tree('t3', -260, 370, 2), { id: 'cast:friend', at: [120, 380], size: 1.6 }] },
  { kind: 'light', id: 'beam', z: 0, at: [-500, -700], to: [100, 300], radius: 160, colour: 'cream', strength: 0.25, moves: [mv('fade', 0.5, on('beat'))] },
  { kind: 'air', id: 'snow', z: 0, go: 'fall', n: 220, speed: 70, near: -0.6, far: 6, amount: on('story', { from: 0.1, to: 0.7 }), item: { id: 'flake', shapes: [fill(oval(0, 0, 7, 7), 'cream', 'flat')] } },
  { kind: 'air', id: 'sparks', z: 0, go: 'rise', n: 40, speed: 50, near: -0.2, far: 1, item: { id: 'spark', shapes: [{ ...fill(oval(0, 0, 3, 3), 'gold', 'flat'), glow: 1 }] } },
  { kind: 'air', id: 'birds', z: 0, go: 'drift', n: 12, speed: 90, near: 3, far: 7, item: { id: 'bird', shapes: [{ d: 'M-30 0Q-14 -16 0 0Q14 -16 30 0', line: { colour: 'ink', weight: 2 } }], moves: [mv('high', -0.6, on('clock', { every: 0.8 }))] } },
  { kind: 'air', id: 'leaves', z: 0, go: 'swirl', n: 16, speed: 60, near: -0.3, far: 0.5, item: { id: 'leaf', shapes: [fill('M0 0C10 -14 26 -8 30 0C20 10 8 8 0 0Z', 'red')] } },
  { kind: 'drawn', id: 'fore', z: -0.45, soft: 0.7, items: [{ id: 'branch', at: [-560, -420], shapes: [fill('M-900 -400H300C200 -300 100 -340 0 -290C-200 -200 -400 -300 -900 -200Z', 'ink')], moves: [mv('y', 10, on('wind'))] }] },
];
const weather: PaintedSet = {
  id: 'proof-weather', name: 'Weather', what: '', changes: '',
  light: { from: [260, -200], colour: 'gold', dark: 'dusk', strength: 0.5 },
  air: { colour: 'pink', amount: 0.5 },
  layers: weatherLayers,
  shots: [
    { id: 'wide', size: 1, serves: { drift: 3, reveal: 3 }, from: { hold: [-640, -420, 1280, 840] }, to: { hold: [-540, -360, 1080, 740] } },
    { id: 'truck', size: 2, serves: { lift: 3, float: 2 }, from: { hold: [-620, -260, 720, 560] }, to: { hold: [-120, -260, 720, 560] } },
    { id: 'friend', size: 4, serves: { hush: 3, ache: 3 }, from: { hold: [20, 200, 200, 220] }, to: { hold: [40, 215, 160, 190] }, move: 'creep' },
    { id: 'into', size: 2, serves: { release: 3, fury: 3 }, from: { hold: [-480, -300, 960, 640] }, to: { hold: [-480, -300, 960, 640], into: 0.75 } },
  ],
};
const weatherStyle: Style = { ...style, finish: 'vec3 finish(vec3 col, vec2 page, vec2 uv) { float v = smoothstep(0.95, 0.3, length(uv - 0.5)); return col * mix(0.72, 1.0, v) * (0.94 + 0.06 * paper(page)); }' };

const heavy: PaintedSet = {
  ...weather,
  id: 'proof-heavy',
  layers: weatherLayers.map((l) =>
    l.id === 'bank' && l.kind === 'drawn'
      ? { ...l, items: [...l.items, ...Array.from({ length: 105 }, (_, i) => tree(`h${i}`, -900 + ((i * 97) % 1800), 330 + ((i * 31) % 60), 0.6 + ((i * 7) % 5) * 0.25)), { id: 'grass', many: { n: 400, in: [-1000, 350, 2000, 400] as [number, number, number, number], deep: 0.6, size: 0.4 }, moves: [mv('lean', 0.3, on('wind'))], shapes: [fill('M-3 0Q0 -30 8 -44Q6 -20 3 0Z', 'green', 'flat')] }] }
      : l,
  ),
};
const broken: PaintedSet = { ...weather, id: 'proof-broken', layers: weatherLayers.map((l) => (l.kind === 'shader' ? { ...l, code: 'vec4 layer(vec2 page, vec2 uv) {\n  float a = 1.0;\n  return vec4(c_nothing, a);\n}' } : l)) };

/** the same bird, its wings going all the way through */
const through = (i: Item): Item => ({ ...i, moves: i.moves?.map((m) => (m.do === 'high' ? { ...m, by: -1.75 } : m)), items: i.items?.map(through) });
const wings = { ...flight, set: { ...flight.set, id: 'proof-wings', layers: flight.set.layers.map((l) => (l.kind === 'drawn' ? { ...l, items: l.items.map(through) } : l)) } };

export const PROOF = [
  { style, set: moves, cast },
  { style: weatherStyle, set: weather, cast },
  { style: weatherStyle, set: heavy, cast },
  { style: { ...style, finish: 'vec3 finish(vec3 col, vec2 page, vec2 uv) { return col * nope; }' }, set: broken, cast },
  wings,
];
