// The private preview's server (R-PUB-04, §4.6.1): it listens on 127.0.0.1 only, answers what
// route.ts decides, prints nothing, and opens no connection of its own. The build it serves is a
// TEST folder in a temporary directory.

import dns from 'node:dns';
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PREVIEW_HOST, type Running, startPreview } from '../../../src/lib/preview/server.ts';

const BASE = `/${'s'.repeat(43)}/`;
let running: Running | undefined;

afterEach(async () => {
  await running?.close();
  running = undefined;
  vi.restoreAllMocks();
});

function dist(): string {
  const dir = mkdtempSync(join(tmpdir(), 'preview-dist-'));
  mkdirSync(join(dir, 'posts', 'a'), { recursive: true });
  writeFileSync(join(dir, 'index.html'), '<p>TEST home</p>');
  writeFileSync(join(dir, '404.html'), '<p>TEST not found</p>');
  writeFileSync(join(dir, 'posts', 'a', 'index.html'), '<p>TEST post</p>');
  writeFileSync(join(dir, 'rss.xml'), '<rss/>');
  const outside = mkdtempSync(join(tmpdir(), 'preview-outside-'));
  writeFileSync(join(outside, 'secret.txt'), 'TEST outside');
  symlinkSync(join(outside, 'secret.txt'), join(dir, 'linked.txt'));
  return dir;
}

interface Reply {
  status: number | undefined;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

function ask(path: string, options: { host?: string; method?: string } = {}): Promise<Reply> {
  const port = (running as Running).port;
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port,
        path,
        method: options.method ?? 'GET',
        // A new connection for every request, so the test can count them.
        agent: false,
        headers: { host: options.host ?? `127.0.0.1:${port}` },
      },
      (res) => {
        let body = '';
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
      },
    );
    req.on('error', reject);
    req.end();
  });
}

describe('the private preview server', () => {
  it('listens on 127.0.0.1 only, on the port it was given or a free one', async () => {
    expect(PREVIEW_HOST).toBe('127.0.0.1');
    running = await startPreview({ dist: dist(), base: BASE, port: 0 });
    expect(running.address).toEqual({ address: '127.0.0.1', family: 'IPv4', port: running.port });
    expect(running.port).toBeGreaterThan(0);
  });

  it('serves the build under the base path, with its type and no caching or referrer', async () => {
    running = await startPreview({ dist: dist(), base: BASE, port: 0 });
    const home = await ask(BASE);
    expect(home.status).toBe(200);
    expect(home.body).toBe('<p>TEST home</p>');
    expect(home.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(home.headers['cache-control']).toBe('no-store');
    expect(home.headers['referrer-policy']).toBe('no-referrer');
    expect(home.headers['x-content-type-options']).toBe('nosniff');
    expect((await ask(`${BASE}posts/a/`)).body).toBe('<p>TEST post</p>');
    const feed = await ask(`${BASE}rss.xml`);
    expect(feed.headers['content-type']).toBe('application/xml; charset=utf-8');
    expect(feed.headers['content-length']).toBe('6');
  });

  it('sends pages with their root addresses under the base path, and leaves the file as it is', async () => {
    const dir = dist();
    const page = '<link href="/_astro/a.css"><a href="/posts/a/">TEST</a>';
    writeFileSync(join(dir, 'posts', 'a', 'index.html'), page);
    running = await startPreview({ dist: dir, base: BASE, port: 0 });
    const reply = await ask(`${BASE}posts/a/`);
    expect(reply.body).toBe(`<link href="${BASE}_astro/a.css"><a href="${BASE}posts/a/">TEST</a>`);
    expect(reply.headers['content-length']).toBe(String(Buffer.byteLength(reply.body)));
    expect(readFileSync(join(dir, 'posts', 'a', 'index.html'), 'utf8')).toBe(page);
  });

  it('answers HEAD with the headers only', async () => {
    running = await startPreview({ dist: dist(), base: BASE, port: 0 });
    const head = await ask(`${BASE}rss.xml`, { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(head.headers['content-length']).toBe('6');
    expect(head.body).toBe('');
  });

  it("answers the build's not-found page with 404 under the base path", async () => {
    running = await startPreview({ dist: dist(), base: BASE, port: 0 });
    for (const path of ['posts/b/', '404.html', 'posts/', 'linked.txt', '../index.html']) {
      const reply = await ask(`${BASE}${path}`);
      expect(reply.status, path).toBe(404);
      expect(reply.body, path).toBe('<p>TEST not found</p>');
      expect(reply.headers['cache-control']).toBe('no-store');
    }
  });

  it('answers an empty 404 outside the base path and for another host', async () => {
    running = await startPreview({ dist: dist(), base: BASE, port: 0 });
    const replies = [
      await ask('/'),
      await ask('/posts/a/'),
      await ask('/no-such-page/'),
      await ask(`${BASE}posts/a/`, { host: 'localhost' }),
      await ask(`${BASE}posts/a/`, { host: `localhost:${running.port}` }),
      await ask(`${BASE}posts/a/`, { method: 'POST' }),
    ];
    for (const reply of replies) {
      expect(reply.status).toBe(404);
      expect(reply.body).toBe('');
      expect(reply.headers['content-length']).toBe('0');
      expect(reply.headers['content-type']).toBeUndefined();
      expect(reply.headers['cache-control']).toBe('no-store');
    }
  });

  it('prints nothing and opens no connection of its own', async () => {
    const printed = [
      vi.spyOn(console, 'log'),
      vi.spyOn(console, 'error'),
      vi.spyOn(console, 'warn'),
      vi.spyOn(console, 'info'),
      vi.spyOn(process.stdout, 'write'),
      vi.spyOn(process.stderr, 'write'),
    ];
    const lookup = vi.spyOn(dns, 'lookup');
    running = await startPreview({ dist: dist(), base: BASE, port: 0 });
    const connect = vi.spyOn(net.Socket.prototype, 'connect');
    await ask(BASE);
    await ask('/');
    await ask(`${BASE}missing/`);
    // The test's own three requests are the only connections made.
    expect(connect).toHaveBeenCalledTimes(3);
    // Every name looked up is the address the test's own client asks for.
    expect(lookup.mock.calls.map(([name]) => name)).toEqual(
      lookup.mock.calls.map(() => '127.0.0.1'),
    );
    for (const spy of printed) expect(spy).not.toHaveBeenCalled();
  });

  it('stops listening when closed, even with a connection open', async () => {
    running = await startPreview({ dist: dist(), base: BASE, port: 0 });
    const { port } = running;
    const open = net.connect(port, '127.0.0.1');
    // Closing the server ends this connection, which may reach the client as a reset.
    const ended = new Promise((resolve) => {
      open.once('close', resolve);
      open.on('error', () => undefined);
    });
    await new Promise((resolve) => open.once('connect', resolve));
    await running.close();
    await ended;
    running = undefined;
    await expect(
      new Promise((resolve, reject) => {
        const socket = net.connect(port, '127.0.0.1', () => resolve(socket.end()));
        socket.on('error', reject);
      }),
    ).rejects.toThrow(/ECONNREFUSED/);
    open.destroy();
  });

  it('fails to start when its port is taken', async () => {
    running = await startPreview({ dist: dist(), base: BASE, port: 0 });
    await expect(startPreview({ dist: dist(), base: BASE, port: running.port })).rejects.toThrow(
      /EADDRINUSE/,
    );
  });
});
