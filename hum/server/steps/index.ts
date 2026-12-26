import type { DirectorEnv, DirectorResult, LocalBackend } from '../director';
import { modelForTier } from '../models.js';
import { ART_STEPS } from './art.js';
import { DRAW_STEPS } from './draw.js';
import { FIGURE_STEPS } from './figure.js';
import { FEEL_STEPS } from './feel.js';
import { FOOTAGE_STEPS } from './footage.js';
import { PAINT_STEPS } from './painted.js';
import { readImages } from './images.js';
import { REDO_STEPS } from './redo.js';
import { SCENE_STEPS } from './scene.js';
import type { Step, StepTool } from './types';

const STEPS: Record<string, Step> = { ...FOOTAGE_STEPS, ...FEEL_STEPS, ...DRAW_STEPS, ...ART_STEPS, ...FIGURE_STEPS, ...REDO_STEPS, ...SCENE_STEPS, ...PAINT_STEPS };

/** an answer longer than this needs the CLI's own limit raised */
const USUAL_TOKENS = 32_000;

/** own keys only, so a mode like "constructor" isn't a step */
export const stepFor = (mode: unknown): Step | null => (typeof mode === 'string' && Object.hasOwn(STEPS, mode) ? STEPS[mode] : null);

/** what a failure is, for a job of many steps: 'busy' and 'bad' are worth one more try, the others aren't */
const kindOf = (error: string) => (error === 'cli_auth' || error === 'cli_missing' ? 'signin' : error === 'upstream_rate_limited' ? 'limit' : 'busy');

/** the API call, handed in by director.ts (it owns spend, retries and errors) */
export type ApiCall = (label: string, model: string, effort: string, system: string, tool: StepTool, content: unknown, maxTokens: number) => Promise<DirectorResult | { input: unknown }>;

/** one step, after access has been checked and before limits are (`gate`), so a bad request costs no hourly slot */
export async function runStep(mode: string, step: Step, body: Record<string, unknown>, env: DirectorEnv, local: LocalBackend | null, gate: () => Promise<DirectorResult | null>, api: ApiCall): Promise<DirectorResult> {
  const images = readImages(body.images, step.maxImages);
  if (typeof images === 'string') return { status: 400, json: { error: 'bad_request', note: images, kind: 'request' } };
  const call = await step.prepare(body, images.length);
  if (typeof call === 'string') return { status: 400, json: { error: 'bad_request', note: call, kind: 'request' } };
  const stopped = await gate();
  if (stopped) return stopped;

  const effort = env.HUM_EFFORT?.trim() || call.effort;
  const pictures = [...(call.images ?? []), ...images];
  let output: unknown;
  let saw = '';
  let usage: { written: number; read: number } | undefined;
  if (local) {
    const r = await local({
      mode,
      system: call.system,
      prompt: `${call.prompt}\n\nAnswer with the structured output: ${call.tool.description}`,
      schema: call.tool.input_schema,
      effort,
      tier: call.tier,
      ...(call.patienceMs ? { patienceMs: call.patienceMs } : {}),
      ...(call.maxTokens > USUAL_TOKENS ? { maxTokens: call.maxTokens } : {}),
      ...(call.web ? { web: call.web } : {}),
      images: pictures,
    });
    if (!r.ok) return { status: r.status, json: { error: r.error, note: r.note, kind: kindOf(r.error) } };
    output = r.output;
    saw = r.saw ?? '';
    usage = r.usage;
  } else {
    const text = `${call.prompt}\n\nCall the ${call.tool.name} tool with your answer.`;
    const content = pictures.length ? [...pictures.map((s) => ({ type: 'image', source: { type: 'base64', ...s } })), { type: 'text', text }] : text;
    const r = await api(mode, modelForTier(env, call.tier), effort, call.system, call.tool, content, call.maxTokens);
    if ('status' in r) return r;
    output = r.input;
  }
  const json = await call.finish(output, saw);
  if (!json) return { status: 502, json: { error: 'bad_output', note: 'Claude’s answer couldn’t be used.', kind: 'bad' } };
  return { status: 200, json: { ...json, ...(usage ? { usage } : {}), source: 'claude', via: local ? 'subscription' : 'api' } };
}
