/** The night square's shapes and where they stand, for a wide frame or a tall one and for the shape of the clip. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { dice } from '../song';
import { MAX_SCREENS } from './shaders';

export interface Screen {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  /** turned toward the middle of the square (radians) */
  yaw: number;
}
export interface Box {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  /** 0 a building, 1 painted steel */
  kind: 0 | 1;
  /** share of its windows with someone still up */
  lit: number;
  seed: number;
  yaw: number;
}
export interface Square {
  /** the first is the big one; the rest come on at the drops, in this order */
  screens: Screen[];
  boxes: Box[];
}

/** how big the big screen is for a picture of this shape (m) */
export function bigScreen(aspect: number): [number, number] {
  const a = Math.min(2.4, Math.max(0.5, aspect));
  let h = Math.sqrt(150 / a);
  h = Math.min(13.5, h);
  return [h * a, h];
}

export function squareFor(aspect: number, tall: boolean): Square {
  const [W, H] = bigScreen(aspect);
  const g = W / 2;
  const base = tall ? 2 : 2.1;
  const top = base + H;
  const screens: Screen[] = [{ x: 0, y: base + H / 2, z: 0, w: W, h: H, yaw: 0 }];
  const add = (x: number, y: number, z: number, w: number, h: number, yaw: number) => screens.push({ x, y, z, w, h, yaw });
  if (tall) {
    // a tall frame: the screens stand on one another, with narrow ones down the sides
    const h2 = Math.min(W * 0.56, 8.5);
    add(0, top + 0.7 + h2 / 2, 0.1, W, h2, 0);
    add(-(g + 1.9), base + 6.6, 5, 2.7, 8.6, 0.3);
    add(g + 2.1, base + 7.8, 6.5, 2.9, 9.4, -0.32);
    const h3 = W * 0.4;
    add(-W * 0.18, top + 1.6 + h2 + h3 / 2, -0.6, W * 0.62, h3, 0);
    add(g + 3.6, base + 4.2, 17, 3.6, 6.4, -0.5);
    add(-(g + 3.8), base + 5.6, 19, 3.6, 7.6, 0.5);
    add(W * 0.36, top + 4.2 + h2 + h3 / 2, -3, W * 0.4, W * 0.62, 0);
  } else {
    add(-(g + 4.7), 9.1, 6.5, 4.3, 7.7, 0.32);
    add(g + 5.3, 10.4, 8.5, 4.6, 8.2, -0.34);
    add(W * 0.1, top + 2.7, 0.3, Math.max(7.5, W * 0.62), 3.6, 0);
    add(-(g + 9.6), 15.4, 1.5, 7.2, 4.1, 0.22);
    add(g + 9, 4.5, 3.5, 6.2, 3.6, -0.26);
    add(-(g + 9.2), 6.2, 18, 5.4, 6.8, 0.52);
    add(g + 10, 17.6, 0, 6.8, 5, -0.2);
    add(g + 10.4, 8.4, 23, 5, 8.6, -0.56);
  }
  screens.length = Math.min(screens.length, MAX_SCREENS);

  const boxes: Box[] = [];
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, lit: number, seed: number, yaw = 0, kind: 0 | 1 = 0) => boxes.push({ x, y: y + h / 2, z, w, h, d, kind, lit, seed, yaw });
  // the block the big screen hangs on, and the ones round the square
  const face = g + (tall ? 5.2 : 13.8);
  box(-1.5, 0, -8.2, W + 8, top + (tall ? 26 : 9), 15, 0, 0.31);
  for (const [s, side] of [
    [-1, 0],
    [1, 1],
  ] as const) {
    let z = -7;
    for (let k = 0; k < 5; k++) {
      const len = 11 + 8 * dice(side, k, 1);
      const back = 1.6 * dice(side, k, 2);
      const h = (tall ? 26 : 17) + 17 * dice(side, k, 3);
      const deep = 16;
      box(s * (face + back + deep / 2), 0, z + len / 2, deep, h, len - 0.5, 0.05 + 0.08 * dice(side, k, 4), dice(side, k, 5));
      z += len;
    }
  }
  // the town behind
  for (let k = 0; k < 16; k++) {
    const x = (k / 15 - 0.5) * 150;
    const h = 18 + 40 * dice(k, 7) ** 2 + (Math.abs(x) < 20 ? 8 : 0);
    box(x + 5 * dice(k, 8), 0, -34 - 34 * dice(k, 9), 9 + 9 * dice(k, 10), h, 9, 0.12 + 0.2 * dice(k, 11), dice(k, 12));
  }
  // each screen's frame, and an arm back to the wall
  screens.forEach((s, i) => {
    const n: [number, number] = [Math.sin(s.yaw), Math.cos(s.yaw)];
    const deep = i ? 0.45 : 0.8;
    boxes.push({ x: s.x - n[0] * (deep / 2 + 0.03), y: s.y, z: s.z - n[1] * (deep / 2 + 0.03), w: s.w + (i ? 0.22 : 0.36), h: s.h + (i ? 0.22 : 0.36), d: deep, kind: 1, lit: 0, seed: i, yaw: s.yaw });
    if (i && Math.abs(s.yaw) > 0.01) {
      const out = Math.sign(s.x);
      const reach = Math.max(0.5, face + 1 - Math.abs(s.x));
      for (const up of [-0.32, 0.32]) boxes.push({ x: s.x + (out * reach) / 2, y: s.y + up * s.h, z: s.z - n[1] * 0.5, w: reach, h: 0.16, d: 0.16, kind: 1, lit: 0, seed: i, yaw: 0 });
    }
  });
  return { screens, boxes };
}

/** a person in a long coat under an umbrella, 1.72 m tall, back to +z; `aPart` says which piece a point is of */
export function folkGeometry(): THREE.BufferGeometry {
  const tag = (g: THREE.BufferGeometry, part: number) => {
    const out = g.index ? g.toNonIndexed() : g;
    out.deleteAttribute('uv');
    out.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(out.attributes.position.count).fill(part), 1));
    return out;
  };
  const pts = (list: [number, number][]) => list.map(([x, y]) => new THREE.Vector2(x, y));
  const coat = new THREE.LatheGeometry(pts([[0.02, 0.5], [0.25, 0.48], [0.235, 0.75], [0.2, 1.0], [0.215, 1.22], [0.215, 1.34], [0.17, 1.43], [0.07, 1.48], [0.06, 1.54]]), 18);
  coat.scale(1.08, 1, 0.72);
  const legs = [-1, 1].map((s) => {
    const l = new THREE.CylinderGeometry(0.075, 0.055, 0.56, 8);
    l.translate(s * 0.1, 0.28, 0);
    return l;
  });
  const shoes = [-1, 1].map((s) => {
    const l = new THREE.SphereGeometry(0.08, 8, 6);
    l.scale(0.9, 0.7, 1.7);
    l.translate(s * 0.1, 0.05, -0.05);
    return l;
  });
  const head = new THREE.SphereGeometry(0.112, 14, 10);
  head.scale(0.92, 1.12, 1);
  head.translate(0, 1.62, 0);
  // the canopy: eight ribs, the cloth hanging in between them
  const seg = 48;
  const rows = 8;
  const pos: number[] = [];
  const at = (i: number, j: number): [number, number, number] => {
    const a = (i / seg) * Math.PI * 2;
    const u = j / rows;
    const between = Math.abs(Math.sin(a * 4));
    const r = 0.62 * Math.sin(u * 1.2) * (1.07 - 0.075 * between * u);
    const y = 2.1 - 0.62 * (1 - Math.cos(u * 1.2)) * 0.62 + 0.035 * between * u * u;
    return [0.12 + r * Math.cos(a), y, r * Math.sin(a)];
  };
  for (let i = 0; i < seg; i++)
    for (let j = 0; j < rows; j++) {
      const a = at(i, j);
      const b = at(i + 1, j);
      const c = at(i + 1, j + 1);
      const d = at(i, j + 1);
      pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  const canopy = new THREE.BufferGeometry();
  canopy.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  canopy.computeVertexNormals();
  const shaft = new THREE.CylinderGeometry(0.008, 0.008, 1.06, 5);
  shaft.translate(0.12, 1.62, 0);
  const all = [tag(coat, 0), ...legs.map((l) => tag(l, 0)), ...shoes.map((l) => tag(l, 0)), tag(head, 0), tag(canopy, 1), tag(shaft, 2)];
  const out = mergeGeometries(all)!;
  for (const g of [...all, coat, head, shaft, ...legs, ...shoes]) g.dispose();
  return out;
}
