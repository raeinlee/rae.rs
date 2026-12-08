// E3 prototype of the private preview's access control. Not the real preview: it serves one canary
// page. It shows that a localhost server can be private across accounts with an unguessable base
// path that never appears on the command line or in the environment.
//
// Run as the owner:  node preview-proto.mjs
// It prints the private URL and writes it to ~/.vpw-e3-preview-url (mode 0600). Stop with Ctrl-C.

import { randomBytes, timingSafeEqual } from 'node:crypto';
import { rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';

const token = randomBytes(24).toString('base64url'); // 192 bits
const urlFile = join(homedir(), '.vpw-e3-preview-url');
const prefix = Buffer.from(`/${token}/`);

function hasToken(path) {
  const got = Buffer.from(path.slice(0, prefix.length));
  return got.length === prefix.length && timingSafeEqual(got, prefix);
}

const server = createServer((req, res) => {
  const port = server.address().port;
  const allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  if (!allowedHosts.has(req.headers.host ?? '')) {
    res.writeHead(421).end(); // DNS-rebinding defence
    return;
  }
  if (!hasToken(req.url ?? '')) {
    res.writeHead(404, { 'content-type': 'text/plain' }).end('not found\n');
    return;
  }
  res
    .writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
    })
    .end(
      '<!doctype html><title>E3 canary</title><p>E3 private preview canary: only the owner should see this.</p>\n',
    );
});

server.listen(Number(process.env.PORT ?? 0), '127.0.0.1', () => {
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}/${token}/`;
  writeFileSync(urlFile, `${url}\n`, { mode: 0o600 });
  process.stdout.write(`port ${port}\nprivate URL ${url}\n(also in ${urlFile})\n`);
});

const stop = () => {
  rmSync(urlFile, { force: true });
  server.close(() => process.exit(0));
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
