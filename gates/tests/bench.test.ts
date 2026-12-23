import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadManifests } from '../run.mjs';
import { BENCH_CONFIG, type BenchRunner, benchGate, runBench } from '../scripts/bench.ts';
import { renderReport } from '../scripts/gate-report.ts';
import { ROOT, vitestProject } from './vitest-project.ts';

const THRESHOLDS = readFileSync(join(ROOT, 'gates/thresholds.json'), 'utf8');

/** Vitest's JSON report of a bench run, with one benchmark per median. */
const report = (...medians: unknown[]) => ({
  testResults: [
    {
      assertionResults: [
        {
          benchmarks: [
            {
              tasks: medians.map((p50) => ({ name: '64x32', latency: { p50, samplesCount: 100 } })),
            },
          ],
        },
      ],
    },
  ],
});

/** A run of Vitest that writes `data` as its report, or no report, and exits with `code`. */
const wrote =
  (data: unknown, code = 0): BenchRunner =>
  (_root, file) => {
    if (data !== undefined) {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify(data));
    }
    return code;
  };

function gate(run: BenchRunner, root = mkdtempSync(join(tmpdir(), 'g-bench-'))) {
  if (!existsSync(join(root, 'gates'))) {
    mkdirSync(join(root, 'gates'));
    writeFileSync(join(root, 'gates/thresholds.json'), THRESHOLDS);
  }
  const out: string[] = [];
  const resultFile = join(root, 'result.json');
  const code = benchGate({ root, resultFile, write: (t) => out.push(t), run });
  return { code, out: out.join(''), result: JSON.parse(readFileSync(resultFile, 'utf8')) };
}

const FILES = ['src/lib/ascii/engine.ts', 'src/lib/ascii/frame.ts', 'src/lib/ascii/torus.ts'];

/** A project with the real benchmark and engine. The limits are far from any real timing. */
function project(limitMs: number, torus?: string): string {
  const root = vitestProject({}, { 'bench.torus': limitMs, 'bench.torusTarget': limitMs });
  for (const file of [BENCH_CONFIG, 'gates/bench/torus.bench.ts', ...FILES]) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    copyFileSync(join(ROOT, file), join(root, file));
  }
  if (torus !== undefined) writeFileSync(join(root, 'src/lib/ascii/torus.ts'), torus);
  return root;
}

describe('benchGate', () => {
  it.each([0.336, 4])('passes a median of %s ms without a warning', (median) => {
    const { code, out, result } = gate(wrote(report(median)));
    expect(code).toBe(0);
    expect(out).toContain('bench: PASS.');
    expect(result.metrics).toEqual({ medianMs: median });
    expect(result.value).toBe(
      `${median.toFixed(3)} ms median of 100 frames (target 4 ms, limit 8 ms)`,
    );
    expect(result.warnings).toEqual([]);
    expect(result.problems).toEqual([]);
  });

  it.each([4.0001, 8])('warns, and still passes, at a median of %s ms', (median) => {
    const { code, out, result } = gate(wrote(report(median)));
    expect(code).toBe(0);
    expect(out).toContain('bench.torusTarget');
    expect(result.value).toContain('WARNING: above the target');
    expect(result.warnings).toHaveLength(1);
    expect(result.problems).toEqual([]);
  });

  it('fails above 8 ms, naming the limit', () => {
    const { code, out, result } = gate(wrote(report(8.0001)));
    expect(code).toBe(1);
    expect(out).toContain('bench: FAIL.');
    expect(result.problems).toEqual([expect.stringContaining('bench.torus ')]);
  });

  it.each([
    ['no report', undefined],
    ['no benchmark', report()],
    ['a test that measured nothing', { testResults: [{ assertionResults: [{}] }] }],
    ['two benchmarks', report(1, 1)],
    ['a median that is not a number', report(null)],
    ['a median of zero', report(0)],
  ])('fails with %s', (_what, data) => {
    const { code, result } = gate(wrote(data));
    expect(code).toBe(1);
    expect(result.value).toBe('not measured');
    expect(result.metrics).toEqual({});
    expect(result.problems).toHaveLength(1);
  });

  it('fails when Vitest fails, even with a fast median', () => {
    const { code, result } = gate(wrote(report(1), 1));
    expect(code).toBe(1);
    expect(result.problems).toEqual([expect.stringContaining('code 1')]);
  });

  it('judges the same without a result file', () => {
    const root = project(1e6);
    const io = { root, resultFile: undefined, write: () => {} };
    expect(benchGate({ ...io, run: wrote(report(1)) })).toBe(0);
    expect(benchGate({ ...io, run: wrote(report(1e7)) })).toBe(1);
  });

  it('never judges the report of an earlier run', () => {
    const root = mkdtempSync(join(tmpdir(), 'g-bench-'));
    expect(gate(wrote(report(1)), root).code).toBe(0);
    expect(gate(wrote(undefined), root).code).toBe(1);
  });
});

describe('the benchmark', () => {
  it('measures the real torus with Vitest bench', () => {
    const { code, result } = gate(runBench, project(1e6));
    expect(result.problems).toEqual([]);
    expect(code).toBe(0);
    expect(result.metrics.medianMs).toBeGreaterThan(0);
  });

  it('runs as the manifest starts it, and fails when Vitest cannot start', () => {
    const root = project(1e6);
    const start = () => {
      const env = { ...process.env, GATE_RESULT: join(root, 'result.json') };
      const script = join(ROOT, 'gates/scripts/bench.ts');
      return spawnSync(process.execPath, [script], { cwd: root, env, encoding: 'utf8' });
    };
    const passed = start();
    expect(passed.stdout).toContain('bench: PASS.');
    expect(passed.status).toBe(0);
    rmSync(join(root, 'node_modules'));
    const failed = start();
    expect(failed.stdout).toContain('bench: FAIL. not measured.');
    expect(failed.status).toBe(1);
  });

  it('fails a torus over the limit', () => {
    const { code, result } = gate(runBench, project(1e-6));
    expect(code).toBe(1);
    expect(result.problems).toEqual([expect.stringContaining('bench.torus ')]);
  });

  it('fails a torus that draws nothing, however fast', () => {
    const { code } = gate(runBench, project(1e6, 'export const torus = () => [];\n'));
    expect(code).toBe(1);
  });
});

describe('G-BENCH in the gauntlet', () => {
  it('blocks, on every PR and in the quick profile, and never shares the machine', () => {
    const manifest = loadManifests(join(ROOT, 'gates/gauntlet')).find((m) => m.id === 'G-BENCH');
    expect(manifest).toMatchObject({
      blocking: true,
      profiles: ['pr', 'quick'],
      exclusive: true,
    });
  });

  it('shows its median, and its change from master, in the gate report', () => {
    const run = (median: number) => ({
      summary: {
        gates: [
          {
            id: 'G-BENCH',
            title: 'Frame benchmark',
            blocking: true,
            status: 'pass' as const,
            reason: null,
          },
        ],
      },
      results: { 'G-BENCH': gate(wrote(report(median))).result },
    });
    const markdown = renderReport({
      head: run(4.5),
      base: run(0.5),
      preview: { kind: 'not-configured' },
      runUrl: null,
    });
    expect(markdown).toMatch(/G-BENCH.*4\.500 ms median.*WARNING.*medianMs \+4/);
  });
});
