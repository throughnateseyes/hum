import type { Item, Style } from '../../painted/format';

/** Chunky gouache: enormous coats, very small heads, no outline anywhere: every edge is one colour against another. */
export const gouacheStyle: Style = {
  name: 'Last bus gouache',
  manner:
    'Opaque paint in flat, slightly dry patches, light over dark. No outlines: a form ends where the next colour begins, and each form has one darker patch on the side away from the lamp.',
  people:
    'Nine heads tall and most of it coat. Heads are small and egg-shaped, hands and feet are small and neat, and the clothes between them are huge simple shapes: a bell, a sack, a wedge. Faces have a nose as a lighter wedge, closed eyes as a short dark stroke, a dab of colour on the cheek.',
  paper: { colour: '#2c464a', kind: 'card', grain: 0.4 },
  colours: {
    night: '#2c464a',
    pine: '#16262b',
    teal: '#4c7f7b',
    mustard: '#e2a52f',
    amber: '#b9721f',
    brick: '#bf4f35',
    wine: '#7d2f31',
    rose: '#e8a196',
    cream: '#f2e2c4',
    brown: '#8a5239',
    umber: '#5b3226',
    lilac: '#b7a9cc',
  },
  paints: {
    flat: { kind: 'gouache', opacity: 1, grain: 0.25, rough: 0.15, edge: 0.2, vary: 0.25 },
    dry: { kind: 'gouache', opacity: 0.85, grain: 0.6, rough: 0.5, vary: 0.3, stroke: { length: 60, width: 9, show: 0.5, follow: true } },
  },
  line: { kind: 'brush', width: 4, taper: 0.8, wobble: 0.25, dry: 0.3 },
  shade: { kind: 'block', colour: 'pine', strength: 0.3 },
  boil: { rate: 0, amount: 0 },
  steps: 12,
};

/** A dancer on one foot, thrown back, skirt swinging a beat behind her. Foot at (0,0), 640 tall, facing right. */
export const dancer: Item = {
  id: 'dancer',
  moves: [{ do: 'turn', by: 5, on: { of: 'sway' } }],
  items: [
    {
      id: 'far-arm',
      at: [4, -436],
      turn: -146,
      moves: [{ do: 'turn', by: 12, on: { of: 'sway', phase: 0.1 } }],
      items: [
        { id: 'far-fore', at: [0, 104], turn: 34, moves: [{ do: 'turn', by: 16, on: { of: 'sway', phase: 0.2 } }], shapes: [{ d: 'M -11 0 C -11 -13 11 -13 11 0 C 12 36 9 70 7 92 C 14 98 16 110 10 122 C 6 134 -6 134 -9 122 C -12 112 -10 102 -7 92 C -9 70 -12 36 -11 0 Z', fill: { colour: 'umber', paint: 'flat' } }] },
      ],
      shapes: [{ d: 'M -15 0 C -15 -20 15 -20 15 0 C 17 40 13 76 11 104 C 11 118 -11 118 -11 104 C -13 76 -17 40 -15 0 Z', fill: { colour: 'umber', paint: 'flat' } }],
    },
    {
      id: 'lifted-leg',
      at: [22, -306],
      turn: -62,
      moves: [{ do: 'turn', by: 8, on: { of: 'sway', phase: 0.15 } }],
      shapes: [{ d: 'M -26 0 C -26 -24 26 -24 26 0 C 24 60 18 110 15 146 C 14 162 -14 162 -16 146 C -20 110 -28 60 -26 0 Z', fill: { colour: 'umber', paint: 'flat' } }],
      items: [
        {
          id: 'lifted-shin',
          at: [0, 146],
          turn: 104,
          shapes: [
            { d: 'M -15 0 C -15 -17 15 -17 15 0 C 18 50 10 90 8 128 L -9 128 C -14 90 -18 50 -15 0 Z', fill: { colour: 'umber', paint: 'flat' } },
            { d: 'M -11 118 L 10 118 C 14 136 22 150 38 170 C 30 180 16 178 4 166 C -8 152 -12 136 -11 118 Z', fill: { colour: 'cream', paint: 'flat' } },
          ],
        },
      ],
    },
    {
      id: 'standing-leg',
      shapes: [
        { d: 'M -20 -310 L 34 -310 C 34 -240 22 -190 18 -150 C 20 -110 12 -70 8 -34 L -10 -34 C -16 -70 -20 -110 -14 -150 C -18 -200 -26 -250 -20 -310 Z', fill: { colour: 'brown', paint: 'flat', shade: 0.6 } },
        { d: 'M -12 -44 L 10 -44 C 14 -26 28 -12 42 2 C 36 10 18 8 6 4 C 0 -2 -6 -6 -10 2 L -16 2 C -18 -14 -14 -30 -12 -44 Z', fill: { colour: 'cream', paint: 'flat' } },
      ],
    },
    {
      id: 'skirt',
      at: [6, -356],
      moves: [
        { do: 'lean', by: 0.16, on: { of: 'sway', phase: 0.25 } },
        { do: 'high', by: 0.06, on: { of: 'beat' } },
      ],
      shapes: [
        { d: 'M -30 -14 L 32 -8 C 62 40 128 92 172 150 C 150 186 112 170 84 200 C 52 226 14 192 -22 222 C -60 246 -104 206 -140 210 C -172 210 -206 178 -238 172 C -160 122 -70 60 -30 -14 Z', fill: { colour: 'mustard', paint: 'flat', shade: 0.4 } },
        { d: 'M -22 0 C -60 80 -120 136 -190 184 C -174 196 -156 206 -140 210 C -84 150 -36 80 -14 6 Z', fill: { colour: 'amber', paint: 'flat' } },
        { d: 'M 2 10 C 4 90 -6 160 -22 222 C -6 210 12 204 30 208 C 34 140 26 70 12 8 Z', fill: { colour: 'amber', paint: 'flat' } },
        { d: 'M 26 6 C 56 70 88 120 122 178 C 138 174 154 172 166 162 C 118 104 62 58 34 0 Z', fill: { colour: 'amber', paint: 'flat', opacity: 0.6 } },
      ],
    },
    {
      id: 'top',
      at: [6, -356],
      items: [
        {
          id: 'head',
          at: [-44, -116],
          turn: -20,
          moves: [{ do: 'turn', by: 9, on: { of: 'sway', phase: 0.2 } }],
          items: [
            {
              id: 'hair',
              at: [-12, -48],
              moves: [{ do: 'turn', by: 12, on: { of: 'sway', phase: 0.35 } }],
              shapes: [{ d: 'M 26 -28 C 0 -44 -36 -36 -50 -10 C -66 -8 -92 -4 -104 22 C -110 44 -96 66 -78 66 C -70 78 -44 74 -38 58 C -20 60 0 40 2 14 Z', fill: { colour: 'pine', paint: 'flat' } }],
            },
            {
              id: 'face',
              shapes: [
                { d: 'M -14 14 L -16 -28 L 12 -24 C 10 -8 12 2 18 14 Z', fill: { colour: 'umber', paint: 'flat' } },
                { d: 'M -22 -62 C -14 -82 14 -84 24 -66 C 28 -58 28 -52 34 -44 C 36 -40 32 -38 28 -38 C 29 -30 28 -20 20 -16 C 4 -10 -14 -20 -20 -36 C -24 -46 -25 -54 -22 -62 Z', fill: { colour: 'brown', paint: 'flat', shade: 0.4 } },
                { d: 'M 11 -48 C 15 -45 19 -45 23 -48', line: { colour: 'pine', weight: 0.8 } },
                { d: 'M 17 -27 C 21 -25 24 -26 27 -28', line: { colour: 'wine', weight: 0.9 } },
                { d: 'M -24 -44 C -28 -70 -8 -90 18 -80 C 24 -76 26 -70 24 -66 C 8 -70 -6 -62 -8 -44 C -10 -34 -20 -32 -24 -44 Z', fill: { colour: 'pine', paint: 'flat' } },
                { d: 'M -8 -32 a 5 5 0 1 0 0.1 0 Z', fill: { colour: 'mustard', paint: 'flat' } },
              ],
            },
          ],
        },
        {
          id: 'bodice',
          shapes: [{ d: 'M -62 -92 C -44 -112 -10 -112 6 -92 C 20 -66 22 -34 34 -4 C 14 10 -14 8 -30 -8 C -40 -38 -60 -62 -62 -92 Z', fill: { colour: 'mustard', paint: 'flat', shade: 0.4 } }],
        },
      ],
    },
    {
      id: 'near-arm',
      at: [-40, -436],
      turn: 66,
      moves: [{ do: 'turn', by: -10, on: { of: 'sway', phase: 0.1 } }],
      shapes: [{ d: 'M -16 0 C -16 -21 16 -21 16 0 C 18 40 14 76 12 106 C 12 121 -12 121 -12 106 C -14 76 -18 40 -16 0 Z', fill: { colour: 'brown', paint: 'flat' } }],
      items: [
        { id: 'near-sleeve', shapes: [{ d: 'M -24 -4 C -22 -30 22 -32 26 -4 C 30 20 34 34 40 48 C 18 60 -18 60 -34 44 C -28 30 -24 16 -24 -4 Z', fill: { colour: 'mustard', paint: 'flat', shade: 0.4 } }] },
        { id: 'near-fore', at: [0, 106], turn: 44, moves: [{ do: 'turn', by: -16, on: { of: 'sway', phase: 0.22 } }], shapes: [{ d: 'M -12 0 C -12 -14 12 -14 12 0 C 13 36 10 70 7 94 C 15 100 18 112 12 124 C 7 137 -7 137 -10 124 C -13 114 -10 104 -7 94 C -10 70 -13 36 -12 0 Z', fill: { colour: 'brown', paint: 'flat' } }] },
      ],
    },
  ],
};

/** one leg of a walk to the right: the thigh swings with `step`, the shin folds only while it comes forward */
const walkLeg = (id: string, x: number, late: number, colour: string, shoe: string): Item => ({
  id,
  at: [x, -176],
  moves: [{ do: 'turn', by: -26, on: { of: 'step', phase: late } }],
  shapes: [{ d: 'M -20 0 C -20 -20 20 -20 20 0 C 20 40 16 60 15 84 C 14 100 -14 100 -15 84 C -17 60 -21 40 -20 0 Z', fill: { colour, paint: 'flat' } }],
  items: [
    {
      id: id + '-shin',
      at: [0, 84],
      moves: [{ do: 'turn', by: 58, on: { of: 'step', phase: late + 0.75, from: 0, to: 1 } }],
      shapes: [
        { d: 'M -15 0 C -15 -17 15 -17 15 0 C 15 30 12 50 11 74 L -12 74 C -14 50 -16 30 -15 0 Z', fill: { colour, paint: 'flat' } },
        { d: 'M -14 62 L 13 62 C 14 72 26 76 40 80 C 50 84 50 92 46 94 L -14 94 C -18 84 -16 72 -14 62 Z', fill: { colour: shoe, paint: 'flat' } },
      ],
    },
  ],
});

/** Someone small in a huge coat, walking home to the right, a step on every beat. Feet on y 0, 560 tall. */
export const coatWalker: Item = {
  id: 'coat-walker',
  moves: [{ do: 'y', by: 7, on: { of: 'beat' } }],
  items: [
    walkLeg('far-leg', 14, 0.5, 'pine', 'pine'),
    walkLeg('near-leg', -8, 0, 'wine', 'amber'),
    {
      id: 'far-sleeve',
      at: [30, -400],
      moves: [{ do: 'turn', by: -16, on: { of: 'step' } }],
      shapes: [{ d: 'M -26 -6 C -26 -34 26 -34 28 -4 C 38 60 44 110 40 160 C 28 172 0 172 -14 162 C -18 110 -26 50 -26 -6 Z', fill: { colour: 'wine', paint: 'flat' } }],
    },
    {
      id: 'coat',
      at: [0, -150],
      moves: [{ do: 'turn', by: 1.6, on: { of: 'step', phase: 0.1 } }],
      shapes: [
        { d: 'M -30 -296 C -92 -280 -128 -200 -142 -120 C -154 -54 -154 -10 -140 26 C -80 50 60 54 112 32 C 124 -40 112 -140 84 -220 C 70 -264 50 -292 24 -300 Z', fill: { colour: 'brick', paint: 'flat', shade: 0.5 } },
        { d: 'M -30 -296 C -92 -280 -128 -200 -142 -120 C -154 -54 -154 -10 -140 26 C -118 34 -94 40 -70 42 C -96 -40 -90 -180 -30 -296 Z', fill: { colour: 'wine', paint: 'dry' } },
        { d: 'M 62 -250 C 90 -170 104 -60 98 36 L 112 32 C 124 -40 112 -140 84 -220 Z', fill: { colour: 'rose', paint: 'dry', opacity: 0.7 } },
      ],
    },
    {
      id: 'head',
      at: [14, -440],
      turn: 8,
      moves: [{ do: 'turn', by: 3, on: { of: 'step', phase: 0.2 } }],
      shapes: [
        { d: 'M -22 -58 C -16 -76 18 -78 26 -62 C 28 -54 30 -50 38 -42 C 40 -37 34 -35 30 -35 C 31 -26 28 -16 20 -12 C 0 -6 -18 -16 -22 -34 Z', fill: { colour: 'rose', paint: 'flat', shade: 0.4 } },
        { d: 'M 14 -45 C 18 -43 22 -43 25 -45', line: { colour: 'pine', weight: 0.9 } },
        { d: 'M 4 -30 a 7 5 0 1 0 0.1 0 Z', fill: { colour: 'brick', paint: 'dry', opacity: 0.6 } },
        { d: 'M -34 -44 C -40 -84 -16 -104 8 -100 C 30 -96 38 -78 32 -58 C 12 -64 -8 -58 -14 -38 C -20 -32 -32 -34 -34 -44 Z', fill: { colour: 'teal', paint: 'flat', shade: 0.4 } },
        { d: 'M -36 -48 C -34 -40 -24 -34 -13 -36 C -8 -52 10 -60 33 -56 C 36 -62 36 -68 34 -72 C 8 -78 -20 -72 -36 -48 Z', fill: { colour: 'cream', paint: 'flat' } },
        { d: 'M -2 -116 a 14 13 0 1 0 0.1 0 Z', fill: { colour: 'cream', paint: 'flat' } },
      ],
    },
    {
      id: 'muffler-end',
      at: [-34, -444],
      moves: [{ do: 'turn', by: 9, on: { of: 'wind', phase: 0.2 } }],
      shapes: [{ d: 'M 8 -12 C -20 -6 -46 20 -84 22 C -96 34 -92 50 -84 58 C -40 58 -14 34 14 22 Z', fill: { colour: 'mustard', paint: 'flat' } }],
    },
    {
      id: 'muffler',
      at: [6, -444],
      shapes: [{ d: 'M -46 -16 C -20 -32 34 -30 50 -14 C 58 4 50 22 30 28 C -4 36 -40 28 -54 8 Z', fill: { colour: 'mustard', paint: 'flat', shade: 0.5 } }],
    },
    {
      id: 'near-sleeve',
      at: [-24, -396],
      moves: [{ do: 'turn', by: 18, on: { of: 'step' } }],
      shapes: [
        { d: 'M -8 156 C -10 176 0 188 14 186 C 28 184 32 168 28 154 Z', fill: { colour: 'teal', paint: 'flat' } },
        { d: 'M -32 0 C -34 -36 30 -40 34 -4 C 44 60 48 110 42 162 C 28 174 -6 174 -22 162 C -30 110 -36 60 -32 0 Z', fill: { colour: 'brick', paint: 'flat', shade: 0.6 } },
        { d: 'M -32 0 C -36 60 -30 110 -22 162 C -14 168 -8 170 0 171 C -14 110 -18 50 -8 -20 C -20 -20 -32 -14 -32 0 Z', fill: { colour: 'wine', paint: 'dry' } },
      ],
    },
  ],
};

const dogLeg = (id: string, x: number, late: number, colour: string): Item => ({
  id,
  at: [x, -64],
  moves: [{ do: 'turn', by: -24, on: { of: 'step', phase: late } }],
  shapes: [{ d: 'M -17 -8 C -16 -26 16 -26 17 -8 C 16 20 10 36 8 52 C 18 54 22 60 20 65 L -10 65 C -11 42 -18 20 -17 -8 Z', fill: { colour, paint: 'flat' } }],
});

/** A long low dog trotting to the right, nose up. Feet on y 0, 170 tall. */
export const dog: Item = {
  id: 'dog',
  items: [
    { id: 'tail', at: [-128, -92], moves: [{ do: 'turn', by: 22, on: { of: 'clock', every: 0.42 } }], shapes: [{ d: 'M 12 10 C -14 4 -34 -22 -44 -62 C -40 -68 -34 -66 -32 -60 C -20 -34 -4 -14 18 -10 Z', fill: { colour: 'cream', paint: 'flat' } }] },
    dogLeg('far-hind', -96, 0.5, 'lilac'),
    dogLeg('far-fore', 86, 0, 'lilac'),
    {
      id: 'body',
      at: [0, -60],
      moves: [{ do: 'turn', by: 1.5, on: { of: 'step', phase: 0.2 } }],
      shapes: [
        { d: 'M -134 -28 C -124 -56 -90 -52 -50 -48 C 0 -44 40 -52 84 -66 C 112 -68 122 -38 114 -10 C 106 16 76 24 50 20 C 0 14 -50 18 -90 20 C -128 18 -142 -2 -134 -28 Z', fill: { colour: 'cream', paint: 'flat', shade: 0.5 } },
        { d: 'M -60 -49 C -30 -46 0 -46 24 -50 C 30 -24 10 -6 -18 -10 C -46 -12 -64 -26 -60 -49 Z', fill: { colour: 'amber', paint: 'flat' } },
      ],
    },
    {
      id: 'dog-head',
      at: [96, -112],
      turn: -8,
      moves: [{ do: 'turn', by: 5, on: { of: 'sway' } }],
      shapes: [
        { d: 'M -22 20 C -20 -14 -10 -46 18 -52 C 40 -54 50 -40 62 -32 C 80 -28 96 -24 100 -16 C 100 -6 90 -2 74 -2 C 54 0 40 4 30 22 C 14 34 -10 34 -22 20 Z', fill: { colour: 'cream', paint: 'flat', shade: 0.3 } },
        { d: 'M 92 -26 C 102 -28 106 -20 102 -14 C 96 -12 90 -18 92 -26 Z', fill: { colour: 'pine', paint: 'flat' } },
        { d: 'M 42 -32 a 3.6 4 0 1 0 0.1 0 Z', fill: { colour: 'pine', paint: 'flat' } },
        { d: 'M 68 -6 C 76 -8 84 -8 90 -10', line: { colour: 'pine', weight: 0.5 } },
      ],
      items: [{ id: 'ear', at: [10, -44], moves: [{ do: 'turn', by: 12, on: { of: 'step', phase: 0.3 } }], shapes: [{ d: 'M -10 -6 C 6 -14 18 -4 16 12 C 14 36 2 54 -12 50 C -26 44 -24 10 -10 -6 Z', fill: { colour: 'amber', paint: 'flat' } }] }],
    },
    dogLeg('near-hind', -112, 0, 'cream'),
    dogLeg('near-fore', 70, 0.5, 'cream'),
  ],
};

/** Two people holding each other in the cold: one shape with two heads. Feet on y 0, 540 tall. The taller breathes, the smaller settles in. */
export const embrace: Item = {
  id: 'embrace',
  moves: [{ do: 'turn', by: 1.4, on: { of: 'sway' } }],
  items: [
    {
      id: 'legs',
      shapes: [
        { d: 'M -124 -130 L -78 -130 C -80 -80 -86 -50 -86 -22 C -70 -18 -54 -10 -52 0 L -118 0 C -122 -40 -126 -90 -124 -130 Z M -60 -130 L -18 -130 C -20 -80 -26 -50 -26 -22 C -12 -18 2 -10 4 0 L -58 0 C -60 -40 -62 -90 -60 -130 Z', fill: { colour: 'pine', paint: 'flat' } },
        { d: 'M 62 -130 L 34 -130 C 36 -80 40 -40 40 -20 C 24 -16 12 -10 10 0 L 66 0 C 70 -40 66 -90 62 -130 Z M 122 -130 L 92 -130 C 94 -80 98 -40 98 -20 C 84 -16 72 -10 70 0 L 124 0 C 128 -40 124 -90 122 -130 Z', fill: { colour: 'umber', paint: 'flat' } },
      ],
    },
    {
      id: 'tall-coat',
      at: [-60, -110],
      moves: [{ do: 'high', by: 0.01, on: { of: 'clock', every: 4.6 } }],
      shapes: [
        { d: 'M 4 -336 C -60 -330 -92 -270 -106 -170 C -114 -100 -112 -40 -104 2 C -60 20 40 18 76 4 C 90 -90 96 -200 76 -280 C 66 -320 40 -338 4 -336 Z', fill: { colour: 'teal', paint: 'flat', shade: 0.4 } },
        { d: 'M 4 -336 C -60 -330 -92 -270 -106 -170 C -114 -100 -112 -40 -104 2 C -86 10 -66 12 -46 13 C -70 -100 -60 -240 4 -336 Z', fill: { colour: 'pine', paint: 'dry', opacity: 0.3 } },
      ],
    },
    {
      id: 'small-coat',
      at: [64, -106],
      moves: [{ do: 'high', by: 0.012, on: { of: 'clock', every: 3.8 } }],
      shapes: [
        { d: 'M -16 -262 C 44 -268 74 -210 84 -130 C 90 -70 90 -30 84 4 C 40 20 -40 18 -72 2 C -84 -70 -80 -150 -56 -210 C -46 -240 -36 -258 -16 -262 Z', fill: { colour: 'brick', paint: 'flat', shade: 0.4 } },
        { d: 'M 20 -256 C 56 -240 76 -190 84 -130 C 90 -70 90 -30 84 4 C 72 10 56 12 44 13 C 58 -80 52 -180 20 -256 Z', fill: { colour: 'wine', paint: 'dry' } },
      ],
    },
    {
      id: 'tall-head',
      at: [-34, -444],
      turn: 16,
      moves: [{ do: 'turn', by: 5, on: { of: 'here', from: 0.2, to: 0.8, ease: 'soft' } }],
      shapes: [
        { d: 'M -26 18 L -22 -30 L 16 -24 C 14 -8 18 6 24 18 Z', fill: { colour: 'umber', paint: 'flat' } },
        { d: 'M -24 -66 C -16 -90 22 -90 30 -70 C 32 -62 34 -56 42 -46 C 44 -40 38 -38 34 -38 C 34 -28 34 -16 24 -12 C 4 -6 -18 -20 -24 -40 Z', fill: { colour: 'brown', paint: 'flat', shade: 0.4 } },
        { d: 'M 14 -48 C 18 -45 24 -45 28 -49', line: { colour: 'pine', weight: 0.9 } },
        { d: 'M -28 -36 C -42 -74 -22 -104 10 -98 C 30 -94 36 -82 32 -68 C 16 -76 -2 -66 -4 -50 C -6 -36 -14 -28 -20 -26 Z', fill: { colour: 'pine', paint: 'flat' } },
      ],
    },
    {
      id: 'small-head',
      at: [44, -362],
      turn: -14,
      moves: [{ do: 'turn', by: -8, on: { of: 'here', from: 0.1, to: 0.7, ease: 'soft' } }],
      shapes: [
        { d: 'M 22 10 C 20 -30 16 -62 -8 -74 C -32 -76 -40 -56 -42 -48 C -46 -40 -52 -34 -52 -30 C -52 -26 -46 -25 -42 -25 C -42 -16 -40 -6 -30 -4 C -16 -2 -10 -4 -8 8 Z', fill: { colour: 'rose', paint: 'flat', shade: 0.3 } },
        { d: 'M -36 -38 C -32 -35 -27 -35 -23 -38', line: { colour: 'pine', weight: 0.9 } },
        { d: 'M -26 -26 a 8 6 0 1 0 0.1 0 Z', fill: { colour: 'brick', paint: 'dry', opacity: 0.6 } },
        { d: 'M -40 -50 C -44 -84 -10 -100 14 -86 C 44 -70 50 -30 46 10 C 50 40 44 60 34 72 C 14 70 2 56 6 36 C 10 10 0 -10 -4 -34 C -8 -52 -24 -58 -40 -50 Z', fill: { colour: 'amber', paint: 'flat', shade: 0.4 } },
      ],
    },
    {
      id: 'small-arm',
      at: [56, -300],
      shapes: [
        { d: 'M 20 -26 C 40 6 20 40 -10 52 C -60 70 -100 80 -140 84 L -146 44 C -100 36 -60 20 -30 -8 C -14 -26 6 -36 20 -26 Z', fill: { colour: 'brick', paint: 'flat', shade: 0.5 } },
        { d: 'M -138 46 C -154 42 -170 50 -172 64 C -170 78 -154 86 -138 82 Z', fill: { colour: 'mustard', paint: 'flat' } },
      ],
    },
    {
      id: 'tall-arm',
      at: [-50, -404],
      shapes: [
        { d: 'M -22 -14 C -36 24 -10 62 30 78 C 80 100 130 110 176 112 L 180 70 C 130 64 80 48 50 14 C 36 -14 0 -36 -22 -14 Z', fill: { colour: 'teal', paint: 'flat', shade: 0.4 } },
        { d: 'M 174 72 C 190 66 206 76 206 90 C 204 106 188 114 172 110 Z', fill: { colour: 'cream', paint: 'flat' } },
      ],
    },
  ],
};
