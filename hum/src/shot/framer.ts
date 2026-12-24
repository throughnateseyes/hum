/**
 * How one shot of a clip is framed: where its camera points at every second of the clip (follow.ts) and
 * what is taken out of it to hold it steady (steady.ts). Worked out once for a shot, from what was seen in
 * the clip; nothing seen yet, or a point put there by hand: it stays on that point.
 */
import type { Sight, SightSource } from '../sight/types';
import { followOver, keptBy, pathAt, type Path } from './follow';
import { coverOf, type Aim } from './frame';
import { roomFor, steadyAt, steadyOver, type Steady } from './steady';
import { smooth } from './time';

/** the point a shot is framed on */
export interface Focus {
  x: number;
  y: number;
  /** who put it there: the person (it stays there), whoever watched the clip (it says which subject), or nobody */
  by?: 'hand' | 'seen';
}

export interface FramerOptions {
  /** keep the subject in the frame as it moves */
  follow: boolean;
  /** take the shake out of shaky clips */
  steady: boolean;
}

/** with less than the first to go by the frame stays on its focus; from the second on it is where the subject is; between the two, part of the way */
const FAINT = 0.2;
const CLEAR = 0.4;

export class Framer {
  readonly path: Path | null;
  readonly steady: Steady | null;
  private readonly room: number;
  /** the room its steadying needs when the whole picture shows */
  readonly roomAll: number;
  /** how much of what there is to see the frame keeps (null: not known) */
  readonly kept: { share: number; people: boolean } | null;

  constructor(
    s: Sight | null,
    readonly focus: Focus,
    /** the clip's and the frame's shape, the shot's push-in, and the seconds of the clip it shows */
    o: { picture: number; frame: number; zoom: number; from: number; to: number } & FramerOptions,
  ) {
    const [w, h] = coverOf(o.picture, o.frame).map((v) => v / Math.max(1, o.zoom));
    const path = s && o.follow && focus.by !== 'hand' ? followOver(s, o.from, o.to, { w, h }, { x: focus.x, y: focus.y, sure: focus.by === 'seen' ? 1 : 0 }) : null;
    const trust = path ? smooth(FAINT, CLEAR, path.sure) : 0;
    if (path && trust > 0 && trust < 1) {
      path.x.forEach((v, i) => (path.x[i] = focus.x + (v - focus.x) * trust));
      path.y.forEach((v, i) => (path.y[i] = focus.y + (v - focus.y) * trust));
    }
    this.path = trust > 0 ? path : null;
    this.steady = s && o.steady ? steadyOver(s, o.from, o.to) : null;
    this.room = this.steady ? roomFor(this.steady, w, h) : 1;
    this.roomAll = this.steady ? roomFor(this.steady, 1, 1) : 1;
    this.kept = s ? keptBy(s, this.path, focus, o.from, o.to, { w, h }) : null;
  }

  /** where the camera points at a second of the clip, with the room its steadying needs */
  aimAt(second: number, out: Aim = { x: 0.5, y: 0.5 }): Aim {
    const p = this.path ? pathAt(this.path, second) : this.focus;
    out.x = p.x;
    out.y = p.y;
    out.dx = out.dy = out.turn = 0;
    out.room = this.room;
    out.mx = this.steady?.mx ?? 0;
    out.my = this.steady?.my ?? 0;
    return out;
  }

  /** the same, with the shake of the frame on screen (`shown`: its second) taken out */
  heldAt(second: number, shown: { at: number; between: boolean }, picture: number, out?: Aim): Aim {
    const aim = this.aimAt(second, out);
    if (!this.steady) return aim;
    const o = steadyAt(this.steady, shown.at, shown.between);
    aim.dx = o.x / picture;
    aim.dy = o.y;
    aim.turn = o.turn;
    return aim;
  }
}

/** the framing of a shot's clip as it stands, made again when more is known or something was changed */
export class Framing {
  private made: { key: string; framer: Framer } | null = null;

  get key(): string {
    return this.made?.key ?? '';
  }

  /** the shot comes on screen: what has been learnt since it was first framed may be used */
  begin() {
    if (this.made?.key.endsWith('|0')) this.made = null;
  }

  /** `hold`: the shot is on screen and playing: what is learnt of the clip now waits for the next one, so the frame never jumps */
  of(src: SightSource | null | undefined, focus: Focus, o: { picture: number; frame: number; zoom: number; from: number; to: number } & FramerOptions, hold: boolean): Framer {
    const wants = !!src && (o.steady || o.follow);
    const has = wants && src.has(o.from, o.to);
    const plain = `${focus.x.toFixed(4)}|${focus.y.toFixed(4)}|${focus.by ?? ''}|${o.zoom.toFixed(3)}|${o.follow}|${o.steady}|${o.from.toFixed(3)}|${o.to.toFixed(3)}`;
    const key = `${plain}|${has ? 1 : 0}`;
    if (this.made && (this.made.key === key || (hold && has && this.made.key === `${plain}|0`))) return this.made.framer;
    const framer = new Framer(has ? src.get(o.from, o.to) : null, { ...focus }, o);
    this.made = { key, framer };
    return framer;
  }
}
