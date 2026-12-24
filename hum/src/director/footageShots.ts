/**
 * Moments put to work on a plan: how fast its footage sections cut and how they change, and, when
 * nobody (Claude) has chosen the shots, what every footage part shows.
 *
 * Everything here comes from the song, the plan and the notes on the person's media, so the same
 * inputs always give the same video. A part that Claude or the person chose for is never touched.
 */
import type { MediaNotes, PartShot, Preset, TrackAnalysis } from '../core/types';
import type { PlanTransition } from '../core/transitionList';
import type { Curves, SongFeeling } from '../feeling';
import { INSIDE_PALETTES } from '../inside/palettes';
import { RECIPES, dropAt, isMoment, momentOfPart, rank, type MomentId } from '../moments';
import { MOTION_IDS, MOTION_SERVES } from '../shot/motion';
import { useStudio, type Aspect } from '../state/store';
import { styleOn } from '../shot/graphics';
import { layShot } from '../shot/partShots';
import { feltBeat } from '../shot/time';
import { originalOf, parentsOf } from '../state/planCache';
import type { VideoPlan } from '../state/plan';
import { clearParts, hiddenIn, logOf } from '../log';
import { peakOf, spend } from './budget';
import { playsClips, styledClips } from './footage';
import { notesOf, ownMedia } from './media';

const hash = (...n: number[]) => {
  let h = 2166136261;
  for (const x of n) h = Math.imul(h ^ (x + 0x9e37), 16777619) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  return (h ^ (h >>> 13)) >>> 0;
};

/**
 * The plan with its sections' moments, and, in its footage sections, the cutting and the changes the
 * moment asks for wherever the planner didn't choose them itself. A strong drop still always cuts.
 */
export function withMoments(plan: VideoPlan, a: TrackAnalysis, moments: (MomentId | null)[], lookOf: (id: string) => Preset | undefined, feeling?: SongFeeling): VideoPlan {
  const footage = plan.looks.map((id) => !!id && playsClips(lookOf(id)));
  if (!footage.some(Boolean)) return plan;
  const seed = Math.round(a.duration * 10);
  const shotBars = plan.looks.map((_, i) => plan.shotBars?.[i] ?? (footage[i] && moments[i] ? RECIPES[moments[i]!].bars : null));
  const transitions = plan.looks.map((_, i): PlanTransition | null => {
    const had = plan.transitions?.[i] ?? null;
    const m = moments[i];
    if (!m || !footage[i]) return had;
    const r = RECIPES[m];
    // the best of the list twice as often as the rest
    const pick = <T,>(list: T[], k: number): T => list[Math.max(0, (hash(seed, i, k) % (list.length + 1)) - 1)];
    return { ...had, into: had?.into ?? pick(r.into, 1), within: had?.within ?? pick(r.within, 2) };
  });
  // a new footage video stands its words in the footage, in one set of colours (videos made before have none, and keep their looks)
  const paint = plan.paint ?? INSIDE_PALETTES[hash(seed, 7) % INSIDE_PALETTES.length].id;
  return { ...plan, paint, ...(feeling ? { feeling } : {}), moments: plan.looks.map((_, i) => moments[i] ?? null), shotBars, transitions };
}

/** how well a picture suits a moment, from what Claude saw in it */
export function fitsMoment(n: MediaNotes, m: MomentId): number {
  const [lo, hi] = RECIPES[m].energy;
  const still = n.kind === 'photo';
  let s = -2 * Math.max(0, lo - 0.15 - n.energy, n.energy - hi - 0.1);
  s -= Math.abs((lo + hi) / 2 - n.energy) * 0.5;
  // a photo can't run or jump
  if (still && (m === 'rush' || m === 'fury' || m === 'release' || m === 'lift')) s -= 0.8;
  if (still && (m === 'hush' || m === 'ache' || m === 'held' || m === 'aftermath')) s += 0.2;
  if (n.measure.shake > 0.5 && (m === 'hush' || m === 'ache' || m === 'float' || m === 'glow')) s -= 0.5;
  // a first sight wants something to show; a hush wants an empty frame
  if (m === 'reveal' && n.size === 'wide') s += 0.35;
  if (m === 'ache' && n.faces) s += 0.5;
  if (n.text) s -= 0.2;
  return s;
}

/* ───────── which picture goes where ───────── */

/** what was measured in a file, whether or not Claude has seen it */
const measuredOf = logOf;

/** a clip or photo as an editor weighs it up */
interface Pic {
  id: string;
  photo: boolean;
  notes?: MediaNotes;
  /** 0..1: how good a picture it is */
  good: number;
  /** 0 wide, 1 in between, 2 close (null: not known) */
  size: 0 | 1 | 2 | null;
  /** files that show nearly the same thing */
  like: string;
  /** the best of the files like it (a poorer one of the same kind is only filling in) */
  first: boolean;
  /** where its subject sits, 0..1 */
  x: number;
  y: number;
  /** the seconds to start on, best first, how long the clip's own shot goes on from there with nothing in front of the lens, and where the subject is */
  starts: { at: number; room: number; focusX?: number; focusY?: number }[];
  /** enough picture in it to go in closer */
  roomy: boolean;
  /** how much of it is left once it fills the video's frame, 0..1: a tall clip in a wide video loses most of itself */
  shown: number;
}

const sizeOf = (n?: MediaNotes): Pic['size'] => (!n ? null : /wide|establish|aerial/i.test(n.size) ? 0 : /close|detail|macro/i.test(n.size) ? 2 : 1);

/** what is wrong with a picture when nobody has said how good it is: it shakes, or there is little light in it */
const guess = (n?: MediaNotes) => (n ? 0.65 - 0.35 * Math.max(0, n.measure.shake - 0.3) - (n.measure.bright < 0.12 || n.measure.bright > 0.9 ? 0.2 : 0) : 0.6);

const FRAME: Record<Aspect, number> = { fill: 16 / 9, '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1, '4:5': 4 / 5 };

function picsOf(): Pic[] {
  const frame = FRAME[useStudio.getState().aspect];
  const all = ownMedia().map((m): Pic => {
    const n = notesOf(m.id);
    const log = measuredOf(m.id);
    const clip = m.kind === 'clip' ? m.clip : null;
    const at = clip ?? (m.kind === 'photo' ? m.photo : null);
    const known: NonNullable<MediaNotes['takes']> = n?.takes?.length ? n.takes : (log?.takes ?? []);
    const top = Math.max(0, ...known.map((t) => t.good));
    // (a blink of a shot, or one much worse than the rest, is passed over)
    const takes = known.filter((t) => t.good >= top - 0.3 && (t.to - t.from >= 1.2 || known.length < 2)).sort((x, y) => y.good - x.good || x.from - y.from);
    // a long take is several shots
    const cut = takes.flatMap((t) => {
      const parts = log?.blocked ? clearParts(log.blocked, t.from, t.to, 1.2) : [];
      // (closer together where there is less to choose from)
      const step = parts.length ? 1.6 : 4;
      const many = (len: number) => (parts.length ? Math.min(5, Math.floor((len - 1.2) / step) + 1) : Math.max(1, Math.min(4, Math.floor(len / step))));
      let k = 0;
      return (parts.length ? parts : [t]).flatMap((c) => Array.from({ length: many(c.to - c.from) }, (_, q) => ({ at: c.from + (c.from > 0 ? 0.05 : 0) + q * step, room: c.to - c.from - q * step, focusX: t.focusX, focusY: t.focusY, k: k++ })));
    });
    const starts = !clip ? [] : cut.length ? cut.sort((x, y) => x.k - y.k) : n?.ins.length ? n.ins.map((x) => ({ at: x.at, room: clip.duration - x.at })) : [0.05, 0.4, 0.7].map((k) => ({ at: k * clip.duration, room: (1 - k) * clip.duration }));
    const shape = at && at.height > 0 ? at.width / at.height / frame : 1;
    const shown = Math.min(shape, 1 / shape);
    const dim = (log?.bright ?? 0.5) < 0.15 ? 0.15 : 0;
    const good = n?.good ?? log?.good;
    return { id: m.id, photo: !clip, shown, notes: n, good: good === undefined ? guess(n) : good - dim, size: sizeOf(n), like: n?.like || log?.like || m.id, first: true, x: n?.focusX ?? 0.5, y: n?.focusY ?? 0.5, starts, roomy: !!at && shown > 0.5 && Math.min(at.width, at.height) >= 1000 };
  });
  for (const p of all) p.first = !all.some((q) => q !== p && q.like === p.like && q.photo === p.photo && (q.good - p.good > 0.025 || (q.good - p.good > -0.025 && all.indexOf(q) < all.indexOf(p))));
  return all;
}

export interface Dealt {
  id: string;
  /** it is seen from closer than the last time it was up */
  closer: boolean;
}

/** a part to be given a picture */
interface Wants {
  moment: MomentId;
  length: number;
  /** it opens a section, or lands on something */
  opens: boolean;
  /** its picture is chosen already, by Claude or by the person: the others are dealt round it */
  given?: string;
}

/**
 * A picture for every part, the way an editor deals them: each fits what its part feels like; none comes
 * twice running, nor two that show the same thing; a new section opens wide and the shots in it change size;
 * everything good is used, and what isn't good is used only when there is nothing else; and the best one is
 * kept back for the peak, so the video has somewhere to go. Found over the whole run at once (a beam search).
 */
function dealPictures(parts: (Wants | null)[], pics: Pic[], peak: number, seed: number): (Dealt | null)[] {
  if (!pics.length) return parts.map(() => null);
  const many = new Set(pics.map((p) => p.like)).size;
  const fit = (p: Pic, w: Wants) => (p.notes ? fitsMoment(p.notes, w.moment) : 0) + (p.photo ? -0.12 * Math.max(0, w.length - 5) : 0);
  const want = parts[peak];
  const asked = want?.given ? pics.findIndex((p) => p.id === want.given) : -1;
  const star = asked >= 0 ? asked : want ? pics.map((_, k) => k).sort((x, y) => value(y) - value(x) || x - y)[0] : -1;
  function value(k: number) {
    const p = pics[k];
    return 1.6 * p.good + 0.9 * Math.min(0, p.shown - 0.6) + 0.7 * fit(p, want!) + (p.photo ? -0.4 : 0) + (p.notes?.faces ? 0.1 : 0);
  }
  const count = parts.filter(Boolean).length;
  // the ones worth showing: not much worse than the best there is, and of files that show the same thing the best.
  // The others fill in when there are few, and stay out when there are enough
  const top = Math.max(...pics.map((p) => p.good));
  const sound = pics.map((p) => p.good >= top - 0.22 && p.first);
  const enough = new Set(pics.filter((_, k) => sound[k]).map((p) => p.like)).size >= 3;
  const worth = pics.map((p, k) => (sound[k] ? 0.5 + p.good : enough ? 0.02 : 0.3));
  const sum = worth.reduce((x, y) => x + y, 0);
  const share = worth.map((w) => (w / sum) * count);
  interface State {
    cost: number;
    picks: number[];
    uses: number[];
  }
  let beam: State[] = [{ cost: 0, picks: [], uses: pics.map(() => 0) }];
  let done = 0;
  parts.forEach((w, i) => {
    if (!w) {
      for (const s of beam) s.picks = [...s.picks, -1];
      return;
    }
    done++;
    const next: State[] = [];
    for (const s of beam) {
      const last = s.picks[i - 1] ?? -1;
      const before = s.picks[i - 2] ?? -1;
      // (a picture that was chosen but isn't there any more leaves the part open)
      const given = w.given ? pics.findIndex((p) => p.id === w.given) : -1;
      pics.forEach((p, k) => {
        if (given >= 0 && k !== given) return;
        let c = -fit(p, w) - 0.9 * p.good;
        if (pics.length > 1 && k === last) c += 6;
        else if (many > 1 && last >= 0 && pics[last].like === p.like) c += 3;
        if (pics.length > 2 && k === before) c += 0.7;
        else if (many > 2 && before >= 0 && pics[before].like === p.like) c += 0.7;
        if (!sound[k] && enough) c += 3;
        // the eye is where the last subject was: the next one near it is found at once, which counts most in a fast run
        if (last >= 0 && k !== last) c += (w.length < 2 ? 0.7 : 0.25) * Math.min(1, Math.hypot(p.x - pics[last].x, p.y - pics[last].y) * 1.6);
        // its share of the video so far, a little early or late is nothing
        c += 0.8 * Math.max(0, s.uses[k] + 1 - (share[k] * done) / count - 0.8);
        if (last >= 0 && p.size !== null && pics[last].size !== null) c += p.size === pics[last].size ? 0.3 : -0.1 * Math.abs(p.size - pics[last].size!);
        if (w.opens && p.size !== null) c += p.size === 0 ? -0.3 : p.size === 2 ? 0.2 : 0;
        // a clip the frame crops to a strip is best kept for short parts
        const strip = Math.max(0, 0.6 - p.shown);
        c += strip * Math.min(1.5, w.length / 3);
        // the first thing seen says where we are, and the last one leaves us somewhere
        if (done === 1 || done === count) c += strip * 2 - (p.size === 0 ? (done === 1 ? 0.7 : 0.4) : 0);
        // kept back for the peak: when there is enough else to show
        // (nor is a copy of it shown first)
        if (star >= 0 && p.like === pics[star].like && many > 2 && i < peak) c += 1.6;
        if (i === peak) c += k === star ? -4 : 0;
        c += ((hash(seed, i, k) % 100) / 100) * 0.05;
        next.push({ cost: s.cost + c, picks: [...s.picks, k], uses: s.uses.map((u, j) => (j === k ? u + 1 : u)) });
      });
    }
    next.sort((x, y) => x.cost - y.cost);
    const seen = new Set<string>();
    beam = [];
    for (const s of next) {
      const tail = `${s.picks.slice(-2).join()}|${s.uses.join()}`;
      if (seen.has(tail)) continue;
      seen.add(tail);
      beam.push(s);
      if (beam.length >= 60) break;
    }
  });
  // anything good that was never shown counts against a deal at the end
  const missed = (s: State) => (count >= pics.length ? s.uses.reduce((c, u, k) => c + (u === 0 && sound[k] ? 1.5 : 0), 0) : 0);
  const best = beam.sort((x, y) => x.cost + missed(x) - (y.cost + missed(y)))[0];
  const close = pics.map(() => false);
  const times = pics.map(() => 0);
  return best.picks.map((k, i) => {
    if (k < 0) return null;
    const p = pics[k];
    // the same picture again is seen from closer, then wide again; the peak shows all of it
    const closer = times[k]++ > 0 && !close[k] && i !== peak && p.roomy && p.size !== 2 && !p.notes?.text;
    close[k] = closer;
    return { id: p.id, closer };
  });
}

/** about how many seconds of clip a part plays through: a landing bursts, a wind-up runs, a hush hardly moves */
function playsThrough(m: MomentId, sec: { start: number; end: number }, beat: number, a: TrackAnalysis): number {
  const len = sec.end - sec.start;
  const r = RECIPES[m];
  let s = 0;
  for (let k = 0; k < 12; k++) s += r.speed({ u: (k + 0.5) / 12, tau: ((k + 0.5) / 12) * len, left: (1 - (k + 0.5) / 12) * len, beat });
  const lands = (t: number) => dropAt(a, t) >= 0.3;
  return (s / 12) * len * (1 + 0.15 * r.kick) + (lands(sec.start) ? r.burst * Math.min(len, beat * 3) * 0.7 : 0) + (lands(sec.end) ? Math.max(0, r.peak - 1) * Math.min(len / 2, beat * 4) * 0.25 : 0);
}

/* ───────── what every part does ───────── */

type LookOf = (id: string) => Preset | undefined;

/**
 * What every footage part does when Claude hasn't chosen its shots: its moment, the picture that suits it,
 * from one of its best seconds, and now and then a motion or a layout that serves it. Nothing is broken up
 * yet: that is spent over the whole cut once every picture is settled (withEffects). `parts` is the song
 * cut at the plan's parts; `given` are pictures already chosen for some of them.
 */
export function castShots(plan: VideoPlan, parts: TrackAnalysis, looks: (string | null)[], lookOf: LookOf, feel: Curves | null = null, given?: (i: number) => string | undefined): (PartShot | null)[] {
  const parents = parentsOf(parts);
  const song = originalOf(parts);
  const pics = picsOf();
  const off = useStudio.getState().graphicsOff;
  const secs = parts.sections;
  const moments = secs.map((sec, i): MomentId | null => {
    const sm = plan.moments?.[parents[i]];
    if (!sm || !styledClips(looks[i] ? lookOf(looks[i]!) : undefined)) return null;
    let k = 0;
    while (i - k > 0 && parents[i - k - 1] === parents[i]) k++;
    return momentOfPart(sm, { start: sec.start, end: sec.end, k, last: i === secs.length - 1 || parents[i + 1] !== parents[i] }, parts, feel);
  });
  const slots = secs.map((sec, i) => ({ start: sec.start, end: sec.end, shot: moments[i] }));
  const peak = peakOf(slots, song);
  const dealt = dealPictures(
    secs.map((sec, i) => (moments[i] ? { moment: moments[i]!, length: sec.end - sec.start, opens: parents[i - 1] !== parents[i] || dropAt(song, sec.start) >= 0.3, given: given?.(i) } : null)),
    pics,
    peak,
    Math.round(parts.duration * 10),
  );
  const taken = new Map<string, number>();
  const star = dealt[peak]?.id;
  return secs.map((sec, i) => {
    const m = moments[i];
    if (!m) return null;
    const h = hash(sec.group, parents[i], Math.round(sec.start * 100));
    // the picture with the words standing in it, and now and then the picture alone
    // (in a look that prints clips in one ink, alone means without their colours: rarer still)
    const inks = lookOf(looks[i]!)?.sceneParams?.colour !== 'clean';
    const shot: PartShot = { moment: m, style: plan.paint && (i === 0 || i === peak || h % (inks ? 12 : 4) > 0) ? 'inside' : 'plain', treatment: 'none' };
    const d = dealt[i];
    const pic = d && pics.find((p) => p.id === d.id);
    // two pictures side by side, on a part that runs or drifts and opens nothing
    const other = dealt[i + 1] ?? dealt[i - 1];
    if (pic && other && other.id !== pic.id && !pic.photo && (m === 'rush' || m === 'drift') && (h >>> 6) % 5 === 0 && styleOn('split', off)) shot.style = 'split';
    if (shot.style === 'plain') {
      const list = rank(MOTION_SERVES, m, MOTION_IDS).filter((x) => x !== 'play' && (MOTION_SERVES[x][m] ?? 0) >= 2);
      if (list.length && !pic?.photo && (h >>> 8) % 3 === 0) shot.motion = list[(h >>> 12) % list.length];
    }
    if (!d || !pic) return shot;
    shot.media = shot.style === 'split' && other ? [pic.id, other.id] : [pic.id];
    if (pic.notes) {
      shot.focusX = pic.notes.focusX;
      shot.focusY = pic.notes.focusY;
    }
    // each time it is up it starts on another of its good seconds; the best one waits for the peak
    if (pic.starts.length) {
      const had = taken.get(pic.id) ?? 0;
      const n = pic.starts.length;
      const best = pic.id === star && n > 1;
      const turn = (k: number) => pic.starts[i === peak ? k % n : best ? 1 + ((had + k) % (n - 1)) : (had + k) % n];
      // (one whose own shot goes on for as long as the part plays, when there is one, else the longest)
      const need = playsThrough(m, sec, feltBeat(song.bpm), song);
      const opens = i === 0 || dropAt(song, sec.start) >= 0.3;
      const blocked = measuredOf(pic.id)?.blocked;
      const turns = Array.from({ length: n }, (_, k) => k);
      const fits = turns.filter((k) => turn(k).room >= need);
      const long = fits.find((k) => !hiddenIn(blocked, turn(k).at, need, opens)) ?? fits[0] ?? turns.reduce((b, k) => (turn(k).room > turn(b).room + 0.01 ? k : b), 0);
      const at = turn(long);
      if (i !== peak) taken.set(pic.id, had + long + 1);
      // (what a strong landing shows is left to what happens in the clip, unless its takes are known)
      if ((pic.notes?.takes ?? measuredOf(pic.id)?.takes)?.length || !(dropAt(song, sec.start) >= 0.3)) shot.from = Math.round(at.at * 100) / 100;
      if (at.focusX !== undefined && at.focusY !== undefined) {
        shot.focusX = at.focusX;
        shot.focusY = at.focusY;
      }
    }
    // (a reveal opens close by itself)
    if (d.closer && m !== 'reveal') shot.zoom = pic.size === 0 ? 1.35 : 1.22;
    return shot;
  });
}

/**
 * The shots with the effects the video can afford (budget.ts). `offer`: 'all' puts them where Hum thinks the
 * song earns them; 'peak' only keeps what was asked for in bounds, and lights up the peak. `hand`: what the
 * person set, `left`: parts placed on purpose. Neither is changed.
 */
export function withEffects(plan: VideoPlan, parts: TrackAnalysis, looks: (string | null)[], lookOf: LookOf, shots: (PartShot | null)[], feel: Curves | null, o: { offer: 'all' | 'peak'; hand?: (PartShot | null)[] | null; left?: (i: number) => boolean }): (PartShot | null)[] {
  return spend(
    parts.sections.map((sec, i) => {
      const look = looks[i] ? lookOf(looks[i]!) : undefined;
      const hand = o.hand?.[i];
      const shot = shots[i];
      const blocked = shot?.media?.[0] && shot.from !== undefined ? measuredOf(shot.media[0])?.blocked : undefined;
      const hidden = !!blocked && hiddenIn(blocked, shot!.from!, playsThrough(isMoment(shot!.moment) ? shot!.moment : 'drift', sec, feltBeat(parts.bpm), originalOf(parts))) > Math.min(0.5, (sec.end - sec.start) / 4);
      const fixed = !!hand?.style || !!hand?.treatment || !!hand?.media?.length || !!o.left?.(i);
      return { start: sec.start, end: sec.end, shot: styledClips(look) ? (fixed ? layShot(shots[i], hand) : shots[i]) : null, look: look?.sceneParams, fixed, ...(hidden ? { hidden } : {}) };
    }),
    originalOf(parts),
    feel,
    { offer: o.offer, paint: !!plan.paint, off: useStudio.getState().graphicsOff },
  ).map((s, i) => {
    const hand = o.hand?.[i];
    return hand?.style || hand?.treatment || hand?.media?.length || o.left?.(i) ? shots[i] : s;
  });
}

/** both at once: for a plan whose clips aren't timed against the song */
export function momentShots(plan: VideoPlan, parts: TrackAnalysis, looks: (string | null)[], lookOf: LookOf, feel: Curves | null = null): (PartShot | null)[] {
  return withEffects(plan, parts, looks, lookOf, castShots(plan, parts, looks, lookOf, feel), feel, { offer: 'all' });
}
