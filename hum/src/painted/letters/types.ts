/**
 * How the parts of "words in the picture" meet (docs/LETTERING.md). Types only.
 *
 *   hands/     a Hand → its letters as shapes                         (glyphsFor)
 *   layout.ts  a line on a surface → where each letter stands, and when it is written   (layLine)
 *   lines.ts   the song's lyrics and the board → what is written where, and until when  (writingOf)
 *   ../stage   paints the letters once and draws them inside their layer
 *   check.ts   can every line be read, in every shape of frame        (checkWords)
 *   ../shots   while a line is sung, only shots that hold its surface  (readsIn)
 */
import type { Box, Glyph, Hand, Quad, Shape, Staging, Style, Surface, XY } from '../format';

/** x' = a x + c y + e, y' = b x + d y + f (as stage/tree.ts) */
export type Mat = [number, number, number, number, number, number];

/** the letters of a hand. Capitals are 100 high, baseline at y 0, up is negative */
export interface Letters {
  hand: Hand;
  /** `look` 0..2: the same letter written another time. Null: the hand can't write it (then it is left out, never a box) */
  glyph(ch: string, look: number): Glyph | null;
  /** how far to move between two letters beyond their own widths, in the glyph's units */
  kern(a: string, b: string): number;
  space: number;
  /** how far small letters reach above and below the baseline: x-height, ascender, descender (positive numbers) */
  x: number;
  up: number;
  down: number;
  /** a letter's shapes with the colour and paint it is written in */
  shapes(g: Glyph, colour: string, paint: string): Shape[];
}
export type GlyphsFor = (hand: Hand, style: Style) => Letters;

export interface SungWord {
  text: string;
  t: number;
  end: number;
}
export interface SungLine {
  /** its place in the lyrics */
  line: number;
  t: number;
  end: number;
  words: SungWord[];
}

/** one letter on the page */
export interface Letter {
  ch: string;
  look: number;
  /** from the glyph's own space to the page */
  m: Mat;
  /** s in the song: it starts to come, and it is whole */
  from: number;
  whole: number;
  word: number;
  /** a name in style.colours */
  colour: string;
  /** 0..1, its own luck, for `loose` and for moving a little after the last */
  luck: number;
}

/** a line as it stands on its surface */
export interface LaidLine {
  line: number;
  surface: string;
  letters: Letter[];
  /** the page box the letters fill, and the height of a small letter on the page */
  box: Box;
  small: number;
  /** s: from its first letter until it has gone (Infinity: it stays) */
  from: number;
  until: number;
  /** 0 for the first line on this surface, 1 for the next: which rows it took */
  rows: [number, number];
  colour: string;
}

export interface LayInput {
  surface: Surface;
  staging: Staging;
  sung: SungLine;
  letters: Letters;
  style: Style;
  /** is the frame upright: the surface's `tall` quad is used */
  tall: boolean;
  /** rows other lines hold now, when it is written */
  taken?: [number, number][];
}

/** everything written in one set, in order */
export interface Writing {
  set: string;
  lines: LaidLine[];
}

/** what a line needs of the camera */
export interface Reads {
  line: number;
  surface: Surface;
  from: number;
  to: number;
  /** what has to be in the frame, on the page, and at which depth */
  box: Box;
  z: number;
}

export interface WordFault {
  line: number;
  set: string;
  surface: string;
  shape: 'wide' | 'tall' | 'square';
  what: 'cut off' | 'covered' | 'small' | 'faint' | 'late' | 'camera' | 'crowded' | 'nowhere' | 'letter';
  /** what was measured, and what is asked */
  has: number;
  wants: number;
  /** one plain sentence: what would mend it */
  mend: string;
}

export type { Box, Glyph, Hand, Quad, Shape, Staging, Surface, XY };
