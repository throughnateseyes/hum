/**
 * Whether the typefaces the shots are set in have arrived. A canvas doesn't fetch a typeface, or wait for one: a word
 * drawn too soon comes out in a stand-in, and the places that keep drawn words went on showing it (in the finished
 * video too).
 *
 *   faceIn      are they in? Whoever keeps drawn words puts this in the key, so a word set too soon is set again
 *   typeFaces   wait for them (a render does, before its first frame)
 */
const FACES = ['900 48px "Archivo Variable"', '500 48px "JetBrains Mono Variable"'];
/** a letter from each part the faces come in */
const LETTERS = 'A\u0101\u1ea1';

let all = typeof document === 'undefined' || !document.fonts;
// asked for as soon as a shot could need them (one that can't be had is not waited for again)
const asked = all ? Promise.resolve() : Promise.all(FACES.map((f) => document.fonts.load(f, LETTERS).catch(() => []))).then(() => void (all = true));

export const faceIn = (): boolean => (all ||= FACES.every((f) => document.fonts.check(f, LETTERS)));
export const typeFaces = (): Promise<void> => asked;
