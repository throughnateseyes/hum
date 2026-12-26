/**
 * A hill road under a storm sky, lit low from the side. Loaded brush and opaque slabs on rough paper.
 * The light was decided first: dark sky, one blazing strip of hill, dark foreground, and white linen as the lightest thing.
 */
import type { PaintedSet, Style } from '../../painted/format';
import { hillWalker } from '../paintedPeople/visitors.ts';
import { l, s } from './hand.ts';

const style: Style = {
  name: 'Loaded brush, storm light',
  manner:
    'Big slabs of opaque colour put down once with a wide bristle brush and left alone, over a drawing made with a loaded ink brush. Few shapes, each one a gesture. Line is only for wood, wire and stems, thick where it starts and dry where it ends; nothing is outlined. Edges are hard where light meets dark and lost where dark meets dark.',
  people: 'One brush mark for the body, one for the legs, a dark dab for the head; coats blow out sideways. No faces, only which way they look.',
  paper: { colour: '#e9e2d2', kind: 'rough', grain: 0.6 },
  colours: {
    pitch: '#1b2226', slate: '#33434d', lead: '#5b6d76', mist: '#a9b4b1', paper: '#f6f0e0', flare: '#f3cf74', gold: '#d49a34', rust: '#8d4f25', moss: '#4d5429', shadow: '#2a3127', red: '#b5301f', cool: '#93a3b4',
  },
  paints: {
    slab: { kind: 'gouache', opacity: 1, grain: 0.1, rough: 0.45, edge: 0.2, vary: 0.35, stroke: { length: 190, width: 26, show: 0.75, follow: true } },
    drag: { kind: 'gouache', opacity: 0.85, grain: 0.35, rough: 1, vary: 0.2, stroke: { length: 150, width: 10, show: 1, follow: true } },
    dusk: { kind: 'wash', opacity: 0.62, grain: 0.1, rough: 0.3, bleed: 0.4 },
    ink: { kind: 'ink', opacity: 1, grain: 0.05, rough: 0.4, vary: 0.25 },
    wet: { kind: 'wash', opacity: 0.55, grain: 0.15, rough: 0.2, edge: 0.6, bleed: 0.5 },
  },
  line: { kind: 'brush', width: 5, taper: 0.9, wobble: 0.35, dry: 0.55 },
  shade: { kind: 'block', colour: 'pitch', strength: 0.55 },
  boil: { rate: 4, amount: 0.2 },
  steps: 12,
};

/** foliage in a wind: dashes that all stream one way, never a ball of leaves */
const BLOWN =
  'M-34 6C-16 -5 6 -9 30 -7C12 2 -12 9 -34 6Z M-20 -9C-4 -19 16 -21 40 -17C20 -10 0 -6 -20 -9Z M-10 19C4 10 24 8 46 12C26 19 6 23 -10 19Z M-46 -5C-34 -15 -18 -17 -2 -15C-14 -8 -30 -2 -46 -5Z';
const blown = [s(BLOWN, 'moss', 'ink')];
/** the solid heart of a bough: ragged all round, flatter underneath */
const RAGGED =
  'M-108 12L-88 2L-98 -12L-66 -16L-58 -32L-30 -27L-10 -42L18 -33L40 -41L62 -23L92 -22L84 -9L112 -3L92 9L100 20L70 18L52 30L30 19L8 30L-14 18L-38 29L-54 17L-80 24Z';
const CREST = 'M-1700 410C-1300 372 -1000 330 -700 292C-480 262 -320 238 -120 208C80 172 260 128 440 84C580 48 700 26 860 8C1100 -14 1400 -40 1700 -48V900H-1700Z';

const set: PaintedSet = {
  id: 'hill',
  name: 'The hill road, storm light',
  what: 'One bent tree on a slope under a slate sky, the low sun raking one strip of hill, and white washing straining off the line.',
  changes: 'The washing is torn away piece by piece, and the light crosses the hill: a narrow strip at first, everything to our feet at the end.',
  light: { from: [-1200, -120], colour: 'flare', dark: 'pitch', strength: 0.8 },
  air: { colour: 'lead', amount: 0.4 },
  layers: [
    {
      id: 'sky', z: 40, air: 0, kind: 'shader',
      code: `vec4 layer(vec2 page, vec2 uv) {
  vec2 q = page / 500.0; q.x -= uFeelWindPhase * 0.05;
  vec2 r = vec2(q.x * 0.55 + q.y * 0.5, q.y * 1.9 - q.x * 0.35);          // everything slants the way the wind goes
  float n = tfbm(r + 3.0, 5);
  float brush = tfbm(vec2(r.x * 1.3, r.y * 15.0), 3);
  vec3 col = mix(c_slate, c_lead, smoothstep(-0.10, 0.34, n + 0.22 * brush));
  col = mix(col, c_pitch, 0.75 * smoothstep(0.0, 0.45, -n + 0.25 * brush - 0.12 + 0.12 * q.x));
  // the slit under the cloud, low on the left, that all the light comes from. It widens for good
  float open = mix(0.10, 0.30, uStory);
  float low = (page.y - 150.0 + 60.0 * brush + 160.0 * n + 0.30 * (page.x + 700.0)) / 1000.0;
  float slit = smoothstep(-open, -open + 0.09, low) * (1.0 - smoothstep(0.10, 0.75, uv.x));
  col = mix(col, mix(c_mist, c_flare, smoothstep(-0.05, 0.12, low)), slit);
  // rain let down in slanting curtains, over on the dark side
  float veil = smoothstep(0.1, 0.5, tnoise(vec2((page.x + page.y * 0.45) / 210.0 - uFeelWindPhase * 0.08, 2.0))) * smoothstep(-0.55, 0.1, q.y);
  col = mix(col, c_lead, 0.35 * veil * smoothstep(0.45, 0.8, uv.x) * (0.7 + 0.6 * brush));
  return vec4(col, 1.0);
}`,
    },
    {
      id: 'valley', z: 9, air: 0.12, kind: 'drawn',
      items: [
        { id: 'ridge', shapes: [
          s('M-1700 176C-1450 120 -1280 150 -1100 118C-900 84 -760 140 -560 132C-380 122 -200 160 60 150V600H-1700Z', 'lead', 'slab'),
          s('M-1700 236C-1400 200 -1100 214 -900 190C-700 172 -480 210 100 200V600H-1700Z', 'slate', 'slab'),
          // the only field the sun has found down there
          s('M-880 214L-560 200L-470 216L-640 236L-930 240Z', 'gold', 'drag'),
          s('M-760 262L-420 238L-380 250L-700 284Z', 'moss', 'slab'),
        ] },
        { id: 'farm', at: [-612, 212], shapes: [
          s('M-9 4V-6L1 -13L30 -13L36 -6V4Z', 'pitch', 'ink'),
          s('M-9 4V-6L-1 -12L6 -5V4Z', 'paper', 'ink'),
          s('M44 6C40 -14 46 -34 50 -40C56 -28 58 -6 54 6Z M58 6C57 -8 60 -20 64 -26C69 -16 70 -4 67 6Z', 'pitch', 'ink'),
        ] },
        { id: 'farm-lamp', faint: 0, moves: [{ do: 'fade', by: 1, on: { of: 'story', from: 0.5, to: 0.52 } }], shapes: [s('M-592 206h6v6h-6Z', 'flare', 'ink', {}, { glow: 0.8 })] },
      ],
    },
    // the hill: the lit strip first, then everything that is not lit
    {
      id: 'hill', z: 0.3, air: 0, kind: 'drawn',
      items: [
        { id: 'crest-grass', many: { n: 200, along: 'M-1700 412C-1300 374 -1100 344 -900 318C-480 262 -320 238 -120 208C80 172 260 128 440 84C580 48 700 26 860 8C1100 -14 1400 -40 1700 -48', spread: 5, size: 0.8, turn: 14, colours: ['gold', 'flare', 'gold', 'rust'], seed: 3 }, moves: [{ do: 'lean', by: 0.35, on: { of: 'wind' } }], shapes: [s('M-6 6C-4 -8 6 -22 24 -32C14 -16 6 -4 4 6Z M4 6C10 -6 20 -12 34 -16C22 -6 14 0 12 6Z', 'gold', 'ink')] },
        { id: 'lit', shapes: [
          s(CREST, 'gold', 'slab', { into: { colour: 'rust', angle: 70, from: 0.3, to: 0.62 } }),
          s('M-700 296C-480 264 -320 242 -120 212C80 176 260 132 440 88C580 52 700 30 860 12L880 30C700 70 540 110 420 150C220 204 60 226 -140 258C-340 290 -520 306 -720 326Z', 'flare', 'drag'),
          s('M-560 330C-380 300 -200 290 -40 262C120 236 240 206 360 176C260 236 120 270 -20 300C-200 336 -400 356 -580 366Z M520 130C680 80 860 50 1100 30L1080 60C880 90 700 130 560 176Z', 'flare', 'drag', { opacity: 0.6 }),
        ] },
        { id: 'fold', shapes: [
          s('M-160 356C60 300 300 200 620 128C800 104 1100 80 1700 70V900H-400C-300 700 -260 460 -160 356Z', 'moss', 'slab', { into: { colour: 'shadow', angle: 70, from: 0.1, to: 0.5 } }),
          s('M250 236C384 180 500 146 640 124C780 104 920 94 1120 86C920 116 760 140 640 170C520 200 420 214 350 238Z', 'gold', 'drag'),
        ] },
        // two ruts and a mane of grass, not a ribbon: lost behind a lip of ground, then found again, smaller
        // the light gets this far only at the end
        { id: 'late-light', faint: 0, moves: [{ do: 'fade', by: 1, on: { of: 'story', from: 0.55, to: 0.92, ease: 'soft' } }], shapes: [
          s('M-160 356C60 300 300 200 620 128C800 104 1100 80 1700 70V560C1300 560 1000 500 700 520C400 540 100 520 -220 600C-240 500 -220 420 -160 356Z', 'gold', 'slab', { into: { colour: 'rust', angle: 80, from: 0.3, to: 1 } }),
          s('M420 230C640 170 900 140 1300 120C1000 180 760 220 560 290C440 330 380 300 420 230Z M480 420C640 380 900 360 1200 380C960 410 700 430 520 480Z', 'flare', 'drag'),
        ] },
        // one road, one bend: a hair at the crest, wider than the tree at our feet. Wet, so it holds the sky's grey on dark and gold alike
        { id: 'road', shapes: [
          s('M632 38C690 62 748 86 744 110C736 152 566 176 480 246C402 318 376 420 396 520C410 600 416 700 396 900H880C812 730 700 610 650 508C600 414 594 336 646 284C722 222 806 172 796 112C788 74 706 56 650 34Z', 'lead', 'slab', { into: { colour: 'slate', angle: 90, from: 0.25, to: 0.8 } }),
          s('M650 34C706 56 788 74 796 112C806 172 722 222 646 284C594 336 600 414 650 508C628 494 580 420 578 352C578 280 700 214 748 158C784 112 730 78 650 34Z', 'slate', 'drag'),
          // two ruts with the bright of the sky lying in them, broken where the ground is high
          s('M716 122C690 158 584 190 520 250C560 184 668 156 716 122Z M462 300C430 350 420 420 436 496C412 430 414 350 462 300Z M446 540C466 600 474 660 468 740C450 680 440 610 446 540Z M560 330C548 390 566 450 598 510C560 460 532 392 560 330Z M620 548C666 610 706 670 730 740C684 680 640 620 620 548Z', 'mist', 'ink'),
        ] },
        { id: 'mane', many: { n: 24, along: 'M540 290C496 340 492 420 520 500C548 580 580 660 600 760', spread: 10, size: 0.6, turn: 12, colours: ['moss', 'shadow', 'gold', 'moss'], seed: 8 }, moves: [{ do: 'lean', by: 0.3, on: { of: 'wind' } }], shapes: [s('M-10 6C-8 -14 6 -34 30 -46C18 -26 8 -8 6 6Z M6 6C12 -10 26 -20 46 -26C30 -12 20 -2 18 6Z', 'moss', 'ink')] },
        { id: 'long-shadow', shapes: [
          s('M-150 256C-60 244 20 252 90 236C200 224 300 236 430 196C560 176 640 196 800 150C860 150 900 170 960 164C880 200 760 196 700 230C560 250 480 236 380 274C240 296 160 270 60 292C-20 300 -100 300 -170 288Z', 'shadow', 'slab'),
          s('M150 206C260 180 340 200 420 176L470 186C380 214 280 214 170 226Z M520 236C640 206 700 226 800 200L840 214C740 236 640 246 540 256Z', 'shadow', 'drag'),
          // the road goes on through the shade, a step darker
          s('M838 150C800 184 700 214 640 236L488 246C560 200 690 176 744 150Z', 'slate', 'slab'),
        ] },
        { ...hillWalker, id: 'walker', at: [630, 46], size: 0.62 },
        { id: 'posts', shapes: [s('M695 120L701 60L711 61L707 120Z M822 108L829 36L841 37L836 108Z M979 98L988 6L1003 8L995 98Z', 'pitch', 'ink'), l('M704 74C750 84 790 72 834 52C890 66 940 48 994 24M705 92C752 100 792 90 835 72C890 84 942 68 992 48', 'pitch', 0.45)] },
      ],
    },
    // the subject: a tree made of its limbs, pads of leaf on them, sky between
    {
      id: 'tree', z: 0, air: 0, kind: 'drawn',
      items: [
        { id: 'bough-back', at: [-70, -196], pivot: [-48, 142], moves: [{ do: 'lean', by: 0.03, on: { of: 'wind', phase: 0.1 } }, { do: 'turn', by: 0.8, on: { of: 'gust', phase: 0.1 } }], items: [
          { id: 'mass', size: 1.04, turn: -6, shapes: [s(RAGGED, 'pitch', 'ink')] },
          { id: 'dark', many: { n: 40, in: [-125, -50, 270, 100], round: true, size: 0.6, turn: 16, colours: ['pitch', 'pitch', 'moss'], seed: 11 }, shapes: blown },
          { id: 'mid', many: { n: 20, in: [-135, -54, 180, 70], round: true, size: 0.6, turn: 16, colours: ['moss', 'moss', 'rust'], seed: 12 }, shapes: blown },
          { id: 'lit', many: { n: 9, in: [-140, -56, 105, 50], round: true, size: 0.55, turn: 14, colours: ['moss', 'rust', 'moss'], seed: 13 }, shapes: blown },
        ] },
        { id: 'limbs', shapes: [
          // trunk and the five limbs, one mass, leaning with sixty years of wind
          s('M-232 300C-196 268 -176 226 -178 170C-180 110 -214 60 -264 20C-314 -20 -372 -48 -440 -66L-436 -76C-366 -62 -300 -38 -246 -4C-226 8 -210 22 -200 34C-204 -40 -238 -120 -300 -190L-370 -244L-362 -252L-288 -206C-228 -148 -190 -76 -176 -6C-166 -90 -170 -180 -190 -262L-200 -340L-190 -342L-170 -268C-146 -190 -138 -110 -140 -36C-116 -110 -70 -180 -8 -232L76 -296L82 -288L12 -218C-46 -160 -84 -90 -104 -14C-60 -70 0 -110 72 -134L230 -178L232 -168L84 -118C10 -88 -46 -44 -82 14C-30 -12 40 -28 110 -34L196 -56L198 -46L116 -22C40 -8 -30 16 -86 60C-108 90 -118 130 -114 176C-110 226 -84 264 -40 288C-70 292 -92 288 -112 278C-124 294 -138 304 -156 308C-162 296 -168 290 -174 286C-190 298 -210 304 -232 300Z', 'pitch', 'ink'),
          // the one side the sun touches
          s('M-216 294C-186 262 -166 224 -168 166C-170 110 -200 56 -250 16C-216 34 -186 62 -170 96C-152 140 -150 200 -166 244C-174 264 -190 282 -216 294Z M-180 -10C-190 -70 -214 -130 -258 -182C-222 -150 -194 -104 -180 -56Z M-160 -120C-164 -180 -174 -230 -190 -280C-168 -232 -154 -176 -152 -120Z', 'gold', 'drag'),
          s('M-92 20C-60 -28 -8 -70 60 -98C10 -66 -40 -26 -74 24Z', 'rust', 'drag'),
          l('M-300 -190C-330 -196 -380 -186 -420 -200M-190 -262C-220 -300 -260 -320 -300 -330M-60 -186C-50 -230 -40 -280 -10 -330M12 -218C60 -236 120 -240 190 -262M84 -118C140 -120 200 -110 260 -124M-440 -66C-470 -72 -496 -66 -520 -76M-330 -40C-360 -70 -400 -90 -430 -120M76 -296C110 -320 150 -330 190 -350', 'pitch', 1.6),
        ] },
        { id: 'bough-left', at: [-410, -96], pivot: [156, 82], moves: [{ do: 'lean', by: 0.04, on: { of: 'wind', phase: 0.05 } }, { do: 'turn', by: 1.0, on: { of: 'gust', phase: 0.05 } }], items: [
          { id: 'mass', size: 1.04, turn: 8, shapes: [s(RAGGED, 'pitch', 'ink')] },
          { id: 'dark', many: { n: 34, in: [-125, -42, 270, 84], round: true, size: 0.6, turn: 16, colours: ['pitch', 'pitch', 'moss'], seed: 21 }, shapes: blown },
          { id: 'mid', many: { n: 17, in: [-135, -46, 180, 59], round: true, size: 0.6, turn: 16, colours: ['moss', 'moss', 'rust'], seed: 22 }, shapes: blown },
          { id: 'lit', many: { n: 8, in: [-140, -48, 105, 42], round: true, size: 0.55, turn: 14, colours: ['gold', 'gold', 'flare'], seed: 23 }, shapes: blown },
        ] },
        { id: 'bough-left-high', at: [-336, -262], pivot: [112, 181], moves: [{ do: 'lean', by: 0.05, on: { of: 'wind', phase: 0.15 } }, { do: 'turn', by: 1.2, on: { of: 'gust', phase: 0.15 } }], items: [
          { id: 'mass', size: 1.21, turn: -10, flip: true, shapes: [s(RAGGED, 'pitch', 'ink')] },
          { id: 'dark', many: { n: 46, in: [-145, -56, 313, 112], round: true, size: 0.6, turn: 16, colours: ['pitch', 'pitch', 'moss'], seed: 31 }, shapes: blown },
          { id: 'mid', many: { n: 23, in: [-157, -60, 209, 78], round: true, size: 0.6, turn: 16, colours: ['moss', 'moss', 'rust'], seed: 32 }, shapes: blown },
          { id: 'lit', many: { n: 11, in: [-162, -62, 122, 56], round: true, size: 0.55, turn: 14, colours: ['gold', 'gold', 'flare'], seed: 33 }, shapes: blown },
        ] },
        { id: 'bough-top', at: [-120, -392], pivot: [-18, 259], moves: [{ do: 'lean', by: 0.07, on: { of: 'wind', phase: 0.3 } }, { do: 'turn', by: 1.8, on: { of: 'gust', phase: 0.3 } }], items: [
          { id: 'mass', size: 1.38, turn: -8, shapes: [s(RAGGED, 'pitch', 'ink')] },
          { id: 'dark', many: { n: 54, in: [-165, -58, 356, 116], round: true, size: 0.6, turn: 16, colours: ['pitch', 'pitch', 'moss'], seed: 41 }, shapes: blown },
          { id: 'mid', many: { n: 27, in: [-178, -62, 238, 81], round: true, size: 0.6, turn: 16, colours: ['moss', 'moss', 'rust'], seed: 42 }, shapes: blown },
          { id: 'lit', many: { n: 12, in: [-185, -64, 139, 58], round: true, size: 0.55, turn: 14, colours: ['gold', 'gold', 'flare'], seed: 43 }, shapes: blown },
        ] },
        { id: 'bough-right-high', at: [132, -318], pivot: [-169, 215], moves: [{ do: 'lean', by: 0.09, on: { of: 'wind', phase: 0.45 } }, { do: 'turn', by: 2.2, on: { of: 'gust', phase: 0.45 } }], items: [
          { id: 'mass', size: 1.38, turn: -14, flip: true, shapes: [s(RAGGED, 'pitch', 'ink')] },
          { id: 'dark', many: { n: 52, in: [-165, -52, 356, 104], round: true, size: 0.6, turn: 16, colours: ['pitch', 'pitch', 'moss'], seed: 51 }, shapes: blown },
          { id: 'mid', many: { n: 26, in: [-178, -56, 238, 73], round: true, size: 0.6, turn: 16, colours: ['moss', 'moss', 'rust'], seed: 52 }, shapes: blown },
          { id: 'lit', many: { n: 12, in: [-185, -58, 139, 52], round: true, size: 0.55, turn: 14, colours: ['rust', 'gold', 'rust'], seed: 53 }, shapes: blown },
        ] },
        { id: 'bough-right', at: [276, -196], pivot: [-256, 142], moves: [{ do: 'lean', by: 0.11, on: { of: 'wind', phase: 0.6 } }, { do: 'turn', by: 2.8, on: { of: 'gust', phase: 0.6 } }], items: [
          { id: 'mass', size: 1.25, turn: -6, shapes: [s(RAGGED, 'pitch', 'ink')] },
          { id: 'dark', many: { n: 40, in: [-150, -40, 324, 80], round: true, size: 0.6, turn: 16, colours: ['pitch', 'pitch', 'moss'], seed: 61 }, shapes: blown },
          { id: 'mid', many: { n: 20, in: [-162, -44, 216, 56], round: true, size: 0.6, turn: 16, colours: ['moss', 'moss', 'rust'], seed: 62 }, shapes: blown },
          { id: 'lit', many: { n: 9, in: [-168, -46, 126, 40], round: true, size: 0.55, turn: 14, colours: ['rust', 'moss', 'rust'], seed: 63 }, shapes: blown },
        ] },
        { id: 'bough-low', at: [188, -74], pivot: [-203, 68], moves: [{ do: 'lean', by: 0.12, on: { of: 'wind', phase: 0.7 } }, { do: 'turn', by: 3.0, on: { of: 'gust', phase: 0.7 } }], items: [
          { id: 'mass', size: 0.79, turn: 4, flip: true, shapes: [s(RAGGED, 'pitch', 'ink')] },
          { id: 'dark', many: { n: 22, in: [-95, -27, 205, 54], round: true, size: 0.6, turn: 16, colours: ['pitch', 'pitch', 'moss'], seed: 71 }, shapes: blown },
          { id: 'mid', many: { n: 11, in: [-103, -31, 137, 38], round: true, size: 0.6, turn: 16, colours: ['moss', 'moss', 'rust'], seed: 72 }, shapes: blown },
          { id: 'lit', many: { n: 5, in: [-106, -33, 80, 27], round: true, size: 0.55, turn: 14, colours: ['rust', 'moss', 'gold'], seed: 73 }, shapes: blown },
        ] },
        // the line, slung from a limb to a pole
        { id: 'pole', shapes: [s('M444 132C447 60 450 0 449 -76L460 -78C463 0 462 60 463 130Z M414 -52L416 -61L496 -70L497 -61Z', 'pitch', 'ink')] },
        { id: 'rope', shapes: [l('M-84 34C60 60 240 34 454 -62', 'pitch', 0.6)] },
        { id: 'sheet', at: [0, 46], moves: [{ do: 'lean', by: -0.22, on: { of: 'gust' } }, { do: 'high', by: -0.1, on: { of: 'wind' } }, { do: 'fade', by: -1, on: { of: 'story', from: 0.68, to: 0.69 } }], shapes: [
          s('M-44 0C0 8 60 6 118 -4C150 28 168 58 232 72C262 80 282 74 300 62C284 108 244 128 196 116C160 108 140 122 108 128C70 134 40 122 14 128C-14 94 -30 40 -44 0Z', 'paper', 'slab'),
          s('M-6 6C4 40 16 74 40 124C30 123 22 124 14 128C-12 96 -28 44 -40 4Z M74 6C84 30 100 56 130 84C104 72 72 40 56 7Z M150 32C178 54 214 74 262 78C288 78 292 70 300 62C286 100 250 120 210 118C186 96 160 64 142 24Z', 'cool', 'drag'),
          s('M96 0C112 24 132 46 160 60C128 54 100 34 82 2Z', 'flare', 'drag', { opacity: 0.7 }),
        ] },
        { id: 'shirt', at: [196, 26], moves: [{ do: 'lean', by: -0.35, on: { of: 'gust', phase: 0.2 } }, { do: 'fade', by: -1, on: { of: 'story', from: 0.36, to: 0.37 } }], shapes: [
          s('M-30 2C-6 4 22 -4 42 -14C64 -4 92 -8 122 -22L132 -8C108 10 82 18 58 16C74 36 100 50 136 54C112 76 74 86 40 80C18 60 0 44 -10 34C-14 50 -8 66 6 80L-12 88C-34 66 -40 34 -30 2Z', 'red', 'slab', { shade: 0.6 }),
          s('M-22 4C-4 8 16 4 34 -6C20 8 4 14 -12 14Z M44 0C70 6 96 0 122 -14C102 6 76 14 52 12Z', 'flare', 'drag', { opacity: 0.6 }),
        ] },
        { id: 'cloth', at: [352, -20], moves: [{ do: 'lean', by: -0.3, on: { of: 'gust', phase: 0.35 } }], shapes: [
          s('M-24 6C4 -2 36 -14 60 -26C78 -6 108 6 150 2C130 24 96 36 58 34C28 32 -4 24 -24 6Z', 'paper', 'slab'),
          s('M2 2C22 18 44 28 72 34C40 36 6 28 -14 10Z M40 -16C60 2 90 12 126 14L112 22C78 22 48 8 28 -10Z', 'cool', 'drag'),
        ] },
        { id: 'shirt-gone', path: 'M200 30C320 -60 460 -200 640 -190C820 -180 960 -330 1300 -520', faint: 0, moves: [{ do: 'along', by: 1, on: { of: 'story', from: 0.37, to: 0.47 } }, { do: 'fade', by: 1, on: { of: 'story', from: 0.365, to: 0.37 } }, { do: 'turn', by: 160, on: { of: 'story', from: 0.37, to: 0.47 } }], shapes: [s('M-30 -10C-10 -26 14 -20 28 -6C48 -18 70 -14 84 0C60 4 44 12 30 18C14 34 -16 30 -28 14C-44 24 -64 20 -72 6C-52 6 -40 0 -30 -10Z', 'red', 'slab')] },
        { id: 'foot', many: { n: 40, in: [-420, 262, 660, 46], round: true, size: 0.7, turn: 12, colours: ['pitch', 'gold', 'rust', 'moss'], seed: 81 }, moves: [{ do: 'lean', by: 0.3, on: { of: 'wind' } }], shapes: [s('M-12 8C-10 -16 8 -40 38 -54C22 -30 10 -8 8 8Z M8 8C14 -10 32 -24 56 -30C38 -14 26 -4 22 8Z', 'gold', 'ink')] },
      ],
    },
    { id: 'leaves', z: -0.1, air: 0, kind: 'air', go: 'drift', speed: 260, near: -0.4, far: 1, n: 26, amount: { of: 'intensity' }, item: { id: 'leaf', shapes: [s('M-8 0C-3 -6 5 -6 11 -1C5 4 -2 4 -8 0Z', 'gold', 'ink')] } },
    // one shadow over the ground the light has not reached. It draws back for good
    {
      id: 'unlit', z: -0.05, air: 0, kind: 'drawn',
      items: [{ id: 'cloud-shadow', moves: [{ do: 'fade', by: -0.75, on: { of: 'story', from: 0.3, to: 0.95, ease: 'soft' } }, { do: 'y', by: 160, on: { of: 'story', from: 0.3, to: 0.95 } }], shapes: [
        s('M-1700 470C-1200 400 -900 372 -640 372C-420 372 -300 330 -80 336C60 342 160 380 330 384C560 390 700 300 960 260C1200 230 1460 236 1700 220V1100H-1700Z', 'pitch', 'dusk'),
        s('M-1700 620C-1100 500 -700 470 -400 480C-100 490 200 560 560 540C900 520 1300 420 1700 430V1100H-1700Z', 'pitch', 'dusk'),
      ] }],
    },
    // our side: grass up against the light, big, black, few
    {
      id: 'near', z: -0.42, soft: 0.08, air: 0, kind: 'drawn',
      items: [
        { id: 'bank', shapes: [s('M-1900 640C-1300 520 -900 470 -560 500C-360 520 -240 580 -60 620C200 660 500 640 900 600C1300 560 1600 540 1900 520V1200H-1900Z', 'pitch', 'ink')] },
        { id: 'blades', many: { n: 90, along: 'M-1700 610C-1300 520 -900 480 -560 510C-360 530 -240 590 -60 630C200 670 500 650 900 610C1300 570 1500 550 1700 540', spread: 26, size: 0.9, turn: 10, colours: ['pitch', 'pitch', 'shadow', 'pitch'], seed: 91 }, moves: [{ do: 'lean', by: 0.3, on: { of: 'wind' } }], shapes: [
          s('M-14 40C-10 -40 20 -130 96 -190C50 -120 16 -40 6 40Z M4 40C16 -30 60 -90 140 -112C80 -72 38 -20 24 40Z M-26 40C-40 -20 -30 -80 0 -128C-14 -70 -14 -10 -10 40Z', 'pitch', 'ink'),
        ] },
        { id: 'stalks', shapes: [
          l('M-560 620C-540 480 -500 340 -390 230M-620 620C-610 500 -590 400 -520 320M760 700C790 540 840 420 950 330', 'pitch', 1.8),
          s('M-398 242C-404 214 -380 176 -346 164C-340 190 -362 230 -388 246Z M-526 330C-530 308 -512 280 -486 268C-482 290 -498 318 -518 332Z M940 342C940 312 966 280 1000 270C1004 296 980 330 952 344Z', 'pitch', 'ink'),
        ] },
      ],
    },
  ],
  shots: [
    { id: 'whole-hill', size: 1, serves: { reveal: 3, release: 3, float: 2, aftermath: 2 }, from: { hold: [-620, -470, 1240, 940] }, to: { hold: [-560, -470, 1240, 940] }, tall: { from: { hold: [-330, -500, 600, 1000] }, to: { hold: [-290, -500, 600, 1000] } }, move: 'even' },
    { id: 'under-the-tree', size: 3, serves: { ache: 3, drift: 2, glow: 2 }, from: { hold: [-560, -440, 940, 740] }, to: { hold: [-500, -400, 880, 700], into: 0.1 }, tall: { from: { hold: [-440, -440, 480, 760] }, to: { hold: [-400, -420, 460, 720] } } },
    { id: 'washing', size: 3, serves: { rush: 2, lift: 3, fury: 2, glow: 1 }, from: { hold: [-80, -110, 640, 340] }, to: { hold: [-20, -120, 600, 320] }, tall: { from: { hold: [-70, -150, 360, 420] }, to: { hold: [130, -170, 360, 420] } }, move: 'even' },
    { id: 'road-over', size: 2, serves: { float: 3, drift: 3, hush: 2 }, from: { hold: [40, -260, 820, 640] }, to: { hold: [120, -250, 740, 580], into: 0.1 }, tall: { from: { hold: [280, -300, 440, 720] }, to: { hold: [320, -300, 420, 680] } }, move: 'creep' },
    { id: 'valley', size: 4, serves: { hush: 3, held: 3, ache: 2 }, from: { hold: [-900, 60, 520, 260] }, to: { hold: [-860, 80, 460, 230] }, move: 'creep' },
    { id: 'sky', size: 2, serves: { float: 2, aftermath: 3, hush: 2 }, from: { hold: [-460, -640, 1200, 720] }, to: { hold: [-420, -600, 1160, 700] }, tall: { from: { hold: [60, -640, 440, 780] }, to: { hold: [90, -620, 430, 760] } }, move: 'creep' },
  ],
};

export default { style, set, cast: {} };
