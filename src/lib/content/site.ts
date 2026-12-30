// Site copy (§2.3, OD-5): every string a visitor reads comes from site.yml, read as the document
// the build publishes, site.json (§4.3, ADR-0142). The content step makes it from the owner's file
// in production, and from the mock twin in preview, whose pages are all marked mock (R-CNT-10). A
// build stops, naming the file it was made from, when site.yml is missing or incomplete, or, in
// production, marked mock (ADR-0033). Pages and tests read strings through this loader, never by
// hard-coding them.

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { readImageHosts } from '../images/hosts.ts';
import { VERIFY_STRINGS, type VerifyCopy } from '../verify/copy.ts';
import { CHAIN_STRINGS, type ChainCopy, type KeyCopy } from './chain-copy.ts';
import {
  buildMode,
  documentsRoot,
  LOG_KINDS,
  preparedRoot,
  sourceRootName,
} from './collections.ts';
import { readPreviewList } from './drafts.ts';
import type { LogKind } from './log.ts';
import { VERIFICATION_STRINGS, type VerificationCopy } from './verification-copy.ts';

export const SITE_FILE = 'site.yml';
/** Its published document (§4.4.3). */
const SITE_DOCUMENT = 'site.json';

/** A drawing's visible caption, and its description for readers who can't see it (ADR-0123). */
interface SceneCopy {
  caption: string;
  description: string;
}

export interface Copy {
  lang: string;
  /** The site's summary for search engines, on every page that sets none of its own (R-CNT-05). */
  description: string;
  /** The site's name, in the header of every page. */
  name: string;
  home: {
    title: string;
    heading: string;
    intro: string;
    torus?: SceneCopy;
  };
  notFound: { title: string; heading: string; body: string; field?: SceneCopy };
  footer: { mockMarker: string };
  /** The about page: its title and heading, the bio, the log's heading, and each log kind's word. */
  about: {
    title: string;
    heading: string;
    bio: string;
    logHeading: string;
    kinds: Record<LogKind, string>;
    globe?: SceneCopy;
  };
  /** The posts list and each post page (R-CNT-02). */
  posts: {
    listTitle: string;
    listHeading: string;
    dateLabel: string;
    tagsLabel: string;
    /** The line shown where the posts would be when none is published (R-CNT-11). */
    empty: string;
    verification: VerificationCopy;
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
    chainDescription: string;
    keyDescription: string;
    verifyDescription: string;
    notFoundDescription: string;
    personName: string;
  };
  /** The private preview (R-PUB-04): the words that mark a draft wherever it shows. */
  private: { draftMarker: string };
  /** The chain page and the key page (R-CNT-02). */
  chain: ChainCopy;
  key: KeyCopy;
  /** The verification page (R-CRY-12). */
  verify: VerifyCopy;
}

export interface Site extends Copy {
  /**
   * True when the build shows mock content, which the footer marks (R-CNT-10): every preview
   * build, and a private build with an item marked mock, such as mock filling a missing type.
   */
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
  ...VERIFICATION_STRINGS,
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
  'meta.chainDescription',
  'meta.keyDescription',
  'meta.verifyDescription',
  'meta.notFoundDescription',
  'meta.personName',
  'private.draftMarker',
  ...CHAIN_STRINGS,
  ...VERIFY_STRINGS,
];

/** The paths in REQUIRED that hold a list of links, each with a label and an address. */
export const LINK_LISTS = ['homeSections.contactLinks'];

/** The scenes a site may leave out. One it shows needs both its strings (ADR-0123). */
const SCENES = ['home.torus', 'about.globe', 'notFound.field'];

/** The groups of strings, by the first part of their path. */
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

/** The error a build stops with when it has no site.yml: nothing falls back to another file. */
export const missingSite = (name: string) =>
  new Error(`${name} is missing, and every build needs the site's copy`);

/** The copy in a build's site.yml, when it holds every string (and, in production, isn't mock). */
export function chooseCopy(file: SiteFile, production: boolean): Copy {
  if (file.data === undefined) throw missingSite(file.name);
  requireStrings(file, REQUIRED);
  const shown = SCENES.filter((scene) => valueAt(file.data, scene) !== undefined);
  requireStrings(
    file,
    shown.flatMap((scene) => [`${scene}.caption`, `${scene}.description`]),
  );
  if (mockFlag(file) && production) {
    throw new Error(
      `${file.name} is marked "mock: true", and ${PRODUCTION} must not contain mock content`,
    );
  }
  return pick(file.data, GROUPS) as unknown as Copy;
}

type Env = Record<string, string | undefined>;

/** A form of the build's site.yml: its data (undefined when absent), named by the owner's file. */
function readSiteFile(env: Env, url: URL): SiteFile {
  const name = `${sourceRootName(env)}/${SITE_FILE}`;
  return { name, data: existsSync(url) ? parseYaml(name, readFileSync(url, 'utf8')) : undefined };
}

/** The site copy as the build publishes it. */
const siteDocument = (env: Env, cwd: string) =>
  readSiteFile(env, new URL(SITE_DOCUMENT, documentsRoot(cwd)));

/**
 * Whether the prepared site.yml is marked mock. Its document never says so (§4.4.5), and a
 * production build must refuse it even when preparation didn't (R-CNT-10).
 */
const markedMock = (env: Env, cwd: string) =>
  mockFlag(readSiteFile(env, new URL(SITE_FILE, preparedRoot(cwd))));

/**
 * The owner's image hosts, site.yml's image_hosts (§4.8, ADR-0106): owner data, not copy. Fails,
 * naming the file it was copied from, when site.yml is missing or a host isn't a bare hostname.
 */
export function imageHosts(env: Env = process.env, cwd: string = process.cwd()): string[] {
  const file = siteDocument(env, cwd);
  if (file.data === undefined) throw missingSite(file.name);
  return readImageHosts(valueAt(file.data, 'image_hosts'), file.name);
}

/** The site copy of the build that `env` describes, run from `cwd`. */
export function loadSite(env: Env = process.env, cwd: string = process.cwd()): Site {
  const mode = buildMode(env);
  const file = siteDocument(env, cwd);
  if (file.data instanceof Object) file.data = { ...file.data, mock: markedMock(env, cwd) };
  const copy = chooseCopy(file, mode === 'production');
  const mock =
    mode === 'private'
      ? readPreviewList(mode, fileURLToPath(preparedRoot(cwd))).mock.length > 0
      : mode === 'preview';
  return { ...copy, mock };
}
