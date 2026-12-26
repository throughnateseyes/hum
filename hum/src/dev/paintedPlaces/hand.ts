/** Shorthand for writing painted sets by hand. It makes plain Shape data, nothing a set couldn't say itself. */
import type { Shape } from '../../painted/format';

type Fill = NonNullable<Shape['fill']>;

/** a painted shape */
export const s = (d: string, colour: string, paint: string, fill: Partial<Fill> = {}, more: Partial<Shape> = {}): Shape => ({
  d,
  fill: { colour, paint, ...fill },
  ...more,
});

/** a drawn line, no fill */
export const l = (d: string, colour: string, weight = 1, gaps?: number): Shape => ({ d, line: gaps ? { colour, weight, gaps } : { colour, weight } });
