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
  readSelection,
  type SelftestIo,
  selectPatches,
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

describe('readSelection', () => {
  it('runs every patch when neither variable is set, or both are empty', () => {
    expect(readSelection({})).toEqual({ selection: null, problem: null });
    expect(readSelection({ SELFTEST_ONLY: '', SELFTEST_EXCEPT: ' ' })).toEqual({
      selection: null,
      problem: null,
    });
  });

  it('reads the gates whose patches to run, or not to run, like --only and --except', () => {
    expect(readSelection({ SELFTEST_ONLY: 'G-VIS, G-NOJS' }).selection).toEqual({
      only: ['G-VIS', 'G-NOJS'],
    });
    expect(readSelection({ SELFTEST_EXCEPT: 'G-BDD,G-LH' }).selection).toEqual({
      except: ['G-BDD', 'G-LH'],
    });
  });

  it('refuses both at once', () => {
    expect(readSelection({ SELFTEST_ONLY: 'G-A', SELFTEST_EXCEPT: 'G-B' })).toEqual({
      selection: null,
      problem: 'SELFTEST_ONLY and SELFTEST_EXCEPT cannot be used together.',
    });
  });
});

describe('readSelection with SELFTEST_ENGINES (ADR-0091)', () => {
  const NEEDS =
    "SELFTEST_ENGINES needs SELFTEST_ONLY=G-BDD: it splits only G-BDD's patches by engine (ADR-0091).";

  it('reads the engines a G-BDD-only run proves G-BDD in, in the order of ENGINES', () => {
    expect(readSelection({ SELFTEST_ONLY: 'G-BDD', SELFTEST_ENGINES: 'webkit, firefox' })).toEqual({
      selection: { only: ['G-BDD'], engines: ['firefox', 'webkit'] },
      problem: null,
    });
  });

  it('selects no engine when it is unset or empty, so G-BDD is proved in every engine', () => {
    for (const engines of [undefined, '', ' '])
      expect(readSelection({ SELFTEST_ONLY: 'G-BDD', SELFTEST_ENGINES: engines })).toEqual({
        selection: { only: ['G-BDD'] },
        problem: null,
      });
  });

  it('refuses an engine that is not one of the three, or one named twice', () => {
    expect(readSelection({ SELFTEST_ONLY: 'G-BDD', SELFTEST_ENGINES: 'chromium,edge' })).toEqual({
      selection: null,
      problem: 'SELFTEST_ENGINES names "edge", which is not one of chromium, firefox, webkit.',
    });
    expect(
      readSelection({ SELFTEST_ONLY: 'G-BDD', SELFTEST_ENGINES: 'firefox,firefox' }).problem,
    ).toBe('SELFTEST_ENGINES names "firefox" twice.');
  });

  it.each([
    [{}],
    [{ SELFTEST_ONLY: 'G-LH' }],
    [{ SELFTEST_ONLY: 'G-BDD,G-LH' }],
    [{ SELFTEST_EXCEPT: 'G-BDD' }],
  ])('refuses it beside %j, which does not select exactly G-BDD', (env) => {
    expect(readSelection({ ...env, SELFTEST_ENGINES: 'firefox' })).toEqual({
      selection: null,
      problem: NEEDS,
    });
  });
});

describe('selectPatches', () => {
  const patches = ['G-A--a.patch', 'G-B--b.patch', 'G-A+G-C--ac.patch', 'G-D--d.patch'].map(
    (f) => parsePatchName(f) ?? { file: f, gates: [], what: '' },
  );
  const files = (selection: Parameters<typeof selectPatches>[1]) =>
    selectPatches(patches, selection).map((p) => p.file);

  it('keeps every patch without a selection', () => {
    expect(files(null)).toHaveLength(4);
  });

  it('with only, keeps the patches that name a listed gate', () => {
    expect(files({ only: ['G-A'] })).toEqual(['G-A--a.patch', 'G-A+G-C--ac.patch']);
    expect(files({ only: ['G-C', 'G-D'] })).toEqual(['G-A+G-C--ac.patch', 'G-D--d.patch']);
  });

  it('with except, keeps the patches that name none of them, so each patch lands in one job', () => {
    expect(files({ except: ['G-A', 'G-D'] })).toEqual(['G-B--b.patch']);
    const onlys = [['G-A'], ['G-D']].flatMap((only) => files({ only }));
    expect([...onlys, ...files({ except: ['G-A', 'G-D'] })].sort()).toEqual(files(null).sort());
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
console.log('inner run saw ' + JSON.stringify({
  engines: process.env.BDD_ENGINES ?? null,
  stop: process.env.SELFTEST_STOP_AT_FIRST_FAILURE ?? null,
}));
for (const id of only) {
  const reason = JSON.stringify({
    message: git('log', '-1', '--format=%B'),
    clean: git('status', '--porcelain') === '',
    event: process.env.GITHUB_EVENT_PATH ?? null,
    summary: process.env.GITHUB_STEP_SUMMARY ?? null,
    ci: process.env.GITHUB_ACTIONS ?? null,
    engines: process.env.BDD_ENGINES ?? null,
    stop: process.env.SELFTEST_STOP_AT_FIRST_FAILURE ?? null,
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
      env: {
        GITHUB_EVENT_PATH: eventPath,
        GITHUB_STEP_SUMMARY: join(root, 'summary.md'),
        BDD_ENGINES: 'firefox',
      },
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
    // A G-BDD patch is judged in every engine, even in a job that runs G-BDD for one (ADR-0089).
    expect(seen).toMatchObject({
      clean: true,
      event: null,
      summary: null,
      engines: null,
      profile: 'pr',
    });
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

  describe('with some of its patches (ADR-0061)', () => {
    // G-B fails without any patch, and G-C has no patch: only the catch-all may notice either.
    const shardedRepo = () =>
      repo({
        'bad-G-B': 'already bad\n',
        'gates/gauntlet/G-A.json': manifest('G-A'),
        'gates/gauntlet/G-B.json': manifest('G-B'),
        'gates/gauntlet/G-C.json': manifest('G-C'),
        'gates/selftest/G-A--adds-bad-a.patch': addsBadFile('G-A'),
        'gates/selftest/G-B--adds-bad-b.patch': addsBadFile('G-B').replace(/bad-G-B/g, 'bad-G-B2'),
        'gates/selftest/notes.txt': 'not a patch\n',
      });

    it('with SELFTEST_ONLY, runs only those patches, the control run only for their gates, and no patch-list checks', async () => {
      const root = shardedRepo();
      const { code, out, result, installs } = await run(root, {
        env: { SELFTEST_ONLY: 'G-A' },
      });
      expect(code).toBe(0);
      expect(result.problems).toEqual([]);
      expect(result.value).toBe('1 of 1 patches caught');
      expect(result.selection).toEqual({ only: ['G-A'] });
      expect(result.patches.map((p) => p.file)).toEqual(['G-A--adds-bad-a.patch']);
      expect(installs).toHaveLength(2);
      expect(out).toContain('proving 1 patches (SELFTEST_ONLY=G-A)');
      const control = readFileSync(join(root, 'reports/selftest/control.log'), 'utf8');
      expect(control).toContain('control run');
    });

    it('with SELFTEST_EXCEPT, runs every other patch, and is the one that checks the patch list', async () => {
      const root = shardedRepo();
      const { code, result } = await run(root, { env: { SELFTEST_EXCEPT: 'G-A' } });
      expect(code).toBe(1);
      expect(result.selection).toEqual({ except: ['G-A'] });
      expect(result.patches.map((p) => p.file)).toEqual(['G-B--adds-bad-b.patch']);
      expect(result.problems).toEqual([
        'G-C has no self-test patch in gates/selftest/, so nothing proves it can fail.',
        'notes.txt is not named <gates>--<what>.patch (ADR-0002 §4).',
        'G-B fails without any patch applied (control run), so its patches prove nothing.',
        'G-B--adds-bad-b.patch: broken. The control run failed for G-B.',
      ]);
    });

    it('fails a selection that names an unknown gate, or selects no patch', async () => {
      const root = shardedRepo();
      const unknown = await run(root, { env: { SELFTEST_ONLY: 'G-A,G-NOPE' } });
      expect(unknown.code).toBe(1);
      expect(unknown.result.problems).toEqual([
        'SELFTEST_ONLY names G-NOPE, which has no manifest in gates/gauntlet/.',
      ]);
      const none = await run(shardedRepo(), { env: { SELFTEST_ONLY: 'G-C' } });
      expect(none.code).toBe(1);
      expect(none.result.problems).toEqual(['SELFTEST_ONLY=G-C selects no patch.']);
      expect(none.installs).toEqual([]);
    });

    it('fails when both variables are set, and records the selection when it skips', async () => {
      const root = shardedRepo();
      const both = await run(root, { env: { SELFTEST_ONLY: 'G-A', SELFTEST_EXCEPT: 'G-B' } });
      expect(both.code).toBe(1);
      expect(both.result.problems).toEqual([
        'SELFTEST_ONLY and SELFTEST_EXCEPT cannot be used together.',
      ]);
      const skipped = await run(shardedRepo(), {
        env: { GAUNTLET_PROFILE: 'pr', SELFTEST_EXCEPT: 'G-A' },
      });
      expect(skipped.code).toBe(0);
      expect(skipped.result.skipped).toMatch(/^G-SELF runs nightly/);
      expect(skipped.result.selection).toEqual({ except: ['G-A'] });
    });

    it('hides the selection from the inner runs', async () => {
      const root = shardedRepo();
      writeFileSync(
        join(root, 'gates/run.mjs'),
        `if (process.env.SELFTEST_ONLY !== undefined) process.exit(3);\n${FAKE_RUNNER}`,
      );
      execFileSync(
        'git',
        ['-c', 'user.name=O', '-c', 'user.email=o@example.com', 'commit', '-qam', 'leak'],
        { cwd: root },
      );
      const { code } = await run(root, { env: { SELFTEST_ONLY: 'G-A' } });
      expect(code).toBe(0);
    });
  });

  describe('with SELFTEST_ENGINES (ADR-0091)', () => {
    const bddRepo = () =>
      repo({
        'gates/gauntlet/G-BDD.json': manifest('G-BDD'),
        'gates/gauntlet/G-A.json': manifest('G-A'),
        'gates/selftest/G-BDD--adds-bad-bdd.patch': addsBadFile('G-BDD'),
        'gates/selftest/G-A--adds-bad-a.patch': addsBadFile('G-A'),
      });
    const seen = (root: string, log: string) =>
      readFileSync(join(root, 'reports/selftest', log), 'utf8')
        .split('\n')
        .filter((line) => line.startsWith('inner run saw '))
        .map((line) => JSON.parse(line.slice('inner run saw '.length)));

    it('judges G-BDD in those engines only, on the control run and the patch run, whatever BDD_ENGINES says outside', async () => {
      const root = bddRepo();
      const { code, out, result } = await run(root, {
        env: {
          SELFTEST_ONLY: 'G-BDD',
          SELFTEST_ENGINES: 'firefox',
          BDD_ENGINES: 'webkit',
          SELFTEST_STOP_AT_FIRST_FAILURE: '1',
        },
      });
      expect(code).toBe(0);
      expect(result.value).toBe('1 of 1 patches caught');
      expect(result.selection).toEqual({ only: ['G-BDD'], engines: ['firefox'] });
      expect(out).toContain('proving 1 patches (SELFTEST_ONLY=G-BDD, SELFTEST_ENGINES=firefox)');
      // The control run never stops early; the patch run stops at its first failure.
      expect(seen(root, 'control.log')).toEqual([{ engines: 'firefox', stop: null }]);
      expect(seen(root, 'G-BDD--adds-bad-bdd.log')).toEqual([{ engines: 'firefox', stop: '1' }]);
      expect(readFileSync(join(root, 'reports/selftest/control.log'), 'utf8')).toMatch(
        /^G-SELF: control run, no patch applied; G-BDD in firefox only \(BDD_ENGINES=firefox\)\n/,
      );
      expect(readFileSync(join(root, 'reports/selftest/G-BDD--adds-bad-bdd.log'), 'utf8')).toMatch(
        /^G-SELF: G-BDD--adds-bad-bdd\.patch; G-BDD in firefox only \(BDD_ENGINES=firefox\)\n/,
      );
    });

    it('without it, judges G-BDD in every engine and hides an outer BDD_ENGINES, and still stops only patch runs early', async () => {
      const root = bddRepo();
      const { code, result } = await run(root, {
        env: { SELFTEST_ONLY: 'G-BDD', BDD_ENGINES: 'webkit' },
      });
      expect(code).toBe(0);
      expect(result.selection).toEqual({ only: ['G-BDD'] });
      expect(seen(root, 'control.log')).toEqual([{ engines: null, stop: null }]);
      expect(seen(root, 'G-BDD--adds-bad-bdd.log')).toEqual([{ engines: null, stop: '1' }]);
      expect(readFileSync(join(root, 'reports/selftest/control.log'), 'utf8')).toMatch(
        /^G-SELF: control run, no patch applied; G-BDD in every engine\n/,
      );
    });

    it('is refused before anything runs, even where G-SELF would skip, beside a selection that is not exactly G-BDD', async () => {
      const root = bddRepo();
      const refused = await run(root, {
        env: { GAUNTLET_PROFILE: 'pr', SELFTEST_ONLY: 'G-BDD,G-A', SELFTEST_ENGINES: 'webkit' },
      });
      expect(refused.code).toBe(1);
      expect(refused.installs).toEqual([]);
      expect(refused.result.problems).toEqual([
        "SELFTEST_ENGINES needs SELFTEST_ONLY=G-BDD: it splits only G-BDD's patches by engine (ADR-0091).",
      ]);
      const unknown = await run(bddRepo(), {
        env: { SELFTEST_ONLY: 'G-BDD', SELFTEST_ENGINES: 'edge' },
      });
      expect(unknown.code).toBe(1);
      expect(unknown.installs).toEqual([]);
    });

    it('records the engines when it skips, for the merge', async () => {
      const skipped = await run(bddRepo(), {
        env: { GAUNTLET_PROFILE: 'pr', SELFTEST_ONLY: 'G-BDD', SELFTEST_ENGINES: 'chromium' },
      });
      expect(skipped.code).toBe(0);
      expect(skipped.result.selection).toEqual({ only: ['G-BDD'], engines: ['chromium'] });
    });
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
