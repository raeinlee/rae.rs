import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Decision } from '../scripts/impact.ts';
import { ARTIFACT_PREFIX, MERGED_ENGINES, mergeReports } from '../scripts/merge-reports.ts';
import { ENGINES } from '../scripts/playwright-gate.ts';

type Entry = {
  id: string;
  status: string;
  reason?: string | null;
  durationMs?: number;
  result?: Record<string, unknown>;
};

function manifest(id: string, order: number, profiles = ['pr']) {
  return { id, title: `Gate ${id}`, order, blocking: true, profiles, run: ['true'] };
}

/** A repo with three pr gates and a nightly one, and an empty folder of downloaded artifacts. */
function setup(extra: ReturnType<typeof manifest>[] = []) {
  const root = mkdtempSync(join(tmpdir(), 'merge-reports-'));
  const gatesDir = join(root, 'gates', 'gauntlet');
  mkdirSync(gatesDir, { recursive: true });
  for (const m of [
    manifest('G-A', 10),
    manifest('G-B', 20),
    manifest('G-C', 30),
    manifest('G-N', 40, ['nightly']),
    ...extra,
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
/** `run` stamps the summary and every report as the runner does; null leaves them unstamped. */
function job(
  input: string,
  name: string,
  gates: Entry[],
  wallMs = 1000,
  run: string | null = 'r1',
) {
  const stamp = run === null ? {} : { run };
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
  for (const { result, ...g } of full) {
    writeFileSync(
      join(dir, 'gates', `${g.id}.json`),
      JSON.stringify({ ...g, ...stamp, result: result ?? { value: g.id } }),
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
      ...stamp,
      gates: full.map(({ result: _, ...g }) => g),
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

describe('mergeReports with G-SELF split across jobs (ADR-0061)', () => {
  type Selection =
    | { only: string[]; engines?: string[] }
    | { except: string[]; engines?: string[] }
    | { engines: string[] };
  /** A selftest job's report: its selection, and how many of its patches were caught. */
  function selfJob(
    input: string,
    name: string,
    selection: Selection | null,
    [caught, total]: [number, number],
    status = caught === total ? 'pass' : 'fail',
  ) {
    const patches = Array.from({ length: total }, (_, i) => ({
      file: `${name}-${i}.patch`,
      status: i < caught ? 'caught' : 'missed',
    }));
    const skipped = status === 'skip' ? { skipped: 'not a gate-change PR' } : {};
    job(input, name, [
      {
        id: 'G-SELF',
        status,
        reason: status === 'skip' ? 'not a gate-change PR' : null,
        result: {
          value: `${caught} of ${total} patches caught`,
          problems: patches.filter((p) => p.status !== 'caught').map((p) => `${p.file}: missed.`),
          patches: status === 'skip' ? undefined : patches,
          ...(selection ? { selection } : {}),
          ...skipped,
        },
      },
    ]);
  }

  /** Every other gate passed in one job; G-SELF's three jobs are left to each test. */
  function sharded() {
    const s = setup([manifest('G-SELF', 50)]);
    job(s.input, 'rest', [
      { id: 'G-A', status: 'pass' },
      { id: 'G-B', status: 'pass' },
      { id: 'G-C', status: 'pass' },
    ]);
    return s;
  }
  const allThree = (input: string, bc: [number, number] = [2, 2], status?: string) => {
    selfJob(input, 'selftest-a', { only: ['G-A'] }, [1, 1], status);
    selfJob(input, 'selftest-bc', { only: ['G-B', 'G-C'] }, bc, status);
    selfJob(input, 'selftest-rest', { except: ['G-A', 'G-B', 'G-C'] }, [3, 3], status);
  };
  const self = (out: string) =>
    (summaryOf(out).gates as Entry[]).find((g) => g.id === 'G-SELF') as Entry;
  const selfReport = (out: string) =>
    JSON.parse(readFileSync(join(out, 'gates', 'G-SELF.json'), 'utf8'));

  it('passes when every job reported and passed, and counts the patches caught in all', () => {
    const s = sharded();
    allThree(s.input);
    expect(mergeReports(s.io)).toBe(0);
    expect(self(s.io.out)).toMatchObject({ status: 'pass', reason: null, blocking: true });
    const report = selfReport(s.io.out);
    expect(report.result.value).toBe(
      '6 of 6 patches caught (selftest-a 1 of 1, selftest-bc 2 of 2, selftest-rest 3 of 3)',
    );
    expect(report.result.patches).toHaveLength(6);
    expect(report.result.problems).toEqual([]);
    expect(s.output()).toContain('Gauntlet (pr): PASS');
  });

  it('fails, naming the job, when one job failed', () => {
    const s = sharded();
    allThree(s.input, [1, 2]);
    expect(mergeReports(s.io)).toBe(1);
    const detail =
      '5 of 6 patches caught (selftest-a 1 of 1, selftest-bc 1 of 2, selftest-rest 3 of 3); failed: selftest-bc';
    expect(self(s.io.out)).toMatchObject({ status: 'fail', reason: detail });
    const report = selfReport(s.io.out);
    expect(report.result.value).toBe(detail);
    expect(report.result.problems).toEqual(['selftest-bc: selftest-bc-1.patch: missed.']);
  });

  it('is skipped only when every job skipped', () => {
    const s = sharded();
    allThree(s.input, [0, 0], 'skip');
    expect(mergeReports(s.io)).toBe(0);
    expect(self(s.io.out)).toMatchObject({ status: 'skip', reason: 'not a gate-change PR' });
    expect(selfReport(s.io.out).result.skipped).toBe('not a gate-change PR');

    const mixed = sharded();
    selfJob(mixed.input, 'selftest-a', { only: ['G-A'] }, [0, 0], 'skip');
    selfJob(mixed.input, 'selftest-bc', { only: ['G-B', 'G-C'] }, [2, 2]);
    selfJob(mixed.input, 'selftest-rest', { except: ['G-A', 'G-B', 'G-C'] }, [3, 3]);
    expect(mergeReports(mixed.io)).toBe(1);
    expect(self(mixed.io.out)).toMatchObject({
      status: 'fail',
      reason:
        '5 of 5 patches caught (selftest-a 0 of 0, selftest-bc 2 of 2, selftest-rest 3 of 3); skipped in only some jobs: selftest-a',
    });
  });

  it('fails when a job did not report, naming the gates whose patches did not run', () => {
    const s = sharded();
    selfJob(s.input, 'selftest-a', { only: ['G-A'] }, [1, 1]);
    selfJob(s.input, 'selftest-rest', { except: ['G-A', 'G-B', 'G-C'] }, [3, 3]);
    mkdirSync(join(s.input, `${ARTIFACT_PREFIX}selftest-bc`));
    expect(mergeReports(s.io)).toBe(1);
    expect(self(s.io.out).reason).toBe(
      '4 of 4 patches caught (selftest-a 1 of 1, selftest-rest 3 of 3); no job proved the patches for G-B, G-C, so they did not run',
    );
    const noCatchAll = sharded();
    selfJob(noCatchAll.input, 'selftest-a', { only: ['G-A'] }, [1, 1]);
    selfJob(noCatchAll.input, 'selftest-bc', { only: ['G-B', 'G-C'] }, [2, 2]);
    expect(mergeReports(noCatchAll.io)).toBe(1);
    expect(self(noCatchAll.io.out).reason).toMatch(
      /; no catch-all job \(SELFTEST_EXCEPT\) reported, so every other patch did not run$/,
    );
  });

  it('fails when two jobs reported the same patches', () => {
    const s = sharded();
    allThree(s.input);
    selfJob(s.input, 'selftest-a2', { only: ['G-A'] }, [1, 1]);
    selfJob(s.input, 'selftest-rest2', { except: ['G-A', 'G-B', 'G-C'] }, [3, 3]);
    expect(mergeReports(s.io)).toBe(1);
    expect(self(s.io.out).reason).toBe(
      '10 of 10 patches caught (selftest-a 1 of 1, selftest-a2 1 of 1, selftest-bc 2 of 2, selftest-rest 3 of 3, selftest-rest2 3 of 3); ' +
        'more than one catch-all job reported (selftest-rest, selftest-rest2): each patch runs in exactly one job; ' +
        'more than one job proved the patches for G-A (selftest-a, selftest-a2): each patch runs in exactly one job',
    );
  });

  it('fails when a job proves patches the catch-all proves too, or reports no selection beside the others', () => {
    const s = sharded();
    selfJob(s.input, 'selftest-a', { only: ['G-A'] }, [1, 1]);
    selfJob(s.input, 'selftest-bc', { only: ['G-B', 'G-C'] }, [2, 2]);
    selfJob(s.input, 'selftest-rest', { except: ['G-A', 'G-B'] }, [3, 3]);
    selfJob(s.input, 'selftest-full', null, [6, 6]);
    expect(mergeReports(s.io)).toBe(1);
    expect(self(s.io.out).reason).toMatch(
      /; selftest-full reported G-SELF without a patch selection, beside other G-SELF jobs; selftest-bc proved the patches for G-C, which selftest-rest proved too$/,
    );
  });

  it('counts a job whose G-SELF report is missing or has no result as one with no selection', () => {
    const s = sharded();
    allThree(s.input);
    selfJob(s.input, 'selftest-lost', { only: ['G-A'] }, [1, 1]);
    rmSync(join(s.input, `${ARTIFACT_PREFIX}selftest-lost`, 'gates', 'G-SELF.json'));
    selfJob(s.input, 'selftest-bare', { only: ['G-A'] }, [1, 1]);
    writeFileSync(join(s.input, `${ARTIFACT_PREFIX}selftest-bare`, 'gates', 'G-SELF.json'), '{}');
    expect(mergeReports(s.io)).toBe(1);
    expect(self(s.io.out).reason).toContain(
      '(selftest-a 1 of 1, selftest-bare 0 of 0, selftest-bc 2 of 2, selftest-lost 0 of 0, selftest-rest 3 of 3); selftest-bare, selftest-lost reported G-SELF without a patch selection',
    );
    expect(selfReport(s.io.out).result.jobs).toContainEqual({
      job: 'selftest-lost',
      status: 'pass',
      value: null,
    });
  });

  it('skips with no reason when the skipped jobs gave none', () => {
    const s = sharded();
    allThree(s.input, [0, 0], 'skip');
    for (const name of ['selftest-a', 'selftest-bc', 'selftest-rest']) {
      const file = join(s.input, `${ARTIFACT_PREFIX}${name}`, 'gauntlet.json');
      const summary = JSON.parse(readFileSync(file, 'utf8'));
      summary.gates[0].reason = null;
      writeFileSync(file, JSON.stringify(summary));
    }
    expect(mergeReports(s.io)).toBe(0);
    expect(self(s.io.out)).toMatchObject({ status: 'skip', reason: null });
    expect(selfReport(s.io.out).result.skipped).toBeUndefined();
  });

  it('keeps one report with no selection as it is, as when one job runs every patch', () => {
    const s = sharded();
    selfJob(s.input, 'selftest', null, [6, 6]);
    expect(mergeReports(s.io)).toBe(0);
    expect(self(s.io.out)).toMatchObject({ status: 'pass', reason: null });
    expect(selfReport(s.io.out).result.value).toBe('6 of 6 patches caught');
  });

  describe("with G-BDD's patches split by engine (ADR-0091)", () => {
    /** The catch-all and G-A's job; G-BDD's patches are left to each test. */
    function byEngine() {
      const s = sharded();
      selfJob(s.input, 'selftest-a', { only: ['G-A'] }, [1, 1]);
      selfJob(s.input, 'selftest-rest', { except: ['G-A', 'G-BDD'] }, [3, 3]);
      return s;
    }
    const engineJob = (input: string, name: string, engines: string[], selection = {}) =>
      selfJob(input, name, { only: ['G-BDD'], engines, ...selection }, [1, 1]);
    const oneEach = (input: string) => {
      for (const engine of MERGED_ENGINES) engineJob(input, `selftest-bdd-${engine}`, [engine]);
    };

    it("passes when each engine proved the patches in exactly one job, and records each job's engines", () => {
      const s = byEngine();
      oneEach(s.input);
      expect(mergeReports(s.io)).toBe(0);
      expect(self(s.io.out)).toMatchObject({ status: 'pass', reason: null });
      const report = selfReport(s.io.out);
      expect(report.result.value).toBe(
        '7 of 7 patches caught (selftest-a 1 of 1, selftest-bdd-chromium 1 of 1, selftest-bdd-firefox 1 of 1, selftest-bdd-webkit 1 of 1, selftest-rest 3 of 3)',
      );
      expect(report.result.jobs).toContainEqual({
        job: 'selftest-bdd-firefox',
        status: 'pass',
        engines: ['firefox'],
        value: '1 of 1 patches caught',
      });
      expect(report.result.jobs).toContainEqual({
        job: 'selftest-a',
        status: 'pass',
        value: '1 of 1 patches caught',
      });
    });

    it('passes when one job proves G-BDD in two engines and another in the third', () => {
      const s = byEngine();
      engineJob(s.input, 'selftest-bdd-cf', ['chromium', 'firefox']);
      engineJob(s.input, 'selftest-bdd-w', ['webkit']);
      expect(mergeReports(s.io)).toBe(0);
    });

    it("fails when an engine's proof is missing", () => {
      const s = byEngine();
      engineJob(s.input, 'selftest-bdd-chromium', ['chromium']);
      engineJob(s.input, 'selftest-bdd-firefox', ['firefox']);
      mkdirSync(join(s.input, `${ARTIFACT_PREFIX}selftest-bdd-webkit`));
      expect(mergeReports(s.io)).toBe(1);
      expect(self(s.io.out).reason).toMatch(
        /; no job proved the patches for G-BDD in webkit, so they did not run$/,
      );
    });

    it('fails when an engine was proved twice', () => {
      const s = byEngine();
      oneEach(s.input);
      engineJob(s.input, 'selftest-bdd-fw', ['firefox', 'webkit']);
      expect(mergeReports(s.io)).toBe(1);
      expect(self(s.io.out).reason).toMatch(
        /; more than one job proved the patches for G-BDD in firefox \(selftest-bdd-firefox, selftest-bdd-fw\): each patch runs in exactly one job; more than one job proved the patches for G-BDD in webkit \(selftest-bdd-fw, selftest-bdd-webkit\): each patch runs in exactly one job$/,
      );
    });

    it("fails when a per-engine job claims other gates' patches, or has no G-BDD-only selection", () => {
      const s = byEngine();
      oneEach(s.input);
      engineJob(s.input, 'selftest-bdd-and-a', ['chromium'], { only: ['G-BDD', 'G-A'] });
      selfJob(s.input, 'selftest-rest-engines', { except: ['G-B'], engines: ['webkit'] }, [1, 1]);
      selfJob(s.input, 'selftest-engines-only', { engines: ['firefox'] }, [1, 1]);
      expect(mergeReports(s.io)).toBe(1);
      const reason = self(s.io.out).reason as string;
      for (const job of ['selftest-bdd-and-a', 'selftest-rest-engines', 'selftest-engines-only'])
        expect(reason).toContain(
          `${job} proved patches by engine beside a selection other than SELFTEST_ONLY=G-BDD: SELFTEST_ENGINES splits only G-BDD's patches`,
        );
    });

    it('fails when a job proves G-BDD in every engine beside the per-engine jobs', () => {
      const s = byEngine();
      oneEach(s.input);
      selfJob(s.input, 'selftest-bdd', { only: ['G-BDD'] }, [1, 1]);
      expect(mergeReports(s.io)).toBe(1);
      expect(self(s.io.out).reason).toMatch(
        /; selftest-bdd proved the patches for G-BDD in every engine, beside selftest-bdd-chromium, selftest-bdd-firefox, selftest-bdd-webkit, which proved them by engine: each patch runs in exactly one job$/,
      );
    });

    it('fails when the catch-all also proves G-BDD, or leaves it to no job', () => {
      const overlap = sharded();
      selfJob(overlap.input, 'selftest-a', { only: ['G-A'] }, [1, 1]);
      selfJob(overlap.input, 'selftest-rest', { except: ['G-A'] }, [3, 3]);
      oneEach(overlap.input);
      expect(mergeReports(overlap.io)).toBe(1);
      expect(self(overlap.io.out).reason).toMatch(
        /; selftest-bdd-chromium, selftest-bdd-firefox, selftest-bdd-webkit proved the patches for G-BDD, which selftest-rest proved too$/,
      );
      const gap = byEngine();
      expect(mergeReports(gap.io)).toBe(1);
      expect(self(gap.io.out).reason).toMatch(
        /; no job proved the patches for G-BDD, so they did not run$/,
      );
    });

    it('fails when one engine job failed or skipped while the others passed', () => {
      const s = byEngine();
      engineJob(s.input, 'selftest-bdd-chromium', ['chromium']);
      engineJob(s.input, 'selftest-bdd-firefox', ['firefox']);
      selfJob(s.input, 'selftest-bdd-webkit', { only: ['G-BDD'], engines: ['webkit'] }, [0, 1]);
      expect(mergeReports(s.io)).toBe(1);
      expect(self(s.io.out).reason).toMatch(/; failed: selftest-bdd-webkit$/);
    });
  });

  it('fails G-SELF when no job reported it, as any other gate', () => {
    const s = sharded();
    expect(mergeReports(s.io)).toBe(1);
    expect(self(s.io.out).reason).toBe('no CI job reported this gate, so it did not run.');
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

  it('merges another profile when its name follows the folders, as the nightly workflow does', () => {
    const s = setup();
    job(s.input, 'rest', [{ id: 'G-N', status: 'pass' }]);
    const nightly = cli(['downloaded', 'reports', 'nightly'], s.root);
    expect(nightly.status).toBe(0);
    const summary = summaryOf(join(s.root, 'reports'));
    expect(summary.profile).toBe('nightly');
    expect(summary.gates.map((g: Entry) => g.id)).toEqual(['G-N']);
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

describe('mergeReports with G-BDD split by engine (ADR-0089)', () => {
  /** A G-BDD part's report: the engines BDD_ENGINES selected for it, or none, and its verdict. */
  function bddJob(input: string, name: string, engines: string[] | null, status = 'pass') {
    const value = `${engines?.join(', ') ?? 'every engine'} ran`;
    job(input, name, [
      {
        id: 'G-BDD',
        status,
        reason: status === 'fail' ? `${name} failed` : null,
        durationMs: 100 * (engines?.length ?? 3),
        result: {
          value,
          problems: status === 'fail' ? ['bdd-webkit: ran 2 test(s), expected 3.'] : [],
          ...(engines ? { selection: { engines } } : {}),
        },
      },
    ]);
  }

  /** Every other gate passed in one job; G-BDD's parts are left to each test. */
  function split() {
    const s = setup([manifest('G-BDD', 50)]);
    job(s.input, 'rest', [
      { id: 'G-A', status: 'pass' },
      { id: 'G-B', status: 'pass' },
      { id: 'G-C', status: 'pass' },
    ]);
    return s;
  }
  const bdd = (out: string) =>
    (summaryOf(out).gates as Entry[]).find((g) => g.id === 'G-BDD') as Entry;
  const bddReport = (out: string) =>
    JSON.parse(readFileSync(join(out, 'gates', 'G-BDD.json'), 'utf8'));

  it('passes when each engine ran in exactly one job and every job passed, as one G-BDD', () => {
    const s = split();
    bddJob(s.input, 'bdd-chromium', ['chromium']);
    bddJob(s.input, 'bdd-firefox', ['firefox']);
    bddJob(s.input, 'bdd-webkit', ['webkit']);
    expect(mergeReports(s.io)).toBe(0);
    expect(bdd(s.io.out)).toMatchObject({ status: 'pass', reason: null, durationMs: 100 });
    const report = bddReport(s.io.out);
    expect(report.result.value).toBe(
      'bdd-chromium: chromium ran; bdd-firefox: firefox ran; bdd-webkit: webkit ran',
    );
    expect(report.result.problems).toEqual([]);
    expect(report.result.jobs.map((j: { job: string }) => j.job)).toEqual([
      'bdd-chromium',
      'bdd-firefox',
      'bdd-webkit',
    ]);
  });

  it('fails, naming the job and its problems, when one part failed', () => {
    const s = split();
    bddJob(s.input, 'bdd-chromium', ['chromium']);
    bddJob(s.input, 'bdd-firefox', ['firefox']);
    bddJob(s.input, 'bdd-webkit', ['webkit'], 'fail');
    expect(mergeReports(s.io)).toBe(1);
    expect(bdd(s.io.out)).toMatchObject({ status: 'fail', reason: 'failed: bdd-webkit' });
    expect(bddReport(s.io.out).result.problems).toEqual([
      'bdd-webkit: bdd-webkit: ran 2 test(s), expected 3.',
    ]);
  });

  it('fails when no job ran an engine, so its scenarios did not run', () => {
    const s = split();
    bddJob(s.input, 'bdd-chromium', ['chromium']);
    bddJob(s.input, 'bdd-firefox', ['firefox']);
    expect(mergeReports(s.io)).toBe(1);
    expect(bdd(s.io.out).reason).toBe('no job ran G-BDD in webkit, so its scenarios did not run');
  });

  it('fails when two jobs ran the same engine', () => {
    const s = split();
    bddJob(s.input, 'bdd-chromium', ['chromium']);
    bddJob(s.input, 'bdd-firefox', ['firefox', 'webkit']);
    bddJob(s.input, 'bdd-webkit', ['webkit']);
    expect(mergeReports(s.io)).toBe(1);
    expect(bdd(s.io.out).reason).toBe(
      'more than one job ran G-BDD in webkit (bdd-firefox, bdd-webkit): each engine runs in exactly one job',
    );
  });

  it('fails when a job ran every engine beside the parts, and when a part was skipped', () => {
    const s = split();
    bddJob(s.input, 'bdd', null);
    bddJob(s.input, 'bdd-chromium', ['chromium']);
    bddJob(s.input, 'bdd-firefox', ['firefox']);
    bddJob(s.input, 'bdd-webkit', ['webkit'], 'skip');
    expect(mergeReports(s.io)).toBe(1);
    expect(bdd(s.io.out).reason).toBe(
      'bdd reported G-BDD without an engine selection, beside other G-BDD jobs; skipped in only some jobs: bdd-webkit',
    );
  });

  it('counts a part whose G-BDD report is missing as one that ran no engine', () => {
    const s = split();
    bddJob(s.input, 'bdd-chromium', ['chromium']);
    bddJob(s.input, 'bdd-firefox', ['firefox']);
    bddJob(s.input, 'bdd-webkit', ['webkit']);
    rmSync(join(s.input, `${ARTIFACT_PREFIX}bdd-webkit`, 'gates', 'G-BDD.json'));
    expect(mergeReports(s.io)).toBe(1);
    expect(bdd(s.io.out).reason).toBe(
      'bdd-webkit reported G-BDD without an engine selection, beside other G-BDD jobs; no job ran G-BDD in webkit, so its scenarios did not run; bdd-webkit listed it but wrote no report',
    );
    const report = bddReport(s.io.out);
    expect(report.result.value).toContain('bdd-webkit: pass');
    expect(report.result.jobs[2]).toEqual({
      job: 'bdd-webkit',
      status: 'pass',
      engines: null,
      value: null,
    });
  });

  it('keeps one report with no selection as it is, as when one job runs every engine', () => {
    const s = split();
    bddJob(s.input, 'bdd', null);
    expect(mergeReports(s.io)).toBe(0);
    expect(bdd(s.io.out)).toMatchObject({ status: 'pass', reason: null });
    expect(bddReport(s.io.out).result.value).toBe('every engine ran');
  });

  it("checks the same engines G-BDD runs in, without importing the gate's packages", () => {
    expect([...MERGED_ENGINES]).toEqual([...ENGINES]);
    const source = readFileSync(
      join(import.meta.dirname, '..', 'scripts', 'merge-reports.ts'),
      'utf8',
    );
    const imports = [...source.matchAll(/ from '([^']+)';$/gm)].map((m) => m[1]);
    expect(imports.filter((i) => !i?.startsWith('node:'))).toEqual(['../run.mjs']);
  });

  it('fails G-BDD when no job reported it, as any other gate', () => {
    const s = split();
    expect(mergeReports(s.io)).toBe(1);
    expect(bdd(s.io.out).reason).toBe('no CI job reported this gate, so it did not run.');
  });
});

describe('mergeReports without a decision (nightly and local merges)', () => {
  it('merges G-BDD jobs that all skipped as skipped, never as passed', () => {
    const s = setup([manifest('G-BDD', 100)]);
    job(s.input, 'rest', [
      { id: 'G-A', status: 'pass' },
      { id: 'G-B', status: 'pass' },
      { id: 'G-C', status: 'pass' },
    ]);
    for (const e of MERGED_ENGINES)
      job(s.input, `bdd-${e}`, [
        {
          id: 'G-BDD',
          status: 'skip',
          reason: 'nothing to run',
          result: { selection: { engines: [e] }, skipped: 'nothing to run' },
        },
      ]);
    expect(mergeReports(s.io)).toBe(0);
    const g = (summaryOf(s.io.out).gates as Entry[]).find((x) => x.id === 'G-BDD');
    expect(g).toMatchObject({ status: 'skip', reason: 'nothing to run' });
  });
});

describe('mergeReports held to the impact decision (ADR-0116)', () => {
  const decision = (over: Partial<Decision> = {}): Decision => ({
    event: 'pull_request',
    class: 'full',
    reasons: ['src/lib/x.ts: needs every gate'],
    deferred: [{ gate: 'G-SELF', why: 'G-SELF runs nightly', when: 'in the nightly run' }],
    notes: [],
    bddEngines: [...MERGED_ENGINES],
    visualViews: null,
    selftest: false,
    scores: 'master',
    ...over,
  });
  const cosmetic = (over: Partial<Decision> = {}) =>
    decision({
      class: 'cosmetic',
      reasons: ['src/styles/posts.css: spacing only'],
      deferred: [
        { gate: 'G-MUT', why: 'spacing only', when: 'on the push to master' },
        { gate: 'G-REPRO', why: 'spacing only', when: 'on the push to master' },
        { gate: 'G-SELF', why: 'G-SELF runs nightly', when: 'in the nightly run' },
      ],
      bddEngines: ['chromium'],
      visualViews: '^(?:index|posts|posts-.+)$',
      scores: 'floors',
      ...over,
    });
  const views = '^(?:index|posts|posts-.+)$';
  /** A job's artifact as CI's runner writes it: every report stamped with the run's id. */
  const stamped = (input: string, name: string, gates: Entry[], run = 'r1') =>
    job(input, name, gates, 1000, run);

  /** The pr gates CI runs, as this repository names them, with nothing reported yet. */
  function ci() {
    return setup(
      ['G-BDD', 'G-VIS', 'G-MUT', 'G-REPRO', 'G-RATCHET', 'G-SELF'].map((id, i) =>
        manifest(id, 100 + i),
      ),
    );
  }
  const others = [
    { id: 'G-A', status: 'pass' },
    { id: 'G-B', status: 'pass' },
    { id: 'G-C', status: 'pass' },
  ];
  const bddPart = (engine: string) => ({
    id: 'G-BDD',
    status: 'pass',
    result: { value: `${engine} ran`, selection: { engines: [engine] } },
  });
  const vis = (selection?: object) => ({
    id: 'G-VIS',
    status: 'pass',
    result: { value: 'compared', ...(selection ? { selection } : {}) },
  });
  const ratchet = (basis: string) => ({ id: 'G-RATCHET', status: 'pass', result: { basis } });
  const gateOf = (out: string, id: string) =>
    (summaryOf(out).gates as Entry[]).find((g) => g.id === id) as Entry;

  function cosmeticRun(s: ReturnType<typeof ci>) {
    stamped(s.input, 'rest', [...others, ratchet('floors')]);
    stamped(s.input, 'bdd-chromium', [bddPart('chromium')]);
    stamped(s.input, 'pages', [vis({ views })]);
  }

  it('passes a cosmetic run, listing each deferred gate as skipped with why and when it runs', () => {
    const s = ci();
    cosmeticRun(s);
    expect(mergeReports(s.io, 'pr', cosmetic())).toBe(0);
    const summary = summaryOf(s.io.out);
    expect(summary.impact.class).toBe('cosmetic');
    expect(gateOf(s.io.out, 'G-MUT')).toMatchObject({
      status: 'skip',
      reason: 'deferred: spacing only; runs on the push to master.',
    });
    expect(gateOf(s.io.out, 'G-REPRO').status).toBe('skip');
    expect(gateOf(s.io.out, 'G-SELF').status).toBe('skip');
    expect(summary.counts).toMatchObject({ fail: 0, skip: 3 });
  });

  it('fails a deferred gate a job ran anyway: an unexpected shard', () => {
    const s = ci();
    cosmeticRun(s);
    stamped(s.input, 'extra', [{ id: 'G-MUT', status: 'pass' }]);
    expect(mergeReports(s.io, 'pr', cosmetic())).toBe(1);
    expect(gateOf(s.io.out, 'G-MUT').reason).toContain('extra ran it, but this change defers it');
  });

  it("fails when G-BDD ran in other engines than the decision's", () => {
    const s = ci();
    cosmeticRun(s);
    stamped(s.input, 'bdd-webkit', [bddPart('webkit')]);
    expect(mergeReports(s.io, 'pr', cosmetic())).toBe(1);
    expect(gateOf(s.io.out, 'G-BDD').reason).toContain('webkit');
    const full = ci();
    cosmeticRun(full);
    expect(mergeReports(full.io, 'pr', cosmetic({ bddEngines: [...MERGED_ENGINES] }))).toBe(1);
    expect(gateOf(full.io.out, 'G-BDD').reason).toContain('no job ran G-BDD in firefox');
  });

  it("fails when G-VIS compared other views than the decision's, or every view for a cosmetic change", () => {
    for (const selection of [undefined, { views: '^about$' }]) {
      const s = ci();
      stamped(s.input, 'rest', [...others, ratchet('floors')]);
      stamped(s.input, 'bdd-chromium', [bddPart('chromium')]);
      stamped(s.input, 'pages', [vis(selection)]);
      expect(mergeReports(s.io, 'pr', cosmetic())).toBe(1);
      expect(gateOf(s.io.out, 'G-VIS').reason).toContain(views);
    }
  });

  it('fails when G-RATCHET held scores to another basis than the decision, or recorded none', () => {
    for (const basis of ['master', null]) {
      const s = ci();
      const held =
        basis === null ? { id: 'G-RATCHET', status: 'pass', result: {} } : ratchet(basis);
      stamped(s.input, 'rest', [...others, held]);
      stamped(s.input, 'bdd-chromium', [bddPart('chromium')]);
      stamped(s.input, 'pages', [vis({ views })]);
      expect(mergeReports(s.io, 'pr', cosmetic())).toBe(1);
      expect(gateOf(s.io.out, 'G-RATCHET').reason).toContain('floors');
    }
  });

  it('accepts one G-BDD report of every engine only when the decision runs every engine', () => {
    const whole = { id: 'G-BDD', status: 'pass', result: { value: 'every engine ran' } };
    const s = ci();
    stamped(s.input, 'rest', [...others, ratchet('master'), { id: 'G-MUT', status: 'pass' }]);
    stamped(s.input, 'repro', [{ id: 'G-REPRO', status: 'pass' }]);
    stamped(s.input, 'bdd', [whole]);
    stamped(s.input, 'pages', [vis()]);
    expect(mergeReports(s.io, 'pr', decision())).toBe(0);
    const c = ci();
    stamped(c.input, 'rest', [...others, ratchet('floors')]);
    stamped(c.input, 'bdd', [whole]);
    stamped(c.input, 'pages', [vis({ views })]);
    expect(mergeReports(c.io, 'pr', cosmetic())).toBe(1);
    expect(gateOf(c.io.out, 'G-BDD').reason).toBe(
      'one job ran every engine, but this change selects chromium',
    );
  });

  it("keeps a gate's own failure beside a mismatch with the decision", () => {
    const s = ci();
    stamped(s.input, 'rest', [...others, ratchet('floors')]);
    stamped(s.input, 'bdd-chromium', [bddPart('chromium')]);
    stamped(s.input, 'pages', [
      { id: 'G-VIS', status: 'fail', reason: 'pixels differ', result: {} },
    ]);
    expect(mergeReports(s.io, 'pr', cosmetic())).toBe(1);
    expect(gateOf(s.io.out, 'G-VIS').reason).toBe(
      `pixels differ; compared every view, but this change selects the views matching ${views}`,
    );
  });

  it('fails a full change whose mutation or reproducibility gate no job ran: a missing selected gate', () => {
    const s = ci();
    stamped(s.input, 'rest', [...others, ratchet('master')]);
    for (const e of MERGED_ENGINES) stamped(s.input, `bdd-${e}`, [bddPart(e)]);
    stamped(s.input, 'pages', [vis()]);
    expect(mergeReports(s.io, 'pr', decision())).toBe(1);
    expect(gateOf(s.io.out, 'G-MUT').reason).toContain('no CI job reported this gate');
    expect(gateOf(s.io.out, 'G-REPRO').status).toBe('fail');
    expect(gateOf(s.io.out, 'G-SELF').status).toBe('skip');
  });

  it('fails an incomplete or stale job report: a gate listed without its report, or from another run', () => {
    const s = ci();
    cosmeticRun(s);
    const rest = join(s.input, `${ARTIFACT_PREFIX}rest`);
    const summary = JSON.parse(readFileSync(join(rest, 'gauntlet.json'), 'utf8'));
    writeFileSync(join(rest, 'gauntlet.json'), JSON.stringify({ ...summary, run: 'r1' }));
    for (const id of ['G-A', 'G-B', 'G-RATCHET']) {
      const file = join(rest, 'gates', `${id}.json`);
      writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), run: 'r1' }));
    }
    const c = join(rest, 'gates', 'G-C.json');
    writeFileSync(c, JSON.stringify({ ...JSON.parse(readFileSync(c, 'utf8')), run: 'r0' }));
    const r = join(rest, 'gates', 'G-RATCHET.json');
    const { run: _, ...unstamped } = JSON.parse(readFileSync(r, 'utf8'));
    writeFileSync(r, JSON.stringify(unstamped));
    rmSync(join(rest, 'gates', 'G-B.json'));
    expect(mergeReports(s.io, 'pr', cosmetic())).toBe(1);
    expect(gateOf(s.io.out, 'G-A').status).toBe('pass');
    expect(gateOf(s.io.out, 'G-B').reason).toContain('rest listed it but wrote no report');
    expect(gateOf(s.io.out, 'G-C').reason).toBe("rest's report is from another run (r0, not r1)");
    expect(gateOf(s.io.out, 'G-RATCHET').reason).toBe(
      "rest's report is from another run (none, not r1)",
    );
    writeFileSync(c, '{');
    mergeReports(s.io, 'pr', cosmetic());
    expect(gateOf(s.io.out, 'G-C').reason).toBe("rest's report is not readable");
  });

  it('fails a selected gate that skipped: the only Chromium G-BDD job of a cosmetic run', () => {
    const s = ci();
    stamped(s.input, 'rest', [...others, ratchet('floors')]);
    stamped(s.input, 'pages', [vis({ views })]);
    stamped(s.input, 'bdd-chromium', [
      {
        id: 'G-BDD',
        status: 'skip',
        reason: 'nothing to run',
        result: { selection: { engines: ['chromium'] }, skipped: 'nothing to run' },
      },
    ]);
    expect(mergeReports(s.io, 'pr', cosmetic())).toBe(1);
    expect(gateOf(s.io.out, 'G-BDD')).toMatchObject({
      status: 'fail',
      reason: 'this change selects it, but it skipped (nothing to run)',
    });
  });

  it('fails any selected gate that skipped, and keeps every deferral a skip', () => {
    const s = ci();
    stamped(s.input, 'rest', [...others, ratchet('master'), { id: 'G-MUT', status: 'pass' }]);
    stamped(s.input, 'repro', [{ id: 'G-REPRO', status: 'skip' }]);
    for (const e of MERGED_ENGINES) stamped(s.input, `bdd-${e}`, [bddPart(e)]);
    stamped(s.input, 'pages', [{ id: 'G-VIS', status: 'skip', reason: 'runs on linux only' }]);
    expect(mergeReports(s.io, 'pr', decision())).toBe(1);
    expect(gateOf(s.io.out, 'G-VIS').reason).toBe(
      'this change selects it, but it skipped (runs on linux only)',
    );
    expect(gateOf(s.io.out, 'G-REPRO').reason).toBe(
      'this change selects it, but it skipped (no reason given)',
    );
    expect(gateOf(s.io.out, 'G-SELF')).toMatchObject({ status: 'skip' });
    const g = ci();
    stamped(g.input, 'rest', [...others, ratchet('master'), { id: 'G-MUT', status: 'pass' }]);
    stamped(g.input, 'repro', [{ id: 'G-REPRO', status: 'pass' }]);
    for (const e of MERGED_ENGINES) stamped(g.input, `bdd-${e}`, [bddPart(e)]);
    stamped(g.input, 'pages', [vis()]);
    stamped(g.input, 'selftest', [{ id: 'G-SELF', status: 'skip', reason: 'no label' }]);
    expect(mergeReports(g.io, 'pr', decision({ deferred: [], selftest: true }))).toBe(1);
    expect(gateOf(g.io.out, 'G-SELF').reason).toBe(
      'this change selects it, but it skipped (no label)',
    );
  });

  it('fails a job whose summary has no run id, with or without a decision, and accepts each job its own: a rerun of one job', () => {
    const s = ci();
    stamped(s.input, 'rest', [...others, ratchet('floors')]);
    stamped(s.input, 'bdd-chromium', [bddPart('chromium')]);
    job(s.input, 'pages', [vis({ views })], 1000, null);
    expect(mergeReports(s.io, 'pr', cosmetic())).toBe(1);
    expect(gateOf(s.io.out, 'G-VIS').reason).toBe("pages's summary has no run id");
    const nightly = setup();
    job(nightly.input, 'rest', [
      { id: 'G-A', status: 'pass' },
      { id: 'G-B', status: 'pass' },
    ]);
    job(nightly.input, 'other', [{ id: 'G-C', status: 'pass' }], 1000, null);
    expect(mergeReports(nightly.io)).toBe(1);
    expect(summaryOf(nightly.io.out).gates.find((g: Entry) => g.id === 'G-C').reason).toBe(
      "other's summary has no run id",
    );
    const rerun = ci();
    stamped(rerun.input, 'rest', [...others, ratchet('floors')], 'r1');
    stamped(rerun.input, 'bdd-chromium', [bddPart('chromium')], 'r2');
    stamped(rerun.input, 'pages', [vis({ views })], 'r3');
    expect(mergeReports(rerun.io, 'pr', cosmetic())).toBe(0);
  });

  it('reads the decision from a file named after the profile, and fails when it cannot', () => {
    const s = ci();
    cosmeticRun(s);
    const file = join(s.root, 'impact.json');
    writeFileSync(file, JSON.stringify(cosmetic()));
    const run = (args: string[]) =>
      spawnSync(
        process.execPath,
        [join(import.meta.dirname, '..', 'scripts', 'merge-reports.ts'), ...args],
        { cwd: s.root, encoding: 'utf8', env: { PATH: process.env.PATH ?? '' } },
      );
    expect(run(['downloaded', 'reports', 'pr', file]).status).toBe(0);
    expect(run(['downloaded', 'reports', 'pr']).status).toBe(1);
    writeFileSync(file, '{');
    const broken = run(['downloaded', 'reports', 'pr', file]);
    expect(broken.status).toBe(1);
    expect(broken.stderr).toContain('impact');
  });
});
