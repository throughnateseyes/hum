/** Hand-made painted sets: the practice pieces the guide (server/painted/guide.ts) is written from. Look at them with painted.html. */
import type { Item, PaintedSet, Style } from '../../painted/format';
import hill from './hill';
import kitchen from './kitchen';
import square from './square';

export const PLACES: { style: Style; set: PaintedSet; cast: Record<string, Item> }[] = [kitchen, hill, square];
