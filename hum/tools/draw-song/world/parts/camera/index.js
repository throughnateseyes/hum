/**
 * Cameras that keep up: `import { cutting, whip, orbit, ride, push, held, jolt } from 'hum-world/camera'`.
 *
 * Each gives back a camera as `cam` does: a function of t. So they can be put into each other:
 *   cam: jolt(cutting([[0, orbit(…)], [timeOf(8), cam([…])], [timeOf(12), ride(…)]]), drops, 0.03)
 */
import { V, curve, noise, smooth } from 'hum-world';
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
/** (a cut inside one picture would show both sides of it, so it is put between two) */
const frame = (t) => Math.round(t * 24) / 24 - 1e-4;
/** a camera that stands still */
export const still = (eye, at, fov = 30, focus) => () => ({ eye, at, fov, focus });
/** several cameras in one shot, one after the other: [[from, camera], …]. The place is built only once, so cuts cost nothing */
export const cutting = (list) => { const at = list.map(([t]) => frame(t)); return (t) => { let i = at.length - 1; while (i > 0 && t < at[i]) i--; return list[i][1](t); }; };
/** which of them is on, for things that are to move or show only then */
export const cutAt = (times, t) => { let i = times.length - 1; while (i > 0 && t < frame(times[i])) i--; return i; };
/** from one camera to the next in a jerk of the head that is over at `at`: too quick to be seen, so nothing is lost while it lasts */
export const whip = (a, b, at, { dur = 0.2 } = {}) => (t) => { if (t <= at - dur) return a(t); if (t >= at + 0.12) return b(t); const x = (t - at + dur) / dur, k = x < 1 ? x * x * x : 1 + 0.035 * Math.sin((t - at) * 26) * (1 - smooth(0, 0.12, t - at)), A = a(t), B = b(t); return { eye: mix(A.eye, B.eye, k), at: mix(A.at, B.at, k), fov: A.fov + (B.fov - A.fov) * k, focus: x > 0.5 ? B.focus : A.focus }; };
/** round something. turn: t => how far round, in whole turns (0: from the front); r, y, fov: numbers or t => … */
export const orbit = (mid, { r = 6, y = 1.5, turn, fov = 30, focus }) => { const f = (v, t) => (typeof v === 'function' ? v(t) : v); return (t) => { const a = f(turn, t) * 6.28318, R = f(r, t), m = f(mid, t); return { eye: [m[0] + R * Math.sin(a), m[1] + f(y, t), m[2] + R * Math.cos(a)], at: m, fov: f(fov, t), focus }; }; };
/** along a way: points it goes through, dist(t) metres (use `run`), looking `ahead` metres on, or at what `look` says */
export const ride = (points, dist, { ahead = 3, up = 0, fov = 45, look, focus } = {}) => { const c = points.getPointAt ? points : curve(points), L = c.getLength(); return (t) => { const d = Math.min(L - ahead - 0.01, Math.max(0, dist(t))), p = c.getPointAt(d / L), q = look ? V(...(typeof look === 'function' ? look(t) : look)) : c.getPointAt((d + ahead) / L); return { eye: [p.x, p.y + up, p.z], at: q.toArray(), fov: typeof fov === 'function' ? fov(t) : fov, focus: focus?.(t) }; }; };
/** nearer to what it looks at: k(t) 0 … 1 of the way (0.3 is much). Slowly over a build-up; in one go on a drop */
export const push = (c, k) => (t) => { const o = c(t); return { ...o, eye: mix(o.eye, o.at, k(t)) }; };
/** in somebody's hand: it drifts and is never quite still. amt: metres at 5 m away */
export const held = (c, amt = 0.05, speed = 0.7) => (t) => { const o = c(t), d = V(...o.eye).distanceTo(V(...o.at)) / 5, n = (k) => noise(t * speed, k * 7.3) * amt * d + noise(t * speed * 3.1, k * 3.7) * amt * 0.25 * d; return { ...o, eye: [o.eye[0] + n(1), o.eye[1] + n(2), o.eye[2] + n(3)], at: [o.at[0] + n(4) * 0.8, o.at[1] + n(5) * 0.8, o.at[2]] }; };
/** it is shaken by blows (a list of times), a little and only briefly. For the few that are heavy: a drop, a door, a last chord */
export const jolt = (c, blows, amt = 0.04) => (t) => { const o = c(t); let y = 0, x = 0; for (const b of blows) { const q = t - b; if (q < 0 || q > 0.6) continue; const k = Math.exp(-q * 9) * amt * V(...o.eye).distanceTo(V(...o.at)) / 5; y += -k * Math.cos(q * 42); x += k * 0.5 * Math.sin(q * 33); } return { ...o, eye: [o.eye[0] + x, o.eye[1] + y, o.eye[2]], at: [o.at[0] + x * 1.6, o.at[1] + y * 1.6, o.at[2]] }; };
