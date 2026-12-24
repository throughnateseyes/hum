/**
 * The marble machine's score: a pure function of the song's analysis that writes down every marble's
 * whole life before the first frame is drawn.
 *
 * Hum has heard the whole song, so each hit is known, and the score works backwards from it: this marble
 * strikes the drum at 12.000 s, so the beam lets go of it at 11.46, so it starts up the post at 9.2. Every
 * life is a list of legs (roll along the arch, hang, fly, touch, rest), each one a formula of the time.
 * Nothing is ever simulated, so a scrub, a loop and an export all agree, and a marble is exactly on its
 * target at the time of its hit.
 *
 * There is one gravity for the whole song, set by its tempo so that a bounce lasting one beat always
 * rises about as high. Everything in the air is a plain ballistic arc under it.
 *
 * What gets a marble:
 *  - hits close together are played by one marble bouncing from hit to hit (a snare roll is one marble
 *    rattling on the board, sixteenth hats are one marble running down the steps)
 *  - before a strong drop marbles gather under the beams, one after another, and are let go together
 *  - where the song has no hits to play, one marble a bar still falls, on the bar line
 *  - the last marble bounces lower and lower and comes to rest on the drum
 */
import type { TrackAnalysis, TrackNote } from '../../../core/types';
import { dropAt } from '../../../moments';
import { originalOf } from '../../../state/planCache';
import { archLength, archPoint, type Arch, type Plan, type V3 } from './layout';

export type Part = 'drum' | 'board' | 'steps' | 'bars';
/** what a marble is made of: the heavy ones, coloured ones (tone 0..3 picks which), and the hats' little bead */
export type Body = 'heavy' | 'colour' | 'bead';

/** one stretch of a marble's life */
export type Leg =
  | { kind: 'arch'; from: number; to: number; arch: Arch; side: number; length: number; speed: number }
  | { kind: 'still'; from: number; to: number; p: V3 }
  | { kind: 'air'; from: number; to: number; p: V3; v: V3 }
  /** pressed into what it struck: in at speed vin, back out at vout */
  | { kind: 'touch'; from: number; to: number; p: V3; vin: number; vout: number };

export interface Marble {
  r: number;
  body: Body;
  tone: number;
  from: number;
  to: number;
  legs: Leg[];
  /** when its first strike lands */
  lands: number;
  /** it waits under the beam for a drop */
  held: boolean;
}

export interface Strike {
  t: number;
  part: Part;
  /** which bar or step */
  index: number;
  /** where the marble's underside meets it */
  p: V3;
  /** how hard, 0..1 */
  force: number;
  vin: number;
  vout: number;
  /** how long the two stay together (s) */
  hold: number;
  /** how long a struck bar goes on sounding (s) */
  ring: number;
  marble: number;
}

export interface Knock {
  t: number;
  side: number;
  force: number;
}

export interface Score {
  plan: Plan;
  gravity: number;
  beat: number;
  marbles: Marble[];
  /** by part, in order of time */
  strikes: Record<Part, Strike[]>;
  knocks: Knock[];
  /** when each marble in the groove rolls in, and its tone */
  tally: { t: number; tone: number }[];
  /** the strong drops: when, and when the marbles held for it were let go */
  drops: { t: number; letGo: number }[];
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
export function hash(n: number) {
  let t = Math.imul(n + 0x6d2b, 0x9e3779b1) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const gravityFor = (bpm: number) => {
  const beat = 60 / clamp(bpm || 120, 50, 210);
  return clamp(8 / (beat * beat), 14, 44);
};

/** how long each part holds a marble that strikes it (s) */
const HOLD: Record<Part, number> = { drum: 0.075, board: 0.03, steps: 0.012, bars: 0.02 };
const RADIUS = { drum: 0.31, board: 0.2, steps: 0.105, bars: 0.18, drop: 0.52 };

interface Hit {
  t: number;
  p: V3;
  index: number;
  force: number;
  ring: number;
}

/** keep the hits that are at least `gap` apart */
function thin<T extends { t: number }>(hits: T[], gap: number): T[] {
  const out: T[] = [];
  for (const h of hits) if (!out.length || h.t - out[out.length - 1].t >= gap) out.push(h);
  return out;
}

export class Writer {
  readonly marbles: Marble[] = [];
  readonly strikes: Record<Part, Strike[]> = { drum: [], board: [], steps: [], bars: [] };
  /** which marbles are on their way along each arch, by where it stands */
  private lanes = new Map<number, { m: Marble; leg: Extract<Leg, { kind: 'arch' }>; letGo: number }[]>();

  constructor(
    readonly plan: Plan,
    readonly g: number,
    readonly beat: number,
  ) {}

  /** let go of the lanes' memory of marbles long gone (a live score never ends) */
  forget(before: number) {
    for (const [k, l] of this.lanes)
      this.lanes.set(
        k,
        l.filter((o) => o.letGo > before),
      );
  }

  /** how long a marble of radius r falls from under an arch to a surface at height y */
  fall(arch: Arch, y: number, r: number) {
    return Math.sqrt((2 * Math.max(0.05, arch.top - 2 * r - y)) / this.g);
  }

  /** along the arch, slowing to a stop: how far it still has to go, `left` seconds before it stops */
  static toGo(left: number, speed: number) {
    const brake = 0.22;
    return left > brake ? speed * (left - brake / 2) : (speed * left * left) / (2 * brake);
  }

  /**
   * The way from the foot of a post to the place it is let go, meeting nobody: up the other post, a little
   * faster, a shorter or a longer hang. Null when the beam is too busy for one more.
   */
  private climb(m: Marble, arch: Arch, x: number, letGo: number, sides: number[], wait: number, speed: number) {
    let lane = this.lanes.get(arch.z);
    if (!lane) this.lanes.set(arch.z, (lane = []));
    let found: Extract<Leg, { kind: 'arch' }> | null = null;
    search: for (const hang of [1, 0.45, 1.6, 0.2, 2.3])
      for (const k of [1, 1.3, 1.7, 2.3, 3])
        for (const side of sides) {
          const length = archLength(arch, side, x);
          const to = letGo - Math.max(0.05, wait * hang);
          const leg = { kind: 'arch' as const, from: to - length / (speed * k) - 0.11, to, arch, side, length, speed: speed * k };
          if (lane.some((o) => o.letGo > leg.from && o.leg.from < letGo && meets(leg, m.r, letGo, o.leg, o.m.r, o.letGo))) continue;
          found = leg;
          break search;
        }
    if (!found) return null;
    lane.push({ m, leg: found, letGo });
    m.legs.push(found);
    m.from = found.from;
    const p = archPoint(arch, found.side, found.length, m.r, [0, 0, 0]);
    m.legs.push({ kind: 'still', from: found.to, to: letGo, p });
    return p;
  }

  /** how deep a marble leaving `p` at speed `v` would cut into the board, a step, a bar or the drum */
  private cuts(p: V3, v: V3, dt: number, r: number) {
    const { board, steps, bars, drum } = this.plan;
    let worst = 0;
    const block = (c: V3, w: number, h: number, d: number, x: number, y: number, z: number) => {
      const a = Math.max(0, Math.abs(x - c[0]) - w / 2);
      const b = Math.max(0, y - c[1], c[1] - h - y);
      const e = Math.max(0, Math.abs(z - c[2]) - d / 2);
      worst = Math.max(worst, r - Math.sqrt(a * a + b * b + e * e));
    };
    // the first moments are the part it has just struck
    for (let t = 0.07; t < dt; t += 0.02) {
      const x = p[0] + v[0] * t;
      const y = p[1] + v[1] * t - (this.g * t * t) / 2;
      const z = p[2] + v[2] * t;
      if (y < 0.3) break;
      block([board.x, board.y, board.z], board.w, board.h, board.d, x, y, z);
      for (const c of steps.at) block(c, steps.w, 0.05, steps.d, x, y, z);
      bars.at.forEach((c, i) => block(c, bars.w, bars.h, bars.len[i], x, y, z));
      const out = Math.max(0, Math.hypot(x - drum.x, z - drum.z) - drum.r);
      worst = Math.max(worst, r - Math.hypot(out, Math.max(0, y - drum.y)));
    }
    return worst;
  }

  /** the last hop, into a well: the one asked for, or else the nearest thing to it that hits nothing on the way */
  private leave(p: V3, r: number, well: V3, hop: number): V3 {
    let best: V3 = [0, 0, 0];
    let least = Infinity;
    for (const w of [well, ...this.plan.wells])
      for (const k of [1, 0.65, 1.4, 0.4, 1.9, 0.2, 2.6]) {
        const up = Math.sqrt(2 * this.g * hop * k);
        const dt = (up + Math.sqrt(up * up + 2 * this.g * Math.max(0, p[1] + 0.2))) / this.g;
        const v: V3 = [(w[0] - p[0]) / dt, up, (w[2] - p[2]) / dt];
        const c = this.cuts(p, v, dt, r);
        if (c < least - 0.01) {
          least = c;
          best = v;
        }
        if (c <= 0.01) return v;
      }
    return best;
  }

  /**
   * One marble's life: in from the arch, down on the first hit, bouncing on through the others, and off
   * into a well (or, `rest`, lower and lower until it lies still).
   */
  play(o: {
    part: Part;
    hits: Hit[];
    r: number;
    body: Body;
    tone: number;
    arch: Arch;
    sides: number[];
    well: V3;
    wait?: number;
    from?: number;
    held?: boolean;
    speed?: number;
    /** how high it hops on its way out */
    hop?: number;
    rest?: number;
    /** come to rest where its first hit is */
  }): Marble {
    const { part, hits, r, g } = { ...o, g: this.g };
    const hold = HOLD[part];
    const first = hits[0];
    const letGo = first.t - this.fall(o.arch, first.p[1], r);
    const m: Marble = { r, body: o.body, tone: o.tone, from: letGo, to: letGo, legs: [], lands: first.t, held: !!o.held };
    const id = this.marbles.length;
    this.marbles.push(m);
    const speed = (o.speed ?? 2.3) / this.beat;
    const wait = o.from !== undefined ? Math.max(0.2, letGo - o.from) : (o.wait ?? 0.4) * this.beat;
    const under = this.climb(m, o.arch, first.p[0], letGo, o.sides, wait, speed);
    let p: V3 = under ?? [first.p[0], o.arch.top + 4.5, first.p[2] + 1.5];
    let v: V3 = [0, 0, 0];
    let at = letGo;
    if (!under) {
      // no room under the beam: tossed in from above the picture, clear of the arch, onto its hit
      const drop = Math.sqrt((2 * (p[1] - first.p[1] - r)) / g);
      v = [0, 0, -1.5 / drop];
      at = m.from = first.t - drop;
    }
    const strike = (h: Hit, vout: number, force: number) => {
      const vin = -(v[1] - g * (h.t - at));
      m.legs.push({ kind: 'air', from: at, to: h.t, p, v });
      m.legs.push({ kind: 'touch', from: h.t, to: h.t + hold, p: [h.p[0], h.p[1] + r, h.p[2]], vin, vout });
      this.strikes[part].push({ t: h.t, part, index: h.index, p: h.p, force, vin, vout, hold, ring: h.ring, marble: id });
      p = [h.p[0], h.p[1] + r, h.p[2]];
      at = h.t + hold;
    };
    const toward = (q: V3, dt: number): V3 => [(q[0] - p[0]) / dt, (q[1] - p[1]) / dt + (g * dt) / 2, (q[2] - p[2]) / dt];
    hits.forEach((h, i) => {
      const next = hits[i + 1];
      // where it goes next decides how fast it leaves
      const here: V3 = [h.p[0], h.p[1] + r, h.p[2]];
      let vout: V3;
      if (next) {
        const dt = next.t - h.t - hold;
        const keep = p;
        p = here;
        vout = toward([next.p[0], next.p[1] + r, next.p[2]], dt);
        p = keep;
      } else if (o.rest) vout = [0, (g * o.rest) / 2, 0];
      else {
        vout = this.leave(here, r, o.well, o.hop ?? 0.75);
      }
      strike(h, vout[1], h.force);
      v = vout;
    });
    if (o.rest) {
      // lower and lower: each bounce a fixed share of the one before, then still
      let len = o.rest;
      const last = hits[hits.length - 1];
      while (len > 0.05) {
        const t = at + len;
        const next = len * 0.66;
        strike({ ...last, t, force: 0 }, (g * next) / 2, clamp(len * 0.5, 0.04, 0.35));
        v = [0, (g * next) / 2, 0];
        len = next;
      }
      m.legs.push({ kind: 'still', from: at, to: 1e9, p });
      m.to = 1e9;
    } else {
      // down through the well, out of sight
      const deep = p[1] + 0.9;
      const dt = (v[1] + Math.sqrt(v[1] * v[1] + 2 * g * deep)) / g;
      m.legs.push({ kind: 'air', from: at, to: at + dt, p, v });
      m.to = at + dt;
    }
    return m;
  }
}

type ArchLeg = Extract<Leg, { kind: 'arch' }>;
const alongAt = (l: ArchLeg, t: number) => (t >= l.to ? l.length : l.length - Writer.toGo(l.to - t, l.speed));
/** where on its arch a marble is, measured from the foot of the left post whichever side it came up */
const lineAt = (l: ArchLeg, t: number) => (l.side < 0 ? alongAt(l, t) : archLength(l.arch, 1, 0) + archLength(l.arch, -1, 0) - alongAt(l, t));

/** do two marbles on the same arch ever touch? */
function meets(a: ArchLeg, ra: number, goneA: number, b: ArchLeg, rb: number, goneB: number) {
  const from = Math.max(a.from, b.from);
  const to = Math.min(goneA, goneB);
  const near = (ra + rb) * 1.04;
  const touch = (t: number) => {
    // far apart along the arch is far apart; close by, the bends bring them closer still
    if (Math.abs(lineAt(a, t) - lineAt(b, t)) > near * 2.3) return false;
    archPoint(a.arch, a.side, alongAt(a, t), ra, MEET_A);
    archPoint(b.arch, b.side, alongAt(b, t), rb, MEET_B);
    return Math.hypot(MEET_A[0] - MEET_B[0], MEET_A[1] - MEET_B[1]) < near;
  };
  for (let t = from; t < to; t += 0.025) if (touch(t)) return true;
  return touch(to);
}
const MEET_A: V3 = [0, 0, 0];
const MEET_B: V3 = [0, 0, 0];

/** hits in runs: a new one after a gap too long to bounce across, when `full`, or where `cut` says so */
function runs(hits: Hit[], maxGap: number, full: number, cut: (h: Hit, soFar: number) => boolean): Hit[][] {
  const out: Hit[][] = [];
  for (const h of hits) {
    const run = out[out.length - 1];
    if (!run || h.t - run[run.length - 1].t > maxGap || run.length >= full || cut(h, run.length)) out.push([h]);
    else run.push(h);
  }
  return out;
}

export function writeScore(analysis: TrackAnalysis, plan: Plan): Score {
  const a = originalOf(analysis);
  const bpm = clamp(a.bpm || 120, 50, 210);
  const beat = 60 / bpm;
  const bar = beat * 4;
  const g = gravityFor(a.bpm);
  const W = new Writer(plan, g, beat);
  const end = a.duration;
  const layers = a.layers;
  const energyAt = (t: number) => (a.sections.find((s) => t >= s.start - 0.01 && t < s.end - 0.01) ?? a.sections[a.sections.length - 1])?.energy ?? 0.5;
  // no bounce goes higher than this many units, so no marble leaves the picture between two hits
  const longest = Math.sqrt((8 * 1.75) / g);
  const { drum, board, steps, bars, front, back, wells } = plan;
  const nBars = bars.at.length;

  /* ── the strong drops, and how long marbles gather for each ── */
  const strong = thin(
    a.drops.filter((t) => t > bar * 1.5 && t < end - beat && dropAt(a, t) >= 0.35).map((t) => ({ t })),
    bar * 4,
  ).map(({ t }) => {
    const before = a.sections.find((s) => Math.abs(s.end - t) < 0.5);
    const span = clamp(before && before.label === 'build' ? t - before.start : bar * 2, bar * 1.5, bar * 4);
    return { t, gather: t - span, letGo: t - W.fall(back, bars.at[nBars >> 1][1], RADIUS.bars) };
  });
  const gathering = (t: number) => strong.find((d) => t > d.gather + beat * 2 && t < d.t - 0.03);

  /* ── held for the drop first, so everything else makes way for them ── */
  for (const d of strong) {
    // the heavy one over the drum: up there from the start of the wait
    W.play({
      part: 'drum',
      hits: heavyRun(d.t),
      r: RADIUS.drop,
      body: 'heavy',
      tone: 0,
      arch: front,
      sides: [1],
      well: wells[2],
      from: d.gather + bar * 0.75,
      held: true,
      speed: 1.9,
      hop: 1.5,
    });
    // one over every bar, the middle ones first, so none has to pass another
    const order = Array.from({ length: nBars }, (_, i) => i).sort((x, y) => Math.abs(x - (nBars - 1) / 2) - Math.abs(y - (nBars - 1) / 2));
    const room = d.t - beat * 2.5 - (d.gather + bar * 0.75);
    order.forEach((i, k) => {
      const x = bars.at[i];
      W.play({
        part: 'bars',
        hits: [
          { t: d.t, p: x, index: i, force: 1, ring: beat * 3 },
          { t: d.t + beat, p: x, index: i, force: 0.55, ring: beat * 1.5 },
        ],
        r: RADIUS.bars,
        body: 'colour',
        tone: k % 4,
        arch: back,
        sides: [i < (nBars - 1) / 2 ? -1 : 1],
        well: wells[i < (nBars - 1) / 2 ? (k % 4 < 2 ? 1 : 0) : k % 4 < 2 ? 2 : 3],
        from: d.gather + bar * 0.75 + (room * k) / Math.max(1, nBars - 1),
        held: true,
        hop: 0.7 + 1.5 * hash(i * 7 + 3),
      });
    });
  }

  /** the heavy one's strikes: the drop, and the kicks right after it */
  function heavyRun(t: number): Hit[] {
    const after = thin((layers?.kick ?? []).filter((k) => k > t + 0.3 && k < t + longest * 3).map((k) => ({ t: k })), 0.3);
    const out: Hit[] = [{ t, p: [plan.drop.x, drum.y, 0], index: 0, force: 1, ring: 0 }];
    for (const k of after) {
      if (out.length >= 4 || k.t - out[out.length - 1].t > longest) break;
      out.push({ t: k.t, p: [plan.drop.x + 0.12 * (out.length % 2 ? 1 : -1), drum.y, 0.1], index: 0, force: 0.85, ring: 0 });
    }
    return out;
  }
  /** is the heavy one on the drum? */
  const heavyOn = (t: number) => W.marbles.some((m) => m.r === RADIUS.drop && t > m.lands - 0.25 && t < m.legs[m.legs.length - 1].from + 0.02);

  /* ── kicks: a fall on the first of every few, bounces on the ones between ── */
  const kicks = thin([...(layers?.kick ?? [])].sort((x, y) => x - y).map((t) => ({ t })), 0.2).filter((k) => k.t < end - 0.15 && !heavyOn(k.t));
  const kickHits: Hit[] = kicks.map((k, i) => {
    const w = hash(i) * 6.28;
    const off = 0.18 + 0.3 * hash(i + 99);
    return { t: k.t, p: [drum.x + Math.cos(w) * off, drum.y, drum.z + Math.sin(w) * off * 0.7], index: 0, force: 0.55 + 0.3 * energyAt(k.t), ring: 0 };
  });
  let sideTurn = 0;
  const kickRuns = runs(kickHits, longest, 8, (h, soFar) => {
    const every = energyAt(h.t) > 0.78 ? 2 : 4;
    const s = a.sections.find((x) => h.t >= x.start - 0.05 && h.t < x.end - 0.05);
    const n = Math.round((h.t - (s?.start ?? 0)) / beat);
    return soFar >= every || (soFar > 1 && n % every === 0) || Math.abs(h.t - (s?.start ?? -9)) < 0.06;
  });
  const lastDrum = Math.max(0, ...kickHits.map((h) => h.t));
  const closing = end - lastDrum > bar * 2.5 ? Math.max(beat, end - bar * 1.25) : 0;
  kickRuns.forEach((run, i) => {
    const wait = gathering(run[0].t - beat);
    // the heavy one hangs over the middle: come down beside it
    const x = wait ? plan.drop.beside : run[0].p[0];
    run[0] = { ...run[0], p: [x, drum.y, front.z] };
    const last = i === kickRuns.length - 1 && !closing;
    sideTurn++;
    W.play({
      part: 'drum',
      hits: run,
      r: RADIUS.drum,
      body: 'heavy',
      tone: 1,
      arch: front,
      sides: wait ? [-1] : sideTurn % 2 ? [-1, 1] : [1, -1],
      well: wells[sideTurn % 2 ? 1 : 2],
      rest: last ? beat * 0.8 : 0,
    });
  });
  if (closing)
    W.play({ part: 'drum', hits: [{ t: closing, p: [drum.x, drum.y, front.z], index: 0, force: 0.7, ring: 0 }], r: RADIUS.drum, body: 'heavy', tone: 1, arch: front, sides: [-1, 1], well: wells[1], rest: beat * 0.9 });

  /* ── snares ── */
  const snares: Hit[] = thin([...(layers?.snare ?? [])].sort((x, y) => x - y).map((t) => ({ t })), 0.09).map(({ t }, i) => ({
    t,
    p: [board.x + (hash(i + 7) - 0.5) * board.w * 0.5, board.y, front.z + (hash(i + 31) - 0.5) * board.d * 0.35] as V3,
    index: 0,
    force: 0.5 + 0.4 * energyAt(t),
    ring: 0,
  }));
  runs(snares, longest * 0.92, 40, (_, soFar) => soFar > 24).forEach((run, i) => {
    run[0] = { ...run[0], p: [run[0].p[0], board.y, front.z] };
    W.play({ part: 'board', hits: run, r: RADIUS.board, body: 'colour', tone: 1 + (i % 2), arch: front, sides: [1], well: wells[3], hop: 0.6 });
  });

  /* ── hats: one bead running down the steps, a step a hit ── */
  const n = steps.at.length;
  const hats: Hit[] = thin([...(layers?.hat ?? [])].sort((x, y) => x - y).map((t) => ({ t })), 0.1).map(({ t }) => ({ t, p: steps.at[0], index: 0, force: 0.6, ring: 0 }));
  for (const run of runs(hats, longest * 0.85, n, () => false)) {
    // a short run takes the lower steps in bigger strides
    run.forEach((h, k) => {
      const i = run.length >= n ? k : Math.round((k * (n - 1)) / Math.max(1, n - 1));
      h.index = i;
      h.p = steps.at[i];
    });
    W.play({ part: 'steps', hits: run, r: RADIUS.steps, body: 'bead', tone: 0, arch: front, sides: [-1], well: wells[0], hop: 0.35, wait: 0.3 });
  }

  /* ── the melody on the tuned bars, placed by pitch ── */
  const lead = thin([...(layers?.lead ?? [])].filter((x) => x.v > 0.2 && x.t < end - beat).sort((x, y) => x.t - y.t), Math.max(0.15, beat * 0.45));
  const place = pitchPlace(lead, nBars);
  const melody: Hit[] = lead.map((x) => {
    const i = place(x.midi);
    return { t: x.t, p: bars.at[i], index: i, force: 0.45 + 0.4 * x.v, ring: clamp(x.end - x.t, 0.25, 3) };
  });
  const busy = (t: number) => strong.some((d) => t > d.t - 0.05 && t < d.t + beat * 1.9);
  // nothing new comes along the back beam while marbles gather under it; what is playing plays on
  const tunes = runs(
    melody.filter((h) => !busy(h.t)),
    longest,
    8,
    (h, soFar) => soFar >= 4 && !gathering(h.t) && Math.abs((h.t / bar) % 1) < 0.05,
  ).filter((run) => !gathering(run[0].t));
  // quiet stretches with nothing to play still get a marble a bar, on the bar line
  const played = [...melody, ...kickHits, ...snares].map((h) => h.t).sort((x, y) => x - y);
  for (const s of a.sections) {
    for (let t = s.start, k = 0; t < s.end - beat; t += bar, k++) {
      if (t < 0.05 || t > end - bar || played.some((x) => x > t - beat * 0.9 && x < t + bar * 0.9)) continue;
      if (strong.some((d) => t > d.gather + beat && t < d.t + bar)) continue;
      const chord = a.harmony?.chords.find((c) => t >= c.t - 0.05 && t < c.end);
      const top = chord && chord.root >= 0 ? Math.round((chord.root / 11) * (nBars - 1)) : Math.floor(hash(Math.round(t * 10)) * nBars);
      const dir = top > nBars / 2 ? -1 : 1;
      const run: Hit[] = Array.from({ length: k % 2 ? 3 : 1 }, (_, j) => {
        const i = clamp(top + dir * j * 2, 0, nBars - 1);
        return { t: t + j * beat, p: bars.at[i], index: i, force: 0.6 - 0.12 * j, ring: beat * 2.5 };
      });
      tunes.push(run);
    }
  }
  tunes
    .sort((x, y) => x[0].t - y[0].t)
    .forEach((run, i) => {
      const out = run[run.length - 1].p[0];
      W.play({
        part: 'bars',
        hits: run,
        r: RADIUS.bars,
        body: 'colour',
        tone: i % 4,
        arch: back,
        sides: run[0].p[0] < 0 ? [-1, 1] : [1, -1],
        well: wells[out < -2.6 ? 0 : out < 0 ? 1 : out < 2.6 ? 2 : 3],
        hop: 0.7,
      });
    });

  /* ── bass: the big ball rolls from stop to stop and knocks on the notes that matter ── */
  const knocks: Knock[] = [];
  for (const x of layers?.bass ?? []) {
    const gap = beat * (energyAt(x.t) > 0.78 ? 1.9 : 3.8);
    if (knocks.length && x.t - knocks[knocks.length - 1].t < Math.max(0.75, gap)) continue;
    knocks.push({ t: x.t, side: knocks.length % 2 ? -1 : 1, force: 0.5 + 0.5 * x.v });
  }

  // in order of time from here on, each strike still knowing its marble
  const order = W.marbles.map((_, i) => i).sort((x, y) => W.marbles[x].from - W.marbles[y].from);
  const marbles = order.map((i) => W.marbles[i]);
  const moved = new Map(order.map((i, k) => [i, k]));
  for (const p of Object.values(W.strikes)) {
    for (const k of p) k.marble = moved.get(k.marble)!;
    p.sort((x, y) => x.t - y.t);
  }

  /* ── the groove fills with marbles that have played, evenly over the song ── */
  const gone = W.marbles.filter((m) => m.body === 'colour' && m.to < end - bar * 1.5).sort((x, y) => x.to - y.to);
  const slots = Math.min(plan.groove.n, gone.length);
  const tally = Array.from({ length: slots }, (_, k) => {
    const m = gone[Math.floor(((k + 0.5) * gone.length) / slots)];
    return { t: m.to + beat * 0.5, tone: m.tone };
  });

  return { plan, gravity: g, beat, marbles, strikes: W.strikes, knocks, tally, drops: strong.map((d) => ({ t: d.t, letGo: d.letGo })) };
}

/** which bar a note strikes: the song's own range spread over the bars, low on the left */
function pitchPlace(notes: TrackNote[], n: number) {
  const s = notes.map((x) => x.midi).sort((x, y) => x - y);
  const lo = s[Math.floor(s.length * 0.04)] ?? 60;
  const hi = Math.max(lo + 5, s[Math.floor(s.length * 0.96)] ?? 72);
  return (midi: number) => clamp(Math.round(((midi - lo) / (hi - lo)) * (n - 1)), 0, n - 1);
}

/* ───────────────────────── reading it ───────────────────────── */

/** the press of a touch: in at vin, back out at vout, over `hold` seconds; 0 at both ends, below it between */
export function press(u: number, vin: number, vout: number, hold: number) {
  if (u <= 0 || u >= 1) return 0;
  return hold * (-vin * (u * u * u - 2 * u * u + u) + vout * (u * u * u - u * u));
}

const LEG_AT: V3 = [0, 0, 0];
/** where a marble is at time t (inside its life) */
export function marbleAt(m: Marble, t: number, g: number, out: V3 = LEG_AT): V3 {
  let i = m.legs.length - 1;
  while (i > 0 && t < m.legs[i].from) i--;
  const l = m.legs[i];
  if (l.kind === 'arch') return archPoint(l.arch, l.side, Math.max(0, alongAt(l, t)), m.r, out);
  out[0] = l.p[0];
  out[1] = l.p[1];
  out[2] = l.p[2];
  if (l.kind === 'air') {
    const u = t - l.from;
    out[0] += l.v[0] * u;
    out[1] += l.v[1] * u - (g * u * u) / 2;
    out[2] += l.v[2] * u;
  } else if (l.kind === 'touch') out[1] += press((t - l.from) / (l.to - l.from), l.vin, l.vout, l.to - l.from);
  return out;
}

/** a leg's distance along the arch, for how far a marble has turned */
export function rolled(m: Marble, t: number) {
  const l = m.legs[0];
  return l.kind === 'arch' ? Math.max(0, alongAt(l, t)) : 0;
}

/** the index of the last strike at or before t (-1: none yet) */
export function lastBefore(list: readonly { t: number }[], t: number) {
  let lo = 0;
  let hi = list.length - 1;
  let at = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].t <= t) {
      at = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return at;
}

/** the big ball on its rail: -1 at the left stop .. 1 at the right */
export function bassAt(s: Score, t: number) {
  const k = lastBefore(s.knocks, t);
  const now = s.knocks[k];
  const next = s.knocks[k + 1];
  if (!next) {
    // the last knock: it rolls off the stop a little and settles
    if (!now) return -1;
    const u = t - now.t;
    return now.side * (1 - 0.35 * (1 - Math.exp(-u * 0.9)));
  }
  const from = now ? now.side : -next.side;
  const start = now ? now.t : next.t - s.beat * 6;
  // a long wait is spent at the stop, and the ball sets off in time to be there
  const leave = Math.max(start, next.t - s.beat * 4);
  const u = clamp((t - leave) / Math.max(0.1, next.t - leave), 0, 1);
  // a shade slower in the middle, so it seems to lean into the knock
  const e = u + 0.09 * Math.sin(u * Math.PI * 2);
  const near = now && leave > start ? -0.05 * Math.sin(clamp((t - start) / (s.beat * 0.6), 0, 1) * Math.PI) : 0;
  return from + (next.side - from) * e + from * near;
}
