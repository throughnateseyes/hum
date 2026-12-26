/** What Claude hears about the loaded song when it draws it, and the moments the drawing has to wait for. */
import { textBetween } from '../audio/lyrics';
import type { TrackAnalysis } from '../core/types';
import { songLines } from '../draw/jobs';
import { isRendering } from '../render/timeline';
import { sectionDrops, sectionNames } from '../state/plan';
import { songCredit } from '../state/songName';
import { useStudio } from '../state/store';

export const stopped = () => new DOMException('Cancelled', 'AbortError');
export const r2 = (v: number) => Math.round(v * 100) / 100;

/** its clean title and artist (the only two things that are looked up online), its sound, its parts and its words */
export function facts(a: TrackAnalysis): { song: Record<string, unknown>; lyrics: string[] } {
  const s = useStudio.getState();
  const c = songCredit(s);
  const names = sectionNames(a.sections);
  const drops = sectionDrops(a);
  const lines = s.lyrics?.synced ? s.lyrics.lines : null;
  return {
    song: {
      title: c.title,
      artist: c.artist,
      summary: a.summary,
      bpm: Math.round(a.bpm),
      key: a.harmony?.key.name ?? '',
      feeling: a.tags.slice(0, 10).join(', '),
      character: a.character ? [a.character.genre, a.character.mood, a.character.instruments.slice(0, 6).join(', ')].filter(Boolean).join('; ') : '',
      duration: r2(a.duration),
      sections: a.sections.map((x, i) => {
        const words = lines ? textBetween(lines, x.start, x.end) : '';
        const d = drops[i];
        return { label: names[i], start: r2(x.start), end: r2(x.end), energy: r2(x.energy), ...(d ? { drop: { strength: r2(d.strength), why: d.why } } : {}), ...(words ? { lyrics: words } : {}) };
      }),
    },
    lyrics: songLines(s),
  };
}

/** the words are still being looked up: they are worth a short wait */
export function wordsSettled(signal: AbortSignal): Promise<void> {
  if (useStudio.getState().lyricsStatus !== 'searching') return Promise.resolve();
  return new Promise((ok, no) => {
    const end = () => {
      clearTimeout(timer);
      off();
      if (signal.aborted) no(stopped());
      else ok();
    };
    const timer = setTimeout(end, 15_000);
    const off = useStudio.subscribe((s) => {
      if (s.lyricsStatus !== 'searching') end();
    });
    signal.addEventListener('abort', end, { once: true });
  });
}

/** a video being rendered needs the machine, and keeps the pictures it started with */
export async function calm(signal: AbortSignal) {
  while (isRendering()) {
    if (signal.aborted) throw stopped();
    await new Promise((r) => setTimeout(r, 500));
  }
}
