// The fixture chain of a preview build, and the published documents every build serves (whitepaper
// §4.3, §4.4.8, R-CRY-03, R-CRY-09, R-CRY-17, ADR-0135). The TypeScript verifier judges what is
// written. Every folder is a temporary one with the repository's mock tree, sample site and TEST key.

import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { OrdinaryHeader } from '../../../src/lib/chain/header.ts';
import { verifyChain, verifyWebsite } from '../../../src/lib/chain/verify.ts';
import { buildContent } from '../../../src/lib/content/build.ts';
import { buildChain, CHAIN_ROOT, publish } from '../../../src/lib/content/chain.ts';
import { DOCUMENTS_ROOT, MOCK_TREE } from '../../../src/lib/content/collections.ts';

const TEST_CHAIN = 'tests/fixtures/chain';
const SAMPLE_SITE = 'tests/fixtures/sample-site';
const production = { SITE_ENV: 'production', CONTENT_ROOT: SAMPLE_SITE };
const key = JSON.parse(readFileSync(`${TEST_CHAIN}/test-key.json`, 'utf8')) as {
  seed: string;
  publicKey: string;
};

function project(): string {
  const cwd = mkdtempSync(join(tmpdir(), 'build-chain-'));
  for (const path of [MOCK_TREE, SAMPLE_SITE, TEST_CHAIN]) {
    cpSync(path, join(cwd, path), { recursive: true });
  }
  return cwd;
}

/** Makes the project a repository with one commit, dated `time`. Returns the commit. */
function commit(cwd: string, time: number): string {
  const git = (...args: string[]) =>
    execFileSync('git', ['--git-dir', join(cwd, '.git'), '--work-tree', cwd, ...args], {
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH,
        GIT_AUTHOR_DATE: '1700000000 +0000',
        GIT_COMMITTER_DATE: `${time} +0000`,
      },
    }).trim();
  git('init', '-q');
  const name = ['-c', 'user.name=TEST', '-c', 'user.email=test@example.invalid'];
  git(...name, 'commit', '-q', '--allow-empty', '--no-gpg-sign', '-m', 'TEST');
  return git('rev-parse', 'HEAD');
}

/** Every file under a folder, by its path in it. */
function filesIn(dir: string): Map<string, Uint8Array> {
  const files = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
  return new Map(files.map((file) => [relative(dir, file), new Uint8Array(readFileSync(file))]));
}

/** Builds the data as `pnpm build` does, and returns what the site would serve. */
function build(cwd: string, env: Record<string, string> = {}): Map<string, Uint8Array> {
  buildContent(env, cwd, { has: () => false } as never);
  buildChain(env, cwd);
  const dist = mkdtempSync(join(tmpdir(), 'dist-'));
  publish(dist, cwd);
  return filesIn(dist);
}

const at = (files: Map<string, Uint8Array>, path: string) => files.get(path) ?? new Uint8Array();

function verified(files: Map<string, Uint8Array>) {
  const chain = verifyChain([at(files, 'chain/0.json'), at(files, 'chain/1.json')]);
  if (!chain.valid) throw new Error(`${chain.step}: ${chain.reason}`);
  const website = verifyWebsite(chain.value, at(files, 'manifest.json'), files);
  if (!website.valid) throw new Error(`${website.step}: ${website.reason}`);
  return { chain: chain.value, tip: chain.value.blocks[1]?.header as OrdinaryHeader, ...website };
}

describe('a preview build', () => {
  const cwd = project();
  const code = commit(cwd, 1_790_000_000);
  const files = build(cwd);

  it('serves a website the verifier accepts, on a chain under the TEST key', () => {
    const { chain, value } = verified(files);
    expect(chain.key).toBe(key.publicKey);
    expect(chain.blocks[0]?.header).toMatchObject({ msg: expect.stringMatching(/^TEST /) });
    expect(value.documents.map(({ path }) => path)).toEqual([
      ...filesIn(join(cwd, DOCUMENTS_ROOT)).keys(),
    ]);
  });

  it('serves every document, the manifest and the chain, and nothing else', () => {
    expect([...files.keys()].sort()).toEqual(
      [
        ...filesIn(join(cwd, DOCUMENTS_ROOT)).keys(),
        ...['chain.json', 'chain/0.json', 'chain/1.json', 'manifest.json'],
      ].sort(),
    );
    for (const path of ['site.json', 'posts/one-character.md', 'log/2026-02-mock-talk.json']) {
      expect(files.has(path), path).toBe(true);
    }
  });

  it('takes block 1 from the commit: its hash, and the time it was committed', () => {
    expect(verified(files).tip).toMatchObject({ code, time: 1_790_000_000 });
    expect(JSON.parse(new TextDecoder().decode(files.get('chain.json')))).toMatchObject({
      asOf: 1_790_000_000,
    });
  });

  it('never uses the clock: the same commit gives the same bytes', () => {
    vi.useFakeTimers({ now: 2_000_000_000_000 });
    try {
      expect(build(cwd)).toEqual(files);
    } finally {
      vi.useRealTimers();
    }
  });

  it("isn't misled by git's environment, which a hook sets for another repository", () => {
    vi.stubEnv('GIT_DIR', join(tmpdir(), 'no-such-repository'));
    try {
      expect(verified(build(cwd)).tip.code).toBe(code);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('a preview build in a copy without git history', () => {
  it("names no commit, takes genesis's time, and is as reproducible", () => {
    const files = build(project());
    const { chain, tip } = verified(files);
    expect(tip).toMatchObject({ code: '0'.repeat(40), time: chain.blocks[0]?.header.time });
    expect(build(project())).toEqual(files);
  });
});

it('stops when the repository is there but its commit cannot be read', () => {
  const cwd = project();
  writeFileSync(join(cwd, '.git'), 'gitdir: nowhere\n');
  expect(() => build(cwd)).toThrow(/^The commit being built could not be read from git: /);
});

describe('before the ledger exists (M5)', () => {
  it.each([
    ['production', production],
    ['private', { SITE_ENV: 'private', CONTENT_ROOT: SAMPLE_SITE }],
  ])('a %s build serves its documents, and no manifest or chain', (_, env) => {
    const cwd = project();
    build(cwd);
    expect(existsSync(join(cwd, CHAIN_ROOT))).toBe(true);
    const files = build(cwd, env);
    expect(files).toEqual(filesIn(join(cwd, DOCUMENTS_ROOT)));
    expect(files.has('site.json')).toBe(true);
    expect(existsSync(join(cwd, CHAIN_ROOT))).toBe(false);
    const all = [...files.values()].map((bytes) => new TextDecoder().decode(bytes)).join('\n');
    expect(all).not.toContain(key.publicKey);
    expect(all).not.toContain(key.seed);
  });

  it('never opens the TEST key: a production build works without it', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'no-test-key-'));
    cpSync(SAMPLE_SITE, join(cwd, SAMPLE_SITE), { recursive: true });
    expect(build(cwd, production).has('site.json')).toBe(true);
  });
});
