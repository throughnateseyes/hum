/**
 * The bones of a letter: the few strokes a hand makes, in the order and the direction it makes them, written down
 * short enough to be drawn by thinking about them. A letter is
 *
 *   [width, 'stroke | stroke | dot', flags]
 *
 * and a stroke is the places the pen goes through: `x,y` with y UP from the baseline (a capital is 100).
 *   a space between two places   a curve, round and full (as METAFONT finds it)
 *   ' - '                        a straight line
 *   ^ v < >  or  @35             which way the pen moves there (up, down, left, right, or degrees, 90 = up)
 *   v/@20                        arrives one way, leaves another: a corner
 *   !                            this end is inside another stroke: nothing is made of it
 *   ~                            the same, and it starts thin, as an arch springs from its stem
 *   *0.7 at the front            a stroke this much thinner than the hand's own (*1>0.5: thinning as it goes)
 *   o1,92                        a dot;  ,1,8  a comma whose head is there
 *
 * x is measured between the MIDDLES of the strokes (so a fatter pen makes a wider letter, not a fuller one),
 * y between their OUTSIDES (so a letter is as high as it should be, whatever it is written with).
 *   flags: 3 three strokes above one another (they are kept thin enough to leave holes), m many stems
 */
export type Bones = [number, string, string?];
/** a letter, or two or three ways this hand has of making it */
export type Table = Record<string, Bones | Bones[]>;

export type XYy = [number, number];
/** a piece of a stroke without corners: points close together, in letter units, y up */
export type Run = XYy[];
export interface Stroke {
  kind: 'stroke' | 'dot' | 'comma';
  runs: Run[];
  /** thinner or thicker than the hand's own, where it begins and where it ends */
  k: XYy;
  start: End;
  end: End;
}
/** how a stroke ends: free (the hand's own way), inside another stroke, or springing thin from it */
export interface End {
  joined: boolean;
  thin: boolean;
  /** free ends: how much farther it goes so its outside, not its middle, is where it was asked to be */
  on: number;
}

interface Node {
  x: number;
  y: number;
  in?: XYy;
  out?: XYy;
  /** ^ v < >: along the page, not merely some angle */
  square: [boolean, boolean];
  straight: boolean;
  joined: boolean;
  thin: boolean;
}

const WAYS: Record<string, number> = { '>': 0, '^': 90, '<': 180, v: 270 };
const NODE = /^(-?[\d.]+),(-?[\d.]+)([<>^v]|@-?[\d.]+)?(?:\/([<>^v]|@-?[\d.]+))?([!~])?$/;
const way = (s: string | undefined): XYy | undefined => {
  if (!s) return undefined;
  const a = ((s in WAYS ? WAYS[s] : Number(s.slice(1))) * Math.PI) / 180;
  return [Math.cos(a), Math.sin(a)];
};
const isSquare = (s: string | undefined) => !!s && s in WAYS;

interface Read {
  kind: Stroke['kind'];
  k: XYy;
  nodes: Node[];
}
const known = new Map<string, Read[]>();
export function read(text: string): Read[] {
  let r = known.get(text);
  if (!r) known.set(text, (r = text.split('|').map((s) => readStroke(s.trim()))));
  return r;
}
function readStroke(s: string): Read {
  let k: XYy = [1, 1];
  const nodes: Node[] = [];
  if (s[0] === '*') {
    const at = s.indexOf(' ');
    const [a, b = a] = s.slice(1, at).split('>').map(Number);
    k = [a, b];
    s = s.slice(at + 1).trim();
  }
  const kind = s[0] === 'o' ? 'dot' : s[0] === ',' ? 'comma' : 'stroke';
  if (kind !== 'stroke') s = s.slice(1);
  for (const t of s.split(/\s+/)) {
    if (t === '-') {
      if (nodes.length) nodes[nodes.length - 1].straight = true;
      continue;
    }
    const m = NODE.exec(t);
    if (!m) throw new Error(`hands: can't read "${t}" in "${s}"`);
    const into = way(m[3]);
    nodes.push({ x: Number(m[1]), y: Number(m[2]), in: into, out: way(m[4]) ?? into, square: [isSquare(m[3]), isSquare(m[4] ?? m[3])], straight: false, joined: !!m[5], thin: m[5] === '~' });
  }
  return { kind, k, nodes };
}

/** the heights a hand writes between */
export interface Heights {
  x: number;
  up: number;
  down: number;
}
export interface Setting extends Heights {
  /** page units a unit of x */
  sx: number;
  /** half the thickness of a stroke that runs across, and of one that runs down */
  halfAcross: number;
  halfDown: number;
  /** 1: rounds are circles, more: squarer */
  round: number;
  /** degrees */
  slant: number;
  small: boolean;
  /** how far round letters reach past the lines */
  over: number;
  /** ends go on past the last point (a flat brush) or stop round on it (a pen) */
  reach: boolean;
  /** moves a point a little: the same for every stroke through it */
  shift: (x: number, y: number) => XYy;
}

const sub = (a: XYy, b: XYy): XYy => [a[0] - b[0], a[1] - b[1]];
const len = (a: XYy) => Math.hypot(a[0], a[1]);
const unit = (a: XYy): XYy => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l];
};

/** where the middle of a stroke has to run for its outside to touch the lines */
function inset(y: number, s: Setting): number {
  const h = s.halfAcross;
  const top = s.small ? s.x : 100;
  if (y < 0) return y + h;
  if (y <= top) return h + (y / top) * (top - 2 * h);
  // above it, straight on: an ascender ends at its own height less half a stroke
  return y - h;
}

/** a cubic from a to b that leaves by u and arrives by v */
function curve(a: XYy, b: XYy, u: XYy, v: XYy, square: boolean, round: number): [XYy, XYy] {
  const d = sub(b, a);
  if (square && Math.abs(u[0] * v[0] + u[1] * v[1]) < 0.01) {
    // a quarter of an oval, or of something squarer
    const k = Math.min(0.98, 0.5523 * round);
    const p = Math.abs(d[0] * u[0] + d[1] * u[1]) * k;
    const q = Math.abs(d[0] * v[0] + d[1] * v[1]) * k;
    return [[a[0] + u[0] * p, a[1] + u[1] * p], [b[0] - v[0] * q, b[1] - v[1] * q]];
  }
  // Hobby's rule for a curve with nothing forced about it
  const chord = Math.atan2(d[1], d[0]);
  const turn = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
  const th = turn(Math.atan2(u[1], u[0]) - chord);
  const ph = turn(chord - Math.atan2(v[1], v[0]));
  const f = (t: number, p: number) =>
    (2 + Math.SQRT2 * (Math.sin(t) - Math.sin(p) / 16) * (Math.sin(p) - Math.sin(t) / 16) * (Math.cos(t) - Math.cos(p))) / (3 * (1 + 0.618 * Math.cos(t) + 0.382 * Math.cos(p)));
  const l = len(d) * Math.min(1.12, round);
  const p = Math.min(1.6, Math.max(0.1, f(th, ph))) * l;
  const q = Math.min(1.6, Math.max(0.1, f(ph, th))) * l;
  return [[a[0] + u[0] * p, a[1] + u[1] * p], [b[0] - v[0] * q, b[1] - v[1] * q]];
}

/** the way through m of the circle through all three */
function through(a: XYy, m: XYy, b: XYy): XYy {
  const p = sub(m, a);
  const q = sub(b, m);
  const lp = p[0] ** 2 + p[1] ** 2 || 1;
  const lq = q[0] ** 2 + q[1] ** 2 || 1;
  return unit([p[0] / lp + q[0] / lq, p[1] / lp + q[1] / lq]);
}
/** v mirrored in the chord: a circle's arc leaves as it arrives */
function mirror(chord: XYy, v: XYy): XYy {
  const c = unit(chord);
  const d = v[0] * c[0] + v[1] * c[1];
  return [2 * d * c[0] - v[0], 2 * d * c[1] - v[1]];
}

export function strokesOf(bones: Bones, s: Setting): Stroke[] {
  const lean = Math.tan((s.slant * Math.PI) / 180);
  const slanted = (p: XYy): XYy => [p[0] + lean * p[1], p[1]];
  return read(bones[1]).map((r): Stroke => {
    const top = s.small ? s.x : 100;
    const n = r.nodes.length;
    // a free end that comes down on a line: its own middle is on the line, so two that meet there meet exactly
    const lands = (i: number): boolean => {
      const q = r.nodes[i];
      if (!s.reach || q.joined || (i !== 0 && i !== n - 1) || n < 2) return false;
      const o = r.nodes[i ? i - 1 : 1];
      const w = i ? q.in : q.out;
      const [dx, dy] = (i ? o.straight : q.straight) || !w ? [(q.x - o.x) * s.sx, q.y - o.y] : w;
      return Math.abs(dy) > Math.abs(dx) * 0.6;
    };
    const place = (q: Node, i: number): XYy => {
      let y = r.kind === 'stroke' && !lands(i) ? inset(q.y, s) : q.y;
      // a round that only just touches a line looks short of it
      const flat = q.in && Math.abs(q.in[1]) < 0.02 && (i > 0 || !q.straight) && !(q.straight && i < n - 1 && Math.abs(r.nodes[i + 1].y - q.y) < 1);
      if (flat && s.over && r.kind === 'stroke') {
        if (q.y === 0 || q.y === -s.down) y -= s.over;
        else if (q.y === top || q.y === 100 || q.y === s.up) y += s.over;
      }
      const m = s.shift(q.x, q.y);
      return [q.x * s.sx + m[0], y + m[1]];
    };
    const at = r.nodes.map(place);
    const free = (i: number): number => {
      const q = r.nodes[i];
      if (q.joined || !s.reach || lands(i)) return 0;
      return Math.abs(inset(q.y, s) - q.y);
    };
    if (r.kind !== 'stroke') return { kind: r.kind, runs: [[slanted(at[0])]], k: r.k, start: { joined: false, thin: false, on: 0 }, end: { joined: false, thin: false, on: 0 } };

    const wayIn = (i: number) => {
      const v = r.nodes[i].in;
      return v && unit([v[0] * (r.nodes[i].square[0] ? 1 : s.sx), v[1]]);
    };
    const wayOut = (i: number) => {
      const v = r.nodes[i].out;
      return v && unit([v[0] * (r.nodes[i].square[1] ? 1 : s.sx), v[1]]);
    };
    const runs: Run[] = [];
    let run: Run = [at[0]];
    let last: XYy | null = null;
    for (let i = 0; i + 1 < n; i++) {
      const [a, b] = [at[i], at[i + 1]];
      const d = sub(b, a);
      let leave: XYy;
      let come: XYy;
      let pts: XYy[];
      if (r.nodes[i].straight) {
        leave = come = unit(d);
        const k = Math.max(1, Math.ceil(len(d) / 4));
        pts = Array.from({ length: k }, (_, j) => [a[0] + (d[0] * (j + 1)) / k, a[1] + (d[1] * (j + 1)) / k]);
      } else {
        // a place without a direction goes on as the straight beside it goes, or as a circle through its neighbours
        const before = i > 0 ? (r.nodes[i - 1].straight ? unit(sub(a, at[i - 1])) : through(at[i - 1], a, b)) : null;
        const after = i + 2 < n ? (r.nodes[i + 1].straight ? unit(sub(at[i + 2], b)) : through(a, b, at[i + 2])) : null;
        const u = wayOut(i) ?? before;
        // a corner arrives as the curve before it happens to run, whatever comes next
        const v = wayIn(i + 1) ?? (r.nodes[i + 1].out ? null : after);
        leave = u ?? (v ? mirror(d, v) : unit(d));
        come = v ?? (u ? mirror(d, u) : unit(d));
        const [c1, c2] = curve(a, b, leave, come, r.nodes[i].square[1] && r.nodes[i + 1].square[0], s.round);
        const k = Math.max(5, Math.ceil((len(d) * 1.2) / 3));
        pts = Array.from({ length: k }, (_, j) => {
          const t = (j + 1) / k;
          const w = 1 - t;
          return [0, 1].map((e) => w * w * w * a[e] + 3 * w * w * t * c1[e] + 3 * w * t * t * c2[e] + t * t * t * b[e]) as XYy;
        });
      }
      if (last && last[0] * leave[0] + last[1] * leave[1] < 0.96) {
        runs.push(run);
        run = [a];
      }
      run.push(...pts);
      last = come;
    }
    runs.push(run);
    return {
      kind: 'stroke',
      k: r.k,
      runs: runs.map((q) => q.map(slanted)),
      start: { joined: r.nodes[0].joined, thin: r.nodes[0].thin, on: free(0) },
      end: { joined: r.nodes[n - 1].joined, thin: r.nodes[n - 1].thin, on: free(n - 1) },
    };
  });
}
