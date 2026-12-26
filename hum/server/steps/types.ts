/**
 * Director steps: the smaller Claude calls a longer job is made of (watching footage, planning shots,
 * drawing one object). Each is one request: the app runs them in order, so every step is short, shows
 * progress, can be retried alone, and stays inside a serverless function's time limit.
 *
 * A step only describes its call. Access, limits, spend, images and both backends (the API and the
 * claude CLI) are handled once, in runStep (server/steps/index.ts).
 */
import type { DirectorEnv } from '../director';
import type { Tier } from '../models';
import type { StepImage } from './images';

export interface StepTool {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

export interface StepCall {
  tier: Tier;
  /** low | medium | high */
  effort: string;
  /** the same text for every request, so it reads from the prompt cache */
  system: string;
  /** everything about this request (untrusted data is clipped by the step) */
  prompt: string;
  tool: StepTool;
  maxTokens: number;
  /** how long the local backend may take (ms), when the usual three minutes are too short */
  patienceMs?: number;
  /** pictures the server adds itself, before the request's own */
  images?: StepImage[];
  /** may search the web and open pages of these sites (local backend only). Nothing else on the computer is opened to it */
  web?: string[];
  /** check and clean Claude's answer; null = unusable. `saw`: what its searches and pages said, when it had the web */
  finish: (output: unknown, saw: string) => Record<string, unknown> | null | Promise<Record<string, unknown> | null>;
}

export interface Step {
  /** a permission beyond having a code (see canDraw in server/limits.ts) */
  needs?: 'draw';
  /** switched on for this server? (a step that costs more than a site may want to pay for) */
  on?: (env: DirectorEnv, local: boolean, body: Record<string, unknown>) => boolean;
  /** what to say when it isn't */
  off?: string;
  /** how many JPEGs `body.images` may hold */
  maxImages: number;
  /** build the call from the (untrusted) body; a string is what's wrong with the request */
  prepare: (body: Record<string, unknown>, images: number) => StepCall | string | Promise<StepCall | string>;
}
