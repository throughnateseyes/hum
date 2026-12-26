/** Everything a job works with, loaded once a song is drawn: the painter and its checks (engine.ts), the rough cut, and the words' part of the checks. */
import { engine, type Engine } from './engine';

type Clean = Pick<typeof import('./clean'), 'cleanBrief' | 'cleanPitch' | 'cleanBoard' | 'cleanItem' | 'cleanSet' | 'cleanWorld' | 'Faults'>;
export type Tools = Omit<Engine, keyof Clean> & Clean & Pick<typeof import('./cleanWords'), 'cleanRough' | 'cleanStagings' | 'plainHand'> & Pick<typeof import('./rough'), 'agreed' | 'onStage' | 'outlineOf'>;

export async function tools(): Promise<Tools> {
  const [E, clean, words, rough] = await Promise.all([engine(), import('./clean'), import('./cleanWords'), import('./rough')]);
  return { ...E, ...clean, cleanRough: words.cleanRough, cleanStagings: words.cleanStagings, plainHand: words.plainHand, agreed: rough.agreed, onStage: rough.onStage, outlineOf: rough.outlineOf };
}
