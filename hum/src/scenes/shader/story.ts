/**
 * The story numbers of every shader (uStory, uRise, uPeak, uFall, uTurns in core/glsl.ts) come from the
 * same reading of the song as the 3D scenes'. That reading needs the app's store, and the store needs the
 * scenes, so core/uniforms.ts can't ask for it by itself: it is handed over here, once both are there.
 */
import { provideStory } from '../../core/uniforms';
import { Story } from '../three/story';

provideStory(() => new Story());
