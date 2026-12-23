/**
 * The marble machine without an analysis (microphone, tab audio). Nobody knows the song's hits, but the
 * tempo is known, so the beats to come can be guessed: a bar at a time is written a few beats ahead, with
 * more in it the louder the music is now. A marble let go now still lands on the beat it was meant for.
 */
import type { FrameContext } from '../../../core/types';
import type { Plan } from './layout';
import { gravityFor, hash, Writer, type Score } from './score';

/** how many beats ahead a bar is written: long enough for a marble to climb the arch */
const AHEAD = 7;

export class LiveScore {
  private score: Score | null = null;
  private writer: Writer | null = null;
  /** when the next bar to write begins (s on the scene's own clock) */
  private next = 0;
  private bar = 0;

  at(frame: FrameContext, plan: Plan): Score {
    const now = frame.time;
    const a = frame.audio;
    const beat = 60 / Math.max(60, Math.min(190, a.bpm || 110));
    // a new tempo or a new frame shape: start over
    if (!this.score || !this.writer || this.score.plan !== plan || Math.abs(this.score.beat / beat - 1) > 0.04 || now < this.next - 60) {
      const g = gravityFor(60 / beat);
      this.writer = new Writer(plan, g, beat);
      this.score = { plan, gravity: g, beat, marbles: this.writer.marbles, strikes: this.writer.strikes, knocks: [], tally: [], drops: [] };
      this.next = now + (1 - a.beatPhase) * beat + 2 * beat;
      this.bar = 0;
    }
    const s = this.score;
    // keep to the beat as it is heard: nudge the bars not yet written
    const drift = ((((this.next - now) / beat - (1 - a.beatPhase)) % 1) + 1.5) % 1;
    this.next -= (drift - 0.5) * beat * 0.1;
    while (this.next < now + AHEAD * beat) this.write(plan, beat, frame.feel.intensity);
    // forget what has long gone
    if (this.writer.marbles.length > 260) {
      const drop = this.writer.marbles.findIndex((m) => m.to > now - 4);
      if (drop > 60) {
        this.writer.marbles.splice(0, drop);
        for (const list of Object.values(this.writer.strikes)) {
          const k = list.findIndex((x) => x.t > now - 4 && x.marble >= drop);
          list.splice(0, k < 0 ? list.length : k);
          for (const x of list) x.marble -= drop;
        }
        this.writer.forget(now - 4);
      }
    }
    return s;
  }

  private write(plan: Plan, beat: number, big: number) {
    const W = this.writer!;
    const s = this.score!;
    const t = this.next;
    const n = this.bar++;
    const { drum, board, bars, steps, wells, front, back } = plan;
    const on = (k: number) => t + k * beat;
    const kicks = big > 0.3 ? [0, 1, 2, 3] : [0];
    W.play({
      part: 'drum',
      hits: kicks.map((k) => ({ t: on(k), p: [drum.x + (k ? (hash(n * 4 + k) - 0.5) * 0.7 : 0), drum.y, k ? (hash(n * 7 + k) - 0.5) * 0.5 : 0], index: 0, force: 0.5 + 0.35 * big, ring: 0 })),
      r: 0.31,
      body: 'heavy',
      tone: 1,
      arch: front,
      sides: n % 2 ? [-1] : [1],
      well: wells[n % 2 ? 1 : 2],
    });
    if (big > 0.35)
      for (const k of [1, 3])
        W.play({ part: 'board', hits: [{ t: on(k), p: [board.x + (hash(n + k) - 0.5) * 0.5, board.y, 0], index: 0, force: 0.7, ring: 0 }], r: 0.2, body: 'colour', tone: k % 2, arch: front, sides: [1], well: wells[3] });
    if (big > 0.55) {
      const hits = steps.at.slice(0, 8).map((p, i) => ({ t: on(i / 2), p, index: i, force: 0.6, ring: 0 }));
      W.play({ part: 'steps', hits, r: 0.105, body: 'bead', tone: 0, arch: front, sides: [-1], well: wells[0], hop: 0.35 });
    }
    const first = Math.floor(hash(n * 13) * bars.at.length);
    const dir = first > bars.at.length / 2 ? -1 : 1;
    const tune = (big > 0.45 ? [0, 1, 2, 3] : [0, 2]).slice(0, big > 0.2 ? 4 : 1).map((k, j) => {
      const i = Math.max(0, Math.min(bars.at.length - 1, first + dir * j * (1 + (n % 2))));
      return { t: on(k), p: bars.at[i], index: i, force: 0.6, ring: beat * 1.5 };
    });
    // a bounce across two beats would leave the picture: only neighbours in time share a marble
    const runs = big > 0.45 ? [tune] : tune.map((x) => [x]);
    runs.forEach((hits, i) => W.play({ part: 'bars', hits, r: 0.18, body: 'colour', tone: (n + i) % 4, arch: back, sides: hits[0].p[0] < 0 ? [-1, 1] : [1, -1], well: wells[hits[hits.length - 1].p[0] < 0 ? 1 : 2] }));
    for (const list of Object.values(W.strikes)) list.sort((x, y) => x.t - y.t);
    s.knocks.push({ t, side: n % 2 ? 1 : -1, force: 0.7 });
    if (s.knocks.length > 60) s.knocks.splice(0, 40);
    s.tally = Array.from({ length: Math.min(plan.groove.n, n >> 1) }, (_, i) => ({ t: s.tally[i]?.t ?? t, tone: i % 4 }));
    this.next = t + 4 * beat;
  }
}
