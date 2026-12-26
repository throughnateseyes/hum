/**
 * A video plan in which every part of the song plays a painted place.
 *
 * The cuts from shot to shot happen inside each place (its camera follows the song), so a part is one look
 * from its start to its end: nothing else is mixed in, no windows open over it, no finish is laid on it.
 * Until every place is drawn, a part whose place isn't there yet plays the finished one nearest to it.
 */
import type { Lyrics, Palette, TrackAnalysis } from '../core/types';
import type { PlanTransition } from '../core/transitionList';
import { getScene } from '../scenes';
import { sectionDrops, withLyricPlan, type VideoPlan } from '../state/plan';
import type { Hex, PaintedSet, PaintedWorld, Style } from './format';
import { paintedId } from './looks';

/** which place each part of the song is meant to play (parts are matched by time if the song is heard differently now) */
export function wantedSets(w: Pick<PaintedWorld, 'board' | 'starts'>, a: TrackAnalysis): string[] {
  const { parts } = w.board;
  const same = parts.length === a.sections.length;
  return a.sections.map((sec, i) => {
    if (same || !w.starts?.length) return parts[Math.min(i, parts.length - 1)].set;
    const mid = (sec.start + sec.end) / 2;
    let k = 0;
    w.starts.forEach((s, j) => {
      if (s <= mid) k = j;
    });
    return parts[Math.min(k, parts.length - 1)].set;
  });
}

/** which place each part plays now: its own, else the nearest finished one (the one before, when two are as near) */
export function playedSets(w: Pick<PaintedWorld, 'board' | 'starts' | 'sets'>, a: TrackAnalysis): string[] {
  const there = new Set(w.sets.map((s) => s.id));
  const want = wantedSets(w, a);
  return want.map((id, i) => {
    if (there.has(id)) return id;
    for (let d = 1; d < want.length; d++) {
      if (there.has(want[i - d])) return want[i - d];
      if (there.has(want[i + d])) return want[i + d];
    }
    return w.sets[0].id;
  });
}

export function planFromWorld(w: PaintedWorld, a: TrackAnalysis, lyrics: Lyrics | null): VideoPlan {
  const sets = playedSets(w, a);
  const want = wantedSets(w, a);
  const plan: VideoPlan = {
    title: w.board.title || w.pitch.name,
    note: w.pitch.idea,
    looks: sets.map((id) => paintedId(w.id, id)),
    why: a.sections.map((_, i) => (sets[i] === want[i] ? (w.board.parts.length === a.sections.length ? w.board.parts[i].why : (w.board.parts.find((p) => p.set === want[i])?.why ?? '')) : 'Its own place is still being drawn.')),
    source: 'claude',
    via: 'subscription',
    duration: a.duration,
    pops: a.sections.map(() => 0),
    interludes: a.sections.map(() => null),
    rotate: a.sections.map(() => null),
    transitions: joins(sets, a),
    direction: { finish: 'clean', transitions: 'soft', why: w.pitch.name },
    idea: w.pitch.idea,
  };
  return withLyricPlan(plan, a, lyrics, null, getScene, seedOf(w.id));
}

const seedOf = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7) >>> 1;

/**
 * How one place gives way to the next: a cut where the song hits or lifts, a dissolve where it is soft. The
 * paintings are the event, so nothing that makes a show of itself (wipes, blots, bands).
 */
export function joins(sets: string[], a: TrackAnalysis): PlanTransition[] {
  const drops = sectionDrops(a);
  return a.sections.map((sec, i): PlanTransition => {
    const was = a.sections[i - 1];
    // (the same place goes on: its camera cuts by itself)
    if (!was || sets[i] === sets[i - 1]) return { into: 'cut', beats: 0 };
    const lift = sec.energy - was.energy;
    if ((drops[i]?.strength ?? 0) >= 0.3 || lift > 0.18 || (sec.energy > 0.62 && was.energy > 0.55)) return { into: 'cut', beats: 0 };
    const soft = sec.energy < 0.42 || lift < -0.2;
    // (plain: a join by brightness breaks flat shapes into crumbs)
    return { into: 'crossfade', beats: soft ? 4 : 2 };
  });
}

/* ───────── colours for the words, the panels and the accent ───────── */

const rgb = (h: Hex): [number, number, number] => {
  const n = parseInt(h.slice(1, 7), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luma = (h: Hex) => {
  const [r, g, b] = rgb(h).map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Hex, b: Hex) => {
  const [x, y] = [luma(a), luma(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
/** how much of a colour it is, 0 grey .. 1 */
const chroma = (h: Hex) => {
  const c = rgb(h);
  return Math.max(...c) - Math.min(...c);
};
const hue = (h: Hex) => {
  const [r, g, b] = rgb(h);
  return Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b);
};
const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** the style's colours in the five roles the app writes and lights with, on the ground of this place */
export function paletteOf(style: Style, set: PaintedSet, id: string): Palette {
  const all = [...new Set([...Object.values(style.colours), style.paper.colour])];
  const bg = style.colours[set.air.colour] ?? style.paper.colour;
  const rest = all.filter((c) => c !== bg);
  const by = (list: Hex[], score: (c: Hex) => number) => [...list].sort((x, y) => score(y) - score(x))[0];
  let fg = by(rest, (c) => contrast(c, bg)) ?? '#ffffff';
  // (a style can be all of a middle tone: words still have to read)
  if (contrast(fg, bg) < 4.5) fg = contrast('#fbf7ef', bg) > contrast('#14110f', bg) ? '#fbf7ef' : '#14110f';
  const seen = rest.filter((c) => c !== fg && contrast(c, bg) > 1.6);
  const accent = by(seen, (c) => chroma(c) + 0.05 * Math.min(6, contrast(c, bg))) ?? fg;
  const accent2 = by(seen.filter((c) => c !== accent), (c) => chroma(c) * (0.35 + turn(hue(c), hue(accent)))) ?? accent;
  const muted = by(rest.filter((c) => ![fg, accent, accent2].includes(c)), (c) => -Math.abs(contrast(c, bg) - 2.6)) ?? accent2;
  return { id, name: style.name, bg, fg, accent, accent2, muted };
}
