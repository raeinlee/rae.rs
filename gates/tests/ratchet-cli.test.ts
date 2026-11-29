// G-RATCHET's two scripts, started the way its manifest starts them: directly by Node, reading
// $GATE_RESULT. Each runs in an empty directory, which is not a git repository.

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { addToResult, baseCommit, labelGate } from '../scripts/labels.ts';
import { gitRepo } from './git-repo.ts';

const ROOT = join(import.meta.dirname, '..', '..');

function cli(script: string, env: Record<string, string> = {}, args: string[] = []) {
  const cwd = mkdtempSync(join(tmpdir(), 'gate-cli-'));
  const result = join(cwd, 'result.json');
  const out = spawnSync(process.execPath, [join(ROOT, 'gates/scripts', script), ...args], {
    cwd,
    env: { ...process.env, GATE_RESULT: result, GITHUB_EVENT_PATH: '', ...env },
    encoding: 'utf8',
  });
  return { status: out.status, stdout: out.stdout, result };
}

describe('the G-RATCHET scripts, run directly', () => {
  it('ratchet.ts fails with no master to compare with, and writes its result', () => {
    const run = cli('ratchet.ts', { GH_TOKEN: 'invalid', GH_REPO: 'invalid/invalid' });
    expect(run.status).toBe(1);
    expect(run.stdout).toContain('ratchet: FAIL.');
    expect(JSON.parse(readFileSync(run.result, 'utf8')).problems.length).toBeGreaterThan(0);
  });

  it('ratchet.ts thresholds fails with no master to compare with', () => {
    const run = cli('ratchet.ts', {}, ['thresholds']);
    expect(run.status).toBe(1);
    expect(run.stdout).toContain('ratchet (thresholds): FAIL.');
  });

  it('ratchet.ts exits 2 on an unknown part', () => {
    const run = cli('ratchet.ts', {}, ['everything']);
    expect(run.status).toBe(2);
    expect(run.stdout).toContain('usage: node gates/scripts/ratchet.ts [thresholds|scores]');
  });

  it('labels.ts passes outside a pull request, and writes its result', () => {
    const run = cli('labels.ts');
    expect(run.status).toBe(0);
    expect(run.stdout).toContain('labels: PASS. no scoped label.');
    expect(existsSync(run.result)).toBe(true);
  });
});

const git = (root: string, ...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
    cwd: root,
    encoding: 'utf8',
  }).trim();

describe('baseCommit', () => {
  it('uses the PR base when there is one', () => {
    expect(baseCommit('.', 'abc')).toBe('abc');
  });

  it('falls back to where the branch left master', () => {
    const root = gitRepo({ 'a.txt': 'a' });
    git(root, 'commit', '-qm', 'base');
    git(root, 'branch', '-M', 'master');
    const sha = git(root, 'rev-parse', 'HEAD');
    git(root, 'checkout', '-qb', 'work');
    writeFileSync(join(root, 'a.txt'), 'b');
    git(root, 'commit', '-qam', 'work');
    expect(baseCommit(root, null)).toBe(sha);
  });

  it('is null with no PR base and no master', () => {
    expect(baseCommit(gitRepo({ 'a.txt': 'a' }), null)).toBeNull();
  });
});

describe('addToResult', () => {
  it("adds to an earlier step's result instead of replacing it", () => {
    const file = join(mkdtempSync(join(tmpdir(), 'res-')), 'r.json');
    writeFileSync(
      file,
      JSON.stringify({ value: 'ratchet ok', problems: ['a'], metrics: { x: 1 } }),
    );
    addToResult(file, 'labels ok', ['b'], { labels: [] });
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({
      value: 'ratchet ok; labels ok',
      problems: ['a', 'b'],
      metrics: { x: 1 },
      labels: [],
    });
  });
});

describe('labelGate with no base', () => {
  it('fails a labelled PR when there is nothing to compare with', () => {
    const root = gitRepo({ 'a.txt': 'a' });
    const event = join(root, '.event.json');
    writeFileSync(event, JSON.stringify({ pull_request: { labels: [{ name: 'gate-change' }] } }));
    const out: string[] = [];
    const code = labelGate({
      root,
      env: { GITHUB_EVENT_PATH: event },
      resultFile: undefined,
      write: (t) => out.push(t),
    });
    expect(code).toBe(1);
    expect(out.join('')).toContain('no base to compare with');
  });
});
