// The preparation step (whitepaper §4.6.1, §2.3, R-PUB-05, R-PUB-04, R-CNT-10, ADR-0108): it fills
// one new content root with the source files a build mode allows, byte for byte, so the build never
// chooses between real and mock folders itself.
//
// - production: the publishable tree only. It never lists or reads drafts/: for each published
//   file it only asks whether drafts/ holds the same path (ADR-0108). It fails on any other path,
//   a draft key, an item marked mock, and a path both published and in drafts/.
// - private: the tree and drafts/, each draft at the path publishing it would give, listed in
//   preview.json; a type with no document in either falls back to the mock tree's. preview.json
//   also lists every prepared item marked mock, so the build shows the mock marker (S2.9).
// - preview: the mock tree only, never its drafts/.
//
// The projection (§4.4.5) checks everything else in each file. Not yet wired into the build (S2.7).

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { parse } from 'yaml';

export type Mode = 'production' | 'private' | 'preview';

/** The sidecar listing a private build's drafts (§4.6.1). */
export const PREVIEW_FILE = 'preview.json';

const DRAFTS = 'drafts';
const ID = '[a-z0-9]+(?:-[a-z0-9]+)*';
/** The publishable tree's allowlist (§2.3), with §4.4.3's id grammar. */
const ALLOWED = new RegExp(`^(?:site\\.yml|(?:posts|work)/${ID}\\.md|log/${ID}\\.yml)$`);
/** Front matter between two --- lines, after an optional byte order mark, with LF or CRLF. */
const FRONT_MATTER = /^\uFEFF?---\r?\n([\s\S]*?\r?\n|)---(?:\r?\n|$)/;

/** Preparation refused the content root. The message names the file and the cause. */
export class PreparationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PreparationError';
  }
}

export interface PrepareOptions {
  mode: Mode;
  /** The content root: the publishable tree, with drafts/ beside it. */
  tree: string;
  /** The mock tree, src/content/_mock/. */
  mock: string;
  /** The folder to fill. It must not exist yet. */
  target: string;
}

interface Source {
  path: string;
  bytes: Uint8Array;
  mock: boolean;
}

/**
 * Fills `target` with what `mode` allows. Returns the paths it wrote: the documents' sources,
 * sorted, then preview.json in private mode.
 */
export function prepare({ mode, tree, mock, target }: PrepareOptions): string[] {
  if (existsSync(target)) {
    throw new PreparationError(`${target} already exists: preparation fills a new folder`);
  }
  const { sources, drafts } =
    mode === 'preview'
      ? { sources: readTree(mock, '', true), drafts: undefined }
      : mode === 'production'
        ? { sources: production(tree), drafts: undefined }
        : privateSources(tree, mock);
  const files = new Map(sources.map(({ path, bytes }) => [path, bytes]));
  const paths = [...files.keys()].sort();
  if (drafts) {
    const mock = new Set(sources.filter((source) => source.mock).map(({ path }) => path));
    const listed = JSON.stringify({
      drafts: paths.filter((path) => drafts.has(path)),
      mock: paths.filter((path) => mock.has(path)),
    });
    files.set(PREVIEW_FILE, new TextEncoder().encode(listed));
    paths.push(PREVIEW_FILE);
  }
  mkdirSync(target, { recursive: true });
  for (const path of paths) {
    mkdirSync(dirname(join(target, path)), { recursive: true });
    writeFileSync(join(target, path), files.get(path) as Uint8Array);
  }
  return paths;
}

function production(tree: string): Source[] {
  const published = readTree(tree, '', true);
  for (const { path, mock } of published) {
    if (mock) {
      throw new PreparationError(
        `${path} is marked mock, and a production build must not contain mock content (R-CNT-10)`,
      );
    }
    // A lookup of this one path: nothing under drafts/ is listed or read (ADR-0108).
    if (existsSync(join(tree, DRAFTS, path))) throw both(path);
  }
  return published;
}

function privateSources(tree: string, mock: string) {
  const published = readTree(tree, '', true);
  const drafts = existsSync(join(tree, DRAFTS))
    ? readTree(join(tree, DRAFTS), 'drafts/', false)
    : [];
  const paths = new Set(published.map(({ path }) => path));
  const twice = drafts.find(({ path }) => paths.has(path));
  if (twice) throw both(twice.path);
  // A type is site.yml's folder, ".", or a collection's.
  const present = new Set([...published, ...drafts].map(({ path }) => dirname(path)));
  const fallback = readTree(mock, '', true).filter(({ path }) => !present.has(dirname(path)));
  return {
    sources: [...published, ...drafts, ...fallback],
    drafts: new Set(drafts.map(({ path }) => path)),
  };
}

const both = (path: string) =>
  new PreparationError(`${path} is both published and in drafts/: a document is one or the other`);

/**
 * The allowlisted files under `root`, sorted, each read and checked. `label` prefixes paths in
 * messages. With `skipDrafts`, root's drafts/ folder is never opened.
 */
function readTree(root: string, label: string, skipDrafts: boolean): Source[] {
  return files(root, skipDrafts).map(({ path, regular }) => {
    if (!(regular && ALLOWED.test(path))) {
      throw new PreparationError(`${label}${path} is not a path of the publishable tree`);
    }
    return readSource(root, path, `${label}${path}`);
  });
}

/** Every entry under `root` but folders, with whether it is a regular file. */
function files(root: string, skipDrafts: boolean): { path: string; regular: boolean }[] {
  return readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    if (!entry.isDirectory()) return [{ path: entry.name, regular: entry.isFile() }];
    if (skipDrafts && entry.name === DRAFTS) return [];
    return readdirSync(join(root, entry.name), { withFileTypes: true, recursive: true })
      .filter((inner) => !inner.isDirectory())
      .map((inner) => ({
        path: relative(root, join(inner.parentPath, inner.name)),
        regular: inner.isFile(),
      }));
  });
}

/** Reads one file and the two fields preparation decides on: a draft key, and mock. */
function readSource(root: string, path: string, name: string): Source {
  const bytes = readFileSync(join(root, path));
  let yaml = bytes.toString('utf8');
  if (path.endsWith('.md')) {
    const match = FRONT_MATTER.exec(yaml);
    if (!match) throw new PreparationError(`${name} has no front matter between two --- lines`);
    yaml = match[1] as string;
  }
  let fields: unknown;
  try {
    fields = parse(yaml);
  } catch {
    throw new PreparationError(`${name} is not valid YAML`);
  }
  const data = (typeof fields === 'object' && fields !== null ? fields : {}) as Record<
    string,
    unknown
  >;
  if (Object.hasOwn(data, 'draft')) {
    throw new PreparationError(
      `${name} has a draft key: a document is a draft by being in drafts/, never by a field`,
    );
  }
  return { path, bytes: new Uint8Array(bytes), mock: data.mock === true };
}
