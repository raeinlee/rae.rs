// Steps for features/site/reproducible-build.feature (R-NFR-08). They build the site the way
// G-REPRO does, with the same functions, so the scenario and the gate can't drift apart.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import {
  ALLOWLIST_FILE,
  buildIn,
  cleanCopies,
  compareTrees,
  type Difference,
  excuse,
  parseAllowlist,
  removeCopies,
} from '../../../gates/scripts/repro.ts';
import { Given, Then, test, When } from './fixtures.ts';

/** Two builds can take a while on a busy machine; Playwright's 30 s default is too tight. */
const BUILD_TIMEOUT_MS = 180_000;

let copies: string[] = [];
let differences: Difference[] = [];

Given('two clean copies of the current commit, in different folders', () => {
  copies = cleanCopies(process.cwd());
  expect(new Set(copies).size).toBe(2);
});

When('each copy is built from scratch', () => {
  test.setTimeout(BUILD_TIMEOUT_MS);
  try {
    for (const dir of copies) expect(buildIn(dir)).toBeNull();
    const [first, second] = copies.map((dir) => join(dir, 'dist'));
    differences = compareTrees(first ?? '', second ?? '');
  } finally {
    removeCopies(copies);
  }
});

/** The differences the owner's allowlist (gates/repro-allowlist.json) doesn't excuse. */
function unexcused(): Difference[] {
  const allowlist = parseAllowlist(readFileSync(ALLOWLIST_FILE, 'utf8'));
  expect(allowlist.problems).toEqual([]);
  return excuse(differences, allowlist.entries).remaining;
}

Then('both builds hold the same files', () => {
  expect(unexcused().filter((d) => d.kind !== 'differs')).toEqual([]);
});

Then(
  'every file is byte-identical in both builds, apart from differences the owner allowed',
  () => {
    expect(unexcused().filter((d) => d.kind === 'differs')).toEqual([]);
  },
);
