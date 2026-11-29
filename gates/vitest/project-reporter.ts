// Vitest reporter for the gauntlet's shared Vitest run. Owner-controlled (whitepaper §2.4;
// ADR-0006, ADR-0014).
//
// One Vitest run serves G-UNIT and G-COV (gates/scripts/vitest-shared.ts). This reporter writes,
// into $PROJECT_REPORTS_DIR:
// - <project>.json for each test project: Vitest's own JSON report, built by its JsonReporter
//   from that project's test files only, so it is the report a run of that project alone writes;
// - errors.json: each error Vitest caught outside a test, with the test file it came from (null
//   when Vitest could not tell), so each gate can tell which of them are its own.

import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { SerializedError } from 'vitest';
import { JsonReporter, type TestModule } from 'vitest/node';

export interface SharedError {
  message: string;
  /** The absolute path of the test file the error came from, or null. */
  file: string | null;
}

export default class ProjectReporter extends JsonReporter {
  constructor() {
    super({});
  }

  /** The reports hold test results only. Coverage goes to reports/coverage/, as before. */
  override onCoverage(): void {}

  override async onTestRunEnd(
    testModules: ReadonlyArray<TestModule>,
    unhandledErrors: ReadonlyArray<SerializedError> = [],
  ): Promise<void> {
    const dir = process.env.PROJECT_REPORTS_DIR;
    if (!dir) throw new Error('project-reporter: PROJECT_REPORTS_DIR is not set.');
    const names = [...new Set(this.ctx.projects.map((p) => p.name))].sort();
    for (const name of names) {
      this.options.outputFile = join(dir, `${name}.json`);
      await super.onTestRunEnd(testModules.filter((m) => m.project.name === name));
    }
    const errors: SharedError[] = unhandledErrors.map((e) => ({
      message: String(e.message ?? e.name ?? 'unknown error'),
      file: typeof e.VITEST_TEST_PATH === 'string' ? e.VITEST_TEST_PATH : null,
    }));
    await writeFile(join(dir, 'errors.json'), `${JSON.stringify(errors, null, 2)}\n`);
  }
}
