/**
 * Directing a video from the person's own footage, in small steps (server/steps/footage.ts):
 *
 *   watch    notes on each clip and photo, once ever (media.ts)
 *   story    the idea, a moment per section, which pictures belong where
 *   (plan)   the looks, told the story (state/plan.ts requestVideoPlan)
 *   shots    what each footage part of the cut video shows
 *   review   small stills of it, once: the weak shots are replaced while it plays
 *
 * Claude only ever chooses: which picture, which second, which moment, which template. The cutting,
 * speeds, cameras and exact times are worked out by code. What it chose is kept on the plan by time
 * (VideoPlan.cues), under whatever the person set by hand. Any step may fail: the next one carries on
 * with what there is, and `note` says so in a line.
 */
import { isCamera } from '../inside/cameraIds';
import { textBetween } from '../audio/lyrics';
import type { Lyrics, MediaNotes, PartShot, TrackAnalysis } from '../core/types';
import { feltLine } from '../feeling';
import { INSIDE_PALETTES, PALETTE_LINES } from '../inside/palettes';
import { MOTION_IDS, MOTION_SERVES, isMotion } from '../shot/motion';
import { styleOn, treatmentOn } from '../shot/graphics';
import { STYLE_IDS, STYLE_SERVES, isStyle } from '../shot/styles';
import { TREATMENT_IDS, TREATMENT_SERVES, isTreatment } from '../shot/treatments';
import { layShot, type ShotCue } from '../shot/partShots';
import { dropAt, isMoment, momentsFor, type MomentId, type Serves } from '../moments';
import { carryByTime, carryEdits, flattenPlan, keptOnly } from '../state/flatPlan';
import { LYRIC_MEDIUMS, type LyricMedium } from '../state/lyricPlan';
import { findLook, partEdits, sectionIndexAt, validPlan, type VideoPlan } from '../state/plan';
import { parentsOf } from '../state/planCache';
import { useStudio } from '../state/store';
import { audioEngine } from '../audio/engine';
import { requestStep, type StepReply } from './client';
import { styledClips } from './footage';
import { curvesFor, curvesNow, readFeeling } from './feeling';
import { framesSent } from './footageNotice';
import { dealMix } from './mix';
import { castShots, withEffects } from './footageShots';
import { allLogged } from '../log';
import { loggedBody, notesOf, ownMedia, recallNotes, unwatched, watchMedia } from './media';
import { beginTiming, landable, readClips, timeCut } from './footageTiming';
import type { AccentKind, Wanted } from '../timing';
import { SIGNATURE_LINES, SIGNATURE_OPS, readRecipe, setSignature, type SignatureRecipe } from '../shot/treatments/signature';
import { beginRhymes, bestRhyme, findRhymes, type Rhyme } from './matchCuts';
import { footageNeed } from '../shot/sequence';
import { runOfCut } from './footageTiming';

/** one Make: what stops it and how it says where it is */
export interface MakeRun {
  signal: AbortSignal;
  say: (text: string, n?: number, of?: number) => void;
  /** a step that failed, in one short line */
  note: (line: string) => void;
}

/** the treatment of the whole video; `sections` has one entry per section of the song */
export interface Story {
  title: string;
  idea: string;
  arc: string;
  /** the colours the whole video is painted in (src/inside/palettes.ts) */
  paint?: string;
  sections: { moment: MomentId; media: string[]; footage: boolean; note: string }[];
  /** who or what comes back across the clips (media ids), where and when, and what each picture does in the telling */
  cast?: { name: string; media: string[] }[];
  world?: string;
  roles?: Record<string, Role>;
  /** the one moment the video turns on: the song second, and the treatment invented for it */
  signature?: SignatureRecipe & { at: number; words: string; why: string };
}

export type Role = 'establishing' | 'character' | 'detail' | 'payoff' | 'texture';
const ROLES: readonly Role[] = ['establishing', 'character', 'detail', 'payoff', 'texture'];

/** the second a signature starts: the line in its section with most of its words, else the section's start */
function signatureAt(a: TrackAnalysis, lyr: Lyrics | null, section: number, words: string): number {
  const sec = a.sections[section];
  if (!sec) return -1;
  const want: string[] = words.toLowerCase().match(/[\p{L}']+/gu) ?? [];
  if (!want.length || !lyr?.synced) return sec.start;
  let best = { at: sec.start, n: 0 };
  for (const l of lyr.lines) {
    if (l.t < sec.start - 0.05 || l.t >= sec.end) continue;
    const has: string[] = l.text.toLowerCase().match(/[\p{L}']+/gu) ?? [];
    const n = want.filter((w) => has.includes(w)).length;
    if (n > best.n) best = { at: l.t, n };
  }
  return best.at;
}

let current: AbortController | null = null;

/** start a Make: an earlier one still running is stopped */
export function beginMake(): MakeRun & { end: () => void; abort: () => void } {
  current?.abort();
  const ctrl = new AbortController();
  current = ctrl;
  const set = useStudio.getState().set;
  const lines: string[] = [];
  set({ making: { text: 'Getting ready' }, makeNote: '' });
  return {
    signal: ctrl.signal,
    say: (text, n, of) => {
      if (current === ctrl) set({ making: { text, ...(of ? { n, of } : {}) } });
    },
    note: (line) => {
      lines.push(line);
      if (current === ctrl) set({ makeNote: lines.join(' ') });
    },
    end: () => {
      if (current !== ctrl) return;
      current = null;
      set({ making: null });
    },
    abort: () => ctrl.abort(),
  };
}

// the signature the video on now has, for the stage to draw (shot/treatments/signature.ts)
useStudio.subscribe((s, was) => {
  if (s.plan !== was.plan) setSignature(s.plan?.signature ?? s.plan?.flat?.src.signature);
});

// what went wrong belongs to the song it was said about
useStudio.subscribe((s, was) => {
  if (s.track !== was.track && s.makeNote) s.set({ makeNote: '' });
});

/** stop the Make that is running, at whatever step it is */
export function cancelMake() {
  current?.abort();
}

/** a story no video has come of yet (its Make was stopped): the next Make that asks the very same is given it */
let unused: { asked: string; r: StepReply } | null = null;
async function askOnce(mode: 'story', body: Record<string, unknown>, opts: { signal: AbortSignal }): Promise<StepReply> {
  const asked = JSON.stringify(body);
  if (unused?.asked === asked) return unused.r;
  unused = null;
  const r = await requestStep(mode, body, opts);
  if (r.ok) unused = { asked, r };
  return r;
}
/** a video came of it, or nothing can: the next one is asked for */
export function storyUsed() {
  unused = null;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const r2 = (v: number) => Math.round(v * 100) / 100;

/* ───────── what every step is told ───────── */

interface Seen {
  key: string;
  id: string;
  seconds: number;
  notes: MediaNotes;
}

/** the media Claude has notes on, with the short keys this request calls them by */
function seenMedia(): Seen[] {
  let c = 0;
  let p = 0;
  return ownMedia().flatMap((m) => {
    const notes = notesOf(m.id);
    if (!notes) return [];
    return [{ key: m.kind === 'clip' ? String.fromCharCode(65 + c++) : `P${++p}`, id: m.id, seconds: m.kind === 'clip' ? m.clip.duration : 0, notes }];
  });
}

const mediaBody = (seen: Seen[]) =>
  seen.map(({ key, id, seconds, notes: n }) => ({
    key,
    kind: n.kind,
    seconds: r2(seconds),
    subject: n.subject,
    mood: n.mood,
    energy: n.energy,
    bright: n.measure.bright,
    size: n.size,
    camera: n.camera,
    shake: n.measure.shake,
    faces: n.faces,
    text: n.text,
    ins: n.ins.map((x) => ({ at: r2(x.at), why: x.why })),
    ...(n.kind === 'clip' ? { moments: landable(id, n) } : {}),
    ...loggedBody(n, (x) => seen.find((s) => s.id === x)?.key ?? ''),
  }));

const idsOf = (keys: unknown, seen: Seen[], max: number): string[] => {
  const out: string[] = [];
  for (const k of Array.isArray(keys) ? keys : []) {
    const id = seen.find((s) => s.key === k)?.id;
    if (id && !out.includes(id) && out.length < max) out.push(id);
  }
  return out;
};

/* what each choice is, in a line: the ids and the moments they serve come from the templates themselves */
const STYLE_LINES: Record<string, string> = {
  inside: 'the footage as a place: the words being sung stand in it at full size, behind people and buildings, along walls or on the road; what was filmed stays as it is, and in loud moments the sky or the far distance turns to flat colour on the beat, with bars and rays',
  plain: 'the footage alone, nothing on it',
  caption: 'the footage with a small slate in one corner',
  poster: 'one enormous word on a flat field, the footage seen only inside its letters',
  window: 'a flat colour field with one large opening, the footage inside it',
  slab: 'a flat band of the accent cropping the footage from one edge',
  grid: 'the frame cut into cells that fill and empty on the beat, the footage in some',
  split: 'two or three panels side by side, each another crop or picture (give it two media)',
};
const TREATMENT_LINES: Record<string, string> = {
  none: 'the picture as it is',
  mosh: 'on a landing it melts along its own motion, then comes back block by block; for a second it can barely be read',
  sort: 'on a landing everything round the subject smears into streaks, then comes back',
  cells: 'it breaks into characters and blocks from the edges in, toward a cut, the subject left clear',
  readout: 'it goes grey, with coarse pixels at the edges and numbered boxes in full colour locked on what matters, like a machine looking',
  collage: 'one big picture with cut-out pieces of others over it (give it three or four media)',
  trace: 'pictures pinned up as a tracking board with lines between them (give it two to four media)',
  echo: 'the person lifted out of their clip: a trail of them behind, and clones of them stepping out to either side on the kicks (a clip with one clear person moving)',
  stepout: 'the picture closes into a bordered window and the person stands out over its edge, then the window falls away (a clip with one clear person close to the camera)',
  cutouts: 'a sticker collage: the person white-edged, with people cut out of the other media landing round them on the kicks (give it two to four media with people in them)',
};
const MOTION_LINES: Record<string, string> = {
  play: 'plays',
  stutter: 'repeats the last beat on hits',
  echo: 'trails ghosts of its last frames',
  reverse: 'runs backwards',
  slices: 'strips of it a moment apart',
};

const choices = <T extends string>(ids: readonly T[], serves: Record<T, Serves>, lines: Record<string, string>) =>
  ids.map((id) => ({ id, line: lines[id] ?? id, serves: (Object.entries(serves[id]) as [string, number][]).filter(([, v]) => v >= 2).map(([m]) => m) }));

/** with lyrics on screen Poster has no word of its own to set, so it isn't offered */
/** (nor is what the person switched off, shot/graphics.ts: it would play as the plain picture) */
const vocabulary = (lyr: Lyrics | null, off = useStudio.getState().graphicsOff) => ({
  // Plain serves every moment, so it is told when to come up instead (SHOT_RULES)
  styles: choices(STYLE_IDS.filter((s) => (s !== 'poster' || !lyr?.lines.length) && styleOn(s, off)), STYLE_SERVES, STYLE_LINES).map((c) => (c.id === 'plain' || c.id === 'inside' ? { ...c, serves: [] } : c)),
  treatments: choices(TREATMENT_IDS.filter((t) => treatmentOn(t, off)), TREATMENT_SERVES, TREATMENT_LINES),
  motions: choices(MOTION_IDS, MOTION_SERVES, MOTION_LINES),
});

/* ───────── watch and story ───────── */

/**
 * Watch what has not been seen, then find the story. Null when there is none to follow (`closed`: no
 * AI here, or no access code, so nothing further should ask).
 */
export async function findStory(a: TrackAnalysis, lyr: Lyrics | null, wish: string, run: MakeRun): Promise<{ story: Story | null; closed: boolean }> {
  // (what happens in the clips before how far away things are in them: the watching shows Claude the first)
  beginTiming();
  beginRhymes(useStudio.getState().clips);
  const depth = import('./footageDepth');
  void depth.then((m) => m.beginDepth());
  // (while Claude is waited for, the depth of the seconds its notes name)
  const likely = (first: string[]) => void depth.then((m) => m.readLikely(run.signal, first));
  // what the words mean is read while the pictures are watched
  const reading = readFeeling(a, lyr, run.signal).catch(() => false);
  await recallNotes();
  const todo = unwatched();
  if (todo) {
    const media = ownMedia();
    const clips = media.some((m) => m.kind === 'clip');
    const what = clips ? (media.some((m) => m.kind === 'photo') ? 'footage' : 'clips') : 'photos';
    framesSent();
    // what happens in the clips is found first: the sheets show it
    await readClips(run);
    const w = await watchMedia({
      signal: run.signal,
      onProgress: (done, of) => {
        run.say(`Watching your ${what}`, Math.min(of, done + 1), of);
        if (done) likely([]);
      },
    });
    if (w.missed) {
      if (w.closed && !seenMedia().length) {
        run.note(`${w.reason} Hum planned this one by itself.`);
        return { story: null, closed: true };
      }
      run.note(seenMedia().length ? `Claude couldn’t watch ${w.missed === 1 ? 'one of your files' : `${w.missed} of your files`}, so the others carry the video.` : 'Claude couldn’t watch your footage this time, so Hum chose the shots.');
    }
  }
  const seen = seenMedia();
  if (!seen.length) return { story: null, closed: false };
  await readClips(run);
  likely([]);
  run.say('Feeling the song');
  await reading;
  if (run.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
  const feel = curvesNow(a, lyr);
  run.say('Finding the story');
  const mix = useStudio.getState().mix;
  const hints = momentsFor(a, feel);
  const r = await askOnce(
    'story',
    {
      wish,
      mix,
      track: { summary: a.summary, bpm: a.bpm, tags: a.tags },
      ...(feel.about ? { about: feel.about } : {}),
      ...(a.character ? { character: { genre: a.character.genre, mood: a.character.mood } } : {}),
      sections: a.sections.map((x, i) => ({
        label: x.label,
        group: x.group,
        start: r2(x.start),
        end: r2(x.end),
        energy: r2(x.energy),
        drop: i ? r2(dropAt(a, x.start)) : 0,
        hint: hints[i],
        felt: feltLine(feel, x.start, x.end),
        ...(lyr?.synced ? { lyrics: textBetween(lyr.lines, x.start, x.end).slice(0, 260) } : {}),
      })),
      ...(lyr && !lyr.synced && lyr.plain ? { lyrics: lyr.plain.slice(0, 1500) } : {}),
      media: mediaBody(seen),
      paints: INSIDE_PALETTES.map((x) => ({ id: x.id, line: PALETTE_LINES[x.id] ?? x.name })),
      ingredients: SIGNATURE_OPS.map((id) => ({ id, line: SIGNATURE_LINES[id] })),
    },
    { signal: run.signal },
  );
  if (!r.ok) {
    run.note(r.closed ? `${r.reason} Hum planned this one by itself.` : 'Claude couldn’t find a story this time, so the parts follow the song alone.');
    return { story: null, closed: !!r.closed };
  }
  const idea = text(r.json.idea, 220);
  const paint = INSIDE_PALETTES.find((x) => x.id === r.json.paint)?.id;
  const got = Array.isArray(r.json.sections) ? r.json.sections.filter(isObj) : [];
  if (!idea || !got.length) {
    storyUsed();
    run.note('Claude couldn’t find a story this time, so the parts follow the song alone.');
    return { story: null, closed: false };
  }
  const sections = a.sections.map((_, i) => {
    const x = got.find((g) => g.index === i);
    const m = text(x?.moment, 20);
    return { moment: isMoment(m) ? m : hints[i], media: idsOf(x?.media, seen, 3), footage: x?.footage !== false || (mix === 'most' && (i === 0 || i === a.sections.length - 1)), note: text(x?.note, 140) };
  });
  const deal = dealMix(a, mix, sections.map((x) => x.moment), sections.map((x) => x.footage));
  likely(sections.flatMap((x) => x.media));
  // the cast, the world, the roles and the signature (any of them may be missing: the cut goes on without)
  const cast = (Array.isArray(r.json.cast) ? r.json.cast.filter(isObj) : []).map((x) => ({ name: text(x.name, 60), media: idsOf(x.keys, seen, 6) })).filter((x) => x.name && x.media.length).slice(0, 4);
  const roles: Record<string, Role> = {};
  for (const x of Array.isArray(r.json.roles) ? r.json.roles.filter(isObj) : []) {
    const id = seen.find((m) => m.key === x.key)?.id;
    if (id && ROLES.includes(x.role as Role)) roles[id] = x.role as Role;
  }
  const sg = isObj(r.json.signature) ? r.json.signature : null;
  const recipe = readRecipe(sg);
  const at = sg && recipe && typeof sg.section === 'number' ? signatureAt(a, lyr, sg.section, text(sg.words, 60)) : -1;
  return {
    story: {
      title: text(r.json.title, 60),
      idea,
      arc: text(r.json.arc, 320),
      ...(paint ? { paint } : {}),
      sections: deal ? sections.map((x, i) => ({ ...x, footage: deal[i] })) : sections,
      ...(cast.length ? { cast } : {}),
      ...(text(r.json.world, 80) ? { world: text(r.json.world, 80) } : {}),
      ...(Object.keys(roles).length ? { roles } : {}),
      ...(recipe && at >= 0 ? { signature: { ...recipe, at, words: text(sg!.words, 60), why: text(sg!.why, 110) } } : {}),
    },
    closed: false,
  };
}

/** the story as the plan request carries it */
export const storyForPlan = (s: Story) => ({ idea: s.idea, arc: s.arc, sections: s.sections.map(({ moment, footage, note }) => ({ moment, footage, note })) });

/* ───────── shots ───────── */

/** one part of the cut video, as the shots step is told about it */
interface PartLine {
  i: number;
  kind: 'footage' | 'set' | 'graphic';
}

/** the video as it would play now (the person's changes carried), without putting it on */
function cutNow(plan: VideoPlan, a: TrackAnalysis, keep: VideoPlan | null) {
  const s = useStudio.getState();
  const f = flattenPlan(plan, a, s.pace, s.lyrics);
  if (!f) return null;
  const prevA = s.analysis;
  // (parts marked Keep come across even when it starts fresh)
  const had = keep ?? keptOnly(s.plan, prevA);
  const prev = had?.flat && prevA && validPlan(had, prevA) ? { plan: had, analysis: prevA } : null;
  const out = prev ? carryEdits(f, prev) : f;
  const hand = prevA && prevA !== out.analysis ? carryByTime(s.partShot, prevA, out.analysis) : s.partShot;
  // the looks the person chose or liked keep the picture they had
  const edits = prev ? partEdits(prev.plan, prev.analysis, null, null, null, undefined, null) : [];
  const kept = out.analysis.sections.map((sec, i) => {
    if (!prev) return false;
    if (out.plan.kept?.[i]) return true;
    const j = sectionIndexAt(prev.analysis.sections, sec.start + 0.06);
    return (!!edits[j]?.look || !!prev.plan.liked?.[j]) && prev.plan.looks[j] === out.plan.looks[i];
  });
  return { plan: out.plan, analysis: out.analysis, hand, kept };
}

/** the body the shots and the review step share */
export function cutBody(cut: { plan: VideoPlan; analysis: TrackAnalysis; hand: (PartShot | null)[] | null; kept: boolean[] }, story: Story | null, lyr: Lyrics | null, wish: string, shown?: (i: number) => PartShot | null) {
  const seen = seenMedia();
  const pa = cut.analysis;
  const parents = parentsOf(pa);
  const keyOf = (id: string) => seen.find((s) => s.id === id)?.key ?? '';
  const brief = (s: PartShot) => ({
    media: (s.media ?? []).map(keyOf).filter(Boolean),
    ...(s.from !== undefined ? { from: r2(s.from) } : {}),
    moment: s.moment ?? '',
    style: s.style ?? '',
    ...(s.say ? { say: s.say } : {}),
    ...(s.camera ? { camera: s.camera } : {}),
    treatment: s.treatment ?? '',
    motion: s.motion ?? '',
    ...(s.zoom !== undefined ? { zoom: r2(s.zoom) } : {}),
    ...(s.focusX !== undefined && s.focusY !== undefined ? { focusX: r2(s.focusX), focusY: r2(1 - s.focusY) } : {}),
  });
  const lines: PartLine[] = [];
  const feel = curvesFor(cut.plan, pa, lyr);
  const parts = pa.sections.slice(0, 120).map((sec, i) => {
    const look = cut.plan.looks[i] ? findLook(cut.plan.looks[i]!) : undefined;
    const footage = styledClips(look);
    const own = cut.hand?.[i];
    const kind: PartLine['kind'] = !footage ? 'graphic' : own?.media?.length || cut.kept[i] ? 'set' : 'footage';
    lines.push({ i, kind });
    const next = pa.sections[i + 1];
    const now = kind === 'set' ? layShot(cut.plan.shots?.[i], own) : kind === 'footage' ? shown?.(i) : null;
    return {
      i,
      section: parents[i],
      seconds: r2(sec.end - sec.start),
      energy: r2(sec.energy),
      kind,
      ...(look && !footage ? { look: look.name } : {}),
      ...(i && dropAt(pa, sec.start) ? { lands: true } : {}),
      ...(next && dropAt(pa, next.start) ? { leads: true } : {}),
      ...(lyr?.synced ? { words: textBetween(lyr.lines, sec.start, sec.end).slice(0, 120) } : {}),
      ...(feel && footage ? { felt: feltLine(feel, sec.start, sec.end) } : {}),
      ...(now ? { now: brief(now) } : {}),
    };
  });
  const orig = parents.length ? cut.plan.flat?.src : undefined;
  const moments = story?.sections.map((x) => x.moment) ?? orig?.moments ?? [];
  return {
    seen,
    lines,
    body: {
      wish,
      story: {
        idea: story?.idea ?? '',
        arc: story?.arc ?? '',
        sections: moments.map((m, i) => ({ moment: m ?? '', media: (story?.sections[i]?.media ?? []).map(keyOf).filter(Boolean), note: story?.sections[i]?.note ?? '' })),
        ...(story?.world ? { world: story.world } : {}),
        ...(story?.cast ? { cast: story.cast.map((c) => ({ name: c.name, keys: c.media.map(keyOf).filter(Boolean) })) } : {}),
        ...(story?.roles ? { roles: Object.entries(story.roles).flatMap(([id, role]) => (keyOf(id) ? [{ key: keyOf(id), role }] : [])) } : {}),
      },
      ...vocabulary(lyr),
      media: mediaBody(seen),
      parts,
    },
  };
}

const LAND_ON: Partial<Record<string, AccentKind>> = { start: 'in', word: 'word', beat: 'bar', end: 'out' };

/** one shot from Claude, checked again here: only ids this browser has, numbers inside their ranges */
export function readShot(x: unknown, seen: Seen[]): { i: number; shot: PartShot; why: string; lyric?: LyricMedium; wanted?: Wanted; rhyme?: string } | null {
  if (!isObj(x) || typeof x.i !== 'number' || !Number.isInteger(x.i)) return null;
  const media = idsOf(x.media, seen, 4);
  const moment = text(x.moment, 20);
  if (!media.length || !isMoment(moment)) return null;
  const first = seen.find((s) => s.id === media[0])!;
  const n = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined);
  const style = text(x.style, 24);
  const treatment = text(x.treatment, 24);
  const motion = text(x.motion, 24);
  const from = first.seconds ? n(x.from, 0, Math.max(0, first.seconds - 0.6)) : undefined;
  const zoom = n(x.zoom, 1, 2.2);
  const fx = n(x.focusX, 0, 1);
  const fy = n(x.focusY, 0, 1);
  const focused = fx !== undefined && fy !== undefined;
  const say = text(x.say, 28);
  const camera = text(x.camera, 8);
  const land = first.seconds && typeof x.land === 'number' ? landable(first.id, first.notes)[Math.round(x.land) - 1] : undefined;
  const landOn = LAND_ON[text(x.landOn, 8)];
  const lyric = text(x.lyric, 12) as LyricMedium;
  return {
    i: x.i,
    shot: {
      media,
      moment,
      style: isStyle(style) ? style : 'plain',
      treatment: isTreatment(treatment) && style !== 'inside' ? treatment : 'none',
      motion: isMotion(motion) ? motion : 'play',
      ...(say ? { say } : {}),
      ...(isCamera(camera) && style === 'inside' ? { camera } : {}),
      ...(from !== undefined ? { from } : {}),
      // looking where the subject is, unless Claude pointed somewhere else (it counts from the top)
      focusX: focused ? fx : first.notes.focusX,
      focusY: focused ? 1 - fy : first.notes.focusY,
      ...(zoom !== undefined && zoom > 1.01 ? { zoom } : {}),
    },
    why: text(x.why, 110),
    ...(land ? { wanted: { clip: land.at, ...(landOn ? { on: landOn } : {}) } } : {}),
    ...(LYRIC_MEDIUMS.includes(lyric) && lyric !== 'own' && lyric !== 'none' ? { lyric } : {}),
    ...(typeof x.rhyme === 'string' && /^r[1-9]$/.test(x.rhyme) ? { rhyme: x.rhyme } : {}),
  };
}

/**
 * Words being sung stand in the picture, so a shot with nothing on it becomes an Inside shot under them.
 * Everywhere else the footage alone is a choice like any other.
 */
function wordsStand(got: Map<number, NonNullable<ReturnType<typeof readShot>>>, a: TrackAnalysis, lyr: Lyrics | null, paint: string | undefined) {
  if (!paint) return;
  const sung = (from: number, to: number) => !!lyr?.synced && textBetween(lyr.lines, from, to).trim().length > 0;
  a.sections.forEach((sec, i) => {
    const g = got.get(i);
    if (g?.shot.style === 'plain' && g.shot.treatment === 'none' && sung(sec.start, sec.end)) got.set(i, { ...g, shot: { ...g.shot, style: 'inside' } });
  });
}

/** what the check needs to know about the cut it was made for */
export interface Chosen {
  cut: NonNullable<ReturnType<typeof cutNow>>;
  cues: ShotCue[];
  /** the footage parts Claude may change */
  open: number[];
}

/**
 * The plan with a shot for every footage part: Claude's where it gave one, else what the part's moment
 * asks for (footageShots.ts). Without an answer the plan comes back with its idea alone, and the parts
 * are dealt by their moments when it goes on.
 */
export async function chooseShots(plan: VideoPlan, a: TrackAnalysis, o: { keep: VideoPlan | null; story: Story | null; lyrics: Lyrics | null; wish: string }, run: MakeRun): Promise<{ plan: VideoPlan; chosen: Chosen | null }> {
  const told: VideoPlan = o.story ? { ...plan, idea: o.story.idea, ...(o.story.paint ? { paint: o.story.paint } : {}) } : plan;
  const cut = cutNow(told, a, o.keep);
  const alone = { plan: told, chosen: null };
  if (!cut) return alone;
  const { seen, lines, body } = cutBody(cut, o.story, o.lyrics, o.wish);
  const open = new Set(lines.flatMap((p) => (p.kind === 'footage' ? [p.i] : [])));
  if (!seen.length || !open.size) return alone;
  const secs = cut.analysis.sections;
  // the signature: the footage part nearest its second (within a couple of seconds), or none
  const sig = o.story?.signature;
  const sigPart = sig ? nearestOpen(secs, open, sig.at) : -1;
  // the rhymes between the clips, measured here; only clips this request names
  const keyOf = (id: string) => seen.find((x) => x.id === id)?.key ?? '';
  const clips = useStudio.getState().clips.filter((c) => keyOf(c.id));
  const rhymes = clips.length > 1 ? (await findRhymes(clips)).filter((x) => keyOf(x.a) && keyOf(x.b)) : [];
  run.say('Choosing shots');
  const r = await requestStep(
    'shots',
    {
      ...body,
      ...(sig && sigPart >= 0 ? { signature: { part: sigPart, name: sig.name, words: sig.words, why: sig.why } } : {}),
      ...(rhymes.length ? { rhymes: rhymes.map((x) => ({ key: x.key, a: keyOf(x.a), at: x.at, b: keyOf(x.b), bt: x.bt, saw: x.saw, score: x.score })) } : {}),
    },
    { signal: run.signal },
  );
  if (!r.ok) {
    run.note('Claude couldn’t choose the shots this time, so Hum chose them from its notes.');
    return alone;
  }
  const got = new Map<number, NonNullable<ReturnType<typeof readShot>>>();
  for (const x of Array.isArray(r.json.shots) ? r.json.shots : []) {
    const s = readShot(x, seen);
    if (s && open.has(s.i) && !got.has(s.i)) got.set(s.i, s);
  }
  if (!got.size) {
    run.note('Claude couldn’t choose the shots this time, so Hum chose them from its notes.');
    return alone;
  }
  wordsStand(got, cut.analysis, o.lyrics, told.paint);
  const feel = curvesFor(told, a, o.lyrics);
  const rest = castShots(cut.plan.flat?.src ?? told, cut.analysis, cut.plan.looks, findLook, feel, (i) => cut.hand?.[i]?.media?.[0] ?? got.get(i)?.shot.media?.[0] ?? (open.has(i) ? undefined : cut.plan.shots?.[i]?.media?.[0]));
  // the signature part: the picture Claude chose for it, plainly, with the treatment no other part has
  if (sigPart >= 0) {
    const g = got.get(sigPart);
    const base = g?.shot ?? rest[sigPart];
    if (base) {
      const { zoom: _z, ...plain } = base;
      got.set(sigPart, { i: sigPart, why: g?.why || `the signature: ${sig!.name}`, ...(g?.lyric ? { lyric: g.lyric } : {}), shot: { ...plain, style: 'plain', treatment: 'signature', motion: 'play' } });
    }
  }
  // the match cuts Claude chose: the two clips and their seconds either side of a part boundary
  const pinned = pinRhymes(got, rest, rhymes, open, secs);
  // Claude placed none: cut on the strongest rhymes its own neighbouring pictures already make (only the seconds change)
  if (!pinned.size) for (const [k, v] of ownRhymes(got, open, sigPart)) pinned.set(k, v);
  const timed = timeCut(
    { ...cut, shotAt: (i) => layShot(open.has(i) ? (got.get(i)?.shot ?? rest[i]) : cut.plan.shots?.[i], cut.hand?.[i]) },
    { open, dealt: new Set([...open].filter((i) => !got.has(i))), wanted: new Map([...got].flatMap(([i, g]) => (g.wanted ? [[i, g.wanted] as const] : []))) },
  );
  const final = (i: number): PartShot | null => {
    const shot = got.get(i)?.shot ?? rest[i];
    if (!shot) return null;
    const p = pinned.get(i);
    if (!p) return timed[i] ? withTiming(shot, timed[i]!) : shot;
    // a pinned part keeps its clip and plays plainly into (or out of) the cut: nothing lands inside it
    // (and calmly: the two pictures as they are, no flat colour or graphics over them, no zoom, so the rhyme reads)
    const { hit: _h, on: _o, ramp: _r, zoom: _z, say: _s, ...plain } = shot;
    const n = notesOf(p.clip);
    return { ...plain, media: [p.clip], from: p.from, style: 'plain', treatment: 'none', motion: 'play', ...(n ? { focusX: n.focusX, focusY: n.focusY } : {}) };
  };
  // the part before a match cut ends on its second: where it starts is worked back from how much clip it plays
  const ran = pinned.size ? runOfCut({ ...cut, shotAt: (i) => layShot(open.has(i) ? final(i) : cut.plan.shots?.[i], cut.hand?.[i]) }) : null;
  for (const [i, p] of pinned) {
    if (p.end === undefined) continue;
    const seq = ran?.run.seqs[i];
    const first = seq?.shots[0];
    const need = seq && first ? footageNeed(seq, first) * (first.clipRate ?? 1) : NaN;
    if (!Number.isFinite(need) || p.end - need < 0) {
      // the clip has too little before its second: no match cut here after all
      pinned.delete(i);
      pinned.delete(i + 1);
      continue;
    }
    pinned.set(i, { ...p, from: Math.round((p.end - need) * 100) / 100 });
  }
  // of the ones code found by itself, only the strongest few that fit
  [...pinned].filter(([, p]) => p.rhyme === 'own' && p.end !== undefined).slice(OWN_RHYMES).forEach(([i]) => (pinned.delete(i), pinned.delete(i + 1)));
  // whatever was asked for, most of the video shows the footage: what breaks it up is kept to what the song earns
  const shown = withEffects(told, cut.analysis, cut.plan.looks, findLook, secs.map((_, i) => (open.has(i) ? final(i) : (cut.plan.shots?.[i] ?? null))), feel, { offer: 'peak', hand: cut.hand, left: (i) => !open.has(i) || i === sigPart || pinned.has(i) });
  const cues: ShotCue[] = cut.analysis.sections.flatMap((sec, i) => {
    const g = got.get(i);
    const shot = open.has(i) ? shown[i] : final(i);
    if (!shot) return [];
    const p = pinned.get(i);
    const why = p?.why ?? g?.why;
    return [{ at: sec.start, end: sec.end, shot, ...(why ? { why } : {}), ...(g?.lyric ? { lyric: g.lyric } : {}) }];
  });
  const signature = sig && sigPart >= 0 ? { name: sig.name, ops: sig.ops, ...(sig.hue ? { hue: sig.hue } : {}), ...(sig.dir ? { dir: sig.dir } : {}), at: secs[sigPart].start, why: sig.why } : undefined;
  // (what this Make decided, for whoever is looking: the console, a test)
  (globalThis as { __editor?: unknown }).__editor = {
    rhymes,
    cuts: [...pinned].filter(([, p]) => p.end === undefined).map(([i, p]) => ({ part: i, at: secs[i].start, rhyme: p.rhyme })),
    signature: signature ? { ...signature, part: sigPart } : null,
    cast: o.story?.cast ?? [],
    world: o.story?.world ?? '',
  };
  return { plan: { ...told, cues, ...(signature ? { signature } : {}) }, chosen: { cut, cues, open: [...open] } };
}

/** the open part nearest a second, if one starts within a couple of seconds of it or holds it */
function nearestOpen(secs: TrackAnalysis['sections'], open: Set<number>, at: number): number {
  let best = -1;
  let d = Infinity;
  for (const i of open) {
    const s = secs[i];
    const k = at >= s.start && at < s.end ? 0 : Math.min(Math.abs(at - s.start), Math.abs(at - s.end));
    if (k < d) {
      d = k;
      best = i;
    }
  }
  return d <= 2 ? best : -1;
}

interface Pin {
  clip: string;
  from: number;
  /** the part before the cut: the second its clip must reach at the cut (its start is worked out later) */
  end?: number;
  rhyme: string;
  why: string;
}

/**
 * The rhymes Claude placed, checked: both parts footage and Claude's to choose, next to each other, showing
 * the rhyme's two clips as Claude chose them, each rhyme once, no part in two. The part after the cut opens on the second clip at its second; the part
 * before is marked to end on the first clip at its second.
 */
function pinRhymes(got: Map<number, NonNullable<ReturnType<typeof readShot>>>, rest: (PartShot | null)[], rhymes: Rhyme[], open: Set<number>, secs: TrackAnalysis['sections']): Map<number, Pin> {
  const out = new Map<number, Pin>();
  const used = new Set<string>();
  for (const [i, g] of [...got].sort((x, y) => x[0] - y[0])) {
    const r = g.rhyme ? rhymes.find((x) => x.key === g.rhyme) : undefined;
    if (!r || used.has(r.key) || !open.has(i - 1) || out.has(i) || out.has(i - 1) || !secs[i - 1]) continue;
    if (g.shot.treatment === 'signature' || got.get(i - 1)?.shot.treatment === 'signature') continue;
    // Claude's own pictures must agree with the rhyme on both sides: one placed on a part whose pictures are
    // others was misread, and following it would put a picture where the story has none (live run, Pressure)
    if (g.shot.media?.[0] !== r.b || (got.get(i - 1)?.shot ?? rest[i - 1])?.media?.[0] !== r.a) continue;
    used.add(r.key);
    const says = `match cut: ${r.saw}`;
    out.set(i - 1, { clip: r.a, from: 0, end: r.at, rhyme: r.key, why: says });
    out.set(i, { clip: r.b, from: r.bt, rhyme: r.key, why: says });
  }
  return out;
}

/** the most match cuts code makes by itself, and how strong a rhyme must be for it */
const OWN_RHYMES = 2;
const OWN_SCORE = 0.55;

/**
 * Match cuts in Claude's own cut: neighbouring parts whose pictures (as Claude chose them) are two clips
 * that rhyme strongly somewhere. Only parts in the quiet styles (inside or plain, no treatment) and never
 * the signature, so no exception Claude placed on purpose is undone; the strongest first, apart from each other.
 */
function ownRhymes(got: Map<number, NonNullable<ReturnType<typeof readShot>>>, open: Set<number>, sigPart: number): Map<number, Pin> {
  const quiet = (i: number) => {
    const g = got.get(i);
    return !!g && open.has(i) && i !== sigPart && (g.shot.style === 'inside' || g.shot.style === 'plain') && (g.shot.treatment ?? 'none') === 'none';
  };
  const found: { i: number; r: Rhyme }[] = [];
  for (const i of [...got.keys()].sort((x, y) => x - y)) {
    if (!quiet(i) || !quiet(i - 1)) continue;
    const a = got.get(i - 1)!.shot.media?.[0];
    const b = got.get(i)!.shot.media?.[0];
    const r = a && b && a !== b ? bestRhyme(a, b) : null;
    if (r && r.score >= OWN_SCORE) found.push({ i, r });
  }
  const out = new Map<number, Pin>();
  const used = new Set<string>();
  // (one more than wanted: the part before may turn out to have too little clip before its second)
  for (const { i, r } of found.sort((x, y) => y.r.score - x.r.score)) {
    if (out.size >= (OWN_RHYMES + 1) * 2) break;
    // (each rhyme once: the same two seconds cut together twice is a repeat, not a rhyme)
    if ([i - 2, i - 1, i, i + 1].some((k) => out.has(k)) || used.has(`${r.a}>${r.b}`)) continue;
    used.add(`${r.a}>${r.b}`);
    const says = `match cut: ${r.saw}`;
    out.set(i - 1, { clip: r.a, from: 0, end: r.at, rhyme: 'own', why: says });
    out.set(i, { clip: r.b, from: r.bt, rhyme: 'own', why: says });
  }
  return out;
}

/** a choice with what timing decided about it: its clip, its second and what lands */
export function withTiming(shot: PartShot, t: PartShot): PartShot {
  const { from: _f, hit: _h, on: _o, ramp: _r, ...rest } = shot;
  const moved = t.media?.[0] !== undefined && t.media[0] !== shot.media?.[0];
  return {
    ...rest,
    ...(moved ? { media: t.media, ...(t.focusX !== undefined ? { focusX: t.focusX, focusY: t.focusY } : {}) } : {}),
    ...(t.from !== undefined ? { from: t.from } : {}),
    ...(t.hit !== undefined ? { hit: t.hit, on: t.on, ramp: t.ramp } : {}),
  };
}

/**
 * A plan whose shots nobody chose (Claude couldn't, or wasn't asked): Hum's own choices, with a clip for
 * every part and what happens in it landed on the song. As it was when there is no clip to time.
 */
export async function timeHere(plan: VideoPlan, a: TrackAnalysis, o: { keep: VideoPlan | null; lyrics: Lyrics | null }, run: MakeRun): Promise<VideoPlan> {
  // (the clips are logged as they are read; photos alone are only held against each other)
  if (!useStudio.getState().clips.length) await allLogged();
  if (plan.cues || plan.flat || !plan.moments || !(await readClips(run))) return plan;
  const cut = cutNow(plan, a, o.keep);
  if (!cut) return plan;
  const feel = curvesFor(plan, a, o.lyrics);
  const rest = castShots(cut.plan.flat?.src ?? plan, cut.analysis, cut.plan.looks, findLook, feel, (i) => cut.hand?.[i]?.media?.[0] ?? (cut.kept[i] ? cut.plan.shots?.[i]?.media?.[0] : undefined));
  const open = new Set(cut.analysis.sections.flatMap((_, i) => (rest[i] && !cut.hand?.[i]?.media?.length && !cut.kept[i] ? [i] : [])));
  if (!open.size) return plan;
  const timed = timeCut({ ...cut, shotAt: (i) => layShot(open.has(i) ? rest[i] : cut.plan.shots?.[i], cut.hand?.[i]) }, { open, dealt: open });
  const shots = withEffects(plan, cut.analysis, cut.plan.looks, findLook, rest.map((shot, i) => (shot && timed[i] ? withTiming(shot, timed[i]!) : shot)), feel, { offer: 'all', hand: cut.hand, left: (i) => cut.kept[i] });
  const cues: ShotCue[] = cut.analysis.sections.flatMap((sec, i) => {
    const shot = shots[i];
    return shot && open.has(i) ? [{ at: sec.start, end: sec.end, shot }] : [];
  });
  return { ...plan, cues, dealt: true };
}

/* ───────── review ───────── */

/** the check after a Make; false leaves it out */
const REVIEW = true;

/** read how far away things are in the seconds the chosen shots show, before the video goes on */
export async function depthFor(chosen: Chosen, run: MakeRun): Promise<void> {
  const { readDepth } = await import('./footageDepth');
  try {
    await readDepth({ ...chosen.cut, shotAt: (i: number) => layShot(shotAtPart(chosen, i), chosen.cut.hand?.[i]) }, run);
  } catch (err) {
    console.warn('depth could not be read ahead', err);
  }
}

/** stills of the chosen shots, drawn before the video goes on so nothing playing is disturbed (null: not checked) */
export async function stillsFor(chosen: Chosen, run: MakeRun): Promise<{ sheets: string[]; parts: number[] } | null> {
  if (!REVIEW) return null;
  run.say('Checking the cut');
  const { partsToCheck, stillSheets } = await import('./footageStills');
  const cut = { ...chosen.cut, shotAt: (i: number) => layShot(shotAtPart(chosen, i), chosen.cut.hand?.[i]) };
  try {
    const parts = partsToCheck(cut, chosen.open);
    // one or two stills tell nothing about a cut
    if (parts.length < 3) return null;
    const sheets = await stillSheets(cut, parts, run.signal);
    return sheets.length ? { sheets, parts } : null;
  } catch (err) {
    if (run.signal.aborted) throw err;
    // no second picture to be had (a busy graphics card): the video simply isn't checked
    console.warn('the cut could not be checked', err);
    return null;
  }
}

const shotAtPart = (chosen: Chosen, i: number): PartShot | null => chosen.cues.find((c) => Math.abs(c.at - chosen.cut.analysis.sections[i].start) < 0.06)?.shot ?? null;

/**
 * Claude looks at the stills and the weak shots get its replacements: one round, while the video plays.
 * Only on the plan this Make put on, only in parts cut as they were, and never while a part it changes
 * is on screen. What the person set by hand stays on top, as always.
 */
export async function reviewCut(chosen: Chosen, stills: { sheets: string[]; parts: number[] }, o: { story: Story | null; lyrics: Lyrics | null; wish: string }, run: MakeRun): Promise<void> {
  const mine = () => {
    const s = useStudio.getState();
    return !run.signal.aborted && s.plan?.flat?.src.cues === chosen.cues && !!s.analysis && validPlan(s.plan, s.analysis) ? s : null;
  };
  if (!mine()) return;
  const { body, seen } = cutBody(chosen.cut, o.story, o.lyrics, o.wish, (i) => shotAtPart(chosen, i));
  // only the parts on the sheets may be changed
  const parts = body.parts.filter((p) => p.kind !== 'footage' || stills.parts.includes(p.i));
  const r = await requestStep('review', { ...body, parts, images: stills.sheets }, { signal: run.signal, quiet: true });
  if (!r.ok) {
    run.note('Claude couldn’t check the cut this time.');
    return;
  }
  const at = new Map<number, ShotCue>();
  const wanted = new Map<number, Wanted>();
  for (const x of Array.isArray(r.json.weak) ? r.json.weak : []) {
    const g = readShot(x, seen);
    const found = g && stills.parts.includes(g.i) ? chosen.cues.find((c) => Math.abs(c.at - chosen.cut.analysis.sections[g.i].start) < 0.06) : undefined;
    // the signature and the two sides of a match cut were placed on purpose: the check leaves them be
    const cue = found && found.shot.treatment !== 'signature' && !found.why?.startsWith('match cut') ? found : undefined;
    // a shot made Inside stays it
    if (g && cue?.shot.style === 'inside' && g.shot.style === 'plain') g.shot = { ...g.shot, style: 'inside', treatment: 'none' };
    if (g?.wanted && cue && !at.has(g.i)) wanted.set(g.i, g.wanted);
    // (and keeps the drawing that stands in it: that has a look of its own, footageArt.ts)
    if (g && cue && !at.has(g.i)) at.set(g.i, { ...cue, shot: { ...g.shot, ...(cue.shot.drawn && g.shot.style === 'inside' ? { drawn: cue.shot.drawn } : {}) }, ...(g.why ? { why: g.why } : {}) });
  }
  if (!at.size) return;
  // what the new ones show lands on the song too, the rest of the cut as it is
  const open = new Set(chosen.cut.analysis.sections.flatMap((sec, i) => ([...at.values()].some((c) => Math.abs(c.at - sec.start) < 0.06) ? [i] : [])));
  const now = (i: number) => ([...at.values()].find((c) => Math.abs(c.at - chosen.cut.analysis.sections[i].start) < 0.06) ?? null)?.shot ?? shotAtPart(chosen, i);
  const timed = timeCut({ ...chosen.cut, shotAt: (i) => layShot(now(i), chosen.cut.hand?.[i]) }, { open, wanted });
  for (const [k, c] of at) {
    const i = chosen.cut.analysis.sections.findIndex((sec) => Math.abs(c.at - sec.start) < 0.06);
    if (timed[i]) at.set(k, { ...c, shot: withTiming(c.shot, timed[i]!) });
  }
  // the replacements are held to the same limits, with the rest of the cut as it stands
  const held = withEffects(chosen.cut.plan.flat?.src ?? chosen.cut.plan, chosen.cut.analysis, chosen.cut.plan.looks, findLook, chosen.cut.analysis.sections.map((_, i) => now(i)), curvesFor(chosen.cut.plan, chosen.cut.analysis, o.lyrics), { offer: 'peak', hand: chosen.cut.hand, left: (i) => !open.has(i) });
  for (const [k, c] of at) {
    const i = chosen.cut.analysis.sections.findIndex((sec) => Math.abs(c.at - sec.start) < 0.06);
    if (held[i]) at.set(k, { ...c, shot: held[i]! });
  }
  const starts = [...at.values()].map((c) => c.at);
  // a picture never changes under the person's eyes: wait until none of its parts is on
  for (let k = 0; k < 150; k++) {
    const t = audioEngine.currentTime;
    const onScreen = [...at.values()].some((c) => t > c.at - 1.2 && t < c.end + 0.6);
    if (!audioEngine.playing || !onScreen) break;
    await new Promise((res) => setTimeout(res, 200));
  }
  const s = mine();
  if (!s) return;
  const plan = s.plan!;
  const cues = chosen.cues.map((c) => [...at.values()].find((x) => x.at === c.at) ?? c);
  const bounds = s.analysis!.sections.map((x) => x.start);
  let changed = 0;
  const shots = bounds.map((b, i) => {
    const hit = starts.some((x) => Math.abs(x - b) < 0.06) ? cues.find((c) => Math.abs(c.at - b) < 0.06) : undefined;
    // a part whose look was changed since, or that was kept, is the person's now
    if (!hit || plan.kept?.[i] || !styledClips(plan.looks[i] ? findLook(plan.looks[i]!) : undefined) || plan.base?.looks[i] !== plan.looks[i]) return plan.shots?.[i] ?? null;
    changed++;
    return hit.shot;
  });
  if (!changed) return;
  const why = plan.why.map((w, i) => (plan.kept?.[i] ? undefined : cues.find((c) => Math.abs(c.at - bounds[i]) < 0.06 && starts.includes(c.at))?.why) ?? w);
  useStudio.getState().set({ plan: { ...plan, shots, why, flat: { ...plan.flat!, src: { ...plan.flat!.src, cues } } } });
  chosen.cues = cues;
  run.note(`Claude checked the cut and changed ${changed === 1 ? 'one shot' : `${changed} shots`}.`);
}
