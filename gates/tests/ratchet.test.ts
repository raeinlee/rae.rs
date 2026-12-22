import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  type Baseline,
  fetchMasterBaseline,
  floorComparison,
  metricsFromReports,
  omittedFrom,
  type RatchetPart,
  ratchetGate,
  realGh,
  scoreComparison,
  thresholdProblems,
} from '../scripts/ratchet.ts';
import type { Thresholds } from '../scripts/thresholds.ts';
import { gitRepo } from './git-repo.ts';

function thresholds(over: Partial<Thresholds> = {}): Thresholds {
  return {
    limits: {
      'coverage.lib.lines': { value: 98, direction: 'min', unit: '%', source: 's' },
      'js.home': { value: 12, direction: 'max', unit: 'kB', source: 's' },
      'bench.torusTarget': { value: 4, direction: 'max', unit: 'ms', source: 's', blocking: false },
    },
    trace: { enforcedMilestones: ['M0'] },
    ...over,
  };
}

function withLimit(id: string, change: object): Thresholds {
  const t = structuredClone(thresholds());
  t.limits[id] = { ...t.limits[id], ...change } as Thresholds['limits'][string];
  return t;
}

describe('thresholdProblems', () => {
  it('passes identical files', () => {
    expect(thresholdProblems(thresholds(), thresholds())).toEqual([]);
  });

  it('fails when a min limit falls', () => {
    const problems = thresholdProblems(
      thresholds(),
      withLimit('coverage.lib.lines', { value: 97 }),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('coverage.lib.lines');
  });

  it('fails when a max limit rises', () => {
    expect(thresholdProblems(thresholds(), withLimit('js.home', { value: 12.5 }))).toHaveLength(1);
  });

  it('passes when limits get stricter', () => {
    const head = withLimit('coverage.lib.lines', { value: 99 });
    head.limits['js.home'] = { ...head.limits['js.home'], value: 10 } as never;
    expect(thresholdProblems(thresholds(), head)).toEqual([]);
  });

  it('fails when a limit changes direction', () => {
    expect(
      thresholdProblems(thresholds(), withLimit('js.home', { direction: 'min' })),
    ).toHaveLength(1);
  });

  it('fails when a blocking limit becomes a warning', () => {
    expect(thresholdProblems(thresholds(), withLimit('js.home', { blocking: false }))).toHaveLength(
      1,
    );
  });

  it('passes when a warning becomes blocking', () => {
    expect(
      thresholdProblems(thresholds(), withLimit('bench.torusTarget', { blocking: true })),
    ).toEqual([]);
  });

  it('fails when a limit is removed', () => {
    const head = structuredClone(thresholds());
    delete head.limits['js.home'];
    expect(thresholdProblems(thresholds(), head)[0]).toContain('js.home');
  });

  it('passes when a limit is added', () => {
    const head = withLimit('js.new', { value: 1, direction: 'max', unit: 'kB', source: 's' });
    expect(thresholdProblems(thresholds(), head)).toEqual([]);
  });

  it('fails when trace.enforcedMilestones shrinks', () => {
    const base = thresholds({ trace: { enforcedMilestones: ['M0', 'M1'] } });
    const head = thresholds({ trace: { enforcedMilestones: ['M0'] } });
    expect(thresholdProblems(base, head)[0]).toContain('M1');
  });

  it('passes when trace.enforcedMilestones grows', () => {
    const head = thresholds({ trace: { enforcedMilestones: ['M0', 'M1'] } });
    expect(thresholdProblems(thresholds(), head)).toEqual([]);
  });

  it('fails when trace.enforcedMilestones loses a milestone', () => {
    const base = thresholds({ trace: { enforcedMilestones: ['M0', 'M1'] } });
    expect(thresholdProblems(base, thresholds())).toEqual([
      'trace.enforcedMilestones no longer lists M1.',
    ]);
  });
});

describe('scoreComparison', () => {
  it('passes equal and higher scores', () => {
    const r = scoreComparison(
      { 'coverage.repo.lines': 97.93, 'mutation.chain': 90 },
      { 'coverage.repo.lines': 97.93, 'mutation.chain': 95 },
    );
    expect(r).toEqual({ problems: [], skipped: [] });
  });

  it('fails a score below master', () => {
    const r = scoreComparison({ 'coverage.repo.lines': 97.93 }, { 'coverage.repo.lines': 97.92 });
    expect(r.problems).toHaveLength(1);
    expect(r.problems[0]).toContain('97.92');
    expect(r.problems[0]).toContain('97.93');
  });

  it('skips, visibly, a score master has but this run did not measure', () => {
    const r = scoreComparison({ 'mutation.ec': 91 }, {});
    expect(r.problems).toEqual([]);
    expect(r.skipped[0]).toContain('mutation.ec');
  });

  it('fails a score master has that this run should have measured, unless it is omitted', () => {
    const omitted = (id: string) => (id === 'mutation.ec' ? 'G-MUT is not part of this run' : null);
    const r = scoreComparison({ 'mutation.ec': 91, 'mutation.chain': 90 }, {}, omitted);
    expect(r.problems).toEqual(['mutation.chain: master has a score, but this run measured none.']);
    expect(r.skipped).toEqual(['mutation.ec: G-MUT is not part of this run.']);
  });

  it('skips, visibly, a score master has no record of', () => {
    const r = scoreComparison({}, { 'mutation.bloom': 85 });
    expect(r.problems).toEqual([]);
    expect(r.skipped[0]).toContain('mutation.bloom');
  });
});

describe('floorComparison', () => {
  const t = thresholds();

  it('passes a score at or above its floor', () => {
    expect(floorComparison(t, { 'coverage.lib.lines': 98 })).toEqual({ problems: [], skipped: [] });
  });

  it('fails a score below its floor, naming both', () => {
    const r = floorComparison(t, { 'coverage.lib.lines': 97.99 });
    expect(r.problems).toHaveLength(1);
    expect(r.problems[0]).toContain('97.99');
    expect(r.problems[0]).toContain('98');
  });

  it('skips, visibly, a score with no floor', () => {
    const r = floorComparison(t, { 'mutation.bloom': 10 });
    expect(r.problems).toEqual([]);
    expect(r.skipped[0]).toContain('mutation.bloom');
  });

  it('does not treat a max limit or a warning as a floor', () => {
    const r = floorComparison(
      thresholds({
        limits: {
          'coverage.repo.lines': { value: 90, direction: 'max', unit: '%', source: 's' },
          'mutation.ec': { value: 90, direction: 'min', unit: '%', source: 's', blocking: false },
        },
      }),
      { 'coverage.repo.lines': 99, 'mutation.ec': 1 },
    );
    expect(r.problems).toEqual([]);
    expect(r.skipped).toHaveLength(2);
  });
});

function writeReports(dir: string, cov: object | null, mut: object | null): void {
  mkdirSync(join(dir, 'gates'), { recursive: true });
  if (cov)
    writeFileSync(join(dir, 'gates/G-COV.json'), JSON.stringify({ result: { metrics: cov } }));
  if (mut)
    writeFileSync(join(dir, 'gates/G-MUT.json'), JSON.stringify({ result: { metrics: mut } }));
}

describe('metricsFromReports', () => {
  it('reads coverage and mutation metrics from the gate reports', () => {
    const dir = gitRepo({});
    writeReports(dir, { 'coverage.lib.lines': 100, files: 3 }, { 'mutation.chain': 92.5 });
    expect(metricsFromReports(dir)).toEqual({ 'coverage.lib.lines': 100, 'mutation.chain': 92.5 });
  });

  it('returns what it finds when a report is missing or has no result', () => {
    const dir = gitRepo({});
    writeReports(dir, null, null);
    writeFileSync(join(dir, 'gates/G-MUT.json'), JSON.stringify({ result: null }));
    expect(metricsFromReports(dir)).toEqual({});
  });
});

const THRESHOLDS = JSON.stringify(thresholds(), null, 2);

function repoWithThresholds(headText: string, baseText = THRESHOLDS) {
  const root = gitRepo({ 'gates/thresholds.json': baseText });
  const run = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
      cwd: root,
      encoding: 'utf8',
    }).trim();
  run('commit', '-qm', 'base');
  const base = run('rev-parse', 'HEAD');
  writeFileSync(join(root, 'gates/thresholds.json'), headText);
  const event = join(root, '.event.json');
  writeFileSync(event, JSON.stringify({ pull_request: { labels: [], base: { sha: base } } }));
  return { root, event };
}

function runGate(
  headText: string,
  baseline: Baseline | null,
  head: object = {},
  part: RatchetPart = 'all',
) {
  const { root, event } = repoWithThresholds(headText);
  writeReports(join(root, 'reports'), head, {});
  const out: string[] = [];
  const resultFile = join(root, '.result.json');
  let fetched = 0;
  const code = ratchetGate(
    {
      root,
      env: { GITHUB_EVENT_PATH: event },
      resultFile,
      write: (t) => out.push(t),
      fetchBaseline: () => {
        fetched += 1;
        return baseline;
      },
    },
    part,
  );
  const result = JSON.parse(readFileSync(resultFile, 'utf8'));
  return { code, out: out.join(''), result, fetched };
}

const BASELINE: Baseline = { run: 'run 1', metrics: { 'coverage.lib.lines': 99 } };

describe('ratchetGate', () => {
  it('passes when thresholds match master and scores hold', () => {
    const { code, result } = runGate(THRESHOLDS, BASELINE, { 'coverage.lib.lines': 99 });
    expect(code).toBe(0);
    expect(result.problems).toEqual([]);
    expect(result.baseline).toBe('run 1');
  });

  it('fails when a coverage threshold is lowered (the §6.4 patch)', () => {
    const lowered = JSON.stringify(withLimit('coverage.lib.lines', { value: 97 }));
    const { code, out } = runGate(lowered, BASELINE, { 'coverage.lib.lines': 99 });
    expect(code).toBe(1);
    expect(out).toContain('coverage.lib.lines');
  });

  it('fails when a measured score drops below master', () => {
    const { code } = runGate(THRESHOLDS, BASELINE, { 'coverage.lib.lines': 98.5 });
    expect(code).toBe(1);
  });

  it('fails when master has no baseline run and a score is below its floor', () => {
    const { code, result } = runGate(THRESHOLDS, null, { 'coverage.lib.lines': 97 });
    expect(code).toBe(1);
    expect(result.problems[0]).toContain('coverage.lib.lines');
    expect(result).toMatchObject({ baseline: null, fallback: 'thresholds' });
  });

  it("checks the floors in master's thresholds, visibly, when master has no successful run", () => {
    const { code, out, result } = runGate(
      THRESHOLDS,
      null,
      { 'coverage.lib.lines': 98.5, 'coverage.repo.lines': 50 },
      'scores',
    );
    expect(code).toBe(0);
    expect(out).toContain(
      'no baseline: master has no successful gauntlet run; checked 2 scores against the gates/thresholds.json floors on master',
    );
    expect(out).toContain('skipped: coverage.repo.lines');
    expect(result).toMatchObject({ baseline: null, fallback: 'thresholds', problems: [] });
    expect(result.skipped[0]).toContain('coverage.repo.lines');
  });

  it("takes the floors from master's thresholds, not this branch's", () => {
    const lowered = JSON.stringify(withLimit('coverage.lib.lines', { value: 97 }));
    const { code } = runGate(lowered, null, { 'coverage.lib.lines': 97.5 }, 'scores');
    expect(code).toBe(1);
  });

  it('records no fallback when master has a baseline', () => {
    const { result } = runGate(THRESHOLDS, BASELINE, { 'coverage.lib.lines': 99 }, 'scores');
    expect(result).toMatchObject({ baseline: 'run 1', fallback: null });
  });

  it('fails when the thresholds file does not parse', () => {
    expect(runGate('{', BASELINE).code).toBe(1);
  });

  /** G-RATCHET's thresholds step, with master's file holding `baseText`. */
  function thresholdsStep(headText: string, baseText: string) {
    const { root, event } = repoWithThresholds(headText, baseText);
    const out: string[] = [];
    const code = ratchetGate(
      {
        root,
        env: { GITHUB_EVENT_PATH: event },
        resultFile: undefined,
        write: (t) => out.push(t),
        fetchBaseline: () => null,
      },
      'thresholds',
    );
    return { code, out: out.join('') };
  }

  it("reads only the limits and milestones of master's thresholds, so a retired section passes", () => {
    const retired = JSON.stringify({ ...thresholds(), mock: { enforceOnRepo: false } });
    expect(thresholdsStep(THRESHOLDS, retired).code).toBe(0);
    const lowered = JSON.stringify(withLimit('coverage.lib.lines', { value: 97 }));
    expect(thresholdsStep(lowered, retired).code).toBe(1);
  });

  it("still fails when master's limits or milestones are malformed", () => {
    const { code, out } = thresholdsStep(THRESHOLDS, JSON.stringify({ limits: {}, trace: {} }));
    expect(code).toBe(1);
    expect(out).toContain('enforcedMilestones');
    expect(thresholdsStep(THRESHOLDS, 'null').code).toBe(1);
  });

  it('fails when there is no master to compare with', () => {
    const root = gitRepo({ 'gates/thresholds.json': THRESHOLDS });
    const out: string[] = [];
    const io = { root, env: {}, resultFile: undefined, write: (t: string) => out.push(t) };
    expect(ratchetGate({ ...io, fetchBaseline: () => null }, 'thresholds')).toBe(1);
    expect(out.join('')).toContain('no gates/thresholds.json on master to compare with.');
  });

  it("fails the floor check when master's thresholds can't be read and there is no baseline", () => {
    const { root, event } = repoWithThresholds(THRESHOLDS, '{');
    const out: string[] = [];
    const code = ratchetGate(
      {
        root,
        env: { GITHUB_EVENT_PATH: event },
        resultFile: undefined,
        write: (t) => out.push(t),
        fetchBaseline: () => null,
      },
      'scores',
    );
    expect(code).toBe(1);
    expect(out.join('')).toContain('JSON');
  });

  it('checks only the thresholds when asked, without reading master’s scores', () => {
    const lowered = JSON.stringify(withLimit('coverage.lib.lines', { value: 97 }));
    const bad = runGate(lowered, null, {}, 'thresholds');
    expect(bad.code).toBe(1);
    expect(bad.fetched).toBe(0);
    expect(bad.out).toContain('ratchet (thresholds): FAIL.');
    const good = runGate(THRESHOLDS, null, { 'coverage.lib.lines': 1 }, 'thresholds');
    expect(good.code).toBe(0);
    expect(good.result).toMatchObject({ value: 'thresholds against master', problems: [] });
  });

  it('compares only the scores when asked, ignoring the thresholds', () => {
    const lowered = JSON.stringify(withLimit('coverage.lib.lines', { value: 97 }));
    const held = runGate(lowered, BASELINE, { 'coverage.lib.lines': 99 }, 'scores');
    expect(held.code).toBe(0);
    expect(held.result).toMatchObject({ baseline: 'run 1', problems: [] });
    expect(held.out).toContain('ratchet (scores): PASS.');
    expect(runGate(THRESHOLDS, BASELINE, { 'coverage.lib.lines': 98 }, 'scores').code).toBe(1);
    expect(runGate(THRESHOLDS, null, { 'coverage.lib.lines': 97 }, 'scores').code).toBe(1);
  });

  it('adds to what earlier steps wrote to the result file', () => {
    const { root, event } = repoWithThresholds(THRESHOLDS);
    writeReports(join(root, 'reports'), { 'coverage.lib.lines': 99 }, {});
    const resultFile = join(root, '.result.json');
    const io = {
      root,
      env: { GITHUB_EVENT_PATH: event },
      resultFile,
      write: () => {},
      fetchBaseline: () => BASELINE,
    };
    ratchetGate(io, 'thresholds');
    ratchetGate(io, 'scores');
    expect(JSON.parse(readFileSync(resultFile, 'utf8'))).toMatchObject({
      value: expect.stringMatching(/^thresholds against master; 1 scores against master run 1$/),
      problems: [],
      baseline: 'run 1',
    });
  });
});

describe('fetchMasterBaseline', () => {
  it("reads the scores from master's latest successful run", () => {
    const calls: string[][] = [];
    const gh = (args: string[]) => {
      calls.push(args);
      if (args[1] === 'list') return JSON.stringify([{ databaseId: 42, headSha: 'abcdef123' }]);
      const dir = args[args.indexOf('--dir') + 1] as string;
      writeReports(dir, { 'coverage.repo.lines': 97.5 }, { 'mutation.chain': 91 });
      return '';
    };
    expect(fetchMasterBaseline('.', gh)).toEqual({
      run: 'run 42 (abcdef1)',
      metrics: { 'coverage.repo.lines': 97.5, 'mutation.chain': 91 },
    });
    expect(calls[0]).toEqual(expect.arrayContaining(['master', 'push', 'success']));
    expect(calls[1]).toEqual(expect.arrayContaining(['42', 'gauntlet-reports']));
  });

  it('returns null when master has no successful run', () => {
    expect(fetchMasterBaseline('.', () => '[]')).toBeNull();
  });
});

describe('ratchetGate without gh', () => {
  it('fails, naming the cause, when reading the baseline throws', () => {
    const { root, event } = repoWithThresholds(THRESHOLDS);
    const out: string[] = [];
    const code = ratchetGate({
      root,
      env: { GITHUB_EVENT_PATH: event },
      resultFile: undefined,
      write: (t) => out.push(t),
      fetchBaseline: () => {
        throw new Error('gh: not logged in');
      },
    });
    expect(code).toBe(1);
    expect(out.join('')).toContain('not logged in');
  });

  it('fails when the base has no thresholds file', () => {
    const root = gitRepo({ 'a.txt': 'a' });
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'b'], {
      cwd: root,
    });
    const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
    const event = join(root, '.event.json');
    writeFileSync(event, JSON.stringify({ pull_request: { base: { sha } } }));
    const code = ratchetGate({
      root,
      env: { GITHUB_EVENT_PATH: event },
      resultFile: undefined,
      write: () => {},
      fetchBaseline: () => BASELINE,
    });
    expect(code).toBe(1);
  });
});

/** Gate reports written by one run of the runner, each recording the run's id. */
function writeRunReports(dir: string, reports: Record<string, { run: string; metrics: object }>) {
  mkdirSync(join(dir, 'gates'), { recursive: true });
  for (const [id, r] of Object.entries(reports))
    writeFileSync(
      join(dir, 'gates', `${id}.json`),
      JSON.stringify({ run: r.run, result: { metrics: r.metrics } }),
    );
}

describe('scores in a run of the runner (ADR-0116)', () => {
  const MASTER: Baseline = {
    run: 'run 7',
    metrics: { 'coverage.lib.lines': 99, 'mutation.chain': 93 },
  };

  function scores(
    reports: Record<string, { run: string; metrics: object }>,
    env: Record<string, string>,
    basis: 'floors' | 'master' = 'master',
  ) {
    const { root, event } = repoWithThresholds(THRESHOLDS);
    writeRunReports(join(root, 'reports'), reports);
    const out: string[] = [];
    const resultFile = join(root, '.result.json');
    let fetched = 0;
    const code = ratchetGate(
      {
        root,
        env: { GITHUB_EVENT_PATH: event, GAUNTLET_RUN: 'r1', ...env },
        resultFile,
        write: (t) => out.push(t),
        fetchBaseline: () => {
          fetched += 1;
          return MASTER;
        },
        scoresBasis: () => basis,
      },
      'scores',
    );
    return {
      code,
      out: out.join(''),
      result: JSON.parse(readFileSync(resultFile, 'utf8')),
      fetched,
    };
  }
  const cov = (value: number, run = 'r1') => ({ run, metrics: { 'coverage.lib.lines': value } });
  const mut = (value: number, run = 'r1') => ({ run, metrics: { 'mutation.chain': value } });

  it('reads only the reports of the run it is part of', () => {
    const dir = gitRepo({});
    writeRunReports(dir, { 'G-COV': cov(99), 'G-MUT': mut(95, 'r0') });
    expect(metricsFromReports(dir, 'r1')).toEqual({ 'coverage.lib.lines': 99 });
    expect(metricsFromReports(dir)).toEqual({ 'coverage.lib.lines': 99, 'mutation.chain': 95 });
  });

  it('lists a score whose gate this run left out as not measured, and passes', () => {
    const r = scores({ 'G-COV': cov(99) }, { GAUNTLET_GATES: 'G-COV,G-RATCHET' });
    expect(r.code).toBe(0);
    expect(r.out).toContain('skipped: mutation.chain: G-MUT is not part of this run');
  });

  it('fails a score master has when its gate ran and reported none: missing data is no omission', () => {
    const r = scores({ 'G-COV': cov(99) }, { GAUNTLET_GATES: 'G-COV,G-MUT,G-RATCHET' });
    expect(r.code).toBe(1);
    expect(r.result.problems[0]).toContain('mutation.chain');
  });

  it('never counts a stale mutation result from an earlier run', () => {
    const r = scores(
      { 'G-COV': cov(99), 'G-MUT': mut(99, 'r0') },
      { GAUNTLET_GATES: 'G-COV,G-MUT,G-RATCHET' },
    );
    expect(r.code).toBe(1);
    expect(r.result.problems.join(' ')).toContain('mutation.chain');
  });

  it("holds a proven cosmetic change to the floors, without master's best, and says so", () => {
    const r = scores({ 'G-COV': cov(98.5) }, { GAUNTLET_GATES: 'G-COV,G-RATCHET' }, 'floors');
    expect(r.code).toBe(0);
    expect(r.result.basis).toBe('floors');
    expect(r.fetched).toBe(0);
    expect(r.out).toContain('G-MUT is not part of this run');
  });

  it('names every scored gate left out of a cosmetic run, and none without a list of its gates', () => {
    const listed = scores({ 'G-COV': cov(99) }, { GAUNTLET_GATES: 'G-COV' }, 'floors');
    expect(listed.result.skipped).toContain('mutation.*: G-MUT is not part of this run.');
    const unlisted = scores({ 'G-COV': cov(99) }, {}, 'floors');
    expect(unlisted.result.skipped.join(' ')).not.toContain('not part of this run');
    expect(omittedFrom('G-COV')('lighthouse.performance')).toBeNull();
    expect(omittedFrom(undefined)('mutation.chain')).toBeNull();
  });

  it("fails a cosmetic run when master's thresholds can't be read", () => {
    const root = gitRepo({ 'a.txt': 'a' });
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'b'], {
      cwd: root,
    });
    const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
    const event = join(root, '.event.json');
    writeFileSync(event, JSON.stringify({ pull_request: { base: { sha } } }));
    const code = ratchetGate(
      {
        root,
        env: { GITHUB_EVENT_PATH: event },
        resultFile: undefined,
        write: () => {},
        fetchBaseline: () => MASTER,
        scoresBasis: () => 'floors',
      },
      'scores',
    );
    expect(code).toBe(1);
  });

  it('fails a cosmetic run whose G-COV ran but measured none, only some or only stale scores of its floors', () => {
    const gates = { GAUNTLET_GATES: 'G-COV,G-RATCHET' };
    const partial = { run: 'r1', metrics: { 'coverage.repo.lines': 99 } };
    for (const reports of [{}, { 'G-COV': partial }, { 'G-COV': cov(99, 'r0') }]) {
      const r = scores(reports, gates, 'floors');
      expect(r.code, JSON.stringify(reports)).toBe(1);
      expect(r.result.problems).toContain(
        'coverage.lib.lines: G-COV is part of this run, but it measured no score for this floor.',
      );
    }
  });

  it('fails the no-baseline fallback the same way when G-COV measured nothing', () => {
    const { code, result } = runGate(THRESHOLDS, null, {}, 'scores');
    expect(code).toBe(1);
    expect(result.problems).toContain(
      'coverage.lib.lines: G-COV is part of this run, but it measured no score for this floor.',
    );
  });

  it('keeps a legitimate omission: no coverage floor is required when G-COV is not part of the run', () => {
    const r = scores({}, { GAUNTLET_GATES: 'G-RATCHET' }, 'floors');
    expect(r.code).toBe(0);
    expect(r.result.skipped).toContain('coverage.*: G-COV is not part of this run.');
  });

  it('still fails a cosmetic change below a floor', () => {
    const r = scores({ 'G-COV': cov(97.9) }, { GAUNTLET_GATES: 'G-COV,G-RATCHET' }, 'floors');
    expect(r.code).toBe(1);
  });

  it('fails the same drop on any other change: protected scores never fall below master', () => {
    const r = scores(
      { 'G-COV': cov(98.5), 'G-MUT': mut(93) },
      { GAUNTLET_GATES: 'G-COV,G-MUT,G-RATCHET' },
    );
    expect(r.code).toBe(1);
    expect(r.result.basis).toBe('master');
    expect(r.result.problems[0]).toContain("98.5 is below master's 99");
  });
});

describe('realGh', () => {
  it('runs the gh CLI and returns what it printed', () => {
    expect(realGh('.')(['--version'])).toContain('gh version');
  });
});
