import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ARTIFACT_PREFIX, mergeReports } from '../scripts/merge-reports.ts';

type Entry = { id: string; status: string; reason?: string | null; durationMs?: number };

function manifest(id: string, order: number, profiles = ['pr']) {
  return { id, title: `Gate ${id}`, order, blocking: true, profiles, run: ['true'] };
}

/** A repo with three pr gates and a nightly one, and an empty folder of downloaded artifacts. */
function setup() {
  const root = mkdtempSync(join(tmpdir(), 'merge-reports-'));
  const gatesDir = join(root, 'gates', 'gauntlet');
  mkdirSync(gatesDir, { recursive: true });
  for (const m of [
    manifest('G-A', 10),
    manifest('G-B', 20),
    manifest('G-C', 30),
    manifest('G-N', 40, ['nightly']),
  ]) {
    writeFileSync(join(gatesDir, `${m.id}.json`), JSON.stringify(m));
  }
  const input = join(root, 'downloaded');
  mkdirSync(input);
  let output = '';
  const io = {
    root,
    input,
    out: join(root, 'reports'),
    env: {} as NodeJS.ProcessEnv,
    write: (s: string) => {
      output += s;
    },
  };
  return { root, input, io, output: () => output };
}

/** Writes one job's reports as `gates/run.mjs` would: gauntlet.json and a report per gate. */
function job(input: string, name: string, gates: Entry[], wallMs = 1000) {
  const dir = join(input, `${ARTIFACT_PREFIX}${name}`);
  mkdirSync(join(dir, 'gates'), { recursive: true });
  mkdirSync(join(dir, 'shared'), { recursive: true });
  const full = gates.map((g) => ({
    title: `Gate ${g.id}`,
    blocking: true,
    reason: null,
    durationMs: 100,
    ...g,
  }));
  for (const g of full) {
    writeFileSync(
      join(dir, 'gates', `${g.id}.json`),
      JSON.stringify({ ...g, result: { value: g.id } }),
    );
  }
  writeFileSync(join(dir, 'shared', 'build.log'), `built in ${name}\n`);
  writeFileSync(
    join(dir, 'gauntlet.json'),
    JSON.stringify({
      profile: 'pr',
      status: 'pass',
      counts: {},
      wallMs,
      jobs: 4,
      gates: full,
      shared: [{ id: 'build', title: 'Build', status: 'pass', durationMs: 50 }],
    }),
  );
}

const summaryOf = (out: string) => JSON.parse(readFileSync(join(out, 'gauntlet.json'), 'utf8'));

describe('mergeReports', () => {
  it('merges every job into one report, in manifest order, and passes when every gate passed', () => {
    const s = setup();
    job(
      s.input,
      'rest',
      [
        { id: 'G-C', status: 'pass' },
        { id: 'G-A', status: 'skip', reason: 'why' },
      ],
      3000,
    );
    job(s.input, 'browser', [{ id: 'G-B', status: 'pass' }], 5000);
    expect(mergeReports(s.io)).toBe(0);
    const summary = summaryOf(s.io.out);
    expect(summary).toMatchObject({
      profile: 'pr',
      status: 'pass',
      counts: { pass: 2, fail: 0, skip: 1 },
      wallMs: 5000,
      ciJobs: [
        { name: 'browser', status: 'pass', wallMs: 5000 },
        { name: 'rest', status: 'pass', wallMs: 3000 },
      ],
    });
    expect(summary.gates.map((g: Entry) => [g.id, g.status, g.reason])).toEqual([
      ['G-A', 'skip', 'why'],
      ['G-B', 'pass', null],
      ['G-C', 'pass', null],
    ]);
    expect(summary.shared.map((x: { id: string }) => x.id)).toEqual([
      'browser/build',
      'rest/build',
    ]);
    const gateReport = JSON.parse(readFileSync(join(s.io.out, 'gates', 'G-B.json'), 'utf8'));
    expect(gateReport.result).toEqual({ value: 'G-B' });
    expect(readFileSync(join(s.io.out, 'jobs', 'browser', 'shared', 'build.log'), 'utf8')).toBe(
      'built in browser\n',
    );
    expect(s.output()).toContain('Gauntlet (pr): PASS. 2 passed, 0 failed, 1 skipped.');
    expect(s.output()).toContain('browser');
  });

  it('fails when a job failed a gate', () => {
    const s = setup();
    job(s.input, 'rest', [
      { id: 'G-A', status: 'pass' },
      { id: 'G-C', status: 'pass' },
    ]);
    job(s.input, 'browser', [{ id: 'G-B', status: 'fail', reason: 'broken' }]);
    expect(mergeReports(s.io)).toBe(1);
    expect(summaryOf(s.io.out)).toMatchObject({
      status: 'fail',
      ciJobs: [
        { name: 'browser', status: 'fail' },
        { name: 'rest', status: 'pass' },
      ],
    });
  });

  it('fails a gate no job reported, naming the jobs whose reports are missing', () => {
    const s = setup();
    job(s.input, 'rest', [
      { id: 'G-A', status: 'pass' },
      { id: 'G-C', status: 'pass' },
    ]);
    mkdirSync(join(s.input, `${ARTIFACT_PREFIX}browser`));
    expect(mergeReports(s.io)).toBe(1);
    const b = summaryOf(s.io.out).gates.find((g: Entry) => g.id === 'G-B');
    expect(b).toMatchObject({
      status: 'fail',
      blocking: true,
      reason:
        'no CI job reported this gate, so it did not run. browser wrote no readable gauntlet.json.',
    });
    expect(existsSync(join(s.io.out, 'gates', 'G-B.json'))).toBe(false);
  });

  it('fails a gate that more than one job reported, and a gate outside the profile', () => {
    const s = setup();
    job(s.input, 'one', [
      { id: 'G-A', status: 'pass' },
      { id: 'G-B', status: 'pass' },
    ]);
    job(s.input, 'two', [
      { id: 'G-B', status: 'pass' },
      { id: 'G-C', status: 'pass' },
      { id: 'G-N', status: 'pass' },
    ]);
    expect(mergeReports(s.io)).toBe(1);
    const gates = summaryOf(s.io.out).gates as Entry[];
    expect(gates.map((g) => [g.id, g.status, g.reason])).toEqual([
      ['G-A', 'pass', null],
      [
        'G-B',
        'fail',
        'reported by more than one CI job (one, two): each gate runs in exactly one.',
      ],
      ['G-C', 'pass', null],
      ['G-N', 'fail', 'two ran it, but it is not a gate of the pr profile.'],
    ]);
  });

  it('fails when nothing was downloaded at all', () => {
    const s = setup();
    expect(mergeReports(s.io)).toBe(1);
    expect(summaryOf(s.io.out).counts).toEqual({ pass: 0, fail: 3, skip: 0 });
    const odd = join(s.input, `${ARTIFACT_PREFIX}odd`);
    mkdirSync(odd);
    writeFileSync(join(odd, 'gauntlet.json'), '{"gates":"none"}');
    expect(mergeReports(s.io)).toBe(1);
    expect(summaryOf(s.io.out).ciJobs).toEqual([{ name: 'odd', status: 'fail', wallMs: 0 }]);
    s.io.input = join(s.root, 'never-downloaded');
    expect(mergeReports(s.io)).toBe(1);
    expect(summaryOf(s.io.out).ciJobs).toEqual([]);
  });

  it('writes the job summary in CI', () => {
    const s = setup();
    job(s.input, 'all', [
      { id: 'G-A', status: 'pass' },
      { id: 'G-B', status: 'pass' },
      { id: 'G-C', status: 'pass' },
    ]);
    const file = join(s.root, 'summary.md');
    s.io.env = { GITHUB_STEP_SUMMARY: file };
    expect(mergeReports(s.io)).toBe(0);
    const md = readFileSync(file, 'utf8');
    expect(md).toContain('## Gauntlet (pr): PASS (3/3 passed)');
    expect(md).toContain('| all | pass |');
  });
});

describe('the command line', () => {
  const cli = (args: string[], cwd: string) =>
    spawnSync(
      process.execPath,
      [join(import.meta.dirname, '..', 'scripts', 'merge-reports.ts'), ...args],
      {
        cwd,
        encoding: 'utf8',
        env: { PATH: process.env.PATH ?? '' },
      },
    );

  it('merges the downloaded artifacts into the reports folder and exits with the verdict', () => {
    const s = setup();
    job(s.input, 'all', [
      { id: 'G-A', status: 'pass' },
      { id: 'G-B', status: 'pass' },
      { id: 'G-C', status: 'pass' },
    ]);
    const ok = cli(['downloaded', 'reports'], s.root);
    expect(ok.status).toBe(0);
    expect(ok.stdout).toContain('PASS');
    expect(summaryOf(join(s.root, 'reports')).status).toBe('pass');
    job(s.input, 'extra', [{ id: 'G-A', status: 'pass' }]);
    expect(cli(['downloaded', 'reports'], s.root).status).toBe(1);
  });

  it('exits with 2 and the usage without two folders', () => {
    const s = setup();
    const { status, stderr } = cli(['downloaded'], s.root);
    expect(status).toBe(2);
    expect(stderr).toContain(
      'usage: node gates/scripts/merge-reports.ts <downloaded-dir> <reports-dir>',
    );
  });
});
