// Publication and private previews run the adopted code (whitepaper §2.5, §4.7, R-PUB-06, R-PUB-04,
// ADR-0154): a command started from any other code hands over to the extract of the adopted commit.
// Here that commit holds small stand-ins for the commands, which print what they were given.

import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { enterAdopted, handOver } from '../../../scripts/publish/enter.ts';
import { extractOf, makeExtract } from '../../../scripts/publish/extract.ts';
import { previewAdopted } from '../../../scripts/publish/preview.ts';
import { writeRelease } from '../../../scripts/publish/resolve.ts';
import { USAGE } from '../../../src/lib/preview/cli.ts';
import { ADOPTED, codeRepository } from '../../fixtures/publication.ts';

const STAND_IN = `import { writeFileSync } from 'node:fs';
writeFileSync(process.argv[2], JSON.stringify([import.meta.url, process.cwd(), process.argv.slice(3)]));
process.exitCode = 7;`;

function adopted() {
  const { remote, code } = codeRepository({
    'package.json': '{"type":"module"}',
    'scripts/vpw.ts': STAND_IN,
  });
  const store = mkdtempSync(join(tmpdir(), 'enter-store-'));
  const home = makeExtract(store, code, { remote, install: () => {} });
  writeRelease(store, code);
  return { store, code, home };
}
const never = () => Promise.reject(new Error('handed over'));

describe('entering the adopted code', () => {
  it('goes on when that is the code running, whatever path leads to it', async () => {
    const { store, code, home } = adopted();
    const entered = await enterAdopted(store, 'scripts/vpw.ts', [], `${home}/scripts/..`, never);
    expect(entered).toEqual({ code, home });
  });

  it('hands over to it from any other code, with the same arguments', async () => {
    const { store, home } = adopted();
    const calls: unknown[] = [];
    const status = await enterAdopted(store, 'scripts/vpw.ts', ['a', '--b'], '.', async (...c) => {
      calls.push(c);
      return 3;
    });
    expect(status).toBe(3);
    expect(calls).toEqual([[home, 'scripts/vpw.ts', ['a', '--b']]]);
  });

  it.each<[string, (store: string, code: string) => void, RegExp]>([
    ['nothing was adopted', (store) => rmSync(join(store, 'release.json')), /adopt/],
    ['the extract is missing', (store) => writeRelease(store, ADOPTED), /is missing.*adopt/s],
    [
      'the extract was changed',
      (store, code) => writeFileSync(join(extractOf(store, code), 'scripts/vpw.ts'), ''),
      /was changed.*adopt/s,
    ],
  ])('refuses when %s, from any code', async (_, spoil, message) => {
    const { store, code, home } = adopted();
    spoil(store, code);
    for (const running of [home, '.']) {
      await expect(enterAdopted(store, 'scripts/vpw.ts', [], running, never)).rejects.toThrow(
        message,
      );
    }
  });
});

describe('handing over', () => {
  it("runs the extract's script from the same folder, and gives its exit status", async () => {
    const { store, home } = adopted();
    const said = join(store, 'said.json');
    expect(await handOver(home, 'scripts/vpw.ts', [said, '--flag', 'x y'])).toBe(7);
    const { default: text } = await import(said, { with: { type: 'json' } });
    expect(text).toEqual([
      expect.stringContaining(`${extractOf(store, home.slice(-40))}/scripts/vpw.ts`),
      process.cwd(),
      ['--flag', 'x y'],
    ]);
  });

  it("uses the extract's own Node once it has one, passes SIGTERM on, and outlives Ctrl-C", async () => {
    const home = mkdtempSync(join(tmpdir(), 'enter-home-'));
    mkdirSync(join(home, 'node_modules/.bin'), { recursive: true });
    writeFileSync(join(home, 'node_modules/.bin/node'), '');
    const killed: unknown[] = [];
    const child = Object.assign(new EventEmitter(), {
      kill: (signal: string) => killed.push(signal),
    });
    const proc = new EventEmitter();
    const commands: string[] = [];
    const ended = handOver(home, 'x.ts', [], proc, (command) => {
      commands.push(command);
      return child;
    });
    proc.emit('SIGINT');
    proc.emit('SIGTERM');
    child.emit('exit', null);
    expect(await ended).toBe(1);
    expect(commands).toEqual([join(home, 'node_modules/.bin/node')]);
    expect(killed).toEqual(['SIGTERM']);
    expect([proc.listenerCount('SIGINT'), proc.listenerCount('SIGTERM')]).toEqual([0, 0]);
  });

  it('fails when the code cannot be started', async () => {
    const child = Object.assign(new EventEmitter(), { kill: () => true });
    const ended = handOver('/nowhere', 'x.ts', [], new EventEmitter(), () => child);
    child.emit('error', new Error('TEST ENOENT'));
    await expect(ended).rejects.toThrow('TEST ENOENT');
  });
});

describe('the private preview', () => {
  function preview(
    argv: string[],
    entered: () => Promise<{ code: string; home: string } | number>,
  ) {
    const printed: string[] = [];
    const calls: unknown[] = [];
    const proc: { exitCode?: number } = {};
    const done = previewAdopted(argv, '/folder', {
      print: (line) => printed.push(line),
      enter: (...given) => {
        calls.push(given);
        return entered();
      },
      run: async (...given) => void calls.push(given),
      proc,
    });
    return done.then(() => ({ printed, calls, proc }));
  }

  it('runs from the adopted code', async () => {
    const { calls } = await preview(['store', '--port', '0'], async () => ({
      code: ADOPTED,
      home: '/home',
    }));
    expect(calls).toEqual([
      ['/folder/store', 'scripts/preview-private.ts', ['store', '--port', '0']],
      [['/folder/store', '--port', '0'], '/home'],
    ]);
  });

  it('ends with the status of the code it handed over to', async () => {
    const { calls, proc } = await preview(['store'], async () => 4);
    expect([calls.length, proc.exitCode]).toEqual([1, 4]);
  });

  it('shows nothing when no version can be used', async () => {
    const { calls, printed, proc } = await preview(['store'], () =>
      Promise.reject(new Error('TEST none')),
    );
    expect([calls.length, printed, proc.exitCode]).toEqual([1, ['TEST none'], 1]);
  });

  it('prints its usage for anything else', async () => {
    const { calls, printed, proc } = await preview([], never as never);
    expect([calls, printed, proc.exitCode]).toEqual([[], [USAGE], 2]);
  });
});
