/**
 * The forms Claude answers "Draw this song" in. Loose on purpose: an answer that breaks its form is written
 * again from the start, which for a drawing costs minutes, and src/painted/clean.ts mends what is a little
 * off anyway. So only what can't be done without is required, and choices are told in words, not enforced.
 */
import type { StepTool } from '../steps/types';

const text = (description: string) => ({ type: 'string', description });
const num = (description: string) => ({ type: 'number', description });
const thing = (description: string) => ({ type: 'object', description });
const list = (description: string, items: Record<string, unknown> = { type: 'object' }) => ({ type: 'array', description, items });
const form = (properties: Record<string, unknown>, required: string[]) => ({ type: 'object', properties, required });

export const RESEARCH_TOOL: StepTool = {
  name: 'song_brief',
  description: 'What the song is, for the illustrators, with three starting points.',
  input_schema: form(
    {
      found: { type: 'boolean', description: 'At least one good page was really about this song or this artist.' },
      year: num('The year it came out, if a page said so.'),
      about: text('What happens and what it says, two or three sentences.'),
      said: list(
        'What the writers or the artist said about it themselves, up to eight. Empty when nothing was found.',
        form({ who: text('Who said it.'), part: text('The part of the song it is about: "first verse", "chorus", "the whole song".'), text: text('What they said, paraphrased, one or two sentences.'), url: text('The page.') }, ['who', 'part', 'text', 'url']),
      ),
      feeling: text('What is underneath by their own account, one or two sentences. Empty if they haven’t said.'),
      reading: text('What you hear underneath, one or two sentences.'),
      arc: text('How it changes from start to end, one or two sentences.'),
      look: text('The record’s world for colour, clothes, light and places, two to four sentences.'),
      motifs: list('Six to ten.', form({ thing: text('Something one can draw.'), why: text('Why it belongs to this song, one sentence.') }, ['thing', 'why'])),
      avoid: list('Five to eight things we won’t draw.', { type: 'string' }),
      facts: list('Up to ten others, each from a page you saw. Empty when nothing was found.', form({ text: text('One sentence, your own words.'), url: text('The page.') }, ['text', 'url'])),
      sources: list('The pages that were of use, best first, at most ten.', form({ title: text('Site and title.'), url: text('Its address.') }, ['title', 'url'])),
      pictures: list('Three to five subjects to look up.', form({ find: text('The subject, two to five words.'), take: text('What to take from the picture, a few words.') }, ['find', 'take'])),
      lines: list(
        'One for every line of the song that isn’t only a repeat. Empty when there are no words.',
        form(
          { line: num('Its number.'), be: text('What it could physically be in a picture: written on what, by whom, with what, and what happens to it. 12 to 30 words, none of them quoted.'), carries: num('Only for the four to eight lines that carry the song: 1 for the one everything leads to, then 2, 3 …') },
          ['line', 'be'],
        ),
      ),
      starts: list(
        'Exactly three: where it happens; what is under it; unexpected but true.',
        form(
          {
            name: text('Two to five words.'),
            from: text('The story it starts from, two or three sentences.'),
            words: text('How the song’s lines live in that world: written on what, by whom, with what, and why it must be so. One or two sentences.'),
            hand: text('The materials and how they are used, how light or dark, how people are drawn, one or two sentences.'),
          },
          ['name', 'from', 'words', 'hand'],
        ),
      ),
    },
    ['found', 'about', 'said', 'reading', 'arc', 'look', 'motifs', 'avoid', 'facts', 'sources', 'pictures', 'lines', 'starts'],
  ),
};

const STYLE_FORM = form(
  {
    name: text('What one would call it.'),
    manner: text('How this hand draws, for whoever draws the next place. Six to ten sentences.'),
    people: text('How people are drawn in it, four to eight sentences.'),
    paper: thing('{ colour, kind, grain }'),
    colours: { type: 'object', description: '8 to 14 colours: name to #rrggbb.', additionalProperties: { type: 'string' } },
    paints: { type: 'object', description: '3 to 6 paints: name to { kind, opacity, grain, rough, edge, bleed, vary, stroke }.', additionalProperties: { type: 'object' } },
    line: thing('{ kind, width, taper, wobble, dry, again }'),
    shade: thing('{ kind, colour, strength, angle, gap }'),
    boil: thing('{ rate, amount }'),
    steps: num('Pictures a second things move at, 0 for smooth.'),
    hand: thing('How this song writes: { base, manner, case, weight, wide, slant, contrast, loose, gap, paint }'),
    finish: text('Optional GLSL.'),
  },
  ['name', 'manner', 'people', 'paper', 'colours', 'paints', 'line', 'shade', 'boil', 'steps', 'hand'],
);

const SURFACES = 'Where words are written: { id, what, layer, behind, quad, tall, rows, align, colours, arrive, leave … }.';
const staged = (description: string) =>
  list(
    description,
    form(
      {
        line: num('The line’s number.'),
        set: text('The place’s id.'),
        surface: text('The surface’s id.'),
        idea: text('What it is written with, by whom, what it does there and what becomes of it. At most 25 words, none of them quoted.'),
        strong: list('The words that count, by their place in the line, the first being 0.', { type: 'number' }),
      },
      ['line', 'set', 'surface', 'idea'],
    ),
  );

const SET_PROPS = {
  id: text('Short lower-case id with dashes.'),
  name: text('What one would call the place and moment.'),
  what: text('What one sees, a sentence.'),
  changes: text('What is different by the end of the song.'),
  light: thing('{ from: [x, y], colour, dark, strength }'),
  air: thing('{ colour, amount }'),
  layers: list('Far to near.'),
  shots: list('Wide to detail. Left out when the shots were agreed already.'),
  surfaces: list('Where the words are. When they were agreed already, only { id, layer, behind, paint, moves, shadow } for each.'),
};
const SET_NEEDS = ['id', 'name', 'what', 'changes', 'light', 'air', 'layers'];

export const PITCH_TOOL: StepTool = {
  name: 'pitch',
  description: 'The idea, the style invented for this song, and its key picture.',
  input_schema: form(
    {
      name: text('What the direction is called, two to five words.'),
      idea: text('The idea of the whole video and how the words live in it, two or three sentences.'),
      style: STYLE_FORM,
      key: form({ ...SET_PROPS, shots: list('Wide to detail.'), surfaces: list(SURFACES) }, [...SET_NEEDS, 'shots', 'surfaces']),
      words: list('Which line of the song is on which of the key picture’s surfaces. Empty for a song without words.', form({ line: num('The line’s number.'), surface: text('The surface’s id.'), idea: text('Why it is there, one short sentence, nothing quoted.') }, ['line', 'surface', 'idea'])),
    },
    ['name', 'idea', 'style', 'key', 'words'],
  ),
};

export const BOARD_TOOL: StepTool = {
  name: 'board',
  description: 'The story, the places, which part of the song plays where, and the cast.',
  input_schema: form(
    {
      title: text('The video’s title, not the song’s.'),
      story: text('The story from first bar to last, five to nine sentences.'),
      sets: list(
        'Four to six places.',
        form({ id: text('Short id.'), name: text('Its name.'), brief: text('What to draw, 90 to 160 words.'), changes: text('What happens there over the song, in order.'), shares: text('What must look the same as elsewhere, by name.') }, ['id', 'name', 'brief', 'changes']),
      ),
      parts: list('One for every part of the song, in order.', form({ set: text('A place’s id.'), why: text('What this part does to the story there, one sentence.') }, ['set', 'why'])),
      words: staged('One for every numbered line of the song. Empty when there are none.'),
      cast: list('One to five.', form({ id: text('Short id.'), name: text('Its name.'), brief: text('What it looks like and how it moves, 50 to 100 words.') }, ['id', 'name', 'brief'])),
    },
    ['title', 'story', 'sets', 'parts', 'words', 'cast'],
  ),
};

export const ROUGH_TOOL: StepTool = {
  name: 'rough_cut',
  description: 'The places, blocked in: big shapes, where the words are, how it is filmed.',
  input_schema: form(
    {
      sets: list(
        'Every place (when something is to be changed: only the places that are different).',
        form(
          {
            id: text('The place’s id.'),
            light: thing('{ from: [x, y], colour, dark, strength }'),
            blocks: list('5 to 12, far to near: { id, what, z, d, colour, during }.'),
            surfaces: list(SURFACES.replace(' behind,', '')),
            shots: list('4 to 6.'),
          },
          ['id', 'light', 'blocks', 'surfaces', 'shots'],
        ),
      ),
      words: staged('Only when something is to be changed: the lines that are written somewhere else now.'),
      changed: text('Only when something is to be changed: what is different now, to the person, at most 16 words.'),
    },
    ['sets'],
  ),
};

export const CAST_TOOL: StepTool = {
  name: 'cast_member',
  description: 'The member of the cast, as one item.',
  input_schema: form({ item: thing('The item: { id, shapes, items, pivot, moves … }, its own (0,0) on the ground between its feet.') }, ['item']),
};

export const SET_TOOL: StepTool = { name: 'place', description: 'The whole place.', input_schema: form(SET_PROPS, SET_NEEDS) };

const PATCH_PROPS = {
  layers: list('Whole layers, in place of the ones with the same id, or new.'),
  items: list('Whole items inside a layer: { layer, item }.'),
  remove: list('Ids of layers or items to take out.', { type: 'string' }),
  light: thing('Only if it changes.'),
  air: thing('Only if it changes.'),
  shots: list('Only if they change and were not agreed: all of them.'),
  surfaces: list('Only to put one on another layer or behind another item: { id, layer, behind }.'),
  set: thing('The whole place again, only when mending won’t do.'),
};

export const REVIEW_TOOL: StepTool = {
  name: 'review_place',
  description: 'What you see, whether it is good, and what to change when it is not.',
  input_schema: form(
    {
      picture: text('What a stranger would say is going on, one sentence.'),
      eye: text('The big shape of dark and light, and where the eye goes, one sentence.'),
      people: text('What is wrong or right with the figures, one sentence. Empty if there are none.'),
      shots: text('Which shots work and which don’t, upright included, one sentence.'),
      faults: list('Worst first, at most four. Empty when good.', { type: 'string' }),
      best: text('"now" or "before": the better one. "now" when only one was shown.'),
      verdict: text('"good" or "revise".'),
      say: text('At most 9 words.'),
      changed: text('At most 16 words. Empty when good.'),
      patch: { type: 'object', description: 'What is different. Leave it out when good.', properties: PATCH_PROPS },
    },
    ['picture', 'eye', 'shots', 'faults', 'best', 'verdict', 'say'],
  ),
};

export const FIX_TOOL: StepTool = {
  name: 'mended',
  description: 'Only what had to change.',
  input_schema: form({ ...PATCH_PROPS, finish: text('The style’s finish again, only when the fault was in it.'), item: thing('The whole item, when you were given an item.') }, []),
};
