import type { Item, Style } from '../../painted/format';

/** Wax crayon on brown paper: everyone in profile, noses like the bow of a ship, blue line, unlikely colours. */
export const crayonStyle: Style = {
  name: 'Snow day wax',
  manner: 'Wax rubbed hard over rough brown paper so the paper glints through, then one blue line drawn slowly round what matters. Shadows are scribbled in blue, never black.',
  people:
    'Always in profile. The nose is the first thing one sees: long, straight, a little proud, in one line with the brow. The eye is one almond with a dark bead at its front. Small chins, big ears, hair scribbled as one lump. Children are four heads tall and dressed in shapes: a sack, two tubes.',
  paper: { colour: '#cbb796', kind: 'rough', grain: 0.8 },
  colours: {
    blue: '#27407f',
    sky: '#7fa6cf',
    snow: '#f6f1e4',
    red: '#d2402b',
    coral: '#ee8a63',
    peach: '#f3c3a0',
    yellow: '#f0bd3e',
    green: '#3e7a57',
    plum: '#6b3553',
    chalk: '#e6ddf0',
  },
  paints: {
    wax: { kind: 'crayon', opacity: 1, grain: 0.4, rough: 0.35, vary: 0.25, stroke: { length: 70, width: 8, angle: -55, show: 0.7 } },
    soft: { kind: 'crayon', opacity: 0.6, grain: 0.9, rough: 0.6, vary: 0.3, stroke: { length: 40, width: 9, angle: -55, show: 0.8 } },
  },
  line: { kind: 'crayon', width: 5, taper: 0.3, wobble: 0.45, dry: 0.4, again: 0.3 },
  shade: { kind: 'hatch', colour: 'blue', strength: 0.4, angle: -55, gap: 9 },
  boil: { rate: 6, amount: 0.3 },
  steps: 12,
};

/** A blink: shut for a fifth of a second, every few seconds */
const blink = (every: number) => ({ of: 'clock', every, from: 0.984, to: 0.988 }) as const;

/** A face in profile, looking right, wind in the hair. The neck's foot is (0,0); 660 tall. */
export const profile: Item = {
  id: 'profile',
  moves: [{ do: 'high', by: 0.008, on: { of: 'clock', every: 4.2 } }],
  items: [
    {
      id: 'hair-back',
      at: [-90, -420],
      moves: [
        { do: 'turn', by: 5, on: { of: 'wind', phase: 0.2 } },
        { do: 'wide', by: 0.06, on: { of: 'wind', phase: 0.35 } },
      ],
      shapes: [
        { d: 'M 60 -190 C -60 -250 -190 -180 -250 -90 C -300 -20 -400 0 -470 -30 C -430 40 -340 70 -270 50 C -310 100 -380 120 -430 110 C -370 180 -250 180 -180 130 C -190 180 -220 210 -260 226 C -140 250 -40 190 0 110 Z', fill: { colour: 'plum', paint: 'wax' } },
        { d: 'M -40 -170 C -160 -150 -220 -60 -320 10', line: { colour: 'blue', weight: 0.8 } },
        { d: 'M -60 -90 C -140 -40 -190 40 -300 80', line: { colour: 'blue', weight: 0.8 } },
        { d: 'M -60 0 C -100 60 -130 110 -200 170', line: { colour: 'blue', weight: 0.7 } },
      ],
    },
    {
      id: 'shoulders',
      shapes: [
        { d: 'M -330 160 C -320 40 -230 -20 -150 -40 L 60 -30 C 120 -10 170 50 190 160 Z', fill: { colour: 'green', paint: 'wax', shade: 0.4 } },
        { d: 'M -330 160 C -320 40 -230 -20 -150 -40', line: { colour: 'blue' } },
        { d: 'M 60 -30 C 120 -10 170 50 190 160', line: { colour: 'blue' } },
      ],
    },
    {
      id: 'head',
      at: [-50, -40],
      moves: [{ do: 'turn', by: -3, on: { of: 'sway' } }],
      items: [
        {
          id: 'face',
          shapes: [
            { d: 'M -110 30 C -100 -40 -106 -110 -140 -210 C -100 -260 -60 -250 -30 -200 L 60 -140 C 50 -90 66 -30 96 24 C 40 60 -50 60 -110 30 Z', fill: { colour: 'peach', paint: 'wax' } },
            { d: 'M -20 -112 C 10 -100 40 -96 62 -98 C 54 -70 62 -40 80 0 C 40 -20 0 -60 -20 -112 Z', fill: { colour: 'coral', paint: 'soft' } },
            {
              d: 'M 60 -560 C 140 -540 176 -480 172 -408 C 172 -394 176 -388 182 -376 C 206 -336 240 -290 270 -256 C 280 -238 260 -230 226 -230 C 212 -228 210 -220 214 -210 C 230 -202 230 -190 214 -184 C 226 -176 224 -164 208 -158 C 198 -152 200 -142 204 -132 C 206 -106 178 -92 146 -96 C 80 -106 20 -130 -20 -180 C -110 -220 -180 -300 -170 -400 C -160 -520 -50 -580 60 -560 Z',
              fill: { colour: 'peach', paint: 'wax', shade: 0.25 },
            },
            { d: 'M 40 -230 a 52 40 0 1 0 0.1 0 Z', fill: { colour: 'coral', paint: 'soft', opacity: 0.8 } },
            { d: 'M 226 -232 C 244 -236 264 -238 272 -250 C 262 -272 250 -284 240 -294 C 232 -270 230 -250 226 -232 Z', fill: { colour: 'coral', paint: 'soft' } },
            {
              d: 'M 112 -546 C 160 -516 176 -470 172 -408 C 172 -394 176 -388 182 -376 C 206 -336 240 -290 270 -256 C 280 -238 260 -230 226 -230 C 212 -228 210 -220 214 -210 C 230 -202 230 -190 214 -184 C 226 -176 224 -164 208 -158 C 198 -152 200 -142 204 -132 C 206 -106 178 -92 146 -96 C 90 -104 40 -122 4 -154',
              line: { colour: 'blue', weight: 1.2 },
            },
            { d: 'M 214 -184 C 198 -184 184 -186 170 -194', line: { colour: 'blue', weight: 0.9 } },
            { d: 'M 214 -210 C 230 -202 230 -190 214 -184 C 200 -186 190 -188 180 -194 C 192 -204 204 -210 214 -210 Z', fill: { colour: 'red', paint: 'soft' } },
            { d: 'M 82 -416 C 106 -446 138 -448 166 -432', line: { colour: 'plum', weight: 2 } },
            { d: 'M 212 -248 C 206 -256 208 -266 216 -270', line: { colour: 'blue', weight: 0.7 } },
          ],
        },
        {
          id: 'eye',
          at: [126, -366],
          shapes: [
            { d: 'M -36 6 C -18 -18 10 -22 30 -10 C 28 4 26 12 18 18 C -2 22 -20 18 -36 6 Z', fill: { colour: 'snow', paint: 'wax' } },
            { d: 'M 8 -17 C 24 -18 30 -4 28 8 C 24 18 14 20 8 16 C 0 8 0 -8 8 -17 Z', fill: { colour: 'blue', paint: 'wax' } },
            { d: 'M -46 10 C -24 -18 6 -26 34 -10', line: { colour: 'blue', weight: 1.3 } },
            { d: 'M -32 10 C -14 20 4 22 18 18', line: { colour: 'blue', weight: 0.5 } },
          ],
        },
        {
          id: 'lid',
          at: [126, -366],
          when: blink(4.6),
          enter: 'cut',
          shapes: [
            { d: 'M -44 8 C -22 -24 12 -28 34 -12 C 34 6 28 20 16 24 C -8 28 -28 22 -44 8 Z', fill: { colour: 'peach', paint: 'wax' } },
            { d: 'M -46 8 C -24 24 4 26 28 12', line: { colour: 'blue', weight: 1.3 } },
          ],
        },
        {
          id: 'hair-front',
          shapes: [
            {
              d: 'M 128 -530 C 100 -600 -20 -640 -120 -580 C -220 -520 -230 -380 -170 -260 C -150 -220 -120 -200 -90 -210 C -100 -250 -90 -290 -60 -300 C -30 -320 -20 -360 -30 -400 C 20 -410 100 -450 128 -530 Z',
              fill: { colour: 'plum', paint: 'wax' },
            },
            { d: 'M 110 -540 C 60 -480 -40 -460 -120 -400', line: { colour: 'blue', weight: 0.8 } },
            { d: 'M 60 -590 C 0 -540 -110 -520 -160 -430', line: { colour: 'blue', weight: 0.8 } },
          ],
        },
        {
          id: 'ear',
          at: [-50, -300],
          shapes: [
            { d: 'M 18 -44 C -4 -70 -48 -56 -46 -14 C -44 24 -20 56 4 52 C 20 48 18 30 14 18 Z', fill: { colour: 'peach', paint: 'wax' } },
            { d: 'M 18 -44 C -4 -70 -48 -56 -46 -14 C -44 24 -20 56 4 52 C 16 48 18 34 14 22', line: { colour: 'blue', weight: 1 } },
            { d: 'M 2 -32 C -22 -40 -30 -10 -14 6 C -6 14 -10 24 -16 26', line: { colour: 'blue', weight: 0.6 } },
          ],
        },
      ],
    },
    {
      id: 'scarf',
      at: [-30, -30],
      shapes: [
        { d: 'M -150 -40 C -60 -10 60 -10 128 -50 C 156 -20 160 30 130 60 C 40 100 -90 90 -170 50 C -190 10 -180 -20 -150 -40 Z', fill: { colour: 'yellow', paint: 'wax', shade: 0.5 } },
        { d: 'M -150 -40 C -60 -10 60 -10 128 -50 C 156 -20 160 30 130 60', line: { colour: 'blue' } },
        { d: 'M -160 0 C -60 40 60 36 140 -4', line: { colour: 'blue', weight: 0.6, gaps: 0.2 } },
      ],
    },
  ],
};

const runLeg = (id: string, x: number, late: number, colour: string): Item => ({
  id,
  at: [x, -128],
  turn: -14,
  moves: [{ do: 'turn', by: -44, on: { of: 'step', phase: late } }],
  shapes: [{ d: 'M -25 0 C -25 -26 25 -26 26 0 C 26 26 22 44 20 60 C 18 78 -18 78 -20 60 C -24 44 -26 26 -25 0 Z', fill: { colour, paint: 'wax' } }],
  items: [
    {
      id: id + '-shin',
      at: [0, 60],
      turn: 12,
      moves: [{ do: 'turn', by: 84, on: { of: 'step', phase: late + 0.68, from: -0.2, to: 1 } }],
      shapes: [
        { d: 'M -20 0 C -20 -20 20 -20 20 0 C 20 20 17 34 16 50 L -17 50 C -20 34 -21 20 -20 0 Z', fill: { colour, paint: 'wax' } },
        { d: 'M -20 42 L 18 40 C 20 48 34 50 44 56 C 52 62 48 72 40 72 L -18 72 C -26 62 -24 50 -20 42 Z', fill: { colour: 'blue', paint: 'wax' } },
      ],
    },
  ],
});

/** A child in a snowsuit running flat out to the right, a foot on every beat. Feet near y 0, 380 tall. */
export const snowChild: Item = {
  id: 'snow-child',
  moves: [{ do: 'y', by: 14, on: { of: 'beat' } }],
  items: [
    {
      id: 'far-arm',
      at: [20, -232],
      turn: -50,
      moves: [{ do: 'turn', by: 40, on: { of: 'step' } }],
      shapes: [
        { d: 'M -18 0 C -18 -20 20 -20 20 0 C 24 30 22 60 18 88 L -14 88 C -20 60 -20 30 -18 0 Z', fill: { colour: 'plum', paint: 'wax' } },
        { d: 'M -16 80 L 20 80 C 28 96 22 116 4 116 C -14 116 -22 98 -16 80 Z', fill: { colour: 'yellow', paint: 'wax' } },
      ],
    },
    runLeg('far-leg', 4, 0.5, 'plum'),
    {
      id: 'suit',
      at: [0, -120],
      turn: 12,
      shapes: [
        { d: 'M -38 -124 C -70 -104 -84 -50 -72 0 C -64 30 -30 38 6 34 C 40 32 62 14 62 -20 C 62 -66 56 -104 30 -126 C 8 -136 -20 -136 -38 -124 Z', fill: { colour: 'red', paint: 'wax', shade: 0.5 } },
        { d: 'M -44 -120 C -70 -104 -84 -50 -72 0 C -66 24 -44 34 -16 36', line: { colour: 'blue' } },
        { d: 'M 34 -120 C 56 -100 62 -66 62 -20', line: { colour: 'blue', weight: 0.8 } },
        { d: 'M 26 -110 C 32 -70 32 -20 20 30', line: { colour: 'blue', weight: 0.6 } },
      ],
    },
    runLeg('near-leg', -20, 0, 'red'),
    {
      id: 'scarf-end',
      at: [4, -252],
      moves: [
        { do: 'turn', by: 12, on: { of: 'step', phase: 0.3 } },
        { do: 'turn', by: 6, on: { of: 'wind' } },
      ],
      shapes: [{ d: 'M 0 -14 C -40 -34 -70 0 -104 -18 C -120 -24 -134 -16 -146 -20 L -146 8 C -120 16 -96 14 -76 14 C -50 14 -30 6 0 14 Z', fill: { colour: 'yellow', paint: 'wax' }, line: { colour: 'blue', weight: 0.7 } }],
    },
    {
      id: 'head',
      at: [34, -250],
      turn: -4,
      moves: [{ do: 'turn', by: 5, on: { of: 'step', phase: 0.2 } }],
      shapes: [
        { d: 'M -40 -74 C -30 -104 26 -108 40 -76 C 42 -66 44 -62 50 -56 C 58 -50 66 -46 68 -40 C 68 -34 60 -33 50 -33 C 48 -29 52 -26 48 -22 C 52 -16 46 -14 44 -8 C 40 4 20 6 4 2 C -26 -4 -46 -30 -40 -74 Z', fill: { colour: 'peach', paint: 'wax' } },
        { d: 'M 8 -36 a 15 11 0 1 0 0.1 0 Z', fill: { colour: 'red', paint: 'soft' } },
        { d: 'M 40 -76 C 42 -66 44 -62 50 -56 C 58 -50 66 -46 68 -40 C 68 -34 60 -33 50 -33 C 48 -29 52 -26 48 -22 C 52 -16 46 -14 44 -8 C 40 2 28 5 14 4', line: { colour: 'blue', weight: 0.8 } },
        { d: 'M 48 -22 C 38 -20 30 -22 24 -30', line: { colour: 'blue', weight: 0.7 } },
        { d: 'M 34 -62 a 4 5 0 1 0 0.1 0 Z', fill: { colour: 'blue', paint: 'wax' } },
        { d: 'M -54 -48 C -66 -120 -16 -142 18 -128 C 42 -118 50 -96 46 -78 C 18 -80 -8 -72 -16 -48 C -22 -26 -46 -26 -54 -48 Z', fill: { colour: 'green', paint: 'wax' }, line: { colour: 'blue', weight: 0.8 } },
        { d: 'M -44 -128 C -58 -148 -40 -166 -24 -156 C -8 -160 2 -142 -8 -130 C -16 -118 -36 -116 -44 -128 Z', fill: { colour: 'snow', paint: 'wax' }, line: { colour: 'blue', weight: 0.6 } },
      ],
    },
    {
      id: 'scarf',
      at: [16, -250],
      shapes: [{ d: 'M -38 -10 C -14 6 14 6 38 -8 C 46 4 42 18 30 22 C 8 30 -20 28 -40 16 C -46 6 -44 -4 -38 -10 Z', fill: { colour: 'yellow', paint: 'wax' }, line: { colour: 'blue', weight: 0.7 } }],
    },
    {
      id: 'near-arm',
      at: [-8, -226],
      turn: 12,
      moves: [{ do: 'turn', by: 46, on: { of: 'step' } }],
      shapes: [
        { d: 'M -22 0 C -22 -24 22 -24 24 0 C 28 30 26 60 20 88 L -16 88 C -24 60 -26 30 -22 0 Z', fill: { colour: 'red', paint: 'wax' } },
        { d: 'M -22 -6 C -26 30 -24 60 -16 88', line: { colour: 'blue', weight: 0.8 } },
        { d: 'M 24 0 C 28 30 26 60 20 88', line: { colour: 'blue', weight: 0.8 } },
        { d: 'M -18 80 L 22 80 C 32 98 24 120 4 120 C -16 120 -26 100 -18 80 Z', fill: { colour: 'yellow', paint: 'wax' }, line: { colour: 'blue', weight: 0.8 } },
      ],
    },
  ],
};
