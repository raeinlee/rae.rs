// The private build mode (R-PUB-04, §4.6.1, §4.7): SITE_ENV=private builds the content folder
// with its drafts/, only in a process whose network access is denied. Its prepared root lists the
// drafts and the mock items in preview.json, which every other build refuses. Pages mark drafts
// with site.yml's words, and show the mock marker when mock content filled a missing type. Every
// folder here is a temporary copy of the mock tree or the sample site, or a TEST fixture.

import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildContent } from '../../../src/lib/content/build.ts';
import {
  buildMode,
  DOCUMENTS_ROOT,
  isProduction,
  MOCK_TREE,
  PREPARED_ROOT,
  sourceRootName,
} from '../../../src/lib/content/collections.ts';
import { loadDrafts, PreviewListError, readPreviewList } from '../../../src/lib/content/drafts.ts';
import { NETWORK_REFUSAL, requireNetworkDenied } from '../../../src/lib/content/network.ts';
import { PREVIEW_FILE } from '../../../src/lib/content/prepare.ts';
import { loadSite, REQUIRED } from '../../../src/lib/content/site.ts';

const SAMPLE_SITE = 'tests/fixtures/sample-site';
const POST = (title: string) =>
  `---\ntitle: ${title}\nsummary: A TEST summary.\ndate: 2026-01-15\n---\n\nBody.\n`;
const NO_NETWORK = { has: (scope: string) => scope !== 'net' };
const NETWORK = { has: () => true };
const PRIVATE = { SITE_ENV: 'private', CONTENT_ROOT: 'store' };

/** A project folder with the repository's mock tree, and the sample site as `store/`. */
function project(store: Record<string, string> = {}, sample = true): string {
  const cwd = mkdtempSync(join(tmpdir(), 'private-build-'));
  cpSync(MOCK_TREE, join(cwd, MOCK_TREE), { recursive: true });
  if (sample) cpSync(SAMPLE_SITE, join(cwd, 'store'), { recursive: true });
  for (const [path, text] of Object.entries(store)) {
    mkdirSync(join(cwd, 'store', path, '..'), { recursive: true });
    writeFileSync(join(cwd, 'store', path), text);
  }
  return cwd;
}

describe('the build modes', () => {
  it('are production, private and preview; unset means preview', () => {
    expect(buildMode({})).toBe('preview');
    expect(buildMode({ SITE_ENV: '' })).toBe('preview');
    expect(buildMode({ SITE_ENV: 'preview' })).toBe('preview');
    expect(buildMode({ SITE_ENV: 'private' })).toBe('private');
    expect(buildMode({ SITE_ENV: 'production' })).toBe('production');
    expect(isProduction({ SITE_ENV: 'private' })).toBe(false);
  });

  it('rejects any other SITE_ENV, naming it', () => {
    for (const value of ['prod', 'Private', ' private']) {
      expect(() => buildMode({ SITE_ENV: value })).toThrow(
        new Error(`SITE_ENV must be "production", "private" or "preview", not "${value}"`),
      );
    }
  });

  it('name the content folder a private build was filled from', () => {
    expect(sourceRootName(PRIVATE)).toBe('store');
    expect(sourceRootName({ SITE_ENV: 'private' })).toBe('src/content');
  });
});

describe('network denial', () => {
  it('lets a private build run only in a process whose network access is denied', () => {
    expect(() => requireNetworkDenied(NO_NETWORK)).not.toThrow();
    expect(() => requireNetworkDenied(NETWORK)).toThrow(new Error(NETWORK_REFUSAL));
    expect(() => requireNetworkDenied(undefined)).toThrow(new Error(NETWORK_REFUSAL));
    expect(NETWORK_REFUSAL).toBe(
      'A private build runs only with network access denied: start it with pnpm preview:private <store>',
    );
  });

  it('is checked before anything is read', () => {
    const cwd = project({ 'drafts/posts/d.md': POST('TEST draft') });
    expect(() => buildContent(PRIVATE, cwd, NETWORK)).toThrow(new Error(NETWORK_REFUSAL));
    expect(() => buildContent(PRIVATE, cwd)).toThrow(new Error(NETWORK_REFUSAL));
    expect(() => readFileSync(join(cwd, PREPARED_ROOT, 'site.yml'))).toThrow(/ENOENT/);
  });

  it('is not asked of production or preview builds', () => {
    expect(() => buildContent({ CONTENT_ROOT: 'store' }, project(), NETWORK)).not.toThrow();
    expect(() =>
      buildContent({ SITE_ENV: 'production', CONTENT_ROOT: 'store' }, project(), NETWORK),
    ).not.toThrow();
  });
});

describe('a private build', () => {
  it('prepares the tree and drafts/, and projects every document but preview.json', () => {
    const cwd = project({ 'drafts/posts/d.md': POST('TEST draft') });
    const paths = buildContent(PRIVATE, cwd, NO_NETWORK);
    expect(paths).toContain('posts/d.md');
    expect(paths.at(-1)).toBe(PREVIEW_FILE);
    expect(readFileSync(join(cwd, DOCUMENTS_ROOT, 'posts/d.md'), 'utf8')).toContain('TEST draft');
    expect(() => readFileSync(join(cwd, DOCUMENTS_ROOT, PREVIEW_FILE))).toThrow(/ENOENT/);
    expect(readPreviewList('private', join(cwd, PREPARED_ROOT))).toEqual({
      drafts: ['posts/d.md'],
      mock: [],
    });
  });

  it("gives a draft the document a production build gives it once it's published", () => {
    const draft = POST('TEST draft with "quotes" and ü');
    const privately = project({ 'drafts/posts/d.md': draft });
    buildContent(PRIVATE, privately, NO_NETWORK);
    const published = project({ 'posts/d.md': draft });
    buildContent({ SITE_ENV: 'production', CONTENT_ROOT: 'store' }, published);
    const doc = (cwd: string) => readFileSync(join(cwd, DOCUMENTS_ROOT, 'posts/d.md'));
    expect(doc(privately).equals(doc(published))).toBe(true);
  });

  it('names a refused source by the content folder it came from', () => {
    const cwd = project({ 'drafts/posts/d.md': '---\ndraft: true\n---\n' });
    expect(() => buildContent(PRIVATE, cwd, NO_NETWORK)).toThrow(
      /^store\/drafts\/posts\/d\.md has a draft key/,
    );
  });
});

describe('preview.json', () => {
  const root = (text?: string) => {
    const dir = mkdtempSync(join(tmpdir(), 'prepared-'));
    if (text !== undefined) writeFileSync(join(dir, PREVIEW_FILE), text);
    return dir;
  };

  it('is read in a private build', () => {
    const list = '{"drafts":["posts/a.md","site.yml"],"mock":["work/m.md"]}';
    expect(readPreviewList('private', root(list))).toEqual({
      drafts: ['posts/a.md', 'site.yml'],
      mock: ['work/m.md'],
    });
  });

  it('is required in a private build, and must list drafts and mock items as paths', () => {
    expect(() => readPreviewList('private', root())).toThrow(
      new PreviewListError('preview.json is missing: a private build lists its drafts there'),
    );
    for (const text of [
      '',
      'null',
      '[]',
      '{}',
      '{"drafts":[]}',
      '{"mock":[]}',
      '{"drafts":"posts/a.md","mock":[]}',
      '{"drafts":[1],"mock":[]}',
      '{"drafts":[],"mock":[null]}',
      '{"drafts":[],"mock":{}}',
    ]) {
      expect(() => readPreviewList('private', root(text)), text).toThrow(
        new PreviewListError('preview.json must hold {"drafts":[paths],"mock":[paths]}'),
      );
    }
  });

  it('is refused by every build outside private mode', () => {
    for (const mode of ['production', 'preview'] as const) {
      expect(readPreviewList(mode, root())).toEqual({ drafts: [], mock: [] });
      const error = new PreviewListError(
        `preview.json is refused: only a private build reads it (R-PUB-04), not a ${mode} build`,
      );
      expect(() => readPreviewList(mode, root('{"drafts":[],"mock":[]}'))).toThrow(error);
      expect(error.name).toBe('PreviewListError');
    }
  });

  it('in a content folder stops the build, in every mode', () => {
    const files = { 'preview.json': '{"drafts":[],"mock":[]}' };
    expect(() =>
      buildContent({ SITE_ENV: 'production', CONTENT_ROOT: 'store' }, project(files)),
    ).toThrow(/^store\/preview\.json is not a path of the publishable tree/);
    expect(() => buildContent(PRIVATE, project(files), NO_NETWORK)).toThrow(
      /^store\/preview\.json is not a path of the publishable tree/,
    );
  });
});

describe('drafts on the pages', () => {
  it('are known by collection and id, and site.yml by itself', () => {
    const cwd = project({
      'drafts/posts/d.md': POST('TEST draft'),
      'drafts/log/2026-02-test.yml': 'date: 2026-02-01\nkind: talk\ntitle: TEST talk\n',
    });
    buildContent(PRIVATE, cwd, NO_NETWORK);
    const drafts = loadDrafts(PRIVATE, cwd);
    expect(drafts.has('posts', 'd')).toBe(true);
    expect(drafts.has('log', '2026-02-test')).toBe(true);
    expect(drafts.has('posts', 'sample-low-tide')).toBe(false);
    expect(drafts.has('work', 'd')).toBe(false);
    expect(drafts.site).toBe(false);
  });

  it('include a draft site.yml', () => {
    const site = readFileSync(join(SAMPLE_SITE, 'site.yml'), 'utf8');
    const cwd = project({ 'drafts/site.yml': site }, false);
    buildContent(PRIVATE, cwd, NO_NETWORK);
    expect(loadDrafts(PRIVATE, cwd).site).toBe(true);
    expect(loadDrafts(PRIVATE, cwd).has('posts', 'cjk-and-emoji')).toBe(false);
  });

  it('are none in production and preview builds', () => {
    const cwd = project();
    buildContent({ CONTENT_ROOT: 'store' }, cwd);
    const drafts = loadDrafts({}, cwd);
    expect(drafts.site).toBe(false);
    expect(drafts.has('posts', 'unmined-draft-block')).toBe(false);
  });
});

describe('the site copy of a private build', () => {
  it('needs the draft marker, as every build does', () => {
    expect(REQUIRED).toContain('private.draftMarker');
  });

  it('carries the draft marker, and no mock marker when nothing is mock', () => {
    const cwd = project({ 'drafts/posts/d.md': POST('TEST draft') });
    buildContent(PRIVATE, cwd, NO_NETWORK);
    const site = loadSite(PRIVATE, cwd);
    expect(site.mock).toBe(false);
    expect(site.private.draftMarker.length).toBeGreaterThan(0);
  });

  it('in production, still refuses a site.yml marked mock', () => {
    const cwd = project({ 'drafts/posts/d.md': POST('TEST draft') }, false);
    buildContent(PRIVATE, cwd, NO_NETWORK);
    expect(() => loadSite({ SITE_ENV: 'production', CONTENT_ROOT: 'store' }, cwd)).toThrow(
      /must not contain mock content/,
    );
  });

  it('shows the mock marker when mock content filled a missing type (R-CNT-10)', () => {
    const cwd = project({ 'drafts/posts/d.md': POST('TEST draft') }, false);
    buildContent(PRIVATE, cwd, NO_NETWORK);
    expect(readPreviewList('private', join(cwd, PREPARED_ROOT)).mock).toContain('site.yml');
    expect(loadSite(PRIVATE, cwd).mock).toBe(true);
  });
});
