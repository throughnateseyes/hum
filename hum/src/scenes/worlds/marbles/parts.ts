/** The marble machine's shapes: everything that doesn't change while it plays, merged by what it is made of. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Arch, Plan, V3 } from './layout';

export type Stuff = 'metal' | 'wood' | 'dark' | 'body';

const plain = (g: THREE.BufferGeometry) => {
  const out = g.index ? g.toNonIndexed() : g;
  if (out !== g) g.dispose();
  for (const k of Object.keys(out.attributes)) if (k !== 'position' && k !== 'normal') out.deleteAttribute(k);
  return out;
};
export const box = (w: number, h: number, d: number, r: number, x = 0, y = 0, z = 0) => plain(new RoundedBoxGeometry(w, h, d, 4, Math.min(r, w / 2.01, h / 2.01, d / 2.01)).translate(x, y, z));
export const rod = (r: number, len: number, x: number, y: number, z: number, axis: 'x' | 'y' | 'z' = 'y', seg = 20) => {
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  if (axis === 'x') g.rotateZ(Math.PI / 2);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  return plain(g.translate(x, y, z));
};
const ring = (r: number, tube: number, x: number, y: number, z: number) => plain(new THREE.TorusGeometry(r, tube, 16, 96).rotateX(Math.PI / 2).translate(x, y, z));
const turned = (pts: [number, number][], x: number, y: number, z: number, seg = 96) =>
  plain(new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), seg).translate(x, y, z));

/** a beam bent into an arch: a soft-cornered bar swept along the inside line the marbles roll on */
function arch(a: Arch, depth: number, thick: number, foot: number): THREE.BufferGeometry {
  const path: [number, number, number, number][] = []; // x, y, and which way is out
  const bend = 28;
  for (const side of [-1, 1]) {
    const leg: [number, number, number, number][] = [
      [side * a.half, foot, side, 0],
      [side * a.half, a.top - a.bend, side, 0],
    ];
    for (let i = 1; i <= bend; i++) {
      const w = (i / bend) * (Math.PI / 2);
      leg.push([side * (a.half - a.bend + a.bend * Math.cos(w)), a.top - a.bend + a.bend * Math.sin(w), side * Math.cos(w), Math.sin(w)]);
    }
    path.push(...(side < 0 ? leg : leg.reverse()));
  }
  // its section: flat inside with a shallow channel the marbles hang in, soft corners
  const h = depth / 2;
  const c = 0.035;
  const sec: [number, number][] = [
    [0, -h + c],
    [0, -h * 0.5],
    [0.03, -h * 0.34],
    [0.03, h * 0.34],
    [0, h * 0.5],
    [0, h - c],
    [c, h],
    [thick - c, h],
    [thick, h - c],
    [thick, -h + c],
    [thick - c, -h],
    [c, -h],
  ];
  const pos: number[] = [];
  const nor: number[] = [];
  const at = (p: (typeof path)[number], s: [number, number]) => [p[0] + p[2] * s[0], p[1] + p[3] * s[0], a.z + s[1]];
  for (let j = 0; j < sec.length; j++) {
    const s0 = sec[j];
    const s1 = sec[(j + 1) % sec.length];
    const nx = -(s1[1] - s0[1]);
    const nz = s1[0] - s0[0];
    const l = Math.hypot(nx, nz) || 1;
    for (let i = 0; i < path.length - 1; i++) {
      const p = path[i];
      const q = path[i + 1];
      const quad = [at(p, s0), at(q, s0), at(q, s1), at(p, s0), at(q, s1), at(p, s1)];
      const dirs = [p, q, q, p, q, p];
      quad.forEach((v, k) => {
        pos.push(v[0], v[1], v[2]);
        nor.push((dirs[k][2] * nx) / l, (dirs[k][3] * nx) / l, nz / l);
      });
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

export function buildStill(plan: Plan): Record<Stuff, THREE.BufferGeometry> {
  const g: Record<Stuff, THREE.BufferGeometry[]> = { metal: [], wood: [], dark: [], body: [] };
  const { plinth, drum, board, steps, bars, bass, wells, wellR, groove } = plan;

  /* plinth: a thick slab on a recessed foot, with a groove let into its front edge */
  const deep = plinth.front - plinth.back;
  const mid = (plinth.front + plinth.back) / 2;
  const cut = groove.r * 1.25;
  const lip = plinth.front - (groove.z + cut);
  // behind the groove, in front of it, and its floor
  const backDepth = groove.z - cut - plinth.back;
  g.wood.push(box(plinth.half * 2, plinth.thick, backDepth, 0.05, 0, -plinth.thick / 2, plinth.back + backDepth / 2));
  g.wood.push(box(plinth.half * 2, plinth.thick, lip, 0.05, 0, -plinth.thick / 2, plinth.front - lip / 2));
  g.dark.push(box(plinth.half * 2 - 0.02, plinth.thick - groove.r * 1.35, cut * 2 + 0.1, 0.01, 0, -(plinth.thick + groove.r * 1.35) / 2, groove.z));
  g.dark.push(box(plinth.half * 2 - 1.1, 0.42, deep - 1.1, 0.02, 0, -plinth.thick - 0.2, mid));

  /* the arches */
  g.metal.push(arch(plan.front, 0.36, 0.14, -0.02), arch(plan.back, 0.36, 0.14, -0.02));
  for (const a of [plan.front, plan.back])
    for (const s of [-1, 1]) {
      // where the marbles come up out of the plinth
      g.dark.push(rod(0.3, 0.012, s * (a.half - 0.2), 0.004, a.z, 'y', 48));
      g.metal.push(ring(0.3, 0.02, s * (a.half - 0.2), 0.008, a.z));
    }

  /* the drum: a turned shell, a hoop, tension rods, three feet */
  const R = drum.r;
  const under = 0.3;
  g.body.push(
    turned(
      [
        [R - 0.12, under],
        [R - 0.02, under + 0.02],
        [R + 0.02, under + 0.1],
        [R + 0.03, drum.y - 0.2],
        [R + 0.0, drum.y - 0.08],
      ],
      drum.x,
      0,
      drum.z,
    ),
  );
  g.metal.push(
    turned(
      [
        [R + 0.005, drum.y - 0.02],
        [R + 0.02, drum.y + 0.035],
        [R + 0.075, drum.y + 0.045],
        [R + 0.1, drum.y + 0.01],
        [R + 0.1, drum.y - 0.13],
        [R + 0.07, drum.y - 0.16],
        [R + 0.02, drum.y - 0.16],
      ],
      drum.x,
      0,
      drum.z,
    ),
  );
  g.metal.push(ring(R + 0.03, 0.035, drum.x, under + 0.06, drum.z));
  for (let i = 0; i < 10; i++) {
    const w = ((i + 0.5) / 10) * Math.PI * 2;
    const x = drum.x + Math.cos(w) * (R + 0.095);
    const z = drum.z + Math.sin(w) * (R + 0.095);
    g.metal.push(rod(0.016, drum.y - under - 0.16, x, (drum.y + under - 0.12) / 2, z, 'y', 10));
    g.metal.push(rod(0.04, 0.12, x, drum.y - 0.13, z, 'y', 14));
  }
  for (let i = 0; i < 3; i++) {
    const w = Math.PI / 2 + (i / 3) * Math.PI * 2;
    g.dark.push(rod(0.07, under + 0.1, drum.x + Math.cos(w) * (R - 0.25), (under + 0.1) / 2, drum.z + Math.sin(w) * (R - 0.25), 'y', 20));
  }

  /* the board and the steps: on stands of their own, or, in a tall frame where the drum is right under
     them, on arms from the posts */
  const [s0, s1] = [steps.at[0], steps.at[steps.at.length - 1]];
  const shelf = board.y - board.h - 0.07;
  if (plan.tall) {
    const out = plan.front.half + 0.07;
    const x0 = board.x - board.w / 2 + 0.12;
    g.metal.push(rod(0.034, out - x0, (out + x0) / 2, shelf - 0.02, -0.6, 'x'), rod(0.034, 0.6, out, shelf - 0.02, -0.3, 'z'));
    for (const s of [-1, 1]) {
      const x = board.x + s * (board.w / 2 - 0.12);
      g.metal.push(rod(0.026, 0.95, x, shelf - 0.02, -0.125, 'z'));
      g.dark.push(box(0.09, 0.07, 0.62, 0.03, x, shelf + 0.035, 0));
    }
    // a sloping rail behind the steps, each step on a finger of its own
    const drop = 0.12;
    const slope = (s1[1] - s0[1]) / (s1[0] - s0[0]);
    const from: V3 = [s0[0] + 0.08, s0[1] - drop + 0.08 * slope, -0.46];
    const to: V3 = [-out, s1[1] - drop + (-out - s1[0]) * slope, -0.46];
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const rail = new THREE.CylinderGeometry(0.03, 0.03, len, 16);
    rail.rotateZ(Math.PI / 2 + Math.atan(slope));
    g.metal.push(plain(rail.translate((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, from[2])), rod(0.03, 0.46, -out, to[1], -0.23, 'z'));
    for (const [x, y] of steps.at) g.metal.push(rod(0.014, 0.52, x, y - drop, -0.2, 'z', 10), rod(0.014, drop - 0.04, x, y - drop / 2 - 0.02, 0, 'y', 10));
  } else {
    for (const s of [-1, 1]) {
      const x = board.x + s * (board.w / 2 - 0.07);
      g.metal.push(rod(0.035, shelf, x, shelf / 2, board.z, 'y'));
      g.dark.push(box(0.09, 0.07, board.d * 0.8, 0.03, x, shelf + 0.035, board.z));
      g.metal.push(rod(0.13, 0.03, x, 0.015, board.z, 'y', 32));
    }
    for (const [x, y, z] of steps.at) g.metal.push(rod(0.013, y - 0.05, x, (y - 0.05) / 2, z, 'y', 10));
    g.dark.push(box(Math.abs(s1[0] - s0[0]) + 0.34, 0.07, 0.26, 0.03, (s0[0] + s1[0]) / 2, 0.035, s0[2]));
  }

  /* stems for the bars */
  bars.at.forEach(([x, y, z], i) => {
    for (const s of [-1, 1]) {
      const at = z + s * bars.len[i] * 0.28;
      g.metal.push(rod(0.02, y - bars.h - 0.04, x, (y - bars.h - 0.04) / 2, at, 'y', 12));
      g.dark.push(rod(0.05, 0.06, x, y - bars.h - 0.03, at, 'y', 16));
      g.metal.push(rod(0.075, 0.03, x, 0.015, at, 'y', 24));
    }
  });

  /* the bass rail: two rods on low saddles */
  const gauge = bass.r * 0.5;
  const railY = bass.y;
  for (const s of [-1, 1]) g.metal.push(rod(0.03, bass.half * 2 + bass.r * 2 + 0.3, 0, railY, bass.z + s * gauge, 'x', 16));
  const saddles = plan.tall ? 3 : 5;
  for (let i = 0; i < saddles; i++) g.dark.push(box(0.12, railY, gauge * 2 + 0.16, 0.03, -bass.half + (2 * bass.half * i) / (saddles - 1), railY / 2 - 0.02, bass.z));

  /* wells */
  const seen = new Set<string>();
  for (const [x, , z] of wells) {
    if (seen.has(`${x}`)) continue;
    seen.add(`${x}`);
    g.dark.push(rod(wellR, 0.012, x, 0.004, z, 'y', 64));
    g.metal.push(ring(wellR, 0.032, x, 0.01, z));
  }

  const out = {} as Record<Stuff, THREE.BufferGeometry>;
  for (const k of Object.keys(g) as Stuff[]) {
    out[k] = mergeGeometries(g[k])!;
    for (const x of g[k]) x.dispose();
  }
  return out;
}

/** a tuned bar: a thick plate, held by two pins where it would move least */
export function barGeometry(w: number, h: number, len: number) {
  const bits = [box(w, h, len, 0.035, 0, -h / 2, 0)];
  for (const s of [-1, 1]) bits.push(rod(0.055, 0.05, 0, 0.008, s * len * 0.28, 'y', 24), rod(0.022, 0.07, 0, 0.012, s * len * 0.28, 'y', 12));
  const g = mergeGeometries(bits)!;
  for (const x of bits) x.dispose();
  return g;
}

/** the skin: a disc fine enough to take a dent */
export function skinGeometry(r: number) {
  const g = new THREE.RingGeometry(0.0001, r, 120, 44).rotateX(-Math.PI / 2);
  return g;
}

/** floor and wall in one sweep, far wider than the picture */
export function roomGeometry(floor: number) {
  const pts: [number, number, number, number][] = []; // z, y, normal z, normal y
  pts.push([60, floor, 0, 1], [-9, floor, 0, 1]);
  const r = 7;
  for (let i = 1; i <= 24; i++) {
    const w = (i / 24) * (Math.PI / 2);
    pts.push([-9 - r * Math.sin(w), floor + r * (1 - Math.cos(w)), Math.sin(w), Math.cos(w)]);
  }
  pts.push([-9 - r, floor + 70, 1, 0]);
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  pts.forEach(([z, y, nz, ny], i) => {
    for (const x of [-90, 90]) {
      pos.push(x, y, z);
      nor.push(0, ny, nz);
    }
    if (i) {
      const a = (i - 1) * 2;
      idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}
