import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GauntletError, loadManifests, runGauntlet } from '../run.mjs';

type Manifest = Record<string, unknown> & { id: string };
type Workspace = { root: string; gatesDir: string; reportsDir: string };

function gate(id: string, run: unknown[], extra: Record<string, unknown> = {}): Manifest {
  return { id, title: `Gate ${id}`, order: 10, blocking: true, profiles: ['pr'], run, ...extra };
}

function workspace(manifests: Manifest[], shared: Manifest[] = []): Workspace {
  const root = mkdtempSync(join(tmpdir(), 'gauntlet-'));
  const gatesDir = join(root, 'gauntlet');
  mkdirSync(join(gatesDir, 'shared'), { recursive: true });
  for (const m of manifests) writeFileSync(join(gatesDir, `${m.id}.json`), JSON.stringify(m));
  for (const m of shared) {
    writeFileSync(join(gatesDir, 'shared', `${m.id}.json`), JSON.stringify(m));
  }
  return { root, gatesDir, reportsDir: join(root, 'reports') };
}

function step(id: string, run: string[], extra: Record<string, unknown> = {}): Manifest {
  return { id, title: `Step ${id}`, run, ...extra };
}

/** A shell command that waits up to 10 s for a file in the workspace, then fails. */
const waitFor = (file: string) =>
  `i=0; while [ ! -f ${file} ] && [ $i -lt 200 ]; do sleep 0.05; i=$((i+1)); done; test -f ${file}`;

async function run(
  ws: Workspace,
  options: {
    profile?: string;
    only?: string[];
    except?: string[];
    jobs?: number;
    platform?: string;
    env?: Record<string, string>;
  } = {},
) {
  let out = '';
  const result = await runGauntlet({
    root: ws.root,
    gatesDir: ws.gatesDir,
    reportsDir: ws.reportsDir,
    ...options,
    env: { PATH: process.env.PATH ?? '', ...options.env },
    write: (s: string) => {
      out += s;
    },
  });
  return { ...result, out };
}

function report(ws: Workspace, id: string) {
  return JSON.parse(readFileSync(join(ws.reportsDir, 'gates', `${id}.json`), 'utf8'));
}

describe('runGauntlet', () => {
  it('runs gates in manifest order and writes a report and a log for each', async () => {
    const ws = workspace([
      gate('G-B', ['echo second-gate'], { order: 20 }),
      gate('G-A', ['echo first-gate'], { order: 10 }),
    ]);
    const { ok, out } = await run(ws);
    expect(ok).toBe(true);
    expect(out.indexOf('first-gate')).toBeLessThan(out.indexOf('second-gate'));
    expect(report(ws, 'G-A')).toMatchObject({ id: 'G-A', title: 'Gate G-A', status: 'pass' });
    expect(report(ws, 'G-B').status).toBe('pass');
    expect(readFileSync(join(ws.reportsDir, 'gates', 'G-A.log'), 'utf8')).toContain('first-gate');
  });

  it('breaks ties in order by gate id', async () => {
    const ws = workspace([gate('G-B', ['echo bee']), gate('G-A', ['echo ay'])]);
    const { out } = await run(ws);
    expect(out.indexOf('ay')).toBeLessThan(out.indexOf('bee'));
  });

  it('keeps going after a failure and fails the run when a blocking gate failed', async () => {
    const ws = workspace([
      gate('G-A', ['exit 3'], { order: 10 }),
      gate('G-B', ['echo still-ran'], { order: 20 }),
    ]);
    const { ok, out } = await run(ws);
    expect(ok).toBe(false);
    expect(out).toContain('still-ran');
    expect(report(ws, 'G-A')).toMatchObject({ status: 'fail', steps: [{ exitCode: 3 }] });
    expect(report(ws, 'G-B').status).toBe('pass');
  });

  it('reports a failing non-blocking gate without failing the run', async () => {
    const ws = workspace([gate('G-A', ['exit 1'], { blocking: false })]);
    const { ok } = await run(ws);
    expect(ok).toBe(true);
    expect(report(ws, 'G-A')).toMatchObject({ status: 'fail', blocking: false });
  });

  it('runs every step of a gate and fails the gate when any step fails', async () => {
    const ws = workspace([gate('G-A', ['exit 1', 'echo second-step'])]);
    const { ok, out } = await run(ws);
    expect(ok).toBe(false);
    expect(out).toContain('second-step');
    expect(report(ws, 'G-A').steps.map((s: { exitCode: number }) => s.exitCode)).toEqual([1, 0]);
  });

  it('runs only the gates of the chosen profile', async () => {
    const ws = workspace([
      gate('G-PR', ['echo pr-gate']),
      gate('G-NIGHT', ['echo nightly-gate'], { profiles: ['nightly'] }),
    ]);
    const { out } = await run(ws, { profile: 'nightly' });
    expect(out).toContain('nightly-gate');
    expect(out).not.toContain('pr-gate');
  });

  it('defaults to the pr profile', async () => {
    const ws = workspace([gate('G-NIGHT', ['echo nightly-gate'], { profiles: ['nightly'] })]);
    const { out } = await run(ws);
    expect(out).not.toContain('nightly-gate');
  });

  it('runs exactly the gates named in only, whatever their profile', async () => {
    const ws = workspace([
      gate('G-A', ['echo gate-a']),
      gate('G-NIGHT', ['echo nightly-gate'], { profiles: ['nightly'] }),
    ]);
    const { out } = await run(ws, { only: ['G-NIGHT'] });
    expect(out).toContain('nightly-gate');
    expect(out).not.toContain('gate-a');
  });

  it('rejects an unknown gate in only before running anything', async () => {
    const ws = workspace([gate('G-A', ['echo gate-a'])]);
    await expect(run(ws, { only: ['G-NOPE'] })).rejects.toThrow(GauntletError);
    await expect(run(ws, { only: ['G-NOPE'] })).rejects.toThrow('G-NOPE');
    expect(existsSync(join(ws.reportsDir, 'gates', 'G-A.json'))).toBe(false);
  });

  it('runs every gate of the profile except those named in except', async () => {
    const ws = workspace([
      gate('G-A', ['echo gate-a'], { order: 10 }),
      gate('G-B', ['echo gate-b'], { order: 20 }),
      gate('G-NIGHT', ['echo nightly-gate'], { profiles: ['nightly'] }),
    ]);
    const { out } = await run(ws, { except: ['G-A'] });
    expect(out).toContain('gate-b');
    expect(out).not.toContain('gate-a');
    expect(out).not.toContain('nightly-gate');
    const summary = JSON.parse(readFileSync(join(ws.reportsDir, 'gauntlet.json'), 'utf8'));
    expect(summary.gates.map((g: { id: string }) => g.id)).toEqual(['G-B']);
  });

  it('rejects an unknown gate in except, and except with only, before running anything', async () => {
    const ws = workspace([gate('G-A', ['echo gate-a'])]);
    await expect(run(ws, { except: ['G-NOPE'] })).rejects.toThrow('unknown gate(s): G-NOPE');
    await expect(run(ws, { only: ['G-A'], except: ['G-A'] })).rejects.toThrow(
      '--only and --except cannot be used together',
    );
    expect(existsSync(join(ws.reportsDir, 'gates', 'G-A.json'))).toBe(false);
  });

  it('keeps old gate reports when except leaves gates out', async () => {
    const ws = workspace([gate('G-A', ['true']), gate('G-B', ['true'], { order: 20 })]);
    const old = join(ws.reportsDir, 'gates', 'G-OLD.json');
    mkdirSync(join(ws.reportsDir, 'gates'), { recursive: true });
    writeFileSync(old, '{}');
    await run(ws, { except: ['G-B'] });
    expect(existsSync(old)).toBe(true);
  });

  it('gives gate commands the profile, the gate id and a result file', async () => {
    const check =
      'test "$GAUNTLET_PROFILE" = nightly && test "$GATE_ID" = G-A && test -n "$GATE_RESULT"';
    const ws = workspace([gate('G-A', [check], { profiles: ['nightly'] })]);
    const { ok } = await run(ws, { profile: 'nightly' });
    expect(ok).toBe(true);
  });

  it('lets a gate report itself skipped, with its reason and data', async () => {
    const write = `echo '{"skipped":"not a gate-change PR","value":"n/a"}' > "$GATE_RESULT"`;
    const ws = workspace([gate('G-A', [write])]);
    const { ok } = await run(ws);
    expect(ok).toBe(true);
    expect(report(ws, 'G-A')).toMatchObject({
      status: 'skip',
      reason: 'not a gate-change PR',
      result: { value: 'n/a' },
    });
  });

  it('fails a gate that exits non-zero even when it reports skipped', async () => {
    const ws = workspace([gate('G-A', [`echo '{"skipped":"x"}' > "$GATE_RESULT"; exit 1`])]);
    const { ok } = await run(ws);
    expect(ok).toBe(false);
    expect(report(ws, 'G-A').status).toBe('fail');
  });

  it('fails a gate whose result file is not a JSON object', async () => {
    const ws = workspace([gate('G-A', [`echo nope > "$GATE_RESULT"`])]);
    const { ok } = await run(ws);
    expect(ok).toBe(false);
    expect(report(ws, 'G-A')).toMatchObject({
      status: 'fail',
      reason: expect.stringMatching(/JSON/),
    });
  });

  it('clears old gate reports on a full run and keeps them when running only some gates', async () => {
    const ws = workspace([gate('G-A', ['true'])]);
    const old = join(ws.reportsDir, 'gates', 'G-OLD.json');
    mkdirSync(join(ws.reportsDir, 'gates'), { recursive: true });
    writeFileSync(old, '{}');
    await run(ws, { only: ['G-A'] });
    expect(existsSync(old)).toBe(true);
    await run(ws);
    expect(existsSync(old)).toBe(false);
  });

  it('writes a summary of the run', async () => {
    const ws = workspace([
      gate('G-A', ['true'], { order: 10 }),
      gate('G-B', ['false'], { order: 20 }),
    ]);
    await run(ws);
    const summary = JSON.parse(readFileSync(join(ws.reportsDir, 'gauntlet.json'), 'utf8'));
    expect(summary).toMatchObject({
      profile: 'pr',
      status: 'fail',
      counts: { pass: 1, fail: 1, skip: 0 },
      gates: [
        { id: 'G-A', status: 'pass' },
        { id: 'G-B', status: 'fail' },
      ],
    });
  });

  it('passes with a warning when the profile has no gates', async () => {
    const ws = workspace([]);
    const { ok, out } = await run(ws);
    expect(ok).toBe(true);
    expect(out).toMatch(/no gates/i);
  });

  it('groups each gate in GitHub Actions logs and writes a job summary', async () => {
    const ws = workspace([gate('G-A', ['true'])]);
    const stepSummary = join(ws.root, 'step-summary.md');
    const { out } = await run(ws, {
      env: { GITHUB_ACTIONS: 'true', GITHUB_STEP_SUMMARY: stepSummary },
    });
    expect(out).toContain('::group::G-A');
    expect(out).toContain('::endgroup::');
    expect(readFileSync(stepSummary, 'utf8')).toMatch(/\|\s*G-A\s*\|/);
  });
});

describe('shared steps', () => {
  it('runs a shared step once, before every gate that needs it', async () => {
    const ws = workspace(
      [
        gate('G-A', ['test "$(cat count)" = 1'], { order: 10, needs: ['build'] }),
        gate('G-B', ['test "$(cat count)" = 1'], { order: 20, needs: ['build'] }),
      ],
      [
        step('build', [
          // printf, so the printed command itself doesn't contain the marker.
          "printf 'built%s\\n' -once; echo $(( $(cat count 2>/dev/null || echo 0) + 1 )) > count",
        ]),
      ],
    );
    const { ok, out } = await run(ws);
    expect(ok).toBe(true);
    expect(out.match(/built-once/g)).toHaveLength(1);
    expect(out.indexOf('built-once')).toBeLessThan(out.indexOf('G-A'));
    const shared = JSON.parse(readFileSync(join(ws.reportsDir, 'shared', 'build.json'), 'utf8'));
    expect(shared).toMatchObject({
      id: 'build',
      title: 'Step build',
      status: 'pass',
      log: 'build.log',
    });
    expect(readFileSync(join(ws.reportsDir, 'shared', 'build.log'), 'utf8')).toContain(
      'built-once',
    );
  });

  it('fails every gate that needs a failed shared step, without running it, and says why', async () => {
    const ws = workspace(
      [
        gate('G-A', ['echo ran-a'], { order: 10, needs: ['build'] }),
        gate('G-B', ['echo ran-b'], { order: 20 }),
      ],
      [step('build', ['exit 4'])],
    );
    const { ok, out } = await run(ws);
    expect(ok).toBe(false);
    expect(out).not.toContain('ran-a');
    expect(out).toContain('ran-b');
    expect(report(ws, 'G-A')).toMatchObject({
      status: 'fail',
      reason: expect.stringMatching(/shared step "build".*failed/),
      steps: [],
    });
    expect(readFileSync(join(ws.reportsDir, 'gates', 'G-A.log'), 'utf8')).toMatch(/build/);
    expect(report(ws, 'G-B').status).toBe('pass');
  });

  it('runs the shared steps a gate needs when only that gate is asked for', async () => {
    const ws = workspace(
      [gate('G-A', ['test -f built'], { needs: ['build'] }), gate('G-B', ['true'])],
      [step('build', ['touch built']), step('unused', ['echo unused-step'])],
    );
    const { ok, out } = await run(ws, { only: ['G-A'] });
    expect(ok).toBe(true);
    expect(out).not.toContain('unused-step');
  });

  it('gives every step and gate of one run the same run id, and a new one each run', async () => {
    const ws = workspace(
      [
        gate('G-A', ['test "$GAUNTLET_RUN" = "$(cat id)"; echo "$GAUNTLET_RUN" >> ids'], {
          needs: ['s'],
        }),
      ],
      [step('s', ['test -n "$GAUNTLET_RUN"; echo "$GAUNTLET_RUN" > id'])],
    );
    expect((await run(ws)).ok).toBe(true);
    expect((await run(ws)).ok).toBe(true);
    const ids = readFileSync(join(ws.root, 'ids'), 'utf8').trim().split('\n');
    expect(ids).toHaveLength(2);
    expect(ids[0]).not.toBe(ids[1]);
  });

  it('records the run id in each gate report and the summary, so a later reader can tell a stale report', async () => {
    const ws = workspace([gate('G-A', ['echo "$GAUNTLET_RUN" > id']), gate('G-B', ['true'])]);
    expect((await run(ws)).ok).toBe(true);
    const id = readFileSync(join(ws.root, 'id'), 'utf8').trim();
    expect(report(ws, 'G-A').run).toBe(id);
    const summary = JSON.parse(readFileSync(join(ws.reportsDir, 'gauntlet.json'), 'utf8'));
    expect(summary.run).toBe(id);
    expect((await run(ws, { only: ['G-B'] })).ok).toBe(true);
    expect(report(ws, 'G-A').run).toBe(id);
    expect(report(ws, 'G-B').run).not.toBe(id);
  });

  it('tells each gate which gates this run selected', async () => {
    const ws = workspace([
      gate('G-A', ['test "$GAUNTLET_GATES" = "G-A,G-C"']),
      gate('G-B', ['true']),
      gate('G-C', ['test "$GAUNTLET_GATES" = "G-A,G-C"']),
    ]);
    expect((await run(ws, { except: ['G-B'] })).ok).toBe(true);
    expect((await run(ws, { only: ['G-C', 'G-A'] })).ok).toBe(true);
    expect((await run(ws)).ok).toBe(false);
  });

  it('lists the shared steps in the summary', async () => {
    const ws = workspace([gate('G-A', ['true'], { needs: ['build'] })], [step('build', ['true'])]);
    const { out } = await run(ws);
    const summary = JSON.parse(readFileSync(join(ws.reportsDir, 'gauntlet.json'), 'utf8'));
    expect(summary.shared).toEqual([
      { id: 'build', title: 'Step build', status: 'pass', durationMs: expect.any(Number) },
    ]);
    expect(summary.wallMs).toEqual(expect.any(Number));
    expect(out).toMatch(/shared build\s+\d+\.\d s {2}pass/);
    expect(out).toMatch(/Wall time \d+\.\d s/);
  });

  it('clears old shared step reports on a full run', async () => {
    const ws = workspace([gate('G-A', ['true'])]);
    const old = join(ws.reportsDir, 'shared', 'old.json');
    mkdirSync(join(ws.reportsDir, 'shared'), { recursive: true });
    writeFileSync(old, '{}');
    await run(ws);
    expect(existsSync(old)).toBe(false);
  });
});

describe('running gates side by side', () => {
  it('runs independent gates at the same time', async () => {
    const ws = workspace([
      gate('G-A', ['touch a', waitFor('b')], { order: 10 }),
      gate('G-B', ['touch b', waitFor('a')], { order: 20 }),
    ]);
    const { ok } = await run(ws, { jobs: 2 });
    expect(ok).toBe(true);
  });

  it('prints output and writes the summary in manifest order, whatever finishes first', async () => {
    const ws = workspace([
      gate('G-A', [waitFor('b-done'), 'echo first-gate'], { order: 10 }),
      gate('G-B', ['echo second-gate', 'touch b-done'], { order: 20 }),
    ]);
    const { ok, out } = await run(ws, { jobs: 2 });
    expect(ok).toBe(true);
    expect(out.indexOf('G-A')).toBeLessThan(out.indexOf('second-gate'));
    expect(out.indexOf('first-gate')).toBeLessThan(out.indexOf('second-gate'));
    const summary = JSON.parse(readFileSync(join(ws.reportsDir, 'gauntlet.json'), 'utf8'));
    expect(summary.gates.map((g: { id: string }) => g.id)).toEqual(['G-A', 'G-B']);
  });

  it('never runs two gates that use the same resource at the same time', async () => {
    const hold = (id: string) =>
      `test ! -f busy && touch busy && echo ${id} >> seen && sleep 0.2 && rm busy`;
    const ws = workspace(
      [
        gate('G-A', [hold('a')], { order: 10, uses: ['browser'] }),
        gate('G-B', [hold('b')], { order: 20, uses: ['browser'] }),
        gate('G-C', [hold('c')], { order: 30, uses: ['port', 'browser'] }),
      ],
      [],
    );
    const { ok } = await run(ws, { jobs: 4 });
    expect(ok).toBe(true);
    expect(readFileSync(join(ws.root, 'seen'), 'utf8').trim().split('\n')).toHaveLength(3);
  });

  it('keeps a shared step from running beside a gate that uses the same resource', async () => {
    const hold = 'test ! -f busy && touch busy && sleep 0.2 && rm busy';
    const ws = workspace(
      [
        gate('G-A', [hold], { order: 10, uses: ['astro'] }),
        gate('G-B', ['true'], { order: 20, needs: ['build'] }),
      ],
      [step('build', [hold], { uses: ['astro'] })],
    );
    expect((await run(ws, { jobs: 4 })).ok).toBe(true);
  });

  it('runs an exclusive gate alone, before the other gates', async () => {
    const other = 'test ! -f alone && touch "others-$GATE_ID" && sleep 0.1 && test ! -f alone';
    const ws = workspace([
      gate('G-A', [other], { order: 10 }),
      gate('G-X', ['ls others-* 2>/dev/null && exit 1; touch alone; sleep 0.3; rm alone'], {
        order: 20,
        exclusive: true,
      }),
      gate('G-B', [other], { order: 30 }),
    ]);
    const { ok, out } = await run(ws, { jobs: 4 });
    expect(ok).toBe(true);
    expect(out.indexOf('G-A')).toBeLessThan(out.indexOf('G-X'));
  });

  it('runs a gate after the gates it names, when they are part of the run', async () => {
    const ws = workspace([
      gate('G-A', ['sleep 0.3', 'touch a-done'], { order: 10 }),
      gate('G-R', ['test -f a-done'], { order: 20, after: ['G-A'] }),
    ]);
    expect((await run(ws, { jobs: 4 })).ok).toBe(true);
    expect((await run(ws, { only: ['G-R'], jobs: 4 })).ok).toBe(true);
  });

  it('runs one gate at a time in manifest order with jobs 1', async () => {
    const ws = workspace([
      gate('G-A', ['echo a >> order'], { order: 10 }),
      gate('G-B', ['echo b >> order'], { order: 20 }),
      gate('G-C', ['echo c >> order'], { order: 30 }),
    ]);
    await run(ws, { jobs: 1 });
    expect(readFileSync(join(ws.root, 'order'), 'utf8')).toBe('a\nb\nc\n');
  });
});

describe('platforms', () => {
  const CI = { GITHUB_ACTIONS: 'true' };

  it('skips a gate made for another platform without running it or what it needs', async () => {
    const ws = workspace(
      [gate('G-A', ['echo ran-a'], { platforms: ['linux'], needs: ['build'] })],
      [step('build', ['echo built'])],
    );
    const { ok, out } = await run(ws, { platform: 'darwin' });
    expect(ok).toBe(true);
    expect(out).not.toContain('ran-a');
    expect(out).not.toContain('built');
    expect(report(ws, 'G-A')).toMatchObject({
      status: 'skip',
      reason: 'runs on linux only; this is darwin.',
      steps: [],
    });
  });

  it('runs a gate on a platform it names', async () => {
    const ws = workspace([gate('G-A', ['echo ran-a'], { platforms: ['darwin', 'linux'] })]);
    const { out } = await run(ws, { platform: 'linux' });
    expect(out).toContain('ran-a');
    expect(report(ws, 'G-A').status).toBe('pass');
  });

  it('fails, never skips, a gate made for another platform in CI', async () => {
    const ws = workspace([gate('G-A', ['echo ran-a'], { platforms: ['linux'] })]);
    const { ok, out } = await run(ws, { platform: 'darwin', env: CI });
    expect(ok).toBe(false);
    expect(out).not.toContain('ran-a');
    expect(report(ws, 'G-A')).toMatchObject({
      status: 'fail',
      reason: 'runs on linux only, and CI must run every gate; this runner is darwin.',
    });
  });

  it('skips a step made for another platform, runs the others, and says so', async () => {
    const ws = workspace([
      gate('G-A', ['echo first', { cmd: 'echo linux-only', platforms: ['linux'] }, 'echo last']),
    ]);
    const { ok, out } = await run(ws, { platform: 'darwin' });
    expect(ok).toBe(true);
    expect(out).toContain('first');
    expect(out).toContain('last');
    expect(out).not.toMatch(/^linux-only$/m);
    expect(report(ws, 'G-A')).toMatchObject({
      status: 'pass',
      reason: 'skipped "echo linux-only": runs on linux only; this is darwin.',
      steps: [
        { run: 'echo first', exitCode: 0 },
        { run: 'echo linux-only', exitCode: 0, skipped: 'runs on linux only; this is darwin.' },
        { run: 'echo last', exitCode: 0 },
      ],
    });
  });

  it('still fails a gate whose other steps fail', async () => {
    const ws = workspace([gate('G-A', ['exit 1', { cmd: 'true', platforms: ['linux'] }])]);
    const { ok } = await run(ws, { platform: 'darwin' });
    expect(ok).toBe(false);
    expect(report(ws, 'G-A').status).toBe('fail');
  });

  it('runs a step on a platform it names', async () => {
    const ws = workspace([gate('G-A', [{ cmd: 'echo linux-step', platforms: ['linux'] }])]);
    const { out } = await run(ws, { platform: 'linux' });
    expect(out).toMatch(/^linux-step$/m);
    expect(report(ws, 'G-A')).toMatchObject({ status: 'pass', reason: null });
  });

  it('fails a step made for another platform in CI', async () => {
    const ws = workspace([gate('G-A', ['true', { cmd: 'true', platforms: ['linux'] }])]);
    const { ok } = await run(ws, { platform: 'darwin', env: CI });
    expect(ok).toBe(false);
    expect(report(ws, 'G-A')).toMatchObject({ status: 'fail' });
    expect(readFileSync(join(ws.reportsDir, 'gates', 'G-A.log'), 'utf8')).toMatch(
      /CI must run every step/,
    );
  });
});

describe('loadManifests', () => {
  const invalid: [string, Record<string, unknown>][] = [
    ['a missing field', { blocking: undefined }],
    ['an unknown field', { blockng: true }],
    ['a lower-case id', { id: 'g-a' }],
    ['an empty title', { title: '' }],
    ['a negative order', { order: -1 }],
    ['a fractional order', { order: 1.5 }],
    ['a non-boolean blocking', { blocking: 'yes' }],
    ['no profiles', { profiles: [] }],
    ['a malformed profile', { profiles: ['PR'] }],
    ['no steps', { run: [] }],
    ['an empty step', { run: [' '] }],
    ['a malformed need', { needs: ['Build'] }],
    ['an empty list of needs', { needs: [] }],
    ['a malformed resource', { uses: ['Port 1'] }],
    ['a non-boolean exclusive', { exclusive: 'yes' }],
    ['a malformed after', { after: ['g-b'] }],
    ['a malformed platform', { platforms: ['Linux'] }],
    ['an empty list of platforms', { platforms: [] }],
    ['a step object without a command', { run: [{ platforms: ['linux'] }] }],
    ['a step object with no platforms', { run: [{ cmd: 'true', platforms: [] }] }],
    ['a step object with an unknown field', { run: [{ cmd: 'true', platforms: ['linux'], x: 1 }] }],
    ['a step that is neither text nor an object', { run: [3] }],
  ];

  it.each(invalid)('rejects a manifest with %s', (_label, change) => {
    const ws = workspace([]);
    const manifest = { ...gate('G-A', ['true']), ...change };
    writeFileSync(join(ws.gatesDir, 'G-A.json'), JSON.stringify(manifest));
    expect(() => loadManifests(ws.gatesDir)).toThrow(GauntletError);
  });

  it('rejects a manifest whose file name does not match its id', () => {
    const ws = workspace([]);
    writeFileSync(join(ws.gatesDir, 'G-B.json'), JSON.stringify(gate('G-A', ['true'])));
    expect(() => loadManifests(ws.gatesDir)).toThrow(/G-B\.json/);
  });

  it('rejects a manifest that is not valid JSON', () => {
    const ws = workspace([]);
    writeFileSync(join(ws.gatesDir, 'G-A.json'), '{ nope');
    expect(() => loadManifests(ws.gatesDir)).toThrow(GauntletError);
  });

  it('ignores files that are not JSON manifests', () => {
    const ws = workspace([gate('G-A', ['true'])]);
    writeFileSync(join(ws.gatesDir, 'README.md'), '# not a manifest');
    expect(loadManifests(ws.gatesDir).map((m: { id: string }) => m.id)).toEqual(['G-A']);
  });
});

describe('how gates relate', () => {
  const load = async (manifests: Manifest[], shared: Manifest[] = []) =>
    run(workspace(manifests, shared));

  it('rejects a need that names no shared step', async () => {
    await expect(load([gate('G-A', ['true'], { needs: ['nope'] })])).rejects.toThrow(/"nope"/);
  });

  it('rejects a shared step with an unknown field, a bad id or a file name that does not match', async () => {
    const a = [gate('G-A', ['true'], { needs: ['build'] })];
    await expect(load(a, [step('build', ['true'], { order: 1 })])).rejects.toThrow(GauntletError);
    await expect(load(a, [step('Build', ['true'])])).rejects.toThrow(GauntletError);
    await expect(load(a, [step('build', [])])).rejects.toThrow(GauntletError);
  });

  it('rejects an after that names an unknown gate or one that comes later', async () => {
    await expect(load([gate('G-A', ['true'], { after: ['G-NOPE'] })])).rejects.toThrow(/G-NOPE/);
    await expect(
      load([
        gate('G-A', ['true'], { order: 10, after: ['G-B'] }),
        gate('G-B', ['true'], { order: 20 }),
      ]),
    ).rejects.toThrow(/G-B/);
  });

  it('rejects an exclusive gate that waits for other gates', async () => {
    await expect(
      load([
        gate('G-A', ['true'], { order: 10 }),
        gate('G-B', ['true'], { order: 20, exclusive: true, after: ['G-A'] }),
      ]),
    ).rejects.toThrow(GauntletError);
  });

  it('rejects jobs below 1', async () => {
    await expect(run(workspace([gate('G-A', ['true'])]), { jobs: 0 })).rejects.toThrow(
      GauntletError,
    );
  });
});

describe('the real gauntlet', () => {
  const real = join(import.meta.dirname, '..', 'gauntlet');

  it('compares G-RATCHET scores on Linux only, has no G-VIS, and limits no whole gate to a platform', () => {
    const manifests = loadManifests(real) as unknown as Manifest[];
    const byId = (id: string) => manifests.find((m) => m.id === id);
    expect(byId('G-VIS')).toBeUndefined();
    expect(manifests.filter((m) => m.platforms !== undefined)).toEqual([]);
    expect(byId('G-RATCHET')?.run).toEqual([
      'pnpm exec node gates/scripts/ratchet.ts thresholds',
      { cmd: 'pnpm exec node gates/scripts/ratchet.ts scores', platforms: ['linux'] },
      'pnpm exec node gates/scripts/labels.ts',
    ]);
  });

  it('builds the site only in its shared step', () => {
    const manifests = loadManifests(real) as unknown as { run: string[] }[];
    for (const m of manifests) expect(m.run).not.toContain('pnpm build');
  });
});

describe('the command line', () => {
  const cli = (args: string[]) =>
    spawnSync(process.execPath, ['gates/run.mjs', ...args], { encoding: 'utf8' });

  it('exits with 2 and names the gate when only names an unknown gate', () => {
    const { status, stderr } = cli(['--only', 'G-NOPE']);
    expect(status).toBe(2);
    expect(stderr).toContain('G-NOPE');
  });

  it('exits with 2 and names the gate when except names an unknown gate', () => {
    const { status, stderr } = cli(['--except', 'G-NOPE']);
    expect(status).toBe(2);
    expect(stderr).toContain('G-NOPE');
    expect(cli(['--except', 'G-LINT,']).status).toBe(2);
    expect(cli(['--except', 'G-LINT', '--only', 'G-TYPE']).status).toBe(2);
  });

  it('exits with 2 on an unknown option', () => {
    expect(cli(['--bogus']).status).toBe(2);
  });

  it('exits with 2 when jobs is not a whole number of at least 1', () => {
    expect(cli(['--jobs', '0', '--only', 'G-LINT']).status).toBe(2);
    expect(cli(['--jobs', 'many', '--only', 'G-LINT']).status).toBe(2);
  });

  it('runs when started through a symbolic link', () => {
    const link = join(mkdtempSync(join(tmpdir(), 'gauntlet-link-')), 'run.mjs');
    symlinkSync(resolve('gates/run.mjs'), link);
    const { status, stderr } = spawnSync(process.execPath, [link, '--only', 'G-NOPE'], {
      encoding: 'utf8',
    });
    expect(status).toBe(2);
    expect(stderr).toContain('G-NOPE');
  });
});
