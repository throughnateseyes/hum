/** A small lit kitchen at night, rain on the window. Lamp-lit gouache on dark card: light is painted ON, nothing is outlined. */
import type { PaintedSet, Style } from '../../painted/format';
import { lateSitter } from '../paintedPeople/visitors.ts';
import { l, s } from './hand.ts';

const style: Style = {
  name: 'Lamp gouache on dark card',
  manner:
    'Opaque gouache laid light over dark. No outlines: a thing is a dark mass, a middle plane and one or two licks of lamp colour on the side that faces the lamp. Dry brush at the edges of light. Whatever the lamp does not reach is left as two close darks.',
  people: 'Heavy simple bodies, small heads, no features but a lit cheek and a dark eye socket; hands are mitts with one finger split off.',
  paper: { colour: '#141320', kind: 'card', grain: 0.5 },
  colours: {
    night: '#101a2e',
    ink: '#15111b',
    plum: '#2c1d2c',
    wall: '#2b4544',
    wallLit: '#6c7c58',
    brick: '#6d3027',
    brickLit: '#bd5c36',
    wood: '#4a2c22',
    woodLit: '#c98a48',
    lamp: '#ffb748',
    butter: '#ffe3a0',
    cream: '#e9dcc0',
    slate: '#34506c',
    rain: '#86a7bd',
    leaf: '#4f6d3f',
    dawn: '#d99a86',
  },
  paints: {
    body: { kind: 'gouache', opacity: 1, grain: 0.35, rough: 0.25, edge: 0.15, vary: 0.35, stroke: { length: 90, width: 14, show: 0.45, follow: true } },
    dry: { kind: 'gouache', opacity: 0.72, grain: 0.75, rough: 0.7, vary: 0.3, stroke: { length: 70, width: 9, show: 0.8, follow: true } },
    glaze: { kind: 'wash', opacity: 0.45, grain: 0.2, rough: 0.2, bleed: 0.4 },
    shadow: { kind: 'wash', opacity: 0.36, grain: 0.15, rough: 0.1, bleed: 0.6 },
    touch: { kind: 'gouache', opacity: 0.95, grain: 0.2, rough: 0.3 },
  },
  line: { kind: 'brush', width: 4, taper: 0.7, wobble: 0.3, dry: 0.4 },
  shade: { kind: 'wash', colour: 'ink', strength: 0.7 },
  boil: { rate: 4, amount: 0.15 },
  steps: 12,
};

const set: PaintedSet = {
  id: 'kitchen',
  name: 'The kitchen, very late',
  what: 'A small green kitchen at night: one lamp over a round table, rain on the window, the house opposite.',
  changes: 'The windows across the street go out one by one, a second cup arrives, and at the very end the sky behind the roofs turns pink.',
  light: { from: [40, -130], colour: 'lamp', dark: 'ink', strength: 0.9 },
  air: { colour: 'night', amount: 0.35 },
  layers: [
    // what the window looks out on
    {
      id: 'street', z: 2.5, air: 0.1, kind: 'drawn',
      items: [
        { id: 'sky', shapes: [s('M-1700 -900H1700V900H-1700Z', 'night', 'body', { into: { colour: 'slate', angle: 90, from: 0.2, to: 0.5 } })] },
        { id: 'daybreak', faint: 0, moves: [{ do: 'fade', by: 0.95, on: { of: 'story', from: 0.62, to: 0.9, ease: 'soft' } }], shapes: [s('M-1000 -520C-600 -560 0 -540 700 -500V120H-1000Z', 'rain', 'body', { into: { colour: 'dawn', angle: 90, from: 0.1, to: 0.38 } })] },
        { id: 'house', shapes: [
          s('M-560 100V-190L-470 -262L-380 -196V-150H-300V-240L-262 -292H-28L18 -236V-150H64V-214L170 -270L300 -210V100Z', 'plum', 'body', { shade: 0.4 }),
          s('M-560 -190L-470 -262L-380 -196L-392 -180L-470 -238L-552 -176Z', 'ink', 'touch'),
          s('M-312 -238L-268 -302H-22L30 -232H-312Z', 'ink', 'body'),
          s('M-88 -300V-344H-52V-300Z M-236 -300V-330H-210V-300Z', 'ink', 'touch'),
        ] },
        { id: 'pane-a', moves: [{ do: 'fade', by: -0.92, on: { of: 'story', from: 0.24, to: 0.27 } }], shapes: [s('M-262 -206H-206V-140H-262Z', 'lamp', 'touch', {}, { glow: 0.5 }), s('M-236 -206h5v66h-5Z M-262 -176h56v5h-56Z', 'plum', 'touch')] },
        { id: 'pane-b', moves: [{ do: 'fade', by: -0.92, on: { of: 'story', from: 0.5, to: 0.53 } }], shapes: [s('M-90 -210H-34V-142H-90Z', 'butter', 'touch', {}, { glow: 0.6 }), s('M-64 -210h5v68h-5Z M-90 -178h56v5h-56Z', 'plum', 'touch'), s('M-90 -210C-72 -196 -74 -160 -90 -142Z', 'brickLit', 'touch')] },
        { id: 'pane-c', moves: [{ do: 'fade', by: -0.92, on: { of: 'story', from: 0.78, to: 0.8 } }], shapes: [s('M-262 -108H-206V-40H-262Z', 'lamp', 'touch', {}, { glow: 0.4 }), s('M-236 -108h5v68h-5Z', 'plum', 'touch')] },
      ],
    },
    {
      id: 'rain', z: 1.6, kind: 'air', go: 'fall', speed: 1000, near: 0.8, far: 2.2, n: 220,
      item: { id: 'drop', turn: 6, shapes: [s('M-1.2 -26L1.2 -26L0.6 26L-0.6 26Z', 'rain', 'touch', { opacity: 0.55 })] },
    },
    // the back wall, with a real hole where the window is
    {
      id: 'wall', z: 0.5, air: 0, kind: 'drawn',
      items: [
        { id: 'plaster', shapes: [
          s('M-1700 -900H1700V240H-1700Z', 'wall', 'body', { shade: 0.5 }),
          // a shaded lamp lights only what is below its rim: the lit part opens downwards from it
          s('M26 -168C-60 -150 -190 -112 -320 -60C-440 -14 -520 20 -600 40H690C600 8 520 -22 400 -66C270 -116 130 -152 58 -168Z', 'wallLit', 'body'),
          s('M20 -120C-60 -104 -150 -76 -250 -36L-330 0H420C340 -34 250 -72 160 -100C120 -112 90 -118 64 -120Z', 'woodLit', 'dry', { opacity: 0.55 }),
          { d: 'M-330 -342H76V-64H-330Z', cut: true },
        ] },
        { id: 'tiles', shapes: [
          s('M-1700 -34H1700V36H-1700Z', 'cream', 'dry', { opacity: 0.45, shade: 0.8 }),
          l('M-700 0H1000M-640 -34V36M-570 -34V36M-500 -34V36M-430 -34V36M-360 -34V36M-290 -34V36M-220 -34V36M-150 -34V36M-80 -34V36M-10 -34V36M60 -34V36M130 -34V36M200 -34V36M270 -34V36M340 -34V36M410 -34V36M480 -34V36M550 -34V36M620 -34V36M690 -34V36M760 -34V36M830 -34V36M900 -34V36', 'wall', 0.7),
        ] },
      ],
    },
    // drops that sit on the glass and run
    {
      id: 'glass', z: 0.5, air: 0, kind: 'drawn',
      items: [
        { id: 'sheen', shapes: [s('M-326 -120L-190 -340H-140L-326 -40Z M-110 -66L60 -340H72V-300L-70 -66Z', 'rain', 'glaze', { opacity: 0.28 })] },
        { id: 'beads', many: { n: 70, in: [-324, -336, 392, 262], size: 0.9, colours: ['rain', 'slate', 'butter'], seed: 4 }, shapes: [s('M0 -5C3 -2 3.5 4 0 5C-3.5 4 -3 -2 0 -5Z', 'rain', 'touch', { opacity: 0.8 })] },
        { id: 'run-1', path: 'M-246 -330C-240 -260 -254 -210 -246 -80', moves: [{ do: 'along', by: 1, on: { of: 'here', ease: 'in' } }], shapes: [s('M0 -44C2 -20 5 -4 0 6C-5 -4 -2 -20 0 -44Z', 'rain', 'touch')] },
        { id: 'run-2', path: 'M-10 -336C-18 -270 -2 -200 -14 -80', moves: [{ do: 'along', by: 1, on: { of: 'shot', ease: 'in' } }], shapes: [s('M0 -60C2 -20 6 -4 0 7C-6 -4 -2 -20 0 -60Z', 'rain', 'touch')] },
      ],
    },
    {
      id: 'window', z: 0.48, air: 0, kind: 'drawn',
      items: [
        { id: 'frame', shapes: [
          s('M-352 -364H98V-340H-352Z M-352 -340H-328V-40H-352Z M74 -340H98V-40H74Z M-352 -68H98V-40H-352Z', 'cream', 'body', { shade: 0.5 }),
          s('M-140 -342H-116V-66H-140Z M-330 -214H76V-198H-330Z', 'cream', 'body', { shade: 0.4 }),
          s('M-328 -340H-318V-68H-328Z M-116 -340H-109V-214H-116Z M-116 -198H-109V-68H-116Z', 'plum', 'touch', { opacity: 0.7 }),
          s('M-376 -62H122L130 -38H-384Z', 'cream', 'body'),
          s('M-384 -38H130V-24H-384Z', 'plum', 'touch', { opacity: 0.75 }),
        ] },
        { id: 'curtain-l', pivot: [-350, -380], moves: [{ do: 'lean', by: 0.02, on: { of: 'wind', phase: 0.2 } }], shapes: [
          s('M-392 -386C-330 -392 -262 -388 -226 -384C-236 -316 -276 -232 -340 -196C-332 -150 -326 -98 -322 -44C-350 -36 -384 -38 -402 -46C-398 -150 -402 -280 -392 -386Z', 'brick', 'body', { shade: 0.5 }),
          s('M-300 -386C-298 -310 -330 -240 -352 -198L-342 -196C-300 -236 -272 -310 -268 -386Z M-246 -385C-252 -330 -282 -258 -330 -206C-282 -238 -242 -312 -228 -384Z', 'brickLit', 'dry'),
          s('M-366 -384C-362 -300 -372 -230 -378 -190L-368 -188C-352 -240 -346 -310 -348 -386Z M-352 -180C-346 -130 -344 -90 -342 -42L-352 -40C-356 -90 -360 -130 -364 -178Z', 'plum', 'glaze'),
          s('M-404 -204C-380 -214 -346 -212 -330 -202L-332 -186C-352 -194 -384 -194 -404 -186Z', 'lamp', 'touch'),
        ] },
        { id: 'curtain-r', pivot: [100, -380], moves: [{ do: 'lean', by: 0.02, on: { of: 'wind', phase: 0.5 } }], shapes: [
          s('M142 -386C80 -392 12 -388 -24 -384C-12 -316 28 -232 90 -196C82 -150 76 -98 72 -44C100 -36 134 -38 152 -46C148 -150 152 -280 142 -386Z', 'brick', 'body', { shade: 0.2 }),
          s('M50 -386C48 -310 78 -240 100 -198L90 -196C50 -236 20 -310 14 -386Z M-4 -385C2 -330 32 -258 80 -206C32 -238 -8 -312 -22 -384Z M104 -384C98 -300 108 -240 116 -198L104 -198C88 -240 82 -310 84 -386Z', 'brickLit', 'dry'),
          s('M154 -204C130 -214 96 -212 80 -202L82 -186C102 -194 134 -194 154 -186Z', 'lamp', 'touch'),
        ] },
        { id: 'rod', shapes: [s('M-420 -398H170V-386H-420Z M-430 -400a9 9 0 1 0 .1 0Z M180 -400a9 9 0 1 0 .1 0Z', 'woodLit', 'touch')] },
        { id: 'geranium', at: [-232, -62], moves: [{ do: 'lean', by: 0.03, on: { of: 'wind' } }], shapes: [
          l('M0 -40C-4 -70 -22 -84 -30 -104M2 -40C6 -80 14 -96 18 -124M0 -40C16 -60 34 -66 44 -80', 'leaf', 1.1),
          s('M-52 -98C-58 -118 -30 -128 -18 -112C-8 -100 -30 -84 -52 -98Z M22 -76C30 -96 60 -96 62 -78C60 -62 34 -58 22 -76Z M-34 -66C-44 -84 -12 -90 -4 -74C0 -60 -24 -54 -34 -66Z M0 -92C-4 -110 28 -112 32 -96C32 -82 8 -78 0 -92Z', 'leaf', 'touch', { shade: 0.6 }),
          s('M4 -136C0 -152 14 -160 22 -152C34 -160 44 -146 34 -138C38 -126 22 -120 16 -128C8 -120 -2 -126 4 -136Z', 'brickLit', 'touch'),
          s('M-26 -44H28L20 0H-18Z M-30 -52H32V-40H-30Z', 'brickLit', 'body', { shade: 0.8 }),
        ] },
      ],
    },
    // counter, sink, cupboards, stove
    {
      id: 'counter', z: 0.3, air: 0, kind: 'drawn',
      items: [
        { id: 'cupboards', shapes: [
          s('M-1700 60H1700V236H-1700Z', 'brick', 'body', { shade: 0.6 }),
          s('M-330 74H-196V214H-330Z M-182 74H-48V214H-182Z M-34 74H100V214H-34Z M114 74H248V214H114Z', 'brickLit', 'dry', { opacity: 0.55, shade: 0.5 }),
          s('M-318 88H-208V200H-318Z M-170 88H-60V200H-170Z M-22 88H88V200H-22Z M126 88H236V200H126Z', 'brick', 'body', { shade: 0.3 }),
          s('M-216 104h7v28h-7Z M-70 104h7v28h-7Z M-16 104h7v28h-7Z M132 104h7v28h-7Z', 'butter', 'touch'),
          s('M-1700 220H1700V240H-1700Z', 'ink', 'touch'),
        ] },
        { id: 'top', shapes: [s('M-1700 36H1700V62H-1700Z', 'wood', 'body'), s('M-420 36H470L440 46H-390Z', 'woodLit', 'dry'), s('M-1700 60H1700V70H-1700Z', 'ink', 'glaze')] },
        { id: 'tap', shapes: [
          s('M-136 38V-20C-136 -50 -86 -52 -84 -20V-8H-94V-20C-95 -36 -122 -36 -122 -20V38Z', 'rain', 'body', { shade: 0.6 }),
          l('M-131 30V-18C-130 -30 -122 -40 -110 -42', 'butter', 0.7),
          s('M-204 34C-204 26 -30 26 -30 34V42H-204Z', 'slate', 'body'),
        ] },
        { id: 'drip', at: [-89, -6], moves: [{ do: 'y', by: 38, on: { of: 'bar', from: 0.3, to: 0, ease: 'in' } }], shapes: [s('M0 -5C3 0 3 4 0 5C-3 4 -3 0 0 -5Z', 'butter', 'touch')] },
        { id: 'fridge', shapes: [
          s('M-716 240L-708 -306C-706 -332 -694 -344 -666 -344L-492 -340C-466 -338 -456 -326 -456 -298L-450 238Z', 'slate', 'body', { shade: 0.9 }),
          s('M-496 -338C-470 -338 -458 -326 -458 -298L-452 236H-486C-478 60 -480 -160 -496 -338Z', 'rain', 'dry', { opacity: 0.75 }),
          s('M-474 -60C-466 20 -464 130 -466 236H-452L-456 -90Z', 'butter', 'dry', { opacity: 0.9 }),
          s('M-712 -122L-455 -118V-109L-712 -112Z', 'ink', 'touch'),
          s('M-508 -196L-497 -196L-496 -140L-507 -139Z M-507 -92L-496 -92L-495 -6L-506 -6Z', 'butter', 'touch', { shade: 0.6 }),
          s('M-650 -74L-574 -84L-566 -4L-640 8Z', 'cream', 'touch', { shade: 0.5 }),
          s('M-632 -16C-626 -52 -600 -58 -586 -28L-590 -14C-604 -26 -614 -22 -624 -8Z', 'brickLit', 'touch'),
          s('M-618 -88C-606 -92 -604 -78 -612 -76C-620 -76 -624 -84 -618 -88Z', 'lamp', 'touch'),
          s('M-690 -344C-694 -372 -640 -380 -632 -360C-606 -372 -588 -362 -586 -342Z', 'plum', 'body'),
        ] },
        { id: 'stove', shapes: [
          s('M330 32H620V236H330Z', 'ink', 'body'),
          s('M322 26H628V42H322Z', 'slate', 'body', { shade: 0.3 }),
          s('M350 104H600V214H350Z', 'plum', 'body'),
          s('M364 118H586V200H364Z', 'ink', 'touch'),
          s('M352 92H598V99H352Z', 'rain', 'touch'),
          s('M360 62a11 11 0 1 0 .1 0Z M400 62a11 11 0 1 0 .1 0Z M550 62a11 11 0 1 0 .1 0Z M590 62a11 11 0 1 0 .1 0Z', 'cream', 'touch', { shade: 0.6 }),
        ] },
        { id: 'flame', faint: 0.85, moves: [{ do: 'high', by: 0.3, on: { of: 'beat' } }], pivot: [420, 26], shapes: [s('M378 26C382 16 388 16 390 24C396 12 404 14 406 24C414 12 424 14 426 24C434 12 442 16 444 24C450 14 458 18 460 26Z', 'rain', 'touch', {}, { glow: 0.5 })] },
        { id: 'kettle', at: [420, 14], shapes: [
          s('M-52 0C-62 -40 -42 -74 0 -76C42 -74 62 -40 52 0Z', 'brickLit', 'body', { shade: 0.6 }),
          s('M44 -44C64 -48 72 -66 90 -70L94 -60C80 -48 74 -22 52 -16Z', 'brick', 'body'),
          s('M-40 -20C-46 -44 -30 -64 -12 -68C-26 -52 -32 -36 -28 -12Z', 'butter', 'dry'),
          l('M-30 -70C-34 -116 34 -116 30 -70', 'ink', 2.2),
          s('M-10 -78C-10 -88 10 -88 10 -78Z', 'ink', 'touch'),
        ] },
        { id: 'steam', at: [514, -56], faint: 0.7, moves: [{ do: 'lean', by: 0.18, on: { of: 'wind' } }, { do: 'high', by: 0.12, on: { of: 'clock', every: 5 } }], shapes: [s('M0 0C-22 -34 26 -58 6 -98C-10 -132 34 -150 22 -196C54 -150 14 -128 30 -94C46 -56 2 -36 8 0Z', 'cream', 'glaze', { opacity: 0.7 })] },
        { id: 'shelf', shapes: [
          s('M206 -196H610V-182H206Z', 'woodLit', 'body', { shade: 0.6 }),
          s('M206 -182H610V-172H206Z', 'ink', 'glaze'),
          s('M226 -196L232 -256H282L288 -196Z', 'slate', 'body', { shade: 0.8 }),
          s('M230 -266H284V-254H230Z', 'woodLit', 'touch'),
          s('M306 -196C300 -226 308 -240 332 -242C356 -240 364 -226 358 -196Z', 'cream', 'body', { shade: 0.9 }),
          s('M384 -196C372 -206 368 -220 370 -230H462C464 -220 460 -206 448 -196Z M378 -232C368 -240 366 -248 368 -254H464C466 -248 464 -240 454 -232Z', 'brickLit', 'body', { shade: 0.7 }),
          s('M492 -196V-282H504V-300H520V-282H532V-196Z', 'leaf', 'body', { shade: 0.8 }),
          s('M548 -196V-236H590V-196Z', 'plum', 'body'),
          s('M234 -250L238 -200H246L243 -250Z M314 -228C312 -216 312 -206 314 -198L321 -198C318 -210 320 -222 324 -234Z M376 -226H392L396 -204C384 -210 378 -218 376 -226Z M495 -278H501V-200H495Z', 'butter', 'dry'),
        ] },
        { id: 'mugs', many: { n: 4, along: 'M250 -146H470', turn: 8, colours: ['cream', 'lamp', 'slate', 'brickLit'], seed: 7 }, pivot: [0, -22], moves: [{ do: 'turn', by: 2.5, on: { of: 'sway' } }], shapes: [
          s('M-17 -12H17L14 26H-14Z', 'cream', 'body', { shade: 0.8 }),
          l('M-15 -6C-34 -6 -32 18 -13 16', 'cream', 1.2),
          l('M-18 -8C-18 -22 -8 -26 -6 -20', 'ink', 0.7),
        ] },
      ],
    },
    {
      id: 'floor', z: 0.12, air: 0, kind: 'drawn',
      items: [{ id: 'boards', shapes: [
        s('M-1700 232H1700V900H-1700Z', 'wood', 'body', { into: { colour: 'ink', angle: 90, from: 0.25, to: 0.75 } }),
        s('M-430 300C-300 246 380 246 500 300C640 372 560 470 40 480C-460 470 -580 372 -430 300Z', 'woodLit', 'dry', { opacity: 0.5 }),
        l('M-560 234L-1500 800M-420 234L-1120 800M-280 234L-760 800M-140 234L-400 800M0 234L-20 800M140 234L340 800M280 234L700 800M420 234L1060 800M560 234L1420 800', 'ink', 0.9, 0.15),
        s('M-250 398C-180 360 280 360 350 398C400 440 260 478 50 480C-170 478 -320 440 -250 398Z', 'ink', 'touch', { opacity: 0.6 }),
      ] }],
    },
    // the table and what is on it
    {
      id: 'table', z: 0, kind: 'drawn',
      items: [
        { id: 'chair-far', shapes: [
          s('M-196 150C-198 120 -120 116 -112 146L-104 250H-122L-128 170H-178L-180 250H-198Z', 'wood', 'body'),
          s('M-124 142C-118 146 -114 150 -113 158L-106 248H-112L-120 160Z M-180 134C-160 126 -138 128 -126 136L-128 142C-144 136 -162 136 -178 142Z', 'woodLit', 'touch'),
        ] },
        // somebody still up. The other cup, on the table, is nobody's
        { id: 'sitter-seat', shapes: [
          s('M-338 296L-322 296L-330 438L-344 438Z M-212 300H-196L-190 420H-204Z', 'ink', 'body'),
          s('M-352 282C-300 272 -200 272 -150 284L-154 306C-220 300 -300 300 -350 304Z', 'wood', 'body'),
          s('M-346 236C-352 262 -346 284 -326 288C-270 296 -200 296 -120 290V220H-340Z', 'plum', 'body'),
          s('M-346 236C-352 262 -346 284 -326 288C-312 290 -304 290 -296 290C-308 270 -308 250 -300 230H-342Z', 'ink', 'body'),
        ] },
        { ...lateSitter, id: 'sitter', at: [-196, 236] },
        { id: 'legs', shapes: [
          s('M18 300H64L70 418C120 428 150 442 168 462H138C110 446 80 440 42 440C4 440 -28 446 -56 462H-86C-68 442 -36 428 12 418Z', 'wood', 'body', { shade: 0.6 }),
          s('M24 306H34L30 414H20Z', 'woodLit', 'touch', { opacity: 0.5 }),
        ] },
        { id: 'top', shapes: [
          s('M-262 268C-262 226 -126 200 40 200C206 200 342 226 342 268V284C342 326 206 350 40 350C-126 350 -262 326 -262 284Z', 'wood', 'body', { shade: 0.5 }),
          s('M-262 266C-262 226 -126 200 40 200C206 200 342 226 342 266C342 308 206 332 40 332C-126 332 -262 308 -262 266Z', 'woodLit', 'body'),
          s('M-150 262C-140 230 -40 214 56 214C170 216 250 236 252 262C248 296 150 312 50 312C-60 312 -150 294 -150 262Z', 'lamp', 'dry'),
          s('M-60 254C-40 234 20 226 70 228C130 232 166 244 164 260C156 282 90 292 40 290C-20 288 -70 276 -60 254Z', 'butter', 'dry', { opacity: 0.8 }),
        ] },
        { id: 'letter', at: [70, 268], shapes: [
          s('M-58 -4L18 -18L52 10L-28 26Z', 'wood', 'touch', { opacity: 0.6 }),
          s('M-60 -8L16 -22L50 6L-30 22Z', 'cream', 'touch'),
          l('M-38 -6L10 -15M-32 0L20 -10M-26 6L14 -2', 'slate', 0.45, 0.3),
        ] },
        { id: 'bowl', at: [190, 250], shapes: [
          s('M-40 26C10 40 60 34 78 22L50 14Z', 'wood', 'touch', { opacity: 0.7 }),
          s('M-20 -22C-26 -44 0 -50 6 -36C14 -52 38 -46 34 -26Z', 'brickLit', 'touch', { shade: 0.6 }),
          s('M20 -24C18 -40 44 -44 46 -24Z', 'lamp', 'touch', { shade: 0.5 }),
          s('M-46 -24H58C54 6 34 22 6 22C-22 22 -42 6 -46 -24Z', 'slate', 'body', { shade: 0.8 }),
          s('M-46 -24H58L56 -16H-44Z', 'rain', 'touch'),
          s('M-38 -12C-34 0 -26 10 -16 15L-10 12C-20 4 -26 -4 -28 -13Z', 'butter', 'touch'),
        ] },
        { id: 'jam', at: [118, 226], shapes: [
          s('M-4 16C40 22 74 16 86 8L20 0Z', 'wood', 'touch', { opacity: 0.6 }),
          s('M-15 -26L15 -28C19 -14 18 6 15 14C6 18 -8 18 -15 14C-19 2 -19 -14 -15 -26Z', 'brick', 'body', { shade: 0.6 }),
          s('M-17 -38L17 -39L16 -26L-16 -25Z', 'cream', 'touch', { shade: 0.7 }),
          s('M-13 -18C-15 -6 -14 6 -11 12L-5 12C-8 2 -8 -8 -7 -18Z', 'lamp', 'touch'),
        ] },
        { id: 'cup', at: [-70, 266], shapes: [
          s('M-6 24C-50 40 -110 44 -128 34L-30 6Z', 'wood', 'touch', { opacity: 0.75 }),
          s('M-36 18C-36 8 36 8 36 18C36 28 -36 28 -36 18Z', 'cream', 'touch', { shade: 0.6 }),
          s('M-24 -26H24C24 0 18 16 0 18C-18 16 -24 0 -24 -26Z', 'cream', 'body', { shade: 0.9 }),
          l('M-22 -18C-44 -20 -42 6 -18 6', 'cream', 1.4),
          s('M-24 -26C-24 -33 24 -33 24 -26C24 -19 -24 -19 -24 -26Z', 'wood', 'touch'),
          s('M12 -18H21C20 -2 16 8 8 13C12 2 13 -8 12 -18Z', 'butter', 'touch'),
        ] },
        { id: 'cup-steam', at: [-70, 236], faint: 0.55, moves: [{ do: 'lean', by: 0.22, on: { of: 'wind', phase: 0.3 } }], shapes: [s('M-4 0C-18 -22 14 -36 2 -62C-8 -84 18 -94 12 -120C32 -92 6 -80 16 -58C26 -34 -2 -20 6 0Z', 'cream', 'glaze')] },
        { id: 'second-cup', at: [20, 232], faint: 0, moves: [{ do: 'fade', by: 1, on: { of: 'story', from: 0.6, to: 0.62 } }], shapes: [
          s('M0 14C-30 20 -60 18 -72 10L-20 0Z', 'wood', 'touch', { opacity: 0.7 }),
          s('M-20 -22H20C20 -2 15 12 0 14C-15 12 -20 -2 -20 -22Z', 'brickLit', 'body', { shade: 0.6 }),
          s('M-20 -22C-20 -28 20 -28 20 -22C20 -16 -20 -16 -20 -22Z', 'ink', 'touch'),
          l('M18 -16C36 -18 34 4 14 4', 'brickLit', 1.3),
          s('M10 -14H17C16 -4 13 4 7 8C10 0 11 -6 10 -14Z', 'butter', 'touch'),
        ] },
      ],
    },
    // one shadow over everything the lamp does not reach, so all things agree about the light
    {
      id: 'dark', z: 0.1, air: 0, soft: 0.5, kind: 'drawn',
      items: [{ id: 'unlit', moves: [{ do: 'fade', by: -0.6, on: { of: 'story', from: 0.64, to: 0.94, ease: 'soft' } }], shapes: [
        s('M-1700 -900H1700V900H1500C1300 560 1040 330 780 160C640 60 470 -40 330 -96C220 -138 120 -160 46 -166C-40 -160 -140 -132 -250 -84C-420 -10 -600 110 -760 270C-960 470 -1120 640 -1240 900H-1700Z', 'ink', 'shadow'),
        s('M-1700 -900H1700V-380C1200 -420 700 -430 200 -424C-300 -418 -500 -390 -560 -200C-620 40 -760 240 -1100 420L-1700 600Z', 'ink', 'shadow', { opacity: 0.55 }),
      ] }],
    },
    // morning, coming in at the window: the whole room turns by it
    { id: 'morning', z: 0.1, kind: 'light', at: [-130, -210], to: [-40, 420], radius: 640, colour: 'dawn', strength: 0.02, moves: [{ do: 'light', by: 14, on: { of: 'story', from: 0.66, to: 0.94, ease: 'soft' } }] },
    { id: 'pool', z: 0, kind: 'light', at: [40, 210], radius: 520, colour: 'lamp', strength: 0.2, moves: [{ do: 'light', by: 0.25, on: { of: 'level' } }] },
    { id: 'cone', z: 0, kind: 'light', at: [40, -130], to: [40, 280], radius: 300, colour: 'lamp', strength: 0.32 },
    {
      id: 'lamp', z: -0.05, kind: 'drawn',
      items: [{ id: 'pendant', at: [40, -760], moves: [{ do: 'turn', by: 0.7, on: { of: 'sway' } }], shapes: [
        l('M0 0V560', 'ink', 1.6),
        s('M-16 556H16L20 580H-20Z', 'wood', 'touch'),
        s('M-20 578H20C70 586 104 616 112 652H-112C-104 616 -70 586 -20 578Z', 'leaf', 'body', { shade: 0.3 }),
        s('M-112 652C-112 640 112 640 112 652C112 664 -112 664 -112 652Z', 'butter', 'touch', {}, { glow: 0.9 }),
        s('M-20 654C-20 640 20 640 20 654C20 684 -20 684 -20 654Z', 'butter', 'touch', {}, { glow: 1 }),
        s('M-78 616C-60 598 -40 590 -22 586L-24 594C-44 600 -60 610 -70 622Z', 'rain', 'dry'),
      ] }],
    },
    { id: 'halo', z: -0.05, kind: 'light', at: [40, -106], radius: 250, colour: 'butter', strength: 0.5 },
    // near: a chair back, and the door we look in through
    {
      id: 'near-chair', z: -0.22, soft: 0.06, kind: 'drawn',
      items: [{ id: 'chair', at: [340, 330], shapes: [
        s('M-64 500L-38 -72C-38 -102 -8 -104 -6 -76L-3 -42C50 -68 118 -64 158 -36L166 -82C170 -108 198 -104 195 -78L204 500H164L160 214H-12L-22 500Z', 'ink', 'body'),
        { d: 'M0 -4C48 -28 116 -24 154 0L152 46C112 24 46 20 -4 42Z M-6 74C44 54 112 58 152 78L154 184H-10Z', cut: true },
        s('M-30 -78C-28 -92 -16 -92 -12 -78L-16 -70C-20 -78 -24 -78 -28 -66L-46 260L-52 260Z M4 -46C52 -68 114 -68 156 -46L154 -38C114 -58 54 -58 6 -36Z', 'woodLit', 'dry'),
      ] }],
    },
    {
      id: 'doorway', z: -0.45, soft: 0.25, kind: 'drawn',
      items: [
        { id: 'jamb', shapes: [s('M-1800 -1000H-790C-800 -600 -780 100 -792 1000H-1800Z', 'ink', 'body'), s('M-798 -1000H-786C-796 -600 -776 100 -788 1000H-800C-790 100 -808 -600 -798 -1000Z', 'brick', 'touch', { opacity: 0.7 })] },
      ],
    },
  ],
  shots: [
    { id: 'room', size: 1, serves: { reveal: 3, release: 2, glow: 2, aftermath: 2 }, from: { hold: [-560, -440, 1140, 900] }, to: { hold: [-620, -470, 1260, 960] }, tall: { from: { hold: [-250, -420, 540, 900] }, to: { hold: [-270, -450, 580, 940] } }, move: 'creep' },
    { id: 'pull-in', size: 2, serves: { ache: 3, drift: 2, glow: 2 }, from: { hold: [-430, -390, 860, 760] }, to: { hold: [-360, -330, 720, 700], into: 0.12 }, tall: { from: { hold: [-230, -390, 480, 800] }, to: { hold: [-210, -350, 440, 740], into: 0.12 } }, move: 'creep' },
    { id: 'window', size: 3, serves: { hush: 3, ache: 2, float: 2, aftermath: 3 }, from: { hold: [-400, -400, 540, 400] }, to: { hold: [-360, -390, 480, 370], into: 0.2 }, tall: { from: { hold: [-330, -420, 330, 470] }, to: { hold: [-300, -410, 300, 450], into: 0.2 } } },
    { id: 'tabletop', size: 3, serves: { glow: 3, drift: 3, hush: 2 }, from: { hold: [-210, 110, 500, 260] }, to: { hold: [-170, 120, 460, 240] }, move: 'even' },
    { id: 'cup', size: 5, serves: { ache: 2, held: 3, hush: 2 }, from: { hold: [-170, 130, 240, 180] }, to: { hold: [-140, 150, 190, 150] }, move: 'creep' },
    { id: 'kettle', size: 4, serves: { lift: 3, rush: 2, fury: 1 }, from: { hold: [240, -300, 340, 350] }, to: { hold: [300, -200, 280, 260], tilt: -1.5 }, move: 'settle' },
  ],
};

export default { style, set, cast: {} };
