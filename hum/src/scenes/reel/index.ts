import type { SceneDef } from '../../core/types';
import { beam } from './beam';
import { square } from './square';

/** places the person's clips and photos are shown in: screens over a wet square, a projector in a dark room */
export const scenes: SceneDef[] = [square, beam];
