import type { Item, Style } from '../../painted/format';

/** Loose ink and wash: long coats, small round heads, dots for eyes, and one red thing in every picture. */
export const inkStyle: Style = {
  name: 'Harbour ink',
  manner:
    'A quick wet brush for the big shapes, then a nib that only says what the wash left out. Outlines are open: a coat has a front edge and a back edge and no line across the hem.',
  people:
    'Seven and a half heads tall, narrow, in long coats that do the acting. Heads are small eggs tipped with the feeling. Eyes are two dots, the nose one short stroke, the mouth often left out. Hands end in cuffs or go into pockets. Hair is one dark brush mark with a few strands loose.',
  paper: { colour: '#f1ebdc', kind: 'cold', grain: 0.5 },
  colours: {
    ink: '#232b35',
    slate: '#5d7488',
    deep: '#3a4a5b',
    mist: '#b9c6c9',
    red: '#c4412c',
    skin: '#e9c9ae',
    blush: '#d98a6c',
    ochre: '#c99a4e',
    cream: '#f7f1e3',
  },
  paints: {
    body: { kind: 'wash', opacity: 1, grain: 0.3, rough: 0.08, edge: 0.35, bleed: 0, vary: 0.4 },
    face: { kind: 'wash', opacity: 1, grain: 0.15, rough: 0.12, edge: 0.3, bleed: 0.03, vary: 0.15 },
    dry: { kind: 'ink', opacity: 1, grain: 0.3, rough: 0.35, vary: 0.2 },
    veil: { kind: 'wash', opacity: 0.22, grain: 0.3, rough: 0.2, edge: 0.4, bleed: 0.3, vary: 0.4 },
  },
  line: { kind: 'ink', width: 3.4, taper: 0.6, wobble: 0.3, dry: 0.15 },
  shade: { kind: 'wash', colour: 'deep', strength: 0.35 },
  boil: { rate: 4, amount: 0.15 },
  steps: 12,
};

/** Someone walking into the wind along a quay, one hand on their hat. 600 tall, feet at (0,0), facing left. */
export const windWalker: Item = {
  id: 'wind-walker',
  items: [
    {
      id: 'scarf-tail',
      at: [-34, -468],
      shapes: [
        {
          d: 'M -10 -14 C 34 -40 66 2 110 -20 C 142 -36 160 -24 192 -40 C 198 -30 198 -20 196 -12 C 164 4 146 -6 116 10 C 72 32 36 6 -8 18 Z',
          fill: { colour: 'red', paint: 'body', shade: 0.4 },
        },
        { d: 'M 24 -6 C 60 -8 82 8 116 -8', line: { colour: 'ink', weight: 0.6 } },
      ],
      moves: [
        { do: 'turn', by: 8, on: { of: 'wind' } },
        { do: 'wide', by: 0.08, on: { of: 'wind', phase: 0.2 } },
      ],
    },
    {
      id: 'coat-tail',
      at: [36, -330],
      shapes: [
        { d: 'M -10 -30 C 40 30 104 66 196 78 C 178 104 146 102 124 126 C 98 152 66 146 30 178 C 0 120 -20 40 -10 -30 Z', fill: { colour: 'deep', paint: 'body' } },
        { d: 'M 14 10 C 60 50 120 74 196 78', line: { colour: 'ink', weight: 1 } },
        { d: 'M 20 50 C 48 86 80 112 118 126', line: { colour: 'ink', weight: 0.6 } },
      ],
      moves: [{ do: 'turn', by: -7, on: { of: 'wind', phase: 0.12 } }],
    },
    {
      id: 'leg-back',
      at: [40, -190],
      shapes: [
        { d: 'M -26 -10 L 24 -10 C 40 40 60 90 84 136 L 62 152 C 24 110 -8 56 -26 -10 Z', fill: { colour: 'deep', paint: 'dry' } },
        { d: 'M 60 148 L 86 132 C 96 146 100 158 96 168 C 86 176 78 182 70 190 L 52 190 C 58 178 64 164 60 148 Z', fill: { colour: 'ink', paint: 'dry' } },
      ],
    },
    {
      id: 'leg-front',
      at: [-46, -190],
      shapes: [
        { d: 'M -14 -10 L 34 -10 C 22 50 0 100 -22 156 L -46 148 C -38 100 -26 50 -14 -10 Z', fill: { colour: 'ink', paint: 'dry' } },
        { d: 'M -48 142 L -20 152 C -24 170 -26 180 -30 190 L -100 184 C -100 172 -82 172 -70 168 C -56 164 -50 156 -48 142 Z', fill: { colour: 'ink', paint: 'dry' } },
      ],
    },
    {
      id: 'coat',
      pivot: [20, -290],
      shapes: [
        {
          d: 'M -92 -462 C -124 -430 -112 -380 -88 -330 C -70 -280 -76 -210 -98 -136 C -58 -112 -14 -130 30 -112 C 58 -102 84 -112 104 -132 C 98 -200 86 -260 70 -316 C 58 -384 40 -440 -8 -474 C -36 -490 -70 -484 -92 -462 Z',
          fill: { colour: 'slate', paint: 'body', shade: 0.6 },
        },
        { d: 'M -96 -456 C -124 -426 -110 -376 -88 -330 C -70 -280 -76 -210 -98 -136', line: { colour: 'ink', weight: 1.5 } },
        { d: 'M 6 -462 C 46 -424 58 -372 70 -316', line: { colour: 'ink', weight: 1.3 } },
        { d: 'M -46 -380 C -30 -320 -34 -230 -44 -130', line: { colour: 'ink', weight: 0.8, gaps: 0.25 } },
        { d: 'M 60 -300 C 64 -240 66 -180 58 -124', line: { colour: 'ink', weight: 0.6, gaps: 0.3 } },
        { d: 'M -8 -262 C 12 -254 30 -256 44 -264', line: { colour: 'ink', weight: 1 } },
      ],
      moves: [{ do: 'wide', by: 0.015, on: { of: 'clock', every: 3.6 } }],
    },
    {
      id: 'head',
      at: [-72, -470],
      pivot: [4, 4],
      turn: -10,
      moves: [{ do: 'turn', by: 3, on: { of: 'wind', phase: 0.15 } }],
      items: [
        {
          id: 'hair',
          at: [10, -50],
          shapes: [
            { d: 'M -30 -22 C 6 -40 26 -14 54 -22 C 76 -28 88 -18 116 -28 C 96 -2 74 -4 58 4 C 80 6 90 16 106 12 C 78 34 46 28 22 24 C 6 28 -20 24 -26 8 Z', fill: { colour: 'ink', paint: 'dry' } },
            { d: 'M 30 -10 C 62 -30 88 -42 130 -38', line: { colour: 'ink', weight: 0.7 } },
          ],
          moves: [{ do: 'turn', by: 7, on: { of: 'wind', phase: 0.3 } }],
        },
        {
          id: 'face',
          shapes: [
            { d: 'M -8 -20 L 24 -26 C 26 0 30 10 34 24 L -8 26 C -6 10 -6 0 -8 -20 Z', fill: { colour: 'skin', paint: 'face', shade: 0.6 } },
            { d: 'M -32 -66 C -37 -56 -42 -50 -52 -42 C -54 -37 -46 -34 -41 -34 C -42 -30 -44 -27 -41 -24 C -42 -14 -36 -8 -26 -6 C -10 -4 6 -8 14 -18 C 30 -34 30 -62 12 -78 C -6 -90 -26 -84 -32 -66 Z', fill: { colour: 'skin', paint: 'face', shade: 0.3 } },
            { d: 'M -32 -66 C -37 -56 -42 -50 -52 -42 C -54 -37 -46 -34 -41 -34 C -42 -30 -44 -27 -41 -24 C -42 -14 -36 -8 -26 -6 C -16 -5 -6 -6 2 -10', line: { colour: 'ink', weight: 0.9 } },
            { d: 'M -34 -48 C -30 -46 -27 -46 -23 -48', line: { colour: 'ink', weight: 1.1 } },
            { d: 'M -18 -36 a 9 6 0 1 0 0.1 0 Z', fill: { colour: 'blush', paint: 'veil' } },
          ],
        },
        {
          id: 'hat',
          shapes: [
            { d: 'M -66 -50 C -46 -66 16 -88 44 -82 C 50 -76 44 -70 36 -68 C 4 -60 -36 -50 -60 -42 Z', fill: { colour: 'ink', paint: 'dry' } },
            { d: 'M -36 -58 C -42 -84 -32 -106 -10 -112 C 14 -116 32 -104 32 -74 C 10 -66 -14 -60 -36 -58 Z', fill: { colour: 'deep', paint: 'dry' } },
          ],
        },
      ],
    },
    {
      id: 'scarf',
      at: [-52, -466],
      turn: -10,
      shapes: [
        { d: 'M -44 -14 C -20 -30 30 -32 50 -16 C 56 0 50 18 34 22 C 6 32 -28 28 -44 14 Z', fill: { colour: 'red', paint: 'body', shade: 0.5 } },
        { d: 'M -38 -2 C -10 12 18 10 44 -4', line: { colour: 'ink', weight: 0.6 } },
      ],
    },
    {
      id: 'arm',
      at: [2, -440],
      shapes: [
        {
          d: 'M -30 -10 C -34 24 -14 52 12 52 C 36 50 42 22 34 -12 C 24 -60 -18 -104 -62 -134 L -80 -110 C -56 -80 -36 -50 -30 -10 Z',
          fill: { colour: 'slate', paint: 'body', shade: 0.6 },
        },
        { d: 'M -30 -4 C -32 28 -12 52 12 52 C 36 50 42 22 34 -12 C 24 -60 -18 -104 -62 -134', line: { colour: 'ink', weight: 1.4 } },
        { d: 'M -80 -110 C -58 -82 -40 -56 -32 -24', line: { colour: 'ink', weight: 1 } },
        { d: 'M -64 -132 C -72 -148 -90 -152 -102 -142 C -106 -134 -98 -124 -82 -112 Z', fill: { colour: 'skin', paint: 'face' }, line: { colour: 'ink', weight: 0.7 } },
      ],
      moves: [{ do: 'turn', by: 2, on: { of: 'wind', phase: 0.15 } }],
    },
  ],
};

/** Two people on a wall seen from behind: over the first verse the smaller one lays their head on the other's shoulder. */
export const leaning: Item = {
  id: 'leaning',
  items: [
    {
      id: 'tall',
      pivot: [70, 0],
      moves: [
        { do: 'turn', by: -3, on: { of: 'here', from: 0.35, to: 0.75, ease: 'soft' } },
        { do: 'high', by: 0.012, on: { of: 'clock', every: 4.4 } },
      ],
      items: [
        {
          id: 'tall-head',
          at: [66, -262],
          pivot: [0, 0],
          turn: 2,
          moves: [{ do: 'turn', by: -14, on: { of: 'here', from: 0.5, to: 0.95, ease: 'soft' } }],
          shapes: [
            { d: 'M -20 -30 L 20 -30 C 20 -8 24 6 32 18 L -32 18 C -24 6 -20 -8 -20 -30 Z', fill: { colour: 'skin', paint: 'face', shade: 0.6 } },
            { d: 'M 40 -66 C 50 -72 54 -62 50 -52 C 47 -44 42 -42 38 -46 Z', fill: { colour: 'skin', paint: 'face' }, line: { colour: 'ink', weight: 0.6 } },
            { d: 'M -40 -58 C -46 -100 -24 -122 4 -122 C 34 -122 50 -98 42 -58 C 40 -40 34 -26 22 -16 C 10 -24 -8 -24 -20 -14 C -32 -26 -38 -40 -40 -58 Z', fill: { colour: 'ink', paint: 'dry' } },
            { d: 'M 6 -122 C 10 -132 20 -136 30 -134', line: { colour: 'ink', weight: 0.8 } },
          ],
        },
        {
          id: 'tall-coat',
          shapes: [
            {
              d: 'M 44 -262 C 16 -250 -22 -244 -32 -214 C -44 -160 -44 -80 -42 8 C 20 22 116 22 176 8 C 186 -80 182 -160 166 -214 C 154 -246 116 -250 90 -262 C 76 -270 58 -270 44 -262 Z',
              fill: { colour: 'deep', paint: 'body', shade: 0.6 },
            },
            { d: 'M 92 -260 C 118 -250 152 -246 166 -214 C 182 -160 186 -80 176 8', line: { colour: 'ink', weight: 1.6 } },
            { d: 'M 70 -240 C 74 -160 70 -80 72 10', line: { colour: 'ink', weight: 0.6, gaps: 0.4 } },
            { d: 'M 138 -180 C 142 -130 140 -70 134 -10', line: { colour: 'ink', weight: 0.8, gaps: 0.2 } },
          ],
        },
      ],
    },
    {
      id: 'small',
      pivot: [-90, 0],
      moves: [
        { do: 'turn', by: 6, on: { of: 'here', from: 0.15, to: 0.7, ease: 'soft' } },
        { do: 'high', by: 0.014, on: { of: 'clock', every: 3.7 } },
      ],
      items: [
        {
          id: 'small-coat',
          shapes: [
            {
              d: 'M -96 -204 C -128 -196 -156 -180 -162 -150 C -174 -100 -176 -50 -170 10 C -120 22 -50 22 -8 10 C -2 -50 -6 -110 -20 -160 C -30 -186 -50 -196 -70 -204 Z',
              fill: { colour: 'ochre', paint: 'body', shade: 0.6 },
            },
            { d: 'M -100 -202 C -130 -194 -156 -180 -162 -150 C -174 -100 -176 -50 -170 10', line: { colour: 'ink', weight: 1.6 } },
            { d: 'M -20 -160 C -6 -110 -2 -50 -8 10', line: { colour: 'ink', weight: 1.2 } },
            { d: 'M -132 -130 C -138 -90 -138 -40 -130 0', line: { colour: 'ink', weight: 0.8, gaps: 0.2 } },
          ],
        },
        {
          id: 'small-head',
          at: [-82, -204],
          pivot: [0, 0],
          moves: [{ do: 'turn', by: 24, on: { of: 'here', from: 0.3, to: 0.8, ease: 'soft' } }],
          items: [
            {
              id: 'small-length',
              at: [0, -50],
              moves: [
                { do: 'turn', by: -20, on: { of: 'here', from: 0.3, to: 0.8, ease: 'soft' } },
                { do: 'lean', by: -0.06, on: { of: 'wind' } },
              ],
              shapes: [
                { d: 'M -45 -4 C -48 -30 46 -30 45 -4 C 46 40 58 90 48 140 C 34 132 26 140 14 158 C 0 146 -14 148 -22 156 C -32 140 -44 138 -54 134 C -60 90 -46 40 -45 -4 Z', fill: { colour: 'red', paint: 'body', shade: 0.5 } },
                { d: 'M -20 0 C -30 50 -34 90 -28 136', line: { colour: 'ink', weight: 0.6, gaps: 0.2 } },
                { d: 'M 18 0 C 28 50 30 90 22 140', line: { colour: 'ink', weight: 0.6, gaps: 0.3 } },
                { d: 'M 0 10 C -4 50 2 90 -2 130', line: { colour: 'ink', weight: 0.5, gaps: 0.4 } },
              ],
            },
          ],
          shapes: [
            { d: 'M -45 -48 C -50 -94 -26 -112 2 -112 C 32 -112 50 -92 45 -48 C 40 -26 -40 -26 -45 -48 Z', fill: { colour: 'red', paint: 'body' } },
          ],
        },
      ],
    },
  ],
};

/** shut for a fifth of a second, every few seconds */
const blink = (every: number) => ({ of: 'clock', every, from: 0.984, to: 0.988 }) as const;

/** A face turned three quarters to the right, listening to something. The foot of the neck is (0,0); 600 tall. */
export const threeQuarter: Item = {
  id: 'three-quarter',
  items: [
    {
      id: 'hair-behind',
      at: [-60, -330],
      moves: [{ do: 'turn', by: 2.5, on: { of: 'wind', phase: 0.2 } }],
      shapes: [{ d: 'M 70 -240 C -60 -270 -190 -190 -200 -40 C -206 60 -170 150 -216 250 C -196 246 -176 240 -160 226 C -140 250 -100 258 -60 246 C -20 256 60 240 130 200 C 176 60 190 -60 160 -150 Z', fill: { colour: 'ink', paint: 'dry' } }],
    },
    {
      id: 'coat-shoulders',
      moves: [{ do: 'y', by: 4, on: { of: 'clock', every: 4.4 } }],
      shapes: [
        { d: 'M -340 170 C -320 60 -220 0 -110 -34 L 96 -40 C 190 -10 260 50 280 170 Z', fill: { colour: 'slate', paint: 'body', shade: 0.5 } },
        { d: 'M -340 170 C -320 60 -220 0 -110 -34', line: { colour: 'ink', weight: 1.8 } },
        { d: 'M 96 -40 C 190 -10 260 50 280 170', line: { colour: 'ink', weight: 1.4 } },
      ],
    },
    {
      id: 'neck',
      shapes: [
        { d: 'M -84 -190 L 58 -140 C 54 -90 66 -50 98 -30 C 50 30 -60 40 -112 -26 C -88 -70 -82 -130 -84 -190 Z', fill: { colour: 'skin', paint: 'face' } },
        { d: 'M -70 -160 C -20 -110 30 -92 60 -96 C 56 -70 62 -50 78 -34 C 20 -40 -50 -90 -70 -160 Z', fill: { colour: 'blush', paint: 'veil' } },
      ],
    },
    {
      id: 'head',
      at: [-10, -110],
      turn: 9,
      moves: [{ do: 'turn', by: 2.5, on: { of: 'sway' } }],
      items: [
        {
          id: 'skull',
          shapes: [
            {
              d: 'M -150 -270 C -160 -400 -40 -470 60 -450 C 140 -436 172 -380 164 -316 C 162 -300 152 -286 154 -272 C 170 -240 172 -214 158 -180 C 146 -130 120 -70 78 -48 C 50 -36 22 -40 -10 -58 C -70 -90 -130 -150 -150 -270 Z',
              fill: { colour: 'skin', paint: 'face', shade: 0.35 },
            },
            { d: 'M -60 -206 C -10 -236 60 -226 100 -204 C 130 -216 156 -214 164 -206 C 160 -180 150 -160 138 -150 C 118 -164 104 -160 84 -164 C 40 -170 0 -136 -36 -146 C -64 -160 -72 -186 -60 -206 Z', fill: { colour: 'blush', paint: 'veil' } },
            { d: 'M 150 -292 C 172 -240 172 -214 158 -180 C 146 -130 120 -70 78 -48 C 50 -36 22 -40 -10 -58 C -40 -74 -70 -100 -94 -130', line: { colour: 'ink', weight: 1.5 } },
            { d: 'M 78 -276 C 80 -244 112 -214 124 -184 C 126 -164 102 -158 82 -166', line: { colour: 'ink', weight: 1.5 } },
            { d: 'M 76 -276 C 64 -236 62 -196 82 -166 C 92 -160 104 -160 112 -164 C 100 -196 80 -230 76 -276 Z', fill: { colour: 'blush', paint: 'veil' } },
            { d: 'M 36 -118 C 56 -126 72 -128 86 -122 C 98 -127 108 -124 118 -118 C 104 -100 62 -98 36 -118 Z', fill: { colour: 'red', paint: 'veil', opacity: 1 } },
            { d: 'M 30 -122 C 52 -112 68 -116 84 -116 C 98 -114 108 -116 120 -120', line: { colour: 'ink', weight: 1.2 } },
            { d: 'M 66 -92 C 76 -88 88 -88 98 -93', line: { colour: 'ink', weight: 0.5 } },
            { d: 'M -56 -300 C -30 -322 6 -328 40 -308', line: { colour: 'ink', weight: 2.6 } },
            { d: 'M 102 -310 C 118 -322 136 -322 150 -308', line: { colour: 'ink', weight: 2.3 } },
          ],
        },
        {
          id: 'eyes',
          moves: [{ do: 'x', by: 2.5, on: { of: 'clock', every: 11 } }],
          shapes: [
            { d: 'M -40 -252 C -20 -262 20 -262 40 -250 C 26 -230 -16 -226 -40 -252 Z', fill: { colour: 'cream', paint: 'face' } },
            { d: 'M -4 -260 L 28 -258 C 32 -244 24 -232 12 -232 C -2 -234 -8 -246 -4 -260 Z', fill: { colour: 'ink', paint: 'dry' } },
            { d: 'M 104 -254 C 116 -264 142 -264 154 -254 C 146 -234 114 -232 104 -254 Z', fill: { colour: 'cream', paint: 'face' } },
            { d: 'M 122 -262 L 146 -260 C 150 -246 144 -234 134 -234 C 122 -236 118 -248 122 -262 Z', fill: { colour: 'ink', paint: 'dry' } },
            { d: 'M -50 -248 C -26 -266 14 -268 44 -248', line: { colour: 'ink', weight: 2.2 } },
            { d: 'M 100 -252 C 114 -268 142 -268 158 -254', line: { colour: 'ink', weight: 2 } },
            { d: 'M -40 -268 C -16 -284 16 -284 36 -270', line: { colour: 'ink', weight: 0.6 } },
            { d: 'M 108 -272 C 122 -282 138 -282 150 -272', line: { colour: 'ink', weight: 0.6 } },
            { d: 'M -24 -232 C -8 -226 10 -226 24 -232', line: { colour: 'ink', weight: 0.4 } },
          ],
        },
        {
          id: 'lids',
          when: blink(5.2),
          enter: 'cut',
          shapes: [
            { d: 'M -52 -248 C -26 -272 16 -272 46 -248 C 26 -224 -20 -222 -52 -248 Z', fill: { colour: 'skin', paint: 'face' } },
            { d: 'M -50 -248 C -26 -230 18 -230 44 -248', line: { colour: 'ink', weight: 2 } },
            { d: 'M 100 -252 C 112 -274 146 -272 158 -254 C 146 -228 112 -228 100 -252 Z', fill: { colour: 'skin', paint: 'face' } },
            { d: 'M 100 -252 C 116 -236 142 -236 156 -254', line: { colour: 'ink', weight: 1.8 } },
          ],
        },
        {
          id: 'fringe',
          shapes: [
            { d: 'M 176 -300 C 200 -400 130 -500 10 -496 C -120 -494 -200 -400 -176 -240 C -172 -200 -150 -180 -140 -196 C -150 -240 -140 -270 -112 -296 C -70 -330 -40 -360 -20 -400 C 40 -372 120 -380 148 -360 C 160 -342 164 -324 176 -300 Z', fill: { colour: 'ink', paint: 'dry' } },
            { d: 'M -30 -410 C 10 -370 50 -330 66 -286 C 40 -310 0 -330 -50 -340 C -60 -370 -50 -400 -30 -410 Z', fill: { colour: 'ink', paint: 'dry' } },
            { d: 'M 60 -390 C 90 -372 108 -350 116 -330', line: { colour: 'ink', weight: 1.4 } },
            { d: 'M -20 -494 C -70 -530 -130 -524 -160 -490', line: { colour: 'ink', weight: 1.2 } },
            { d: 'M -70 -460 C -120 -420 -140 -360 -146 -290', line: { colour: 'slate', weight: 1.4, gaps: 0.2 } },
            { d: 'M 20 -470 C 80 -466 130 -440 156 -400', line: { colour: 'slate', weight: 1.4, gaps: 0.2 } },
          ],
        },
        {
          id: 'strand',
          at: [-120, -300],
          moves: [{ do: 'turn', by: -5, on: { of: 'wind', phase: 0.3 } }],
          shapes: [{ d: 'M -16 -20 C -40 60 0 120 -10 220 C -6 260 14 280 30 284 C 14 230 34 170 14 100 C 4 50 14 20 10 -20 Z', fill: { colour: 'ink', paint: 'dry' } }],
        },
      ],
    },
    {
      id: 'scarf-front',
      at: [0, -30],
      shapes: [
        { d: 'M -136 -30 C -60 20 60 16 122 -34 C 150 -10 160 40 136 70 C 60 116 -90 116 -160 60 C -176 26 -160 -14 -136 -30 Z', fill: { colour: 'red', paint: 'body', shade: 0.5 } },
        { d: 'M -150 6 C -60 60 60 56 142 4', line: { colour: 'ink', weight: 0.9 } },
        { d: 'M -100 36 C -40 72 40 76 90 56', line: { colour: 'ink', weight: 0.6, gaps: 0.3 } },
      ],
    },
  ],
};
