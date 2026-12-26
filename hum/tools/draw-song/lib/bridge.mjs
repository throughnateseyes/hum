/**
 * Files to and from the page without squeezing them through the pipe: a little server only this computer can reach,
 * behind a word only the page is told, for as long as the page is open.
 */
import { randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream, mkdirSync, renameSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname } from 'node:path';
import { pipeline } from 'node:stream/promises';

export async function openBridge() {
  const word = randomBytes(12).toString('hex');
  const files = new Map();
  let nth = 0;
  const server = createServer((req, res) => {
    const id = req.url?.startsWith(`/${word}/`) ? req.url.slice(word.length + 2) : '';
    const path = files.get(id);
    res.setHeader('access-control-allow-origin', '*');
    if (!path) return void res.writeHead(404).end();
    void (async () => {
      if (req.method === 'POST') {
        mkdirSync(dirname(path), { recursive: true });
        await pipeline(req, createWriteStream(`${path}.part`));
        renameSync(`${path}.part`, path);
        res.writeHead(200).end('ok');
      } else {
        res.writeHead(200, { 'content-length': statSync(path).size });
        await pipeline(createReadStream(path), res);
      }
    })().catch(() => res.destroy());
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  /** the address of a file, for reading it or for writing it */
  const url = (path) => {
    const id = String(++nth);
    files.set(id, path);
    return `http://127.0.0.1:${server.address().port}/${word}/${id}`;
  };
  return {
    url,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
