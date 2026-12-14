// The content step every build runs before Astro (whitepaper §4.3, §4.6.1, R-PUB-05, R-CNT-10,
// ADR-0109): preparation fills the one content root for the build's mode, then the projection
// turns each file into its document. Every folder here is a temporary copy of the repository's
// mock tree or sample site, or a TEST fixture; none of it is the owner's.

import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildContent } from '../../../src/lib/content/build.ts';
import { DOCUMENTS_ROOT, MOCK_TREE, PREPARED_ROOT } from '../../../src/lib/content/collections.ts';
import { probe } from './fs-probe.ts';

const SAMPLE_SITE = 'tests/fixtures/sample-site';
const POST = (fields: string, summary = 'A TEST summary.') =>
  `---\ntitle: TEST post\nsummary: ${summary}\ndate: 2026-01-15\n${fields}---\n\nBody.\n`;

/** A project folder with the repository's mock tree, and the sample site as `store/`. */
function project(store: Record<string, string> = {}): string {
  const cwd = mkdtempSync(join(tmpdir(), 'build-content-'));
  cpSync(MOCK_TREE, join(cwd, MOCK_TREE), { recursive: true });
  cpSync(SAMPLE_SITE, join(cwd, 'store'), { recursive: true });
  for (const [path, text] of Object.entries(store)) {
    mkdirSync(join(cwd, 'store', path, '..'), { recursive: true });
    writeFileSync(join(cwd, 'store', path), text);
  }
  return cwd;
}

/** Every file under a folder of the project, relative to it, sorted. */
const filesIn = (cwd: string, dir: string) =>
  readdirSync(join(cwd, dir), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(join(cwd, dir), join(entry.parentPath, entry.name)))
    .sort();

const production = { SITE_ENV: 'production', CONTENT_ROOT: 'store' };

describe('preview: the mock tree only, whatever CONTENT_ROOT says', () => {
  it('prepares the mock tree without its drafts/, and writes each document', () => {
    const cwd = project();
    const paths = buildContent({ CONTENT_ROOT: 'store' }, cwd);
    expect(filesIn(cwd, PREPARED_ROOT)).toEqual(paths);
    expect(paths).toContain('site.yml');
    expect(paths.some((path) => path.startsWith('drafts/'))).toBe(false);
    expect(paths).toEqual(filesIn(cwd, MOCK_TREE).filter((path) => !path.startsWith('drafts/')));
    const documents = filesIn(cwd, DOCUMENTS_ROOT);
    expect(documents).toContain('site.json');
    expect(documents).toEqual(paths.map((path) => path.replace(/\.yml$/, '.json')).sort());
  });
});

describe('production: the content folder only', () => {
  it('prepares the content folder, and leaves nothing of an earlier build', () => {
    const cwd = project();
    buildContent({}, cwd);
    const paths = buildContent(production, cwd);
    expect(paths).toEqual(filesIn(cwd, 'store'));
    expect(filesIn(cwd, PREPARED_ROOT)).toEqual(paths);
    expect(filesIn(cwd, DOCUMENTS_ROOT)).toContain('site.json');
    expect(filesIn(cwd, DOCUMENTS_ROOT)).toHaveLength(paths.length);
  });

  it.each([
    [
      'a draft key',
      { 'posts/a.md': POST('draft: false\n') },
      /^store\/posts\/a\.md has a draft key/,
    ],
    ['a path outside the tree', { 'notes.txt': 'x' }, /^store\/notes\.txt is not a path/],
    ['a post in MDX', { 'posts/a.mdx': POST('') }, /^store\/posts\/a\.mdx is not a path/],
    ['a mock item', { 'posts/a.md': POST('mock: true\n') }, /^store\/posts\/a\.md is marked mock/],
    [
      'a source the projection refuses',
      { 'posts/a.md': POST('', 's'.repeat(161)) },
      /^store\/posts\/a\.md: breaks the schema: summary /,
    ],
  ])('fails on %s, naming the file in the content folder', (_, files, message) => {
    expect(() => buildContent(production, project(files))).toThrow(message);
  });

  it('fails without site.yml, naming it in the content folder', () => {
    const cwd = project();
    rmSync(join(cwd, 'store', 'site.yml'));
    expect(() => buildContent(production, cwd)).toThrow(
      new Error("store/site.yml is missing, and every build needs the site's copy"),
    );
  });

  it('passes any other error on as it is', () => {
    expect(() => buildContent({ SITE_ENV: 'prod' }, project())).toThrow(/^SITE_ENV must be/);
    expect(() => buildContent({ ...production, CONTENT_ROOT: 'none' }, project())).toThrow(
      /ENOENT/,
    );
  });

  it('never lists or reads drafts/: it only asks whether each published path is there', () => {
    const cwd = project({
      'drafts/posts/secret.md': POST('draft: true\n'),
      'drafts/notes.txt': 'not allowlisted',
    });
    const touched = probe(() => buildContent(production, cwd));
    const drafts = join(cwd, 'store', 'drafts');
    const inDrafts = touched.filter(({ path }) => path === drafts || path.startsWith(drafts + sep));
    expect(inDrafts.length).toBeGreaterThan(0);
    expect(inDrafts.every(({ call }) => call === 'existsSync')).toBe(true);
    expect(existsSync(join(cwd, PREPARED_ROOT, 'drafts'))).toBe(false);
  });
});
