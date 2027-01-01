// Steps for the build's content checks: features/content/inline-math.feature (R-CNT-07),
// dates.feature (R-CNT-01), redaction-elsewhere.feature and redaction-formatting.feature
// (R-CNT-08). Each scenario adds files to a copy of the sample site and builds it (site-build.ts). The build's own checks are never
// called here: the steps read the build's output and the files it wrote.

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { Given, Then } from './fixtures.ts';
import { encodedForms, filesWithNames, plainForms, readFiles } from './redaction.steps.ts';
import { copyDir, finishedBuild, state, useSampleSite, writeEntry } from './site-build.ts';

const post = (date: string, body: string[]) =>
  [
    '---',
    '# Scenario post. Fictional, for a build scenario only.',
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

// --- A redacted name in another document (R-CNT-08) ---

/** A fictional organisation, for this scenario only. */
const ORG = 'Zyxquorbian Lantern Trust';

Given('a copy of the sample site with a redacted work entry', () => {
  useSampleSite();
  writeEntry(
    'work',
    'redacted-lantern.md',
    [
      '---',
      '# Scenario work entry. Fictional, for a build scenario only.',
      'title: "Scenario work entry"',
      'role: "Scenario lamplighter"',
      `org: "${ORG}"`,
      'orgVisibility: redacted',
      'orgDescriptor: "Fictional keeper of scenario lanterns"',
      'period:',
      '  start: "2025-01"',
      'order: 2',
      '---',
      '',
      'A fictional job, for a build scenario.',
      '',
    ].join('\n'),
  );
});

Given("a post whose body names that entry's organisation, in another letter case", () => {
  writeEntry(
    'posts',
    'mentions-org.md',
    post('2026-01-21', [`Once worked at ${ORG.toUpperCase()}, as the scenario says.`]),
  );
});

Given("a post whose body names that entry's organisation with one word in bold", () => {
  const [first, second, third] = ORG.split(' ');
  writeEntry(
    'posts',
    'mentions-org.md',
    post('2026-01-21', [`Once worked at ${first} **${second}** ${third}, as the scenario says.`]),
  );
});

Then("the build fails, naming the post's file but not the organisation", async ({ $testInfo }) => {
  const { status, output } = finishedBuild();
  await $testInfo.attach('build output', { body: output, contentType: 'text/plain' });
  expect(status, output).not.toBe(0);
  expect(output).toContain(state.writtenFile);
  const folded = output.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
  expect(folded.includes(ORG.toLowerCase())).toBe(false);
});

Then("no file in dist\\/ contains the organisation's name", () => {
  // A build that stops before writing pages leaves no dist/, and so no file that names it.
  const dist = join(copyDir(), 'dist');
  if (!existsSync(dist)) return;
  const files = readFiles(dist);
  if (files.size === 0) return;
  const forms = (name: string) => [...plainForms(name), ...encodedForms(name)];
  expect(filesWithNames(files, [ORG], forms)).toEqual([]);
});
