/**
 * A song's painted world: everything Claude makes for one song when the person presses "Draw this song".
 *
 * It is DATA, never code: shapes, colours, numbers and names from the lists below (plus GLSL text that goes
 * only to the GLSL compiler). Claude writes it, clean.ts makes it safe, paint/ turns shapes into painted
 * pictures once, stage/ puts them in depth, moves them with the song and films them.
 *
 *   SongBrief   what the song is about, looked up and read        (step paintResearch)
 *   Pitch       a direction: an idea, a style invented for this song, one key picture  (paintPitch)
 *   Board       which places the video needs and which part of the song each plays in  (paintBoard)
 *   PaintedSet  one place, drawn                                   (paintSet, paintReview)
 *   PaintedWorld  all of it, saved with the song
 *
 * THE PAGE. Every set is drawn on one page, as seen by a camera standing in its usual spot: x to the right,
 * y DOWN, (0,0) the middle, 1000 units = the height of the frame at zoom 1. So at zoom 1 a wide frame (16:9)
 * shows x -889..889, a square one -500..500, a tall one (9:16) -281..281, all y -500..500.
 * The page is bigger than any frame so the camera can travel: paint out to x -1600..1600, y -800..800.
 * A layer's `z` never changes how it is drawn, only how it slides and grows as the camera moves: 0 is the
 * main plane, above 0 is farther (1 = twice as far, 6 = hills, 40 = sky), below 0 is nearer (-0.5 = half way
 * to the camera).
 */

export type Hex = string;
export type XY = [number, number];
/** x, y (top left), width, height, on the page */
export type Box = [number, number, number, number];

/* ───────────────────────── the brief ───────────────────────── */

export interface SongBrief {
  title: string;
  artist: string;
  year?: number;
  /** what the song is about, in plain words: two or three sentences */
  about: string;
  /** what is underneath it */
  feeling: string;
  /** how the feeling moves from the start to the end */
  arc: string;
  /** what the artist (or the record) looks and dresses like, its era, its world: for colour, clothes, light and places only */
  look: string;
  /** concrete things, places, weather, hours that belong to this song, and why */
  motifs: { thing: string; why: string }[];
  /** what everyone would draw, and we won't */
  avoid: string[];
  /** facts it rests on, each with the page it is from */
  facts: { text: string; url?: string }[];
  sources: { title: string; url: string }[];
  /** pictures looked at for reference. They are never shown in the video, and no real person is drawn */
  refs: { title: string; page: string; credit?: string; what: string }[];
  /** false: nothing could be looked up (an unreleased song, no network); it was read from the words and the sound */
  researched: boolean;
}

/* ───────────────────────── the style ───────────────────────── */

export const PAINT_KINDS = ['wash', 'gouache', 'oil', 'ink', 'pencil', 'crayon', 'marker', 'paper', 'spray', 'flat'] as const;
export type PaintKind = (typeof PAINT_KINDS)[number];

/** one way of laying colour down */
export interface Paint {
  kind: PaintKind;
  /** 0..1 */
  opacity?: number;
  /** 0..1: how much the paper or the pigment shows through */
  grain?: number;
  /** 0..1: how ragged the edge is */
  rough?: number;
  /** 0..1: pigment gathered at the edge (wash), or a ridge of paint (oil, gouache) */
  edge?: number;
  /** 0..1: how far it bleeds past its shape */
  bleed?: number;
  /** 0..1: how much its colour drifts within one shape */
  vary?: number;
  /** visible brush strokes: length and width in page units, the way they run (degrees, or along the shape), 0..1 how clearly they show */
  stroke?: { length: number; width: number; angle?: number; follow?: boolean; show: number };
}

/** the drawn line */
export interface LineStyle {
  kind: 'ink' | 'pencil' | 'crayon' | 'brush' | 'none';
  /** page units at weight 1 */
  width: number;
  /** 0..1 */
  taper: number;
  /** 0..1: how unsteady the hand is */
  wobble: number;
  /** 0..1: how broken and dry the line is */
  dry: number;
  /** gone over more than once: 0..1 */
  again?: number;
}

/** a style made up for one song. Not picked from a list: the kinds are only the materials it is mixed from */
export interface Style {
  /** what one would call it, a few words */
  name: string;
  /** how this hand draws, for whoever draws the sets: how people are built, how much is left out, how light is shown */
  manner: string;
  /** how people are drawn in it: proportions, heads, faces (dots? no features? a profile?), hands, clothes */
  people: string;
  paper: { colour: Hex; kind: 'smooth' | 'cold' | 'rough' | 'canvas' | 'newsprint' | 'card'; grain: number };
  /** the song's own colours by name: 6 to 16. Everything is painted from these */
  colours: Record<string, Hex>;
  /** the ways colour is laid down, by name: 2 to 8 */
  paints: Record<string, Paint>;
  line: LineStyle;
  /** how a shape turns from the light */
  shade: { kind: 'none' | 'wash' | 'hatch' | 'cross' | 'stipple' | 'block'; colour: string; strength: number; angle?: number; gap?: number };
  /** drawn again and again, like cel animation: pictures a second (0: still) and how much each differs, 0..1 */
  boil: { rate: number; amount: number };
  /** pictures a second things MOVE at (12 = "on twos"; 0 = every frame). The camera always moves smoothly */
  steps: number;
  /**
   * What makes it this song's alone: GLSL for the finished picture, `vec3 finish(vec3 col, vec2 page, vec2 uv)`
   * and helpers. Optional. Same header and library as scenes (scenes/shader/guide.ts) plus paper(vec2 page) 0..1.
   */
  finish?: string;
  /** how this song writes: the words in the picture are made with it (docs/LETTERING.md) */
  hand?: Hand;
}

/* ───────────────────────── the words ───────────────────────── */

/** the letters Hum knows how to write, stroke by stroke (letters/hands): where a song's own hand starts from */
export const HANDS = ['signpainter', 'block', 'schoolbook', 'brush', 'poster', 'wedge', 'scrawl'] as const;
export type HandId = (typeof HANDS)[number];

/** one letter. Its space: the baseline is y 0, up is negative, a capital is 100 high, it starts at x 0. Shapes in the order they are written */
export interface Glyph {
  /** how far the pen moves on, in the same units */
  wide: number;
  shapes: Shape[];
}

/** a way of writing made for one song */
export interface Hand {
  base: HandId;
  /** a few words: "house paint, a two-inch brush, in a hurry" */
  manner: string;
  case: 'caps' | 'small' | 'as-is';
  /** 0..1 thin to fat */
  weight: number;
  /** 0.6 narrow .. 1.5 wide */
  wide: number;
  /** degrees, forward is positive */
  slant: number;
  /** 0..1: thick against thin strokes */
  contrast: number;
  /** 0..1: how unevenly it stands: size, turn and baseline of each letter */
  loose: number;
  /** space between letters, in capitals' heights (0.12 is usual) */
  gap: number;
  /** a name in style.paints: what it is written with */
  paint: string;
  /** letters drawn for this song alone, in place of the base's */
  glyphs?: Record<string, Glyph>;
}

/** four corners on the page as one reads: top left, top right, bottom right, bottom left. Not square to us = seen in perspective */
export type Quad = [XY, XY, XY, XY];

export const ARRIVE = ['written', 'grow', 'drop', 'light', 'soak', 'cut'] as const;
export const LEAVE = ['stays', 'fade', 'washed', 'blown', 'covered', 'cut'] as const;

/** somewhere in a place where words can really be: a wall, a shadow, a sheet on the line, steam, wet sand */
export interface Surface {
  id: string;
  /** the surface it was made from, when a line was given a part of one (letters/mend.ts): what follows that one follows this too */
  of?: string;
  /** what it is in the picture, and what the words are on it: "whitewash, painted on with her brush" */
  what: string;
  /** the layer the words belong to: they slide, soften and get the air of its depth */
  layer: string;
  /** an item of that layer: the words go in just before it, so it stands in front of them. Not given: on top of the layer */
  behind?: string;
  quad: Quad;
  /** another quad for an upright frame */
  tall?: Quad;
  /** the words run along this path instead of in rows (page units); the quad still says how much room there is */
  along?: string;
  rows: number;
  align: 'left' | 'middle' | 'right';
  /** names in style.colours: the first that reads against what is under it is used */
  colours: string[];
  paint?: string;
  opacity?: number;
  /** how a word comes as it is sung, and what becomes of a line afterwards */
  arrive: (typeof ARRIVE)[number];
  leave: (typeof LEAVE)[number];
  /** 0..1: how much of a word is there before it is sung (a pencil line to be painted over) */
  before?: number;
  /** every letter moves with these, each a little after the last */
  moves?: Move[];
  /** 0..1: the words give light */
  glow?: number;
  /** the words' own shadow: which way and how far (page units), and its colour */
  shadow?: { by: XY; colour: string; opacity: number };
}

/** one line of the song and where it is in the video. Never its text: `print` tells it again if the lines are ever cut differently */
export interface Staging {
  line: number;
  print: string;
  set: string;
  surface: string;
  /** why it is there, and what it does to the picture (in our words) */
  idea: string;
  /** 0.4..1: how much of the surface it takes */
  size?: number;
  /** words that count, by their place in the line: bigger, or in the surface's second colour */
  strong?: number[];
}

/* ───────────────────────── what the song does ───────────────────────── */

/**
 * What a movement or a change listens to. Everything is worked out from the song time alone, so a scrub, a
 * loop and an export agree.
 *   passing: wind (-1..1), gust, beat (1 on the beat, falling), bar, kick, snare, hat, bass, level, sway (-1..1 over a bar),
 *            step (-1..1 over TWO beats, eased: +1 on one beat, -1 on the next, for feet, hips and anything that goes left and right in time)
 *   the part: intensity, tension, release
 *   lasting (never go back): story, rise, peak, fall, turns (0..1 of all strong drops), chorus (0..1 of the choruses begun)
 *   the shot: shot (0..1 through this shot), here (0..1 through this part of the song)
 *   turning by itself: clock (seconds; with `every`, a sine -1..1 of that many seconds)
 *   the words: word (1 as a word is sung, falling), line (0..1 through the line being sung)
 */
export const SIGNALS = [
  'wind', 'gust', 'beat', 'bar', 'kick', 'snare', 'hat', 'bass', 'level', 'sway', 'step',
  'intensity', 'tension', 'release',
  'story', 'rise', 'peak', 'fall', 'turns', 'chorus',
  'shot', 'here', 'clock', 'word', 'line',
] as const;
export type SignalId = (typeof SIGNALS)[number];

export interface Signal {
  of: SignalId;
  /** the stretch of it that counts, mapped to 0..1 (default: its whole range as it is) */
  from?: number;
  to?: number;
  /** clock: seconds for one turn */
  every?: number;
  /** 0..1 of a turn LATER, for everything that comes round (wind, sway, step, clock, beat, bar): a shin a quarter behind its thigh, the back arm a half behind the front one */
  phase?: number;
  ease?: 'line' | 'soft' | 'in' | 'out' | 'spring';
}

export const MOVES = ['x', 'y', 'turn', 'size', 'wide', 'high', 'lean', 'fade', 'light', 'drawn', 'along'] as const;
/**
 *   x, y     slides by `by` page units          turn   degrees about its pivot
 *   size, wide, high   times (1 + by)           lean   shears by `by` (0.2 = a good lean), bottom stays put
 *   fade     opacity goes from 1 to 1 + by (by -1: gone; start with `faint` for the other way round)
 *   light    glows by `by`                       drawn  0 bare paper .. 1 finished: it is painted on screen, in the order its shapes are listed
 *   along    travels its `path`, 0..1 (on a `clock` with `every` it goes round and round instead of back and forth)
 */
export type MoveId = (typeof MOVES)[number];
export interface Move {
  do: MoveId;
  by: number;
  on: Signal;
}

/* ───────────────────────── drawing ───────────────────────── */

/** one shape. Paths are SVG path data (M L H V C S Q T A Z, absolute or relative) in the item's own space */
export interface Shape {
  d: string;
  fill?: {
    /** a name in style.colours */
    colour: string;
    /** a name in style.paints */
    paint: string;
    /** runs into another colour across the shape: which, and which way (degrees, 90 = down) */
    into?: { colour: string; angle: number; from?: number; to?: number };
    /** 0..1: how strongly the side away from the light is shaded */
    shade?: number;
    opacity?: number;
  };
  line?: { colour: string; weight?: number; /** only part of it is drawn: the hand lifts */ gaps?: number };
  /** keeps the shapes after it inside this one, up to the next `inside: 'end'` */
  inside?: 'start' | 'end';
  /** cut out of everything before it in this item */
  cut?: boolean;
  /** it gives light: 0..1 (windows, lamps, the moon) */
  glow?: number;
}

/** a thing: shapes, and things that move with it. A person is an item whose arms, head and hair are items */
export interface Item {
  id: string;
  /** where its own (0,0) stands on the page, or in its parent */
  at?: XY;
  size?: number;
  turn?: number;
  flip?: boolean;
  /** what it turns, grows and leans about, in its own space (default 0,0): a shoulder, a stem's foot */
  pivot?: XY;
  shapes?: Shape[];
  items?: Item[];
  /** the path `along` follows, in its parent's space */
  path?: string;
  moves?: Move[];
  /** it is only there while this is over a half (it comes and goes with its `enter`) */
  when?: Signal;
  enter?: 'fade' | 'drawn' | 'grow' | 'cut';
  /** opacity it starts from, 0..1 */
  faint?: number;
  /**
   * it follows the words being written on that surface (a brush, a hand, a lamp, a bird): `tip` is the point of it, in its own space,
   * that goes to the letter being written. touch: it is carried there, turning about its pivot and, if it has a `joint` (the id of an
   * item in it, a forearm), bending there; as far as it can reach. point: it only turns to it.
   * carry: the whole item goes there (something with no arm to it); if an arm in it
   * `touch`es the same surface, the figure walks along it instead, stands while the arm reaches, and `tip` is where they like to hold the pen. Between lines it goes back to rest
   */
  follows?: { surface: string; tip: XY; how: 'touch' | 'point' | 'carry'; joint?: string };
  /** drawn many times: scattered in a box, along a path, or in rows; each a little different, all moving a little apart */
  many?: {
    n: number;
    in?: Box;
    /** the box is an oval, thinning toward its rim (foliage, a flock, a crowd) */
    round?: boolean;
    along?: string;
    /** along: how far off the path they stray, page units */
    spread?: number;
    /** how much sizes and turns differ, 0..1 and degrees */
    size?: number;
    turn?: number;
    /** nearer the bottom of the box is bigger, by this much (0.6: the top ones are 40% as big) */
    deep?: number;
    /** colours dealt out in place of the first shape's */
    colours?: string[];
    seed?: number;
  };
}

/* ───────────────────────── layers ───────────────────────── */

interface LayerBase {
  id: string;
  z: number;
  /** out of focus, 0..1 (things very near or far) */
  soft?: number;
  /** how much of the air's colour is over it, 0..1 (default: from z) */
  air?: number;
  moves?: Move[];
  when?: Signal;
}
export type Layer =
  | (LayerBase & { kind: 'drawn'; items: Item[] })
  /** GLSL for sky, water, cloud, fire, ground: `vec4 layer(vec2 page, vec2 uv)` and helpers (rgb, alpha). Colours come as c_<name> */
  | (LayerBase & { kind: 'shader'; code: string })
  /** what is behind it and above `y`, upside down below it, in ripples (water, wet street, ice) */
  | (LayerBase & { kind: 'mirror'; y: number; in?: string; ripple: number; tint: string; amount: number })
  /** an item falling, rising or drifting past in depth: snow, rain, petals, sparks, dust, birds */
  | (LayerBase & { kind: 'air'; item: Item; n: number; go: 'fall' | 'rise' | 'drift' | 'swirl'; speed: number; near: number; far: number; amount?: Signal })
  /** light laid over what is behind: a pool, a beam, a glow */
  | (LayerBase & { kind: 'light'; at: XY; to?: XY; radius: number; colour: string; strength: number });

/* ───────────────────────── camera ───────────────────────── */

/** a moment id of src/moments, by how well the shot suits it: 1 now and then .. 3 made for it */
export type ShotServes = Record<string, number>;

/** where the camera is: the box it must hold, whatever shape the frame is. The stage finds the zoom that holds it */
export interface Framing {
  hold: Box;
  /** where in the frame the middle of the box sits, 0..1 across and down (default 0.5, 0.5) */
  sit?: XY;
  /** degrees */
  tilt?: number;
  /** steps into the picture: 0 stands still, 1 = as far as the main plane is away. What is near slides past.
   *  With the same box in `from` and `to` the subject keeps its size and the background shrinks (a dolly zoom): to walk in, make the `to` box smaller too */
  into?: number;
}
export interface CameraShot {
  id: string;
  /** 1 the widest .. 5 a detail */
  size: 1 | 2 | 3 | 4 | 5;
  serves: ShotServes;
  from: Framing;
  to: Framing;
  /** another box for an upright frame, when holding the same one would leave the subject small */
  tall?: { from: Framing; to: Framing };
  move?: 'even' | 'creep' | 'settle';
  /** the stretch of the song this shot is about, as shares of it: the camera takes it at no other time */
  during?: XY;
}

export interface PaintedSet {
  id: string;
  /** "The kitchen at 2 a.m." */
  name: string;
  /** what one sees, a sentence */
  what: string;
  /** what is different by the end of the song */
  changes: string;
  light: { from: XY; colour: string; dark: string; strength: number };
  /** the colour of distance, and how thick */
  air: { colour: string; amount: number };
  /** far to near */
  layers: Layer[];
  /** 4 to 8 */
  shots: CameraShot[];
  /** where words can be in it */
  surfaces?: Surface[];
}

/* ───────────────────────── the plan of the video ───────────────────────── */

export interface Pitch {
  id: string;
  name: string;
  /** the idea of the whole video, one or two sentences */
  idea: string;
  style: Style;
  /** its key picture */
  key: PaintedSet;
}

/** one place the video needs, before it is drawn */
export interface SetBrief {
  id: string;
  name: string;
  /** what to draw: place, hour, weather, what is near, middle and far, who is there and what they do, the one detail that is this song's */
  brief: string;
  /** what lasts and changes over the song */
  changes: string;
  /** what comes back from another set (the same coat, the same tree), so it is drawn alike */
  shares?: string;
}
export interface Board {
  title: string;
  /** the story told, start to end */
  story: string;
  sets: SetBrief[];
  /** for each part of the song (analysis.sections, in order): which set, and why there */
  parts: { set: string; why: string }[];
  /** people and things drawn once and used in several sets: kept identical */
  cast: { id: string; name: string; brief: string }[];
  /** every line of the song, and where it is written */
  words?: Staging[];
}

/** one big shape of a place before it is drawn: enough to see whether the picture, the words and the camera work */
export interface Block {
  id: string;
  /** "her, standing", "the wall" */
  what: string;
  z: number;
  /** the outline, on the page: a few points, no detail */
  d: string;
  /** a name in style.colours */
  colour: string;
  /** which part of the song it is there for, as shares of it (default: always) */
  during?: XY;
}
/** a place blocked in: its big shapes, where the words go and how it is filmed. The drawing keeps the last two */
export interface RoughSet {
  id: string;
  light: PaintedSet['light'];
  blocks: Block[];
  surfaces: Surface[];
  shots: CameraShot[];
}

export interface PaintedWorld {
  v: 1;
  id: string;
  /** the song it was made for (track name), and its length in seconds */
  song: string;
  duration: number;
  /** where each section of the song began when it was drawn (s), so the parts still fit if the song is ever heard a little differently */
  starts?: number[];
  made: string;
  brief: SongBrief;
  pitch: Omit<Pitch, 'key'>;
  board: Board;
  /** drawn once, by cast id */
  cast: Record<string, Item>;
  sets: PaintedSet[];
  /** every place, blocked in: what plays until a place is drawn (free to change, cheap to make) */
  rough?: RoughSet[];
}

/** an item whose id starts with "cast:" and has no shapes stands for that member of the cast (its moves and place are its own) */
export const CAST = 'cast:';

export const LIMITS = {
  sets: 8,
  layers: 16,
  /** items in a set, those inside others included */
  items: 260,
  /** shapes in one set */
  shapes: 1400,
  /** characters of path in one set */
  path: 160_000,
  many: 400,
  air: 600,
  glsl: 8000,
  depth: 6,
  /** moves of one item */
  moves: 32,
} as const;
