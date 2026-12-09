// Steps for features/content/redaction.feature (R-CNT-08, D-10; ADR-0065). The redacted names come
// from the work entries the build read, the labels from site.yml (§2.3). The site's own redaction
// code is never called: names are looked for the way a reader would find them, in the files as
// written and in the pages as a browser reads them. G-REDACT searches dist/ again, on its own.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Locator, type Page } from '@playwright/test';
import { parse } from 'yaml';
import { pageRoutes } from '../../../gates/scripts/routes.ts';
import { loadSite } from '../../../src/lib/content/site.ts';
import { Given, Then, type Visitor, When } from './fixtures.ts';
import {
  copyDir,
  finishedBuild,
  frontmatter,
  state,
  useSampleSite,
  writeEntry,
} from './site-build.ts';
import { workEntries } from './work.steps.ts';

type Entry = ReturnType<typeof workEntries>[number];

const workAddress = (id: string) => `/work/${id}/`;

/**
 * Text as a reader compares names: compatibility forms folded (NFKC), lower case, and every run
 * of white space, hyphens, underscores and plus signs one space, so a slug or a name broken
 * across lines still matches (ADR-0065).
 */
const key = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\-_+]+/g, ' ')
    .trim();

const isRedacted = (e: Entry) => e.data.orgVisibility === 'redacted';
const redactedNames = () =>
  workEntries()
    .filter(isRedacted)
    .map((e) => e.data.org);

// --- Pages that list or describe work entries ---

/** The value the page gives under the label `term` in its description list. */
const fieldValue = (main: Locator, term: string) =>
  main
    .getByRole('term')
    .filter({ hasText: new RegExp(`^\\s*${RegExp.escape(term)}\\s*$`) })
    .locator('xpath=following-sibling::dd[1]');

/** The list item that links to a work entry's page. */
const itemFor = (scope: Locator, id: string) =>
  scope.getByRole('listitem').filter({ has: scope.page().locator(`a[href="${workAddress(id)}"]`) });

/**
 * Every string a browser or crawler reads from the open page: the document's whole text (the
 * head's title, styles and JSON-LD included), every attribute value of every element, those
 * values percent-decoded, and each JSON-LD block parsed and written again without escapes.
 */
async function pageStrings(page: Page): Promise<string[]> {
  const read = await page.evaluate(() => ({
    text: document.documentElement.textContent ?? '',
    attributes: [...document.querySelectorAll('*')].flatMap((element) =>
      [...element.attributes].map((attribute) => attribute.value),
    ),
    jsonLd: [...document.querySelectorAll('script[type="application/ld+json"]')].map(
      (block) => block.textContent ?? 'null',
    ),
  }));
  return [
    read.text,
    ...read.attributes,
    ...read.attributes.map(percentDecoded),
    ...read.jsonLd.map((json) => JSON.stringify(JSON.parse(json))),
  ];
}

/** The value percent-decoded, or as it is when it isn't valid percent-encoding. */
function percentDecoded(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Problems: each page string that contains one of the names, after both are normalized. */
async function namesOnPage(page: Page, names: string[], where: string): Promise<string[]> {
  const strings = (await pageStrings(page)).map(key);
  return names.flatMap((name, i) =>
    strings.some((s) => s.includes(key(name))) ? [`${where} contains redacted name #${i + 1}`] : [],
  );
}

interface Copy {
  labels: ReturnType<typeof loadSite>['work'];
  workHeading: string;
}

/** Checks the work list, the home page and each entry's page show `shown(entry)`. */
async function checkShown(
  visitor: Visitor,
  entries: Entry[],
  copy: Copy,
  shown: (e: Entry) => string,
) {
  const list = (await visitor.open('/work/', { reuse: true })).getByRole('main');
  for (const entry of entries)
    await expect(itemFor(list, entry.id), entry.id).toContainText(shown(entry));
  const home = (await visitor.open('/', { reuse: true }))
    .getByRole('main')
    .getByRole('region', { name: copy.workHeading, exact: true });
  for (const entry of entries) {
    const item = itemFor(home, entry.id);
    if ((await item.count()) > 0)
      await expect(item, `home: ${entry.id}`).toContainText(shown(entry));
  }
  for (const entry of entries) {
    const main = (await visitor.open(workAddress(entry.id), { reuse: true })).getByRole('main');
    await expect(fieldValue(main, copy.labels.org), entry.id).toHaveText(shown(entry));
  }
}

const servedCopy = (): Copy => {
  const site = loadSite();
  return { labels: site.work, workHeading: site.homeSections.workHeading };
};

When(
  'I open the work list, the home page and the page of every work entry',
  async ({ visitor }) => {
    expect(workEntries().length).toBeGreaterThan(0);
    // The home page lists featured entries; at least one of them must be there to be checked.
    const home = (await visitor.open('/'))
      .getByRole('main')
      .getByRole('region', { name: servedCopy().workHeading, exact: true });
    if (workEntries().some((e) => e.data.featured)) {
      await expect(home.getByRole('listitem').first()).toBeVisible();
    }
  },
);

Then(
  'each named entry shows its organisation where it is listed and on its own page',
  async ({ visitor }) => {
    const named = workEntries().filter((e) => !isRedacted(e));
    await checkShown(visitor, named, servedCopy(), (e) => e.data.org);
  },
);

Then('each redacted entry shows its descriptor there instead', async ({ visitor }) => {
  const redacted = workEntries().filter(isRedacted);
  await checkShown(visitor, redacted, servedCopy(), (e) => e.data.orgDescriptor ?? '');
});

Then("no page among them contains a redacted organisation's name", async ({ visitor }) => {
  const names = redactedNames();
  const addresses = ['/work/', '/', ...workEntries().map((e) => workAddress(e.id))];
  const problems: string[] = [];
  for (const address of addresses) {
    problems.push(
      ...(await namesOnPage(await visitor.open(address, { reuse: true }), names, address)),
    );
  }
  expect(problems).toEqual([]);
});

// --- The mock entries' hard cases ---

let mockOrgs: string[] = [];

When('I read the mock work entries', () => {
  const dir = 'src/content/_mock/work';
  mockOrgs = readdirSync(dir)
    .filter((file) => /\.mdx?$/.test(file))
    .map((file) => /^---\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(join(dir, file), 'utf8'))?.[1])
    .map((yaml) => parse(yaml ?? '') as { org?: string; orgVisibility?: string })
    .filter((data) => data.orgVisibility !== 'named')
    .map((data) => data.org ?? '');
  expect(mockOrgs.length).toBeGreaterThan(0);
});

Then(
  'their redacted organisations include a CJK name, a right-to-left name and a name with an emoji',
  () => {
    const has = (pattern: RegExp) => mockOrgs.some((org) => pattern.test(org));
    expect(has(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u)).toBe(
      true,
    );
    expect(has(/[\p{Script=Arabic}\p{Script=Hebrew}]/u)).toBe(true);
    expect(has(/\p{Extended_Pictographic}/u)).toBe(true);
  },
);

// --- Every file in dist/ ---

/** Every file under `dir`, relative to it, with its bytes read as UTF-8 and as Latin-1. */
export function readFiles(dir: string): Map<string, string[]> {
  const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) =>
    e.isFile(),
  );
  return new Map(
    files.map((e) => {
      const bytes = readFileSync(join(e.parentPath, e.name));
      const path = join(e.parentPath, e.name).slice(dir.length + 1);
      return [path, [bytes.toString('utf8'), bytes.toString('latin1')]];
    }),
  );
}

export let builtFiles = new Map<string, string[]>();

When('I read every file in the built site', () => {
  builtFiles = readFiles('dist');
});

Then('the files read include every page, the feed and the sitemap', () => {
  const read = [...builtFiles.keys()];
  for (const route of pageRoutes('dist')) expect(read).toContain(route.file);
  expect(read).toContain('rss.xml');
  expect(read.some((file) => /^sitemap.*\.xml$/.test(file))).toBe(true);
});

/** The name as plain text and as a slug, in any letter case. */
export const plainForms = (name: string) => [
  name,
  name.replace(/\s+/g, '-'),
  name.replace(/\s+/g, '_'),
];

const hex = (n: number) => n.toString(16).padStart(4, '0');
const units = (name: string) => [...name].flatMap((c) => [...c].map((u) => u.charCodeAt(0)));
const escapeHtml = (name: string) =>
  name.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`).replaceAll('&#38;', '&amp;');

/** The name written with character references, percent-encoding or JSON escapes. */
export const encodedForms = (name: string) => [
  escapeHtml(name),
  [...name].map((c) => `&#${c.codePointAt(0)};`).join(''),
  [...name].map((c) => `&#x${c.codePointAt(0)?.toString(16)};`).join(''),
  [...name].map((c) => (c.charCodeAt(0) > 0x7f ? `&#${c.codePointAt(0)};` : c)).join(''),
  encodeURIComponent(name),
  encodeURIComponent(name).replaceAll('%20', '+'),
  encodeURI(name),
  JSON.stringify(name).slice(1, -1),
  units(name)
    .map((u) => `\\u${hex(u)}`)
    .join(''),
  [...name].map((c) => (c.charCodeAt(0) > 0x7f ? JSON.stringify(c).slice(1, -1) : c)).join(''),
  units(name)
    .map((u) => (u > 0x7f ? `\\u${hex(u)}` : String.fromCharCode(u)))
    .join(''),
];

/** Problems: each file in `files` that contains a name in one of its forms, in any letter case. */
export function filesWithNames(
  files: Map<string, string[]>,
  names: string[],
  forms: (name: string) => string[],
  what = 'redacted name',
): string[] {
  expect(files.size).toBeGreaterThan(0);
  return [...files].flatMap(([file, readings]) => {
    const texts = readings.map((t) => t.toLowerCase());
    return names.flatMap((name, i) =>
      forms(name).some((form) => texts.some((t) => t.includes(form.toLowerCase())))
        ? [`${file} contains ${what} #${i + 1}`]
        : [],
    );
  });
}

Then("no file contains a redacted organisation's name in any letter case", () => {
  expect(filesWithNames(builtFiles, redactedNames(), plainForms)).toEqual([]);
});

Then(
  'no file contains it written with HTML character references, percent-encoding or JSON escapes',
  () => {
    expect(filesWithNames(builtFiles, redactedNames(), encodedForms)).toEqual([]);
  },
);

// --- Every page, as a browser reads it ---

let pageProblems: string[] = [];

When('I open every page of the site and read it as a browser does', async ({ visitor }) => {
  pageProblems = [];
  const routes = pageRoutes('dist');
  expect(routes.length).toBeGreaterThan(1);
  for (const route of routes) {
    const page = await visitor.open(route.url, { reuse: true });
    pageProblems.push(...(await namesOnPage(page, redactedNames(), route.url)));
  }
});

Then(
  "no page's text, attribute values, head tags or JSON-LD contain a redacted organisation's name",
  () => {
    expect(pageProblems).toEqual([]);
  },
);

// --- Addresses ---

Then("no redacted entry's address contains its organisation's name", async ({ visitor }) => {
  const redacted = workEntries().filter(isRedacted);
  expect(redacted.length).toBeGreaterThan(0);
  const main = visitor.page.getByRole('main');
  for (const { id, data } of redacted) {
    await expect(main.locator(`a[href="${workAddress(id)}"]`), id).toHaveCount(1);
    expect(key(decodeURIComponent(id)).includes(key(data.org)), id).toBe(false);
  }
});

// --- Builds of a scenario's own content ---

/** Fictional organisations, for scenario builds only. */
const UNSTATED_ORG = 'Hollowmere Signal Foundry';
const LEAKY_ORG = 'Moonwick Ferry Syndicate';
const UNSTATED_ID = 'unstated-visibility';

const entryFields = (org: string) => [
  'mock: true',
  `org: "${org}"`,
  'orgDescriptor: "Fictional maker of scenario signals"',
  'period:',
  '  start: "2025-01"',
  'order: 1',
];

Given('a copy of the sample site with a featured work entry that has no orgVisibility', () => {
  useSampleSite();
  writeEntry(
    'work',
    `${UNSTATED_ID}.md`,
    frontmatter([
      ...entryFields(UNSTATED_ORG),
      'title: "Scenario work entry with no visibility"',
      'role: "Scenario role"',
      'featured: true',
    ]),
  );
});

const scenarioCopy = (): Copy => {
  const site = loadSite({ CONTENT_ROOT: state.contentRoot }, copyDir());
  return { labels: site.work, workHeading: site.homeSections.workHeading };
};

Then(
  "the work list, the home page and the entry's own page show its descriptor",
  async ({ visitor }) => {
    visitor.servedFrom = join(copyDir(), 'dist');
    const copy = scenarioCopy();
    const descriptor = 'Fictional maker of scenario signals';
    const entry = { id: UNSTATED_ID, data: { orgDescriptor: descriptor } } as Entry;
    await checkShown(visitor, [entry], copy, () => descriptor);
    const home = (await visitor.open('/', { reuse: true })).getByRole('main');
    await expect(itemFor(home, UNSTATED_ID)).toHaveCount(1);
    const problems: string[] = [];
    for (const address of ['/work/', '/', workAddress(UNSTATED_ID)]) {
      problems.push(
        ...(await namesOnPage(
          await visitor.open(address, { reuse: true }),
          [UNSTATED_ORG],
          address,
        )),
      );
    }
    expect(problems).toEqual([]);
  },
);

Then("no file in that build contains its organisation's name", () => {
  const files = readFiles(join(copyDir(), 'dist'));
  const forms = (name: string) => [...plainForms(name), ...encodedForms(name)];
  expect(filesWithNames(files, [UNSTATED_ORG], forms)).toEqual([]);
});

Given(
  "a content folder with a redacted work entry whose organisation's name appears in its title, role, descriptor, stack, outcomes, a link and its body",
  () => {
    useSampleSite();
    const yaml = [
      'mock: true',
      `org: "${LEAKY_ORG}"`,
      'orgVisibility: redacted',
      `title: "${LEAKY_ORG.toUpperCase()}: a scenario title"`,
      `role: "Rower for ${LEAKY_ORG.replaceAll(' ', '&#32;')}"`,
      `orgDescriptor: "Fictional ferry operator, also known as ${LEAKY_ORG.toLowerCase().replaceAll(' ', '-')}"`,
      `stack: ["${LEAKY_ORG.replaceAll(' ', '_')} CLI"]`,
      `outcomes: ["Kept the timetable for ${LEAKY_ORG}."]`,
      'links:',
      '  - label: "Scenario link"',
      `    url: "https://example.org/${encodeURIComponent(LEAKY_ORG)}"`,
      'period:',
      '  start: "2025-01"',
      'order: 1',
    ];
    const body = `Scenario body that names ${LEAKY_ORG.split(' ').join('\n')} across lines.\n`;
    writeEntry('work', 'leaky-fields.md', `---\n${yaml.join('\n')}\n---\n\n${body}`);
  },
);

Given(
  "a content folder with a redacted work entry whose file name contains its organisation's name",
  () => {
    useSampleSite();
    writeEntry(
      'work',
      `${LEAKY_ORG.toLowerCase().replaceAll(' ', '-')}.md`,
      frontmatter([
        ...entryFields(LEAKY_ORG),
        'orgVisibility: redacted',
        'title: "Scenario work entry"',
        'role: "Scenario role"',
      ]),
    );
  },
);

Then(
  /^the error names the work entry's file and the fields ((?:"\w+"(?:, | and )?)+)$/,
  async ({ $testInfo }, list: string) => {
    const { output } = finishedBuild();
    await $testInfo.attach('build output', { body: output, contentType: 'text/plain' });
    // The fields are named on the lines that name the file, not anywhere in the build's log.
    const lines = output.split('\n').filter((line) => line.includes(state.writtenFile));
    expect(lines.length, output).toBeGreaterThan(0);
    const fields = [...list.matchAll(/"(\w+)"/g)].map((m) => m[1] ?? '');
    expect(fields.length).toBeGreaterThan(1);
    for (const field of fields) expect(lines.join('\n')).toMatch(new RegExp(`\\b${field}\\b`));
  },
);

Then("the error does not contain the organisation's name", () => {
  const { output } = finishedBuild();
  expect(key(output).includes(key(LEAKY_ORG))).toBe(false);
});
