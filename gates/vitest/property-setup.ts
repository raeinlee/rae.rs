// Vitest setup file for every test the gates run. Owner-controlled (whitepaper §2.4; ADR-0006).
//
// 1. Sets fast-check's number of cases for every property to unit.propertyRuns from
//    gates/thresholds.json, so tests never choose it.
// 2. Records how many cases each property actually ran. When PROPERTY_RUNS_DIR is set (G-UNIT
//    sets it), each finished property adds one JSON line to a file there. G-UNIT then checks
//    that every property ran at least unit.propertyRuns cases (§6.1).

import { appendFileSync, mkdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { threadId } from 'node:worker_threads';
import fc, { type RunDetails } from 'fast-check';
import { expect } from 'vitest';
import { limit, readThresholds } from '../scripts/thresholds.ts';

/** One line in a PROPERTY_RUNS_DIR file. */
export interface PropertyRun {
  /** The test file, relative to the repository root, with forward slashes. */
  file: string;
  /** The test's name, its suites first, joined by " > ". */
  test: string;
  numRuns: number;
  numSkips: number;
  failed: boolean;
  interrupted: boolean;
}

const ROOT = join(import.meta.dirname, '..', '..');

function record(details: RunDetails<unknown>): void {
  const dir = process.env.PROPERTY_RUNS_DIR;
  if (!dir) return;
  const { testPath, currentTestName } = expect.getState();
  const run: PropertyRun = {
    file: relative(ROOT, testPath ?? '')
      .split('\\')
      .join('/'),
    test: currentTestName ?? '',
    numRuns: details.numRuns,
    numSkips: details.numSkips,
    failed: details.failed,
    interrupted: details.interrupted,
  };
  mkdirSync(dir, { recursive: true });
  appendFileSync(join(dir, `${process.pid}-${threadId}.jsonl`), `${JSON.stringify(run)}\n`);
}

fc.configureGlobal({ numRuns: limit(readThresholds(ROOT), 'unit.propertyRuns').value });

// A worker can run several test files with one copy of fast-check, and this file runs before
// each of them. Install the recorder once per copy, or each property would be recorded twice.
const INSTALLED = Symbol.for('gates.property-setup.installed');
const marks = globalThis as { [INSTALLED]?: WeakSet<object> };
marks[INSTALLED] ??= new WeakSet();
if (!marks[INSTALLED].has(fc)) {
  marks[INSTALLED].add(fc);
  fc.installGlobalPlugin(() => ({ onAllRunsComplete: record }));
}
