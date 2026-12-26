/**
 * The lines nobody is sure of, one after another in a small video: each with its number, the song under it, and its
 * words lighting up when Hum thinks they are sung. For an ear without Hum's own sing-along.
 */
import { put } from './job.js';
const src = (path) => import(/* @vite-ignore */ `/src/${path}`);
const LEAD = 2.5;
const TAIL = 1;
const FPS = 30;
const [W, H] = [960, 540];

/** `places`: { label, t, end, words: [{ t, end, text }] } */
export async function reel({ places, to }) {
  const E = await src('render/encode.ts');
  const buf = (await src('state/tracks.ts')).songBuffer();
  const why = await E.offlineBlocker();
  if (!buf || why) throw new Error(why || 'The song is not loaded.');
  const song = { channels: Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c)), sampleRate: buf.sampleRate };
  const cut = places.map((p) => ({ ...p, from: Math.max(0, p.t - LEAD), till: Math.min(buf.duration, p.end + TAIL) })).map((p) => ({ ...p, frames: Math.max(1, Math.round((p.till - p.from) * FPS)) }));
  const parts = cut.map((p) => E.sliceSong(song, p.from, p.from + p.frames / FPS));
  const pcm = [0, 1].map((c) => {
    const out = new Float32Array(parts.reduce((n, p) => n + p[c].length, 0));
    let at = 0;
    for (const p of parts) {
      out.set(p[c], at);
      at += p[c].length;
    }
    return out;
  });
  const cfg = await E.videoConfig(W, H, FPS);
  const writer = new E.VideoFileWriter({ ...cfg, bitrate: 1_200_000 }, FPS, await E.encodeAudio(pcm));
  const c = document.createElement('canvas');
  [c.width, c.height] = [W, H];
  const g = c.getContext('2d');
  await document.fonts.ready;
  let k = 0;
  try {
    for (const [i, p] of cut.entries()) {
      // the words in rows that fit
      g.font = '600 44px Inter, system-ui, sans-serif';
      const rows = [[]];
      let x = 0;
      for (const w of p.words) {
        const wide = g.measureText(`${w.text} `).width;
        if (x + wide > W - 100 && rows.at(-1).length) {
          rows.push([]);
          x = 0;
        }
        rows.at(-1).push({ ...w, x, wide });
        x += wide;
      }
      for (let f = 0; f < p.frames; f++, k++) {
        const t = p.from + f / FPS;
        g.fillStyle = '#16181d';
        g.fillRect(0, 0, W, H);
        g.textBaseline = 'alphabetic';
        g.font = '600 24px Inter, system-ui, sans-serif';
        g.fillStyle = '#8d93a1';
        g.fillText(`${p.label}`, 50, 62);
        g.textAlign = 'right';
        g.fillText(`${i + 1} of ${cut.length}    ${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`, W - 50, 62);
        g.textAlign = 'left';
        g.font = '600 44px Inter, system-ui, sans-serif';
        rows.forEach((row, r) => {
          const y = H / 2 + 16 + (r - (rows.length - 1) / 2) * 64;
          const left = (W - row.reduce((s, w) => s + w.wide, 0)) / 2;
          for (const w of row) {
            g.fillStyle = t >= w.t ? '#ffd479' : '#5b606c';
            g.fillText(w.text, left + w.x, y);
          }
        });
        g.fillStyle = '#2a2d35';
        g.fillRect(50, H - 50, W - 100, 6);
        g.fillStyle = '#ffd479';
        const at = (v) => 50 + ((v - p.from) / (p.till - p.from)) * (W - 100);
        g.fillRect(at(p.t) - 1, H - 58, 3, 22);
        g.fillStyle = '#fff';
        g.fillRect(50, H - 50, at(t) - 50, 6);
        const frame = new VideoFrame(c, { timestamp: Math.round((k * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
        await writer.add(frame, k);
        frame.close();
      }
    }
    await put(to, await writer.finish());
  } finally {
    writer.close();
  }
}
