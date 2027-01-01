// G-COV: coverage. Owner-controlled (whitepaper §2.4, §6.1; ADR-0006).
//
//   node gates/scripts/coverage.ts            run from the repo root; writes $GATE_RESULT
//   node gates/scripts/coverage.ts --shared   G-COV in the gauntlet: judges the shared run
//
// Runs every test project of gates/vitest.config.ts with V8 coverage, then checks lines,
// branches and functions against gates/thresholds.json: coverage.lib.* for src/lib/** and
// coverage.repo.* for the whole scope (gates/scripts/coverage-scope.ts). Every file in scope
// must have coverage data, so a file can't escape by never being loaded. signer/ and
// ops/ledger-repo/ must each meet coverage.repo.* on their own too, so that untested code there
// can't hide behind the size of the repo (ADR-0151). It judges coverage only: G-UNIT judges
// whether the tests pass.
//
// With --shared (ADR-0014) it runs nothing: the gauntlet's "vitest" shared step
// (gates/scripts/vitest-shared.ts) ran every project with coverage, exactly as this gate does, and
// the gate judges the coverage that run left. The run must be from this gauntlet run.

import { existsSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COVERAGE_DIRS, inCoverageScope, LIB_PREFIX, OWN_FOLDERS } from './coverage-scope.ts';
import { repoFiles } from './source-files.ts';
import { limit, meets, readThresholds, type Thresholds } from './thresholds.ts';
import { type GateIo, type GateOptions, runVitest } from './vitest-gate.ts';
import { readSharedRun } from './vitest-shared.ts';

export const SUMMARY_FILE = 'reports/coverage/coverage-summary.json';
export const METRICS = ['lines', 'branches', 'functions'] as const;
export type Metric = (typeof METRICS)[number];

interface Counts {
  total: number;
  covered: number;
}

/** Istanbul's json-summary: absolute file path (or "total") to counts per metric. */
export type CoverageSummary = Record<string, Record<Metric, Counts>>;

/** Percentages for one area. A metric with nothing to count is 100%. */
export type Percentages = Record<Metric, number>;

export interface CoverageResult {
  lib: Percentages & { files: number };
  repo: Percentages & { files: number };
  /** Files below their area's limit, in the library and in the folders judged alone, for the log. */
  weakest: { file: string; percentages: Percentages }[];
  problems: string[];
}

const AREAS = [
  { key: 'lib', label: 'src/lib/**' },
  { key: 'repo', label: 'the whole repo' },
] as const;

function percentages(entries: Record<Metric, Counts>[]): Percentages {
  const pct = (metric: Metric) => {
    const total = entries.reduce((sum, e) => sum + e[metric].total, 0);
    const covered = entries.reduce((sum, e) => sum + e[metric].covered, 0);
    return total === 0 ? 100 : (100 * covered) / total;
  };
  return { lines: pct('lines'), branches: pct('branches'), functions: pct('functions') };
}

// Down to two decimals. The tiny nudge undoes floating-point error, so 18.4 isn't shown as 18.39;
// a percentage of whole counts below a billion never sits that close below a step.
const round = (n: number) => Math.floor(n * 100 + 1e-9) / 100;

function belowLimits(area: 'lib' | 'repo', measured: Percentages, thresholds: Thresholds) {
  return METRICS.filter(
    (metric) => !meets(limit(thresholds, `coverage.${area}.${metric}`), measured[metric]),
  );
}

/** What is wrong with one area: each metric below its limit. */
function areaProblems(
  label: string,
  area: 'lib' | 'repo',
  measured: Percentages,
  thresholds: Thresholds,
): string[] {
  return belowLimits(area, measured, thresholds).map((metric) => {
    const needed = limit(thresholds, `coverage.${area}.${metric}`).value;
    return `${label}: ${metric} ${round(measured[metric])}% is below ${needed}%.`;
  });
}

/** Judges a coverage summary against the scope's files and the thresholds. */
export function evaluateCoverage(
  root: string,
  summary: CoverageSummary,
  scope: string[],
  thresholds: Thresholds,
): CoverageResult {
  const byFile = new Map(
    Object.entries(summary)
      .filter(([file]) => file !== 'total')
      .map(([file, counts]) => [relative(root, file).split('\\').join('/'), counts]),
  );
  const problems = scope
    .filter((file) => !byFile.has(file))
    .map((file) => `${file} is in G-COV's scope but has no coverage data.`);
  const measured = (files: string[]) => files.flatMap((f) => byFile.get(f) ?? []);
  const libFiles = scope.filter((file) => file.startsWith(LIB_PREFIX));
  const result = {
    lib: { files: libFiles.length, ...percentages(measured(libFiles)) },
    repo: { files: scope.length, ...percentages(measured(scope)) },
  };
  for (const { key, label } of AREAS) {
    problems.push(...areaProblems(label, key, result[key], thresholds));
  }
  const weak = (area: 'lib' | 'repo', files: string[]) =>
    files
      .map((file) => ({ file, percentages: percentages(measured([file])) }))
      .filter(({ percentages: p }) => belowLimits(area, p, thresholds).length > 0);
  const weakest = weak('lib', libFiles);
  for (const folder of OWN_FOLDERS) {
    const files = scope.filter((file) => file.startsWith(folder));
    problems.push(...areaProblems(folder, 'repo', percentages(measured(files)), thresholds));
    weakest.push(...weak('repo', files));
  }
  return { ...result, weakest, problems };
}

const show = (p: Percentages) => METRICS.map((m) => `${round(p[m])}% ${m}`).join(', ');

/** A one-line summary for the gate report. */
export function gateValue(result: CoverageResult): string {
  return `src/lib ${show(result.lib)}; repo ${show(result.repo)}`;
}

/** The measured scores, named like their limits in gates/thresholds.json, for the ratchet. */
export function coverageMetrics(result: CoverageResult): Record<string, number> {
  const metrics: Record<string, number> = {};
  for (const { key } of AREAS) {
    for (const metric of METRICS) metrics[`coverage.${key}.${metric}`] = round(result[key][metric]);
  }
  return metrics;
}

function report(result: CoverageResult): string {
  const status = result.problems.length === 0 ? 'PASS' : 'FAIL';
  const lines = [`\ncoverage: ${status}. ${gateValue(result)}.`];
  for (const problem of result.problems) lines.push(`  - ${problem}`);
  for (const { file, percentages: p } of result.weakest) lines.push(`    ${file}: ${show(p)}`);
  return `${lines.join('\n')}\n`;
}

/** Runs every project with coverage, or reads the shared run's exit code; a problem otherwise. */
function vitestRun(io: GateIo, options: GateOptions): { exitCode: number } | { problem: string } {
  if (options.shared) return readSharedRun(io.root, io.runId);
  rmSync(join(io.root, 'reports', 'coverage'), { recursive: true, force: true });
  return { exitCode: io.run(io.root, ['--coverage.enabled', '--reporter=dot'], {}) };
}

/** Runs every project with coverage and judges it. Returns the exit code: 0 pass, 1 fail. */
export function coverageGate(io: GateIo, options: GateOptions = {}): number {
  const run = vitestRun(io, options);
  if ('problem' in run) {
    io.write(`\ncoverage: FAIL. ${run.problem}\n`);
    return 1;
  }
  const { exitCode } = run;
  const summaryFile = join(io.root, SUMMARY_FILE);
  if (!existsSync(summaryFile)) {
    io.write(`\ncoverage: FAIL. Vitest wrote no ${SUMMARY_FILE} (exit code ${exitCode}).\n`);
    return 1;
  }
  const scope = repoFiles(io.root, COVERAGE_DIRS).filter(inCoverageScope);
  const summary = JSON.parse(readFileSync(summaryFile, 'utf8')) as CoverageSummary;
  const result = evaluateCoverage(io.root, summary, scope, readThresholds(io.root));
  io.write(report(result));
  if (exitCode !== 0) io.write('  (Some tests failed. G-UNIT reports them.)\n');
  if (io.resultFile) {
    const { lib, repo, problems } = result;
    const metrics = coverageMetrics(result);
    const gateResult = { value: gateValue(result), metrics, lib, repo, problems };
    writeFileSync(io.resultFile, JSON.stringify(gateResult, null, 2));
  }
  return result.problems.length === 0 ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== '--shared')) {
    process.stdout.write('usage: node gates/scripts/coverage.ts [--shared]\n');
    process.exitCode = 2;
  } else {
    process.exitCode = coverageGate(
      {
        root: process.cwd(),
        resultFile: process.env.GATE_RESULT,
        write: (text) => process.stdout.write(text),
        run: runVitest,
        runId: process.env.GAUNTLET_RUN,
      },
      { shared: args[0] === '--shared' },
    );
  }
}
