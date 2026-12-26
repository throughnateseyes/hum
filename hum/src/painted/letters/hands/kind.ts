/** What one of the seven hands is made of: its letters, its pen and its ways */
import type { Hand } from '../../format';
import type { Heights, Table } from './bones';
import type { Pen } from './pen';

export interface HandKind extends Heights {
  table: Table;
  /** thickness of a downstroke at weight 0, a half and 1, in hundredths of a capital */
  stems: [number, number, number];
  /** its pen, for that thickness. `luck` is -1..1, another for each letter and look */
  pen: (stem: number, contrast: number, luck: (i: number) => number) => Omit<Pen, 'stem' | 'shake' | 'shakeBy'> & { shakeBy: number };
  round: number;
  over: number;
  /** brush and chisel ends reach the line with their edge; a round pen stops on it */
  reach: boolean;
  /** how far a point strays from one look to the next, page units */
  stray: number;
  /** how a hand of this kind is usually set (everything but its paint) */
  usual: Omit<Hand, 'paint' | 'glyphs' | 'base'>;
}

/** from a to b as t goes 0..1, through m half way */
export const between = ([a, m, b]: [number, number, number], t: number): number => (t < 0.5 ? a + (m - a) * t * 2 : m + (b - m) * (t * 2 - 1));
/** the angle from level, 0..90: 0 a stroke that runs across, 90 one that runs down */
export const steep = (deg: number): number => {
  const a = Math.abs(((deg % 180) + 180) % 180);
  return a > 90 ? 180 - a : a;
};
