import type { Item, PaintedSet, Style, XY, Box } from '../../painted/format';
import { crayonStyle, profile, snowChild } from './crayon';
import { coatWalker, dancer, dog, embrace, gouacheStyle } from './gouache';
import { inkStyle, leaning, threeQuarter, windWalker } from './ink';
import { atTable, bird, cat, holding, paperStyle } from './paper';

export { hillWalker, lateSitter } from './visitors';

/**
 * People and animals drawn by hand to learn what survives being drawn blind (server/painted/people.ts is
 * what came of it). Look at them with painted.html?set=/src/dev/paintedPeople/index.ts&export=sheets&n=0.
 */
interface Sheet {
  style: Style;
  set: PaintedSet;
  cast: Record<string, Item>;
}

const sheet = (style: Style, id: string, name: string, light: PaintedSet['light'], hold: Box, ...items: Item[]): Sheet => ({
  style,
  cast: {},
  set: {
    id,
    name,
    what: name,
    changes: '',
    light,
    air: { colour: light.colour, amount: 0 },
    layers: [{ id: 'main', kind: 'drawn', z: 0, items }],
    shots: [{ id: 'whole', size: 2, serves: {}, from: { hold }, to: { hold } }],
  },
});
const at = (item: Item, x: number, y: number, size = 1): Item => ({ id: item.id + '-at', at: [x, y], size, items: [item] });
const light = (from: XY, colour: string, dark: string) => ({ from, colour, dark, strength: 0.5 });

const inkLight = light([-900, -700], 'cream', 'deep');
const lamp = light([900, -800], 'cream', 'pine');
const snowLight = light([900, -800], 'snow', 'blue');
const paperLight = light([-900, -900], 'chalk', 'night');

export const wind = sheet(inkStyle, 'wind', 'Into the wind', inkLight, [-300, -360, 600, 720], at(windWalker, 0, 320));
export const lean = sheet(inkStyle, 'lean', 'On the wall', inkLight, [-300, -360, 600, 720], at(leaning, 0, 240, 1.4));
export const face = sheet(inkStyle, 'face', 'Listening', inkLight, [-400, -400, 800, 800], at(threeQuarter, 0, 300));
export const dance = sheet(gouacheStyle, 'dance', 'Dancing', lamp, [-340, -380, 680, 760], at(dancer, 20, 330));
export const walk = sheet(gouacheStyle, 'walk', 'Walking the dog', lamp, [-420, -340, 900, 680], at(coatWalker, -120, 290), at(dog, 220, 290));
export const hug = sheet(gouacheStyle, 'hug', 'Holding on', lamp, [-340, -340, 680, 680], at(embrace, 0, 290));
export const nose = sheet(crayonStyle, 'nose', 'Profile', snowLight, [-480, -420, 960, 840], at(profile, 100, 330));
export const child = sheet(crayonStyle, 'child', 'Running', snowLight, [-340, -360, 680, 720], at(snowChild, 0, 280, 1.5));
export const table = sheet(paperStyle, 'table', 'At the table', paperLight, [-460, -340, 940, 660], at(atTable, 0, 200), at(cat, 320, 186));
export const hands = sheet(paperStyle, 'hands', 'Hand in hand', paperLight, [-340, -340, 680, 600], at(holding, 0, 130));
export const flight = sheet(paperStyle, 'flight', 'A bird', paperLight, [-380, -320, 760, 640], at(bird, 0, 40, 1.6));

export const sheets: Sheet[] = [wind, lean, face, dance, walk, hug, nose, child, table, hands, flight];
