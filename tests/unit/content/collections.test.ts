// The collection schemas and where they read from (R-CNT-01, ADR-0032).

import { describe, expect, it } from 'vitest';
import {
  COLLECTIONS,
  CONTENT_ROOT_VARIABLE,
  contentRoot,
  entryId,
  LOG_KINDS,
  logSchema,
  OUTCOMES_MAX,
  postSchema,
  SUMMARY_MAX,
  sources,
  workSchema,
} from '../../../src/lib/content/collections.ts';

const post = {
  title: 'A post',
  summary: 'A summary.',
  date: new Date('2026-01-01'),
};

const work = {
  title: 'A job',
  role: 'A role',
  org: 'An org',
  orgVisibility: 'named',
  period: { start: '2020-01' },
  order: 1,
};

const log = { date: new Date('2026-01-01'), kind: 'talk', title: 'A talk' };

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
      tags: [],
      draft: false,
      lang: 'en',
      math: false,
    });
  });

  it('accepts every field set', () => {
    const full = { ...post, tags: ['a'], draft: true, lang: 'ja', math: true, mock: true };
    expect(postSchema.parse(full)).toEqual(full);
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
    ['tags that are not a list', { tags: 'a' }, 'tags'],
    ['an empty tag', { tags: [''] }, 'tags.0'],
    ['a draft flag that is not true or false', { draft: 'yes' }, 'draft'],
    ['a math flag that is not true or false', { math: 1 }, 'math'],
    ['a mock flag that is not true or false', { mock: 'true' }, 'mock'],
    ['an unknown field, such as a misspelt one', { drafts: true }, ''],
  ])('rejects %s', (_, change, path) => {
    expect(rejected(postSchema, { ...post, ...change })).toEqual([path]);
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

describe('log', () => {
  it.each(LOG_KINDS)('accepts the kind "%s"', (kind) => {
    expect(rejected(logSchema, { ...log, kind })).toEqual([]);
  });

  it('lists the six kinds R-CNT-01 names', () => {
    expect(LOG_KINDS).toEqual(['talk', 'release', 'publication', 'award', 'oss', 'milestone']);
  });

  it('accepts a link and a note', () => {
    const full = { ...log, url: 'https://example.org/talk', note: 'A note', mock: true };
    expect(logSchema.parse(full)).toEqual(full);
  });

  it.each([
    ['an unknown kind', { kind: 'podcast' }, 'kind'],
    ['a missing date', { date: undefined }, 'date'],
    ['a missing title', { title: undefined }, 'title'],
    ['a link that is not a web address', { url: 'not a url' }, 'url'],
    ['an empty note', { note: '' }, 'note'],
    ['an unknown field', { link: 'https://example.org/' }, ''],
  ])('rejects %s', (_, change, path) => {
    expect(rejected(logSchema, { ...log, ...change })).toEqual([path]);
  });
});

describe('where entries come from', () => {
  it('names the three collections', () => {
    expect(COLLECTIONS).toEqual(['posts', 'work', 'log']);
  });

  it('reads each collection from the real folder and from _mock/', () => {
    expect(sources('posts')).toEqual(['posts/**/*.{md,mdx}', '_mock/posts/**/*.{md,mdx}']);
    expect(sources('work')).toEqual(['work/**/*.{md,mdx}', '_mock/work/**/*.{md,mdx}']);
    expect(sources('log')).toEqual(['log/**/*.{yml,yaml}', '_mock/log/**/*.{yml,yaml}']);
  });

  it('names each entry after its file, without folders or extension', () => {
    expect(entryId('posts/hello-world.md')).toBe('hello-world');
    expect(entryId('_mock/posts/deep/a.b.mdx')).toBe('a.b');
    expect(entryId('log/2026-01-talk.yml')).toBe('2026-01-talk');
    expect(entryId('noext')).toBe('noext');
    expect(entryId('posts/.hidden')).toBe('.hidden');
  });

  it('reads content from src/content unless CONTENT_ROOT says otherwise', () => {
    expect(CONTENT_ROOT_VARIABLE).toBe('CONTENT_ROOT');
    expect(contentRoot({}, '/repo').href).toBe('file:///repo/src/content/');
    expect(contentRoot({ CONTENT_ROOT: '' }, '/repo').href).toBe('file:///repo/src/content/');
    expect(contentRoot({ CONTENT_ROOT: 'other' }, '/repo').href).toBe('file:///repo/other/');
    expect(contentRoot({ CONTENT_ROOT: '/abs/dir/' }, '/repo').href).toBe('file:///abs/dir/');
  });
});
