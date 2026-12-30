// The owner's command, `pnpm preview:private <store> [--port <n>]` (R-PUB-04, §4.6.1): it reads
// the base path from the file beside the store's content folder (making one if there is none),
// builds the store in private mode, and serves the build. The base path is never an argument, a
// variable or a printed word. Builds and servers are stand-ins here; every store is a TEST
// fixture in a temporary folder.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { BASE_FILE } from '../../../src/lib/preview/base.ts';
import {
  type CliIo,
  DEFAULT_PORT,
  defaultIo,
  main,
  type Proc,
  run,
  USAGE,
} from '../../../src/lib/preview/cli.ts';
import type { PreviewOptions, Running } from '../../../src/lib/preview/server.ts';

const SECRET = 'TESTtestTESTtestTESTtestTESTtestTESTtestTEST';

function fixture() {
  const cwd = mkdtempSync(join(tmpdir(), 'preview-cwd-'));
  const store = mkdtempSync(join(tmpdir(), 'preview-store-'));
  mkdirSync(join(cwd, 'dist'));
  writeFileSync(join(cwd, 'dist', 'index.html'), 'TEST');
  return { cwd, store };
}

function io(status = 0, warnings: string[] = []) {
  const printed: string[] = [];
  const builds: unknown[][] = [];
  const warned: unknown[][] = [];
  const started: PreviewOptions[] = [];
  const stub: CliIo = {
    print: (line) => printed.push(line),
    build: (...args) => {
      builds.push(args);
      return status;
    },
    warnings: (...args) => {
      warned.push(args);
      return warnings;
    },
    start: async (options) => {
      started.push(options);
      return { port: 51234 } as Running;
    },
  };
  return { stub, printed, builds, warned, started };
}

describe('pnpm preview:private', () => {
  it('prints the warnings about hidden text just before the address', async () => {
    const { cwd, store } = fixture();
    const { stub, printed, warned } = io(0, ['TEST warning']);
    await main([store], cwd, stub);
    expect(warned).toEqual([[cwd, join(store, 'content')]]);
    expect(printed).toEqual(['TEST warning', expect.stringContaining('Private preview on')]);
  });

  it('builds the store in private mode, then serves the build under the base path in the file', async () => {
    const { cwd, store } = fixture();
    writeFileSync(join(store, BASE_FILE), `/${SECRET}/\n`, { mode: 0o600 });
    const { stub, printed, builds, started } = io();
    const result = await main([store], cwd, stub);
    expect(result).toEqual({ port: 51234 });
    expect(builds).toEqual([[cwd, join(store, 'content')]]);
    expect(started).toEqual([{ dist: join(cwd, 'dist'), base: `/${SECRET}/`, port: DEFAULT_PORT }]);
    expect(printed).toEqual([
      `Private preview on http://127.0.0.1:51234, under the base path written in ${join(store, BASE_FILE)}`,
    ]);
    expect(printed.join('')).not.toContain(SECRET);
  });

  it('makes the base-path file when the store has none, and never prints the path', async () => {
    const { cwd, store } = fixture();
    const { stub, printed, started } = io();
    await main([store], cwd, stub);
    const base = readFileSync(join(store, BASE_FILE), 'utf8').trim();
    expect(started[0]?.base).toBe(base);
    expect(printed.join('')).not.toContain(base.slice(1, -1));
  });

  it('takes the store relative to the working folder, and a port', async () => {
    const { cwd } = fixture();
    mkdirSync(join(cwd, 'store'));
    const { stub, builds, started } = io();
    await main(['store', '--port', '0'], cwd, stub);
    expect(builds).toEqual([[cwd, resolve(cwd, 'store', 'content')]]);
    expect(started[0]?.port).toBe(0);
    await main(['--port', '65535', 'store'], cwd, stub);
    expect(started[1]?.port).toBe(65535);
  });

  it('serves on port 4398 by default', () => {
    expect(DEFAULT_PORT).toBe(4398);
  });

  it('refuses anything but one store and an optional port, printing how to use it', async () => {
    const { cwd, store } = fixture();
    for (const argv of [
      [],
      [store, store],
      [store, '--port'],
      [store, '--port', 'x'],
      [store, '--port', '-1'],
      [store, '--port', '65536'],
      [store, '--port', '1.5'],
      [store, '--base', '/x/'],
      ['--port', '0'],
      ['--help'],
      ['-x', '--port', '1'],
    ]) {
      const { stub, printed, builds } = io();
      expect(await main(argv, cwd, stub), argv.join(' ')).toBe(2);
      expect(printed).toEqual([USAGE]);
      expect(builds).toEqual([]);
    }
    expect(USAGE).toBe('Usage: pnpm preview:private <store> [--port <n>]');
  });

  it('stops before building when the base-path file is refused, without showing it', async () => {
    const { cwd, store } = fixture();
    writeFileSync(join(store, BASE_FILE), `${SECRET}\n`, { mode: 0o600 });
    const { stub, printed, builds } = io();
    expect(await main([store], cwd, stub)).toBe(1);
    expect(builds).toEqual([]);
    expect(printed).toHaveLength(1);
    expect(printed[0]).toMatch(/private-preview must hold one line/);
    expect(printed[0]).not.toContain(SECRET);
  });

  it('lets an unexpected error with the base-path file through, before building', async () => {
    const { cwd } = fixture();
    const notAFolder = join(cwd, 'dist', 'index.html');
    const { stub, builds } = io();
    await expect(main([notAFolder], cwd, stub)).rejects.toThrow(/ENOTDIR/);
    expect(builds).toEqual([]);
  });

  it('serves nothing and removes the build when the build fails', async () => {
    const { cwd, store } = fixture();
    const { stub, printed, started } = io(1);
    expect(await main([store], cwd, stub)).toBe(1);
    expect(started).toEqual([]);
    expect(existsSync(join(cwd, 'dist'))).toBe(false);
    expect(printed).toEqual(['The private build failed: nothing is served.']);
  });

  it('takes a store whose name only ends with a dash', async () => {
    const { cwd } = fixture();
    mkdirSync(join(cwd, 'store-'));
    const { stub, builds } = io();
    await main(['store-'], cwd, stub);
    expect(builds).toEqual([[cwd, resolve(cwd, 'store-', 'content')]]);
  });

  it('reports a failed build even when it left no dist/ folder', async () => {
    const { cwd, store } = fixture();
    rmSync(join(cwd, 'dist'), { recursive: true });
    const { stub, printed } = io(1);
    expect(await main([store], cwd, stub)).toBe(1);
    expect(printed).toEqual(['The private build failed: nothing is served.']);
  });

  it('prints to the console', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    defaultIo.print('TEST line');
    expect(log).toHaveBeenCalledWith('TEST line');
    log.mockRestore();
  });

  it('lets any other error through', async () => {
    const { cwd, store } = fixture();
    const { stub } = io();
    stub.start = () => Promise.reject(new Error('TEST start failed'));
    await expect(main([store], cwd, stub)).rejects.toThrow('TEST start failed');
  });

  it('runs as a command, with the exit status main returns', () => {
    const out = spawnSync(process.execPath, ['scripts/preview-private.ts'], { encoding: 'utf8' });
    expect(out.status).toBe(2);
    expect(out.stdout).toBe(`${USAGE}\n`);
  });

  it('is the package script the owner runs', () => {
    const scripts = JSON.parse(readFileSync('package.json', 'utf8')).scripts;
    expect(scripts['preview:private']).toBe('node scripts/preview-private.ts');
  });

  it('sets the exit status when it stops, and closes the preview on Ctrl-C or SIGTERM', async () => {
    const { cwd, store } = fixture();
    const stopped: Proc & { handlers: Map<string, () => void> } = {
      handlers: new Map(),
      once(signal, listener) {
        this.handlers.set(signal, listener);
      },
    };
    await run([], cwd, io().stub, stopped);
    expect(stopped.exitCode).toBe(2);
    expect(stopped.handlers.size).toBe(0);

    let closed = 0;
    const { stub } = io();
    stub.start = async () => ({ port: 1, close: async () => void closed++ }) as Running;
    const serving: Proc & { handlers: Map<string, () => void> } = {
      handlers: new Map(),
      once(signal, listener) {
        this.handlers.set(signal, listener);
      },
    };
    await run([store], cwd, stub, serving);
    expect(serving.exitCode).toBeUndefined();
    expect([...serving.handlers.keys()]).toEqual(['SIGINT', 'SIGTERM']);
    serving.handlers.get('SIGINT')?.();
    serving.handlers.get('SIGTERM')?.();
    expect(closed).toBe(2);
  });

  it("really builds: runs the copy's Astro under the permission model, in private mode", () => {
    const { cwd, store } = fixture();
    const bin = join(cwd, 'node_modules', 'astro', 'bin');
    mkdirSync(bin, { recursive: true });
    writeFileSync(
      join(bin, 'astro.mjs'),
      `import { writeFileSync } from 'node:fs';
      writeFileSync('ran.json', JSON.stringify({
        argv: process.argv.slice(2),
        mode: process.env.SITE_ENV,
        content: process.env.CONTENT_ROOT,
        net: process.permission.has('net'),
      }));
      process.exit(3);`,
    );
    expect(defaultIo.build(cwd, join(store, 'content'))).toBe(3);
    expect(JSON.parse(readFileSync(join(cwd, 'ran.json'), 'utf8'))).toEqual({
      argv: ['build'],
      mode: 'private',
      content: join(store, 'content'),
      net: false,
    });
  });
});
