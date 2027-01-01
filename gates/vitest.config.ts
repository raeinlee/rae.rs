// Vitest settings for every gate built on tests. Owner-controlled (whitepaper §2.4; ADR-0006).
//
// G-UNIT, G-KAT and G-COV run Vitest with this file (`--config gates/vitest.config.ts`), so the
// test directories, the coverage scope and the property-test setup can't be weakened in an
// editable file (ADR-0002 §7). The root vitest.config.ts re-exports it for `pnpm test`.
//
// Each project is one test directory set. A gate runs a whole project, so later slices add test
// files, never manifest edits: JCS vectors (S2.1) go in tests/kat/, golden outputs (S0.3b) in
// tests/golden/.

import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { COVERAGE_EXCLUDE, COVERAGE_INCLUDE } from './scripts/coverage-scope.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

export default defineConfig({
  root: ROOT,
  test: {
    // Every test file: fast-check's case count comes from gates/thresholds.json, and each
    // property's run count is recorded for G-UNIT.
    setupFiles: ['gates/vitest/property-setup.ts'],
    // Gate tests start git and Node processes. Vitest's 5 s default made them time out on a
    // loaded machine; 30 s only stops a test that hangs (ADR-0006).
    testTimeout: 30_000,
    hookTimeout: 30_000,
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: [
            'tests/unit/**/*.test.ts',
            'tests/property/**/*.test.ts',
            'gates/tests/**/*.test.ts',
            // The signer and the ledger repository's code keep their tests inside (ADR-0151).
            'signer/**/*.test.ts',
            'ops/ledger-repo/**/*.test.ts',
          ],
        },
      },
      { extends: true, test: { name: 'kat', include: ['tests/kat/**/*.test.ts'] } },
      { extends: true, test: { name: 'golden', include: ['tests/golden/**/*.test.ts'] } },
    ],
    coverage: {
      provider: 'v8',
      // G-COV's scope (gates/scripts/coverage-scope.ts): every script file under src/, scripts/,
      // gates/scripts/, signer/ and ops/ledger-repo/, except type declarations, generated files
      // and the last two folders' own tests.
      include: COVERAGE_INCLUDE,
      exclude: COVERAGE_EXCLUDE,
      // Gate scripts run as child processes in their tests; count those runs too.
      autoAttachSubprocess: true,
      // Measure coverage even when a test fails. G-UNIT judges the tests, G-COV the coverage.
      reportOnFailure: true,
      reportsDirectory: 'reports/coverage',
      reporter: ['text-summary', 'json-summary', 'json'],
    },
  },
});
