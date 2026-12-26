import type { Item, Style } from '../../painted/format';

/** Cut paper: nobody has a face. Scissors leave straight runs and sudden corners, and a head says everything by how it hangs. */
export const paperStyle: Style = {
  name: 'Kitchen scissors',
  manner: 'Sheets of matt coloured paper, cut fast with big scissors and laid on one another: long straight cuts, a few slow curves, no line anywhere. A darker sheet of the same colour makes a fold or a shadow.',
  people:
    'No features at all. A head is a plain oval with a hair shape laid over it, and which way it looks is told by where the hair leaves the face bare. Shoulders are cut straight, sleeves are wedges, hands are mittens with three snips. Six heads tall.',
  paper: { colour: '#d9d3c3', kind: 'card', grain: 0.3 },
  colours: {
    dove: '#d9d3c3',
    chalk: '#f5f0e4',
    clay: '#c98f6c',
    clayDark: '#a96f50',
    honey: '#e9bf8f',
    honeyDark: '#cc9b6a',
    forest: '#2f5147',
    forestDark: '#213a34',
    tomato: '#d2523b',
    tomatoDark: '#a63c2c',
    night: '#262a3b',
    butter: '#efc75e',
    steel: '#8ba3ad',
  },
  paints: { sheet: { kind: 'paper', opacity: 1, grain: 0.3, rough: 0.06, edge: 0.4, vary: 0.06 }, tissue: { kind: 'paper', opacity: 0.55, grain: 0.2, rough: 0.1, edge: 0.3 } },
  line: { kind: 'none', width: 2, taper: 0, wobble: 0, dry: 0 },
  shade: { kind: 'none', colour: 'night', strength: 0 },
  boil: { rate: 0, amount: 0 },
  steps: 8,
};

/** Someone at a table with both hands round a cup, looking into it. The table's front edge runs along y 0. */
export const atTable: Item = {
  id: 'at-table',
  items: [
    { id: 'chair', shapes: [{ d: 'M -118 -300 L -92 -306 L -96 10 L -128 10 Z M 100 -304 L 126 -298 L 132 10 L 102 10 Z M -112 -286 L 118 -290 L 118 -246 L -112 -240 Z', fill: { colour: 'night', paint: 'sheet' } }] },
    {
      id: 'sitter',
      moves: [{ do: 'high', by: 0.014, on: { of: 'clock', every: 4.4 } }],
      items: [
        { id: 'hair-back', at: [-6, -262], turn: -18, shapes: [{ d: 'M -72 -96 C -60 -150 60 -156 74 -90 L 84 14 L 40 26 L -58 30 L -88 10 Z', fill: { colour: 'night', paint: 'sheet' } }] },
        {
          id: 'jumper',
          shapes: [
            { d: 'M -46 -258 L 44 -260 C 100 -250 150 -226 168 -180 L 214 6 L -214 6 L -172 -176 C -150 -226 -100 -250 -46 -258 Z', fill: { colour: 'tomato', paint: 'sheet' } },
            { d: 'M 44 -260 C 100 -250 150 -226 168 -180 L 214 6 L 96 6 L 110 -120 Z', fill: { colour: 'tomatoDark', paint: 'sheet' } },
          ],
        },
        {
          id: 'head',
          at: [-14, -246],
          turn: -20,
          moves: [
            { do: 'turn', by: 2.5, on: { of: 'clock', every: 7 } },
            { do: 'y', by: 5, on: { of: 'here', from: 0.3, to: 0.7, ease: 'soft' } },
          ],
          shapes: [
            { d: 'M -28 -40 L 26 -40 L 34 14 L 2 34 L -36 12 Z', fill: { colour: 'clayDark', paint: 'sheet' } },
            { d: 'M -56 -86 C -54 -130 34 -138 46 -88 C 50 -46 24 4 -14 8 C -44 0 -58 -40 -56 -86 Z', fill: { colour: 'clay', paint: 'sheet' } },
            { d: 'M -28 -66 L -44 -24 L -26 -22 Z', fill: { colour: 'clayDark', paint: 'sheet' } },
            { d: 'M -74 -70 C -80 -130 -30 -158 16 -150 C 66 -142 82 -96 74 -30 L 78 22 L 44 14 C 52 -30 40 -64 12 -92 C -10 -84 -44 -82 -74 -70 Z', fill: { colour: 'night', paint: 'sheet' } },
          ],
        },
      ],
    },
    {
      id: 'cup',
      at: [-10, -66],
      size: 1.25,
      shapes: [
        { d: 'M -42 -56 L 42 -56 L 34 40 L -34 40 Z', fill: { colour: 'chalk', paint: 'sheet' } },
        { d: 'M -42 -56 C -40 -68 40 -68 42 -56 C 40 -44 -40 -44 -42 -56 Z', fill: { colour: 'steel', paint: 'sheet' } },
        { d: 'M -34 -56 C -30 -63 30 -63 34 -56 C 30 -49 -30 -49 -34 -56 Z', fill: { colour: 'night', paint: 'sheet' } },
      ],
    },
    {
      id: 'forearms',
      shapes: [
        { d: 'M -214 6 C -224 -40 -206 -84 -170 -96 L -70 -112 L -58 -54 L -120 6 Z', fill: { colour: 'tomato', paint: 'sheet' } },
        { d: 'M 214 6 C 226 -40 204 -86 168 -96 L 52 -108 L 42 -50 L 110 6 Z', fill: { colour: 'tomato', paint: 'sheet' } },
        { d: 'M -86 -114 L -66 -118 L -54 -48 L -72 -46 Z M 74 -112 L 54 -116 L 42 -44 L 62 -42 Z', fill: { colour: 'tomatoDark', paint: 'sheet' } },
        { d: 'M -66 -112 L -40 -120 C -12 -122 2 -110 -8 -100 L 4 -90 L -8 -81 L 0 -70 L -12 -61 L -12 -50 L -58 -48 Z', fill: { colour: 'clay', paint: 'sheet' } },
        { d: 'M 54 -110 L 26 -119 C 4 -120 -6 -110 0 -98 L -8 -88 L 0 -78 L -6 -68 L 4 -59 L 4 -48 L 44 -46 Z', fill: { colour: 'clayDark', paint: 'sheet' } },
      ],
    },
    {
      id: 'steam',
      at: [-10, -140],
      faint: 0.6,
      moves: [
        { do: 'lean', by: 0.12, on: { of: 'clock', every: 5 } },
        { do: 'high', by: 0.15, on: { of: 'clock', every: 3.1 } },
      ],
      shapes: [{ d: 'M -14 0 C -34 -30 6 -50 -10 -84 C -14 -100 -8 -110 0 -120 C 0 -96 16 -84 8 -58 C 0 -36 -6 -22 4 0 Z', fill: { colour: 'chalk', paint: 'tissue' } }],
    },
    { id: 'table', shapes: [{ d: 'M -420 -10 L 430 -16 L 452 34 L -440 42 Z', fill: { colour: 'butter', paint: 'sheet' } }, { d: 'M -440 42 L 452 34 L 450 62 L -436 70 Z', fill: { colour: 'honeyDark', paint: 'sheet' } }] },
  ],
};

/** A cat sitting with its back to us, thinking about something else. Sits on y 0, 210 tall. */
export const cat: Item = {
  id: 'cat',
  items: [
    { id: 'tail', at: [40, -22], moves: [{ do: 'turn', by: -14, on: { of: 'clock', every: 3.4, from: 0.4, to: 1, ease: 'soft' } }], shapes: [{ d: 'M 0 18 C 50 24 96 14 116 -22 C 126 -46 106 -58 96 -42 C 80 -16 40 -16 0 -18 C -24 -18 -24 18 0 18 Z', fill: { colour: 'night', paint: 'sheet' } }] },
    { id: 'cat-body', moves: [{ do: 'high', by: 0.018, on: { of: 'clock', every: 3 } }], shapes: [{ d: 'M -64 0 C -84 -50 -50 -110 -34 -140 L 32 -142 C 52 -108 84 -50 66 0 Z', fill: { colour: 'night', paint: 'sheet' } }] },
    {
      id: 'cat-head',
      at: [-2, -138],
      moves: [{ do: 'turn', by: -9, on: { of: 'clock', every: 9, from: 0.2, to: 0.7, ease: 'soft' } }],
      shapes: [{ d: 'M -44 -26 L -50 -84 L -22 -62 C -8 -66 8 -66 22 -62 L 44 -50 L 46 -26 C 40 6 20 14 0 14 C -20 14 -40 6 -44 -26 Z', fill: { colour: 'night', paint: 'sheet' } }],
      items: [{ id: 'cat-ear', at: [32, -56], moves: [{ do: 'turn', by: 18, on: { of: 'clock', every: 5.3, from: 0.96, to: 1 } }], shapes: [{ d: 'M -18 4 L 18 -34 L 16 26 Z', fill: { colour: 'night', paint: 'sheet' } }] }],
    },
  ],
};

/** A white bird, flying right, two wing beats a bar. Its middle is (0,0), wings up 170. Below -1 `high` turns a wing over, so it swings under the body. */
export const bird: Item = {
  id: 'bird',
  moves: [{ do: 'y', by: 14, on: { of: 'step', phase: 0.25 } }],
  items: [
    { id: 'far-wing', at: [20, -8], moves: [{ do: 'high', by: -0.8, on: { of: 'step', from: -1, to: 1 } }, { do: 'turn', by: 8, on: { of: 'step' } }], shapes: [{ d: 'M -26 4 C -20 -60 10 -120 70 -170 C 60 -120 50 -60 34 6 Z', fill: { colour: 'steel', paint: 'sheet' } }] },
    { id: 'bird-body', shapes: [{ d: 'M 96 -4 L 72 -14 C 58 -28 40 -26 24 -20 C -10 -18 -50 -10 -76 2 L -138 -10 L -122 8 L -140 24 L -72 18 C -30 30 30 26 66 4 Z', fill: { colour: 'chalk', paint: 'sheet' } }, { d: 'M 96 -4 L 72 -14 L 68 2 Z', fill: { colour: 'tomato', paint: 'sheet' } }] },
    { id: 'near-wing', at: [0, -8], moves: [{ do: 'high', by: -0.86, on: { of: 'step', phase: 0.03, from: -1, to: 1 } }, { do: 'turn', by: 8, on: { of: 'step' } }], shapes: [{ d: 'M -44 6 C -56 -50 -90 -110 -160 -160 C -70 -166 36 -100 46 6 Z', fill: { colour: 'chalk', paint: 'sheet' } }, { d: 'M -44 6 C -56 -50 -90 -110 -160 -160 C -110 -130 -40 -70 -18 6 Z', fill: { colour: 'steel', paint: 'sheet' } }] },
  ],
};

/** A hand in a hand, arms hanging from two people we don't see. Fills about 500 x 560 round (0,0). */
export const holding: Item = {
  id: 'holding',
  moves: [{ do: 'turn', by: 2.5, on: { of: 'sway' } }],
  pivot: [0, -400],
  items: [
    { id: 'left-sleeve', shapes: [{ d: 'M -330 -420 L -170 -440 L -56 -150 L -150 -104 Z', fill: { colour: 'forest', paint: 'sheet' } }, { d: 'M -330 -420 L -260 -428 L -112 -122 L -150 -104 Z', fill: { colour: 'forestDark', paint: 'sheet' } }] },
    {
      id: 'left-hand',
      shapes: [{ d: 'M -138 -116 L -68 -150 C -40 -110 0 -80 40 -46 C 66 -10 62 50 30 74 C -6 90 -46 70 -66 30 C -92 -20 -120 -60 -138 -116 Z', fill: { colour: 'honey', paint: 'sheet' } }],
    },
    { id: 'right-sleeve', shapes: [{ d: 'M 330 -420 L 180 -440 L 66 -160 L 164 -118 Z', fill: { colour: 'butter', paint: 'sheet' } }, { d: 'M 330 -420 L 262 -430 L 122 -136 L 164 -118 Z', fill: { colour: 'honeyDark', paint: 'sheet' } }] },
    {
      id: 'right-hand',
      moves: [{ do: 'turn', by: -2, on: { of: 'beat' } }],
      pivot: [110, -140],
      shapes: [
        { d: 'M 78 -160 L 152 -126 C 140 -70 120 -20 92 30 C 80 60 50 70 30 50 C 10 10 10 -50 34 -90 C 50 -110 66 -136 78 -160 Z', fill: { colour: 'clay', paint: 'sheet' } },
        { d: 'M 56 -62 C 20 -54 -30 -36 -62 -14 C -76 2 -64 18 -46 14 C -10 4 40 -16 66 -26 Z', fill: { colour: 'clay', paint: 'sheet' } },
        { d: 'M 60 -30 C 20 -18 -26 0 -56 22 C -68 38 -54 52 -38 46 C -4 34 40 14 66 4 Z', fill: { colour: 'clayDark', paint: 'sheet' } },
        { d: 'M 64 0 C 28 14 -8 28 -34 50 C -46 66 -30 80 -16 74 C 14 62 46 44 68 32 Z', fill: { colour: 'clay', paint: 'sheet' } },
        { d: 'M 66 28 C 40 40 12 50 -8 70 C -18 84 -4 96 8 90 C 32 80 56 66 74 50 Z', fill: { colour: 'clayDark', paint: 'sheet' } },
      ],
    },
    { id: 'left-thumb', shapes: [{ d: 'M -74 -140 C -40 -140 0 -124 40 -104 C 58 -92 54 -70 34 -70 C -6 -78 -40 -88 -72 -92 Z', fill: { colour: 'honey', paint: 'sheet' } }] },
  ],
};
