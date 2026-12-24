/** What was seen in a clip, frame by frame: how its camera moves, and where in the picture to look (read.ts). */

/** a stretch of a clip (BLOCK seconds), or a photo */
export interface Sight {
  v: number;
  /** width / height */
  aspect: number;
  /** the second each frame starts at */
  times: Float32Array;
  /** where the picture moved to since the frame before (frame heights), and turned (radians); 0 for the first of the clip */
  x: Float32Array;
  y: Float32Array;
  turn: Float32Array;
  /** 0..255: how much of the picture agrees with that; 0 where the clip itself cuts to something else */
  sure: Uint8Array;
  /** the frames (places in `times`) a new shot of the clip begins on */
  cuts: number[];
  /** the seconds the picture was looked at */
  at: Float32Array;
  /** the grid it was looked at on, rows bottom to top, `at.length` grids after each other */
  gw: number;
  gh: number;
  /** people, their heads most, 0..255 */
  who: Uint8Array;
  /** what stands out by its colour, its sharpness and its movement, 0..255 */
  pull: Uint8Array;
  /** each cell's colour, three bytes (light, red to green, yellow to blue): one person is told from another by it */
  tint: Uint8Array;
  /** 0..1 per look: how much of the picture is people */
  people: Float32Array;
}

/** a small picture of the clip, for finding people in */
export interface Look {
  /** seconds */
  at: number;
  /** RGBA, rows top to bottom */
  rgba: Uint8ClampedArray<ArrayBuffer>;
}

/** what the stage needs of a clip or photo's looking through (read.ts keeps one for each) */
export interface SightSource {
  /** is this stretch of it known? */
  has(from: number, to: number): boolean;
  /** what was seen over a stretch (null: not all of it is read) */
  get(from: number, to: number): Sight | null;
  /** read a stretch, and settle once it is in, or can't be had */
  need(from: number, to: number, hurry?: boolean): Promise<void>;
}
