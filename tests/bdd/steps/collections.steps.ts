// Steps for features/content/collections.feature (R-CNT-01). Each scenario builds a clean copy
// of the repository in a temporary folder (design rule 5 in docs/plan.md). A scenario that needs
// a broken file writes it into a content folder of its own inside the copy and points the build
// at it with CONTENT_ROOT, so the repository's content is never touched.

import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { expect } from '@playwright/test';
import { cleanCopy, removeCopies } from '../../../gates/scripts/repro.ts';
import { CONTENT_ROOT_VARIABLE, SUMMARY_MAX } from '../../../src/lib/content/collections.ts';
import { builtEntryIds, mockEntryIds } from './content-entries.ts';
import { After, Given, Then, test, When } from './fixtures.ts';

/** A build in a fresh copy can take a while on a busy machine. */
const BUILD_TIMEOUT_MS = 120_000;
/** The content folder these scenarios write, relative to the copy. */
const SCENARIO_CONTENT = 'scenario-content';

interface Build {
  status: number | null;
  output: string;
}

let copy: string | undefined;
let contentRoot: string | undefined;
let writtenFile = '';
let build: Build | undefined;

After(() => {
  if (copy) removeCopies([copy]);
  copy = undefined;
  contentRoot = undefined;
  build = undefined;
});

function freshCopy(): string {
  copy = cleanCopy(process.cwd(), 'collections');
  return copy;
}

/** Writes one entry into the scenario's own content folder, returning its path in that folder. */
function writeEntry(collection: string, name: string, text: string): void {
  const dir = join(freshCopy(), SCENARIO_CONTENT, collection);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name), text);
  contentRoot = SCENARIO_CONTENT;
  writtenFile = `${SCENARIO_CONTENT}/${collection}/${name}`;
}

const frontmatter = (fields: string[]) => `---\n${fields.join('\n')}\n---\n\nScenario body.\n`;

// The step's wording follows the schema's limit, so a changed limit no longer matches the scenario.
const OVER_LIMIT = SUMMARY_MAX + 1;

Given(`a content folder with a post whose summary is ${OVER_LIMIT} characters long`, () => {
  writeEntry(
    'posts',
    'summary-too-long.md',
    frontmatter([
      'mock: true',
      'title: "Scenario post"',
      `summary: "${'s'.repeat(OVER_LIMIT)}"`,
      'date: 2026-01-01',
    ]),
  );
});

Given(
  'a content folder with a work entry whose organisation is redacted and has no descriptor',
  () => {
    writeEntry(
      'work',
      'redacted-without-descriptor.md',
      frontmatter([
        'mock: true',
        'title: "Scenario work entry"',
        'role: "Scenario role"',
        'org: "Scenario organisation"',
        'orgVisibility: redacted',
        'period:',
        '  start: "2020-01"',
        'order: 1',
      ]),
    );
  },
);

function runBuild(): void {
  test.setTimeout(BUILD_TIMEOUT_MS + 30_000);
  const dir = copy ?? freshCopy();
  const env = { ...process.env };
  if (contentRoot === undefined) delete env[CONTENT_ROOT_VARIABLE];
  else env[CONTENT_ROOT_VARIABLE] = contentRoot;
  const out = spawnSync('pnpm', ['build'], {
    cwd: dir,
    env,
    encoding: 'utf8',
    timeout: BUILD_TIMEOUT_MS,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  // Without colour codes, which would split the words the error names.
  build = { status: out.status, output: stripVTControlCharacters(`${out.stdout}${out.stderr}`) };
}

When('the site is built from that content folder', runBuild);
When('the site is built from its own content', runBuild);

function finishedBuild(): Build {
  if (!build) throw new Error('The site was not built.');
  expect(build.status, `The build did not finish:\n${build.output}`).not.toBeNull();
  return build;
}

Then('the build fails', () => {
  const { status, output } = finishedBuild();
  expect(status, output).not.toBe(0);
});

Then('the build succeeds', () => {
  const { status, output } = finishedBuild();
  expect(status, output).toBe(0);
});

Then(
  /^the error names the (?:post|work entry)'s file and the field "(\w+)"$/,
  async ({ $testInfo }, field: string) => {
    const { output } = finishedBuild();
    await $testInfo.attach('build output', { body: output, contentType: 'text/plain' });
    expect(output).toContain(writtenFile);
    expect(output).toMatch(new RegExp(`\\b${field}\\b`));
  },
);

Then('every mock post, work entry and log entry is in the built content', () => {
  if (!copy) throw new Error('No copy was built.');
  const expected = mockEntryIds(process.cwd());
  expect(Object.values(expected).flat().length).toBeGreaterThan(0);
  expect(builtEntryIds(copy)).toEqual(expected);
});
