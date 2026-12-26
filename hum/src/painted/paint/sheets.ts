/** What the painter is judged on: every material on several papers, and small real pictures. Dev only. */
import type { Paint, PaintKind, Shape, Style } from '../format';
import { PAINT_KINDS } from '../format';
import type { Light } from './index';

export interface Card {
  name: string;
  style: Style;
  light: Light;
  items: { shapes: Shape[]; seed?: number; colour?: string }[];
}
interface Sheet {
  /** page units */
  size: [number, number];
  cols: number;
  cards: (q: URLSearchParams) => Card[];
}

const LIGHT: Light = { from: [-600, -700], colour: '#fff1cf', dark: '#2b2a4a', strength: 0.8 };
const BASE: Style = {
  name: 'test',
  manner: '',
  people: '',
  paper: { colour: '#f1eadb', kind: 'cold', grain: 0.6 },
  colours: { blue: '#3a6ea5', red: '#c8452e', gold: '#e2a83b', green: '#4f7a4a', dark: '#23233a', cream: '#f3e3c3', pink: '#e3a0a0', sky: '#9fc3d6', skin: '#d99a72', night: '#1b2240', shadow: '#3b3763', white: '#fbf6ea' },
  paints: {},
  line: { kind: 'ink', width: 3, taper: 0.6, wobble: 0.3, dry: 0.2 },
  shade: { kind: 'wash', colour: 'shadow', strength: 0.8 },
  boil: { rate: 0, amount: 0 },
  steps: 0,
};
const style = (o: Partial<Style>): Style => ({ ...BASE, ...o, colours: { ...BASE.colours, ...o.colours } });

const blob = 'M-150 20 C-160 -90 -60 -130 10 -118 C100 -105 160 -60 150 20 C140 110 60 128 -10 120 C-90 112 -142 90 -150 20 Z';
const leaf = 'M-20 60 C-60 0 -40 -60 30 -90 C60 -30 50 40 -20 60 Z';

function swatch(kind: PaintKind, paper: Style['paper'], paint: Partial<Paint> = {}): Card {
  const st = style({ paper, paints: { p: { kind, ...paint } }, line: { ...BASE.line, kind: 'none' } });
  const t = (d: string, x: number, y: number) => d.replace(/(-?\d+) (-?\d+)/g, (_, a, b) => `${Number(a) + x} ${Number(b) + y}`);
  return {
    name: `${kind} / ${paper.kind}`,
    style: st,
    light: LIGHT,
    items: [
      {
        shapes: [
          { d: t(blob, -60, -40), fill: { colour: 'blue', paint: 'p', shade: 0.8 } },
          { d: 'M20 40 L230 30 L236 170 L16 176 Z', fill: { colour: 'red', paint: 'p', into: { colour: 'gold', angle: 0 } } },
          { d: 'M-225 130 L-40 122 L-36 172 L-228 180 Z', fill: { colour: 'dark', paint: 'p' } },
          { d: t(leaf, 180, -80), fill: { colour: 'green', paint: 'p', shade: 0.5 } },
        ],
      },
    ],
  };
}

const PAPERS: Style['paper'][] = [
  { colour: '#f1eadb', kind: 'cold', grain: 0.6 },
  { colour: '#efe6d2', kind: 'canvas', grain: 0.7 },
  { colour: '#2a2c33', kind: 'card', grain: 0.5 },
];

export const SHEETS: Record<string, Sheet> = {
  swatches: {
    size: [500, 400],
    cols: 3,
    cards: (q) => {
      const kinds = (q.get('kinds')?.split(',') as PaintKind[]) ?? [...PAINT_KINDS];
      return kinds.flatMap((k) => PAPERS.map((p) => swatch(k, p)));
    },
  },
};

/* ───────────── small real pictures, one material each ───────────── */

const sq = (x: number, y: number, w: number, h: number, j = 3) => `M${x} ${y + j} L${x + w} ${y - j * 0.6} L${x + w + j * 0.7} ${y + h} L${x - j * 0.5} ${y + h - j} Z`;

function nightWindow(): Card {
  const st = style({
    paper: { colour: '#e9dfca', kind: 'cold', grain: 0.5 },
    colours: { wall: '#2a3358', wallLow: '#161a33', brick: '#3a4270', frame: '#c8b48a', glow: '#ffcf6b', glowLow: '#e8833a', cloth: '#a8492f', plant: '#24402f', pot: '#8e4a33', person: '#5a2c2a', sill: '#8a7a68', moon: '#f4ecc8', shadow: '#0f1230' },
    paints: { big: { kind: 'gouache', vary: 0.5, rough: 0.3, stroke: { length: 150, width: 34, angle: 6, show: 0.7 } }, small: { kind: 'gouache', vary: 0.4, rough: 0.2 }, dry: { kind: 'gouache', grain: 1, rough: 0.8, opacity: 0.6, stroke: { length: 90, width: 14, angle: 2, show: 1 } } },
    line: { kind: 'brush', width: 3.5, taper: 0.7, wobble: 0.3, dry: 0.3 },
    shade: { kind: 'wash', colour: 'shadow', strength: 0.8 },
  });
  return {
    name: 'a lit window, gouache',
    style: st,
    light: { from: [0, -20], colour: '#ffd98a', dark: '#0f1230', strength: 0.9 },
    items: [
      { shapes: [{ d: 'M-470 -320 H470 V320 H-470 Z', fill: { colour: 'wall', paint: 'big', into: { colour: 'wallLow', angle: 70 } } }] },
      { shapes: [[-400, -210, 70, 22], [-330, -120, 64, 20], [-420, 60, 72, 22], [-300, 180, 66, 22], [260, -230, 70, 20], [330, -40, 66, 22], [250, 200, 72, 22], [-220, -260, 60, 20], [380, 120, 60, 20]].map(([x, y, w, h]) => ({ d: sq(x, y, w, h), fill: { colour: 'brick', paint: 'dry' } })) },
      {
        shapes: [
          { d: sq(-190, -200, 380, 370, 4), fill: { colour: 'frame', paint: 'small', into: { colour: 'glowLow', angle: 90 } } },
          { d: sq(-162, -174, 324, 318, 3), fill: { colour: 'glow', paint: 'big', into: { colour: 'glowLow', angle: 80, from: 0.2 } }, glow: 1, inside: 'start' },
          // someone with their back to us, head bent
          { d: 'M-20 150 C-30 60 -10 20 30 8 C36 -4 34 -14 30 -22 C16 -40 18 -78 50 -84 C84 -88 100 -58 92 -30 C88 -14 80 -6 82 6 C120 18 140 70 138 150 Z', fill: { colour: 'person', paint: 'small', shade: 0.6 } },
          { d: 'M26 -30 C10 -60 24 -98 58 -98 C96 -98 108 -62 96 -28 C92 -18 78 -8 60 -8 C44 -8 32 -16 26 -30 Z', fill: { colour: 'wallLow', paint: 'small', shade: 0.3 } },
          { d: 'M-170 -190 C-130 -60 -140 60 -172 150 L-190 150 L-190 -190 Z', fill: { colour: 'cloth', paint: 'small', shade: 0.6 } },
          { d: 'M172 -190 C120 -80 130 40 176 150 L190 150 L190 -190 Z', fill: { colour: 'cloth', paint: 'small', shade: 0.6 } },
          { d: '', inside: 'end' },
          { d: sq(-6, -176, 11, 322, 1), fill: { colour: 'frame', paint: 'small' } },
          { d: sq(-164, -40, 328, 10, 1), fill: { colour: 'frame', paint: 'small' } },
          { d: sq(-214, 150, 428, 30, 3), fill: { colour: 'sill', paint: 'small', into: { colour: 'wallLow', angle: 90 } } },
          { d: 'M-130 150 L-120 106 L-66 106 L-58 150 Z', fill: { colour: 'pot', paint: 'small', shade: 0.8 } },
          { d: 'M-94 108 C-130 70 -150 60 -160 30 C-124 40 -104 66 -94 100 C-100 50 -90 10 -70 -10 C-62 30 -72 70 -88 104 C-70 70 -50 56 -26 50 C-36 80 -60 100 -84 110 Z', fill: { colour: 'plant', paint: 'small', shade: 0.4 } },
        ],
      },
    ],
  };
}

function washTree(): Card {
  const st = style({
    paper: { colour: '#f6f1e4', kind: 'cold', grain: 0.6 },
    colours: { sky: '#8fb7cf', haze: '#f0d7b4', far: '#8ba7ad', field: '#b9b25a', near: '#5f7a3a', leaf: '#6e8f3c', leafLow: '#2f5a45', trunk: '#5b4334', rust: '#c07a35', shadow: '#3c4d78' },
    paints: { sky: { kind: 'wash', bleed: 0.6, vary: 0.7, grain: 0.4, edge: 0.2, rough: 0.1 }, wash: { kind: 'wash', vary: 0.6, grain: 0.6, edge: 0.7, rough: 0.25 }, glaze: { kind: 'wash', opacity: 0.6, vary: 0.6, edge: 0.6, rough: 0.35 }, dry: { kind: 'wash', rough: 0.9, grain: 0.8, edge: 0.3 } },
    line: { kind: 'ink', width: 2, taper: 0.8, wobble: 0.5, dry: 0.3 },
    shade: { kind: 'wash', colour: 'shadow', strength: 0.8 },
  });
  return {
    name: 'a tree, wash',
    style: st,
    light: { from: [-700, -600], colour: '#ffeec2', dark: '#3c4d78', strength: 0.9 },
    items: [
      { shapes: [{ d: 'M-440 -290 H440 V60 H-440 Z', fill: { colour: 'sky', paint: 'sky', into: { colour: 'haze', angle: 90, from: 0.3 } } }] },
      { shapes: [{ d: 'M-450 60 C-330 -10 -230 20 -130 -6 C-20 -34 90 20 210 -10 C310 -34 390 10 450 0 V90 H-450 Z', fill: { colour: 'far', paint: 'glaze' } }] },
      { shapes: [{ d: 'M-450 70 C-250 40 -80 90 120 62 C260 44 380 70 450 60 V280 H-450 Z', fill: { colour: 'field', paint: 'wash', into: { colour: 'near', angle: 90 } } }, { d: 'M-300 210 C-120 170 60 190 330 160 C250 200 100 230 -140 236 Z', fill: { colour: 'leafLow', paint: 'glaze' } }] },
      {
        shapes: [
          { d: 'M-22 190 C-6 120 -14 60 -30 10 L-70 -50 L-58 -56 L-18 -10 C-14 -40 -20 -80 -10 -110 L4 -108 C2 -70 8 -40 14 -16 L56 -70 L66 -62 L24 14 C18 70 24 130 44 190 Z', fill: { colour: 'trunk', paint: 'wash', shade: 0.7 } },
          { d: 'M-60 -30 C-130 -10 -190 -50 -176 -100 C-206 -150 -150 -200 -106 -190 C-90 -240 -20 -262 20 -230 C70 -262 140 -230 146 -180 C200 -160 206 -90 160 -70 C140 -20 70 -20 40 -44 C10 -10 -30 -10 -60 -30 Z', fill: { colour: 'leaf', paint: 'wash', shade: 0.9, into: { colour: 'rust', angle: 200, from: 0.5 } } },
          { d: 'M-40 -60 C-70 -40 -120 -50 -120 -86 C-100 -110 -60 -104 -44 -84 C-20 -110 30 -110 40 -80 C80 -110 130 -100 128 -70 C100 -40 40 -50 20 -60 C0 -44 -20 -46 -40 -60 Z', fill: { colour: 'leafLow', paint: 'glaze' } },
          { d: 'M-140 -150 C-120 -180 -90 -176 -70 -160 C-90 -140 -120 -130 -140 -150 Z M60 -200 C90 -214 116 -200 120 -176 C96 -166 70 -176 60 -200 Z', fill: { colour: 'leafLow', paint: 'glaze', opacity: 0.7 } },
          ...[[-196, -40], [-150, -10], [176, -30], [196, -140], [-60, -262], [90, 0], [-204, -170]].map(([x, y]) => ({ d: `M${x} ${y} q10 -8 16 2 q-4 12 -14 8 Z`, fill: { colour: 'leaf', paint: 'wash' } })),
        ],
      },
    ],
  };
}

function crayonFace(): Card {
  const st = style({
    paper: { colour: '#f3e8d0', kind: 'rough', grain: 0.6 },
    colours: { back: '#7fb0a8', skin: '#e0956a', skinLow: '#a8503c', hair: '#3b2430', lip: '#b8323a', coat: '#e2b13c', eye: '#22202c', blush: '#e0604e', shadow: '#6a2f4a', white: '#fff6e4' },
    paints: { wax: { kind: 'crayon', grain: 0.45, vary: 0.5, rough: 0.3 }, soft: { kind: 'crayon', grain: 0.9, opacity: 0.7 }, hair: { kind: 'crayon', grain: 0.35, stroke: { length: 120, width: 7, follow: true, show: 1 } } },
    line: { kind: 'crayon', width: 5, taper: 0.4, wobble: 0.5, dry: 0.3, again: 0.3 },
    shade: { kind: 'wash', colour: 'shadow', strength: 0.8 },
  });
  return {
    name: 'a face, crayon',
    style: st,
    light: { from: [-500, -500], colour: '#fff0d0', dark: '#3a2440', strength: 0.8 },
    items: [
      { shapes: [{ d: 'M-440 -285 H440 V285 H-440 Z', fill: { colour: 'back', paint: 'soft' } }] },
      {
        shapes: [
          { d: 'M-150 -60 C-190 -200 -60 -280 40 -250 C150 -236 190 -130 160 -20 C176 40 170 110 150 150 L-140 150 C-170 90 -150 10 -150 -60 Z', fill: { colour: 'hair', paint: 'hair', shade: 0.5 } },
          { d: 'M-52 80 L-56 160 C-20 190 40 190 66 158 L60 70 Z', fill: { colour: 'skinLow', paint: 'wax' } },
          { d: 'M-240 290 C-230 190 -150 150 -60 140 C-20 176 30 176 70 140 C160 150 240 190 250 290 Z', fill: { colour: 'coat', paint: 'wax', shade: 0.7 }, line: { colour: 'eye', weight: 0.8 } },
          { d: 'M-110 -70 C-112 -170 110 -176 116 -70 C122 20 80 112 8 118 C-66 116 -108 30 -110 -70 Z', fill: { colour: 'skin', paint: 'wax', shade: 1 }, inside: 'start', line: { colour: 'skinLow', weight: 0.7 } },
          { d: 'M-90 0 a34 26 0 1 0 68 4 a34 26 0 1 0 -68 -4 Z M50 4 a30 24 0 1 0 60 0 a30 24 0 1 0 -60 0 Z', fill: { colour: 'blush', paint: 'soft' } },
          { d: 'M-130 -60 C-110 -150 -20 -170 30 -140 C60 -120 110 -110 130 -50 L130 -190 L-130 -190 Z', fill: { colour: 'hair', paint: 'hair' } },
          { d: '', inside: 'end' },
          { d: 'M-72 -36 C-58 -50 -36 -50 -22 -36 C-36 -26 -58 -26 -72 -36 Z M34 -36 C48 -50 70 -50 84 -36 C70 -26 48 -26 34 -36 Z', fill: { colour: 'white', paint: 'wax' }, line: { colour: 'eye', weight: 0.7 } },
          { d: 'M-54 -38 a8 8 0 1 0 16 0 a8 8 0 1 0 -16 0 Z M50 -38 a8 8 0 1 0 16 0 a8 8 0 1 0 -16 0 Z', fill: { colour: 'eye', paint: 'wax' } },
          { d: 'M-80 -66 C-60 -80 -36 -78 -20 -68 M30 -68 C48 -80 74 -80 90 -64', line: { colour: 'hair', weight: 1.4 } },
          { d: 'M4 -34 C-2 0 -12 18 -10 28 C0 36 14 36 20 28', line: { colour: 'skinLow', weight: 1 } },
          { d: 'M-34 62 C-16 52 -4 56 4 58 C14 54 28 52 42 62 C26 82 -16 84 -34 62 Z', fill: { colour: 'lip', paint: 'wax' } },
          { d: 'M-36 62 C-10 68 14 68 44 62', line: { colour: 'shadow', weight: 0.6 } },
        ],
      },
    ],
  };
}

function oilHill(): Card {
  const st = style({
    paper: { colour: '#cbb58f', kind: 'canvas', grain: 0.7 },
    colours: { sky: '#e8a04c', skyTop: '#33507e', cloud: '#f2c9a0', hill: '#6d7f3a', hillLow: '#27433c', far: '#5f6f98', road: '#d9b27c', house: '#efe0c4', roof: '#a83c28', wheat: '#e0b040', shadow: '#22264e', sun: '#fff0b8' },
    paints: { sky: { kind: 'oil', vary: 0.7, rough: 0.4, edge: 0.4, stroke: { length: 130, width: 24, angle: -8, show: 0.8 } }, land: { kind: 'oil', vary: 0.7, rough: 0.5, edge: 0.6, stroke: { length: 80, width: 18, follow: true, show: 1 } }, fine: { kind: 'oil', vary: 0.4, rough: 0.2, edge: 0.4 } },
    line: { kind: 'brush', width: 4, taper: 0.7, wobble: 0.3, dry: 0.4 },
    shade: { kind: 'wash', colour: 'shadow', strength: 0.9 },
  });
  return {
    name: 'a hill, oil',
    style: st,
    light: { from: [500, -220], colour: '#ffdf9a', dark: '#22264e', strength: 1 },
    items: [
      {
        shapes: [
          { d: 'M-460 -300 H460 V60 H-460 Z', fill: { colour: 'skyTop', paint: 'sky', into: { colour: 'sky', angle: 90, from: 0.15, to: 0.85 } } },
          { d: 'M180 -60 a34 34 0 1 0 68 0 a34 34 0 1 0 -68 0 Z', fill: { colour: 'sun', paint: 'fine' }, glow: 1 },
          { d: 'M-360 -150 C-300 -190 -240 -170 -200 -180 C-130 -200 -90 -160 -40 -160 C-120 -130 -280 -120 -360 -150 Z', fill: { colour: 'cloud', paint: 'sky' } },
        ],
      },
      { shapes: [{ d: 'M-460 20 C-340 -50 -200 -30 -80 -10 C80 -60 260 -20 460 -30 V120 H-460 Z', fill: { colour: 'far', paint: 'land', shade: 0.3 } }] },
      {
        shapes: [
          { d: 'M-460 130 C-300 0 -100 -20 60 40 C200 80 340 70 460 40 V300 H-460 Z', fill: { colour: 'hill', paint: 'land', shade: 0.8 } },
          { d: 'M40 300 C60 200 -30 180 -20 120 C-14 80 10 60 30 46 L48 50 C30 80 22 100 30 126 C44 170 160 200 190 300 Z', fill: { colour: 'road', paint: 'fine', into: { colour: 'hillLow', angle: 90, from: 0.4 } } },
          { d: 'M200 300 C260 200 360 150 460 130 V300 Z', fill: { colour: 'wheat', paint: 'land', shade: 0.5 } },
          { d: 'M-150 0 L-150 -50 L-90 -52 L-88 6 Z', fill: { colour: 'house', paint: 'fine', shade: 0.4 } },
          { d: 'M-162 -48 L-122 -84 L-78 -50 Z', fill: { colour: 'roof', paint: 'fine' } },
          { d: 'M-240 30 C-262 -20 -240 -80 -222 -90 C-200 -70 -190 -10 -210 34 Z', fill: { colour: 'hillLow', paint: 'fine', shade: 0.6 } },
          { d: 'M-290 44 C-306 10 -296 -40 -280 -50 C-262 -30 -258 10 -268 46 Z', fill: { colour: 'hillLow', paint: 'fine', shade: 0.6 } },
        ],
      },
    ],
  };
}

SHEETS.pictures = { size: [880, 570], cols: 2, cards: () => [nightWindow(), washTree(), crayonFace(), oilHill()] };

/* ───────────── looks a style might ask for ───────────── */

/** one plain subject (a bird on a branch, a moon, a hill) in any style that has these names */
const BIRD: Shape[] = [
  { d: 'M-250 -180 H250 V180 H-250 Z', fill: { colour: 'back', paint: 'wide' } },
  { d: 'M70 -100 a42 42 0 1 0 84 0 a42 42 0 1 0 -84 0 Z', fill: { colour: 'light', paint: 'main' }, glow: 0.6 },
  { d: 'M-260 120 C-140 60 40 70 260 110 V190 H-260 Z', fill: { colour: 'low', paint: 'main', shade: 0.6 }, line: { colour: 'line' } },
  { d: 'M-250 92 C-120 60 -20 74 90 40 L94 50 C-10 88 -120 78 -250 108 Z', fill: { colour: 'wood', paint: 'main', shade: 0.6 }, line: { colour: 'line' } },
  { d: 'M-120 30 C-110 -40 -60 -70 -10 -60 C10 -90 60 -90 72 -56 L100 -44 L70 -36 C60 10 10 60 -60 58 L-170 90 Z', fill: { colour: 'bird', paint: 'main', shade: 0.9 }, line: { colour: 'line', weight: 1.3 } },
  { d: 'M-100 24 C-80 -30 -30 -40 0 -20 C-10 20 -50 40 -150 70 Z', fill: { colour: 'wing', paint: 'main', shade: 0.5 }, line: { colour: 'line' } },
  { d: 'M-80 20 C-60 0 -40 -8 -14 -8 M-92 36 C-66 18 -46 10 -24 10', line: { colour: 'line', weight: 0.7 } },
  { d: 'M44 -58 a4.5 4.5 0 1 0 9 0 a4.5 4.5 0 1 0 -9 0 Z', fill: { colour: 'line', paint: 'main' } },
];
function look(name: string, o: Partial<Style>, extra: Shape[] = []): Card {
  return { name, style: style(o), light: { ...LIGHT, from: [-500, -500] }, items: [{ shapes: [...BIRD, ...extra] }] };
}
SHEETS.looks = {
  size: [500, 360],
  cols: 3,
  cards: () => [
    look('thread (oil, short followed strokes, canvas)', {
      paper: { colour: '#d8c7a0', kind: 'canvas', grain: 1 },
      colours: { back: '#b9a67c', light: '#e9c46a', low: '#4f6b4a', wood: '#6b4530', bird: '#b5442e', wing: '#2f4a63', line: '#2a2226' },
      paints: { wide: { kind: 'oil', vary: 0.4, rough: 0.1, edge: 0.6, stroke: { length: 24, width: 4.5, angle: 0, show: 1 } }, main: { kind: 'oil', vary: 0.6, rough: 0.15, edge: 0.8, stroke: { length: 30, width: 4, follow: true, show: 1 } } },
      line: { kind: 'brush', width: 4, taper: 0.1, wobble: 0.2, dry: 0 },
    }),
    look('scratchboard', {
      paper: { colour: '#16161a', kind: 'smooth', grain: 0.4 },
      colours: { back: '#16161a', light: '#efe7d2', low: '#1d1d22', wood: '#1a1a1e', bird: '#141418', wing: '#1c1c20', line: '#f2ead6', shadow: '#efe7d2' },
      paints: { wide: { kind: 'ink', grain: 0.2 }, main: { kind: 'ink', grain: 0.2 } },
      line: { kind: 'ink', width: 2.4, taper: 0.8, wobble: 0.3, dry: 0.15 },
      shade: { kind: 'hatch', colour: 'shadow', strength: 0.9, angle: 40, gap: 6 },
    }),
    look('lino, two colours', {
      paper: { colour: '#efe5cf', kind: 'newsprint', grain: 0.6 },
      colours: { back: '#efe5cf', light: '#d9492f', low: '#1f2a30', wood: '#1f2a30', bird: '#d9492f', wing: '#1f2a30', line: '#1f2a30', shadow: '#1f2a30' },
      paints: { wide: { kind: 'flat' }, main: { kind: 'ink', grain: 0.55, rough: 0.3 } },
      line: { kind: 'brush', width: 6, taper: 0.5, wobble: 0.4, dry: 0.1 },
      shade: { kind: 'hatch', colour: 'shadow', strength: 1, angle: -30, gap: 9 },
    }),
    look('riso, second colour off', {
      paper: { colour: '#f4efe4', kind: 'newsprint', grain: 0.5 },
      colours: { back: '#f4efe4', light: '#ff7a59', low: '#2e6fb0', wood: '#2e6fb0', bird: '#ff7a59', wing: '#2e6fb0', line: '#22407a', shadow: '#2e6fb0' },
      paints: { wide: { kind: 'flat' }, main: { kind: 'spray', grain: 0.9, rough: 0, bleed: 0, opacity: 0.85 }, off: { kind: 'marker', opacity: 0.6, grain: 0.3 } },
      line: { kind: 'ink', width: 2, taper: 0.2, wobble: 0.2, dry: 0.3 },
      shade: { kind: 'stipple', colour: 'shadow', strength: 1, gap: 5 },
    }, [{ d: 'M-112 38 C-102 -32 -52 -62 -2 -52 C18 -82 68 -82 80 -48 L108 -36 L78 -28 C68 18 18 68 -52 66 L-162 98 Z', fill: { colour: 'light', paint: 'off' } }]),
    look('ink and hatch', {
      paper: { colour: '#f3ead6', kind: 'smooth', grain: 0.4 },
      colours: { back: '#f3ead6', light: '#e9cf8a', low: '#c9b98e', wood: '#b89c72', bird: '#d9c7a0', wing: '#a9b3a4', line: '#26242c', shadow: '#26242c' },
      paints: { wide: { kind: 'flat' }, main: { kind: 'wash', vary: 0.5, grain: 0.3 } },
      line: { kind: 'ink', width: 2.6, taper: 0.7, wobble: 0.4, dry: 0.2 },
      shade: { kind: 'cross', colour: 'shadow', strength: 0.8, angle: -45, gap: 6 },
    }),
    look('pencil, gone over', {
      paper: { colour: '#efe9da', kind: 'cold', grain: 0.6 },
      colours: { back: '#efe9da', light: '#d8b46a', low: '#8a9a86', wood: '#8d6f5a', bird: '#b0604a', wing: '#5a6b80', line: '#2c2a30', shadow: '#3a3644' },
      paints: { wide: { kind: 'flat' }, main: { kind: 'pencil', grain: 0.4 } },
      line: { kind: 'pencil', width: 3, taper: 0.5, wobble: 0.6, dry: 0.3, again: 0.9 },
      shade: { kind: 'hatch', colour: 'shadow', strength: 0.8, angle: 60, gap: 5 },
    }),
  ],
};

/* ───────────── people: a head and shoulders of separate items, as the stage lays them ───────────── */

function person(name: string, main: Paint, o: Partial<Style> = {}, hatchy = false): Card {
  const st = style({
    paper: { colour: '#f2e9d6', kind: 'cold', grain: 0.5 },
    colours: { back: '#8fa9a0', coat: '#2b3350', scarf: '#d9a441', skin: '#d58f68', hair: '#a63a26', hat: '#7a2436', lip: '#9c3a38', line: '#23202b', blush: '#cc5f4a', shadow: '#40305a' },
    paints: { main, wide: { ...main, stroke: main.stroke ? { ...main.stroke, length: main.stroke.length * 2, width: main.stroke.width * 1.6 } : undefined }, soft: { ...main, opacity: 0.55, bleed: 0.4 } },
    line: { kind: 'ink', width: 2.4, taper: 0.6, wobble: 0.35, dry: 0.15 },
    shade: hatchy ? { kind: 'hatch', colour: 'shadow', strength: 0.8, angle: -50, gap: 6 } : { kind: 'wash', colour: 'shadow', strength: 0.8 },
    ...o,
  });
  const line = { colour: 'line', weight: 1 };
  return {
    name,
    style: st,
    light: { from: [-400, -420], colour: '#fff0d0', dark: '#40305a', strength: 0.8 },
    items: [
      { shapes: [{ d: 'M-260 -260 H260 V260 H-260 Z', fill: { colour: 'back', paint: 'wide' } }] },
      { seed: 2, shapes: [{ d: 'M-190 270 C-186 170 -130 122 -50 108 L60 104 C140 120 190 170 200 270 Z', fill: { colour: 'coat', paint: 'main', shade: 0.7 }, line }, { d: 'M-40 110 C-60 160 -70 210 -66 266 M80 108 C100 150 112 200 110 266', line }] },
      { seed: 3, shapes: [{ d: 'M-104 -60 C-150 20 -128 120 -96 176 C-60 160 -56 120 -60 80 L80 70 C78 120 92 150 128 168 C150 100 146 10 110 -60 Z', fill: { colour: 'hair', paint: 'main', shade: 0.7 }, line }] },
      { seed: 4, shapes: [{ d: 'M-34 60 L-36 122 C-6 146 30 144 54 118 L50 56 Z', fill: { colour: 'skin', paint: 'main', shade: 0.9 } }] },
      {
        seed: 5,
        shapes: [
          { d: 'M-84 -40 C-88 -140 96 -146 98 -40 C100 34 66 92 8 96 C-46 92 -82 34 -84 -40 Z', fill: { colour: 'skin', paint: 'main', shade: 0.9 }, line, inside: 'start' },
          { d: 'M-72 22 a26 18 0 1 0 52 2 a26 18 0 1 0 -52 -2 Z M46 22 a22 17 0 1 0 44 0 a22 17 0 1 0 -44 0 Z', fill: { colour: 'blush', paint: 'soft' } },
          { d: '', inside: 'end' },
          { d: 'M-52 -14 C-42 -24 -24 -24 -14 -12 C-26 -8 -42 -8 -52 -14 Z M30 -12 C40 -24 58 -24 68 -14 C58 -8 42 -8 30 -12 Z', fill: { colour: 'line', paint: 'main' } },
          { d: 'M-60 -40 C-46 -50 -28 -50 -14 -42 M30 -42 C44 -52 62 -50 74 -40', line: { colour: 'hair', weight: 1.8 } },
          { d: 'M8 -16 C4 8 -4 22 -2 30 C6 36 16 36 22 30', line },
          { d: 'M-22 58 C-6 52 6 54 12 56 C20 52 34 52 44 58 C30 70 -6 72 -22 58 Z', fill: { colour: 'lip', paint: 'main' } },
        ],
      },
      { seed: 6, shapes: [{ d: 'M-120 -44 C-128 -150 -60 -196 10 -194 C90 -192 140 -140 130 -44 C60 -70 -50 -72 -120 -44 Z', fill: { colour: 'hat', paint: 'main', shade: 0.8 }, line }, { d: 'M-126 -38 C-60 -72 70 -72 136 -40 L134 -16 C70 -46 -58 -46 -124 -12 Z', fill: { colour: 'scarf', paint: 'main', shade: 0.5 }, line }] },
      { seed: 7, shapes: [{ d: 'M-74 104 C-20 140 50 138 96 98 C110 120 104 140 86 150 C30 172 -40 168 -78 146 C-90 132 -86 114 -74 104 Z', fill: { colour: 'scarf', paint: 'main', shade: 0.8 }, line }] },
    ],
  };
}
SHEETS.people = {
  size: [520, 520],
  cols: 3,
  cards: () => [
    person('wash', { kind: 'wash', bleed: 0.12, rough: 0.25, edge: 0.5 }),
    person('gouache', { kind: 'gouache', rough: 0.2 }, { line: { kind: 'brush', width: 3.2, taper: 0.7, wobble: 0.3, dry: 0.3 } }),
    person('oil', { kind: 'oil', rough: 0.3, stroke: { length: 44, width: 10, follow: true, show: 0.9 } }, { line: { kind: 'none', width: 3, taper: 0.7, wobble: 0.3, dry: 0.3 }, paper: { colour: '#cbb58f', kind: 'canvas', grain: 0.6 } }),
    person('crayon', { kind: 'crayon', grain: 0.5 }, { line: { kind: 'crayon', width: 4.5, taper: 0.4, wobble: 0.5, dry: 0.3, again: 0.3 } }),
    person('cut paper', { kind: 'paper', grain: 0.4 }, { line: { kind: 'none', width: 3, taper: 0.7, wobble: 0.3, dry: 0.3 } }),
    person('pencil, hatched', { kind: 'pencil', grain: 0.35 }, { line: { kind: 'pencil', width: 2.6, taper: 0.5, wobble: 0.5, dry: 0.2, again: 0.7 } }, true),
    person('marker', { kind: 'marker' }, { line: { kind: 'ink', width: 3, taper: 0.2, wobble: 0.3, dry: 0.05 } }),
    person('flat + hatch', { kind: 'flat' }, { line: { kind: 'ink', width: 3, taper: 0.7, wobble: 0.3, dry: 0.1 } }, true),
    person('spray', { kind: 'spray', rough: 0.1, bleed: 0.05 }, { line: { kind: 'none', width: 3, taper: 0.2, wobble: 0.3, dry: 0.05 } }),
  ],
};

/* ───────────── lines, and the same picture at other sizes ───────────── */

SHEETS.lines = {
  size: [520, 400],
  cols: 3,
  cards: () =>
    ([
      ['ink', { width: 3, taper: 0.8, wobble: 0.3, dry: 0.1 }],
      ['ink', { width: 5, taper: 0.2, wobble: 0.8, dry: 0.6 }],
      ['brush', { width: 8, taper: 0.8, wobble: 0.3, dry: 0.5 }],
      ['pencil', { width: 3, taper: 0.5, wobble: 0.4, dry: 0.3, again: 0.8 }],
      ['crayon', { width: 7, taper: 0.3, wobble: 0.5, dry: 0.4 }],
      ['ink', { width: 2, taper: 0.5, wobble: 0.6, dry: 0, again: 1 }],
    ] as [Style['line']['kind'], Omit<Style['line'], 'kind'>][]).map(([kind, l]) => ({
      name: `${kind} ${JSON.stringify(l).replace(/["{}]/g, '')}`,
      style: style({ line: { kind, ...l } }),
      light: LIGHT,
      items: [
        {
          shapes: [
            { d: 'M-220 -20 C-200 -160 -60 -170 -40 -40 C-30 40 -190 60 -220 -20 Z', line: { colour: 'dark' } },
            { d: 'M0 -160 L90 -160 L90 -70 L0 -70 Z M20 -140 L70 -90', line: { colour: 'dark', weight: 0.8 } },
            { d: 'M130 -160 L220 -20 L120 -40 Z', line: { colour: 'red', weight: 1.4 } },
            { d: 'M-230 100 C-160 40 -120 160 -60 90 C-20 40 10 140 60 90', line: { colour: 'dark', weight: 2 } },
            { d: 'M-230 160 C-100 130 60 180 230 140', line: { colour: 'blue', weight: 1, gaps: 0.5 } },
            { d: 'M100 40 q20 -30 40 0 q20 30 40 0 q20 -30 40 0 M110 80 l100 -4 M112 96 l80 2', line: { colour: 'dark', weight: 0.5 } },
            { d: 'M0 0 C10 30 0 60 -10 80', line: { colour: 'green', weight: 5 } },
          ],
        },
      ],
    })),
};

/** a sky and a ground as big as the page gets, for time and memory */
SHEETS.page = {
  size: [3200, 1600],
  cols: 1,
  cards: () =>
    (['wash', 'gouache', 'oil', 'crayon'] as PaintKind[]).map((kind) => ({
      name: `page ${kind}`,
      style: style({ paints: { p: { kind, vary: 0.6, bleed: kind === 'wash' ? 0.4 : 0 } } }),
      light: LIGHT,
      items: [
        { shapes: [{ d: 'M-1600 -800 H1600 V300 H-1600 Z', fill: { colour: 'sky', paint: 'p', into: { colour: 'pink', angle: 90 } } }] },
        { shapes: [{ d: 'M-1600 200 C-900 60 -400 100 100 220 C600 320 1100 120 1600 180 V800 H-1600 Z', fill: { colour: 'green', paint: 'p', shade: 0.7 } }] },
      ],
    })),
};

/* ───────────── a whole frame, to judge as a picture (1600x900 page units) ───────────── */

/** the coat rail, the sea and the walker: ink outlines over wash, at the size a wide frame is */
function shore(): Card {
  const st = style({
    paper: { colour: '#f4eddc', kind: 'cold', grain: 0.55 },
    colours: { sky: '#7f9fb8', dusk: '#eab58e', sea: '#3f6a80', deep: '#1f3a4f', sand: '#d8bd8c', wet: '#94835f', coat: '#b5432f', skin: '#c98a66', hair: '#2a1e24', dog: '#3a3230', line: '#23222c', shadow: '#3a3f6b', foam: '#fbf6ea', grass: '#8c8a4e' },
    paints: {
      sky: { kind: 'wash', bleed: 0.4, vary: 0.8, grain: 0.35, edge: 0.1, rough: 0.05, stroke: { length: 400, width: 90, angle: -4, show: 0.35 } },
      wash: { kind: 'wash', vary: 0.5, grain: 0.5, edge: 0.7, rough: 0.2 },
      figure: { kind: 'wash', vary: 0.35, grain: 0.35, edge: 0.6, rough: 0.08 },
      glaze: { kind: 'wash', opacity: 0.6, vary: 0.5, edge: 0.5, rough: 0.3 },
      dry: { kind: 'wash', opacity: 0.7, rough: 0.95, vary: 0.5, grain: 0.7, edge: 0.3 },
      white: { kind: 'gouache', rough: 0.6, grain: 0.7 },
    },
    line: { kind: 'ink', width: 2.6, taper: 0.7, wobble: 0.4, dry: 0.15 },
    shade: { kind: 'wash', colour: 'shadow', strength: 0.85 },
  });
  const ink = (weight = 1) => ({ colour: 'line', weight });
  return {
    name: 'the shore',
    style: st,
    light: { from: [-700, -300], colour: '#ffe2b8', dark: '#2a2b4f', strength: 0.9 },
    items: [
      { shapes: [{ d: 'M-820 -470 H820 V60 H-820 Z', fill: { colour: 'sky', paint: 'sky', into: { colour: 'dusk', angle: 90, from: 0.35 } } }] },
      { shapes: [{ d: 'M-820 10 C-500 0 -200 16 200 6 C500 0 700 12 820 8 V210 H-820 Z', fill: { colour: 'sea', paint: 'wash', into: { colour: 'deep', angle: -90 } } }, { d: 'M-700 60 C-400 50 -100 70 300 56 L320 64 C-100 80 -400 62 -700 72 Z M-300 110 C0 98 300 116 700 100 L690 112 C300 128 0 112 -300 122 Z', fill: { colour: 'deep', paint: 'dry' } }] },
      { shapes: [{ d: 'M-820 190 C-560 150 -300 210 -40 186 C240 160 500 214 820 176 V470 H-820 Z', fill: { colour: 'sand', paint: 'wash', into: { colour: 'wet', angle: -90, from: 0.5 } } }, { d: 'M-820 196 C-560 156 -300 216 -40 192 C240 166 500 220 820 182 L820 196 C500 234 240 184 -40 208 C-300 230 -560 172 -820 214 Z', fill: { colour: 'foam', paint: 'white' } }] },
      { shapes: [{ d: 'M-60 400 C80 380 300 372 470 392 C300 416 80 420 -60 400 Z', fill: { colour: 'shadow', paint: 'glaze' } }] },
      {
        seed: 9,
        shapes: [
          // legs, boots
          { d: 'M-24 290 C-34 330 -50 360 -58 396 L-28 400 C-16 370 -4 340 6 300 Z', fill: { colour: 'deep', paint: 'figure', shade: 0.6 }, line: ink(0.8) },
          { d: 'M8 292 C22 330 40 356 46 392 L78 386 C70 350 54 320 44 286 Z', fill: { colour: 'deep', paint: 'figure', shade: 0.6 }, line: ink(0.8) },
          { d: 'M-60 388 C-80 396 -92 404 -90 412 L-26 412 L-24 394 Z M44 384 C52 396 86 396 104 404 L106 410 L42 408 Z', fill: { colour: 'hair', paint: 'figure' }, line: ink(0.8) },
          // coat, blown out behind
          { d: 'M-30 60 C-58 120 -70 220 -84 318 C-30 336 40 334 86 316 C130 300 170 280 196 250 C150 240 110 210 84 160 C76 120 66 86 44 58 C20 46 -10 48 -30 60 Z', fill: { colour: 'coat', paint: 'figure', shade: 1 }, line: ink(1.3), inside: 'start' },
          { d: 'M20 60 C36 140 30 240 44 340 L200 340 L200 60 Z', fill: { colour: 'shadow', paint: 'glaze', opacity: 0.6 } },
          { d: '', inside: 'end' },
          { d: 'M8 62 C2 140 -4 230 -2 326 M60 150 C90 200 130 236 176 250 M-40 130 C-30 150 -20 160 -8 164', line: ink(0.8) },
          // arm to the pocket
          { d: 'M-34 78 C-62 110 -76 150 -66 188 C-56 204 -36 206 -24 196 C-34 170 -30 140 -14 112 Z', fill: { colour: 'coat', paint: 'figure', shade: 0.8 }, line: ink(1) },
          // neck, scarf, head seen from the side, hair in the wind
          { d: 'M-22 58 C-10 72 28 72 40 54 L36 34 L-18 36 Z', fill: { colour: 'grass', paint: 'figure', shade: 0.6 }, line: ink(0.9) },
          { d: 'M30 48 C70 40 110 60 150 40 C140 62 100 78 60 70 Z', fill: { colour: 'grass', paint: 'figure', shade: 0.5 }, line: ink(0.9) },
          { d: 'M-28 -20 C-34 -8 -44 0 -42 6 C-38 10 -34 10 -34 14 C-36 26 -30 36 -14 38 C10 42 34 30 40 6 C44 -30 20 -52 -4 -48 C-20 -46 -28 -34 -28 -20 Z', fill: { colour: 'skin', paint: 'figure', shade: 0.8 }, line: ink(0.9) },
          { d: 'M-30 -30 C-24 -66 26 -72 46 -40 C80 -50 120 -40 150 -62 C140 -30 100 -10 62 -6 C84 4 110 4 128 -4 C110 22 70 28 40 20 C30 10 26 -6 22 -20 C6 -30 -14 -34 -30 -30 Z', fill: { colour: 'hair', paint: 'figure', shade: 0.4 }, line: ink(1) },
          { d: 'M-24 -6 C-20 -10 -14 -10 -10 -7 M-32 20 C-28 22 -24 22 -20 20', line: ink(0.8) },
        ],
      },
      {
        seed: 11,
        shapes: [
          { d: 'M-330 336 C-300 316 -250 318 -226 330 C-214 316 -206 300 -190 300 C-176 296 -160 306 -150 314 C-156 324 -170 326 -180 328 C-186 346 -196 356 -206 360 L-204 402 L-216 402 L-222 366 C-250 370 -280 368 -300 362 L-306 402 L-320 402 L-320 356 C-334 350 -350 330 -372 310 C-352 318 -340 326 -330 336 Z', fill: { colour: 'dog', paint: 'figure', shade: 0.8 }, line: ink(0.9) },
          { d: 'M-196 330 C-140 330 -100 250 -56 196', line: ink(0.6) },
        ],
      },
      { shapes: [{ d: 'M560 -250 C580 -266 596 -262 604 -250 C614 -264 632 -268 650 -256 M640 -190 C652 -202 664 -200 670 -190 C678 -200 692 -202 704 -194', line: ink(1.1) }] },
    ],
  };
}
SHEETS.frame = { size: [1600, 900], cols: 1, cards: () => [shore()] };

/* ───────────── the rest of what a shape may ask for ───────────── */

SHEETS.odds = {
  size: [520, 400],
  cols: 3,
  cards: () => {
    const kinds = { gouache: { kind: 'gouache' }, wash: { kind: 'wash' }, ink: { kind: 'ink' }, inkBrush: { kind: 'ink', stroke: { length: 200, width: 26, angle: -12, show: 1 }, grain: 0.8 }, washBrush: { kind: 'wash', stroke: { length: 200, width: 34, angle: 0, show: 0.9 } }, flat: { kind: 'flat' }, soft: { kind: 'gouache', bleed: 0.6 }, spray: { kind: 'spray' } } as Style['paints'];
    const ground = { d: 'M-250 -190 H250 V190 H-250 Z' };
    const ball = 'M-110 0 C-110 -145 110 -145 110 0 C110 145 -110 145 -110 0 Z';
    const card = (name: string, st: Partial<Style>, shapes: Shape[], more: Card['items'] = []): Card => ({ name, style: style({ paints: kinds, ...st }), light: LIGHT, items: [{ shapes }, ...more] });
    const shaded = (kind: Style['shade']['kind'], paint: string, line: Style['line']['kind'] = 'ink') =>
      card(`${kind} shade on ${paint}`, { shade: { kind, colour: 'shadow', strength: 0.9, gap: 7 }, line: { ...BASE.line, kind: line } }, [{ d: ball, fill: { colour: 'gold', paint, shade: 1 }, line: { colour: 'dark' } }]);
    return [
      card('cut and glow', {}, [
        { ...ground, fill: { colour: 'night', paint: 'gouache' } },
        { d: 'M-160 -120 H-20 V80 H-160 Z', cut: true },
        { d: 'M40 -60 C40 -140 180 -140 180 -60 C180 20 40 20 40 -60 Z', fill: { colour: 'gold', paint: 'soft' }, glow: 1 },
        { d: 'M80 -60 C80 -90 140 -90 140 -60 C140 -30 80 -30 80 -60 Z', fill: { colour: 'white', paint: 'gouache' }, glow: 1 },
      ]),
      card('ink and wash with a big brush', { line: { ...BASE.line, kind: 'none' } }, [
        { d: 'M-230 -160 H230 V-20 H-230 Z', fill: { colour: 'dark', paint: 'inkBrush' } },
        { d: 'M-230 20 H230 V170 H-230 Z', fill: { colour: 'blue', paint: 'washBrush' } },
      ]),
      card('the colour swapped', {}, [{ d: ball, fill: { colour: 'red', paint: 'gouache', shade: 0.8 }, line: { colour: 'dark' } }], [{ shapes: [{ d: 'M120 40 H230 V150 H120 Z', fill: { colour: 'red', paint: 'gouache', shade: 0.8 } }], colour: 'green' }]),
      shaded('stipple', 'flat'),
      shaded('block', 'flat'),
      shaded('cross', 'wash'),
      shaded('block', 'gouache'),
      shaded('hatch', 'gouache', 'pencil'),
      card('small things', { line: { ...BASE.line, width: 1.6 } }, Array.from({ length: 40 }, (_, i) => {
        const x = -220 + (i % 10) * 48;
        const y = -140 + Math.floor(i / 10) * 80;
        const s = 3 + (i % 10) * 2;
        return { d: `M${x} ${y - s} C${x + s} ${y - s} ${x + s} ${y + s} ${x} ${y + s} C${x - s} ${y + s} ${x - s} ${y - s} ${x} ${y - s} Z`, fill: { colour: ['red', 'blue', 'green', 'dark'][Math.floor(i / 10)], paint: ['gouache', 'wash', 'flat', 'spray'][Math.floor(i / 10)], shade: 0.6 } };
      })),
    ];
  },
};
