/**
 * One question to Claude about a drawing (server/steps/painted.ts), and what comes of it when it fails.
 *
 * A step may take minutes. It is asked a second time by itself only when that can help (the server was
 * busy, the answer couldn't be used); a limit reached or nobody signed in stops the whole job, with
 * everything that is done kept. What each question took is told to whoever keeps count (`listen`).
 */
import { requestStep } from '../director/client';
import type { Spent } from './cleanWords';

export type PaintMode = 'paintResearch' | 'paintPitch' | 'paintBoard' | 'paintRough' | 'paintCast' | 'paintSet' | 'paintReview' | 'paintFix';

/** this step failed: another may still work */
export class StepFailed extends Error {}
/** nothing can be drawn now: the job stops, and can be taken up later */
export class CannotDraw extends Error {}

const MINUTES: Record<PaintMode, number> = { paintResearch: 6, paintBoard: 8, paintRough: 8, paintCast: 8, paintPitch: 15, paintSet: 15, paintReview: 12, paintFix: 8 };

/** minutes each step takes as a rule, measured on a whole song (docs/PAINTED.md); the ones that ask for less now are worked out from what they write */
export const USUAL: Record<PaintMode, number> = { paintResearch: 2, paintBoard: 2, paintRough: 2.5, paintCast: 3.5, paintPitch: 6.5, paintSet: 8, paintReview: 2, paintFix: 1.5 };

/** canned answers for working on the screens: `?paintfake=1`, never in a built Hum */
export const FAKE = import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).get('paintfake') === '1';

/* ───────── what it takes ───────── */

export interface Cost {
  mode: PaintMode;
  ms: number;
  /** tokens, thinking included */
  written: number;
  read: number;
  /** worked out from the time it took: the server didn't say */
  about: boolean;
}
/** tokens a second, as the logs of a whole song have it (100 to 120) */
const SPEED = 115;
const whole = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);

/** `usage` in the step's answer, when the server gives it: { written, read } in tokens */
function costOf(mode: PaintMode, json: Record<string, unknown> | null, ms: number): Cost {
  const u = (json?.usage && typeof json.usage === 'object' ? json.usage : {}) as Record<string, unknown>;
  const written = whole(u.written);
  // (while it looks things up it mostly waits for the web)
  return { mode, ms, read: whole(u.read), ...(written ? { written, about: false } : { written: Math.round((ms / 1000) * SPEED * (mode === 'paintResearch' ? 0.6 : 1)), about: true }) };
}

export function addCost(to: Spent | undefined, c: Cost): Spent {
  const s = to ?? { ms: 0, written: 0, read: 0, asks: 0, by: {} };
  const was = s.by[c.mode] ?? { n: 0, ms: 0, written: 0 };
  return {
    ms: s.ms + c.ms,
    written: s.written + c.written,
    read: s.read + c.read,
    asks: s.asks + 1,
    ...(s.about || c.about ? { about: true } : {}),
    by: { ...s.by, [c.mode]: { n: was.n + 1, ms: was.ms + c.ms, written: was.written + c.written } },
  };
}

/** `read` makes the answer safe; null: it can't be used, and is asked for once more. `cost` hears what every try took */
export async function askStep<T>(mode: PaintMode, body: Record<string, unknown>, signal: AbortSignal, read: (json: Record<string, unknown>) => T | null, cost: (c: Cost) => void): Promise<T> {
  let why = '';
  for (let go = 0; go < 2; go++) {
    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    const late = AbortSignal.timeout(MINUTES[mode] * 60_000);
    const either = AbortSignal.any([signal, late]);
    const began = performance.now();
    const took = (json: Record<string, unknown> | null) => cost(costOf(mode, json, Math.round(performance.now() - began)));
    let r: Awaited<ReturnType<typeof requestStep>>;
    try {
      r = import.meta.env.DEV && FAKE ? await (await import('../dev/paintedFake')).answer(mode, body, either) : await requestStep(mode, body, { signal: either });
    } catch (e) {
      // (stopped or too late: it was at work all the same)
      took(null);
      if (signal.aborted || !late.aborted) throw e;
      r = { ok: false, reason: 'Claude took too long.', kind: 'busy' };
    }
    if (r.ok) {
      took(r.json);
      const out = read(r.json);
      if (out !== null) return out;
      why = 'Claude’s answer couldn’t be used.';
      continue;
    }
    why = r.reason;
    if (r.closed || r.kind === 'signin' || r.kind === 'limit') throw new CannotDraw(why);
    if (r.kind === 'request') break;
    if (r.kind === 'away' && go) throw new CannotDraw(why);
  }
  throw new StepFailed(why);
}
