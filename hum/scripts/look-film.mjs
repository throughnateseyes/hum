#!/usr/bin/env node
/**
 * Film a Hum scene against the scripted test song (src/dev/testSong.ts) in a headless browser, with a
 * synthesized soundtrack that plays that same script, so you can watch a look with its music.
 *
 *   node scripts/look-film.mjs --preset precast-coffer --from 20 --to 40 --out coffer.mp4
 *   node scripts/look-film.mjs --scene precast --look look.json --from 0 --to 64 --out full.mp4
 *
 * Options
 *   --fps 30   --size 1280x720 | --portrait   --port 5173   --no-audio
 *   --look file.json   { palette, sceneParams, effects, modulations } (as look-shot.mjs)
 *   --motion motion.csv   also write how much the picture moves each frame (mean abs change, 0..255)
 *
 * Test song (120 bpm): 0-8 intro · 8-24 verse · 24-32 build · 32 DROP · 32-48 chorus · 48-56 break · 56-64 outro
 */
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(`--${k}`) ? args[args.indexOf(`--${k}`) + 1] : d);
const flag = (k) => args.includes(`--${k}`);
const fps = +opt('fps', 30);
const from = +opt('from', 0);
const to = +opt('to', 64);
const size = flag('portrait') ? '720x1280' : opt('size', '1280x720');
const [w, h] = size.split('x').map(Number);
const out = opt('out', 'film.mp4');
const qs = new URLSearchParams({ w: String(w), h: String(h) });
for (const k of ['mod', 'export', 'scene', 'preset', 'finish']) if (opt(k)) qs.set(k, opt(k));
if (opt('look')) qs.set('look', readFileSync(opt('look'), 'utf8'));

/* ── the test song as sound: the same script testSong.ts plays, beat for beat ── */
function testSongWav(path) {
  const SR = 44100;
  const DUR = 64;
  const n = SR * DUR;
  const L = new Float32Array(n);
  const BEAT = 0.5;
  const sec = (t) => (t < 8 ? 'intro' : t < 24 ? 'verse' : t < 32 ? 'build' : t < 48 ? 'drop' : t < 56 ? 'break' : 'outro');
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const add = (t0, len, fn) => {
    const i0 = Math.floor(t0 * SR);
    for (let i = 0; i < len * SR && i0 + i < n; i++) L[i0 + i] += fn(i / SR);
  };
  const kick = (t, g = 1) => {
    let ph = 0;
    add(t, 0.45, (x) => {
      ph += (2 * Math.PI * (45 + 110 * Math.exp(-x * 28))) / SR;
      return g * 0.9 * Math.sin(ph) * Math.exp(-x * 7);
    });
  };
  const snare = (t, g = 1) => add(t, 0.25, (x) => g * (0.35 * rnd() * Math.exp(-x * 16) + 0.25 * Math.sin(2 * Math.PI * 190 * x) * Math.exp(-x * 25)));
  let hp = 0;
  const hat = (t, g = 1) =>
    add(t, 0.06, (x) => {
      const r = rnd();
      const v = r - hp;
      hp = r;
      return g * 0.12 * v * Math.exp(-x * 60);
    });
  for (let b = 0; b < DUR / BEAT; b++) {
    const t = b * BEAT;
    const s = sec(t);
    if (s === 'verse' || s === 'drop') {
      kick(t, s === 'drop' ? 1 : 0.8);
      if (b % 2 === 1) snare(t, s === 'drop' ? 1 : 0.7);
      if (s === 'verse') hat(t + BEAT / 2);
      else for (let k = 0; k < 4; k++) hat(t + (k * BEAT) / 4, k === 0 ? 1 : 0.7);
    } else if (s === 'build') {
      const bar = Math.floor((t - 24) / 2);
      if (bar < 3) kick(t, 0.8);
      const div = bar === 0 ? 1 : bar < 3 ? 2 : 4;
      for (let k = 0; k < div; k++) snare(t + (k * BEAT) / div, 0.45 + 0.08 * bar + 0.1 * ((t - 24) / 8));
      hat(t + BEAT / 2);
    } else if (s === 'outro') {
      if (t < 62) kick(t, 0.6);
      hat(t + BEAT / 2, 0.7);
    }
  }
  // pad: Am - F - C - G, one chord a bar; quiet in the intro and break, big in the chorus
  const chords = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const s = sec(t);
    const g = { intro: 0.05, verse: 0.06, build: 0.07 + 0.04 * ((t - 24) / 8), drop: 0.1, break: 0.06, outro: 0.04 * (1 - (t - 56) / 8) }[s];
    const ch = chords[Math.floor(t / 2) % 4];
    let v = 0;
    for (const m of ch) v += Math.sin(2 * Math.PI * mtof(m) * t) + 0.3 * Math.sin(2 * Math.PI * mtof(m) * 2.003 * t);
    L[i] += g * v * 0.4;
    // the build's riser: rising filtered noise
    if (s === 'build') L[i] += 0.08 * ((t - 24) / 8) ** 2 * rnd() * (0.5 + 0.5 * Math.sin(2 * Math.PI * (200 + 1600 * ((t - 24) / 8)) * t));
    // the chorus's wobbling sub
    if (s === 'drop') {
      const root = mtof(ch[0] - 24);
      L[i] += 0.28 * Math.sin(2 * Math.PI * root * t) * (0.55 + 0.45 * Math.sin(2 * Math.PI * 4 * t));
    }
  }
  // a crash on the drop
  add(32, 2.5, (x) => 0.3 * rnd() * Math.exp(-x * 2.2));
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(L[i]));
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round((Math.tanh((L[i] / peak) * 1.2) / Math.tanh(1.2)) * 30000), 44 + i * 2);
  writeFileSync(path, buf);
}

const tmp = mkdtempSync(join(tmpdir(), 'look-film-'));
const audio = !flag('no-audio');
if (audio) testSongWav(join(tmp, 'song.wav'));
const ffArgs = ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', String(fps), '-i', '-'];
if (audio) ffArgs.push('-ss', String(from), '-t', String(to - from), '-i', join(tmp, 'song.wav'), '-c:a', 'aac', '-b:a', '160k', '-shortest');
ffArgs.push('-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', out);
const ff = spawn('ffmpeg', ffArgs, { stdio: ['pipe', 'inherit', 'inherit'] });

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--mute-audio'],
});
const page = await browser.newPage({ viewport: { width: w, height: h } });
page.on('pageerror', (e) => console.log('page error:', e.message));
const motion = [];
let prevPx = null;
await page.exposeFunction('__frame', async (jpg) => {
  const b = Buffer.from(jpg.split(',')[1], 'base64');
  ff.stdin.write(b);
  if (opt('motion')) motion.push(b);
});
// a dev server that has just been edited may reload the page once while it loads: try again
let ready = { ok: false, errors: ['never loaded'] };
for (let attempt = 0; attempt < 3 && !ready.ok; attempt++) {
  try {
    await page.goto(`http://127.0.0.1:${opt('port', '5173')}/solo.html?${qs}`, { timeout: 120000, waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__solo, null, { timeout: 120000 });
    ready = await page.evaluate(() => window.__solo.ready);
  } catch (e) {
    console.log(`load attempt ${attempt + 1} failed: ${e.message.split('\n')[0]}`);
  }
}
if (!ready.ok) {
  console.error('solo page failed:', ready.errors);
  process.exit(1);
}
const res = await page.evaluate((o) => window.__solo.film(o), { from, to, fps });
ff.stdin.end();
await new Promise((r) => ff.on('close', r));
await browser.close();
console.log(`${res.frames} frames → ${out}${res.errors?.length ? `\nerrors: ${res.errors.join('\n')}` : ''}`);

if (opt('motion')) {
  // decode each frame small and grey with ffmpeg, then compare neighbours
  const raw = await new Promise((resolve) => {
    const p = spawn('ffmpeg', ['-loglevel', 'error', '-i', out, '-vf', 'scale=160:90,format=gray', '-f', 'rawvideo', '-'], { stdio: ['ignore', 'pipe', 'inherit'] });
    const chunks = [];
    p.stdout.on('data', (c) => chunks.push(c));
    p.on('close', () => resolve(Buffer.concat(chunks)));
  });
  const fs = 160 * 90;
  const rows = ['t,motion,brightness'];
  for (let i = 0; i * fs < raw.length; i++) {
    const cur = raw.subarray(i * fs, (i + 1) * fs);
    let d = 0;
    let s = 0;
    for (let k = 0; k < fs; k++) {
      s += cur[k];
      if (prevPx) d += Math.abs(cur[k] - prevPx[k]);
    }
    rows.push(`${(from + (i + 1) / fps).toFixed(3)},${prevPx ? (d / fs).toFixed(2) : 0},${(s / fs).toFixed(1)}`);
    prevPx = cur;
  }
  writeFileSync(opt('motion'), rows.join('\n'));
  console.log(`motion → ${opt('motion')}`);
}
