/**
 * Hum's own page and Hum's own instructions, both from the project folder this tool lives in.
 *
 *   findServer()    the dev server that already serves this very folder, else one of our own for as long as we run
 *   steps()         server/steps/painted.ts, run here: what a step is told, and how its answer is read
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer as netServer } from 'node:net';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PROJECT = fileURLToPath(new URL('../../../', import.meta.url)).replace(/\/$/, '');
/** the browser's profile, Vite's cache and the queue: shared by all copies of the project, and safe to throw away */
export const CACHE = process.env.HUM_DRAW_CACHE || join(homedir(), 'Library/Caches/hum-draw-song');
/** the person's own copies of Hum run on these: not looked at, not used, never started */
const HANDS_OFF = new Set([5178, 5199]);

const sh = (cmd, args) => new Promise((ok) => execFile(cmd, args, { maxBuffer: 1e7 }, (_, out) => ok(out ?? '')));

/** does this port serve this folder? The dev build of App.tsx says where it is from */
async function serves(port) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/src/App.tsx`, { signal: AbortSignal.timeout(4000) });
    return r.ok && (await r.text()).includes(`${PROJECT}/src/App.tsx`);
  } catch {
    return false;
  }
}

const freePort = () =>
  new Promise((ok, no) => {
    const s = netServer();
    s.on('error', no);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => ok(HANDS_OFF.has(port) ? freePort() : port));
    });
  });

export async function findServer(say = () => {}) {
  if (!process.env.HUM_DRAW_OWN) {
    const ports = [...(await sh('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-a', '-c', 'node', '-Fn'])).matchAll(/:(\d+)$/gm)].map((m) => Number(m[1]));
    for (const port of new Set(ports)) if (!HANDS_OFF.has(port) && (await serves(port))) return { port, own: false, close: async () => {} };
  }
  say('No dev server is running for this folder: starting one for now.');
  const { createServer } = await import('vite');
  const port = await freePort();
  const deps = Object.keys(JSON.parse(readFileSync(join(PROJECT, 'package.json'), 'utf8')).dependencies).filter((d) => !d.startsWith('@fontsource'));
  const server = await createServer({
    root: PROJECT,
    logLevel: 'error',
    clearScreen: false,
    cacheDir: join(CACHE, `vite-${createHash('sha1').update(PROJECT).digest('hex').slice(0, 8)}`),
    server: { host: '127.0.0.1', port, strictPort: true, hmr: false, watch: null },
    // (all of them before the first page: one that is found later makes the page load again)
    optimizeDeps: { include: [...deps, 'react-dom/client'] },
  });
  await server.listen();
  return { port, own: true, close: () => server.close() };
}

let loaded = null;
export async function steps() {
  loaded ??= (async () => {
    const { runnerImport } = await import('vite');
    const { module } = await runnerImport(join(PROJECT, 'server/steps/painted.ts'), { root: PROJECT, configFile: false, logLevel: 'error' });
    return module.PAINT_STEPS;
  })();
  return loaded;
}
