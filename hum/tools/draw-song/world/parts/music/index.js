/**
 * What the music does, as numbers that things can follow: `import { beat, moved, strike, run, build, … } from 'hum-world/music'`.
 *
 * Everything here is a function of t (seconds of the song) and gives the same answer every time, in any order.
 * A beat moves something ON (`moved`, `strike`, `run`); it doesn't make things throb. `hit` and `ring` are for the few
 * things that really are struck. What Hum heard comes from world/music.js; an older job without one still has the beat
 * and the energy of its parts, worked out from song.js.
 */
import * as SONG from 'the-song';
import { smooth } from 'hum-world';
const { BPM, SECTIONS, LINES, DURATION } = SONG, M = SONG['MUSIC'] ?? null;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
/** the last place in a rising list that is not after t (-1: none) */
const last = (l, t) => { let a = 0, b = l.length; while (a < b) { const m = (a + b) >> 1; if (l[m] <= t + 1e-6) a = m + 1; else b = m; } return a - 1; };

// ---------- the beat. A tempo is only nearly right, and people play a little faster and slower: the count is kept to what was struck
const hitsAll = M ? [...M.kick.map((t) => [t, 2]), ...M.snare.map((t) => [t, 1.5]), ...M.hat.map((t) => [t, 1])].sort((a, b) => a[0] - b[0]) : [];
const HT = hitsAll.map((h) => h[0]);
const marks = [...SECTIONS.slice(1).map((s) => [s.start, 1]), ...(M?.drops ?? []).map((d) => [d[0], 4]), ...(M?.chords ?? []).slice(1).map((c) => [c[0], 1])];
/** the time of every beat, from before the song begins to after its end. FIRST: which of them is the first of a bar */
const [BEATS, FIRST] = (() => {
  const T0 = 60 / (M?.bpm ?? BPM), near = (p, T) => { let s = 0, w = 0; for (let i = Math.max(0, last(HT, p - 0.12 * T)); i < hitsAll.length && hitsAll[i][0] < p + 0.12 * T; i++) { const d = hitsAll[i][0] - p; if (Math.abs(d) > 0.12 * T) continue; const g = hitsAll[i][1] * Math.exp(-((d / (0.05 * T)) ** 2)); s += d * g; w += g; } return w ? s / w : null; };
  // where to begin: at the biggest drop, else where a part begins, else at the first thing struck
  const start = (M?.drops ?? []).toSorted((a, b) => b[1] - a[1])[0]?.[0] ?? SECTIONS[1]?.start ?? hitsAll[0]?.[0] ?? 0, out = [start];
  for (const way of [1, -1]) { let p = start, T = T0; while (p < DURATION + 4 * T0 && p > -8 * T0) { p += way * T; const e = near(p, T); if (e !== null) { p += e * 0.3; T = clamp(T + way * e * 0.06, T0 * 0.97, T0 * 1.03); } way > 0 ? out.push(p) : out.unshift(p); } }
  const vote = [0, 0, 0, 0]; for (const [t, w] of marks) { const i = Math.max(0, last(out, t)), k = t - out[i] < (out[i + 1] ?? t) - t ? i : i + 1; vote[k % 4] += w; }
  const bar = vote.indexOf(Math.max(...vote)); let f = last(out, 0.12 * T0); while (f < 0 || f % 4 !== bar) f++;
  return [out, f >= 4 && out[f - 4] > -0.12 * T0 ? f - 4 : f];
})();
/** beats since the first bar began, in between too: 12.5 is half way from beat 12 to beat 13; 0, 4, 8 … begin a bar */
export const beat = (t) => { const i = clamp(last(BEATS, t), 0, BEATS.length - 2); return i - FIRST + (t - BEATS[i]) / (BEATS[i + 1] - BEATS[i]); };
/** when beat b is */
export const timeOf = (b) => { const i = clamp(Math.floor(b + FIRST), 0, BEATS.length - 2); return BEATS[i] + (b + FIRST - i) * (BEATS[i + 1] - BEATS[i]); };
export const bar = (t) => beat(t) / 4;
/** the nearest beat to t (every: 1 a beat, 4 the first of a bar, 0.5 half beats): where a cut, a landing or a step belongs */
export const onBeat = (t, every = 1) => timeOf(Math.round(beat(t) / every) * every);
/** a list of times between two moments, always right on the count: every(2, 1, a, b) is beats 2 and 4, where a snare is */
export const every = (n, off = 0, from = 0, to = DURATION) => { const o = []; for (let k = Math.ceil((beat(from) - off) / n - 1e-3); ; k++) { const t = timeOf(k * n + off); if (t > to) return o; o.push(+t.toFixed(4)); } };

// ---------- things that go on with the beat
/**
 * A count that goes one on at each beat (or every n of them) and rests between: for a wheel, a row, a queue, a dial.
 * take: how much of the time it moves (0.35 quick, 1 without a rest); over: how far it goes too far before it settles.
 * It arrives ON the beat, so it sets off before it.
 */
export const moved = (t, n = 1, { take = 0.4, over = 0.12, off = 0 } = {}) => { const b = (beat(t) - off) / n + 1, i = Math.floor(b), k = b - i, x = clamp((k - 1 + take) / take), back = over && i * n > 0 ? Math.exp(-k * n * 5) * Math.sin(k * n * 9) * over : 0; return i - 1 + x * x * (3 - 2 * x) + back; };
/** to and fro, -1 … 1, over n beats, at its end on the beat: a lean, a swing, a tail */
export const rock = (t, n = 2, off = 0) => { const s = Math.sin((beat(t) - off) * Math.PI / n + Math.PI / 2); return Math.sign(s) * Math.pow(Math.abs(s), 0.8); };
/** weight: 1 down on the beat, 0 up between; it falls quickly and rises slowly, as knees do */
export const dip = (t, n = 1, off = 0) => { const k = ((beat(t) - off) / n % 1 + 1) % 1; return k > 0.68 ? smooth(0.68, 1, k) : 1 - smooth(0, 0.6, k); };
/** what a speed adds up to: run((t) => 1 + 5 * energy(t)) is how far something has come at t. A road, a wheel, a river, a belt */
export function run(speed, from = 0) { const h = 1 / 48, n = Math.ceil((DURATION + 4) / h) + 1, s = new Float64Array(n + 1); for (let i = 1; i <= n; i++) s[i] = s[i - 1] + h * speed((i - 0.5) * h); const at = (t) => { const x = clamp(t / h, 0, n - 1), i = Math.floor(x); return s[i] + (s[i + 1] - s[i]) * (x - i) + Math.min(0, t) * speed(0); }, z = at(from); return (t) => at(t) - z; }

// ---------- things that are struck. `list`: times. From the count (`every`), from what was heard (HITS), or by hand
/** what Hum heard struck. Where a deep bass wobbles the kick and snare hold false ones: there `every` is better */
export const HITS = { kick: M?.kick ?? every(4), snare: M?.snare ?? every(2, 1), hat: M?.hat ?? every(0.5) };
/** the notes heard: { t, end, midi, v } */
export const NOTES = Object.fromEntries(['lead', 'bass'].map((k) => [k, (M?.[k] ?? []).map(([t, end, midi, v]) => ({ t, end, midi, v: v / 99 }))]));
export const CHORDS = (M?.chords ?? []).map(([t, name]) => ({ t, name }));
/** which one it is now, how long ago, how long to the next: { n, since, until }. For things that take turns */
export const which = (list, t) => { const n = last(list, t); return { n, since: n < 0 ? Infinity : t - list[n], until: n + 1 < list.length ? list[n + 1] - t : Infinity }; };
/** 1 when it is struck, then dying away over `fall` seconds */
export const hit = (list, t, { fall = 0.25, rise = 0.02 } = {}) => { const w = which(list, t); return Math.max(w.n < 0 ? 0 : Math.exp((-w.since * 2.3) / fall), w.until < rise ? 1 - w.until / rise : 0); };
/** struck and swinging after it, -1 … 1: a lamp, a spring, a sign, an aerial. Blows that come close add up */
export const ring = (list, t, { hz = 3, fall = 0.5 } = {}) => { const n = last(list, t); let s = 0; for (let i = n; i >= 0 && i > n - 8; i--) { const x = t - list[i]; s += Math.exp((-x * 2.3) / fall) * Math.sin(x * hz * 6.2832); } return clamp(s, -1.2, 1.2); };
/**
 * Something that strikes: 0 when it touches, which is exactly on the time, 1 when it is raised. It lifts away after a blow
 * and comes down before the next, faster and faster: a stick, a hammer, a finger, a stamp, a foot, a jaw.
 * rest: how high it waits when there is a long time between.
 */
export const strike = (list, t, { lift = 0.22, down = 0.11, rest = 0.45 } = {}) => {
  const { since, until } = which(list, t), gap = since + until, up = Math.min(lift, gap * 0.55), dn = Math.min(down, gap * 0.4), high = gap > 3 * (lift + down) ? rest + (1 - rest) * smooth(0.75, 0.25, until) : 1;
  const a = since === Infinity ? 1 : 1 - (1 - clamp(since / up)) ** 2, b = until === Infinity ? 1 : 1 - clamp(1 - until / dn) ** 2; return Math.min(a, b) * (gap === Infinity ? rest : high);
};

// ---------- how loud, how full
const flat = (t) => { const i = SECTIONS.findIndex((s) => t < s.end); return (SECTIONS[i < 0 ? SECTIONS.length - 1 : i]?.energy ?? 0.5) * 99; };
const level = (l) => { const st = M?.step ?? 0.2, top = l ? Math.max(20, l.toSorted((a, b) => a - b)[Math.floor(l.length * 0.97)]) : 99, at = (t) => (l ? l[clamp(Math.round(t / st), 0, l.length - 1)] : flat(t)); return (t, w = 1.2) => { let s = 0, k = 0; for (let x = -w; x <= w + 1e-6; x += st) { const g = 0.5 + 0.5 * Math.cos((x / (w + st)) * Math.PI); const y = (t + x) / st, i = Math.floor(y), f = y - i; s += g * (at(i * st) * (1 - f) + at((i + 1) * st) * f); k += g; } return clamp(s / k / top); }; };
/** how loud it is, 0 … 1, 1 being this song's loudest; w: over how many seconds it is evened out */
export const energy = level(M?.energy), low = level(M?.low), mid = level(M?.mid), high = level(M?.high);
/** the drops: { t, from (where what leads up to it begins), k: 0 … 1 how big }. Many songs have none */
export const DROPS = (M ? M.drops.filter((d) => d[1] >= 0.5).map(([t, k]) => ({ t, k })) : SECTIONS.slice(1).filter((s, i) => s.energy > SECTIONS[i].energy + 0.12).map((s) => ({ t: s.start, k: clamp((s.energy - SECTIONS[SECTIONS.indexOf(s) - 1].energy) * 2) }))).map((d) => { const s = SECTIONS.findLast((q) => q.start < d.t - 1); return { ...d, from: Math.max(s?.start ?? 0, d.t - 16 * 4 * (60 / BPM)) }; });
/** 0 … 1 on the way up to the next drop (slow, then steep), 0 again from the drop on */
export const build = (t) => { const d = DROPS.find((q) => t < q.t && t >= q.from); return d ? clamp((t - d.from) / (d.t - d.from)) ** 1.6 : 0; };
/** seconds since the last drop (before the first one: -1) */
export const sinceDrop = (t) => { const d = DROPS.findLast((q) => t >= q.t); return d ? t - d.t : -1; };

// ---------- the words, as music
const WORDS = Object.values(LINES).flat().sort((a, b) => a[1] - b[1]), SUNG = WORDS.map((w) => w[1]);
/** 0 … 1: somebody is singing now. For a mouth, a lamp, a needle */
export const voice = (t) => { const w = WORDS[last(SUNG, t)]; return w && t < w[2] ? smooth(0, 0.05, t - w[1]) * smooth(0, 0.08, w[2] - t) : 0; };
const plain = (n) => LINES[n].map((w) => w[0].replace(/[^\p{L}\p{N}]/gu, '')).join(' ');
/** a line that is sung again and again: the how-manieth time this one is, of how many. { n: 0, 1, 2 …, of, first } */
export const again = (line) => { const same = Object.keys(LINES).filter((k) => plain(k) === plain(line)).sort((a, b) => LINES[a][0][1] - LINES[b][0][1]); return { n: same.indexOf(String(line)), of: same.length, first: Number(same[0]) }; };
