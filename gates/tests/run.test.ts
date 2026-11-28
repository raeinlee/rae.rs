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

function gate(id: string, run: string[], extra: Record<string, unknown> = {}): Manifest {
  return { id, title: `Gate ${id}`, order: 10, blocking: true, profiles: ['pr'], run, ...extra };
}

function workspace(manifests: Manifest[]): Workspace {
  const root = mkdtempSync(join(tmpdir(), 'gauntlet-'));
  const gatesDir = join(root, 'gauntlet');
  mkdirSync(gatesDir);
  for (const m of manifests) writeFileSync(join(gatesDir, `${m.id}.json`), JSON.stringify(m));
  return { root, gatesDir, reportsDir: join(root, 'reports') };
}

async function run(
  ws: Workspace,
  options: { profile?: string; only?: string[]; env?: Record<string, string> } = {},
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

describe('the command line', () => {
  const cli = (args: string[]) =>
    spawnSync(process.execPath, ['gates/run.mjs', ...args], { encoding: 'utf8' });

  it('exits with 2 and names the gate when only names an unknown gate', () => {
    const { status, stderr } = cli(['--only', 'G-NOPE']);
    expect(status).toBe(2);
    expect(stderr).toContain('G-NOPE');
  });

  it('exits with 2 on an unknown option', () => {
    expect(cli(['--bogus']).status).toBe(2);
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
