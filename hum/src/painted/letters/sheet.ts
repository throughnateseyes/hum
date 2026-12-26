/**
 * The words of a place at a glance: a small still of every staged line, whole, in the three shapes of frame,
 * numbered, with what is wrong written under it in red. A person or Claude looks at this instead of the song.
 */
import { letGo, toJpeg } from '../../director/mediaSample';
import type { FrameShape, LookRoom } from '../look';
import { ALL_SHAPES, looksOf, type Filmed, type WordSong } from './check';
import type { WordFault } from './types';

const HIGH = 190;
const WIDE: Record<FrameShape, number> = { wide: Math.round((HIGH * 16) / 9), tall: Math.round((HIGH * 9) / 16), square: HIGH };
const GAP = 4;
const BAR = 20;
const FOOT = 18;
const CELL = WIDE.wide + WIDE.tall + WIDE.square + GAP * 2;
const COLS = 2;

export interface WordSheet {
  set: string;
  /** base64 JPEG */
  sheet: string;
}

/** `films`: from checkPlaces, `faults`: what is to be marked */
export async function wordSheets(s: WordSong, room: LookRoom, films: Filmed[], faults: readonly WordFault[]): Promise<WordSheet[]> {
  const out: WordSheet[] = [];
  for (const id of new Set(films.map((f) => f.set.id))) {
    const own = films.filter((f) => f.set.id === id);
    const shots = new Map<string, ImageBitmap>();
    const when = new Map<number, number>();
    let c: HTMLCanvasElement | null = null;
    try {
      await looksOf(s, own, room, {
        // (the second look at a line: it is all there)
        see: async (f, r, nth, frame) => {
          if (nth !== 1) return;
          when.set(r.line, r.from);
          const key = `${r.line}/${f.shape}`;
          shots.get(key)?.close();
          shots.set(key, await frame.picture(WIDE[f.shape], HIGH));
        },
      });
      const lines = [...when.keys()].sort((a, b) => when.get(a)! - when.get(b)!);
      if (!lines.length) continue;
      const rows = Math.ceil(lines.length / COLS);
      c = document.createElement('canvas');
      c.width = CELL * COLS + GAP * 4 * (COLS - 1);
      c.height = rows * (BAR + HIGH + FOOT + GAP * 2);
      const g = c.getContext('2d')!;
      g.fillStyle = '#1b1b1b';
      g.fillRect(0, 0, c.width, c.height);
      g.textBaseline = 'middle';
      lines.forEach((line, i) => {
        const x0 = (i % COLS) * (CELL + GAP * 4);
        const y0 = Math.floor(i / COLS) * (BAR + HIGH + FOOT + GAP * 2);
        const mine = faults.filter((f) => f.line === line && f.set === id);
        const t = when.get(line)!;
        const on = own[0].writing.lines.find((l) => l.line === line)?.surface ?? '';
        g.font = '600 13px ui-monospace, Menlo, monospace';
        g.fillStyle = mine.length ? '#ff8d7a' : '#fff';
        g.fillText(`${line + 1}  ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}  on "${on}"${mine.length ? '' : '  ok'}`, x0 + 4, y0 + BAR / 2 + 1, CELL - 8);
        let x = x0;
        for (const shape of ALL_SHAPES) {
          const b = shots.get(`${line}/${shape}`);
          const bad = mine.filter((f) => f.shape === shape);
          if (b) g.drawImage(b, x, y0 + BAR);
          if (bad.length) {
            g.strokeStyle = '#ff4b33';
            g.lineWidth = 3;
            g.strokeRect(x + 1.5, y0 + BAR + 1.5, WIDE[shape] - 3, HIGH - 3);
            g.font = '600 12px ui-monospace, Menlo, monospace';
            g.fillStyle = '#ff8d7a';
            g.fillText(bad.map((f) => `${f.what} ${f.has}`).join(', '), x + 2, y0 + BAR + HIGH + FOOT / 2 + 1, WIDE[shape] - 4);
          }
          x += WIDE[shape] + GAP;
        }
      });
      out.push({ set: id, sheet: await toJpeg(c) });
    } finally {
      for (const b of shots.values()) b.close();
      if (c) letGo(c);
    }
  }
  return out;
}
