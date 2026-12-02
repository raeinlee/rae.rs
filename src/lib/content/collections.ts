// The three content collections and their schemas (R-CNT-01, ADR-0032). src/content.config.ts
// hands these to Astro, which checks every entry when the site is built and stops the build,
// naming the file and the field, when one breaks them.

import { pathToFileURL } from 'node:url';
import { z } from 'astro/zod';

export const COLLECTIONS = ['posts', 'work', 'log'] as const;
export type Collection = (typeof COLLECTIONS)[number];

export const SUMMARY_MAX = 160;
export const OUTCOMES_MAX = 5;
export const LOG_KINDS = ['talk', 'release', 'publication', 'award', 'oss', 'milestone'] as const;

/** The environment variable that moves the content folder; only builds read it (ADR-0032). */
export const CONTENT_ROOT_VARIABLE = 'CONTENT_ROOT';
const DEFAULT_CONTENT_ROOT = 'src/content';
const MOCK_FOLDER = '_mock';

/** The file types each collection reads: Markdown and MDX, or YAML for the log. */
export const EXTENSIONS: Record<Collection, readonly string[]> = {
  posts: ['md', 'mdx'],
  work: ['md', 'mdx'],
  log: ['yml', 'yaml'],
};

/** Text with something in it besides spaces. */
const text = z.string().trim().min(1);

/** A day, as YAML's date or as `YYYY-MM-DD` text. */
const day = z.union([z.date(), z.iso.date().transform((value) => new Date(value))]);

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'must be a month written YYYY-MM');

const webAddress = z.url({ protocol: /^https?$/, error: 'must be an http or https address' });

/** Counts characters as people do, so an emoji counts once, not as two UTF-16 units. */
const characters = (value: string) => [...value].length;

export const postSchema = z.strictObject({
  title: text,
  summary: text.refine((value) => characters(value) <= SUMMARY_MAX, {
    error: `must be at most ${SUMMARY_MAX} characters`,
  }),
  date: day,
  tags: z.array(text).default([]),
  draft: z.boolean().default(false),
  lang: text.default('en'),
  math: z.boolean().default(false),
  mock: z.boolean().optional(),
});

export const workSchema = z
  .strictObject({
    title: text,
    role: text,
    org: text,
    // Redacted unless the entry names the org (D-10).
    orgVisibility: z.enum(['named', 'redacted']).default('redacted'),
    orgDescriptor: text.optional(),
    period: z.strictObject({ start: month, end: month.optional() }),
    stack: z.array(text).default([]),
    outcomes: z.array(text).max(OUTCOMES_MAX).default([]),
    links: z.array(z.strictObject({ label: text, url: webAddress })).default([]),
    featured: z.boolean().default(false),
    order: z.int(),
    mock: z.boolean().optional(),
  })
  .check((ctx) => {
    const { orgVisibility, orgDescriptor } = ctx.value;
    if (orgVisibility === 'redacted' && orgDescriptor === undefined) {
      ctx.issues.push({
        code: 'custom',
        input: ctx.value,
        path: ['orgDescriptor'],
        message: 'is required when orgVisibility is "redacted"',
      });
    }
  });

export const logSchema = z.strictObject({
  date: day,
  kind: z.enum(LOG_KINDS),
  title: text,
  url: webAddress.optional(),
  note: text.optional(),
  mock: z.boolean().optional(),
});

/** The glob patterns for a collection: the owner's folder, then the mock one (§2.3). */
export function sources(collection: Collection): string[] {
  const files = `${collection}/**/*.{${EXTENSIONS[collection].join(',')}}`;
  return [files, `${MOCK_FOLDER}/${files}`];
}

/** An entry's id, which later becomes its address: its file name without folders or extension. */
export function entryId(entry: string): string {
  const name = entry.slice(entry.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

/** The content folder as a file URL: CONTENT_ROOT, relative to `cwd`, or src/content. */
export function contentRoot(env: Record<string, string | undefined>, cwd: string): URL {
  const root = env[CONTENT_ROOT_VARIABLE] || DEFAULT_CONTENT_ROOT;
  return new URL(`${root.replace(/\/?$/, '/')}`, pathToFileURL(`${cwd}/`));
}
