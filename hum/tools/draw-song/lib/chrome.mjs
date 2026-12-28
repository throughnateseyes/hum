/**
 * The Chrome that is installed, without a window, driven over a pipe (the DevTools protocol; nothing to install).
 * It has a profile folder of its own, so the person's own Chrome is never touched. When this program ends, however
 * it ends, the pipe closes and that Chrome goes with it.
 *
 *   const pg = await openChrome({ port, log })       the page is Hum, whatever port it is served on
 *   await pg.run(fn, ...args)                        runs a function in the page, its answer comes back as JSON
 *   await pg.close()
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const PLACES = [process.env.HUM_CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', join(homedir(), 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean);
/** one address on every port: what the browser keeps for Hum (its two listening models above all, 95 and 197 MB) is kept by address */
const HOST = 'draw.localhost';

/** a page that is told to go on without Vite's own line to it: files changing meanwhile must not reload it */
const NO_RELOAD = `{ const W = window.WebSocket; window.WebSocket = class extends EventTarget { constructor(u, p) { if ([p].flat().some((x) => /^vite/.test(String(x)))) { super(); this.readyState = 0; return; } return new W(u, p); } send() {} close() {} }; Object.assign(window.WebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 }); }`;

export async function openChrome({ port, cache, log = () => {}, show = false, block = [], onStart = () => {} }) {
  const exe = PLACES.find((p) => existsSync(p));
  if (!exe) throw new Error('Google Chrome was not found. Install it, or set HUM_CHROME to where it is.');
  const profile = join(cache, 'profile');
  mkdirSync(profile, { recursive: true });
  // (left behind by one that was killed: with these a new one thinks the old one still has the folder)
  for (const f of readdirSync(profile)) if (f.startsWith('Singleton')) rmSync(join(profile, f), { force: true });
  const child = spawn(
    exe,
    [
      ...(show ? ['--window-size=1280,860'] : ['--headless=new', '--mute-audio', '--window-size=1280,800']),
      `--user-data-dir=${profile}`,
      '--remote-debugging-pipe',
      `--host-resolver-rules=MAP ${HOST}:80 127.0.0.1:${port}`,
      '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu',
      '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
      '--no-first-run', '--no-default-browser-check', '--disable-sync', '--disable-extensions', '--password-store=basic', '--use-mock-keychain', '--hide-crash-restore-bubble',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] },
  );
  onStart(child.pid);
  const out = child.stdio[3];
  const back = child.stdio[4];
  out.on('error', () => {});
  let nth = 0;
  let gone = '';
  const waiting = new Map();
  const heard = new Set();
  const end = (why) => {
    if (gone) return;
    gone = why;
    for (const { no } of waiting.values()) no(new Error(why));
    waiting.clear();
    for (const f of heard) f({ method: 'gone' });
  };
  child.on('exit', () => end('Chrome was closed.'));
  child.on('error', (e) => end(`Chrome could not be started: ${e.message}`));
  let rest = [];
  back.on('data', (d) => {
    for (;;) {
      const i = d.indexOf(0);
      if (i < 0) break;
      const text = Buffer.concat([...rest, d.subarray(0, i)]).toString('utf8');
      rest = [];
      d = d.subarray(i + 1);
      const m = JSON.parse(text);
      const w = waiting.get(m.id);
      if (w) {
        waiting.delete(m.id);
        if (m.error) w.no(new Error(m.error.message));
        else w.ok(m.result);
      } else if (m.method) for (const f of heard) f(m);
    }
    if (d.length) rest.push(d);
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((ok, no) => {
      if (gone) return no(new Error(gone));
      const id = ++nth;
      waiting.set(id, { ok, no });
      out.write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`);
    });

  const { targetInfos } = await send('Target.getTargets');
  const target = targetInfos.find((t) => t.type === 'page') ?? { targetId: (await send('Target.createTarget', { url: 'about:blank' })).targetId };
  const { sessionId } = await send('Target.attachToTarget', { targetId: target.targetId, flatten: true });
  const tell = (method, params) => send(method, params, sessionId);
  heard.add((m) => {
    if (m.method === 'Target.targetDestroyed' && m.params.targetId === target.targetId) end('The window was closed.');
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Inspector.targetCrashed') end('The page crashed (out of memory?). Close other programs and try again.');
    if (m.method === 'Runtime.exceptionThrown') log(`ERROR ${m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text}`);
    if (m.method === 'Runtime.consoleAPICalled') log(`${m.params.type}: ${m.params.args.map((a) => a.value ?? a.description ?? '').join(' ')}`);
    if (m.method === 'Fetch.requestPaused') {
      const { requestId, request } = m.params;
      // nothing in here ever asks Claude, or looks up what it was told not to
      const no = (/\/api\//.test(request.url) && request.method === 'POST') || block.some((b) => request.url.includes(b));
      void tell(no ? 'Fetch.failRequest' : 'Fetch.continueRequest', { requestId, ...(no ? { errorReason: 'BlockedByClient' } : {}) }).catch(() => {});
    }
  });
  await send('Target.setDiscoverTargets', { discover: true });
  await tell('Runtime.enable');
  await tell('Inspector.enable');
  await tell('Page.enable');
  await tell('Fetch.enable', { patterns: [{ urlPattern: '*/api/*' }, ...block.map((b) => ({ urlPattern: `*${b}*` }))] });
  await tell('Page.addScriptToEvaluateOnNewDocument', { source: NO_RELOAD });
  const origin = `http://${HOST}`;
  // everything of the last song goes; what is kept in the caches (the listening model) stays
  await tell('Storage.clearDataForOrigin', { origin, storageTypes: 'indexeddb,local_storage' });

  const run = async (fn, ...args) => {
    const r = await tell('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description ?? r.exceptionDetails.exception?.value ?? r.exceptionDetails.text ?? 'It failed in the page.').split('\n    at ')[0]);
    return r.result.value;
  };
  return {
    origin,
    run,
    tell,
    get gone() {
      return gone;
    },
    async go(path, ready, seconds = 60) {
      await tell('Page.navigate', { url: origin + path });
      const till = Date.now() + seconds * 1000;
      while (Date.now() < till) {
        if (await run(ready).catch(() => false)) return true;
        if (gone) throw new Error(gone);
        await new Promise((r) => setTimeout(r, 150));
      }
      return false;
    },
    async close() {
      if (!gone) {
        const left = new Promise((r) => child.once('exit', r));
        void send('Browser.close').catch(() => {});
        await Promise.race([left, new Promise((r) => setTimeout(r, 4000))]);
      }
      if (child.exitCode === null) child.kill('SIGKILL');
    },
  };
}
