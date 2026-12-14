// Steps for features/content/collections.feature (R-CNT-01). Builds happen in a clean copy of the
// repository (site-build.ts); a scenario that needs a broken file writes it into a copy of the
// sample site inside the copy. A build "from that content folder" is a production build, the only
// kind that reads a content folder (§4.6.1, ADR-0109); its entries are fictional, not mock-marked.

import { expect } from '@playwright/test';
import { SUMMARY_MAX } from '../../../src/lib/content/collections.ts';
import { builtEntryIds, mockEntryIds } from './content-entries.ts';
import { Given, Then, When } from './fixtures.ts';
import {
  copyDir,
  finishedBuild,
  frontmatter,
  runBuild,
  state,
  useSampleSite,
  writeEntry,
} from './site-build.ts';

// The step's wording follows the schema's limit, so a changed limit no longer matches the scenario.
const OVER_LIMIT = SUMMARY_MAX + 1;

Given(
  `a copy of the sample site with a post whose summary is ${OVER_LIMIT} characters long`,
  () => {
    useSampleSite();
    writeEntry(
      'posts',
      'summary-too-long.md',
      frontmatter([
        'title: "Scenario post"',
        `summary: "${'s'.repeat(OVER_LIMIT)}"`,
        'date: 2026-01-01',
      ]),
    );
  },
);

Given(
  'a copy of the sample site with a work entry whose organisation is redacted and has no descriptor',
  () => {
    useSampleSite();
    writeEntry(
      'work',
      'redacted-without-descriptor.md',
      frontmatter([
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

Given('a copy of the sample site with a post written as MDX', () => {
  useSampleSite();
  writeEntry(
    'posts',
    'written-as-mdx.mdx',
    frontmatter(['title: "Scenario post"', 'summary: "A post in MDX."', 'date: 2026-01-01']),
  );
});

When('the site is built from that content folder', () => runBuild(true));
When('the site is built for preview from that content folder', () => runBuild(false));
When('the site is built from its own content', () => runBuild(false));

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
    expect(output).toContain(state.writtenFile);
    expect(output).toMatch(new RegExp(`\\b${field}\\b`));
  },
);

Then('the error names that file', () => {
  const { output } = finishedBuild();
  expect(output).toContain(state.writtenFile);
});

Then('every mock post, work entry and log entry is in the built content', () => {
  const expected = mockEntryIds(process.cwd());
  expect(Object.values(expected).flat().length).toBeGreaterThan(0);
  expect(builtEntryIds(copyDir())).toEqual(expected);
});
