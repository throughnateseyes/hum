/**
 * SVG path data to plain polylines. Everything the painter does (masks, brush lines, strokes that follow a
 * form) works on these, so a path is read once and only here.
 *
 * It never throws: a path that stops making sense is drawn as far as it made sense.
 */
import type { Box } from '../format';

export interface Sub {
  /** x, y, x, y ... */
  pts: number[];
  closed: boolean;
}

const NUM = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
/** how many numbers each command takes */
const TAKES: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
/** a page is 3200 wide; anything this far out is a slip */
const FAR = 20_000;
const MAX_POINTS = 24_000;

/** `tol`: how far, in page units, the polyline may be from the true curve */
export function parsePath(d: string, tol = 0.2): Sub[] {
  const out: Sub[] = [];
  let cur: Sub | null = null;
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  // the last control point, for the smooth curves S and T
  let cx = 0;
  let cy = 0;
  let last = '';
  let total = 0;
  let i = 0;
  const n = d.length;

  const put = (px: number, py: number) => {
    if (!cur) {
      cur = { pts: [x, y], closed: false };
      out.push(cur);
    }
    const p = cur.pts;
    if (Math.abs(p[p.length - 2] - px) + Math.abs(p[p.length - 1] - py) > 1e-4) {
      p.push(px, py);
      total++;
    }
  };
  const cubic = (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) => {
    const bend = Math.hypot(x - 2 * x1 + x2, y - 2 * y1 + y2) + Math.hypot(x1 - 2 * x2 + x3, y1 - 2 * y2 + y3);
    const steps = Math.max(1, Math.min(200, Math.ceil(Math.sqrt((bend * 0.75) / tol))));
    const x0 = x;
    const y0 = y;
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      const u = 1 - t;
      const a = u * u * u;
      const b = 3 * u * u * t;
      const c = 3 * u * t * t;
      const e = t * t * t;
      put(a * x0 + b * x1 + c * x2 + e * x3, a * y0 + b * y1 + c * y2 + e * y3);
    }
  };
  const arc = (rx: number, ry: number, rot: number, large: boolean, sweep: boolean, x2: number, y2: number) => {
    rx = Math.abs(rx);
    ry = Math.abs(ry);
    if (rx < 1e-6 || ry < 1e-6) return put(x2, y2);
    const phi = (rot * Math.PI) / 180;
    const cos = Math.cos(phi);
    const sin = Math.sin(phi);
    const dx = (x - x2) / 2;
    const dy = (y - y2) / 2;
    const xp = cos * dx + sin * dy;
    const yp = -sin * dx + cos * dy;
    if (Math.abs(xp) + Math.abs(yp) < 1e-9) return;
    const lam = (xp * xp) / (rx * rx) + (yp * yp) / (ry * ry);
    if (lam > 1) {
      rx *= Math.sqrt(lam);
      ry *= Math.sqrt(lam);
    }
    const den = rx * rx * yp * yp + ry * ry * xp * xp;
    const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - den) / den));
    const cxp = (k * rx * yp) / ry;
    const cyp = (-k * ry * xp) / rx;
    const ccx = cos * cxp - sin * cyp + (x + x2) / 2;
    const ccy = sin * cxp + cos * cyp + (y + y2) / 2;
    const a0 = Math.atan2((yp - cyp) / ry, (xp - cxp) / rx);
    let da = Math.atan2((-yp - cyp) / ry, (-xp - cxp) / rx) - a0;
    if (!sweep && da > 0) da -= Math.PI * 2;
    if (sweep && da < 0) da += Math.PI * 2;
    const r = Math.max(rx, ry);
    const step = 2 * Math.acos(Math.max(-1, 1 - Math.min(1, tol / r)));
    const steps = Math.max(2, Math.min(240, Math.ceil(Math.abs(da) / Math.max(0.03, step))));
    for (let j = 1; j <= steps; j++) {
      const t = a0 + (da * j) / steps;
      put(cos * rx * Math.cos(t) - sin * ry * Math.sin(t) + ccx, sin * rx * Math.cos(t) + cos * ry * Math.sin(t) + ccy);
    }
  };

  const blank = () => {
    while (i < n && (d[i] === ' ' || d[i] === ',' || d[i] === '\n' || d[i] === '\t' || d[i] === '\r')) i++;
  };
  const args: number[] = [];
  let cmd = '';
  while (i < n && total < MAX_POINTS) {
    blank();
    if (i >= n) break;
    const c = d[i];
    if (/[a-zA-Z]/.test(c)) {
      if (!(c.toUpperCase() in TAKES)) break;
      cmd = c;
      i++;
    } else if (!cmd || cmd === 'Z' || cmd === 'z') break;
    const up = cmd.toUpperCase();
    args.length = 0;
    let ok = true;
    for (let k = 0; k < TAKES[up]; k++) {
      blank();
      // the two flags of an arc may be run together with what follows them
      if (up === 'A' && (k === 3 || k === 4)) {
        if (d[i] !== '0' && d[i] !== '1') {
          ok = false;
          break;
        }
        args.push(Number(d[i++]));
        continue;
      }
      NUM.lastIndex = i;
      const m = NUM.exec(d);
      if (!m) {
        ok = false;
        break;
      }
      i = NUM.lastIndex;
      const v = Number(m[0]);
      args.push(Number.isFinite(v) ? Math.max(-FAR, Math.min(FAR, v)) : 0);
    }
    if (!ok) break;
    const rel = cmd !== up;
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    const a = args;
    const smooth = last === up || (up === 'S' && last === 'C') || (up === 'T' && last === 'Q');
    switch (up) {
      case 'M':
        x = sx = a[0] + ox;
        y = sy = a[1] + oy;
        cur = null;
        // numbers after the first pair are lines
        cmd = rel ? 'l' : 'L';
        break;
      case 'L':
        put(a[0] + ox, a[1] + oy);
        x = a[0] + ox;
        y = a[1] + oy;
        break;
      case 'H':
        put(a[0] + ox, y);
        x = a[0] + ox;
        break;
      case 'V':
        put(x, a[0] + oy);
        y = a[0] + oy;
        break;
      case 'C':
      case 'S': {
        const s = up === 'S' ? 0 : 2;
        const x1 = up === 'S' ? (smooth ? 2 * x - cx : x) : a[0] + ox;
        const y1 = up === 'S' ? (smooth ? 2 * y - cy : y) : a[1] + oy;
        cx = a[s] + ox;
        cy = a[s + 1] + oy;
        const ex = a[s + 2] + ox;
        const ey = a[s + 3] + oy;
        cubic(x1, y1, cx, cy, ex, ey);
        x = ex;
        y = ey;
        break;
      }
      case 'Q':
      case 'T': {
        if (up === 'Q') {
          cx = a[0] + ox;
          cy = a[1] + oy;
        } else {
          cx = smooth ? 2 * x - cx : x;
          cy = smooth ? 2 * y - cy : y;
        }
        const ex = a[up === 'Q' ? 2 : 0] + ox;
        const ey = a[up === 'Q' ? 3 : 1] + oy;
        cubic(x + (2 / 3) * (cx - x), y + (2 / 3) * (cy - y), ex + (2 / 3) * (cx - ex), ey + (2 / 3) * (cy - ey), ex, ey);
        x = ex;
        y = ey;
        break;
      }
      case 'A': {
        const ex = a[5] + ox;
        const ey = a[6] + oy;
        arc(a[0], a[1], a[2], !!a[3], !!a[4], ex, ey);
        x = ex;
        y = ey;
        break;
      }
      case 'Z':
        if (cur) {
          (cur as Sub).closed = true;
          const p: number[] = (cur as Sub).pts;
          // the start point is not repeated at the end
          if (p.length > 4 && Math.hypot(p[0] - p[p.length - 2], p[1] - p[p.length - 1]) < 0.05) p.length -= 2;
        }
        x = sx;
        y = sy;
        cur = null;
        break;
    }
    last = up;
  }
  return out.filter((s) => s.pts.length >= 4);
}

export function subsBox(subs: Sub[]): Box | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const s of subs)
    for (let i = 0; i < s.pts.length; i += 2) {
      x0 = Math.min(x0, s.pts[i]);
      x1 = Math.max(x1, s.pts[i]);
      y0 = Math.min(y0, s.pts[i + 1]);
      y1 = Math.max(y1, s.pts[i + 1]);
    }
  return x0 <= x1 ? [x0, y0, x1 - x0, y1 - y0] : null;
}

/** even steps of about `step` along a polyline; corners sharper than `corner` radians start a new piece */
export function resample(sub: Sub, step: number, corner = 0.8): Sub[] {
  const src = sub.pts;
  const pts = sub.closed ? [...src, src[0], src[1]] : src;
  const n = pts.length / 2;
  const cut: number[] = [0];
  const turn = (a: number, b: number, c: number) => {
    const ax = pts[b * 2] - pts[a * 2];
    const ay = pts[b * 2 + 1] - pts[a * 2 + 1];
    const bx = pts[c * 2] - pts[b * 2];
    const by = pts[c * 2 + 1] - pts[b * 2 + 1];
    return Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
  };
  for (let i = 1; i < n - 1; i++) if (turn(i - 1, i, i + 1) > corner) cut.push(i);
  // a closed line without a corner where it starts joins up smoothly
  const seam = sub.closed && cut.length === 1 && n > 3;
  cut.push(n - 1);
  const out: Sub[] = [];
  for (let c = 0; c + 1 < cut.length; c++) {
    const from = cut[c];
    const to = cut[c + 1];
    let len = 0;
    for (let i = from; i < to; i++) len += Math.hypot(pts[i * 2 + 2] - pts[i * 2], pts[i * 2 + 3] - pts[i * 2 + 1]);
    if (len < 1e-3) continue;
    const k = Math.max(1, Math.min(3000, Math.round(len / step)));
    const d = len / k;
    const p: number[] = [pts[from * 2], pts[from * 2 + 1]];
    let at = 0;
    let next = d;
    for (let i = from; i < to; i++) {
      const dx = pts[i * 2 + 2] - pts[i * 2];
      const dy = pts[i * 2 + 3] - pts[i * 2 + 1];
      const l = Math.hypot(dx, dy);
      while (next <= at + l + 1e-6 && p.length < k * 2) {
        const t = l > 0 ? (next - at) / l : 0;
        p.push(pts[i * 2] + dx * t, pts[i * 2 + 1] + dy * t);
        next += d;
      }
      at += l;
    }
    p.push(pts[to * 2], pts[to * 2 + 1]);
    out.push({ pts: p, closed: seam });
  }
  return out;
}
