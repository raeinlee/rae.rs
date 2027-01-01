// The owner's private preview (R-PUB-04, §4.6.1, ADR-0113), run by scripts/preview-private.ts from the
// adopted code, and by `vpw adopt` with the code being adopted (ADR-0154):
//
//   pnpm preview:private <store> [--port <n>]
//
// It reads the base path from <store>/private-preview, making the file if there is none, builds
// <store>/content with its drafts/ in private mode, with network access denied, and serves the
// build on 127.0.0.1 under the base path. It prints warnings about text the pages don't show
// (ADR-0121), the address without the base path, and where the file is. The base path is never an argument, a variable or a printed word.

import { rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { BASE_FILE, BasePathError, ensureBasePath } from './base.ts';
import { buildPrivate } from './build.ts';
import { previewWarnings } from './hidden-text.ts';
import { PREVIEW_HOST, type PreviewOptions, type Running, startPreview } from './server.ts';

export const USAGE = 'Usage: pnpm preview:private <store> [--port <n>]';
export const DEFAULT_PORT = 4398;

/** What main does to the world: print a line, build, start the server. */
export interface CliIo {
  print(line: string): void;
  build(cwd: string, content: string): number;
  /** What the build in `cwd`, made from `content`, publishes without showing it (ADR-0121). */
  warnings(cwd: string, content: string): string[];
  start(options: PreviewOptions): Promise<Running>;
}

/** The real world: the console, the private build, the server. */
export const defaultIo: CliIo = {
  print: (line) => console.log(line),
  build: (cwd, content) => buildPrivate(cwd, content),
  warnings: previewWarnings,
  start: startPreview,
};

/** The store and port in `argv`, or undefined when it holds anything else. */
export function parse(argv: string[]): { store: string; port: number } | undefined {
  const rest = [...argv];
  let port = DEFAULT_PORT;
  const flag = rest.indexOf('--port');
  if (flag !== -1) {
    const value = String(rest.splice(flag, 2)[1]);
    if (!/^\d{1,5}$/.test(value) || Number(value) > 65535) return undefined;
    port = Number(value);
  }
  const [store, ...extra] = rest;
  if (store === undefined || store.startsWith('-') || extra.length > 0) return undefined;
  return { store, port };
}

/** Runs the command; resolves to the running preview, or to the exit status when it stops. */
export async function main(
  argv: string[],
  cwd: string,
  io: CliIo = defaultIo,
): Promise<Running | number> {
  const args = parse(argv);
  if (!args) {
    io.print(USAGE);
    return 2;
  }
  const store = resolve(cwd, args.store);
  const file = join(store, BASE_FILE);
  let base: string;
  try {
    base = ensureBasePath(file);
  } catch (error) {
    if (!(error instanceof BasePathError)) throw error;
    io.print(error.message);
    return 1;
  }
  const dist = join(cwd, 'dist');
  const content = join(store, 'content');
  if (io.build(cwd, content) !== 0) {
    rmSync(dist, { recursive: true, force: true });
    io.print('The private build failed: nothing is served.');
    return 1;
  }
  const running = await io.start({ dist, base, port: args.port });
  // Last, so the build's own output doesn't push them out of sight.
  for (const warning of io.warnings(cwd, content)) io.print(warning);
  io.print(
    `Private preview on http://${PREVIEW_HOST}:${running.port}, under the base path written in ${file}`,
  );
  return running;
}

/** The part of `process` that run uses. */
export interface Proc {
  exitCode?: number | string | null | undefined;
  once(signal: 'SIGINT' | 'SIGTERM', listener: () => void): unknown;
}

/** Runs the command in `proc`: sets its exit status, or stops the preview on Ctrl-C or SIGTERM. */
export async function run(
  argv: string[],
  cwd: string,
  io: CliIo = defaultIo,
  proc: Proc = process,
) {
  const result = await main(argv, cwd, io);
  if (typeof result === 'number') {
    proc.exitCode = result;
    return;
  }
  for (const signal of ['SIGINT', 'SIGTERM'] as const) proc.once(signal, () => result.close());
}
