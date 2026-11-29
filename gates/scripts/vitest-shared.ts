// The gauntlet's shared Vitest run, for G-UNIT and G-COV. Owner-controlled (whitepaper §2.4,
// §6.1; ADR-0006, ADR-0014).
//
//   node gates/scripts/vitest-shared.ts   run by the runner's "vitest" shared step; needs $GAUNTLET_RUN
//
// Runs every project of gates/vitest.config.ts once, with V8 coverage, the way G-COV always ran
// them, and leaves:
// - reports/coverage/: the coverage G-COV judges, as before;
// - reports/vitest/shared/<project>.json: each project's own Vitest JSON report
//   (gates/vitest/project-reporter.ts), which G-UNIT judges as it judged a run of its project;
// - reports/vitest/shared/property-runs/: every property's case count;
// - reports/vitest/shared/errors.json: errors Vitest caught outside the tests, by test file;
// - reports/vitest/shared/run.json: this gauntlet run's id and Vitest's exit code.
// It judges nothing and exits 0 once Vitest has finished: the gates judge. The gates accept the
// run only if run.json carries their own gauntlet run's id, so a stale run never counts.

import { mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runVitest, SHARED_DIR, type VitestRunner } from './vitest-gate.ts';

export { readSharedRun, SHARED_DIR, sharedErrorsFor } from './vitest-gate.ts';
export const REPORTER = 'gates/vitest/project-reporter.ts';
const COVERAGE_DIR = 'reports/coverage';

export interface SharedRunIo {
  root: string;
  /** $GAUNTLET_RUN: the id of the gauntlet run this step belongs to. */
  runId: string | undefined;
  write: (text: string) => void;
  run: VitestRunner;
}

/** Runs every project once with coverage. Returns 0 once Vitest finished, 2 outside the gauntlet. */
export function sharedVitestRun(io: SharedRunIo): number {
  if (!io.runId) {
    io.write('vitest-shared: $GAUNTLET_RUN is not set. The gauntlet runner runs this step.\n');
    return 2;
  }
  const dir = join(io.root, SHARED_DIR);
  rmSync(join(io.root, COVERAGE_DIR), { recursive: true, force: true });
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const exitCode = io.run(
    io.root,
    ['--coverage.enabled', '--reporter=dot', `--reporter=./${REPORTER}`],
    {
      PROPERTY_RUNS_DIR: join(dir, 'property-runs'),
      PROJECT_REPORTS_DIR: dir,
    },
  );
  writeFileSync(join(dir, 'run.json'), `${JSON.stringify({ run: io.runId, exitCode })}\n`);
  io.write(
    `\nvitest-shared: Vitest finished with exit code ${exitCode}. G-UNIT and G-COV judge the run.\n`,
  );
  return 0;
}

// Not import.meta.main: Node versions without it would skip the step and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = sharedVitestRun({
    root: process.cwd(),
    runId: process.env.GAUNTLET_RUN,
    write: (text) => process.stdout.write(text),
    run: runVitest,
  });
}
