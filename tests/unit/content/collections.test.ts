// The collection schemas and where they read from (R-CNT-01, ADR-0032, ADR-0109).

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  COLLECTIONS,
  CONTENT_ROOT_VARIABLE,
  contentRoot,
  contentRootName,
  DOCUMENTS_ROOT,
  documentFiles,
  documentsRoot,
  EXTENSIONS,
  entryId,
  isProduction,
  keepWrittenDates,
  LOG_KINDS,
  logSchema,
  MOCK_TREE,
  OUTCOMES_MAX,
  PREPARED_ROOT,
  postSchema,
  preparedPath,
  preparedRoot,
  SITE_ENV_VARIABLE,
  SUMMARY_MAX,
  sourceName,
  sourceRootName,
  workDocumentSchema,
  workSchema,
  writtenDate,
} from '../../../src/lib/content/collections.ts';

// Dates as the loader hands them to the schema: the text the file writes (ADR-0096).
const post = {
  title: 'A post',
  summary: 'A summary.',
  date: '2026-01-01',
};

/** The day the schema makes of the fixtures' date. */
const DAY = new Date('2026-01-01T00:00:00Z');

const work = {
  title: 'A job',
  role: 'A role',
  org: 'An org',
  orgVisibility: 'named',
  period: { start: '2020-01' },
  order: 1,
};

const log = { date: '2026-01-01', kind: 'talk', title: 'A talk' };

/** The dotted paths of the fields a parse rejects. */
function rejected(schema: { safeParse: (v: unknown) => unknown }, value: unknown): string[] {
  const result = schema.safeParse(value) as {
    success: boolean;
    error?: { issues: { path: PropertyKey[] }[] };
  };
  return result.success ? [] : (result.error?.issues ?? []).map((i) => i.path.join('.'));
}

describe('posts', () => {
  it('fills in the defaults', () => {
    expect(postSchema.parse(post)).toEqual({
      ...post,
      date: DAY,
      tags: [],
      lang: 'en',
    });
  });

  it('accepts every field set', () => {
    const full = { ...post, tags: ['a'], lang: 'ja', mock: true };
    expect(postSchema.parse(full)).toEqual({ ...full, date: DAY });
  });

  it('accepts a summary of exactly 160 characters, counting characters rather than code units', () => {
    expect(rejected(postSchema, { ...post, summary: 's'.repeat(SUMMARY_MAX) })).toEqual([]);
    expect(rejected(postSchema, { ...post, summary: '🧱'.repeat(SUMMARY_MAX) })).toEqual([]);
  });

  it('rejects a summary of 161 characters, naming the field', () => {
    expect(rejected(postSchema, { ...post, summary: 's'.repeat(SUMMARY_MAX + 1) })).toEqual([
      'summary',
    ]);
    expect(rejected(postSchema, { ...post, summary: '🧱'.repeat(SUMMARY_MAX + 1) })).toEqual([
      'summary',
    ]);
  });

  it('says how long a summary may be', () => {
    const result = postSchema.safeParse({ ...post, summary: 's'.repeat(SUMMARY_MAX + 1) });
    expect(result.error?.issues[0]?.message).toContain(String(SUMMARY_MAX));
  });

  it('accepts a date written as YYYY-MM-DD text', () => {
    expect(postSchema.parse({ ...post, date: '2026-02-03' }).date).toEqual(
      new Date('2026-02-03T00:00:00Z'),
    );
  });

  it.each([
    ['a missing title', { title: undefined }, 'title'],
    ['an empty title', { title: '  ' }, 'title'],
    ['a missing summary', { summary: undefined }, 'summary'],
    ['a missing date', { date: undefined }, 'date'],
    ['a date that is not a day', { date: '2026-13-01' }, 'date'],
    ['a null date', { date: null }, 'date'],
    ['a day the calendar lacks (QA F3)', { date: '2026-02-30' }, 'date'],
    ['29 February outside a leap year', { date: '2026-02-29' }, 'date'],
    ['a date with a time', { date: '2026-02-03T10:00:00Z' }, 'date'],
    ['a date object, which only YAML timestamps make (ADR-0096)', { date: DAY }, 'date'],
    ['tags that are not a list', { tags: 'a' }, 'tags'],
    ['an empty tag', { tags: [''] }, 'tags.0'],
    ['a draft key, since a draft is a location, not a field (R-PUB-05)', { draft: false }, ''],
    ['a math flag, since math is on in every post (R-CNT-07)', { math: true }, ''],
    ['a math flag of false', { math: false }, ''],
    ['a mock flag that is not true or false', { mock: 'true' }, 'mock'],
    ['an unknown field, such as a misspelt one', { drafts: true }, ''],
  ])('rejects %s', (_, change, path) => {
    expect(rejected(postSchema, { ...post, ...change })).toEqual([path]);
  });

  it('names the math field when it refuses it, so the build says what to remove (R-CNT-07)', () => {
    const issue = postSchema.safeParse({ ...post, math: true }).error?.issues[0];
    expect(issue).toMatchObject({ code: 'unrecognized_keys', keys: ['math'] });
    expect(issue?.message).toContain('math');
  });
});

describe('work', () => {
  it('fills in the defaults', () => {
    expect(workSchema.parse(work)).toEqual({
      ...work,
      stack: [],
      outcomes: [],
      links: [],
      featured: false,
    });
  });

  it('treats an entry as redacted unless it says otherwise (D-10)', () => {
    const { orgVisibility: _, ...unset } = work;
    expect(rejected(workSchema, unset)).toEqual(['orgDescriptor']);
    expect(workSchema.parse({ ...unset, orgDescriptor: 'A studio' }).orgVisibility).toBe(
      'redacted',
    );
  });

  it('requires a descriptor when the org is redacted, naming the field', () => {
    expect(rejected(workSchema, { ...work, orgVisibility: 'redacted' })).toEqual(['orgDescriptor']);
    const result = workSchema.safeParse({ ...work, orgVisibility: 'redacted' });
    expect(result.error?.issues[0]).toMatchObject({ code: 'custom' });
    expect(result.error?.issues[0]?.message).toContain('redacted');
  });

  it('accepts a redacted entry with a descriptor, and a named one without', () => {
    const redacted = { ...work, orgVisibility: 'redacted', orgDescriptor: 'A studio' };
    expect(rejected(workSchema, redacted)).toEqual([]);
    expect(rejected(workSchema, work)).toEqual([]);
  });

  it('reports the missing descriptor alongside other problems', () => {
    expect(rejected(workSchema, { ...work, orgVisibility: 'redacted', title: '' }).sort()).toEqual([
      'orgDescriptor',
      'title',
    ]);
  });

  it('says how a month and a link must be written', () => {
    const month = workSchema.safeParse({ ...work, period: { start: '2020' } });
    expect(month.error?.issues[0]?.message).toContain('YYYY-MM');
    const link = workSchema.safeParse({
      ...work,
      links: [{ label: 'x', url: 'ftp://example.org/' }],
    });
    expect(link.error?.issues[0]?.message).toContain('http or https');
  });

  it('accepts up to 5 outcomes and rejects 6', () => {
    const outcomes = (n: number) => Array.from({ length: n }, (_, i) => `Outcome ${i}`);
    expect(rejected(workSchema, { ...work, outcomes: outcomes(OUTCOMES_MAX) })).toEqual([]);
    expect(rejected(workSchema, { ...work, outcomes: outcomes(OUTCOMES_MAX + 1) })).toEqual([
      'outcomes',
    ]);
  });

  it('accepts a period with an end, and http and https links', () => {
    const full = {
      ...work,
      period: { start: '2020-01', end: '2021-12' },
      stack: ['TypeScript'],
      links: [
        { label: 'Site', url: 'https://example.org/' },
        { label: 'Old site', url: 'http://example.org/' },
      ],
      featured: true,
      mock: true,
    };
    expect(workSchema.parse(full)).toEqual({ ...full, outcomes: [] });
  });

  it.each([
    ['a start month written another way', { period: { start: '2020-1' } }, 'period.start'],
    ['a month 13', { period: { start: '2020-13' } }, 'period.start'],
    ['a month 00', { period: { start: '2020-00' } }, 'period.start'],
    ['a full date as the start', { period: { start: '2020-01-01' } }, 'period.start'],
    ['text before the start month', { period: { start: 'x2020-01' } }, 'period.start'],
    [
      'an end month written another way',
      { period: { start: '2020-01', end: 'now' } },
      'period.end',
    ],
    ['a missing period', { period: undefined }, 'period'],
    ['an unknown visibility', { orgVisibility: 'hidden' }, 'orgVisibility'],
    [
      'a link that is not a web address',
      { links: [{ label: 'x', url: 'javascript:alert(1)' }] },
      'links.0.url',
    ],
    [
      'a link whose scheme ends in https',
      { links: [{ label: 'x', url: 'xhttps://example.org/' }] },
      'links.0.url',
    ],
    [
      'a link whose scheme starts with https',
      { links: [{ label: 'x', url: 'httpsx://example.org/' }] },
      'links.0.url',
    ],
    ['a link without a label', { links: [{ url: 'https://example.org/' }] }, 'links.0.label'],
    ['an order that is not a whole number', { order: 1.5 }, 'order'],
    ['a missing order', { order: undefined }, 'order'],
    ['a missing role', { role: undefined }, 'role'],
    ['a missing org', { org: undefined }, 'org'],
    ['an unknown field', { company: 'x' }, ''],
  ])('rejects %s', (_, change, path) => {
    expect(rejected(workSchema, { ...work, ...change })).toEqual([path]);
  });
});

describe('published work entries (ADR-0142)', () => {
  const { org: _org, ...withoutOrg } = work;
  const redacted = { ...withoutOrg, orgVisibility: 'redacted', orgDescriptor: 'A studio' };

  it('hold an org exactly when it is named, so no page can be given a redacted one (R-CNT-08)', () => {
    expect(workDocumentSchema.parse(work).org).toBe('An org');
    expect(workDocumentSchema.parse(redacted)).not.toHaveProperty('org');
    expect(rejected(workDocumentSchema, { ...redacted, org: 'An org' })).toEqual(['org']);
    expect(rejected(workDocumentSchema, withoutOrg)).toEqual(['org']);
  });

  it('follow every other rule of a source', () => {
    const { orgDescriptor: _descriptor, ...undescribed } = redacted;
    expect(rejected(workDocumentSchema, undescribed)).toEqual(['orgDescriptor']);
    expect(rejected(workDocumentSchema, { ...work, title: '' })).toEqual(['title']);
    expect(rejected(workDocumentSchema, { ...work, extra: 1 })).toEqual(['']);
  });
});

describe('log', () => {
  it.each(LOG_KINDS)('accepts the kind "%s"', (kind) => {
    expect(rejected(logSchema, { ...log, kind })).toEqual([]);
  });

  it('lists the six kinds R-CNT-01 names', () => {
    expect(LOG_KINDS).toEqual(['talk', 'release', 'publication', 'award', 'oss', 'milestone']);
  });

  it('accepts a link and a note', () => {
    const full = { ...log, url: 'https://example.org/talk', note: 'A note', mock: true };
    expect(logSchema.parse(full)).toEqual({ ...full, date: DAY });
  });

  it.each([
    ['an unknown kind', { kind: 'podcast' }, 'kind'],
    ['a missing date', { date: undefined }, 'date'],
    ['a day the calendar lacks (QA F3)', { date: '2026-04-31' }, 'date'],
    ['a missing title', { title: undefined }, 'title'],
    ['a link that is not a web address', { url: 'not a url' }, 'url'],
    ['an empty note', { note: '' }, 'note'],
    ['an unknown field', { link: 'https://example.org/' }, ''],
  ])('rejects %s', (_, change, path) => {
    expect(rejected(logSchema, { ...log, ...change })).toEqual([path]);
  });
});

describe('dates as the file writes them (ADR-0096)', () => {
  const rolled = new Date('2026-03-02T00:00:00Z');

  it("gives back a frontmatter's date as written, where YAML made it another day", () => {
    const text = '---\ntitle: "T"\ndate: 2026-02-30\n---\n\nBody with date: 2020-01-01\n';
    expect(writtenDate({ title: 'T', date: rolled }, text)).toEqual({
      title: 'T',
      date: '2026-02-30',
    });
  });

  it('gives back the date of a frontmatter that ends the file', () => {
    expect(writtenDate({ date: rolled }, '---\ndate: 2026-02-30\n---')).toEqual({
      date: '2026-02-30',
    });
  });

  it('says what a date must be', () => {
    const result = postSchema.safeParse({ ...post, date: '2026-02-30' });
    expect(result.error?.issues[0]?.message).toBe(
      'must be a day the calendar has, written YYYY-MM-DD',
    );
  });

  it("gives back a YAML file's date as written", () => {
    expect(writtenDate({ date: rolled }, 'kind: talk\ndate: 2026-02-30\n')).toEqual({
      date: '2026-02-30',
    });
  });

  it('leaves data alone when its date is already text, missing or not plain text in the file', () => {
    expect(writtenDate({ date: '2026-02-30' }, 'date: 2026-02-28\n')).toEqual({
      date: '2026-02-30',
    });
    expect(writtenDate({ title: 'T' }, 'title: T\n')).toEqual({ title: 'T' });
    expect(writtenDate(null, '')).toBeNull();
    expect(writtenDate('text', 'date: 2026-01-01\n')).toBe('text');
    expect(writtenDate({ date: rolled }, 'date: [2026-02-30]\n')).toEqual({ date: rolled });
    expect(writtenDate({ date: rolled }, '')).toEqual({ date: rolled });
  });

  it("hands the schema each entry's date as its file writes it", async () => {
    const dir = mkdtempSync(join(tmpdir(), 'written-dates-'));
    try {
      const file = join(dir, 'a.yml');
      writeFileSync(file, 'date: 2026-02-30\n');
      const seen: unknown[] = [];
      const inner = {
        name: 'inner',
        load: async (context: { parseData: (props: object) => Promise<unknown> }) => {
          await context.parseData({ id: 'a', data: { date: rolled }, filePath: file });
          await context.parseData({ id: 'b', data: { date: rolled } });
        },
      };
      const loader = keepWrittenDates(inner as never);
      expect(loader.name).toBe('inner');
      await loader.load({
        parseData: async (props: { data: unknown }) => seen.push(props.data),
      } as never);
      expect(seen).toEqual([{ date: '2026-02-30' }, { date: rolled }]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('where entries come from', () => {
  it('names the three collections', () => {
    expect(COLLECTIONS).toEqual(['posts', 'work', 'log']);
  });

  it("reads each collection from its own folder of the build's one content root (§4.6.1)", () => {
    expect(documentFiles('posts')).toEqual(['posts/*.md']);
    expect(documentFiles('work')).toEqual(['work/*.md']);
    expect(documentFiles('log')).toEqual(['log/*.json']);
  });

  it('reads posts and work entries as Markdown only, and the log as .yml (R-CNT-01, ADR-0076)', () => {
    expect(EXTENSIONS).toEqual({ posts: ['md'], work: ['md'], log: ['yml'] });
  });

  it('names each entry after its file, without folders or extension', () => {
    expect(entryId('posts/hello-world.md')).toBe('hello-world');
    expect(entryId('_mock/posts/deep/a.b.mdx')).toBe('a.b');
    expect(entryId('log/2026-01-talk.yml')).toBe('2026-01-talk');
    expect(entryId('noext')).toBe('noext');
    expect(entryId('posts/.hidden')).toBe('.hidden');
  });

  it('takes the content folder from src/content unless CONTENT_ROOT says otherwise', () => {
    expect(CONTENT_ROOT_VARIABLE).toBe('CONTENT_ROOT');
    expect(contentRoot({}, '/repo').href).toBe('file:///repo/src/content/');
    expect(contentRoot({ CONTENT_ROOT: '' }, '/repo').href).toBe('file:///repo/src/content/');
    expect(contentRoot({ CONTENT_ROOT: 'other' }, '/repo').href).toBe('file:///repo/other/');
    expect(contentRoot({ CONTENT_ROOT: '/abs/dir/' }, '/repo').href).toBe('file:///abs/dir/');
  });

  it('names the content folder as it was given, without a trailing slash', () => {
    expect(contentRootName({})).toBe('src/content');
    expect(contentRootName({ CONTENT_ROOT: '' })).toBe('src/content');
    expect(contentRootName({ CONTENT_ROOT: 'other/' })).toBe('other');
    expect(contentRootName({ CONTENT_ROOT: 'other' })).toBe('other');
  });
});

describe("the build's one content root (§4.6.1, ADR-0109)", () => {
  it('prepares the root, and writes the documents, in folders of their own under src/generated', () => {
    expect(PREPARED_ROOT).toBe('src/generated/content');
    expect(DOCUMENTS_ROOT).toBe('src/generated/documents');
    expect(MOCK_TREE).toBe('src/content/_mock');
    expect(preparedRoot('/repo').href).toBe('file:///repo/src/generated/content/');
    expect(documentsRoot('/repo').href).toBe('file:///repo/src/generated/documents/');
  });

  it('reads the content folder in production, and only the mock tree in preview', () => {
    expect(sourceRootName({ SITE_ENV: 'production', CONTENT_ROOT: 'store/' })).toBe('store');
    expect(sourceRootName({ SITE_ENV: 'production' })).toBe('src/content');
    expect(sourceRootName({ CONTENT_ROOT: 'store' })).toBe(MOCK_TREE);
    expect(sourceRootName({})).toBe(MOCK_TREE);
  });

  it('names a file of the root by the file it was copied from', () => {
    const production = { SITE_ENV: 'production', CONTENT_ROOT: 'store' };
    expect(sourceName('src/generated/content/posts/a.md', production)).toBe('store/posts/a.md');
    expect(sourceName('src/generated/content/site.yml', {})).toBe('src/content/_mock/site.yml');
    expect(sourceName('src/generated/contents/a.md', {})).toBe('src/generated/contents/a.md');
    expect(sourceName('posts/a.md', production)).toBe('posts/a.md');
  });

  it('names a published document by the file it was projected from (ADR-0142)', () => {
    const production = { SITE_ENV: 'production', CONTENT_ROOT: 'store' };
    const documents = 'src/generated/documents';
    expect(sourceName(`${documents}/posts/a.md`, production)).toBe('store/posts/a.md');
    expect(sourceName(`${documents}/log/a.json`, production)).toBe('store/log/a.yml');
    expect(sourceName(`${documents}/site.json`, {})).toBe('src/content/_mock/site.yml');
    expect(preparedPath(`${documents}/log/a.json`)).toBe('src/generated/content/log/a.yml');
    expect(preparedPath('other/a.json')).toBe('other/a.json');
  });
});

describe('production and preview builds (R-CNT-10)', () => {
  it('is a production build only when SITE_ENV says so; unset means preview (ADR-0019)', () => {
    expect(SITE_ENV_VARIABLE).toBe('SITE_ENV');
    expect(isProduction({})).toBe(false);
    expect(isProduction({ SITE_ENV: '' })).toBe(false);
    expect(isProduction({ SITE_ENV: 'preview' })).toBe(false);
    expect(isProduction({ SITE_ENV: 'production' })).toBe(true);
  });

  it('rejects any other SITE_ENV, naming it', () => {
    expect(() => isProduction({ SITE_ENV: 'prod' })).toThrow(
      new Error('SITE_ENV must be "production", "private" or "preview", not "prod"'),
    );
  });
});
