/** Everything that isn't a letter or a figure, and what is put together from letters: written with each hand's own pen */
import type { Bones, Table } from './bones';

/** `x` small letters' height, `up` a tall one's, `r` half a dot, `mid` where a dash runs */
export function points(o: { x: number; up: number; r: number; mid: number; high: number; stem: number }): Table {
  const { x, up, r, mid, high, stem } = o;
  // two dots or commas side by side stand clear of each other
  const two = Math.round(r * 2 + 4 + stem * 0.15);
  const dash = (n: number): Bones => [n, `0,${mid}! - ${n},${mid}`.replace('!', '')];
  return {
    '.': [0, `o0,${r}`],
    ',': [0, `,0,${r}`],
    '…': [30 + r * 5, `o0,${r} | o${15 + r * 2.5},${r} | o${30 + r * 5},${r}`],
    ':': [0, `o0,${high - r} | o0,${r}`],
    ';': [0, `o0,${high - r} | ,0,${r}`],
    '’': [0, `,0,${100 - r}`],
    '”': [two, `,0,${100 - r} | ,${two},${100 - r}`],
    '"': [two, `*1>0.6 0,100 - 0,70 | *1>0.6 ${two},100 - ${two},70`],
    '!': [0, `*1.08>0.62 0,100 - 0,${Math.round(r * 2 + 11)} | o0,${r}`],
    '-': dash(24),
    '–': dash(44),
    '—': dash(74),
    '(': [20, `*0.8 20,${up + 4}@-128 0,${(up - 20) / 2}v 20,-20@-52`],
    ')': [20, `*0.8 0,${up + 4}@-52 20,${(up - 20) / 2}v 0,-20@-128`],
    '/': [36, `*0.85 36,${up} - 0,-8`],
    // the long letters of other alphabets, for any hand that has none of its own
    ß: [44, `0,${up - 26}! - 0,0 | 0,${up - 27}^! 19,${up}> 36,${up - 21}v 23,${Math.round(x * 0.86)}@-140/@-34 44,${Math.round(x * 0.32)}v 28,0< ${Math.round(16 + stem * 0.35)},3@160!`, '3'],
    Æ: [80, '*0.85 40,100 - 0,0 | 41,100 - 41,0 | 14,30! - 41,30! | 41,100! - 78,100 | 41,52! - 70,52 | 41,0! - 80,0', '3'],
    Œ: [80, '41,100<! 0,50v 41,0>! | 41,100 - 41,0 | 41,100! - 78,100 | 41,52! - 70,52 | 41,0! - 80,0', '3'],
  };
}

/** marks over and under letters, round x 0; the ones above stand on y 0 */
export const marks = (r: number): Record<string, { bones: string; under?: boolean }> => ({
  '\u0300': { bones: '*1>0.6 -10,22 - 5,1' },
  '\u0301': { bones: '*1>0.6 10,22 - -5,1' },
  '\u0302': { bones: '*0.75 -14,1 - 0,18 - 14,1' },
  '\u0303': { bones: '*0.75 -17,4@66 -8,15> 7,6> 17,16@66' },
  '\u0304': { bones: '*0.75 -14,9 - 14,9' },
  '\u0307': { bones: `o0,${r + 3}` },
  '\u0308': { bones: `o${-(r + 4)},${r + 3} | o${r + 4},${r + 3}` },
  '\u030a': { bones: '*0.6 1,23<! -10,12v 0,1>! | *0.6 0,23>! 10,12v 0,1<!' },
  '\u030c': { bones: '*0.75 -14,18 - 0,1 - 14,18' },
  '\u0327': { bones: '*0.65 1,3! - -1,-7/@8 10,-14v 0,-23< -9,-20', under: true },
});
