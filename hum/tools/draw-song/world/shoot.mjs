/** One lane: pictures of the film, in a Chrome of its own. Started by ../lib/world.mjs with {dir, …} as JSON. */
import { createServer } from 'node:http';
import { existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rolldown } from 'rolldown';
import { openChrome } from '../lib/chrome.mjs';
import { CACHE, PROJECT } from '../lib/server.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));

/** every folder in parts/ is there as hum-world/<its name> */
const PARTS = Object.fromEntries(readdirSync(join(HERE, 'parts')).filter((d) => existsSync(join(HERE, 'parts', d, 'index.js'))).map((d) => [`hum-world/${d}`, join(HERE, 'parts', d, 'index.js')]));

/** the song's own shots and the toolkit, as one script */
export async function bundle(dir) {
  const b = await rolldown({
    input: join(HERE, 'main.js'),
    resolve: {
      modules: [join(PROJECT, 'node_modules')],
      alias: { 'the-film': join(dir, 'shots.js'), 'the-song': join(dir, 'song.js'), ...PARTS, 'hum-world': join(HERE, 'index.js') },
    },
    // (a font file can be imported: hum-world/words)
    moduleTypes: { '.woff2': 'dataurl', '.woff': 'dataurl', '.ttf': 'dataurl', '.otf': 'dataurl' },
    logLevel: 'silent',
  });
  const { output } = await b.generate({ format: 'esm' });
  await b.close();
  return output[0].code;
}

export async function openWorld(dir, { lane = 'a', log = () => {}, onStart } = {}) {
  const code = await bundle(dir);
  const s = createServer((q, r) => {
    const js = q.url.startsWith('/film.js');
    r.setHeader('content-type', js ? 'text/javascript' : 'text/html');
    r.end(js ? code : '<!doctype html><body><script type=module src=/film.js></script>');
  }).listen(0, '127.0.0.1');
  await new Promise((ok) => s.once('listening', ok));
  const heard = [];
  const pg = await openChrome({ port: s.address().port, cache: join(CACHE, `world-${lane}`), log: (l) => { heard.push(l); log(l); }, onStart });
  const close = async () => { await pg.close(); s.close(); };
  if (!(await pg.go('/', () => window.ready === true, 60))) {
    await close();
    throw new Error(`The film's code doesn't run. ${heard.filter((l) => /error/i.test(l)).slice(-2).join(' ').slice(0, 900)}`);
  }
  return { pg, close };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { dir, out, frames, fps, lane, ...how } = JSON.parse(process.argv[2]);
  let w = await openWorld(dir, { lane });
  const file = (f) => join(out, `${String(f).padStart(5, '0')}.jpg`), afresh = async () => { await w.close().catch(() => {}); await new Promise((ok) => setTimeout(ok, 3000)); w = await openWorld(dir, { lane }); };
  // failed: how often the graphics card gave up without a good second of film between. believed: black pictures came out black on a new page too, so they are meant
  let failed = 0, since = 0, believed = false;
  const mine = [];
  try {
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i];
      if (existsSync(file(f))) continue;
      let r;
      try {
        r = await w.pg.run((x) => window.frame(x), { t: f / fps, ...how });
      } catch (e) {
        if (!/graphics card|Chrome|crashed|window was closed/i.test(e.message) || ++failed > 5) throw e;
        since = 0;
        // the news of it comes a little late, so the last few pictures are drawn again as well
        for (const g of mine.splice(-4)) rmSync(file(g), { force: true });
        await afresh();
        i = -1;
        continue;
      }
      if (r.plain && !believed) {
        await afresh();
        believed = true;
        i--;
        continue;
      }
      if (!r.plain) believed = false;
      if (++since >= 24) failed = 0;
      writeFileSync(file(f), Buffer.from(r.url.split(',')[1], 'base64'));
      mine.push(f);
      process.stdout.write(`${f}${r.plain ? ' plain' : ''}\n`);
    }
  } finally {
    await w.close();
  }
  process.exit(0);
}
