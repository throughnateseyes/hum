/**
 * Which of the person's clips and photos a place shows when, worked out for the whole song at once, so any
 * moment is the same however it is reached.
 *
 * A turn is one main picture, held from one time to another, with up to three more to show beside it.
 * Pictures only change where the scene's camera cuts (or a part of a video begins), so nothing swaps
 * under the eye: soon after one another where the song is loud, seldom where it is quiet, always on a
 * strong drop. In a video plan, a part that was given pictures, a start and a focus (the director's
 * choice or the person's, shot/partShots.ts) has them; the rest are dealt round the deck. In loud parts,
 * where cuts come fast, the next picture is one whose subject sits near where the last one's was.
 */
import type { ClipAsset, MediaNotes, PartShot, PhotoAsset, TrackAnalysis } from '../../core/types';
import { clearParts, logOf, stayClear, stayIn } from '../../log';
import { notesOf } from '../../director/media';
import { dropAt } from '../../moments';
import { PRESETS } from '../../presets';
import { MAX_STILLS, addedAt, mostClips } from '../../shot/run';
import { shotOfPart } from '../../shot/partShots';
import { useStudio } from '../../state/store';
import { STRONG, mix } from './song';

export interface Pic {
  id: string;
  clip: ClipAsset | null;
  photo: PhotoAsset | null;
  /** width over height */
  aspect: number;
  /** seconds (a photo lasts for ever) */
  duration: number;
}

/** one picture for one turn */
export interface Cue {
  /** its place in the deck */
  pic: number;
  /** the second of the clip it starts on, and how fast it runs */
  from: number;
  rate: number;
  /** where its subject is, 0..1 from the left and from the bottom, and how far it is pushed in */
  x: number;
  y: number;
  zoom: number;
}

export interface Turn {
  start: number;
  end: number;
  main: Cue;
  /** other pictures to show beside it: the first may move, the rest are stills */
  side: Cue[];
}

/** notes as the watching step may leave them: a clip's own shots, how good it is, what looks the same */
type Seen = MediaNotes & { takes?: { from: number; to: number; good: number; focusX?: number; focusY?: number }[]; good?: number; like?: string };

export function deckOf(clips: ClipAsset[], photos: PhotoAsset[], fallback: PhotoAsset | undefined): Pic[] {
  const own = photos.filter((p) => !p.builtin).slice(0, MAX_STILLS);
  const still = (p: PhotoAsset): Pic => ({ id: p.id, clip: null, photo: p, aspect: p.width / Math.max(1, p.height), duration: 1e6 });
  const deck: Pic[] = [...clips.slice(0, mostClips()).map((c) => ({ id: c.id, clip: c, photo: null, aspect: c.width / Math.max(1, c.height), duration: c.duration })), ...own.map(still)];
  deck.sort((x, y) => addedAt(x.id) - addedAt(y.id));
  return deck.length || !fallback ? deck : [still(fallback)];
}

/** the parts of a video plan this scene plays, with what each was given; null: no plan, the look plays the whole song */
export function partsOf(sceneId: string, a: TrackAnalysis): ({ shot: PartShot | null } | null)[] | null {
  const s = useStudio.getState();
  const plan = s.plan;
  if (!s.planOn || !plan?.flat || plan.looks.length !== a.sections.length) return null;
  const all = [...s.customPresets, ...PRESETS];
  const mine = plan.looks.map((id, i) => (id && all.find((p) => p.id === id)?.sceneId === sceneId ? { shot: shotOfPart(i, s) } : null));
  // (this look put over a plan that doesn't have it, a preview say: it plays as if there were none)
  return mine.some(Boolean) ? mine : null;
}

/** how long a clip may run before it is over */
const usable = (p: Pic) => Math.max(0.4, p.duration - 0.2);

/** the second of its clip a cue shows, `since` seconds into its turn (a clip too short for its turn begins again) */
export function secondOf(cue: Cue, pic: Pic, since: number): number {
  const s = cue.from + since * cue.rate;
  const end = usable(pic);
  return s < end ? s : 0.05 + ((s - end) % Math.max(0.3, end - 0.05));
}

export function dealTurns(a: TrackAnalysis, deck: Pic[], cuts: readonly number[], parts: ReturnType<typeof partsOf>, solo: PartShot | null): Turn[] {
  if (!deck.length) return [];
  const seen = deck.map((p): Seen | undefined => {
    const n = notesOf(p.id) as Seen | undefined;
    if (n?.takes || n?.good !== undefined) return n;
    // (what was measured in it is known without anybody's notes)
    const log = logOf(p.id);
    return log ? ({ ...n, takes: log.takes, good: log.good, like: log.like } as Seen) : n;
  });
  const partAt = (t: number) => {
    const i = a.sections.findIndex((s) => t < s.end - 1e-3);
    return i < 0 ? a.sections.length - 1 : i;
  };
  const starts = deck.map((_, i) => {
    const n = seen[i];
    const good = (n?.takes ?? []).filter((k) => k.good >= 0.45 && k.to - k.from > 1.5).sort((x, y) => y.good - x.good);
    // (from where nothing is in front of the lens)
    return good.length ? good.map((k) => (clearParts(logOf(deck[i].id)?.blocked, k.from, k.to, 1.5)[0] ?? k).from + 0.1) : (n?.ins ?? []).map((k) => k.at);
  });
  const used = deck.map(() => 0);
  // where each clip has got to: one shown again with no good start left carries on from there
  const cursor = deck.map(() => 0.05);
  // a picture that is no good is left out while there are others
  const fine = deck.map((_, i) => i).filter((i) => (seen[i]?.good ?? 1) >= 0.25);
  const deal = fine.length >= Math.min(3, deck.length) ? fine : deck.map((_, i) => i);

  const cueFor = (i: number, need: number, shot: PartShot | null, at?: number, opens = false): Cue => {
    const p = deck[i];
    const n = seen[i];
    const end = usable(p);
    let from = 0.05;
    if (p.clip) {
      if (at !== undefined) from = at;
      else from = starts[i][used[i]] ?? cursor[i];
      used[i]++;
      // kept as near as the clip's length allows
      if (from + need > end) from = need < end ? (at !== undefined || starts[i].length ? end - need : 0.05) : 0.05;
      from = Math.max(0.05, from);
      // and inside one of the clip's own shots, when one is long enough
      const blocked = at === undefined ? logOf(p.id)?.blocked : undefined;
      if (n?.takes && blocked) from = stayClear(n.takes, blocked, from, need, opens) ?? from;
      else if (n?.takes && n.takes.length > 1) from = stayIn(n.takes, from, need) ?? from;
    }
    // a clip a little too short for its turn is slowed to last
    const rate = p.clip && need > end - from ? Math.max(0.6, (end - from) / need) : 1;
    cursor[i] = from + need * rate;
    const take = n?.takes?.find((k) => from >= k.from - 0.2 && from < k.to);
    return { pic: i, from, rate, x: shot?.focusX ?? take?.focusX ?? n?.focusX ?? 0.5, y: shot?.focusY ?? take?.focusY ?? n?.focusY ?? 0.52, zoom: shot?.zoom ?? 1 };
  };

  // where the main picture changes
  const marks = new Set<number>(cuts.filter((t) => t < a.duration - 0.3));
  a.sections.forEach((s, i) => (!parts || parts[i]) && marks.add(s.start));
  const times = [...marks].sort((x, y) => x - y).filter((t, i, all) => i === 0 || t - all[i - 1] > 0.05);
  const at: { t: number; part: number; opens: boolean }[] = [];
  let last = -99;
  let run = false;
  for (const t of times) {
    const i = partAt(t);
    if (parts && !parts[i]) {
      run = false;
      continue;
    }
    const opens = Math.abs(a.sections[i].start - t) < 0.06;
    const lands = dropAt(a, t) >= STRONG;
    const own = opens && !!parts?.[i]?.shot?.media?.length;
    if (!run || own || lands || t - last >= mix(8.5, 2.6, a.sections[i].energy)) {
      at.push({ t, part: i, opens });
      last = t;
    }
    run = true;
  }

  const turns: Turn[] = [];
  let queue: number[] = [];
  let prev = -1;
  at.forEach((m, k) => {
    const partEnd = parts ? a.sections[m.part].end : a.duration;
    // (a run of this look's parts goes on until the next change)
    let end = at[k + 1]?.t ?? a.duration;
    if (parts) {
      let j = m.part;
      while (j + 1 < a.sections.length && parts[j + 1]) j++;
      end = Math.min(end, a.sections[j]?.end ?? partEnd);
    }
    const shot = parts ? (parts[m.part]?.shot ?? null) : solo;
    const list = (shot?.media ?? []).map((id) => deck.findIndex((p) => p.id === id)).filter((x) => x >= 0);
    // how many turns this part has had already
    let nth = 0;
    while (k - nth - 1 >= 0 && at[k - nth - 1].part === m.part) nth++;
    let i: number;
    if (list.length) i = list[nth % list.length];
    else {
      // round the deck, every picture once before any comes again: the next one that isn't (or doesn't look
      // like) the one just shown; where cuts are fast, whichever of the next two sits nearer to it
      if (!queue.length) queue = [...deal];
      const alike = (x: number) => x === prev || (!!seen[x]?.like && seen[x]?.like === seen[prev]?.like);
      let next = queue.filter((x) => !alike(x));
      if (!next.length) next = deal.filter((x) => !alike(x));
      const was = turns[turns.length - 1]?.main;
      const far = (x: number) => (was ? Math.hypot((seen[x]?.focusX ?? 0.5) - was.x, (seen[x]?.focusY ?? 0.5) - was.y) : 0);
      i = next.slice(0, a.sections[m.part].energy > 0.6 ? 2 : 1).sort((x, y) => far(x) - far(y))[0] ?? queue[0];
      queue = queue.filter((x) => x !== i);
    }
    const first = nth === 0 && i === list[0];
    const chosen = first ? (shot?.hit !== undefined && shot.on !== undefined ? shot.hit - shot.on : shot?.from) : undefined;
    const main = cueFor(i, end - m.t, first || (list.length > 0 && i === list[0]) ? shot : null, chosen, k === 0 || dropAt(a, m.t) >= STRONG);
    // beside it: the rest of its list, then the ones after it in the deck; one that moves comes first
    const others: number[] = [];
    for (const x of [...list, ...Array.from({ length: deck.length }, (_, j) => (i + 1 + j) % deck.length)]) if (x !== i && !others.includes(x)) others.push(x);
    const pick = others.slice(0, 6);
    const moves = pick.findIndex((x) => deck[x].clip);
    if (moves > 0) pick.unshift(...pick.splice(moves, 1));
    const side = pick.slice(0, 3).map((x): Cue => {
      const n = seen[x];
      const p = deck[x];
      return { pic: x, from: p.clip ? Math.min(starts[x][0] ?? p.duration * 0.35, Math.max(0.05, usable(p) - (end - m.t))) : 0, rate: 1, x: n?.focusX ?? 0.5, y: n?.focusY ?? 0.52, zoom: 1 };
    });
    side.forEach((c) => (c.from = Math.max(0.05, c.from)));
    turns.push({ start: m.t, end, main, side });
    prev = i;
  });
  return turns;
}

/** the turn on at time t (between a video's parts, the nearest one: a look on its way out keeps its own) */
export function turnAt(turns: Turn[], t: number): number {
  let best = -1;
  let far = Infinity;
  for (let i = 0; i < turns.length; i++) {
    const d = t < turns[i].start - 1e-3 ? turns[i].start - t : t >= turns[i].end - 1e-3 ? t - turns[i].end + 1e-4 : 0;
    // (a picture on its way in stands at its first frame only if nothing of this look has just ended)
    if (d < far) {
      far = d;
      best = i;
    }
  }
  return best;
}
