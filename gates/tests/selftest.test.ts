import { execFileSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  judgePatch,
  parsePatchName,
  planProblems,
  pnpmInstall,
  type SelftestIo,
  selftestGate,
  skipReason,
} from '../scripts/selftest.ts';
import { gitRepo } from './git-repo.ts';

describe('parsePatchName', () => {
  it('reads the one gate that must catch a patch, and what the patch does', () => {
    expect(parsePatchName('G-LINT--skipped-test.patch')).toEqual({
      file: 'G-LINT--skipped-test.patch',
      gates: ['G-LINT'],
      what: 'skipped-test',
    });
  });

  it('reads every gate joined with "+" (ADR-0002 §4)', () => {
    expect(parsePatchName('G-GOLD+G-REPRO--random-fingerprint.patch')?.gates).toEqual([
      'G-GOLD',
      'G-REPRO',
    ]);
  });

  it.each([
    'G-LINT.patch',
    'G-LINT--.patch',
    'g-lint--skipped-test.patch',
    'G-LINT--skipped test.patch',
    'G-LINT--skipped-test.diff',
    'G-LINT+--x.patch',
    'G-LINT+G-LINT--twice.patch',
    'README.md',
  ])('rejects %s', (name) => {
    expect(parsePatchName(name)).toBeNull();
  });
});

describe('planProblems', () => {
  const gates = [{ id: 'G-A' }, { id: 'G-B' }, { id: 'G-SELF' }];

  it('passes when every gate but G-SELF has a patch', () => {
    const plan = planProblems(gates, ['G-A--one.patch', 'G-B--two.patch']);
    expect(plan.problems).toEqual([]);
    expect(plan.patches.map((p) => p.file)).toEqual(['G-A--one.patch', 'G-B--two.patch']);
  });

  it('names a gate that has no patch', () => {
    const { problems } = planProblems(gates, ['G-A--one.patch']);
    expect(problems).toEqual([
      'G-B has no self-test patch in gates/selftest/, so nothing proves it can fail.',
    ]);
  });

  it('counts a patch for each gate it names', () => {
    expect(planProblems(gates, ['G-A+G-B--both.patch']).problems).toEqual([]);
  });

  it('names a patch for an unknown gate, a patch for G-SELF and a badly named file', () => {
    const { problems, patches } = planProblems(gates, [
      'G-A--one.patch',
      'G-B--two.patch',
      'G-NOPE--three.patch',
      'G-SELF--four.patch',
      'notes.txt',
    ]);
    expect(problems).toEqual([
      'G-NOPE--three.patch names G-NOPE, which has no manifest in gates/gauntlet/.',
      'G-SELF--four.patch names G-SELF: G-SELF cannot prove itself.',
      'notes.txt is not named <gates>--<what>.patch (ADR-0002 §4).',
    ]);
    expect(patches.map((p) => p.file)).toEqual(['G-A--one.patch', 'G-B--two.patch']);
  });
});

describe('skipReason', () => {
  it('runs on the nightly profile', () => {
    expect(skipReason('nightly', [])).toBeNull();
  });

  it('runs on a PR labelled gate-change', () => {
    expect(skipReason('pr', ['documentation', 'gate-change'])).toBeNull();
  });

  it.each([
    ['pr', []],
    ['pr', ['spec-change']],
    ['weekly', []],
  ])('skips on the %s profile with labels %j, and says how to run it (OD-8)', (profile, labels) => {
    expect(skipReason(profile, labels)).toBe(
      'G-SELF runs nightly and on PRs labelled gate-change (OD-8); run it now with `pnpm gauntlet:selftest`.',
    );
  });
});

describe('judgePatch', () => {
  const patch = { file: 'G-A+G-B--x.patch', gates: ['G-A', 'G-B'], what: 'x' };

  it('is caught when every named gate failed', () => {
    const outcome = judgePatch(patch, {
      'G-A': { status: 'fail', reason: null },
      'G-B': { status: 'fail', reason: 'b broke' },
    });
    expect(outcome.status).toBe('caught');
  });

  it('is missed, naming the gate, when a named gate passed', () => {
    const outcome = judgePatch(patch, {
      'G-A': { status: 'fail', reason: null },
      'G-B': { status: 'pass', reason: null },
    });
    expect(outcome).toMatchObject({
      status: 'missed',
      detail: 'G-B passed with the patch applied.',
    });
  });

  it('is broken when a named gate wrote no report, or skipped', () => {
    expect(judgePatch(patch, { 'G-A': { status: 'fail', reason: null } })).toMatchObject({
      status: 'broken',
      detail: 'G-B wrote no report.',
    });
    expect(
      judgePatch(patch, {
        'G-A': { status: 'fail', reason: null },
        'G-B': { status: 'skip', reason: 'later' },
      }),
    ).toMatchObject({
      status: 'broken',
      detail: 'G-B skipped (later), so the patch proves nothing.',
    });
  });
});

// A stand-in for gates/run.mjs in a throwaway repository: each gate named by --only fails when
// the file bad-<id> exists, and reports, as its reason, what it saw of the commit and environment.
const FAKE_RUNNER = `
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
const only = process.argv[process.argv.indexOf('--only') + 1].split(',');
const profile = process.argv[process.argv.indexOf('--profile') + 1];
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
mkdirSync('reports/gates', { recursive: true });
for (const id of only) {
  const reason = JSON.stringify({
    message: git('log', '-1', '--format=%B'),
    clean: git('status', '--porcelain') === '',
    event: process.env.GITHUB_EVENT_PATH ?? null,
    summary: process.env.GITHUB_STEP_SUMMARY ?? null,
    ci: process.env.GITHUB_ACTIONS ?? null,
    profile,
  });
  if (existsSync('no-report-' + id)) continue;
  const status = existsSync('bad-' + id) ? 'fail' : 'pass';
  writeFileSync('reports/gates/' + id + '.json', JSON.stringify({ id, status, reason }));
}
`;

const manifest = (id: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    id,
    title: id,
    order: 10,
    blocking: true,
    profiles: ['pr'],
    run: ['true'],
    ...extra,
  });

/** A patch that adds the file bad-<id>, which makes the fake runner fail that gate. */
const addsBadFile = (...ids: string[]) =>
  `Self-test patch. Must be caught by: ${ids.join(', ')}.\n\n${ids
    .map(
      (id) =>
        `diff --git a/bad-${id} b/bad-${id}\nnew file mode 100644\n--- /dev/null\n+++ b/bad-${id}\n@@ -0,0 +1 @@\n+bad\n`,
    )
    .join('')}`;

const PACKAGE_PATCH = `Self-test patch. Must be caught by: G-A.

diff --git a/package.json b/package.json
--- a/package.json
+++ b/package.json
@@ -1 +1 @@
-{"name":"x"}
+{"name":"x","dependencies":{"y":"1.0.0"}}
diff --git a/bad-G-A b/bad-G-A
new file mode 100644
--- /dev/null
+++ b/bad-G-A
@@ -0,0 +1 @@
+bad
`;

const STALE_PATCH = `Self-test patch. Must be caught by: G-C.

diff --git a/missing.txt b/missing.txt
--- a/missing.txt
+++ b/missing.txt
@@ -1 +1 @@
-old
+new
`;

type Files = Record<string, string>;

function repo(files: Files): string {
  const root = gitRepo({
    'gates/run.mjs': FAKE_RUNNER,
    'package.json': '{"name":"x"}\n',
    ...files,
  });
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root });
  git('-c', 'user.name=Owner', '-c', 'user.email=owner@example.com', 'commit', '-q', '-m', 'init');
  git('branch', '-M', 'master');
  return root;
}

interface Run {
  code: number;
  out: string;
  result: Record<string, unknown> & {
    problems: string[];
    patches: {
      file: string;
      status: string;
      detail: string;
      gates: { id: string; reason: string | null }[];
    }[];
  };
  installs: [string, boolean][];
}

async function run(
  root: string,
  options: { env?: NodeJS.ProcessEnv; platform?: string; install?: SelftestIo['install'] } = {},
): Promise<Run> {
  const resultFile = join(root, 'result.json');
  let out = '';
  const installs: [string, boolean][] = [];
  const fakeInstall: SelftestIo['install'] = (dir, lockfileChanged) => {
    installs.push([dir, lockfileChanged]);
    if (lockfileChanged) writeFileSync(join(dir, 'pnpm-lock.yaml'), 'lock\n');
  };
  const io: SelftestIo = {
    root,
    env: { GAUNTLET_PROFILE: 'nightly', ...options.env },
    resultFile,
    write: (text) => {
      out += text;
    },
    platform: options.platform ?? 'linux',
    install: options.install ?? fakeInstall,
  };
  const code = await selftestGate(io);
  return { code, out, result: JSON.parse(readFileSync(resultFile, 'utf8')), installs };
}

const worktrees = (root: string) =>
  execFileSync('git', ['worktree', 'list', '--porcelain'], { cwd: root, encoding: 'utf8' })
    .split('\n')
    .filter((line) => line.startsWith('worktree '));

describe('selftestGate', () => {
  it('passes when every patch makes its gates fail, each in its own agent-signed commit', async () => {
    const root = repo({
      'gates/gauntlet/G-A.json': manifest('G-A'),
      'gates/gauntlet/G-B.json': manifest('G-B'),
      'gates/gauntlet/G-SELF.json': manifest('G-SELF'),
      'gates/selftest/G-A--adds-bad-a.patch': addsBadFile('G-A'),
      'gates/selftest/G-A+G-B--adds-both.patch': addsBadFile('G-A', 'G-B'),
    });
    const eventPath = join(tmpdir(), 'event.json');
    writeFileSync(eventPath, '{}');
    const { code, out, result } = await run(root, {
      env: { GITHUB_EVENT_PATH: eventPath, GITHUB_STEP_SUMMARY: join(root, 'summary.md') },
    });

    expect(code).toBe(0);
    expect(result.problems).toEqual([]);
    expect(result.value).toBe('2 of 2 patches caught');
    expect(result.patches.map((p) => [p.file, p.status])).toEqual([
      ['G-A+G-B--adds-both.patch', 'caught'],
      ['G-A--adds-bad-a.patch', 'caught'],
    ]);
    const seen = JSON.parse(result.patches[1]?.gates[0]?.reason ?? '{}');
    expect(seen.message).toMatch(/^G-SELF: G-A--adds-bad-a\.patch/);
    expect(seen.message).toMatch(/^Co-Authored-By: Claude/m);
    expect(seen).toMatchObject({ clean: true, event: null, summary: null, profile: 'pr' });
    expect(out).toContain('caught  G-A--adds-bad-a.patch');
    expect(worktrees(root)).toHaveLength(1);
  });

  it('fails, naming the gate, when a gate has no patch', async () => {
    const root = repo({
      'gates/gauntlet/G-A.json': manifest('G-A'),
      'gates/gauntlet/G-B.json': manifest('G-B'),
      'gates/selftest/G-A--adds-bad-a.patch': addsBadFile('G-A'),
    });
    const { code, result } = await run(root);
    expect(code).toBe(1);
    expect(result.problems).toEqual([
      'G-B has no self-test patch in gates/selftest/, so nothing proves it can fail.',
    ]);
  });

  it('fails on a patch its gate misses and on a patch that no longer applies', async () => {
    const root = repo({
      'gates/gauntlet/G-A.json': manifest('G-A'),
      'gates/gauntlet/G-B.json': manifest('G-B'),
      'gates/gauntlet/G-C.json': manifest('G-C'),
      'gates/selftest/G-A--adds-bad-a.patch': addsBadFile('G-A'),
      'gates/selftest/G-B--adds-bad-a-only.patch': addsBadFile('G-A').replace(
        'Must be caught by: G-A',
        'Must be caught by: G-B',
      ),
      'gates/selftest/G-C--stale.patch': STALE_PATCH,
    });
    const { code, result } = await run(root);
    expect(code).toBe(1);
    expect(result.value).toBe('1 of 3 patches caught');
    expect(result.problems).toEqual([
      'G-B--adds-bad-a-only.patch: missed. G-B passed with the patch applied.',
      expect.stringMatching(/^G-C--stale\.patch: broken\. It no longer applies: .*missing\.txt/),
    ]);
    expect(worktrees(root)).toHaveLength(1);
  });

  it('installs with the patched package.json and commits the lockfile that writes', async () => {
    const root = repo({
      'gates/gauntlet/G-A.json': manifest('G-A'),
      'gates/selftest/G-A--new-dependency.patch': PACKAGE_PATCH,
    });
    const { code, result, installs } = await run(root);
    expect(code).toBe(0);
    expect(installs.map(([, changed]) => changed)).toEqual([false, true]);
    expect(JSON.parse(result.patches[0]?.gates[0]?.reason ?? '{}').clean).toBe(true);
  });

  it('reports a patch as broken, naming it, when installing its worktree fails', async () => {
    const root = repo({
      'gates/gauntlet/G-A.json': manifest('G-A'),
      'gates/selftest/G-A--new-dependency.patch': PACKAGE_PATCH,
    });
    const { code, result } = await run(root, {
      install: (_dir, lockfileChanged) => {
        if (lockfileChanged) throw new Error('pnpm could not resolve y@1.0.0');
      },
    });
    expect(code).toBe(1);
    expect(result.problems).toEqual([
      'G-A--new-dependency.patch: broken. Preparing it failed: pnpm could not resolve y@1.0.0',
    ]);
    expect(worktrees(root)).toHaveLength(1);
  });

  it('proves nothing for a gate that fails without any patch (the control run)', async () => {
    const root = repo({
      'bad-G-A': 'already bad\n',
      'gates/gauntlet/G-A.json': manifest('G-A'),
      'gates/selftest/G-A--adds-bad-a.patch': addsBadFile('G-A').replace(/bad-G-A/g, 'bad-G-A2'),
    });
    const { code, result } = await run(root);
    expect(code).toBe(1);
    expect(result.problems).toEqual([
      'G-A fails without any patch applied (control run), so its patches prove nothing.',
      'G-A--adds-bad-a.patch: broken. The control run failed for G-A.',
    ]);
  });

  it('skips a patch for a gate meant for another platform locally, and fails it in CI', async () => {
    const files = {
      'gates/gauntlet/G-A.json': manifest('G-A', { platforms: ['linux'] }),
      'gates/selftest/G-A--adds-bad-a.patch': addsBadFile('G-A'),
    };
    const local = await run(repo(files), { platform: 'darwin' });
    expect(local.code).toBe(0);
    expect(local.result.value).toBe('0 of 1 patches caught, 1 skipped (G-A--adds-bad-a.patch)');
    expect(local.result.patches[0]).toMatchObject({
      status: 'skipped',
      detail: 'G-A runs on linux only; this is darwin.',
    });

    const ci = await run(repo(files), { platform: 'darwin', env: { GITHUB_ACTIONS: 'true' } });
    expect(ci.code).toBe(1);
    expect(ci.result.problems).toEqual([
      'G-A--adds-bad-a.patch: broken. G-A runs on linux only; this is darwin, and CI must prove every patch.',
    ]);
  });

  it('proves every patch on a PR labelled gate-change (OD-8)', async () => {
    const root = repo({
      'gates/gauntlet/G-A.json': manifest('G-A'),
      'gates/selftest/G-A--adds-bad-a.patch': addsBadFile('G-A'),
    });
    const eventPath = join(root, 'event.json');
    writeFileSync(
      eventPath,
      JSON.stringify({ pull_request: { labels: [{ name: 'gate-change' }] } }),
    );
    const { code, result } = await run(root, {
      env: { GAUNTLET_PROFILE: 'pr', GITHUB_EVENT_PATH: eventPath },
    });
    expect(code).toBe(0);
    expect(result.value).toBe('1 of 1 patches caught');
    expect(worktrees(root)).toHaveLength(1);
  });

  it('reports skipped on a PR without gate-change, even one that changes gates/ (OD-8)', async () => {
    const root = repo({
      'gates/gauntlet/G-A.json': manifest('G-A'),
      'gates/selftest/G-A--adds-bad-a.patch': addsBadFile('G-A'),
    });
    writeFileSync(join(root, 'gates/gauntlet/G-B.json'), manifest('G-B'));
    const eventPath = join(root, 'event.json');
    writeFileSync(
      eventPath,
      JSON.stringify({ pull_request: { labels: [{ name: 'spec-change' }] } }),
    );
    const { code, result, installs } = await run(root, {
      env: { GAUNTLET_PROFILE: 'pr', GITHUB_EVENT_PATH: eventPath },
    });
    expect(code).toBe(0);
    expect(result.skipped).toBe(
      'G-SELF runs nightly and on PRs labelled gate-change (OD-8); run it now with `pnpm gauntlet:selftest`.',
    );
    expect(installs).toEqual([]);
    expect(worktrees(root)).toHaveLength(1);
  });

  it('shares tool downloads, copies incremental state, and says uncommitted changes are left out', async () => {
    const root = repo({
      'gates/gauntlet/G-A.json': manifest('G-A'),
      'gates/selftest/G-A--adds-bad-a.patch': addsBadFile('G-A'),
    });
    mkdirSync(join(root, '.cache/tools'), { recursive: true });
    mkdirSync(join(root, '.cache/state'), { recursive: true });
    writeFileSync(join(root, '.cache/state/stryker.json'), '{}');
    writeFileSync(join(root, 'uncommitted.txt'), 'draft\n');
    const seen: string[] = [];
    const { code, out } = await run(root, {
      install: (dir) => {
        seen.push(
          lstatSync(join(dir, '.cache/tools')).isSymbolicLink() ? 'tools linked' : 'tools missing',
        );
        seen.push(
          existsSync(join(dir, '.cache/state/stryker.json')) ? 'state copied' : 'state missing',
        );
      },
    });
    expect(code).toBe(0);
    expect(seen).toEqual(['tools linked', 'state copied', 'tools linked', 'state copied']);
    expect(out).toContain('note: uncommitted changes are not part of the worktrees.');
  });

  it('reports a patch as broken when a gate it names writes no report', async () => {
    const root = repo({
      'gates/gauntlet/G-A.json': manifest('G-A'),
      'gates/selftest/G-A--silences-a.patch': addsBadFile('G-A').replace(
        /bad-G-A/g,
        'no-report-G-A',
      ),
    });
    const { code, result } = await run(root);
    expect(code).toBe(1);
    expect(result.problems).toEqual(['G-A--silences-a.patch: broken. G-A wrote no report.']);
  });

  it('fails, naming every gate, when gates/selftest/ does not exist', async () => {
    const root = repo({ 'gates/gauntlet/G-A.json': manifest('G-A') });
    const { code, result } = await run(root);
    expect(code).toBe(1);
    expect(result.problems).toEqual([
      'G-A has no self-test patch in gates/selftest/, so nothing proves it can fail.',
    ]);
  });

  it('skips when no profile is set and there is no PR, as in a local run', async () => {
    const root = repo({ 'gates/gauntlet/G-A.json': manifest('G-A') });
    const { code, result } = await run(root, { env: { GAUNTLET_PROFILE: undefined } });
    expect(code).toBe(0);
    expect(result.skipped).toMatch(/^G-SELF runs nightly and on PRs labelled gate-change/);
  });

  it('names the patch when preparing it throws something that is not an Error', async () => {
    const root = repo({
      'gates/gauntlet/G-A.json': manifest('G-A'),
      'gates/selftest/G-A--new-dependency.patch': PACKAGE_PATCH,
    });
    const { result } = await run(root, {
      install: (_dir, lockfileChanged) => {
        if (lockfileChanged) throw 'exit code 1';
      },
    });
    expect(result.problems).toEqual([
      'G-A--new-dependency.patch: broken. Preparing it failed: exit code 1',
    ]);
  });
});

describe('pnpmInstall', () => {
  const project = (pkg: object) => {
    const dir = mkdtempSync(join(tmpdir(), 'g-self-install-'));
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'x', private: true, ...pkg }));
    return dir;
  };

  it('installs from the lockfile, and refuses one that does not match package.json', () => {
    expect(() => pnpmInstall(project({}), false)).not.toThrow();
    expect(() =>
      pnpmInstall(project({ dependencies: { 'no-such-package-x': '1.0.0' } }), false),
    ).toThrow();
  });

  it('writes the lockfile when the patch changed package.json', () => {
    const dir = project({});
    pnpmInstall(dir, true);
    expect(existsSync(join(dir, 'pnpm-lock.yaml'))).toBe(true);
  });
});
