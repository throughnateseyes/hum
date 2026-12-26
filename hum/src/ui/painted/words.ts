/** what the drawing screens say, and small checks on what came from Claude or the web before it is shown */
import type { Pitch, Style } from '../../painted/format';
import type { TrackAnalysis } from '../../core/types';
import { originalOf } from '../../state/planCache';
import { sectionNames } from '../../state/plan';
import { USUAL } from '../../painted/ask';
import type { Unread } from '../../painted/keep';
import type { Painting, SetSlot } from './seam';

/** how long it takes, said the same everywhere: all of it, and until there is a whole song to watch */
export const HOW_LONG = 'about 45 minutes';
export const TO_ROUGH = 'about 15';
export const HOSTED = 'This runs on your own copy of Hum, with your Claude plan. It’s off on this site.';

const NUMBER = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
export const count = (n: number) => NUMBER[n] ?? String(n);

/** at work right now (not waiting for the person, not stopped) */
export const working = (p: Pick<Painting, 'stage'>) => ['words', 'research', 'pitching', 'board', 'rough', 'first', 'drawing'].includes(p.stage);

/** it stands still until the person says something */
export const waiting = (p: Pick<Painting, 'stage' | 'pitches'>) => (p.stage === 'choose' && !pitching(p)) || p.stage === 'watch' || p.stage === 'look';

/** worked on so far, in ms */
export const workedFor = (p: Pick<Painting, 'worked' | 'since'>, now: number) => p.worked + (p.since === null ? 0 : Math.max(0, now - p.since));

export function spent(ms: number): string {
  const m = Math.floor(ms / 60_000);
  return m < 1 ? 'just started' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

/** "41k tokens written", with "about" where it was worked out from the time */
export function tokens(s: Painting['spent']): string {
  if (!s?.written) return '';
  return `${s.about ? 'about ' : ''}${s.written < 1000 ? s.written : `${Math.round(s.written / 1000)}k`} tokens written`;
}

/** three at a time, as they are drawn (make.ts SIDE) */
const rounds = (n: number) => Math.ceil(Math.max(0, n) / 3);
/** what the next long step usually takes, in minutes, when this one is said yes to */
export function minutes(p: Painting): { rough: number; first: number; rest: number; change: number; anew: number } {
  const cast = p.board?.cast ?? [];
  const first = p.board?.sets.find((s) => s.id === (p.first ?? ''));
  // (who is in the first place is known by name only)
  const there = first ? cast.filter((c) => `${first.brief} ${first.changes}`.toLowerCase().includes(c.name.toLowerCase())).length : Math.min(cast.length, 2);
  const left = p.sets.filter((s) => s.state !== 'ready').length;
  const near = (m: number) => Math.max(1, Math.round(m));
  return {
    rough: near(USUAL.paintBoard + USUAL.paintRough + 1),
    first: near(rounds(there) * USUAL.paintCast + USUAL.paintSet + 1),
    rest: near(rounds(cast.length - there) * USUAL.paintCast + rounds(left) * (USUAL.paintSet + 1)),
    change: near(USUAL.paintReview + 1),
    anew: near(USUAL.paintSet + 1),
  };
}

/** directions still being worked out (one that is ready can be picked meanwhile) */
export const pitching = (p: Pick<Painting, 'pitches'>) => p.pitches.filter((x) => x.state === 'drawing').length;

export const drawn = (sets: SetSlot[]) => sets.filter((s) => s.state === 'ready').length;

/** the job in a few words, for the top bar and the Video tab. Empty: nothing to say */
export function shortLine(p: Painting): string {
  switch (p.stage) {
    case 'words':
      return 'Checking the words';
    case 'research':
      return 'Looking up the song';
    case 'pitching':
      return 'Drawing directions';
    case 'choose':
      return pitching(p) ? `Directions, ${p.pitches.length - pitching(p)} of ${p.pitches.length}` : 'Pick a direction';
    case 'board':
      return 'Planning the places';
    case 'rough':
      return 'Making the rough cut';
    case 'watch':
      return 'Watch the rough cut';
    case 'first':
      return 'Finishing one place';
    case 'look':
      return 'One place is finished';
    case 'drawing':
      return p.sets.length ? `Drawing, ${drawn(p.sets)} of ${p.sets.length}` : 'Drawing';
    case 'stopped':
      return 'Drawing stopped';
    case 'failed':
      return 'Drawing got stuck';
    default:
      return '';
  }
}

const MATERIAL: Record<string, string> = {
  wash: 'watercolour',
  gouache: 'gouache',
  oil: 'oil paint',
  ink: 'ink',
  pencil: 'pencil',
  crayon: 'crayon',
  marker: 'marker',
  paper: 'cut paper',
  spray: 'spray paint',
  flat: 'flat colour',
  brush: 'brush line',
};
const PAPER: Record<Style['paper']['kind'], string> = {
  smooth: 'smooth paper',
  cold: 'watercolour paper',
  rough: 'rough paper',
  canvas: 'canvas',
  newsprint: 'newsprint',
  card: 'card',
};

/** "Gouache, ink and pencil on rough paper" */
export function materials(style: Style): string {
  const kinds = [...Object.values(style.paints).map((p) => p.kind as string), style.line.kind].filter((k) => k !== 'none');
  const names = [...new Set(kinds.map((k) => MATERIAL[k]).filter(Boolean))].slice(0, 4);
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : (names[0] ?? 'paint');
  const s = `${list} on ${PAPER[style.paper.kind] ?? 'paper'}`;
  return s[0].toUpperCase() + s.slice(1);
}

const HEX = /^#[0-9a-f]{3,8}$/i;
export const hexes = (style: Style) => Object.entries(style.colours).filter(([, v]) => HEX.test(v));
/** the sheet a picture is drawn on, shown until there is a picture */
export const paperOf = (pitch: Pick<Pitch, 'style'> | undefined) => (pitch && HEX.test(pitch.style.paper.colour) ? pitch.style.paper.colour : undefined);

/** a page on the web, or null when it is anything else */
export function webPage(url: string | undefined): { href: string; host: string } | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? { href: u.href, host: u.hostname.replace(/^www\./, '') } : null;
  } catch {
    return null;
  }
}

/** a picture made here, never one from the web */
export const picture = (src: string | undefined) => (src && /^(data:image\/|blob:)/.test(src) ? src : undefined);

export interface SongPart {
  name: string;
  start: number;
  end: number;
  set: string;
  why: string;
}
/** the song's parts in order, each with the place it plays in ('' before that is worked out) */
export function songParts(a: TrackAnalysis | null, p: Pick<Painting, 'board'>): SongPart[] {
  if (!a) return [];
  const sections = originalOf(a).sections;
  const names = sectionNames(sections);
  return sections.map((s, i) => ({ name: names[i], start: s.start, end: s.end, set: p.board?.parts[i]?.set ?? '', why: p.board?.parts[i]?.why ?? '' }));
}

/** the checks say it with numbers, for Claude; here it is said for somebody who watches */
export const WHY: Record<Unread['what'], string> = {
  'cut off': 'Part of it is outside the frame.',
  small: 'Its letters are too small on a phone.',
  faint: 'It doesn’t stand out from what it is written on.',
  covered: 'Something stands in front of it.',
  late: 'It comes after it is sung.',
  camera: 'The camera moves on while it is sung.',
  crowded: 'It has too little room or time.',
  nowhere: 'It isn’t written anywhere.',
  letter: 'A letter of it is missing.',
};
