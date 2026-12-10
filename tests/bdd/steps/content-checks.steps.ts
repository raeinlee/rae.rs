// Steps for the build's content checks: features/content/inline-math.feature (R-CNT-07),
// dates.feature (R-CNT-01) and redaction-elsewhere.feature (R-CNT-08). Each scenario adds files
// to a copy of the sample site and builds it (site-build.ts). The build's own checks are never
// called here: the steps read the build's output and the files it wrote.

import { expect } from '@playwright/test';
import { Given, Then } from './fixtures.ts';
import { finishedBuild, state, useSampleSite, writeEntry } from './site-build.ts';

const post = (date: string, body: string[]) =>
  [
    '---',
    '# Scenario post. Fictional, for a build scenario only.',
    'mock: true',
    'title: "Scenario post"',
    'summary: "A fictional post written by a build scenario."',
    `date: ${date}`,
    '---',
    '',
    ...body,
    '',
  ].join('\n');

// --- Inline maths followed by a digit (R-CNT-07) ---

/** The line of the file, counted from 1, that holds the text the scenario asked about. */
let expectedLine = 0;

Given(
  'a copy of the sample site with a post whose body says {string}',
  async ({ $testInfo }, text: string) => {
    useSampleSite();
    const lines = post('2026-01-20', [
      'A first paragraph, so the text is not on the first line of the body.',
      '',
      `${text} at the fictional harbour.`,
    ]).split('\n');
    expectedLine = lines.findIndex((line) => line.includes(text)) + 1;
    writeEntry('posts', 'two-prices.md', lines.join('\n'));
    await $testInfo.attach('post', { body: lines.join('\n'), contentType: 'text/plain' });
  },
);

Then("the error names the post's file and the line of that text", async ({ $testInfo }) => {
  const { output } = finishedBuild();
  await $testInfo.attach('build output', { body: output, contentType: 'text/plain' });
  expect(expectedLine).toBeGreaterThan(1);
  expect(output).toContain(`${state.writtenFile}:${expectedLine}`);
});

// --- A day that doesn't exist (R-CNT-01) ---

Given(
  'a copy of the sample site with a post dated {string}',
  async ({ $testInfo }, date: string) => {
    useSampleSite();
    const text = post(date, ['A post dated a day the calendar lacks.']);
    writeEntry('posts', 'no-such-day.md', text);
    await $testInfo.attach('post', { body: text, contentType: 'text/plain' });
  },
);
