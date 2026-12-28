/** One lane: pictures of the film, in a Chrome of its own. Started by ../lib/world.mjs with {dir, …} as JSON. */
import { createServer } from 'node:http';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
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
  const w = await openWorld(dir, { lane });
  try {
    for (const f of frames) {
      const path = join(out, `${String(f).padStart(5, '0')}.jpg`);
      if (existsSync(path)) continue;
      const r = await w.pg.run((x) => window.frame(x), { t: f / fps, ...how });
      writeFileSync(path, Buffer.from(r.url.split(',')[1], 'base64'));
      process.stdout.write(`${f}\n`);
    }
  } finally {
    await w.close();
  }
  process.exit(0);
}
