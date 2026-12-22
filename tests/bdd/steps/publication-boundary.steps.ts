// Steps for features/content/publication-boundary.feature (R-CNT-08, R-NFR-06, R-PUB-05). Each
// scenario builds a copy of the sample site (site-build.ts) and reads what the build wrote or said:
// the documents, a page, _headers and the error. The build's own checks are never called here.

import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { DOCUMENTS_ROOT } from '../../../src/lib/content/collections.ts';
import { Given, Then } from './fixtures.ts';
import {
  copyDir,
  finishedBuild,
  frontmatter,
  SCENARIO_CONTENT,
  useSampleSite,
  writeEntry,
} from './site-build.ts';

const post = (title: string) => [
  `title: "${title}"`,
  'summary: "A fictional post written by a scenario."',
  'date: 2026-05-01',
];

// --- A redacted entry's document (R-CNT-08) ---

/** The sample site's work entries, with the organisation each one's source names. */
const REDACTED = { id: 'sample-harbour-survey', org: 'Quillmarsh Tidewright Collective' };
const NAMED = { id: 'sample-keeper', org: 'Sample Lighthouse Board' };

Given('a copy of the sample site, which has a named and a redacted work entry', () => {
  const dir = useSampleSite();
  for (const [{ id, org }, visibility] of [
    [REDACTED, 'redacted'],
    [NAMED, 'named'],
  ] as const) {
    const source = readFileSync(join(dir, 'work', `${id}.md`), 'utf8');
    expect(source).toContain(`org: "${org}"`);
    expect(source).toContain(`orgVisibility: ${visibility}`);
  }
});

/** The published document of a work entry: its text, and the fields on its second line. */
function workDocument(id: string): { text: string; fields: Record<string, unknown> } {
  const text = readFileSync(join(copyDir(), DOCUMENTS_ROOT, 'work', `${id}.md`), 'utf8');
  return { text, fields: JSON.parse(text.split('\n')[1] ?? '') };
}

Then(
  "the redacted entry's document has no organisation field and does not contain its name",
  () => {
    const { text, fields } = workDocument(REDACTED.id);
    expect(fields).toHaveProperty('orgVisibility', 'redacted');
    expect(fields).toHaveProperty('orgDescriptor');
    expect(fields).not.toHaveProperty('org');
    expect(text.toLowerCase()).not.toContain(REDACTED.org.toLowerCase());
  },
);

Then("the named entry's document gives its organisation", () => {
  expect(workDocument(NAMED.id).fields).toHaveProperty('org', NAMED.org);
});

// --- Image hosts (R-NFR-06, §4.8) ---

/** Fictional hosts under the reserved .example name. Nothing asks them for anything. */
const LISTED = 'pictures.scenario.example';
const UNLISTED = 'elsewhere.scenario.example';
const IMAGE_POST = 'scenario-linked-image';

function siteWithImageFrom(host: string): void {
  const dir = useSampleSite();
  appendFileSync(join(dir, 'site.yml'), `\nimage_hosts:\n  - ${LISTED}\n`);
  const text = `${frontmatter(post('Scenario post with an image'))}\n![A tide](https://${host}/tide.png)\n`;
  writeEntry('posts', `${IMAGE_POST}.md`, text);
}

Given(
  'a copy of the sample site that lists one image host, and a post with an image from another',
  () => siteWithImageFrom(UNLISTED),
);

Given('a copy of the sample site that lists one image host, and a post with an image from it', () =>
  siteWithImageFrom(LISTED),
);

Then('the error names the host that is not listed', () => {
  expect(finishedBuild().output).toContain(UNLISTED);
});

const built = (file: string) => readFileSync(join(copyDir(), 'dist', file), 'utf8');

Then('that post shows the image', () => {
  expect(built(`posts/${IMAGE_POST}/index.html`)).toContain(`src="https://${LISTED}/tide.png"`);
});

Then(
  "the security policy allows images from the site itself, YouTube's thumbnails and that host only",
  () => {
    const policies = [...built('_headers').matchAll(/Content-Security-Policy: (.*)/g)];
    expect(policies.length).toBeGreaterThan(0);
    for (const [, policy = ''] of policies) {
      const images = policy.split(';').find((part) => part.trim().startsWith('img-src '));
      // data: holds images written into the page itself, so it reaches no host.
      expect(images?.trim().split(/\s+/).slice(1).sort()).toEqual(
        ["'self'", 'data:', 'i.ytimg.com', LISTED].sort(),
      );
    }
  },
);

// --- An id both published and in drafts/ (R-PUB-05) ---

const TWICE = 'posts/scenario-published-and-draft.md';

Given('a copy of the sample site with a post that is also in drafts\\/ under the same id', () => {
  useSampleSite();
  const name = TWICE.slice('posts/'.length);
  writeEntry('drafts/posts', name, frontmatter(post('Scenario draft')));
  writeEntry('posts', name, frontmatter(post('Scenario post')));
});

Then('the error names the post and says it is both published and in drafts\\/', () => {
  expect(finishedBuild().output).toContain(
    `${SCENARIO_CONTENT}/${TWICE} is both published and in drafts/`,
  );
});
