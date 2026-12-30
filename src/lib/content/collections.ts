// The three content collections and their schemas (R-CNT-01, ADR-0032). src/content.config.ts
// hands these to Astro, which checks every entry when the site is built and stops the build,
// naming the file and the field, when one breaks them. Every build has one content root, which
// the content step (build.ts) fills for its mode before Astro runs (§4.6.1, ADR-0109): the
// content folder in production and private builds, the mock tree in preview. Astro reads the
// documents the projection makes of it (§4.3, ADR-0142).

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import type { Loader, LoaderContext } from 'astro/loaders';
import { z } from 'astro/zod';
import { parse } from 'yaml';
import type { Mode } from './prepare.ts';

export const COLLECTIONS = ['posts', 'work', 'log'] as const;
export type Collection = (typeof COLLECTIONS)[number];

export const SUMMARY_MAX = 160;
export const OUTCOMES_MAX = 5;
export const LOG_KINDS = ['talk', 'release', 'publication', 'award', 'oss', 'milestone'] as const;

/** The environment variable that moves the content folder; only builds read it (ADR-0032). */
export const CONTENT_ROOT_VARIABLE = 'CONTENT_ROOT';
const DEFAULT_CONTENT_ROOT = 'src/content';

/** The mock tree, the only content a preview build reads (§2.3, §4.6.1). */
export const MOCK_TREE = 'src/content/_mock';
/** The build's one content root, which the content step fills and projects (ADR-0109). */
export const PREPARED_ROOT = 'src/generated/content';
/** The projection's documents of that root (§4.4.5), which Astro reads (§4.3, ADR-0142). */
export const DOCUMENTS_ROOT = 'src/generated/documents';

/** The environment variable that makes a build a production build (R-CNT-10, ADR-0019). */
export const SITE_ENV_VARIABLE = 'SITE_ENV';

type Env = Record<string, string | undefined>;

/**
 * The build's mode (§4.6.1): production, private or preview. Unset means preview (ADR-0019); any
 * other value is a mistake.
 */
export function buildMode(env: Env): Mode {
  const value = env[SITE_ENV_VARIABLE];
  if (value === 'production' || value === 'private') return value;
  if (value === undefined || value === '' || value === 'preview') return 'preview';
  throw new Error(
    `${SITE_ENV_VARIABLE} must be "production", "private" or "preview", not "${value}"`,
  );
}

/** True for a production build only. */
export function isProduction(env: Env): boolean {
  return buildMode(env) === 'production';
}

/** The file type each collection reads: Markdown only (ADR-0076), or YAML for the log (§2.3). */
export const EXTENSIONS: Record<Collection, readonly string[]> = {
  posts: ['md'],
  work: ['md'],
  log: ['yml'],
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
  lang: text.default('en'),
  mock: z.boolean().optional(),
});

const workFields = {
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
};

const DESCRIBED = {
  path: ['orgDescriptor'],
  error: 'is required when orgVisibility is "redacted"',
};
const isDescribed = (entry: { orgVisibility: string; orgDescriptor?: string | undefined }) =>
  entry.orgVisibility === 'named' || entry.orgDescriptor !== undefined;

export const workSchema = z.strictObject(workFields).refine(isDescribed, DESCRIBED);

/**
 * A published work entry (§4.4.5): a source's fields, with the org exactly when it is named. Pages
 * read these, so a redacted name can't reach one (R-CNT-08, ADR-0142).
 */
export const workDocumentSchema = z
  .strictObject({ ...workFields, org: text.optional() })
  .refine(isDescribed, DESCRIBED)
  .refine((entry) => (entry.orgVisibility === 'named') === (entry.org !== undefined), {
    path: ['org'],
    error: 'must be there exactly when orgVisibility is "named"',
  });

export const logSchema = z.strictObject({
  date: day,
  kind: z.enum(LOG_KINDS),
  title: text,
  url: webAddress.optional(),
  note: text.optional(),
  mock: z.boolean().optional(),
});

/** The glob patterns for a collection's published documents: one folder, no deeper. */
export function documentFiles(collection: Collection): string[] {
  return [`${collection}/*.${collection === 'log' ? 'json' : 'md'}`];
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

/** The build's one content root, under `cwd` (ADR-0109). */
export function preparedRoot(cwd: string): URL {
  return new URL(`${PREPARED_ROOT}/`, pathToFileURL(`${cwd}/`));
}

/** The published documents, under `cwd` (ADR-0142). */
export function documentsRoot(cwd: string): URL {
  return new URL(`${DOCUMENTS_ROOT}/`, pathToFileURL(`${cwd}/`));
}

/**
 * The prepared file a published document was projected from, both relative to the build's folder.
 * Any other path is left as it is.
 */
export function preparedPath(path: string): string {
  const prefix = `${DOCUMENTS_ROOT}/`;
  if (!path.startsWith(prefix)) return path;
  return `${PREPARED_ROOT}/${path.slice(prefix.length).replace(/\.json$/, '.yml')}`;
}

/**
 * The folder the build's content root was filled from: the content folder in production and
 * private builds, or the mock tree.
 */
export function sourceRootName(env: Env): string {
  return buildMode(env) === 'preview' ? MOCK_TREE : contentRootName(env);
}

/**
 * A file's name as the owner knows it: a file of the build's content root, or a document made of
 * one, given relative to the build's folder, is named by the file it was copied from. Any other
 * path is left as it is.
 */
export function sourceName(path: string, env: Env): string {
  const prefix = `${PREPARED_ROOT}/`;
  const prepared = preparedPath(path);
  return prepared.startsWith(prefix)
    ? `${sourceRootName(env)}/${prepared.slice(prefix.length)}`
    : path;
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
