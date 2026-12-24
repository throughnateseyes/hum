/** The projection room's blocks: a wall cut into pieces, each hanging somewhere along the beam. */
import * as THREE from 'three';
import { dice, mix } from '../song';

export interface Block {
  /** its piece of the picture, 0..1: middle and size */
  x: number;
  y: number;
  w: number;
  h: number;
  /** how far along the beam it hangs when the wall is apart, 0..1 of the way from the lens to where the picture belongs */
  s: number;
  /** how thick it is (m) */
  d: number;
  /** how much it stands out of the wall when that is whole, 0..1 */
  out: number;
  seed: number;
}

/** the big picture's size in the room (m) for a clip of this shape */
export function pictureSize(aspect: number, tall: boolean): [number, number] {
  const a = Math.min(2.4, Math.max(0.5, aspect));
  const h = Math.min(6.6, Math.sqrt((tall ? 24 : 30) / a));
  return [h * a, h];
}

/** the wall cut again and again across its longer side, never into slivers */
export function cutWall(w: number, h: number, seed: number): Block[] {
  const out: Block[] = [];
  const cut = (x0: number, y0: number, x1: number, y1: number, k: number, deep: number) => {
    const bw = (x1 - x0) * w;
    const bh = (y1 - y0) * h;
    const big = Math.max(bw, bh);
    if (deep > 1 && (big < 1.15 || (big < 2.1 && dice(seed, k, 1) < 0.42))) {
      const n = out.length;
      const mid = Math.hypot((x0 + x1) / 2 - 0.5, (y0 + y1) / 2 - 0.5);
      // neighbours never hang at the same depth: that is what breaks the picture seen from the side
      const s = 0.46 + 0.52 * ((n * 0.6180339 + dice(seed, 3)) % 1) ** 0.8;
      out.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0, s, d: 0.22 + 0.5 * dice(seed, k, 5), out: dice(seed, k, 6) * (1 - 0.5 * mid), seed: dice(seed, k, 7) });
      return;
    }
    const u = 0.34 + 0.32 * dice(seed, k, 2);
    const across = bw * mix(0.8, 1.25, dice(seed, k, 3)) > bh;
    if (across) {
      cut(x0, y0, mix(x0, x1, u), y1, k * 2 + 1, deep + 1);
      cut(mix(x0, x1, u), y0, x1, y1, k * 2 + 2, deep + 1);
    } else {
      cut(x0, y0, x1, mix(y0, y1, u), k * 2 + 1, deep + 1);
      cut(x0, mix(y0, y1, u), x1, y1, k * 2 + 2, deep + 1);
    }
  };
  cut(0, 0, 1, 1, 0, 0);
  return out;
}

/** a cube whose points know their corner, so its edges keep the same soft break at any size; `position` is the normal */
export function blockGeometry(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1, 5, 5, 5);
  const p = g.attributes.position;
  const sign = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const v = [p.getX(i), p.getY(i), p.getZ(i)];
    const n = v.map((c) => Math.sign(c) * (Math.abs(c) > 0.4 ? 1 : Math.abs(c) > 0.2 ? 0.55 : 0));
    v.forEach((c, k) => (sign[i * 3 + k] = Math.sign(c) || 1));
    const l = Math.hypot(n[0], n[1], n[2]);
    p.setXYZ(i, n[0] / l, n[1] / l, n[2] / l);
  }
  g.setAttribute('aSign', new THREE.BufferAttribute(sign, 3));
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  return g;
}
