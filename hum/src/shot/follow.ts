/**
 * Where the camera points through a shot: on the subject, the way a good operator keeps it in the frame. It
 * rests while the subject stays about where it is, eases after it when it walks off, and never runs about:
 * a shot has one subject and mostly one move, if any.
 *
 * It works from what was seen in the clip (src/sight): first which part of the picture is worth being on,
 * moment by moment (going somewhere else costs, so it only does for something clearly better); then the
 * smoothest path that keeps that near the middle, made of rests, even moves and soft starts and ends (the
 * least speed, change of speed and change of that, each counted plainly rather than squared, which is what
 * makes it rest). Pure.
 */
import type { Sight } from '../sight/types';

export interface Hint {
  /** where the subject is said to be, 0..1 from the bottom left */
  x: number;
  y: number;
  /** 0: nobody said; 1: whoever watched the clip said so */
  sure: number;
}

export interface Path {
  /** the clip's seconds, evenly spaced */
  from: number;
  step: number;
  x: Float32Array;
  y: Float32Array;
  /** 0..1: how sure it is that there is something to be on */
  sure: number;
}

/** seconds between two points of the path */
const STEP = 0.2;

const clamp = (x: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, x)));

/** the place on the path at a second of the clip (a smooth curve through its points) */
export function pathAt(p: Path, t: number): { x: number; y: number } {
  const n = p.x.length;
  const s = clamp((t - p.from) / p.step, 0, n - 1);
  const i = Math.min(n - 2, Math.floor(s));
  if (n < 2) return { x: p.x[0], y: p.y[0] };
  const k = s - i;
  const of = (v: Float32Array) => {
    const a = v[Math.max(0, i - 1)];
    const b = v[i];
    const c = v[i + 1];
    const d = v[Math.min(n - 1, i + 2)];
    // (an even B-spline: its speed never jumps, which a camera's must not)
    const u = 1 - k;
    return (u * u * u * a + (3 * k * k * k - 6 * k * k + 4) * b + (3 * u * u * u - 6 * u * u + 4) * c + k * k * k * d) / 6;
  };
  return { x: of(p.x), y: of(p.y) };
}

/** the smoothest path near `want` (see above). `hold`: how surely each point is wanted; `give`: how far off is as good as on */
function smoothest(want: Float32Array, hold: Float32Array, give: number, calm: number): Float32Array {
  const n = want.length;
  let mean = 0;
  let weight = 1e-6;
  for (let i = 0; i < n; i++) {
    mean += want[i] * (hold[i] + 1e-4);
    weight += hold[i] + 1e-4;
  }
  mean /= weight;
  const x = new Float64Array(n).fill(mean);
  if (n < 2) return Float32Array.from(x);
  // each round solves a plain least-squares whose weights make it count as the sum of plain sizes
  const dt = STEP;
  const K = [calm * 1.0, calm * 0.55, calm * 0.3];
  const D = [[-1, 1], [1, -2, 1], [-1, 3, -3, 1]];
  const scale = [1 / dt, 1 / dt ** 2, 1 / dt ** 3];
  const EPS = [0.004, 0.01, 0.03];
  const B = 4;
  for (let round = 0; round < 30; round++) {
    // a banded system: a[i][k] is row i, column i + k
    const a = new Float64Array(n * B);
    const r = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const off = x[i] - want[i];
      const over = Math.abs(off) - give;
      // inside the give nothing pulls; past it, to the nearer edge of it
      const w = (hold[i] * (over > 0 ? 1 : 0.02)) / Math.max(0.03, Math.abs(over));
      const to = over > 0 ? want[i] + Math.sign(off) * give : x[i] * 0.5 + want[i] * 0.5;
      a[i * B] += w + 1e-6;
      r[i] += w * to + 1e-6 * mean;
    }
    D.forEach((d, k) => {
      for (let i = 0; i + d.length <= n; i++) {
        let v = 0;
        for (let j = 0; j < d.length; j++) v += d[j] * x[i + j];
        v *= scale[k];
        const w = (K[k] * scale[k] ** 2 * dt) / Math.max(EPS[k], Math.abs(v));
        for (let p = 0; p < d.length; p++) for (let q = p; q < d.length; q++) a[(i + p) * B + q - p] += w * d[p] * d[q];
      }
    });
    // Cholesky, in place
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < B && i + k < n; k++) {
        let s = a[i * B + k];
        for (let m = Math.max(0, i + k - B + 1); m < i; m++) s -= a[m * B + i - m] * a[m * B + i + k - m];
        a[i * B + k] = k === 0 ? Math.sqrt(Math.max(1e-12, s)) : s / a[i * B];
      }
    }
    for (let i = 0; i < n; i++) {
      let s = r[i];
      for (let m = Math.max(0, i - B + 1); m < i; m++) s -= a[m * B + i - m] * r[m];
      r[i] = s / a[i * B];
    }
    for (let i = n - 1; i >= 0; i--) {
      let s = r[i];
      for (let k = 1; k < B && i + k < n; k++) s -= a[i * B + k] * r[i + k];
      r[i] = s / a[i * B];
    }
    let most = 0;
    for (let i = 0; i < n; i++) {
      most = Math.max(most, Math.abs(r[i] - x[i]));
      x[i] = r[i];
    }
    if (most < 1e-4) break;
  }
  return Float32Array.from(x);
}

/** how much a cell d windows from the middle of the frame counts: all of it near the middle, little at the edge, nothing outside */
const inFrame = (d: number) => {
  const a = Math.abs(d);
  return a > 0.5 ? 0 : a < 0.22 ? 1 : 1 - (0.85 * (a - 0.22)) / 0.28;
};

/**
 * The best line of places along one side of the picture. `lines`: per moment, how much there is to see at
 * each of `n` places; `size`: the window's share of that side. Going a window's width costs as much as `far`
 * of a moment's picture, going fast much more.
 */
function bestLine(lines: Float32Array[], n: number, size: number, from: number | null): Int16Array {
  const S = 33;
  const T = lines.length;
  const place = (s: number) => s / (S - 1);
  // (a moment with hardly anything to see has little say: the frame stays with whoever just walked too far off to be made out)
  const all = lines.map((l) => l.reduce((v, x) => v + x, 0));
  const usual = (0.4 * all.reduce((v, x) => v + x, 0)) / T;
  const score = lines.map((l, t) => {
    const sum = Math.max(all[t], usual) + 1e-6;
    return Float32Array.from({ length: S }, (_, s) => {
      let v = 0;
      // (past the picture's edge the window can't go: a place there is the edge's)
      const c = clamp(place(s), Math.min(0.5, size / 2), Math.max(0.5, 1 - size / 2));
      for (let i = 0; i < n; i++) v += l[i] * inFrame(((i + 0.5) / n - c) / size);
      // (some of it always in the frame is better than all of it now and nothing then)
      const share = v / sum;
      return (1.3 * share) / (share + 0.3);
    });
  });
  // (the places are too far apart for a slow walk from one moment to the next: it is let go two moments' way at once)
  const GO = 2;
  const go = Float32Array.from({ length: S }, (_, d) => {
    const w = place(d) / size;
    return 0.9 * w + 0.7 * (w / (0.32 * STEP * GO)) ** 2 * STEP;
  });
  const cost = Array.from({ length: T }, () => new Float32Array(S));
  const back = Array.from({ length: T }, () => new Int16Array(S));
  for (let s = 0; s < S; s++) cost[0][s] = score[0][s] - (from === null ? 0 : Math.abs(place(s) - from) * 0.4);
  for (let t = 1; t < T; t++)
    for (let s = 0; s < S; s++) {
      let best = -1e9;
      let at = s;
      for (let q = 0; q < S; q++) {
        const v = cost[t - 1][q] - go[Math.abs(q - s)];
        if (v > best + 1e-7 || (Math.abs(v - best) <= 1e-7 && Math.abs(q - s) < Math.abs(at - s))) {
          best = v;
          at = q;
        }
      }
      cost[t][s] = best + score[t][s];
      back[t][s] = at;
    }
  let s = 0;
  for (let q = 1; q < S; q++) if (cost[T - 1][q] > cost[T - 1][s]) s = q;
  const out = new Int16Array(T);
  for (let t = T - 1; t >= 0; t--) {
    out[t] = s;
    if (t) s = back[t][s];
  }
  return out;
}

/** the middle of what there is to see round a place, and how much of it that is */
function middleOf(l: Float32Array, n: number, about: number, size: number): { at: number; share: number } {
  let c = about;
  let share = 0;
  // (settling on it in a few steps: what is half out of the window at first may belong to it)
  for (let k = 0; k < 4; k++) {
    let sum = 0;
    let w = 0;
    let all = 1e-6;
    for (let i = 0; i < n; i++) {
      const p = (i + 0.5) / n;
      const v = l[i] * inFrame((p - c) / size);
      all += l[i];
      sum += v * p;
      w += v;
    }
    if (w < 1e-6) break;
    c = c * 0.3 + (sum / w) * 0.7;
    share = w / all;
  }
  return { at: c, share };
}

const kept = new WeakMap<Sight, Float32Array>();
/**
 * Who in a clip counts, 0..1 per look and cell: the people in it, but hardly those whose heads just stick up
 * from the bottom of the picture. They stand between the camera and what it was pointed at.
 */
function peopleOf(s: Sight): Float32Array {
  const had = kept.get(s);
  if (had) return had;
  const { gw, gh } = s;
  const cells = gw * gh;
  const out = Float32Array.from(s.who, (v) => v / 255);
  for (let i = 0; i < s.at.length; i++) {
    const tops = new Float32Array(gw);
    for (let x = 0; x < gw; x++) {
      // (a dark coat is hard to see as part of anybody: a gap of a few cells is still the same one; but
      // somebody whose feet show stands in the picture)
      for (let y = 0, gap = 2; y < gh && gap < 4; y++) {
        gap = out[i * cells + y * gw + x] > 0.05 ? 0 : gap + 1;
        if (!gap) tops[x] = y + 1;
      }
    }
    for (let x = 0; x < gw; x++) {
      if (!tops[x]) continue;
      // a head and its shoulders are one: as high as the highest beside it
      let top = 0;
      for (let q = Math.max(0, x - 3); q <= Math.min(gw - 1, x + 3); q++) top = Math.max(top, tops[q]);
      const k = 0.04 + 0.96 * clamp((top / gh - 0.46) / 0.12, 0, 1);
      for (let y = 0; y < tops[x]; y++) out[i * cells + y * gw + x] *= k;
    }
  }
  kept.set(s, out);
  return out;
}

/** how much of the picture is people who count, over the clip */
function crowdOf(s: Sight): number {
  const who = peopleOf(s);
  let v = 0;
  for (let c = 0; c < who.length; c++) v += who[c];
  return v / Math.max(1, who.length);
}

/** colours are told apart in this many steps each way */
const SHADES = 6;
const shadeOf = (tint: Uint8Array, c: number) => {
  // (what is dark or grey differs little in its colour, and it is noise that differs)
  const l = Math.min(SHADES - 1, Math.floor((tint[c * 3] * SHADES) / 256));
  const p = Math.min(SHADES - 1, Math.max(0, Math.floor(((tint[c * 3 + 1] - 128) / 14 + 0.5) * 1 + 2)));
  const q = Math.min(SHADES - 1, Math.max(0, Math.floor(((tint[c * 3 + 2] - 128) / 14 + 0.5) * 1 + 2)));
  return (l * SHADES + p) * SHADES + q;
};

/**
 * Who the shot is on, told by their colours at the moments they are largest in the frame; everyone else then
 * counts for less. False when there are no people, or nobody's colours tell them from the rest.
 */
function stayWith(s: Sight, moments: { out: Float32Array; look: number; at: number }[], w: number): boolean {
  const { gw, gh } = s;
  const cells = gw * gh;
  const who = peopleOf(s);
  const all = SHADES ** 3;
  const mine = new Float32Array(all).fill(0.02 / all);
  const others = new Float32Array(all).fill(1 / all);
  let m = 0.02;
  let o = 1;
  const size = moments.map(({ look, at }) => {
    let v = 0;
    for (let c = 0; c < cells; c++) if (Math.abs(((c % gw) + 0.5) / gw - at) < w * 0.3) v += who[look * cells + c];
    return v;
  });
  const most = Math.max(...size);
  if (most < 3) return false;
  moments.forEach(({ look, at }, k) => {
    for (let c = 0; c < cells; c++) {
      const v = who[look * cells + c];
      if (!v) continue;
      const shade = shadeOf(s.tint, look * cells + c);
      if (Math.abs(((c % gw) + 0.5) / gw - at) < w * 0.25 && size[k] > most * 0.5) {
        mine[shade] += v;
        m += v;
      } else {
        others[shade] += v;
        o += v;
      }
    }
  });
  const like = Float32Array.from(mine, (v, i) => v / m / (v / m + others[i] / o));
  let told = 0;
  for (let i = 0; i < all; i++) told += (mine[i] / m) * like[i];
  if (told < 0.62) return false;
  for (const { out, look } of moments)
    for (let c = 0; c < cells; c++) {
      const k = like[shadeOf(s.tint, look * cells + c)];
      out[c] *= who[look * cells + c] ? 0.25 + 0.75 * k * k : 0.3;
    }
  return true;
}

/**
 * The camera's path over a stretch of a clip, for a window of this size (shares of the picture's sides).
 * Null when there is nothing to go by.
 */
export function followOver(s: Sight, from: number, to: number, size: { w: number; h: number }, hint: Hint): Path | null {
  if (!s.at.length) return null;
  const { gw, gh } = s;
  const cells = gw * gh;
  const n = Math.max(1, Math.round((to - from) / STEP) + 1);
  const step = n > 1 ? (to - from) / (n - 1) : STEP;
  // how wide it looks: a window as large as the picture still has a subject for the pushes to go in on
  const w = clamp(size.w, 0.12, 0.5);
  const h = clamp(size.h, 0.12, 0.6);

  // which looks each point of the path is seen by; the ones past a cut of the clip's own are another picture
  const cuts = s.cuts.map((c) => s.times[c]);
  const part = (t: number) => cuts.filter((c) => c <= t + 1e-4).length;
  const looks = Array.from(s.at, (at, i) => ({ at, i, part: part(at) }));
  const moment = (t: number) => {
    const p = part(t);
    let best = looks[0];
    let d = 1e9;
    for (const l of looks) {
      const e = Math.abs(l.at - t) + (l.part === p ? 0 : 100);
      if (e < d) {
        d = e;
        best = l;
      }
    }
    return best.i;
  };
  const near = (x: number, y: number) => {
    const d = Math.hypot((x - hint.x) / 0.26, (y - hint.y) / 0.4);
    const mid = Math.hypot((x - 0.5) / 0.6, (y - 0.5) / 0.7);
    return (1 - hint.sure) * (0.55 + 0.45 * Math.exp(-mid * mid)) + hint.sure * (0.3 + 0.7 * Math.exp(-d * d));
  };
  const prior = Float32Array.from({ length: cells }, (_, c) => near(((c % gw) + 0.5) / gw, (Math.floor(c / gw) + 0.5) / gh));

  const people = peopleOf(s);
  // with people about, what else stands out hardly counts: never more than a small part of them, however small they are
  const crowd = crowdOf(s);
  const about = clamp((crowd - 0.008) / 0.006, 0, 1);
  const xs = new Float32Array(n);
  const ys = new Float32Array(n);
  let sure = 0;

  // each stretch between the clip's own cuts has its own path
  for (let a = 0; a < n; ) {
    let b = a + 1;
    while (b < n && part(from + b * step) === part(from + a * step)) b++;
    const T = b - a;
    const seen = Array.from({ length: T }, (_, k) => {
      const i = moment(from + (a + k) * step) * cells;
      const out = new Float32Array(cells);
      let who = 0;
      let rest = 1e-6;
      for (let c = 0; c < cells; c++) {
        who += people[i + c];
        rest += (s.pull[i + c] / 255) ** 2;
      }
      const other = 1 - about + about * Math.min(0.05, (0.2 * who) / rest);
      for (let c = 0; c < cells; c++) {
        const p = people[i + c];
        const q = s.pull[i + c] / 255;
        out[c] = (p + other * q * q) * prior[c];
      }
      return { out, who: who / cells };
    });
    const columns = () =>
      seen.map(({ out }) => {
        const l = new Float32Array(gw);
        for (let c = 0; c < cells; c++) l[c % gw] += out[c];
        return l;
      });
    let across = columns();
    let wanted = bestLine(across, gw, w, hint.sure > 0 ? hint.x : null);
    // who that is, by their colours: from here on they count for more than anyone else who walks by
    if (crowd > 0.012 && stayWith(s, seen.map(({ out }, k) => ({ out, look: moment(from + (a + k) * step), at: wanted[k] / 32 })), w)) {
      across = columns();
      wanted = bestLine(across, gw, w, null);
    }
    const wantX = new Float32Array(T);
    const hold = new Float32Array(T);
    across.forEach((l, k) => {
      const m = middleOf(l, gw, wanted[k] / 32, w * 0.9);
      wantX[k] = m.at;
      hold[k] = 0.15 + 0.85 * m.share;
    });
    const x = smoothest(wantX, hold, w * 0.1, w * 0.9);

    // up and down, only what stands in the frame across
    const up = seen.map(({ out }, k) => {
      const l = new Float32Array(gh);
      for (let c = 0; c < cells; c++) l[Math.floor(c / gw)] += out[c] * (0.03 + inFrame((((c % gw) + 0.5) / gw - x[k]) / Math.max(w, size.w)));
      return l;
    });
    const wantedY = bestLine(up, gh, h, hint.sure > 0 ? hint.y : null);
    const wantY = new Float32Array(T);
    const holdY = new Float32Array(T);
    up.forEach((l, k) => {
      const m = middleOf(l, gh, wantedY[k] / 32, h * 0.9);
      // heads belong above the middle, with room over them: the frame's middle is lower than they are
      wantY[k] = m.at - (seen[k].who > 0.002 ? size.h * 0.13 * Math.min(1, (1 - size.h) * 1.5) : 0);
      holdY[k] = 0.15 + 0.85 * m.share;
      sure += (m.share * hold[k]) / n;
    });
    const y = smoothest(wantY, holdY, h * 0.12, h * 1.2);
    for (let k = 0; k < T; k++) {
      xs[a + k] = x[k];
      ys[a + k] = y[k];
    }
    a = b;
  }
  return { from, step, x: xs, y: ys, sure: Math.min(1, sure) };
}

/**
 * How much of what there is to see a window on this path keeps (0..1), and how much of it is people: a frame
 * that is on one person of many keeps enough; one that cuts a gate in half doesn't.
 */
export function keptBy(s: Sight, p: Path | null, still: { x: number; y: number }, from: number, to: number, size: { w: number; h: number }): { share: number; people: boolean } {
  const { gw, gh } = s;
  const cells = gw * gh;
  // (a few specks of people in front of a gate: the gate is what there is to see)
  const people = crowdOf(s) > 0.014;
  const who = peopleOf(s);
  let held = 0;
  let all = 1e-6;
  s.at.forEach((at, i) => {
    if (s.at.length > 1 && (at < from - 0.2 || at > to + 0.2)) return;
    const o = p ? pathAt(p, at) : still;
    const x = clamp(o.x, size.w / 2, 1 - size.w / 2);
    const y = clamp(o.y, size.h / 2, 1 - size.h / 2);
    for (let c = 0; c < cells; c++) {
      const v = people ? who[i * cells + c] : s.pull[i * cells + c] / 255;
      all += v;
      if (Math.abs(((c % gw) + 0.5) / gw - x) < size.w / 2 && Math.abs((Math.floor(c / gw) + 0.5) / gh - y) < size.h / 2) held += v;
    }
  });
  return { share: held / all, people };
}
