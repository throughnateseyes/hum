/**
 * Treatments: how the picture itself is broken down, under a footage style's shapes and type.
 *
 *   none     the picture as the style prints it
 *   mosh     on a landing it melts in soft blocks dragged along a motion field, then comes back block by
 *            block; a cut lands pushed by the motion before it (mosh.ts)
 *   sort     on a landing everything round the subject is sorted into streaks, in stepped diagonal bands,
 *            then comes back (sort.ts)
 *   cells    rebuilt on a character grid in its own colours, growing in from the edges toward the
 *            subject, which stays clear (cells.ts)
 *   readout  the picture printed grey, with coarse pixels of one colour at its edges and numbered boxes
 *            in full colour locked onto the subject, captions in mono type (readout.ts)
 *   collage  one big picture with cut-out fragments of the part's other pictures over it (collage.ts)
 *   trace    the part's pictures pinned up as a tracking board: tiles that slide to a new arrangement
 *            each bar, lines traced from point to point across them, boxes locked on (trace.ts)
 *   echo     the subject lifted out of the clip: a trail of them behind, and clones of them stepping out
 *            to either side on every kick, the place left clean (subject.ts)
 *   stepout  the picture closes into a bordered window and the subject stands out over its edge, then
 *            the window falls away and leaves them alone (subject.ts)
 *   cutouts  the subject white-edged on a field, with subjects cut out of the part's other clips landing
 *            round them on the kicks (subject.ts)
 *
 * The first four take the picture apart, so a video gets few of them and only where the song earns one
 * (src/director/budget.ts); each keeps the subject and gives the picture back.
 *
 * The last three need the subject found (src/cutout/mask.ts); until it is, the picture plays as it is.
 *
 * Every one is drawn from song time alone (Mosh keeps a field of where each block has been dragged,
 * re-worked from a fixed point whenever the time jumps, so it too is a function of song time).
 */
import type { TrackSection } from '../../core/types';
import { rank, type MomentId, type Serves } from '../../moments';

export const TREATMENT_IDS = ['none', 'mosh', 'sort', 'cells', 'readout', 'collage', 'trace', 'echo', 'stepout', 'cutouts'] as const;
/** the treatments on offer; 'signature' is the one a video has only once, never offered (signature.ts) */
export type OfferedTreatment = (typeof TREATMENT_IDS)[number];
export type TreatmentId = OfferedTreatment | 'signature';

export const TREATMENT_NAMES: Record<OfferedTreatment, string> = {
  none: 'None',
  mosh: 'Mosh',
  sort: 'Sort',
  cells: 'Cells',
  readout: 'Readout',
  collage: 'Collage',
  trace: 'Trace',
  echo: 'Echo',
  stepout: 'Step out',
  cutouts: 'Cutouts',
};

/** the treatments that lift the subject out of the clip (they need its depth read) */
export const SUBJECT_TREATMENTS: readonly TreatmentId[] = ['echo', 'stepout', 'cutouts'];
export const isSubjectTreatment = (t: string | undefined) => !!t && (SUBJECT_TREATMENTS as readonly string[]).includes(t);

export const isTreatment = (s: string | undefined): s is OfferedTreatment => !!s && (TREATMENT_IDS as readonly string[]).includes(s);

/** the moments each treatment serves (src/moments): 3 made for it, 2 good, 1 now and then */
export const TREATMENT_SERVES: Record<OfferedTreatment, Serves> = {
  none: { ache: 3, hush: 3, held: 3, lift: 3, rush: 3, release: 3, float: 3, glow: 3, drift: 3, reveal: 3, aftermath: 3, fury: 1 },
  mosh: { fury: 3, release: 2, float: 1, aftermath: 1 },
  sort: { rush: 2, fury: 2, lift: 1 },
  cells: { lift: 1, fury: 1 },
  readout: { held: 1, hush: 1 },
  collage: { release: 1, rush: 1 },
  trace: { lift: 1, drift: 1 },
  echo: { rush: 2, fury: 2, lift: 2, release: 1, drift: 1 },
  stepout: { reveal: 3, lift: 2, release: 2, glow: 1 },
  cutouts: { release: 2, rush: 1, glow: 1 },
};

/**
 * The treatments that suit a part, best first (Auto). Trace leads when the part has several pictures
 * of its own chosen, and comes into builds and breaks (with one picture its tiles are crops of it).
 */
function suits(sec: TrackSection, pictures: number, chosen: boolean): OfferedTreatment[] {
  const e = sec.energy;
  const collage: OfferedTreatment[] = pictures >= 3 ? ['collage'] : [];
  const lead: OfferedTreatment[] = chosen && pictures >= 2 && sec.label !== 'intro' && sec.label !== 'outro' ? ['trace'] : [];
  switch (sec.label) {
    case 'chorus':
    case 'drop':
      return [...lead, ...(e > 0.6 ? (['mosh', 'sort', ...collage] as OfferedTreatment[]) : (['sort', 'mosh', 'none'] as OfferedTreatment[]))];
    case 'build':
      return pictures >= 2 ? ['trace', 'cells', 'sort'] : ['cells', 'sort', 'trace', 'readout'];
    case 'break':
    case 'bridge':
      return pictures >= 3 ? ['trace', 'readout', 'cells', ...collage] : ['readout', 'trace', 'cells', ...collage];
    case 'verse':
      return [...lead, ...(e > 0.55 ? (['sort', 'none', 'cells'] as OfferedTreatment[]) : (['none', 'readout', 'none'] as OfferedTreatment[]))];
    case 'intro':
    case 'outro':
      return ['none', 'readout'];
    default:
      return ['none'];
  }
}

/**
 * The treatment for one shot. A fixed choice is used as it is (Collage and Trace want a second
 * picture; with only one they are still drawn, from crops of the one). 'auto' picks from what suits
 * the section, from its group and the shot's place in it, never the treatment of the footage shot
 * before unless it is None. `chosen`: the part's pictures were picked by hand (not dealt).
 * `moment`: what the part is meant to feel like; its own treatments are then drawn from.
 */
export function treatmentForShot(sec: TrackSection, k: number, choice: string, seed: number, prev: TreatmentId | '', pictures: number, chosen = false, moment?: MomentId): TreatmentId {
  if (isTreatment(choice) || choice === 'signature') return choice;
  if (choice !== 'auto') return 'none';
  const enough = (t: OfferedTreatment) => (t !== 'collage' || pictures >= 3) && (t !== 'cutouts' || pictures >= 2) && (t !== 'trace' || pictures >= 2);
  const list = (moment ? rank(TREATMENT_SERVES, moment, TREATMENT_IDS).filter(enough).slice(0, 3) : suits(sec, pictures, chosen)).filter((s) => s === 'none' || s !== prev);
  if (!list.length) return 'none';
  let h = (Math.floor(seed) * 2654435761 + sec.group * 40503 + k * 97) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  // the best fit comes up twice as often as the others
  const r = ((h ^ (h >>> 13)) >>> 0) % (list.length + 1);
  return list[r === list.length ? 0 : r];
}
