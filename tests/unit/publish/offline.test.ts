// The steps that open the store run with the network denied (whitepaper §2.5, §4.7, ADR-0145):
// preparing in a process of its own, and the rehearsal's build. TEST fixtures only.

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  assembleOffline,
  prepareOffline,
  referenceVerify,
  rehearseOffline,
} from '../../../scripts/publish/offline.ts';
import { answer, step } from '../../../scripts/publish/prepare-step.ts';
import type { Block } from '../../../src/lib/chain/verify.ts';
import { ADOPTED, testStore } from '../../fixtures/publication.ts';

const TIP = { hash: '1'.repeat(64), header: { height: 0 } } as Block;
const denied = (flags: string[]) =>
  flags.includes('--permission') && !flags.includes('--allow-net');

describe('preparing', () => {
  it('runs without the network, may write only the journal, and returns the candidate', () => {
    const { store } = testStore();
    const calls: { flags: string[]; input: string }[] = [];
    const candidate = prepareOffline(store, ADOPTED, TIP, (_, flags, { input }) => {
      calls.push({ flags, input });
      return { status: 0, stdout: '{"height":1}', stderr: '' };
    });
    expect(candidate).toEqual({ height: 1 });
    const [{ flags, input } = { flags: [], input: '' }] = calls;
    expect(denied(flags)).toBe(true);
    const journal = realpathSync(join(store, 'journal'));
    expect(flags.filter((flag) => flag.startsWith('--allow-fs-write'))).toEqual([
      `--allow-fs-write=${journal}`,
    ]);
    expect(JSON.parse(input)).toEqual({ store: realpathSync(store), code: ADOPTED, tip: TIP });
  });

  it('returns nothing for the no-op, and the reason when it was refused', () => {
    const { store } = testStore();
    const answer = (status: number, stdout: string, stderr: string) => () => ({
      status,
      stdout,
      stderr,
    });
    expect(prepareOffline(store, ADOPTED, TIP, answer(0, 'null', ''))).toBeUndefined();
    expect(() =>
      prepareOffline(store, ADOPTED, TIP, answer(1, '', 'content/x is wrong\n')),
    ).toThrow(new Error('content/x is wrong'));
  });

  it('answers with the candidate, null, or the reason alone', () => {
    const { store } = testStore();
    mkdirSync(join(store, 'journal'));
    const asked = JSON.stringify({ store, code: ADOPTED, tip: TIP });
    const { status, out } = step(asked);
    expect(status).toBe(0);
    const { root } = JSON.parse(out);
    const same = { hash: '2'.repeat(64), header: { height: 1, root, code: ADOPTED } };
    expect(step(JSON.stringify({ store, code: ADOPTED, tip: same }))).toEqual({
      status: 0,
      out: 'null',
    });
    writeFileSync(join(store, 'content/notes.txt'), 'x');
    expect(step(asked)).toEqual({
      status: 1,
      out: 'content/notes.txt is not a path of the publishable tree',
    });
  });
});

describe("the preparing process's answer", () => {
  it.each([
    ['a candidate', false, 0, [expect.stringContaining('"height":1')], []],
    ['a refusal', true, 1, [], [expect.stringContaining('content/site.yml is missing')]],
  ])('puts %s on its own stream', (_, broken, exitCode, out, err) => {
    const { store } = testStore();
    if (broken) rmSync(join(store, 'content/site.yml'));
    const said = { out: [] as string[], err: [] as string[] };
    const proc = {
      stdout: { write: (text: string) => said.out.push(text) },
      stderr: { write: (text: string) => said.err.push(text) },
      exitCode: undefined,
    };
    answer(JSON.stringify({ store, code: ADOPTED, tip: TIP }), proc);
    expect([proc.exitCode, said.out, said.err]).toEqual([exitCode, out, err]);
  });
});

describe('the rehearsal', () => {
  function place() {
    const cwd = mkdtempSync(join(tmpdir(), 'rehearse-'));
    const store = mkdtempSync(join(tmpdir(), 'rehearse-place-'));
    mkdirSync(join(cwd, 'dist'));
    writeFileSync(join(cwd, 'dist/stale.html'), 'an earlier build');
    return { cwd, store };
  }

  it('builds for production without the network, and keeps the site in the journal', () => {
    const { cwd, store } = place();
    let env: Record<string, string | undefined> = {};
    const status = rehearseOffline(cwd, store, (_, flags, options) => {
      expect(denied(flags)).toBe(true);
      expect(existsSync(join(cwd, 'dist'))).toBe(false);
      env = options.env;
      mkdirSync(join(cwd, 'dist'));
      writeFileSync(join(cwd, 'dist/index.html'), 'TEST');
      return { status: 0 };
    });
    expect(status).toBe(0);
    expect(env).toMatchObject({
      SITE_ENV: 'production',
      CONTENT_ROOT: join(store, 'content'),
      LEDGER_ROOT: join(store, 'ledger'),
    });
    expect(readdirSync(join(store, 'rehearsal'))).toEqual(['index.html']);
    expect(readFileSync(join(store, 'rehearsal/index.html'), 'utf8')).toBe('TEST');
  });

  it('keeps nothing when the build fails', () => {
    const { cwd, store } = place();
    expect(rehearseOffline(cwd, store, () => ({ status: null }))).toBe(1);
    expect(existsSync(join(store, 'rehearsal'))).toBe(false);
  });

  it('is built again for the assembly, beside the rehearsal', () => {
    const { cwd, store } = place();
    mkdirSync(join(store, 'rehearsal'));
    const status = assembleOffline(cwd, store, (_, flags) => {
      expect(denied(flags)).toBe(true);
      mkdirSync(join(cwd, 'dist'));
      return { status: 0 };
    });
    expect(status).toBe(0);
    expect(readdirSync(store).sort()).toEqual(['rehearsal', 'site']);
  });
});

describe('the reference verifier', () => {
  const said =
    (status: number | null, stdout = '') =>
    () => ({ status, stdout, stderr: '' });

  it.each([
    ['without a pin', false],
    ['with the pin, once there is one', true],
  ])('judges the site %s', (_, pinned) => {
    const cwd = mkdtempSync(join(tmpdir(), 'reference-'));
    const pin = join(cwd, 'chain.pin.json');
    if (pinned) writeFileSync(pin, '{}');
    const tool = join(cwd, 'tools/reference-verifier');
    referenceVerify(cwd, '/site', (command, args) => {
      expect(command).toBe(join(tool, '.venv/bin/python'));
      const expected = ['-I', join(tool, 'verify.py'), 'website', '/site'];
      expect(args).toEqual(pinned ? [...expected, '--pin', pin] : expected);
      return said(0)();
    });
  });

  it('accepts nothing when it refuses, could not check, or is not installed', () => {
    expect(() => referenceVerify('.', '/site', said(3, 'INVALID'))).toThrow('INVALID');
    expect(() => referenceVerify('.', '/site', said(2, 'COULD NOT CHECK'))).toThrow('COULD NOT');
    expect(() => referenceVerify('.', '/site', said(null))).toThrow('README.md');
  });
});
