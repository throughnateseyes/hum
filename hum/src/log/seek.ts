/**
 * Going through a clip by asking a player for seconds of it, for files that can't be taken apart
 * (log.worker.ts): it sees far fewer pictures, so a long clip is read more coarsely, and a dissolve
 * inside it is missed. On the page, in small steps with breaks.
 */
import type { ClipAsset } from '../core/types';
import { FrameReader } from '../depth/frames';
import { frameOf, type Frame } from '../timing/events';
import type { ClipMotion } from '../timing/types';
import { seekCuts, smallOfLuma, type Small } from './cuts';
import { lookAt } from './look';
import { Pass, finishPass, motionFrom, pin, reachOf } from './pass';
import type { ClipLog } from './types';

/** the most steps a clip is gone through in */
const STEPS = 260;
/** the longest it may take, standing still not counted (ms): a damaged clip can keep a player waiting at every second of it */
const LONGEST = 150000;
/** the most moments put on their exact second */
const PINNED = 14;

const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

/** go through a clip; throws when it can't be opened, or was cancelled. It stands still while `busy` says so. */
export async function seekThrough(c: Pick<ClipAsset, 'url'>, busy: () => boolean, signal?: AbortSignal): Promise<{ log: ClipLog; motion: ClipMotion }> {
  const r = new FrameReader(signal, true);
  try {
    await r.open(c.url);
    const { duration, shrinker } = r;
    const step = Math.max(0.1, duration / STEPS);
    const n = Math.max(4, Math.floor(duration / step));
    const every = Math.max(1, Math.round(0.2 / step)) * step;
    const p = new Pass(duration, step, every);
    const smalls: Small[] = [];
    let until = performance.now() + LONGEST;
    const take = async (t: number): Promise<{ f: Frame; s: Small }> => {
      while (busy()) {
        await new Promise((r2) => setTimeout(r2, 300));
        until += 300;
      }
      if (performance.now() > until) throw new Error('it takes too long to read');
      const at = await r.at(t);
      const luma = shrinker.luma();
      const got = { f: frameOf(luma, shrinker.width, shrinker.height, at), s: smallOfLuma(luma, shrinker.width, shrinker.height, at) };
      await breathe();
      return got;
    };
    // a picture every `step` seconds, each held against the one `step` before (a long clip is stepped
    // through, but what is compared is never more than a seventh of a second apart)
    let prev: Frame | null = null;
    for (let i = 0; i < n; i++) {
      const t0 = i * step;
      let a = prev;
      if (!a || step > 0.14) {
        const g = await take(t0 + 0.004);
        a = g.f;
        smalls.push(g.s);
      }
      if (i % Math.round(every / step) === 0) {
        const l = shrinker.fineLuma();
        p.look(lookAt(l.luma, l.width, l.height), t0);
      }
      const b = await take(Math.min(duration - 0.03, t0 + Math.min(step, 0.12) + 0.004));
      p.pair(a, b.f);
      smalls.push(b.s);
      p.small(b.s);
      prev = b.f;
    }
    const inOrder = smalls.sort((x, y) => x.t - y.t).filter((s, i, all) => !i || s.t > all[i - 1].t + 0.004);
    const done = finishPass(p, await seekCuts(inOrder, async (t) => (await take(t)).s, duration));
    const gaps: number[] = [];
    const reach = reachOf(step);
    const pinned = done.events.filter((e) => e.kind !== 'cut').sort((x, y) => y.strength - x.strength).slice(0, PINNED);
    for (const e of pinned) {
      // finely, every thirtieth, held against a tenth before
      const fine: Frame[] = [];
      for (let t = Math.max(0, e.at - reach); t <= Math.min(duration - 0.03, e.at + reach); t += 1 / 30) {
        const { f } = await take(t + 0.004);
        const last = fine[fine.length - 1];
        if (last && f.t <= last.t + 0.004) continue;
        if (last) gaps.push(f.t - last.t);
        fine.push(f);
      }
      const at = e.at;
      pin(e, fine.filter((f) => !done.log.cuts.some((k) => (at < k.in ? f.t >= k.out - 0.001 : f.t < k.in - 0.001))));
    }
    gaps.sort((x, y) => x - y);
    const gap = gaps[gaps.length >> 1] ?? 1 / 30;
    return { log: done.log, motion: motionFrom(done, p, Math.round(1 / Math.max(1 / 60, gap))) };
  } finally {
    r.close();
  }
}
