// Clean extracts of code in a store's workspace (whitepaper §2.5, §4.6.4, R-PUB-06, ADR-0154). The
// public repository is a local one with TEST files; nothing is installed.

import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NotEligible } from '../../../scripts/publish/eligibility.ts';
import {
  extractOf,
  installDependencies,
  makeExtract,
  type Source,
  unusable,
} from '../../../scripts/publish/extract.ts';
import { codeRepository, commitAll, git } from '../../fixtures/publication.ts';

const FILES = { '.gitignore': 'node_modules/\ndist/\n', 'site.txt': 'TEST one\n' };

/** A store without an extract yet, and a code repository. Installing leaves a file behind. */
function setup() {
  const { remote, code } = codeRepository(FILES);
  const store = mkdtempSync(join(tmpdir(), 'extract-store-'));
  const installed: string[] = [];
  const source: Source = {
    remote,
    install: (place) => {
      installed.push(place);
      mkdirSync(join(place, 'node_modules'));
      writeFileSync(join(place, 'node_modules/TEST'), 'installed');
    },
  };
  return { remote, code, store, source, installed, place: extractOf(store, code) };
}

describe('a clean extract', () => {
  it('holds the commit asked for, not the newest, with its dependencies', () => {
    const { remote, code, store, source, installed, place } = setup();
    writeFileSync(join(remote, 'site.txt'), 'TEST two\n');
    commitAll(remote);
    expect(unusable(place, code)).toBe('is missing');
    expect(makeExtract(store, code, source)).toBe(place);
    expect(place).toBe(join(store, 'workspace', code));
    expect(readFileSync(join(place, 'site.txt'), 'utf8')).toBe('TEST one\n');
    expect(installed).toEqual([place]);
    expect(unusable(place, code)).toBeUndefined();
  });

  it('is used again as it is, without installing anything', () => {
    const { code, store, source, installed, place } = setup();
    makeExtract(store, code, source);
    mkdirSync(join(place, 'dist'));
    writeFileSync(join(place, 'dist/index.html'), 'a build');
    makeExtract(store, code, source);
    expect(installed).toHaveLength(1);
    expect(existsSync(join(place, 'dist/index.html'))).toBe(true);
  });
});

describe('a commit that master does not reach', () => {
  it('is refused, and leaves no extract', () => {
    const { remote, store, source, installed } = setup();
    git(remote, 'switch', '--quiet', '--create', 'side');
    const side = commitAll(remote, 'TEST side');
    expect(() => makeExtract(store, side, source)).toThrow(NotEligible);
    expect(() => makeExtract(store, 'd'.repeat(40), source)).toThrow(NotEligible);
    expect(installed).toEqual([]);
    expect(existsSync(extractOf(store, side))).toBe(false);
  });

  it('is refused even when its extract was made before', () => {
    const { remote, code, store, source } = setup();
    makeExtract(store, code, source);
    git(remote, 'commit', '--quiet', '--amend', '--message', 'TEST rewritten');
    expect(() => makeExtract(store, code, source)).toThrow(NotEligible);
  });
});

describe('an extract that is not whole', () => {
  it('is never taken for a finished one when installing stopped, and is made again', () => {
    const { code, store, source, place } = setup();
    const failing = {
      ...source,
      install: () => {
        throw new Error('TEST install failed');
      },
    };
    expect(() => makeExtract(store, code, failing)).toThrow('TEST install failed');
    expect(unusable(place, code)).toBe('was not finished');
    makeExtract(store, code, source);
    expect(unusable(place, code)).toBeUndefined();
  });

  it.each<[string, string, (place: string, remote: string) => void]>([
    ['a file was changed', 'was changed', (place) => appendFileSync(join(place, 'site.txt'), 'x')],
    ['a file was added', 'was changed', (place) => writeFileSync(join(place, 'new.txt'), 'x')],
    ['a file is gone', 'was changed', (place) => rmSync(join(place, 'site.txt'))],
    [
      'it holds another commit',
      'holds another commit',
      (place) => {
        commitAll(place);
      },
    ],
    [
      'it is a link',
      'is not a folder',
      (place) => {
        renameSync(place, `${place}.moved`);
        symlinkSync(`${place}.moved`, place);
      },
    ],
    ['git cannot read it', 'could not be read', (place) => rmSync(join(place, '.git/HEAD'))],
  ])('is refused when %s, and made again by adopting', (_, reason, spoil) => {
    const { remote, code, store, source, place } = setup();
    makeExtract(store, code, source);
    spoil(place, remote);
    expect(unusable(place, code)).toContain(reason);
    makeExtract(store, code, source);
    expect(unusable(place, code)).toBeUndefined();
  });

  it('is not finished when what it holds is not the commit after installing', () => {
    const { code, store, source, place } = setup();
    const changing = {
      ...source,
      install: (at: string) => writeFileSync(join(at, 'site.txt'), 'TEST changed by installing'),
    };
    expect(() => makeExtract(store, code, changing)).toThrow(/was changed/);
    expect(unusable(place, code)).toBe('was not finished');
  });

  it('says so when the repository cannot be read', () => {
    const { code, store, source } = setup();
    const absent = { ...source, remote: join(store, 'absent') };
    expect(() => makeExtract(store, code, absent)).toThrow(/could not be read/);
  });
});

describe('installing', () => {
  it('follows the lockfiles and runs no install script', () => {
    const calls: [string, string[], string][] = [];
    installDependencies('/place', (command, args, { cwd }) => {
      calls.push([command, args, cwd]);
      return { status: 0 };
    });
    const tool = '/place/tools/reference-verifier';
    expect(calls).toEqual([
      ['pnpm', ['install', '--frozen-lockfile', '--ignore-scripts'], '/place'],
      ['python3.13', ['-m', 'venv', '--clear', '.venv'], tool],
      [
        `${tool}/.venv/bin/python`,
        [
          ...['-I', '-m', 'pip', '--isolated', '--disable-pip-version-check', 'install'],
          ...['--require-hashes', '--only-binary', ':all:', '-r', 'requirements.txt'],
        ],
        tool,
      ],
    ]);
  });

  it.each([1, null])('stops at the first step that fails (%s), and names it', (status) => {
    let calls = 0;
    const fail = () => {
      calls += 1;
      return { status };
    };
    expect(() => installDependencies('/place', fail)).toThrow(/pnpm install.*failed/);
    expect(calls).toBe(1);
  });
});
