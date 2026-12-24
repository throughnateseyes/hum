/**
 * Where a clip's own shots begin and end, from a tiny picture of every frame.
 *
 *   smallOf     a tiny picture made ready for comparing
 *   heldOf      how much of one picture is still there in another, 0..1, wherever it slid to
 *   CutFinder   fed a clip's frames in order, it says where the picture was replaced by another
 *   seekCuts    the same for a clip that can only be looked at here and there (hard cuts only)
 *
 * What gives a cut away is not that much changed but that nothing stayed: a flash, a neon sign and an
 * exposure that jumps keep every edge where it was, somebody passing the lens takes a few frames to do it and
 * leaves what was there before, and a whipped camera slides one picture into the next. So pictures are
 * compared piece by piece, each by its shapes (not its brightness), and a doubtful one is settled by what
 * the clip shows a moment before and a moment after.
 *
 * Pure: the same every run.
 */

/** the size of the tiny pictures */
export const SW = 64;
export const SH = 36;
/** the pieces they are compared in */
const BX = 8;
const BY = 6;
const CW = SW / BX;
const CH = SH / BY;

export interface Small {
  t: number;
  /** brightness 0..1 */
  y: Float32Array;
  /** the same at half the size, for finding the slide */
  half: Float32Array;
  mean: number;
  /** how much it differs from one flat tone (0: a blank frame) */
  dev: number;
}

const HW = SW / 2;
const HH = SH / 2;

/** `rgba`: SW x SH pixels */
export function smallOf(rgba: ArrayLike<number>, t: number, at = 0): Small {
  const n = SW * SH;
  const y = new Float32Array(n);
  let sum = 0;
  let sq = 0;
  for (let i = 0, p = at; i < n; i++, p += 4) {
    const v = (0.2126 * rgba[p] + 0.7152 * rgba[p + 1] + 0.0722 * rgba[p + 2]) / 255;
    y[i] = v;
    sum += v;
    sq += v * v;
  }
  const half = new Float32Array(HW * HH);
  for (let j = 0; j < HH; j++)
    for (let i = 0; i < HW; i++) {
      const o = j * 2 * SW + i * 2;
      half[j * HW + i] = (y[o] + y[o + 1] + y[o + SW] + y[o + SW + 1]) / 4;
    }
  const mean = sum / n;
  return { t, y, half, mean, dev: Math.sqrt(Math.max(0, sq / n - mean * mean)) };
}

/** how alike two pictures are with b slid by (dx, dy), -1..1, over what they share */
function ncc(a: Float32Array, b: Float32Array, w: number, h: number, dx: number, dy: number): number {
  let n = 0, sa = 0, sb = 0, aa = 0, bb = 0, ab = 0;
  for (let y = Math.max(0, -dy); y < Math.min(h, h - dy); y++) {
    const oa = y * w;
    const ob = (y + dy) * w + dx;
    for (let x = Math.max(0, -dx); x < Math.min(w, w - dx); x++) {
      const p = a[oa + x];
      const q = b[ob + x];
      n++;
      sa += p;
      sb += q;
      aa += p * p;
      bb += q * q;
      ab += p * q;
    }
  }
  if (!n) return 0;
  const va = aa / n - (sa / n) ** 2;
  const vb = bb / n - (sb / n) ** 2;
  // (nearly blank pictures are alike in being blank, not in their noise)
  const floor = 1.5e-5;
  return (ab / n - (sa / n) * (sb / n)) / Math.sqrt((va + floor) * (vb + floor));
}

/** the slide that carries a onto b best (tiny pixels) */
export function slideOf(a: Small, b: Small): [number, number, number] {
  let best = -2;
  let sx = 0;
  let sy = 0;
  for (let dy = -4; dy <= 4; dy++)
    for (let dx = -8; dx <= 8; dx++) {
      const s = ncc(a.half, b.half, HW, HH, dx, dy) - (Math.abs(dx) + Math.abs(dy)) * 0.004;
      if (s > best) {
        best = s;
        sx = dx;
        sy = dy;
      }
    }
  best = -2;
  let fx = 0;
  let fy = 0;
  for (let dy = sy * 2 - 1; dy <= sy * 2 + 1; dy++)
    for (let dx = sx * 2 - 1; dx <= sx * 2 + 1; dx++) {
      const s = ncc(a.y, b.y, SW, SH, dx, dy) - (Math.abs(dx) + Math.abs(dy)) * 0.002;
      if (s > best) {
        best = s;
        fx = dx;
        fy = dy;
      }
    }
  return [fx, fy, best];
}

/** how much of picture a is still there in picture b, 0..1 */
export function heldOf(a: Small, b: Small): number {
  const [dx, dy] = slideOf(a, b);
  let have = 0;
  let kept = 0;
  for (let by = 0; by < BY; by++)
    for (let bx = 0; bx < BX; bx++) {
      const x0 = bx * CW;
      const y0 = by * CH;
      if (x0 + dx < 0 || y0 + dy < 0 || x0 + CW + dx > SW || y0 + CH + dy > SH) continue;
      let best = 0;
      let weight = 0;
      // each piece may have gone a little way of its own
      for (let ey = -1; ey <= 1; ey++)
        for (let ex = -1; ex <= 1; ex++) {
          const ox = x0 + dx + ex;
          const oy = y0 + dy + ey;
          if (ox < 0 || oy < 0 || ox + CW > SW || oy + CH > SH) continue;
          let sa = 0, sb = 0, aa = 0, bb = 0, ab = 0;
          for (let y = 0; y < CH; y++)
            for (let x = 0; x < CW; x++) {
              const p = a.y[(y0 + y) * SW + x0 + x];
              const q = b.y[(oy + y) * SW + ox + x];
              sa += p;
              sb += q;
              aa += p * p;
              bb += q * q;
              ab += p * q;
            }
          const n = CW * CH;
          const va = Math.max(0, aa / n - (sa / n) ** 2);
          const vb = Math.max(0, bb / n - (sb / n) ** 2);
          const floor = 4e-5;
          const c = (ab / n - (sa * sb) / n / n) / Math.sqrt((va + floor) * (vb + floor));
          if (c > best) best = c;
          // a piece with something in it says more than an empty one
          weight = Math.max(weight, Math.min(0.12, Math.sqrt(Math.max(va, vb))));
        }
      have += weight;
      kept += weight * Math.max(0, Math.min(1, (best - 0.35) / 0.45));
    }
  return have > 0.02 ? kept / have : 1;
}

/* ───────── the finder ───────── */

/** Where one shot gives way to the next: the first ends by `out`, the second is whole from `in` (the same second for a hard cut) */
export interface Cut {
  out: number;
  in: number;
  /** a dissolve or a fade, not a hard cut */
  soft?: boolean;
}

/** less than this of a picture left in the next one: it may have been replaced */
const LOST = 0.42;
/** this much of what was there before is there again afterwards: it never went away */
const BACK = 0.42;
/** a picture with nothing in it (faded out, or something right against the lens) */
const BLANK = 0.022;
/** how far either side of a doubtful place is looked (s) */
const AROUND = 0.36;
/** frames closer together than this are passed over (s) */
const APART = 1 / 42;
/** the lengths of dissolve looked for (s), and the pictures kept for it */
const DISSOLVES = [0.27, 0.4, 0.54, 0.8, 1.07, 1.6];
const KEEP = 1.75;
/** the size blends are judged at: movement inside the shots hardly shows, the blend does */
const TW = 16;
const TH = 9;

interface Kept extends Small {
  tiny: Float32Array;
}

function tinyOf(s: Small): Float32Array {
  const o = new Float32Array(TW * TH);
  for (let y = 0; y < SH; y++) for (let x = 0; x < SW; x++) o[(y >> 2) * TW + (x >> 2)] += s.y[y * SW + x] / 16;
  for (let i = 0; i < o.length; i++) o[i] -= s.mean;
  return o;
}

/** how much of p and of q there is in m, and the share of m neither explains */
function mixOf(m: Float32Array, p: Float32Array, q: Float32Array): [number, number, number] {
  let pp = 0, qq = 0, pq = 0, mp = 0, mq = 0, mm = 0;
  for (let i = 0; i < m.length; i++) {
    pp += p[i] * p[i];
    qq += q[i] * q[i];
    pq += p[i] * q[i];
    mp += m[i] * p[i];
    mq += m[i] * q[i];
    mm += m[i] * m[i];
  }
  const d = pp * qq - pq * pq + 1e-9;
  const a = (mp * qq - mq * pq) / d;
  const b = (mq * pp - mp * pq) / d;
  return [a, b, (mm - (a * mp + b * mq)) / (mm + 1e-4)];
}

export class CutFinder {
  private last: Kept | null = null;
  private recent: Kept[] = [];
  /** a doubtful place being looked into: what was there before it, the first picture after, and since when it has been calm */
  private doubt: { before: Kept[]; since: number; calm: Kept[] } | null = null;
  private hard: Cut[] = [];
  private soft: (Cut & { score: number })[] = [];
  private n = 0;
  /** every picture's second and how much is in it, for finding where a fade really begins */
  private ts: number[] = [];
  private devs: number[] = [];

  /** the next frame; false when it came too soon after the last one to be looked at */
  push(s: Small): boolean {
    if (this.last && s.t - this.last.t < APART) return false;
    const f: Kept = { ...s, tiny: tinyOf(s) };
    this.ts.push(f.t);
    this.devs.push(f.dev);
    const { last } = this;
    this.last = f;
    if (last) this.look(last, f);
    this.recent.push(f);
    while (this.recent.length && this.recent[0].t < f.t - KEEP) this.recent.shift();
    if (this.n++ % 2 === 0) this.blends(f);
    return true;
  }

  private look(a: Kept, b: Kept) {
    const lost = heldOf(a, b) < LOST || (a.dev < BLANK) !== b.dev < BLANK;
    const d = this.doubt;
    if (lost) {
      if (d) {
        // what is there now had time to be seen: that was a shot of its own
        if (d.calm.length && b.t - d.calm[0].t > 0.1) this.settle(false);
        else d.calm = [];
      }
      this.doubt ??= { before: this.recent.filter((x) => x.t >= a.t - AROUND && x.t <= a.t), since: b.t, calm: [] };
    }
    const now = this.doubt;
    if (!now) return;
    if (b.dev < BLANK) return;
    now.calm.push(b);
    if (b.t - now.calm[0].t > AROUND) this.settle(true);
  }

  /** the doubtful place is over: was the picture replaced? */
  private settle(whole: boolean) {
    const d = this.doubt!;
    this.doubt = null;
    const before = d.before.filter((x) => x.dev >= BLANK);
    const { calm } = d;
    if (!calm.length || !before.length) {
      if (calm.length && d.before.length) this.hard.push({ out: d.before[d.before.length - 1].t, in: calm[0].t, soft: true });
      return;
    }
    const some = (xs: Kept[]) => [xs[0], xs[xs.length >> 1], xs[xs.length - 1]];
    for (const x of new Set(some(before))) for (const y of new Set(some(calm))) if (heldOf(x, y) > BACK) return;
    const out = before[before.length - 1].t;
    const long = calm[0].t - out;
    this.hard.push({ out: long < 0.075 ? calm[0].t : out, in: calm[0].t, ...(long < 0.075 ? {} : { soft: true }) });
    // (cut short by the next one, which is looked into from here)
    if (!whole) this.recent = this.recent.filter((x) => x.t >= calm[0].t);
  }

  /** is the end of what was kept the end of a dissolve? */
  private blends(q: Kept) {
    const r = this.recent;
    for (const len of DISSOLVES) {
      const near = (t: number) => {
        let lo = 0;
        let hi = r.length - 1;
        while (lo < hi) {
          const m = (lo + hi) >> 1;
          if (r[m].t < t - 0.012) lo = m + 1;
          else hi = m;
        }
        return r[lo];
      };
      if (r[0].t > q.t - len + 0.02) return;
      const p = near(q.t - len);
      if (p.dev < BLANK || q.dev < BLANK) continue;
      let bad = 0;
      for (const k of [0.25, 0.5, 0.75]) {
        const [a, b, e] = mixOf(near(q.t - len * (1 - k)).tiny, p.tiny, q.tiny);
        bad += (e + 0.6 * Math.abs(a - (1 - k)) + 0.6 * Math.abs(b - k)) / 3;
        if (bad > 0.32) break;
      }
      if (bad > 0.32) continue;
      const held = heldOf(p, q);
      if (held < 0.24 && (bad < 0.2 || held < 0.15)) this.soft.push({ out: p.t, in: q.t, soft: true, score: bad + held });
    }
  }

  /** the clip is over: its cuts, in order */
  finish(): Cut[] {
    if (this.doubt) this.settle(true);
    const out: Cut[] = this.hard.map((c) => (c.soft ? this.faded(c) : c));
    // the best of each run of overlapping dissolves, where nothing harder was found
    for (const s of [...this.soft].sort((a, b) => a.score - b.score)) {
      if (out.some((c) => s.out < c.in + 0.12 && s.in > c.out - 0.12)) continue;
      // (it is nearly over, or hardly begun, a little further either way than it can be told)
      const len = s.in - s.out;
      out.push({ out: Math.max(0, s.out - len * 0.25), in: s.in + len * 0.15, soft: true });
    }
    return out.sort((a, b) => a.in - b.in);
  }

  /** a fade begins where the picture starts to go, and is over once it is all there */
  private faded(c: Cut): Cut {
    const { ts, devs } = this;
    let i = ts.findIndex((t) => t >= c.out - 1e-6);
    let j = ts.findIndex((t) => t >= c.in - 1e-6);
    if (i < 0 || j < 0) return c;
    while (i > 0 && c.out - ts[i - 1] < 1.5 && devs[i - 1] > devs[i] * 1.025) i--;
    while (j < ts.length - 1 && ts[j + 1] - c.in < 1.5 && devs[j + 1] > devs[j] * 1.025) j++;
    return { ...c, out: ts[i], in: ts[j] };
  }

  /** the second the picture first has something in it (a clip that opens on black) */
  opens(): number {
    const i = this.devs.findIndex((d) => d >= BLANK);
    return i > 0 && this.ts[i] > 0.1 ? this.ts[i] : 0;
  }
}

/**
 * The cuts of a clip whose frames can't be had in order. `seen` are the pictures it was looked at in; where two
 * in a row have nothing in common the place between them is halved until the change is one frame wide (a
 * cut) or falls apart into small steps (the camera went somewhere). Dissolves aren't found this way.
 */
export async function seekCuts(seen: Small[], look: (t: number) => Promise<Small>, duration: number): Promise<Cut[]> {
  const out: Cut[] = [];
  const end = duration - 0.04;
  for (let i = 1; i < seen.length; i++) {
    let p = seen[i - 1];
    let q = seen[i];
    if (p.dev < BLANK || q.dev < BLANK || heldOf(p, q) >= LOST) continue;
    while (q.t - p.t > 0.045) {
      const m = await look((p.t + q.t) / 2);
      if (m.t <= p.t + 0.004 || m.t >= q.t - 0.004) break;
      if (heldOf(p, m) < heldOf(m, q)) q = m;
      else p = m;
    }
    if (q.t - p.t > 0.075 || heldOf(p, q) >= LOST) continue;
    // a flash, or something passing the lens, gives the picture back
    const x = await look(Math.max(0.02, p.t - 0.3));
    const y = await look(Math.min(end, q.t + 0.3));
    if (heldOf(x, y) <= BACK && heldOf(p, y) <= BACK) out.push({ out: q.t, in: q.t });
  }
  return out;
}

/** a tiny picture from a larger one's brightness (0..255), rows bottom to top as depth/frames.ts gives it */
export function smallOfLuma(luma: ArrayLike<number>, w: number, h: number, t: number): Small {
  const px = new Uint8ClampedArray(SW * SH * 4);
  for (let y = 0; y < SH; y++) {
    const y0 = Math.floor((y * h) / SH);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * h) / SH));
    for (let x = 0; x < SW; x++) {
      const x0 = Math.floor((x * w) / SW);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * w) / SW));
      let s = 0;
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) s += luma[(h - 1 - j) * w + i];
      const o = (y * SW + x) * 4;
      px[o] = px[o + 1] = px[o + 2] = s / ((y1 - y0) * (x1 - x0));
    }
  }
  return smallOf(px, t);
}

/** a tiny picture as it is kept, and back */
export const packSmall = (s: Small): Uint8Array => Uint8Array.from(s.y, (v) => Math.round(v * 255));
export function unpackSmall(b: Uint8Array): Small {
  const px = new Uint8ClampedArray(SW * SH * 4);
  for (let i = 0; i < b.length; i++) px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = b[i];
  return smallOf(px, 0);
}
