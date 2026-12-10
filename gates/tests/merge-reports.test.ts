import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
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
  for (const { result, ...g } of full) {
    writeFileSync(
      join(dir, 'gates', `${g.id}.json`),
      JSON.stringify({ ...g, result: result ?? { value: g.id } }),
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
      'bdd-webkit reported G-BDD without an engine selection, beside other G-BDD jobs; no job ran G-BDD in webkit, so its scenarios did not run',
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
