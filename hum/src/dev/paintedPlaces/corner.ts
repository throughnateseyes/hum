/**
 * A street corner after rain, for words that are in the picture: a wall going away from us that somebody writes
 * on, a wet road, a shop window with a sign in it. The sentences are made up; `lyrics` gives them times in the
 * 64 s test song. Look at it with painted.html?set=/src/dev/paintedPlaces/corner.ts&raw=1 after `stage()`.
 */
import type { Lyrics } from '../../core/types';
import type { Item, PaintedSet, Staging, Style, XY } from '../../painted/format';
import { printOf, putStaging } from '../../painted/letters/lines';
import { lettersOf } from '../../painted/stage/hand';
import { gouacheStyle } from '../paintedPeople/gouache.ts';
import { l, s } from './hand.ts';

export const style: Style = {
  ...gouacheStyle,
  name: 'Night shift gouache',
  // (the wall is lit from the shop, but stays dark enough for mustard to read on it)
  colours: { ...gouacheStyle.colours, slate: '#315553' },
  paints: {
    ...gouacheStyle.paints,
    wall: { kind: 'gouache', opacity: 1, grain: 0.4, rough: 0.3, edge: 0.15, vary: 0.45, stroke: { length: 130, width: 24, show: 0.5, angle: -4 } },
    sign: { kind: 'gouache', opacity: 0.96, grain: 0.35, rough: 0.35, edge: 0.15, vary: 0.25, stroke: { length: 40, width: 7, show: 0.5, follow: true } },
  },
  hand: { base: 'signpainter', manner: 'house paint, a two-inch brush, standing on a crate', case: 'caps', weight: 0.5, wide: 0.95, slant: 0, contrast: 0.25, loose: 0.4, gap: 0.12, paint: 'sign' },
};

/** where the wall goes to: every course of it runs to this point */
const GONE: XY = [1500, 150];
/** a point of the wall: how far along the page, and how far down it (0 its top, 1 its foot) */
const on = (x: number, v: number): XY => {
  const f = (GONE[0] - x) / 2389;
  return [x, GONE[1] + f * (-750 + 862 * v)];
};
const p = ([x, y]: XY) => `${Math.round(x)} ${Math.round(y)}`;
const patch = (x0: number, x1: number, v0: number, v1: number) => `M${p(on(x0, v0))}L${p(on(x1, v0 + 0.01))}L${p(on(x1 + 6, v1 - 0.01))}L${p(on(x0 - 8, v1))}Z`;

/** the one who writes: seen from behind, all coat, a pot of paint at the end of the arm. Feet on y 0, 430 tall */
const painter: Item = {
  id: 'painter',
  at: [204, 253],
  size: 0.86,
  // (as far out as they like to hold it)
  follows: { surface: 'wall', tip: [-321, -351], how: 'carry' },
  items: [
    { id: 'legs', shapes: [s('M-52 -70L-12 -72L-16 -6L-14 4L-62 4L-56 -10Z M10 -72L50 -70L52 -10L62 4H12L16 -8Z', 'pine', 'flat')] },
    {
      // the arm that writes: the brush on its long handle goes where the letters come, and they walk along behind it
      id: 'brush-arm', at: [-66, -298], follows: { surface: 'wall', tip: [-214, -67], how: 'touch', joint: 'forearm' },
      shapes: [
        s('M18 -14C6 -30 -18 -26 -24 -8C-38 28 -56 68 -66 96C-67 115 -42 124 -29 111C-14 78 8 36 20 12Z', 'wine', 'flat'),
        s('M-10 -20C-22 -18 -26 -4 -30 10C-42 42 -58 72 -64 96L-52 101C-40 62 -22 20 -4 -18Z', 'amber', 'dry'),
      ],
      items: [
        {
          id: 'forearm', at: [-48, 104],
          shapes: [
            s('M-34 -38L-40 -32L-141 -142L-134 -149Z', 'brown', 'flat'),
            s('M-131 -151L-143 -140C-152 -148 -163 -160 -168 -173C-155 -170 -140 -162 -131 -151Z', 'cream', 'flat'),
            s('M-127 -147L-138 -136L-144 -142L-133 -153Z', 'umber', 'flat'),
            s('M14 8C6 22 -14 20 -22 8C-38 -14 -56 -36 -68 -54L-46 -76C-28 -56 0 -30 14 -8Z', 'wine', 'flat'),
            s('M14 -8C0 -30 -28 -56 -46 -76L-54 -68C-36 -50 -14 -26 2 -6Z', 'amber', 'dry'),
            s('M-66 -54C-78 -58 -84 -70 -76 -80C-66 -90 -52 -86 -46 -76C-46 -64 -54 -54 -66 -54Z', 'rose', 'flat'),
          ],
        },
      ],
    },
    {
      id: 'coat', moves: [{ do: 'wide', by: 0.012, on: { of: 'clock', every: 5 } }],
      shapes: [
        s('M-44 -336C-86 -318 -96 -250 -100 -190C-104 -136 -110 -96 -118 -58C-60 -44 50 -44 112 -60C102 -110 98 -160 92 -206C88 -262 78 -318 40 -336C16 -346 -20 -346 -44 -336Z', 'brick', 'flat'),
        s('M-44 -336C-86 -318 -96 -250 -100 -190C-104 -136 -110 -96 -118 -58C-100 -54 -84 -52 -66 -50C-70 -130 -66 -220 -30 -338Z', 'wine', 'flat'),
        s('M62 -322C82 -296 88 -250 92 -206C98 -160 102 -110 112 -60L92 -56C86 -130 82 -230 50 -330Z', 'mustard', 'dry'),
        s('M-8 -200C-2 -150 -4 -100 -6 -48L2 -48C6 -100 6 -150 -2 -200Z', 'wine', 'dry'),
      ],
    },
    { id: 'pot-arm', at: [76, -290], shapes: [s('M-22 -14C2 -30 24 -10 26 20C30 70 34 110 30 146L6 148C2 100 -12 50 -22 -14Z', 'brick', 'flat'), s('M12 -14C24 0 26 20 28 60C32 90 34 120 30 146L20 146C22 96 18 40 4 -16Z', 'mustard', 'dry'), s('M4 144L32 142L30 166L10 168Z', 'rose', 'flat'), l('M-2 172C4 150 38 148 46 170', 'pine', 0.8), s('M-8 170H52L46 224H-2Z', 'teal', 'flat'), s('M34 170H52L46 224H32Z', 'cream', 'dry'), s('M-8 170C0 162 44 162 52 170C44 178 0 178 -8 170Z', 'cream', 'flat')] },
    {
      id: 'head', at: [-6, -338], turn: -7, moves: [{ do: 'turn', by: 3, on: { of: 'clock', every: 9 } }],
      shapes: [s('M-16 6L-14 -18H16L18 6Z', 'brown', 'flat'), s('M-28 -40C-30 -74 -12 -88 6 -86C26 -84 36 -66 32 -44C28 -20 16 -8 0 -8C-16 -10 -26 -22 -28 -40Z', 'umber', 'flat'), s('M-36 -52C-32 -88 -8 -98 10 -96C32 -92 42 -72 38 -52C14 -62 -12 -62 -36 -52Z', 'mustard', 'flat'), s('M-36 -52C-32 -88 -8 -98 4 -96C-14 -84 -20 -70 -20 -56Z', 'amber', 'dry')],
    },
  ],
};

const FLOOR = 'M-1700 352L330 222L1700 236V900H-1700Z';

export const set: PaintedSet = {
  id: 'corner',
  name: 'The corner, after rain',
  what: 'A long dark wall runs away down a wet street; somebody in a big coat is writing on it. Across the gap a shop is still lit.',
  changes: 'The wall fills with what is sung.',
  light: { from: [560, -260], colour: 'mustard', dark: 'pine', strength: 0.5 },
  air: { colour: 'teal', amount: 0.35 },
  layers: [
    { id: 'sky', z: 20, air: 0, kind: 'drawn', items: [
      { id: 'dusk', shapes: [s('M-1700 -900H1700V400H-1700Z', 'pine', 'wall', { into: { colour: 'teal', angle: 90, from: 0.35, to: 0.9 } }), s('M200 40C340 20 460 26 640 10L660 60L180 90Z', 'rose', 'dry'), s('M240 74C360 62 470 66 620 54L640 110L200 130Z', 'mustard', 'dry')] },
    ] },
    { id: 'far', z: 3, air: 0.35, kind: 'drawn', items: [
      { id: 'roofs', shapes: [s('M180 260V20L230 -20L280 16V-60L300 -62V60H360V-8L420 -50L476 -6V40H620V260Z', 'night', 'flat'), s('M206 60h16v22h-16Z M240 58h16v22h-16Z M392 22h18v24h-18Z M430 60h18v24h-18Z', 'mustard', 'flat', {}, { glow: 0.5 })] },
    ] },
    { id: 'street', z: 0, air: 0, kind: 'drawn', items: [
      { id: 'road', shapes: [s(FLOOR, 'pine', 'wall'), s('M-1700 300L330 200L340 226L-1700 356Z', 'night', 'flat')] },
      { id: 'wall', shapes: [
        s(`M${p(on(-1700, 0))}L${p(on(330, 0))}L${p(on(330, 1))}L${p(on(-1700, 1))}Z`, 'night', 'wall', { into: { colour: 'slate', angle: 0, from: 0.45, to: 1 } }),
        s(patch(-1700, 334, -0.03, 0.02), 'umber', 'flat'), s(patch(-1700, 334, 0.02, 0.035), 'pine', 'dry'),
        s(patch(-1700, 330, 0.93, 1), 'pine', 'flat'),
      ] },
      { id: 'bricks', shapes: [
        s([[-860, 0.86], [-700, 0.89], [-640, 0.82], [-330, 0.87], [-120, 0.83], [40, 0.88], [120, 0.1], [180, 0.14], [-60, 0.08], [-420, 0.07], [-800, 0.09], [-760, 0.06]].map(([x, v]) => patch(x, x + 46 * (1500 - x) / 2389 + 14, v, v + 0.022)).join(''), 'teal', 'dry'),
        s([[-820, 0.89], [-560, 0.85], [-250, 0.89], [-20, 0.85], [200, 0.85], [-300, 0.055], [220, 0.08], [-600, 0.05]].map(([x, v]) => patch(x, x + 50 * (1500 - x) / 2389 + 10, v, v + 0.022)).join(''), 'pine', 'dry'),
      ] },
      { id: 'corner-edge', shapes: [s(`M${p(on(322, 0))}L336 ${Math.round(on(336, 0)[1])}L338 208L324 210Z`, 'mustard', 'dry')] },
      painter,
    ] },
    { id: 'shop', z: 0, air: 0, kind: 'drawn', items: [
      { id: 'front', shapes: [
        s('M476 236V-560H1700V244Z', 'wine', 'wall'), s('M476 -560H1700V-520H476Z', 'umber', 'flat'),
        s('M520 -196H980V132H520Z', 'umber', 'flat'), s('M538 -178H962V112H538Z', 'pine', 'wall'),
        s('M538 112H962V60C900 72 860 40 800 58C740 74 690 44 620 62C590 70 560 60 538 66Z', 'amber', 'dry', { opacity: 0.55 }),
        s('M1030 -176H1190V236H1030Z', 'umber', 'flat'), s('M1048 -156H1172V40H1048Z', 'mustard', 'flat', {}, { glow: 0.35 }),
        s('M506 132H996V160H506Z', 'brick', 'flat'),
      ] },
      { id: 'awning', moves: [{ do: 'high', by: 0.03, on: { of: 'wind' } }], pivot: [740, -270], shapes: [s('M500 -278H1000L1040 -200L1020 -184L1000 -200L970 -182L940 -200L910 -182L880 -200L850 -182L820 -200L790 -182L760 -200L730 -182L700 -200L670 -182L640 -200L610 -182L580 -200L550 -182L520 -200L490 -184L462 -200Z', 'brick', 'flat'), s('M560 -278H620L610 -182L580 -200L550 -182Z M690 -278H750L760 -200L730 -182L700 -200Z M820 -278H880L910 -182L880 -200L850 -182Z M950 -278H1000L1040 -200L1020 -184L1000 -200Z', 'cream', 'flat')] },
    ] },
    { id: 'wet', z: 0, air: 0, kind: 'mirror', y: 228, in: FLOOR, ripple: 0.45, tint: 'pine', amount: 0.7 },
    { id: 'shine', z: 0, kind: 'light', at: [760, -20], radius: 420, colour: 'amber', strength: 0.22 },
    { id: 'rain', z: -0.2, kind: 'air', go: 'fall', speed: 620, near: -0.4, far: 1.5, n: 70, item: { id: 'drop', shapes: [s('M-1 -16L1 -16L1.4 12L-1.4 12Z', 'lilac', 'dry')] } },
  ],
  shots: [
    { id: 'whole', size: 1, serves: { reveal: 3, release: 3, drift: 1, aftermath: 2 }, from: { hold: [-880, -480, 1740, 960] }, to: { hold: [-860, -470, 1700, 940] }, tall: { from: { hold: [-250, -480, 540, 960] }, to: { hold: [-240, -470, 530, 950] } }, move: 'creep' },
    { id: 'wall', size: 2, serves: { drift: 3, lift: 3, rush: 2, glow: 2, release: 2 }, from: { hold: [-880, -560, 1230, 800] }, to: { hold: [-864, -550, 1210, 785] }, tall: { from: { hold: [-270, -400, 540, 700] }, to: { hold: [-262, -395, 530, 690] } }, move: 'creep' },
    { id: 'window', size: 3, serves: { hush: 3, ache: 3, held: 2 }, from: { hold: [500, -300, 500, 480] }, to: { hold: [510, -290, 480, 460] }, move: 'creep' },
    { id: 'road', size: 3, serves: { float: 3, aftermath: 3, hush: 1 }, from: { hold: [-520, 130, 960, 370] }, to: { hold: [-510, 140, 940, 360] }, tall: { from: { hold: [-270, 0, 540, 480] }, to: { hold: [-265, 5, 530, 475] } }, move: 'creep' },
  ],
  surfaces: [
    {
      id: 'wall', what: 'the long wall, written on with house paint', layer: 'street', behind: 'painter',
      // (over the shoulder of who writes: what they have just written stays in sight)
      quad: [on(-830, 0.09), on(84, 0.09), on(84, 0.66), on(-830, 0.66)],
      tall: [on(-240, 0.1), on(74, 0.1), on(74, 0.84), on(-240, 0.84)],
      rows: 6, align: 'left', colours: ['cream', 'mustard'], opacity: 0.97, arrive: 'written', leave: 'stays', before: 0.25,
    },
    {
      id: 'road', what: 'the wet road: the words lie on it like light', layer: 'wet',
      quad: [[-400, 296], [400, 296], [560, 470], [-560, 470]],
      tall: [[-215, 290], [225, 290], [262, 470], [-252, 470]],
      rows: 2, align: 'middle', colours: ['cream', 'rose'], opacity: 0.85, arrive: 'soak', leave: 'washed',
    },
    {
      id: 'window', what: 'a sign in the shop window', layer: 'shop',
      quad: [[560, -150], [940, -150], [940, 60], [560, 60]],
      rows: 3, align: 'middle', colours: ['rose', 'mustard'], arrive: 'light', leave: 'cut', glow: 0.5, moves: [{ do: 'light', by: 0.12, on: { of: 'beat' } }],
    },
  ],
};

/* ───────── something to sing, and where it goes ───────── */

const SUNG: [number, string, string, number[]?][] = [
  [2, 'We left the kitchen light on', 'wall'],
  [6, 'so you could find the door', 'wall', [5]],
  [10, 'Every road remembers rain', 'road'],
  [14, 'Open late for dreamers', 'window'],
  [18, 'Paint it big enough to see', 'wall', [2]],
  [22, 'Puddles keep the evening', 'road'],
  [26, 'We left the kitchen light on', 'wall'],
  [30, 'Nobody walks alone tonight', 'wall', [0]],
  [34, 'Every road remembers rain', 'road'],
  [38, 'Hold still and listen', 'window'],
  [42, 'Morning is a brand new brush', 'wall', [5]],
  [46, 'so you could find the door', 'wall', [5]],
  [52, 'Somebody will read this', 'wall'],
];
export const lyrics: Lyrics = {
  synced: true,
  source: 'pasted',
  lines: SUNG.map(([t, text]) => {
    const parts = text.split(' ');
    const step = 2.4 / parts.length;
    return { t, end: t + 2.6, text, words: parts.map((w, i) => ({ text: w, t: t + i * step, end: t + (i + 0.92) * step })) };
  }),
};
export const words: Staging[] = SUNG.map(([, text, surface, strong], line) => ({ line, print: printOf(text), set: 'corner', surface, idea: '', ...(strong ? { strong } : {}) }));

/** on painted.html (its scene is "painted-dev"): the words are staged and the sentences are the song's */
export const stage = (world = 'dev') => putStaging(world, { words, sets: [set], style, letters: lettersOf(style) });

export default { style, set, cast: {} };
