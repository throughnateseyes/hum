/** the picture of a drawn place, for wherever its look is shown small (the timeline). Undefined: not one, or none yet */
import { isPainted, setIn } from '../../painted/looks';
import { usePainting } from './seam';
import { picture } from './words';

export function usePlaceStill(): (lookId: string | undefined) => string | undefined {
  const sets = usePainting((s) => s.sets);
  return (id) => (isPainted(id) ? picture(sets.find((s) => s.id === setIn(id))?.still) : undefined);
}
