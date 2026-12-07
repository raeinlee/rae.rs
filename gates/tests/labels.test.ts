import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { changedPaths, labelGate, labelProblems, OWNER_CONTROLLED } from '../scripts/labels.ts';
import { gitRepo } from './git-repo.ts';

describe('labelProblems', () => {
  it('passes a PR with no label, whatever it changes', () => {
    expect(labelProblems([], ['gates/run.mjs', 'src/lib/a.ts'])).toEqual([]);
  });

  it('ignores labels that are not one of the three', () => {
    expect(labelProblems(['documentation'], ['gates/run.mjs'])).toEqual([]);
  });

  it('fails a PR that carries two of the three labels', () => {
    const problems = labelProblems(['gate-change', 'spec-change'], ['docs/adr/0013-x.md']);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('at most one');
  });

  it('fails a PR that carries all three labels', () => {
    expect(
      labelProblems(['gate-change', 'spec-change', 'snapshot-update'], []).length,
    ).toBeGreaterThan(0);
  });

  it.each([
    'features/home.feature',
    'features/sub/x.feature',
    'docs/whitepaper.md',
    'docs/requirements.yml',
    'docs/plan.md',
    'docs/adr/0013-ratchet.md',
  ])('spec-change allows %s', (path) => {
    expect(labelProblems(['spec-change'], [path])).toEqual([]);
  });

  it.each([
    'gates/thresholds.json',
    'src/lib/a.ts',
    'docs/batches.md',
    'docs/whitepaper.md.bak',
    'package.json',
    'CLAUDE.md',
    'featuresx/a.feature',
    'SETUP.md',
  ])('spec-change refuses %s', (path) => {
    const problems = labelProblems(['spec-change'], [path]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(path);
  });

  it.each([
    'gates/thresholds.json',
    'gates/scripts/ratchet.ts',
    '.github/workflows/gauntlet.yml',
    'CODEOWNERS',
    'CLAUDE.md',
    '.claude/settings.json',
    'docs/adr/0013-ratchet.md',
    'package.json',
    'pnpm-lock.yaml',
    // The pre-commit hook and what a harness change needs with it (ADR-0057).
    'lefthook.yml',
    'pnpm-workspace.yaml',
    '.gitignore',
    'features/harness/pre-commit-hook.feature',
    'tests/bdd/steps/stop-hook.steps.ts',
    'docs/whitepaper.md',
    'docs/plan.md',
    // The owner-controlled parts of publication (D-24).
    'signer/sign.ts',
    'ops/ledger-repo/verify.yml',
  ])('gate-change allows %s', (path) => {
    expect(labelProblems(['gate-change'], [path])).toEqual([]);
  });

  it.each([
    'src/lib/a.ts',
    'features/home.feature',
    'features/site/home.feature',
    'features/harnessx/a.feature',
    'tests/bdd/steps/home.steps.ts',
    'docs/requirements.yml',
    'sub/lefthook.yml',
    'tests/unit/a.test.ts',
    'sub/package.json',
    'gatesx/a.ts',
    'signerx/a.ts',
    'ops/other/a.yml',
    // The pin belongs to no label's scope (ADR-0077).
    'chain.pin.json',
  ])('gate-change refuses %s', (path) => {
    expect(labelProblems(['gate-change'], [path])).toHaveLength(1);
  });

  it.each([
    'tests/golden/__snapshots__/a.txt',
    'tests/e2e/visual.spec.ts-snapshots/home-chromium-linux.png',
    'src/lib/ascii/grid.ts',
    'src/components/Hero.astro',
    'package.json',
  ])('snapshot-update allows %s', (path) => {
    expect(labelProblems(['snapshot-update'], [path])).toEqual([]);
  });

  it.each(OWNER_CONTROLLED.map((p) => (p.endsWith('/') ? `${p}x.txt` : p)))(
    'snapshot-update refuses the owner-controlled %s',
    (path) => {
      expect(labelProblems(['snapshot-update'], [path])).toHaveLength(1);
    },
  );

  it.each(['signer/sign.ts', 'ops/ledger-repo/verify.yml', 'chain.pin.json'])(
    'treats %s as owner-controlled (D-24)',
    (path) => {
      expect(labelProblems(['snapshot-update'], [path])).toHaveLength(1);
    },
  );

  it('no longer lists a ledger in this repository (ADR-0077)', () => {
    expect(OWNER_CONTROLLED.filter((p) => p.startsWith('ledger/'))).toEqual([]);
  });

  it('names every refused file, one problem each', () => {
    const problems = labelProblems(['spec-change'], ['docs/plan.md', 'src/a.ts', 'gates/b.ts']);
    expect(problems).toHaveLength(2);
  });
});

describe('changedPaths', () => {
  it('counts both sides of a rename', () => {
    const root = gitRepo({ 'gates/a.ts': 'a\n'.repeat(20), 'src/b.ts': 'b' });
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'base'], {
      cwd: root,
    });
    execFileSync('git', ['mv', 'gates/a.ts', 'src/a.ts'], { cwd: root });
    const base = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
    expect(changedPaths(root, base)?.sort()).toEqual(['gates/a.ts', 'src/a.ts']);
  });

  it('returns null when the base does not exist', () => {
    const root = gitRepo({ 'a.txt': 'a' });
    expect(changedPaths(root, 'f'.repeat(40))).toBeNull();
  });
});

/** A PR over a base with `onBase` files that makes `change`; a null text deletes the file. */
function prRepo(
  labels: string[],
  change: Record<string, string | null>,
  onBase: Record<string, string> = {},
) {
  const root = gitRepo({ 'docs/plan.md': 'plan\n', 'src/a.ts': 'a\n', ...onBase });
  const run = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
      cwd: root,
      encoding: 'utf8',
    }).trim();
  run('commit', '-qm', 'base');
  const base = run('rev-parse', 'HEAD');
  for (const [path, text] of Object.entries(change)) {
    if (text === null) run('rm', '-q', path);
    else writeFileSync(join(root, path), text);
  }
  run('add', '-A');
  run('commit', '-qm', 'change');
  const event = join(root, '.event.json');
  writeFileSync(
    event,
    JSON.stringify({
      pull_request: { labels: labels.map((name) => ({ name })), body: '', base: { sha: base } },
    }),
  );
  const out: string[] = [];
  const resultFile = join(root, '.result.json');
  const code = labelGate({
    root,
    env: { GITHUB_EVENT_PATH: event },
    resultFile,
    write: (t) => out.push(t),
  });
  return { code, out: out.join(''), result: JSON.parse(readFileSync(resultFile, 'utf8')) };
}

describe('labelGate', () => {
  it('passes a spec-change PR that only changes the plan', () => {
    const { code, result } = prRepo(['spec-change'], { 'docs/plan.md': 'new plan\n' });
    expect(code).toBe(0);
    expect(result.problems).toEqual([]);
  });

  it('fails a spec-change PR that changes code, and says why', () => {
    const { code, out, result } = prRepo(['spec-change'], { 'src/a.ts': 'b\n' });
    expect(code).toBe(1);
    expect(out).toContain('src/a.ts');
    expect(result.problems).toHaveLength(1);
  });

  const PIN = { 'chain.pin.json': '{"pin":1}\n' };

  it.each([[[]], [['gate-change']], [['spec-change']], [['snapshot-update']]])(
    'refuses a change to chain.pin.json once it is on master, with labels %j (ADR-0077)',
    (labels) => {
      const { code, out, result } = prRepo(labels, { 'chain.pin.json': '{"pin":2}\n' }, PIN);
      expect(code).toBe(1);
      expect(out).toContain('chain.pin.json');
      expect(result.problems).toContain(
        'chain.pin.json: it is on master, and no PR may change, rename or delete it (ADR-0077).',
      );
    },
  );

  it('refuses deleting or renaming chain.pin.json once it is on master', () => {
    expect(prRepo([], { 'chain.pin.json': null }, PIN).code).toBe(1);
    const renamed = prRepo([], { 'chain.pin.json': null, 'pin.json': '{"pin":1}\n' }, PIN);
    expect(renamed.code).toBe(1);
  });

  it('allows creating chain.pin.json in an unlabelled PR, and changing what is around it', () => {
    expect(prRepo([], { 'chain.pin.json': '{"pin":1}\n' }).code).toBe(0);
    expect(prRepo([], { 'src/a.ts': 'b\n' }, PIN).code).toBe(0);
  });

  it('passes outside a pull request, where there are no labels', () => {
    const root = gitRepo({ 'a.txt': 'a' });
    expect(labelGate({ root, env: {}, resultFile: undefined, write: () => {} })).toBe(0);
  });
});
