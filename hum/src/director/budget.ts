/**
 * How much of a video may be spent on effects, and on what.
 *
 * People bring footage to see it. So most of a video shows it plainly, and what breaks the picture up is
 * spent the way an editor would spend it: seldom, briefly, and only where the song does something.
 *
 *   heavy     the picture is taken apart (Mosh, Sort, Cells, Readout), or colour takes most of it (an
 *             Inside shot marked `full`)
 *   graphic   the picture is there but shares the frame: collages, boards, big flat shapes, flat prints
 *   light     the picture, whatever stands in it
 *
 * `spend` goes over the whole cut once every part has its picture, so it holds for Hum's own choices and
 * for Claude's alike. A part the person set, and the signature and match cuts placed on purpose, are never
 * changed; they only count. The same cut always comes out the same.
 */
import type { ParamValues, PartShot, TrackAnalysis } from '../core/types';
import { feltIn, type Curves } from '../feeling';
import { dropAt } from '../moments';
import { styleOn, treatmentOn, type GraphicId } from '../shot/graphics';

export type Weight = 'heavy' | 'graphic' | 'light';

const HEAVY = ['mosh', 'sort', 'cells', 'readout'];
const GRAPHIC_TREATMENTS = ['collage', 'trace', 'stepout', 'cutouts', 'auto'];
const GRAPHIC_STYLES = ['poster', 'window', 'slab', 'grid', 'split', 'auto'];

/** what a part does to its picture, from its own shot over its look's settings */
export function weightOf(shot: PartShot | null | undefined, look: ParamValues | undefined): Weight {
  const style = String(shot?.style ?? look?.style ?? 'auto');
  if (style === 'inside') return shot?.full ? 'heavy' : 'light';
  const treatment = String(shot?.treatment ?? look?.treatment ?? 'none');
  if (HEAVY.includes(treatment)) return 'heavy';
  return GRAPHIC_TREATMENTS.includes(treatment) || GRAPHIC_STYLES.includes(style) || look?.colour === 'flat' ? 'graphic' : 'light';
}

export interface Slot {
  start: number;
  end: number;
  /** what it shows (null: not a footage part) */
  shot: PartShot | null;
  look?: ParamValues;
  /** set by the person, or placed on purpose: counted, never changed */
  fixed?: boolean;
  /** something stands in front of the lens for a good part of it: hard enough to read as it is */
  hidden?: boolean;
}

export interface Spending {
  /** put something on the best places where nothing was asked for: any effect (Hum's own cut), or only the colour of the peak */
  offer: 'all' | 'peak';
  /** the video stands its words in the footage, so a shot can be full */
  paint: boolean;
  off: readonly GraphicId[];
}

/** at most this share of the footage's time, and one of them for about every so many seconds */
const HEAVY_SHARE = 0.15;
const HEAVY_EVERY = 20;
const GRAPHIC_SHARE = 0.16;
/** a heavy part is over in this long, and this long goes by before the next (s) */
const LONGEST = 5;
const APART = 4;

type Why = 'lands' | 'leads' | 'breaks' | 'fills' | 'middle';

/** what the song does at a part that an effect could land on, and how strongly, 0..1 */
export function placeOf(a: TrackAnalysis, start: number, end: number): { why: Why; score: number } | null {
  const land = start > 0.5 ? dropAt(a, start) : 0;
  const lead = dropAt(a, end);
  const beat = 60 / Math.max(50, Math.min(200, a.bpm || 120));
  const all: { why: Why; score: number }[] = [];
  if (land >= 0.3) all.push({ why: 'lands', score: 0.6 + 0.4 * land });
  if (lead >= 0.3) all.push({ why: 'leads', score: 0.55 + 0.35 * lead });
  const i = a.sections.findIndex((s) => Math.abs(s.start - start) < 0.1);
  const sec = a.sections[i];
  const was = a.sections[i - 1];
  if (sec && was) {
    if (sec.energy - was.energy > 0.25) all.push({ why: 'lands', score: 0.6 });
    if ((sec.label === 'break' || sec.label === 'bridge') && was.label !== sec.label) all.push({ why: 'breaks', score: 0.55 });
  }
  // a fill: the drums crowd into the last two beats of it
  const hits = (from: number, to: number) => (a.layers?.snare ?? []).filter((t) => t >= from && t < to).length;
  const last = hits(end - beat * 2, end - 0.02);
  if (last >= 4 && last > hits(end - beat * 6, end - beat * 2)) all.push({ why: 'fills', score: 0.45 });
  // deep into a long loud section, where another plain cut would be one too many
  const loud = a.sections.find((s) => start > s.start + 8 && end < s.end - 3);
  if (loud && loud.energy > 0.65 && end - start < 3.2) all.push({ why: 'middle', score: 0.35 - 0.1 * Math.abs((start - loud.start) / (loud.end - loud.start) - 0.6) });
  return all.sort((x, y) => y.score - x.score)[0] ?? null;
}

/** the part the whole video builds up to: the strongest landing, else the opening of the loudest part */
export function peakOf(slots: { start: number; end: number; shot: unknown }[], a: TrackAnalysis): number {
  let best = -1;
  let most = -1;
  slots.forEach((s, i) => {
    if (!s.shot || i === 0) return;
    const e = a.sections.find((x) => s.start >= x.start - 0.05 && s.start < x.end)?.energy ?? 0;
    const opens = a.sections.some((x) => Math.abs(x.start - s.start) < 0.1);
    const score = 2 * dropAt(a, s.start) + e + (opens ? 0.2 : 0);
    if (score > most + 1e-6) {
      most = score;
      best = i;
    }
  });
  return best;
}

/** what suits each kind of place: what breaks up toward the cut before a landing, what falls back into the picture after one */
const SUITS: Record<Why, string[]> = { leads: ['cells'], fills: ['cells', 'sort'], lands: ['mosh', 'sort', 'full'], breaks: ['readout'], middle: ['sort', 'mosh'] };

/** the part as filmed: the same picture with nothing done to it, in its own colours where the look would print it in one ink */
function calm(shot: PartShot, look: ParamValues | undefined, o: Spending): PartShot {
  const { full: _f, ...rest } = shot;
  const keeps = shot.style === 'inside' || ((shot.style === 'plain' || shot.style === 'caption') && (!o.paint || look?.colour === 'clean'));
  return { ...rest, treatment: 'none', style: keeps ? shot.style : o.paint ? 'inside' : 'plain' };
}

function put(shot: PartShot, what: string): PartShot {
  const { full: _f, ...rest } = shot;
  return what === 'full' ? { ...rest, style: 'inside', treatment: 'none', full: true } : { ...rest, style: 'plain', treatment: what, motion: 'play' };
}

/** the shots with the effects they can afford; the rest of them plain. `song` has the song's own sections */
export function spend(slots: Slot[], song: TrackAnalysis, feel: Curves | null, o: Spending): (PartShot | null)[] {
  const out = slots.map((s) => s.shot);
  const weight = (i: number): Weight => (out[i] ? weightOf(out[i], slots[i].look) : 'light');
  const total = slots.reduce((t, s) => t + (s.shot ? s.end - s.start : 0), 0);
  if (!total) return out;
  const length = (i: number) => slots[i].end - slots[i].start;
  const peak = peakOf(slots, song);

  // a picture is met as it was filmed: the first part that shows it is never broken up
  const met = new Set<string>();
  const first = slots.map((s) => {
    const id = s.shot?.media?.[0];
    if (!id || met.has(id)) return !!s.shot && !id && met.size === 0;
    met.add(id);
    return true;
  });
  const top = feel?.lines.length ? Math.max(...feel.lines.map((l) => l.weight)) : 1;
  /** a line that matters is sung here: the picture and the words are enough */
  const matters = (i: number) => {
    const w = feel ? (feltIn(feel, slots[i].start, slots[i].end).line?.weight ?? 0) : 0;
    return w >= 0.65 || (w > 0 && w >= top);
  };

  const asked = out.map((s, i) => !!s && !slots[i].fixed && weight(i) === 'heavy');
  const wanted = out.map((s, i) => (asked[i] ? (s!.full && s!.style === 'inside' ? 'full' : String(s!.treatment ?? slots[i].look?.treatment ?? 'none')) : ''));
  const wasGraphic = out.map((s, i) => !!s && !slots[i].fixed && weight(i) === 'graphic');
  // everything starts plain, and what can be afforded is put back
  const kept = out.slice();
  out.forEach((s, i) => {
    if (s && (asked[i] || wasGraphic[i])) out[i] = calm(s, slots[i].look, o);
  });

  let heavyTime = slots.reduce((t, s, i) => t + (s.fixed && weight(i) === 'heavy' ? length(i) : 0), 0);
  let count = slots.filter((s, i) => s.fixed && weight(i) === 'heavy').length;
  const most = 1 + Math.floor(total / HEAVY_EVERY);
  const heavyNear = (i: number) =>
    slots.some((s, k) => k !== i && s.shot && weight(k) === 'heavy' && (Math.abs(k - i) === 1 || (k < i ? slots[i].start - s.end : s.start - slots[i].end) < APART));
  const can = (id: string) => (id === 'full' ? o.paint : treatmentOn(id, o.off));

  const places = slots
    .map((s, i) => ({ i, place: s.shot && !s.fixed ? placeOf(song, s.start, s.end) : null }))
    .flatMap(({ i, place }) => (place && (asked[i] || o.offer === 'all' || i === peak) ? [{ i, ...place, score: place.score + (asked[i] ? 0.25 : 0) + (i === peak ? 0.6 : 0) }] : []))
    .sort((x, y) => y.score - x.score || x.i - y.i);
  const used: string[] = [];
  for (const { i, why } of places) {
    if (count >= most) break;
    const isPeak = i === peak;
    // (the last picture of a video is one to be left with)
    if (slots[i].hidden || i === slots.length - 1) continue;
    if (i === 0 || matters(i) || length(i) > LONGEST || length(i) < 0.6 || heavyNear(i)) continue;
    // (the peak may be the first sight of the picture kept for it: colour leaves the people in it as filmed)
    if (first[i] && !isPeak) continue;
    if (heavyTime + length(i) > Math.max(HEAVY_SHARE * total, 3)) continue;
    const own = wanted[i] || String(slots[i].look?.treatment ?? '');
    const list = isPeak ? ['full'] : [...(asked[i] || SUITS[why].includes(own) ? [own] : []), ...[...SUITS[why]].sort((x, y) => used.filter((u) => u === x).length - used.filter((u) => u === y).length)];
    const what = list.find((id) => can(id));
    if (!what) continue;
    out[i] = put(out[i]!, what);
    used.push(what);
    heavyTime += length(i);
    count++;
  }

  // the shapes and boards: a few, apart from each other and from the heavy ones, never the first sight of a picture
  let graphicTime = slots.reduce((t, s, i) => t + (s.fixed && weight(i) === 'graphic' ? length(i) : 0), 0);
  for (const i of slots.map((_, k) => k)) {
    if (!wasGraphic[i] || slots[i].hidden || i === slots.length - 1 || weight(i) !== 'light' || first[i] || i === peak || matters(i)) continue;
    const near = [i - 1, i + 1].some((k) => slots[k]?.shot && weight(k) !== 'light') || (slots[i - 2]?.shot && weight(i - 2) === 'graphic');
    if (near || length(i) > 6 || graphicTime + length(i) > GRAPHIC_SHARE * total) continue;
    const shot = kept[i]!;
    if (!styleOn(String(shot.style ?? 'plain'), o.off) || !treatmentOn(String(shot.treatment ?? 'none'), o.off)) continue;
    out[i] = shot;
    graphicTime += length(i);
  }
  return out;
}
