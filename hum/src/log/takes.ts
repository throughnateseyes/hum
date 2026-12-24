/**
 * A clip's log from what was measured in it: its takes, and how good each second and each take is.
 *
 *   makeLog     what a pass over the clip saw (Seen) → the log that is kept
 *   photoLog    the same for a photo
 *
 * What counts against a picture is what an editor would throw it out for: nothing in it is sharp, the
 * camera is knocked about, there is nothing to see, or something out of focus stands right in front of the
 * lens. Being dark, bright, flat or strongly coloured isn't: only a picture so dark or so burnt out that
 * nothing can be made out in it loses for that. Pure.
 */
import type { Step } from '../timing/events';
import { blocksOf } from './blocks';
import { heldOf, packSmall, type Cut, type Small } from './cuts';
import { MX, MY, type Look } from './look';
import type { ClipLog, LoggedTake, PhotoLog } from './types';

/** raised when logging changes: clips are then logged again */
export const LOG_VERSION = 2;

/** what a pass over a clip collects */
export interface Seen {
  duration: number;
  /** the picture measured every `every` seconds */
  every: number;
  looks: (Look & { t: number })[];
  /** how the camera went, step by step (timing/events.ts) */
  steps: Step[];
  /** tiny pictures, a couple a second */
  smalls: Small[];
  cuts: Cut[];
  /** the second the clip first shows something */
  opens: number;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** 0 up to a, 1 from b on, eased between */
const ease = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const r2 = (x: number) => Math.round(x * 100) / 100;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** a take longer than this is logged in stretches of about LONG seconds, SHORT at the least */
const STRETCH_OVER = 24;
const LONG = 12;
const SHORT = 6;
/** most stretches one take is logged in */
const MOST = 24;
/** anything shorter than this between two cuts isn't a take */
const GLIMPSE = 0.2;
/** the length of footage a take is judged on (s) */
const JUDGED = 2;
/** tiny pictures kept of one clip, and of one take */
const PRINTS = 60;

/** how good a picture is by itself, and what is wrong with it */
function judge(l: Look) {
  const sharp = l.full ? ease(0.4, 0.72, l.sharp) : 0;
  const full = ease(0.015, 0.1, l.full);
  const dark = 1 - ease(0.05, 0.15, l.high);
  const burnt = ease(0.45, 0.85, l.burnt);
  return { sharp, full, dark, burnt, good: (0.12 + 0.88 * sharp) * (0.85 + 0.15 * ease(0.6, 0.92, l.sharp)) * (0.1 + 0.9 * full) * (1 - 0.9 * dark) * (1 - 0.7 * burnt) };
}

export function photoLog(l: Look, print: Small): PhotoLog {
  const j = judge(l);
  const flaws = [j.sharp < 0.6 ? 'soft' : '', j.dark > 0.5 ? 'too dark to make out' : '', j.burnt > 0.5 ? 'burnt out' : '', j.full < 0.5 ? 'nearly empty' : ''].filter(Boolean);
  return { v: LOG_VERSION, kind: 'photo', good: r2(j.good), bright: r2(l.mean), flaws, print: packSmall(print) };
}

/** how much the camera jerks about at each step: how far each movement is from what its neighbours lead to, 0..1 */
function shakes(steps: Step[]): number[] {
  const off = steps.map((s, i) => {
    const a = steps[i - 1];
    const b = steps[i + 1];
    if (!a || !b || a.torn > 0.4 || s.torn > 0.4 || b.torn > 0.4) return 0;
    return Math.hypot(s.camX - (a.camX + b.camX) / 2, s.camY - (a.camY + b.camY) / 2);
  });
  const r = Math.max(1, Math.round(0.5 / Math.max(0.05, (steps[1]?.t ?? 0.1) - (steps[0]?.t ?? 0))));
  return off.map((_, i) => {
    let s = 0;
    let n = 0;
    for (let k = Math.max(0, i - r); k <= Math.min(off.length - 1, i + r); k++) {
      s += off[k] ** 2;
      n++;
    }
    return clamp01(Math.sqrt(s / n) / 0.55);
  });
}

/** how much of what is usually sharp here is gone from each picture (0..1): something is in front of it */
function covers(looks: Look[], every: number): number[] {
  const r = Math.max(2, Math.round(2.5 / every));
  const cells = MX * MY;
  return looks.map((l, i) => {
    const lo = Math.max(0, i - r);
    const hi = Math.min(looks.length - 1, i + r);
    let usual = 0;
    let gone = 0;
    const xs: number[] = [];
    for (let c = 0; c < cells; c++) {
      xs.length = 0;
      for (let k = lo; k <= hi; k++) xs.push(looks[k].map[c]);
      xs.sort((a, b) => a - b);
      const mid = xs[xs.length >> 1];
      if (mid < 110) continue;
      usual++;
      if (l.map[c] < mid * 0.55) gone++;
    }
    return usual > cells * 0.15 ? gone / usual : 0;
  });
}

/** the clip's shots: what lies between its cuts */
function shotsOf(s: Seen): { from: number; to: number; runsOn?: true }[] {
  const end = Math.max(0.1, s.duration - 0.02);
  const out: { from: number; to: number; runsOn?: true }[] = [];
  let from = s.opens;
  for (const c of [...s.cuts, { out: end, in: end }]) {
    if (c.out - from >= GLIMPSE || (!out.length && c.in >= end)) out.push({ from, to: c.out });
    from = Math.max(from, c.in);
  }
  return out.flatMap((t) => (t.to - t.from > STRETCH_OVER ? stretches(t, s.smalls) : [t]));
}

/** a long shot in stretches, parted where its picture changes most */
function stretches(t: { from: number; to: number }, smalls: Small[]) {
  const len = t.to - t.from;
  const want = Math.max(LONG, len / MOST);
  const least = Math.max(SHORT, want / 2);
  const inside = smalls.filter((x) => x.t >= t.from && x.t <= t.to);
  const near = (at: number) => inside.reduce((b, x) => (Math.abs(x.t - at) < Math.abs(b.t - at) ? x : b), inside[0]);
  const change = inside.filter((x) => x.t > t.from + least && x.t < t.to - least).map((x) => ({ t: x.t, by: 1 - heldOf(near(x.t - 1.5), near(x.t + 1.5)) }));
  const marks = [t.from, t.to];
  // the longest stretch is parted first, at its biggest change that leaves room either side
  for (let n = 0; n < MOST * 2; n++) {
    marks.sort((a, b) => a - b);
    let k = 0;
    for (let i = 1; i < marks.length - 1; i++) if (marks[i + 1] - marks[i] > marks[k + 1] - marks[k]) k = i;
    const [a, b] = [marks[k], marks[k + 1]];
    if (b - a <= want * 1.7) break;
    const c = change.filter((x) => x.t - a >= least && b - x.t >= least).sort((x, y) => y.by - x.by || x.t - y.t)[0];
    marks.push(c ? c.t : (a + b) / 2);
  }
  marks.sort((a, b) => a - b);
  return marks.slice(0, -1).map((from, i) => ({ from, to: marks[i + 1], ...(i ? { runsOn: true as const } : {}) }));
}

export function makeLog(s: Seen): ClipLog {
  const { looks, every } = s;
  const n = looks.length;
  const shake = shakes(s.steps);
  // the steps nearest to each look
  const span = (s.steps[1]?.t ?? 0.1) - (s.steps[0]?.t ?? 0) || 0.1;
  const stepAt = (t: number) => Math.max(0, Math.min(s.steps.length - 1, Math.floor(t / span)));
  const marks = looks.map(judge);
  const good: number[] = [];
  const shook = looks.map((l) => shake[stepAt(l.t)] ?? 0);
  const covered: number[] = new Array(n).fill(0);
  const shots = shotsOf(s);
  const within = (a: number, b: number) => {
    const out: number[] = [];
    for (let i = 0; i < n; i++) if (looks[i].t >= a - 1e-3 && looks[i].t < b) out.push(i);
    if (!out.length) out.push(Math.max(0, Math.min(n - 1, Math.round(a / every))));
    return out;
  };
  // (over a whole shot, not its stretches: what is usual in it is what it looks like either side)
  const blocked: [number, number][] = [];
  shots.forEach((t, k) => {
    if (t.runsOn) return;
    let e = k;
    while (shots[e + 1]?.runsOn) e++;
    const to = shots[e].to;
    blocked.push(...blocksOf(within(t.from, to).map((i) => looks[i]), every, t.from, to));
  });
  for (const t of shots) {
    const ix = within(t.from, t.to);
    covers(ix.map((i) => looks[i]), every).forEach((c, k) => (covered[ix[k]] = c));
  }
  for (let i = 0; i < n; i++) good.push(marks[i].good * (1 - 0.55 * ease(0.35, 0.95, shook[i])) * (1 - 0.75 * ease(0.3, 0.62, covered[i])));

  const takes = shots.map(({ from, to, runsOn }): LoggedTake => {
    const ix = within(from, to);
    const len = to - from;
    const w = Math.max(1, Math.min(ix.length, Math.round(JUDGED / every)));
    let top = -1;
    let k0 = 0;
    for (let k = 0; k + w <= ix.length; k++) {
      let m = 0;
      for (let q = k; q < k + w; q++) m += good[ix[q]];
      if (m > top + 1e-6) {
        top = m;
        k0 = k;
      }
    }
    const judged = top / w;
    // from there, as far either way as it stays nearly as good
    let a = k0;
    let b = k0 + w - 1;
    while (a > 0 && good[ix[a - 1]] > judged * 0.8) a--;
    while (b < ix.length - 1 && good[ix[b + 1]] > judged * 0.8) b++;
    const sharpest = ix.reduce((m, i) => (good[i] + looks[i].sharp * 0.5 > good[m] + looks[m].sharp * 0.5 ? i : m), ix[0]);
    const share = (is: (i: number) => boolean) => ix.filter(is).length / ix.length;
    const flaws = [
      share((i) => marks[i].dark > 0.5) > 0.6 ? 'too dark to make out' : '',
      share((i) => marks[i].burnt > 0.5) > 0.6 ? 'burnt out' : '',
      share((i) => marks[i].full < 0.5) > 0.6 ? 'nearly empty' : '',
      share((i) => marks[i].full >= 0.5 && marks[i].sharp < 0.6) > 0.6 ? 'soft' : '',
      share((i) => shook[i] > 0.6) > 0.6 ? 'shaky' : '',
      share((i) => marks[i].sharp > 0.5 && covered[i] > 0.45) > 0.3 ? 'something passes right in front of the lens' : '',
    ].filter(Boolean);
    const st = s.steps.filter((x) => x.t >= from && x.t < to && x.torn < 0.4);
    const mean = (xs: number[]) => (xs.length ? xs.reduce((p, x) => p + x, 0) / xs.length : 0);
    return {
      from: r3(from),
      to: r3(to),
      good: r2(judged * (0.5 + 0.5 * ease(0.25, 1.2, len))),
      best: [r2(Math.max(from, looks[ix[a]].t - (a ? 0 : every))), r2(Math.min(to, looks[ix[b]].t + every / 2))],
      sharpest: r2(Math.max(from, Math.min(to - 0.02, looks[sharpest].t))),
      bright: r2(mean(ix.map((i) => looks[i].mean))),
      move: r2(mean(st.map((x) => clamp01(x.act * 0.75 + Math.hypot(x.camX, x.camY) * 0.35 + Math.abs(x.push) * 0.3)))),
      shake: r2(mean(ix.map((i) => shook[i]))),
      flaws,
      ...(runsOn ? { runsOn } : {}),
    };
  });

  const each = Math.max(1, Math.min(4, Math.floor(PRINTS / takes.length)));
  const prints: ClipLog['prints'] = [];
  const lookAtSecond = (t: number) => {
    let i = Math.max(0, Math.min(n - 1, Math.round(t / every)));
    while (i > 0 && looks[i].t > t) i--;
    return i;
  };
  takes.forEach((t, k) => {
    if (prints.length >= PRINTS || !s.smalls.length) return;
    const inside = s.smalls.filter((x) => x.t >= t.from && x.t < t.to);
    const m = Math.min(each, inside.length);
    for (let q = 0; q < m; q++) {
      const part = inside.slice(Math.floor((q * inside.length) / m), Math.floor(((q + 1) * inside.length) / m));
      prints.push({ take: k, y: packSmall(part.reduce((b, x) => (good[lookAtSecond(x.t)] > good[lookAtSecond(b.t)] + 0.02 ? x : b), part[part.length >> 1])) });
    }
  });
  // (one entry every `every` seconds, whatever the clip's own pictures were spaced at)
  const even: number[] = [];
  for (let t = 0, i = 0; t < s.duration - 0.02; t = even.length * every) {
    while (i < n - 1 && looks[i + 1].t <= t + every / 2) i++;
    even.push(i);
  }
  const total = takes.reduce((p, t) => p + (t.to - t.from), 0) || 1;
  const over = (get: (t: LoggedTake) => number) => takes.reduce((p, t) => p + get(t) * (t.to - t.from), 0) / total;
  return {
    v: LOG_VERSION,
    kind: 'clip',
    duration: s.duration,
    cuts: s.cuts.map((c) => ({ ...c, out: r3(c.out), in: r3(c.in) })),
    takes,
    step: every,
    good: even.map((i) => r2(good[i])),
    sharp: even.map((i) => r2(looks[i].sharp)),
    bright: r2(over((t) => t.bright)),
    shake: r2(over((t) => t.shake)),
    ...(blocked.length ? { blocked: blocked.map(([a, b]): [number, number] => [r2(a), r2(b)]) } : {}),
    prints,
  };
}

/** a file as a whole: mostly its best take, the rest a little */
export function goodOf(log: ClipLog | PhotoLog): number {
  if (log.kind === 'photo') return log.good;
  const total = log.takes.reduce((p, t) => p + (t.to - t.from), 0) || 1;
  const mean = log.takes.reduce((p, t) => p + t.good * (t.to - t.from), 0) / total;
  return r2(0.6 * Math.max(0, ...log.takes.map((t) => t.good)) + 0.4 * mean);
}
