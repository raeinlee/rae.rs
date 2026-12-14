// Site copy (§2.3, OD-5): every string a visitor reads comes from site.yml in the content folder.
// Dev and preview builds fill any group of strings the owner's file lacks from the mock twin,
// _mock/site.yml, and mark the site as mock; production builds read only the owner's file and
// stop, naming the cause, when it is missing, incomplete or marked mock (R-CNT-10, ADR-0033).
// Pages and tests read strings through this loader, never by hard-coding them.

import { existsSync, readFileSync } from 'node:fs';
import { parse } from 'yaml';
import {
  COLLECTIONS,
  collectionSource,
  contentRoot,
  contentRootName,
  isProduction,
  LOG_KINDS,
} from './collections.ts';
import type { LogKind } from './log.ts';

export const SITE_FILE = 'site.yml';
export const MOCK_SITE_FILE = '_mock/site.yml';

export interface Copy {
  lang: string;
  /** The site's summary for search engines, on every page that sets none of its own (R-CNT-05). */
  description: string;
  /** The site's name, in the header of every page. */
  name: string;
  home: { title: string; heading: string; intro: string };
  notFound: { title: string; heading: string; body: string };
  footer: { mockMarker: string };
  /** The about page: its title and heading, the bio, the log's heading, and each log kind's word. */
  about: {
    title: string;
    heading: string;
    bio: string;
    logHeading: string;
    kinds: Record<LogKind, string>;
  };
  /** The posts list and each post page (R-CNT-02). */
  posts: {
    listTitle: string;
    listHeading: string;
    dateLabel: string;
    tagsLabel: string;
    /** The line shown where the posts would be when none is published (R-CNT-11). */
    empty: string;
  };
  /** The work list and work pages: titles, field labels, and the end of a running period. */
  work: {
    title: string;
    heading: string;
    role: string;
    org: string;
    period: string;
    ongoing: string;
    stack: string;
    outcomes: string;
    links: string;
  };
  /** The home page's section headings and the owner's contact links (ADR-0055). */
  homeSections: {
    postsHeading: string;
    workHeading: string;
    contactHeading: string;
    contactLinks: { label: string; url: string }[];
  };
  /** The navigation on every page: its accessible name and each section's link (ADR-0055). */
  nav: { label: string; posts: string; work: string; about: string };
  /**
   * What search engines and link previews read (R-CNT-05, ADR-0063): the descriptions of the
   * pages whose words come only from site.yml (the home page uses `description`), and the
   * owner's name in the Person JSON-LD. Visitors never see them on the page.
   */
  meta: {
    postsDescription: string;
    workDescription: string;
    aboutDescription: string;
    notFoundDescription: string;
    personName: string;
  };
}

export interface Site extends Copy {
  /** True when any copy or content in the build is mock, which the footer marks (R-CNT-10). */
  mock: boolean;
}

/** Every string the pages use, as dotted paths, and the lists of links in LINK_LISTS. */
export const REQUIRED = [
  'lang',
  'description',
  'name',
  'home.title',
  'home.heading',
  'home.intro',
  'notFound.title',
  'notFound.heading',
  'notFound.body',
  'footer.mockMarker',
  'about.title',
  'about.heading',
  'about.bio',
  'about.logHeading',
  ...LOG_KINDS.map((kind) => `about.kinds.${kind}`),
  'posts.listTitle',
  'posts.listHeading',
  'posts.dateLabel',
  'posts.tagsLabel',
  'posts.empty',
  'work.title',
  'work.heading',
  'work.role',
  'work.org',
  'work.period',
  'work.ongoing',
  'work.stack',
  'work.outcomes',
  'work.links',
  'homeSections.postsHeading',
  'homeSections.workHeading',
  'homeSections.contactHeading',
  'homeSections.contactLinks',
  'nav.label',
  'nav.posts',
  'nav.work',
  'nav.about',
  'meta.postsDescription',
  'meta.workDescription',
  'meta.aboutDescription',
  'meta.notFoundDescription',
  'meta.personName',
];

/** The paths in REQUIRED that hold a list of links, each with a label and an address. */
export const LINK_LISTS = ['homeSections.contactLinks'];

/** The groups of strings, by the first part of their path. A group falls back as a whole. */
export const GROUPS = [...new Set(REQUIRED.map((path) => path.split('.')[0] as string))];

/** A site.yml file: its name as the build reports it, and its contents (undefined if absent). */
export interface SiteFile {
  name: string;
  data: unknown;
}

const PRODUCTION = 'a production build (SITE_ENV=production)';

const valueAt = (data: unknown, path: string): unknown =>
  path
    .split('.')
    .reduce<unknown>(
      (node, key) =>
        typeof node === 'object' && node !== null
          ? (node as Record<string, unknown>)[key]
          : undefined,
      data,
    );

const isText = (value: unknown) => typeof value === 'string' && value.trim() !== '';

const isLinkList = (value: unknown) =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every((link) => isText(valueAt(link, 'label')) && isText(valueAt(link, 'url')));

const missingStrings = (data: unknown, paths: string[]) =>
  paths.filter((path) => !(LINK_LISTS.includes(path) ? isLinkList : isText)(valueAt(data, path)));

const pathsOf = (groups: string[]) =>
  REQUIRED.filter((path) => groups.includes(path.split('.')[0] as string));

/** A site file's `mock` flag: false when absent; anything but true or false is an error. */
export function mockFlag(file: SiteFile): boolean {
  const flag = valueAt(file.data, 'mock') ?? false;
  if (typeof flag !== 'boolean') throw new Error(`${file.name}: "mock" must be true or false`);
  return flag;
}

/** Fails, naming the file and every path, when the file lacks any of the given strings. */
export function requireStrings(file: SiteFile, paths: string[]): void {
  const missing = missingStrings(file.data, paths);
  if (missing.length > 0) {
    throw new Error(`${file.name} is missing these strings: ${missing.join(', ')}`);
  }
}

const pick = (data: unknown, groups: string[]) =>
  Object.fromEntries(groups.map((group) => [group, valueAt(data, group)]));

export function parseYaml(name: string, text: string): unknown {
  try {
    return parse(text);
  } catch {
    throw new Error(`${name} is not valid YAML`);
  }
}

/**
 * Chooses the copy a build uses. `readMock` is called only when a dev or preview build needs a
 * group the owner's file lacks.
 */
export function chooseCopy(
  real: SiteFile,
  readMock: () => SiteFile,
  production: boolean,
): { copy: Copy; mock: boolean } {
  if (production) {
    if (real.data === undefined) {
      throw new Error(`${real.name} is missing, and ${PRODUCTION} needs the owner's site copy`);
    }
    requireStrings(real, REQUIRED);
    if (mockFlag(real)) {
      throw new Error(
        `${real.name} is marked "mock: true", and ${PRODUCTION} must not contain mock content`,
      );
    }
    return { copy: pick(real.data, GROUPS) as unknown as Copy, mock: false };
  }
  const realIsMock = mockFlag(real);
  const fallback = GROUPS.filter((group) => missingStrings(real.data, pathsOf([group])).length > 0);
  let copy = pick(real.data, GROUPS);
  if (fallback.length > 0) {
    const mock = readMock();
    requireStrings(mock, pathsOf(fallback));
    copy = { ...copy, ...pick(mock.data, fallback) };
  }
  return { copy: copy as unknown as Copy, mock: realIsMock || fallback.length > 0 };
}

/** Reads a site.yml file in the content folder; its data is undefined when it doesn't exist. */
function readSiteFile(env: Record<string, string | undefined>, cwd: string, file: string) {
  const name = `${contentRootName(env)}/${file}`;
  const url = new URL(file, contentRoot(env, cwd));
  const data = existsSync(url) ? parseYaml(name, readFileSync(url, 'utf8')) : undefined;
  return { name, data };
}

/**
 * The site.yml files a build may read, as documents for the redaction check (R-CNT-08): the
 * owner's, and in a dev or preview build the mock one. Files that don't exist are left out.
 */
export function siteDocuments(
  env: Record<string, string | undefined> = process.env,
  cwd: string = process.cwd(),
): { filePath: string; data: object }[] {
  const files = isProduction(env) ? [SITE_FILE] : [SITE_FILE, MOCK_SITE_FILE];
  return files
    .map((file) => readSiteFile(env, cwd, file))
    .filter((file) => file.data instanceof Object)
    .map((file) => ({ filePath: file.name, data: file.data as object }));
}

/** The site copy of the build that `env` describes, run from `cwd`. */
export function loadSite(
  env: Record<string, string | undefined> = process.env,
  cwd: string = process.cwd(),
): Site {
  const production = isProduction(env);
  const { copy, mock } = chooseCopy(
    readSiteFile(env, cwd, SITE_FILE),
    () => readSiteFile(env, cwd, MOCK_SITE_FILE),
    production,
  );
  const mockContent = COLLECTIONS.some((c) => collectionSource(c, env, cwd) === 'mock');
  return { ...copy, mock: mock || mockContent };
}
