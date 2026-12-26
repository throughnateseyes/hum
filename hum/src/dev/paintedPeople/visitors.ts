import type { Item, Shape } from '../../painted/format';

/** Figures drawn for other people's sets (src/dev/paintedPlaces), in those sets' own colours and paints. */

const s = (d: string, colour: string, paint: string, o: Partial<NonNullable<Shape['fill']>> = {}): Shape => ({ d, fill: { colour, paint, ...o } });

/**
 * For kitchen.ts: somebody still up, behind the table, bowed over a cup, the lamp above and to the right.
 * The table's edge is their y 0; 330 tall, x -150 to 125.
 */
export const lateSitter: Item = {
  id: 'late-sitter',
  items: [
    {
      id: 'sitter-body',
      at: [0, 20],
      moves: [{ do: 'high', by: 0.012, on: { of: 'clock', every: 4.8 } }],
      shapes: [
        s('M-148 20C-160 -70 -146 -150 -104 -190C-70 -218 -20 -228 24 -216C62 -204 84 -160 92 -100C98 -60 98 -20 94 20Z', 'plum', 'body'),
        s('M24 -216C62 -204 84 -160 92 -100C98 -60 98 -20 94 20H34C44 -50 40 -120 6 -176C-10 -196 -30 -206 -52 -212C-26 -222 0 -222 24 -216Z', 'brick', 'body'),
        s('M26 -214C64 -202 86 -156 92 -96C80 -128 62 -160 30 -180C10 -192 -8 -204 -20 -216C-4 -222 12 -220 26 -214Z', 'brickLit', 'dry'),
        s('M-148 20C-160 -70 -146 -150 -104 -190C-120 -130 -122 -60 -100 20Z', 'ink', 'body'),
      ],
    },
    {
      id: 'sitter-head',
      at: [30, -186],
      turn: 26,
      moves: [
        { do: 'turn', by: 5, on: { of: 'clock', every: 11, from: 0.1, to: 0.8, ease: 'soft' } },
        { do: 'y', by: 2, on: { of: 'clock', every: 4.8, phase: 0.1 } },
      ],
      shapes: [
        s('M-22 20C-22 0 -24 -20 -26 -44L10 -34C8 -14 12 0 18 14Z', 'wood', 'body'),
        s('M14 -128C32 -124 40 -110 40 -96C40 -92 42 -90 43 -86C48 -76 56 -66 62 -59C64 -55 60 -52 52 -52C49 -51 49 -49 50 -47C53 -45 53 -42 50 -41C52 -39 52 -36 49 -35C46 -33 47 -31 48 -28C48 -22 42 -18 34 -19C18 -22 4 -30 -6 -42C-26 -52 -42 -70 -40 -94C-38 -120 -12 -134 14 -128Z', 'brick', 'body'),
        s('M30 -120C38 -112 40 -104 40 -96C40 -92 42 -90 43 -86C48 -76 56 -66 62 -59C64 -55 60 -52 52 -52C40 -54 34 -62 30 -76C26 -92 26 -106 30 -120Z', 'woodLit', 'touch'),
        s('M30 -76C34 -62 40 -54 50 -47C53 -45 53 -42 50 -41C52 -39 52 -36 49 -35C46 -33 47 -31 48 -28C48 -22 42 -18 34 -19C38 -30 34 -46 26 -58C24 -66 26 -72 30 -76Z', 'brickLit', 'touch'),
        s('M41 -90C48 -78 56 -66 62 -59C56 -60 48 -66 43 -76Z', 'butter', 'touch'),
        s('M16 -86C24 -90 34 -88 38 -82C34 -76 22 -74 16 -86Z', 'ink', 'touch'),
        s('M36 -112C30 -140 -10 -152 -36 -134C-62 -116 -62 -80 -46 -56C-40 -40 -26 -32 -16 -40C-10 -54 -8 -70 -2 -82C6 -96 22 -102 36 -112Z', 'ink', 'body'),
        s('M-44 -112C-70 -126 -96 -108 -90 -84C-84 -64 -58 -62 -48 -78Z', 'ink', 'body'),
        s('M32 -118C20 -138 -8 -144 -30 -132C-14 -134 6 -126 18 -108Z', 'brickLit', 'dry'),
      ],
    },
    { id: 'sitter-collar', at: [0, 20], shapes: [s('M-52 -206C-40 -232 -6 -240 24 -228C44 -220 58 -204 62 -186C40 -178 -20 -186 -52 -206Z', 'plum', 'body'), s('M24 -228C44 -220 58 -204 62 -186C52 -184 44 -184 36 -186C40 -200 34 -216 20 -229Z', 'brickLit', 'touch')] },
    {
      id: 'sitter-cup',
      at: [96, 0],
      shapes: [s('M-22 -44L24 -44L18 4H-16Z', 'cream', 'body', { shade: 0.5 }), s('M-22 -44C-20 -50 22 -50 24 -44C22 -38 -20 -38 -22 -44Z', 'wood', 'touch'), s('M14 -40L24 -44L18 4H10Z', 'butter', 'touch')],
    },
    {
      id: 'sitter-arm',
      shapes: [
        s('M-60 8C-66 -30 -46 -58 -10 -56C24 -52 54 -40 80 -34L78 6C40 12 -20 14 -60 8Z', 'plum', 'body'),
        s('M-34 -52C-20 -58 0 -56 14 -52C38 -46 60 -40 80 -34L79 -20C50 -26 10 -36 -34 -52Z', 'brickLit', 'touch'),
        s('M76 -36C90 -42 108 -38 116 -30C122 -22 116 -14 106 -14C112 -8 108 2 96 4C88 6 80 6 74 4Z', 'brick', 'body'),
        s('M78 -36C90 -42 108 -38 116 -30C104 -32 92 -30 80 -26Z', 'butter', 'touch'),
      ],
    },
  ],
};

/** For hill.ts: someone leaning up the road into the wind, going left. One gesture for the coat. 190 tall, feet on y 0. */
export const hillWalker: Item = {
  id: 'hill-walker',
  items: [
    { id: 'walker-legs', shapes: [s('M-8 -66L12 -68C20 -44 32 -24 44 -6L30 2C16 -18 2 -40 -8 -66Z M-20 -66L0 -64C-8 -40 -18 -20 -24 2L-44 0C-36 -20 -26 -44 -20 -66Z', 'pitch', 'ink')] },
    {
      id: 'walker-tail',
      at: [4, -110],
      moves: [
        { do: 'turn', by: -9, on: { of: 'wind', phase: 0.1 } },
        { do: 'wide', by: 0.12, on: { of: 'gust' } },
      ],
      shapes: [s('M-12 -30C24 -22 62 -2 118 -10C104 4 112 10 92 16C104 24 84 34 66 32C44 52 14 56 -8 50Z', 'pitch', 'drag')],
    },
    {
      id: 'walker-coat',
      shapes: [
        s('M-46 -156C-30 -166 -8 -160 2 -142C16 -116 26 -90 30 -54C8 -44 -16 -46 -34 -54C-36 -84 -56 -120 -46 -156Z', 'slate', 'slab'),
        s('M-46 -156C-56 -120 -36 -84 -34 -54L-24 -52C-24 -84 -40 -120 -32 -160Z', 'flare', 'drag'),
      ],
    },
    {
      id: 'walker-head',
      at: [-30, -152],
      turn: -16,
      size: 0.82,
      moves: [{ do: 'turn', by: 5, on: { of: 'wind', phase: 0.2 } }],
      shapes: [s('M-14 2C-22 -12 -16 -34 2 -36C18 -36 22 -18 14 -4C34 -14 40 -6 56 -10C44 6 24 10 8 8Z', 'pitch', 'ink'), s('M-15 0C-22 -12 -16 -32 -2 -35C-9 -24 -11 -10 -8 1Z', 'gold', 'drag')],
    },
    { id: 'walker-arm', at: [-30, -140], shapes: [s('M-6 -6C6 -12 14 0 10 14C4 34 -4 48 -14 58L-24 50C-16 34 -12 14 -6 -6Z', 'pitch', 'ink')] },
  ],
};
