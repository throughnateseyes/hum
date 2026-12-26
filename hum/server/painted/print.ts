/**
 * The full instructions of one step of "Draw this song", as text: for doing a step by hand, outside the page
 * (tools/draw-song, the draw-song skill). `body` is what the page would send (src/painted/draw.ts, make.ts).
 * Claude's answer goes through readStep, as it would on the server, and what comes out of that goes back with givenBrief, givenPitches, givenBoard, givenRough,
 * givenCast or givenSet (src/painted/make.ts), which check it like any other.
 *
 *   npx vite-node / tsx: (await printStep('paintBoard', body)).text
 */
import { PAINT_STEPS } from '../steps/painted.js';

export interface PrintedStep {
  text: string;
  /** how hard the page would have Claude think, and how much it may write */
  effort: string;
  maxTokens: number;
}

export async function printStep(mode: string, body: Record<string, unknown>, images = 0): Promise<PrintedStep> {
  const step = PAINT_STEPS[mode];
  if (!step) throw new Error(`There is no step "${mode}". There are: ${Object.keys(PAINT_STEPS).join(', ')}.`);
  const call = await step.prepare(body, images);
  if (typeof call === 'string') throw new Error(call);
  return {
    effort: call.effort,
    maxTokens: call.maxTokens,
    text: [call.system, '# The request', call.prompt, '# The form', `Answer with one JSON object for "${call.tool.name}" (${call.tool.description}), in this form:`, JSON.stringify(call.tool.input_schema, null, 1)].join('\n\n'),
  };
}

/** Claude's answer to a step, taken in the way the server would (`saw`: the pages read for it, or their addresses: sources that aren't in there are left out). Null: it can't be used */
export async function readStep(mode: string, body: Record<string, unknown>, answer: unknown, saw = '', images = 0): Promise<Record<string, unknown> | null> {
  const call = await PAINT_STEPS[mode]?.prepare(body, images);
  return !call || typeof call === 'string' ? null : call.finish(answer, saw);
}
