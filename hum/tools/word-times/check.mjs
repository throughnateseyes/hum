/**
 * Tests of the word timing (src/audio/ctc.ts) on made-up sound: letters are "sung" at known times, and the words have
 * to be found there. No song, no model, no browser:
 *
 *   node tools/word-times/check.mjs        (Node 22.18 or newer)
 */
import { registerHooks } from 'node:module';
import { BLANK, FRAME, LAG, LETTERS, SPACE, VOCAB, fitLines, latin, spell, timeLines } from '../../src/audio/ctc.ts';

let seed = 1;
const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** what the model would answer if these words were sung at these times: [word, seconds][]; `p` how sure it is of a letter, `noise` how often it hears some other one */
function sing(seconds, sung, { p = 0.8, noise = 0, step = 0.06 } = {}) {
  const T = Math.round(seconds / FRAME);
  const em = new Float32Array(T * VOCAB).fill(Math.log(0.002));
  const put = (t, v, x) => {
    if (t < 0 || t >= T) return;
    for (let c = 0; c < VOCAB; c++) em[t * VOCAB + c] = Math.log(((1 - x) * 0.3) / VOCAB);
    em[t * VOCAB + BLANK] = Math.log(Math.max(1e-4, 1 - x));
    em[t * VOCAB + v] = Math.log(x);
  };
  for (let t = 0; t < T; t++) put(t, chance() < noise ? 5 + Math.floor(chance() * 27) : BLANK, chance() < noise ? 0.5 : 0.95);
  for (const [w, at] of sung) {
    [...w].forEach((c, k) => put(Math.round((at + k * step) / FRAME), LETTERS[c], p));
    put(Math.round((at + w.length * step) / FRAME), SPACE, 0.9);
  }
  return em;
}
const lines = (...ls) => ls.map((l) => ({ words: l.split(' ') }));
const near = (a, b, by = 0.021) => Math.abs(a - b) <= by;

let failed = 0;
function test(name, ok, more = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}${more ? `  (${more})` : ''}`);
}

// ── where words are ──
{
  const f = fitLines(sing(10, [['MARLOW', 2], ['TINKER', 2.8], ['BOAT', 6]]), lines('MARLOW TINKER', 'BOAT'));
  test('words are found where they are sung', near(f[0].words[0].t, 2) && near(f[0].words[1].t, 2.8) && near(f[1].words[0].t, 6));
  test('and how clearly', f[0].clear > 0.75 && f[1].clear > 0.75);
}
{
  const f = fitLines(sing(8, [['ABBEY', 1], ['BALLOON', 2], ['NOON', 3]]), lines('ABBEY BALLOON NOON'));
  // (a doubled letter needs a rest between the two: the made-up singing has one)
  test('double letters', near(f[0].words[0].t, 1) && near(f[0].words[1].t, 2) && near(f[0].words[2].t, 3) && f[0].clear > 0.75);
}
{
  const f = fitLines(sing(20, [['LA', 2], ['LA', 3], ['LA', 4], ['LA', 5]]), lines('LA LA LA LA'));
  test('the same word again and again', f[0].words.every((w, k) => near(w.t, 2 + k)));
}
{
  // a refrain three times, with a long stretch of nothing before the last
  const r = (t) => [['PEBBLE', t], ['RIVER', t + 0.7], ['HOME', t + 1.4]];
  const f = fitLines(sing(90, [...r(5), ...r(12), ...r(80)]), lines('PEBBLE RIVER HOME', 'PEBBLE RIVER HOME', 'PEBBLE RIVER HOME'));
  test('a refrain that comes back, after a long solo', near(f[0].words[0].t, 5) && near(f[1].words[0].t, 12) && near(f[2].words[0].t, 80));
}
{
  // sung three times, written twice: which two it is, only the rough times can say
  const r = (t) => [['PEBBLE', t], ['RIVER', t + 0.7]];
  const f = fitLines(sing(40, [...r(5), ...r(15), ...r(30)]), [{ words: ['PEBBLE', 'RIVER'], at: [15.4, 16] }, { words: ['PEBBLE', 'RIVER'], at: [29, 29.6] }]);
  test('a refrain sung once more than it is written goes by the rough times', near(f[0].words[0].t, 15) && near(f[1].words[0].t, 30));
}

// ── words that are not there ──
{
  const f = fitLines(sing(20, [['MARLOW', 2], ['TINKER', 2.8], ['BOAT', 9], ['HARBOUR', 9.6]]), lines('MARLOW TINKER', 'QUICK FOX JUMPS', 'BOAT HARBOUR'));
  test('a line that is not sung is left out', f[1].words === null && f[1].clear === 0);
  test('and does not push the others about', near(f[0].words[1].t, 2.8) && near(f[2].words[0].t, 9));
}
{
  const f = fitLines(sing(20, [['MARLOW', 2], ['ZEBRAS', 4], ['VEX', 4.7], ['JUDGE', 5.2], ['BOAT', 9]]), lines('MARLOW', 'BOAT'));
  test('singing that is not written is passed over', near(f[0].words[0].t, 2) && near(f[1].words[0].t, 9));
}
{
  const f = fitLines(sing(12, [['MARLOW', 2], ['BOAT', 3.6], ['HARBOUR', 4.2]]), lines('MARLOW VEX BOAT HARBOUR'));
  const w = f[0].words;
  test('one word of a line that is not sung stays between its neighbours, unclear', near(w[0].t, 2) && near(w[2].t, 3.6) && w[1].t > w[0].t && w[1].t < w[2].t && w[1].clear < 0.1);
}
{
  const f = fitLines(sing(10, [['MARLOW', 2], ['BOAT', 3]]), [{ words: ['MARLOW', '', 'BOAT'] }, { words: ['', ''] }, { words: [] }]);
  test('words and lines without letters', near(f[0].words[2].t, 3) && Number.isNaN(f[0].words[1].t) && f[1].words === null && f[2].words === null);
}
test('silence, or nothing at all', fitLines(sing(5, []), lines('MARLOW TINKER BOAT'))[0].clear < 0.1 && fitLines(new Float32Array(0), lines('BOAT'))[0].words === null && fitLines(sing(2, []), []).length === 0);

// ── two hearings ──
{
  const song = [['MARLOW', 5], ['TINKER', 5.8], ['BOAT', 6.6]];
  const words = [['MARLOW', 'TINKER', 'BOAT']];
  const same = timeLines([sing(12, song), sing(12, song, { p: 0.6 })], words, [5.9])[0];
  test('both hear the same, with the start 0.9 s off: found, and agreed', same.words.every((w, k) => near(w.t, song[k][1] - LAG)) && same.agree === 1);
  const moved = timeLines([sing(12, song), sing(12, song.map(([w, t]) => [w, t + 0.8]))], words, [5.4])[0];
  test('one hears it 0.8 s later: not agreed', moved.agree < 0.5, `agree ${moved.agree.toFixed(2)}`);
  const alone = timeLines([sing(12, song), sing(12, [])], words, [5])[0];
  test('only one hears it: not agreed', alone.agree < 0.5, `agree ${alone.agree.toFixed(2)}`);
  const none = timeLines([sing(12, song), sing(12, song)], [['QUICK', 'JUMPS', 'FOX']], [5])[0];
  // (some letters always fit by chance; 0.3 is what check.ts asks for before it takes a line on its letters alone)
  test('other words than are sung: not plain', none.clear < 0.3, `clear ${none.clear.toFixed(2)}`);
  const digit = timeLines([sing(12, song), sing(12, song)], [['MARLOW', '', 'BOAT']], [5])[0];
  test('a word without letters gets a time between the others', digit.words[1].t > digit.words[0].t && digit.words[1].t < digit.words[2].t && digit.words[1].apart > 1);
}

// ── a long song ──
{
  const pool = 'MARLOW TINKER BOAT HARBOUR PEBBLE RIVER HOME COPPER LANTERN WINDOW'.split(' ');
  const song = [];
  const words = [];
  for (let i = 0, t = 8; i < 130; i++) {
    const l = Array.from({ length: 7 }, () => pool[Math.floor(chance() * pool.length)]);
    for (const w of l) {
      song.push([w, t]);
      t += 0.36;
    }
    words.push(l);
    t += i === 60 ? 25 : 0.1;
  }
  const em = sing(385, song, { p: 0.5, noise: 0.15, step: 0.04 });
  const before = process.memoryUsage().arrayBuffers;
  const t0 = performance.now();
  const f = fitLines(em, words.map((w) => ({ words: w })));
  const ms = performance.now() - t0;
  const mb = (process.memoryUsage().arrayBuffers - before) / 1e6;
  const off = f.flatMap((l) => l.words ?? []).map((w, k) => Math.abs(w.t - song[k][1]));
  const right = off.filter((x) => x <= 0.041).length / song.length;
  test(`${song.length} words in ${Math.round(em.length / VOCAB / 50 / 60 * 10) / 10} minutes, noisy, with no rough times`, right > 0.95 && ms < 15000, `${(right * 100).toFixed(1)}% within 0.04 s, ${Math.round(ms)} ms, about ${Math.round(mb)} MB`);
}

// ── spelling ──
const spelled = [['café', 'CAFE'], ['don’t', "DON'T"], ["'cause", "'CAUSE"], ["'quoted'", 'QUOTED'], ["runnin'", 'RUNNIN'], ['(oh)', 'OH'], ['24', 'TWENTYFOUR'], ['1999', 'NINETEENNINETYNINE'], ['911', 'NINEONEONE'], ['Straße', 'STRASSE'], ['rock-n-roll', 'ROCKNROLL'], ['—', ''], ['空', '']];
for (const [a, b] of spelled) if (spell(a) !== b) test(`spelling ${a}`, false, `${spell(a)}, not ${b}`);
test('spelling', spelled.every(([a, b]) => spell(a) === b));
test('which alphabets it can hear', latin('café du monde') === 1 && latin('空と海') === 0 && latin('привет') === 0 && latin('24 !') === 0);

// ── what is said to be sure (src/audio/check.ts), with made-up hearings ──
{
  // (the app's files name each other without their ending)
  registerHooks({ resolve: (what, ctx, next) => next(/^\.{1,2}\/[^.]+$/.test(what) && !/node_modules/.test(ctx.parentURL ?? '') ? `${what}.ts` : what, ctx) });
  const { byLetters, judge } = await import('../../src/audio/check.ts');
  const { placeByLetters } = await import('../../src/audio/place.ts');
  const texts = ['marlow tinker boat harbour', 'pebble river window home', 'copper lantern over there', 'nobody mended wooden bridges', 'seven tailors walked slowly', 'yellow kettles singing early'];
  const at = texts.map((x, i) => x.split(' ').map((w, k) => ({ text: w, t: 10 + i * 8 + k * 0.6, end: 10 + i * 8 + k * 0.6 + 0.5 })));
  const lyrics = (by) => texts.map((text, i) => ({ text, t: at[i][0].t + by(i), end: at[i][3].end + by(i), words: at[i].map((w) => ({ ...w, t: w.t + by(i), end: w.end + by(i) })) }));
  const heard = at.flat().map((w) => ({ text: w.text, t: w.t, end: w.end }));
  const plain = at.map((ws) => ({ words: ws.map((w) => ({ t: w.t, end: w.end, clear: 0.7, apart: 0.02 })), clear: 0.7, agree: 1 }));
  const faint = plain.map((l, i) => (i === 2 ? { ...l, clear: 0.05, agree: 0.2, words: l.words.map((w) => ({ ...w, clear: 0.05, apart: 1 })) } : l));
  const N = 60 * 200;
  const voice = { onset: new Float32Array(N), level: new Float32Array(N).fill(1), duration: 60 };
  const ask = (lines, letters, words = heard, worded = false) => judge(lines, words, voice, { duration: 60, letters, worded });
  const sure = (c) => c.lines.map((l) => l.sure >= 0.5);

  test('right words at the right time are sure', sure(ask(lyrics(() => 0), plain)).every(Boolean));
  for (const worded of [false, true]) {
    test(`every word 0.9 s late: no line is sure${worded ? ' (times made by people)' : ''}`, !sure(ask(lyrics(() => 0.9), plain, heard, worded)).some(Boolean));
    const one = ask(lyrics((i) => (i === 3 ? 0.9 : 0)), plain, heard, worded);
    test(`one line 0.9 s late: that one isn't, the others are${worded ? ' (times made by people)' : ''}`, sure(one).every((s, i) => s === (i !== 3)) && one.lines[3].why === 'late', one.lines[3].why);
  }
  // the listener's own times late as well, which is how it went wrong before: both agreed, on the wrong time
  const lateToo = heard.map((w) => ({ ...w, t: w.t + 0.9, end: w.end + 0.9 }));
  test('late, and the listener agrees with the wrong time: still not sure', !sure(ask(lyrics(() => 0.9), plain, lateToo)).some(Boolean));
  test('a line whose letters were not heard is for a person to hear', !sure(ask(lyrics(() => 0), faint))[2] && sure(ask(lyrics(() => 0), faint))[1]);
  const placed = placeByLetters(lyrics((i) => (i === 2 ? 0.5 : 0.9)), faint, faint.map((l, i) => byLetters(lyrics(() => 0)[i], l, [])));
  test('lines are put where their letters are, to the hundredth', placed.every((l, i) => i === 2 || l.words.every((w, k) => near(w.t, at[i][k].t, 0.001))));
  test('and the unheard one between them goes along', near(placed[2].t, at[2][0].t - 0.4, 0.01) && placed.every((l, i) => !i || l.t > placed[i - 1].words.at(-1).t));
}

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exitCode = failed ? 1 : 0;
