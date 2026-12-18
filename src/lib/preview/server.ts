// The private preview's server (R-PUB-04, §4.6.1, ADR-0113): a thin shell around route.ts. It
// listens on 127.0.0.1 only, accepts the Host header of that address and its own port only,
// serves the build's regular files, pages and stylesheets rebased under the base path
// (rebase.ts), and prints nothing. Every answer forbids caching and sends no
// referrer, so the base path never leaves the browser in a Referer header.

import { lstatSync, readFileSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { servedBody } from './rebase.ts';
import { answer, contentType } from './route.ts';

/** The only address the preview listens on. */
export const PREVIEW_HOST = '127.0.0.1';

export interface PreviewOptions {
  /** The build to serve. */
  dist: string;
  /** The base path, from the base-path file. */
  base: string;
  /** The port, or 0 for any free one. */
  port: number;
}

export interface Running {
  port: number;
  address: AddressInfo;
  close(): Promise<void>;
}

const HEADERS = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

const isRegularFile = (path: string) =>
  lstatSync(path, { throwIfNoEntry: false })?.isFile() === true;

/** Sends an answer. Node sends no body in answer to HEAD, only the headers. */
function send(res: ServerResponse, status: number, body: Buffer, type: string | undefined) {
  res.writeHead(status, {
    ...HEADERS,
    ...(type ? { 'Content-Type': type } : {}),
    'Content-Length': body.length,
  });
  res.end(body);
}

/** Starts serving `dist` under `base` on 127.0.0.1; resolves once it listens. */
export function startPreview({ dist, base, port }: PreviewOptions): Promise<Running> {
  // The Host header the preview answers: its own address and port, known once it listens.
  const site = {
    base,
    get host() {
      return `${PREVIEW_HOST}:${(server.address() as AddressInfo).port}`;
    },
  };
  const server = createServer((req, res) => {
    const { status, file } = answer(
      { method: req.method, url: req.url, host: req.headers.host },
      site,
      (path) => isRegularFile(join(dist, path)),
    );
    const body = file ? servedBody(file, readFileSync(join(dist, file)), base) : Buffer.alloc(0);
    send(res, status, body, file && contentType(file));
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, PREVIEW_HOST, () => {
      const address = server.address() as AddressInfo;
      resolve({
        port: address.port,
        address,
        close: () =>
          new Promise((done) => {
            server.close(() => done());
          }),
      });
    });
  });
}
