/**
 * Choosing seconds of a clip by its log. Pure.
 */
import type { ClipLog, LoggedTake } from './types';

type Span = Pick<LoggedTake, 'from' | 'to' | 'good'> & { runsOn?: true };

/** the take a second lies in (in a cut or a fade: the one that comes after it) */
export function takeAt<T extends Span>(takes: T[], t: number): T | undefined {
  return takes.find((x) => t < x.to - 0.02) ?? takes[takes.length - 1];
}

/** shots without a cut in them: the stretches of one long shot joined again */
function whole(takes: Span[]): { from: number; to: number; good: number }[] {
  const out: { from: number; to: number; good: number }[] = [];
  for (const t of takes) {
    const last = out[out.length - 1];
    if (t.runsOn && last) {
      last.to = t.to;
      last.good = Math.max(last.good, t.good);
    } else out.push({ from: t.from, to: t.to, good: t.good });
  }
  return out;
}

/** a hair inside a cut, so a player that lands a frame early still shows the right shot */
const HAIR = 0.02;

/**
 * Where to start in a clip so that `need` seconds from there stay inside one of its shots, as near to `from`
 * as can be: `from` itself when that already holds, else the same shot begun earlier, else the nearest
 * shot long enough. Null when no shot is.
 */
export function stayIn(takes: Span[], from: number, need: number): number | null {
  const all = whole(takes);
  const fits = (t: { from: number; to: number }) => t.to - t.from >= need + HAIR * 2;
  const into = (t: { from: number; to: number }) => Math.max(t.from + (t.from > 0.05 ? HAIR : 0), Math.min(from, t.to - HAIR - need));
  const mine = all.find((t) => from < t.to - Math.min(0.3, (t.to - t.from) / 3));
  if (mine && fits(mine)) return into(mine);
  let best: number | null = null;
  for (const t of all) {
    if (!fits(t)) continue;
    const at = into(t);
    if (best === null || Math.abs(at - from) < Math.abs(best - from)) best = at;
  }
  return best;
}

/** something may pass in front of the lens for this long (s) inside a shot: it can hide a cut, and it looks alive */
const BRIEF = 0.5;
/** but not in the first of these seconds of a shot that opens the video or lands on a drop */
const FIRST = 0.8;
/** and its last corner is let out of the frame before a shot begins (s) */
const AFTER = 0.15;
/** what is about to block the view is at the edge of the frame this long before (s) */
const BEFORE = 0.2;

/** the seconds of a stretch in which the view is blocked, passers-by too brief to matter left out. `opens`: the shot opens the video, or lands */
export function hiddenIn(blocked: [number, number][] | undefined, from: number, need: number, opens = false): number {
  let s = 0;
  for (const [a, b] of blocked ?? []) {
    const brief = b - a < BRIEF;
    if (brief && !opens) continue;
    const over = Math.min(b, from + (brief ? Math.min(need, FIRST) : need)) - Math.max(brief ? a : a - BEFORE, from);
    if (over > 0.03) s += over;
  }
  return s;
}

/**
 * stayIn, and with nothing in front of the lens where the clip has such a stretch that is long enough: the
 * nearest one to `from`. Where it has none, the one that is blocked the least.
 */
export function stayClear(takes: Span[], blocked: [number, number][] | undefined, from: number, need: number, opens = false): number | null {
  const near = stayIn(takes, from, need);
  if (near === null || !hiddenIn(blocked, near, need, opens)) return near;
  let best = near;
  let least = hiddenIn(blocked, near, need, opens);
  for (const t of whole(takes)) {
    const first = t.from + (t.from > 0.05 ? HAIR : 0);
    const last = t.to - HAIR - need;
    if (last < first) continue;
    // the nearest clear start is always right after something has passed, or so that the shot ends right before
    for (const at of [first, last, ...blocked!.flatMap(([a, b]) => [b + AFTER, b + HAIR, a - BEFORE - need, a - HAIR - need, a - HAIR - FIRST])]) {
      if (at < first || at > last) continue;
      const s = hiddenIn(blocked, at, need, opens);
      if (s < least - 0.02 || (s < least + 0.02 && Math.abs(at - from) < Math.abs(best - from) - 0.14)) {
        best = at;
        least = Math.min(s, least);
      }
    }
  }
  return best;
}

/** the stretches of a shot of a clip with nothing in front of the lens, those shorter than `least` left out */
export function clearParts(blocked: [number, number][] | undefined, from: number, to: number, least: number): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  let at = from;
  for (const [a, b] of [...(blocked ?? []).filter(([a, b]) => b > from && a < to && (b - a >= BRIEF || a <= from)), [to, to]]) {
    const end = a < to ? a - BEFORE : to;
    if (end - at >= least) out.push({ from: at, to: end });
    at = Math.max(at, b + AFTER - 0.05);
  }
  return out;
}

/** the best second to look at between two, by the clip's log: good, sharp, and near the middle when nothing tells them apart */
export function bestSeconds(log: ClipLog, from: number, to: number): number {
  const mid = (from + to) / 2;
  const half = Math.max(0.05, (to - from) / 2);
  let at = mid;
  let top = -1;
  for (let i = 0; i < log.good.length; i++) {
    const t = i * log.step;
    if (t < from || t >= to) continue;
    const s = log.good[i] + 0.35 * log.sharp[i] - 0.12 * (Math.abs(t - mid) / half);
    if (s > top) {
      top = s;
      at = t;
    }
  }
  return at;
}
