// G-BENCH: the frame benchmark. Owner-controlled (whitepaper §2.4, §6.1, R-ASC-09; ADR-0125).
//
//   node gates/scripts/bench.ts     run by G-BENCH from the repo root; writes $GATE_RESULT
//
// Runs gates/bench/torus.bench.ts with Vitest bench, in Node, and judges the median time of one
// torus frame at 64×32: above bench.torusTarget it warns, above bench.torus it fails
// (gates/thresholds.json). It also fails when Vitest fails or reports no usable median. The
// manifest's `exclusive` keeps every other gate of the run, G-MUT included, off the machine.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { limit, meets, readThresholds, THRESHOLDS_FILE } from './thresholds.ts';

export const BENCH_CONFIG = 'gates/vitest.bench.config.ts';
const REPORT_FILE = 'reports/vitest/bench.json';
const LIMIT = 'bench.torus';
const TARGET = 'bench.torusTarget';

/** Runs the benchmark, writing Vitest's JSON report to `file`. Returns Vitest's exit code. */
export type BenchRunner = (root: string, file: string) => number;

export const runBench: BenchRunner = (root, file) => {
  const cli = join(root, 'node_modules', 'vitest', 'vitest.mjs');
  const fixed = ['bench', '--config', BENCH_CONFIG, '--no-watch', '--allowOnly=false'];
  const reporters = ['--reporter=default', '--reporter=json', `--outputFile.json=${file}`];
  const out = spawnSync(process.execPath, [cli, ...fixed, ...reporters], {
    cwd: root,
    stdio: 'inherit',
  });
  // A null status means Vitest was killed by a signal.
  return out.status ?? 1;
};

interface Latency {
  p50: number;
  samplesCount: number;
}

/** The parts of Vitest's JSON report the gate reads. */
interface BenchReport {
  testResults: {
    assertionResults: { benchmarks?: { tasks: { latency: Latency }[] }[] }[];
  }[];
}

/** The one benchmark's latency, or null when the report holds no single usable median. */
function readLatency(file: string): Latency | null {
  if (!existsSync(file)) return null;
  const report = JSON.parse(readFileSync(file, 'utf8')) as BenchReport;
  const [latency, ...more] = report.testResults
    .flatMap((f) => f.assertionResults)
    .flatMap((t) => t.benchmarks ?? [])
    .flatMap((b) => b.tasks)
    .map((t) => t.latency);
  const usable = latency !== undefined && more.length === 0 && latency.p50 > 0;
  return usable ? latency : null;
}

/** The limits a median is over: those that block, and those that only warn. */
function judge(root: string, median: number) {
  const thresholds = readThresholds(root);
  const problems: string[] = [];
  const warnings: string[] = [];
  for (const id of [LIMIT, TARGET]) {
    const over = limit(thresholds, id);
    if (meets(over, median)) continue;
    const message = `The median torus frame took ${median.toFixed(3)} ms, over ${over.value} ms (${id} in ${THRESHOLDS_FILE}).`;
    (over.blocking === false ? warnings : problems).push(message);
  }
  const allowed = `target ${limit(thresholds, TARGET).value} ms, limit ${limit(thresholds, LIMIT).value} ms`;
  return { problems, warnings, allowed };
}

function measure(root: string, run: BenchRunner) {
  const file = join(root, REPORT_FILE);
  rmSync(file, { force: true });
  const exitCode = run(root, file);
  const latency = readLatency(file);
  if (latency === null) {
    const problems = [
      `Vitest (exit code ${exitCode}) reported no single median in ${REPORT_FILE}.`,
    ];
    return { value: 'not measured', metrics: {}, warnings: [], problems };
  }
  const { problems, warnings, allowed } = judge(root, latency.p50);
  if (exitCode !== 0) problems.push(`The benchmark failed: Vitest exited with code ${exitCode}.`);
  const warning = warnings.length > 0 ? '. WARNING: above the target' : '';
  return {
    value: `${latency.p50.toFixed(3)} ms median of ${latency.samplesCount} frames (${allowed})${warning}`,
    metrics: { medianMs: latency.p50 },
    warnings,
    problems,
  };
}

/** What the gate needs from its process. The script's entry point passes the real ones. */
export interface BenchIo {
  root: string;
  resultFile: string | undefined;
  write: (text: string) => void;
  run: BenchRunner;
}

/** Runs G-BENCH. Returns the exit code: 0 pass, 1 fail. */
export function benchGate(io: BenchIo): number {
  const result = measure(io.root, io.run);
  const passed = result.problems.length === 0;
  const lines = [
    `\nbench: ${passed ? 'PASS' : 'FAIL'}. ${result.value}.`,
    ...result.warnings.map((w) => `  - warning: ${w}`),
    ...result.problems.map((p) => `  - ${p}`),
  ];
  io.write(`${lines.join('\n')}\n`);
  if (io.resultFile) writeFileSync(io.resultFile, `${JSON.stringify(result, null, 2)}\n`);
  return passed ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = benchGate({
    root: process.cwd(),
    resultFile: process.env.GATE_RESULT,
    write: process.stdout.write.bind(process.stdout),
    run: runBench,
  });
}
