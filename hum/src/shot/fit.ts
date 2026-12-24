/**
 * A picture of quite another shape than the frame (a tall clip in a wide video, a wide one in a tall one, a
 * square photo): filling the frame with it shows a third of it, blown up. Where that would lose what it is
 * of, or go soft, it is laid out instead, as a page would:
 *
 *   pair   the whole picture along one side of the frame, and beside it a closer look at its subject
 *   mat    the picture alone, hung on a flat ground of its own colours, for short quiet moments
 *
 * Filling the frame is nearly always better. This is for when the crop really loses the picture.
 */
import * as THREE from 'three';
import type { MomentId } from '../moments';
import type { Bed } from './kit';
import { Flat, frameSize, MASK_A, TONE } from './kit';
import type { Scheme } from './palette';
import { coverOf } from './frame';
import { unit } from './treatments/common';

export interface FitPlan {
  kind: 'pair' | 'mat';
  /** the whole picture, and the closer look (pair); boxes in the frame, 0..1 from the bottom left */
  whole: [number, number, number, number];
  close: [number, number, number, number] | null;
  /** the closer look's push-in */
  zoom: number;
}

export interface FitQuestion {
  picture: number;
  frame: number;
  zoom: number;
  /** how much of what there is to see the filled frame keeps, and whether that is people (follow.ts) */
  kept: { share: number; people: boolean };
  /** how much larger than life the filled frame draws the picture's own pixels */
  larger: number;
  moment: MomentId | undefined;
  /** seconds it is on screen: too short to read two pictures, it fills */
  length: number;
  layout: number;
}

const QUIET: (MomentId | undefined)[] = ['hush', 'aftermath', 'ache', 'held'];

/** how to lay a picture out, or null: it fills the frame */
export function fitFor(q: FitQuestion): FitPlan | null {
  const [w, h] = coverOf(q.picture, q.frame);
  const shown = Math.min(w, h) / Math.max(1, q.zoom);
  if (shown > 0.62 || q.length < 1.1) return null;
  const wide = q.picture > q.frame;
  const lost = 1 - q.kept.share - (q.kept.people ? 0.08 : 0);
  const soft = Math.min(1, Math.max(0, (q.larger - 1.5) / 1.1));
  // a wide picture stands a tall crop well (a street, a crowd: there is as much in every part of it); a tall
  // one cut to a wide strip loses the top of everything
  if (lost + soft * 0.2 < (wide ? 0.84 : 0.7)) return null;
  // and not every time: the same page over and over is no answer either
  if (unit(q.layout, 67) < 0.25) return null;
  if (q.length < 5 && (QUIET.includes(q.moment) || unit(q.layout, 53) < 0.2)) {
    // it may lose a little of its long side, so it doesn't hang there as a strip
    const shape = wide ? Math.max(q.frame * 1.3, q.picture * 0.66) : Math.min(q.frame / 1.3, q.picture * 1.2);
    const [bw, bh] = wide ? [0.86, (0.86 * q.frame) / shape] : [(0.88 * shape) / q.frame, 0.88];
    // a tall frame hangs it a little above the middle, a wide one off to a side
    const x = wide ? (1 - bw) / 2 : [0.5, 0.36, 0.64][Math.floor(unit(q.layout, 59) * 3)] - bw / 2;
    const y = wide ? 0.54 - bh / 2 : (1 - bh) / 2;
    return { kind: 'mat', whole: [x, y, bw, bh], close: null, zoom: 1 };
  }
  const first = unit(q.layout, 61) < 0.5;
  const gap = 0.012;
  if (wide) {
    const bh = q.frame / q.picture;
    const gy = gap * q.frame;
    const rest = 1 - bh - gy;
    return { kind: 'pair', whole: [0, first ? 1 - bh : 0, 1, bh], close: [0, first ? 0 : bh + gy, 1, rest], zoom: 1.2 };
  }
  const bw = q.picture / q.frame;
  const gx = gap / q.frame;
  const rest = 1 - bw - gx;
  return { kind: 'pair', whole: [first ? 0 : 1 - bw, 0, bw, 1], close: [first ? bw + gx : 0, 0, rest, 1], zoom: 1.3 };
}

/** draws a plan's ground, and cuts its second picture out of the bed */
export class FitShape {
  readonly object = new THREE.Group();
  readonly mask = new THREE.Group();
  private readonly cut = new Flat(this.mask, MASK_A, 'rect', 1);
  private readonly ground = [0, 1, 2, 3].map(() => new Flat(this.object, '#000000', 'rect', 2));

  constructor(
    readonly plan: FitPlan,
    scheme: Scheme,
    private readonly aspect: number,
  ) {
    // a picture taken at night hangs on the dark: a white page round it would be all anyone sees
    const bright = (scheme.cuts[0] + scheme.cuts[1]) / 2 > 0.42;
    const c = plan.kind === 'mat' && bright ? scheme.paper : scheme.ink;
    for (const g of this.ground) g.color(c);
  }

  /** `ride`: how far the frame's camera stands off, against its usual place: the layout doesn't ride its pushes, the pictures in it do */
  update(bed: Bed, ride: number) {
    this.object.scale.setScalar(ride);
    this.mask.scale.setScalar(ride);
    const { halfW: W, halfH: H } = frameSize(this.aspect);
    const at = (u: number, v: number) => [u * 2 * W - W, v * 2 * H - H] as const;
    const box = (f: Flat, x0: number, y0: number, x1: number, y1: number) => f.rect(...at(x0, y0), ...at(x1, y1));
    const { whole: a, close: b, zoom } = this.plan;
    // (the frame's own edge is past the picture's by a hair, so no line of the bed shows there)
    const far = 0.01;
    if (!b) {
      bed.rect[0].set(...a);
      box(this.ground[0], -far, -far, 1 + far, a[1]);
      box(this.ground[1], -far, a[1] + a[3], 1 + far, 1 + far);
      box(this.ground[2], -far, a[1], a[0], a[1] + a[3]);
      box(this.ground[3], a[0] + a[2], a[1], 1 + far, a[1] + a[3]);
      return;
    }
    bed.rect[0].set(...b);
    bed.zoom[0] = zoom;
    bed.rect[1].set(...a);
    bed.tone[1] = TONE.clean;
    const beside = a[3] > 0.999;
    const gap = beside ? 1 - a[2] - b[2] : 1 - a[3] - b[3];
    // the cut runs along the middle of the gap, under the ground drawn there
    if (beside) {
      const left = a[0] < 0.001;
      const edge = left ? a[2] : a[0] - gap;
      box(this.cut, left ? -far : edge + gap / 2, -far, left ? edge + gap / 2 : 1 + far, 1 + far);
      box(this.ground[0], edge, -far, edge + gap, 1 + far);
    } else {
      const low = a[1] < 0.001;
      const edge = low ? a[3] : a[1] - gap;
      box(this.cut, -far, low ? -far : edge + gap / 2, 1 + far, low ? edge + gap / 2 : 1 + far);
      box(this.ground[0], -far, edge, 1 + far, edge + gap);
    }
  }

  dispose() {
    this.cut.dispose();
    for (const g of this.ground) g.dispose();
  }
}
