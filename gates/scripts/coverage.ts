// G-COV: coverage. Owner-controlled (whitepaper §2.4, §6.1; ADR-0006).
//
//   node gates/scripts/coverage.ts     run by G-COV from the repo root; writes $GATE_RESULT
//
// Runs every test project of gates/vitest.config.ts with V8 coverage, then checks lines,
// branches and functions against gates/thresholds.json: coverage.lib.* for src/lib/** and
// coverage.repo.* for the whole scope (gates/scripts/coverage-scope.ts). Every file in scope
// must have coverage data, so a file can't escape by never being loaded. It judges coverage
// only: G-UNIT judges whether the tests pass.

import { existsSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COVERAGE_DIRS, inCoverageScope, LIB_PREFIX } from './coverage-scope.ts';
import { repoFiles } from './source-files.ts';
import { limit, meets, readThresholds, type Thresholds } from './thresholds.ts';
import { type GateIo, runVitest } from './vitest-gate.ts';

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
  /** Library files below a coverage.lib limit, for the log. */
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
    for (const metric of belowLimits(key, result[key], thresholds)) {
      const needed = limit(thresholds, `coverage.${key}.${metric}`).value;
      problems.push(`${label}: ${metric} ${round(result[key][metric])}% is below ${needed}%.`);
    }
  }
  const weakest = libFiles
    .map((file) => ({ file, percentages: percentages(measured([file])) }))
    .filter(({ percentages: p }) => belowLimits('lib', p, thresholds).length > 0);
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

/** Runs every project with coverage and judges it. Returns the exit code: 0 pass, 1 fail. */
export function coverageGate(io: GateIo): number {
  rmSync(join(io.root, 'reports', 'coverage'), { recursive: true, force: true });
  const exitCode = io.run(io.root, ['--coverage.enabled', '--reporter=dot'], {});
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
  process.exitCode = coverageGate({
    root: process.cwd(),
    resultFile: process.env.GATE_RESULT,
    write: (text) => process.stdout.write(text),
    run: runVitest,
  });
}
