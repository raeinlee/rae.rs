// The three content collections and their schemas (R-CNT-01, ADR-0032). src/content.config.ts
// hands these to Astro, which checks every entry when the site is built and stops the build,
// naming the file and the field, when one breaks them. Each collection reads either the owner's
// folder or the mock one, and production builds never read mock entries (R-CNT-10, ADR-0033).

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import type { Loader, LoaderContext } from 'astro/loaders';
import { z } from 'astro/zod';
import { parse } from 'yaml';

export const COLLECTIONS = ['posts', 'work', 'log'] as const;
export type Collection = (typeof COLLECTIONS)[number];

export const SUMMARY_MAX = 160;
export const OUTCOMES_MAX = 5;
export const LOG_KINDS = ['talk', 'release', 'publication', 'award', 'oss', 'milestone'] as const;

/** The environment variable that moves the content folder; only builds read it (ADR-0032). */
export const CONTENT_ROOT_VARIABLE = 'CONTENT_ROOT';
const DEFAULT_CONTENT_ROOT = 'src/content';
const MOCK_FOLDER = '_mock';

/** The environment variable that makes a build a production build (R-CNT-10, ADR-0019). */
export const SITE_ENV_VARIABLE = 'SITE_ENV';

type Env = Record<string, string | undefined>;

/** True for a production build. Unset means preview (ADR-0019); any other value is a mistake. */
export function isProduction(env: Env): boolean {
  const value = env[SITE_ENV_VARIABLE];
  if (value === 'production') return true;
  if (value === undefined || value === '' || value === 'preview') return false;
  throw new Error(`${SITE_ENV_VARIABLE} must be "production" or "preview", not "${value}"`);
}

/** The file types each collection reads: Markdown only (ADR-0076), or YAML for the log. */
export const EXTENSIONS: Record<Collection, readonly string[]> = {
  posts: ['md'],
  work: ['md'],
  log: ['yml', 'yaml'],
};

/** Text with something in it besides spaces. */
const text = z.string().trim().min(1);

/**
 * A day the calendar has, written `YYYY-MM-DD`. Only text: the loader hands the schema the date
 * as the file writes it (keepWrittenDates), so 30 February is refused instead of becoming
 * 2 March (ADR-0096).
 */
const day = z.iso
  .date({ error: 'must be a day the calendar has, written YYYY-MM-DD' })
  .transform((value) => new Date(value));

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
        // Later checks still run, so a build names every problem at once.
        continue: true,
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

/** Where a collection's entries come from: the owner's folder or the mock one (§2.3). */
export type Source = 'real' | 'mock';

/** The glob patterns for a collection's entries in the given folder. */
export function sources(collection: Collection, source: Source): string[] {
  const extensions = EXTENSIONS[collection];
  const pattern = extensions.length === 1 ? extensions[0] : `{${extensions.join(',')}}`;
  const files = `${collection}/**/*.${pattern}`;
  return [source === 'mock' ? `${MOCK_FOLDER}/${files}` : files];
}

/** An entry's id, which later becomes its address: its file name without folders or extension. */
export function entryId(entry: string): string {
  const name = entry.slice(entry.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

/** The content folder as given: CONTENT_ROOT, or src/content, without a trailing slash. */
export function contentRootName(env: Env): string {
  return (env[CONTENT_ROOT_VARIABLE] || DEFAULT_CONTENT_ROOT).replace(/\/$/, '');
}

/** The content folder as a file URL: CONTENT_ROOT, relative to `cwd`, or src/content. */
export function contentRoot(env: Env, cwd: string): URL {
  return new URL(`${contentRootName(env)}/`, pathToFileURL(`${cwd}/`));
}

/** True when the owner's folder for a collection holds at least one entry file. */
export function hasRealEntries(root: URL, collection: Collection): boolean {
  const dir = new URL(`${collection}/`, root);
  if (!existsSync(dir)) return false;
  return readdirSync(dir, { recursive: true, withFileTypes: true }).some(
    (entry) =>
      entry.isFile() && EXTENSIONS[collection].some((ext) => entry.name.endsWith(`.${ext}`)),
  );
}

/**
 * Where a build reads a collection from (R-CNT-10). Production: always the owner's folder, even
 * when it is empty (R-CNT-11). Dev and preview: the owner's folder when it has entries, else the
 * mock one.
 */
export function collectionSource(collection: Collection, env: Env, cwd: string): Source {
  if (isProduction(env) || hasRealEntries(contentRoot(env, cwd), collection)) return 'real';
  return 'mock';
}

export const MOCK_IN_PRODUCTION =
  'is true, and a production build (SITE_ENV=production) must not contain mock content';

/** The schema, also rejecting any entry marked `mock: true`: what production builds use. */
export function forbidMock<T extends z.ZodType<{ mock?: boolean | undefined }>>(schema: T): T {
  return schema.check((ctx) => {
    if (ctx.value.mock === true) {
      ctx.issues.push({
        code: 'custom',
        input: ctx.value.mock,
        path: ['mock'],
        message: MOCK_IN_PRODUCTION,
      });
    }
  });
}

// The first block between two `---` lines: a Markdown file's frontmatter, which comes first. A
// YAML file has none (Astro refuses a file of several YAML documents before this runs).
const FRONTMATTER = /---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

/**
 * The entry's data with its `date` as the file writes it (ADR-0096). Astro reads an unquoted date
 * as a YAML timestamp, which turns a day the calendar lacks into another day; reading the
 * frontmatter (or the whole YAML file) again without timestamps gives back the text.
 */
export function writtenDate<T>(data: T, text: string): T {
  if (!((data as { date?: unknown } | null)?.date instanceof Date)) return data;
  const yaml = FRONTMATTER.exec(text)?.[1] ?? text;
  const written = (parse(yaml) as { date?: unknown } | null)?.date;
  return typeof written === 'string' ? ({ ...(data as object), date: written } as T) : data;
}

/** The loader, with each entry's date given to the schema as its file writes it (ADR-0096). */
export function keepWrittenDates(loader: Loader): Loader {
  return {
    ...loader,
    load: (context: LoaderContext) =>
      loader.load({
        ...context,
        parseData: (props) =>
          context.parseData(
            props.filePath === undefined
              ? props
              : { ...props, data: writtenDate(props.data, readFileSync(props.filePath, 'utf8')) },
          ),
      }),
  };
}
