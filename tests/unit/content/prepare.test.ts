// The preparation step (whitepaper §4.6.1, §2.3, R-PUB-05, R-PUB-04, R-CNT-10, ADR-0108): it
// fills one content root with what a build mode allows. Every content root here is a TEST
// fixture made in a temporary folder; none of it is the owner's.

import fs, { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PREVIEW_FILE, PreparationError, prepare } from '../../../src/lib/content/prepare.ts';

const SITE = 'mock: true\nname: TEST site\n';
const POST = (extra = '') => `---\ntitle: TEST post\n${extra}---\nBody.\n`;
const WORK = '---\ntitle: TEST entry\n---\n';
const LOG = 'date: 2026-01-15\nkind: talk\ntitle: TEST talk\n';

/** A temporary folder holding the given files. */
function folder(files: Record<string, string | Uint8Array>): string {
  const root = mkdtempSync(join(tmpdir(), 'prepare-'));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

/** A content root (the store's shape) and a mock folder, and where to prepare. */
function setup(tree: Record<string, string | Uint8Array>, mock: Record<string, string> = {}) {
  return {
    tree: folder(tree),
    mock: folder(mock),
    target: join(mkdtempSync(join(tmpdir(), 'prepared-')), 'new', 'root'),
  };
}

const read = (root: string, path: string) => readFileSync(join(root, path), 'utf8');

/** Expects preparation to fail with a PreparationError whose message matches. */
function fails(run: () => unknown, cause: RegExp) {
  let error: unknown;
  try {
    run();
  } catch (caught) {
    error = caught;
  }
  expect(error).toBeInstanceOf(PreparationError);
  expect((error as Error).name).toBe('PreparationError');
  // Every cause is matched from the start of the message, which names the file.
  expect((error as Error).message).toMatch(new RegExp(`^(?:${cause.source})`));
}

const MOCK = {
  'site.yml': SITE,
  'posts/mock-post.md': POST('mock: true\n'),
  'work/mock-work.md': WORK,
  'log/mock-log.yml': `mock: true\n${LOG}`,
  'drafts/posts/mock-draft.md': POST('mock: true\n'),
};

describe('production: the publishable tree only (R-PUB-05)', () => {
  it('copies every allowlisted file byte for byte, and nothing else', () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(POST())]);
    const s = setup({
      'site.yml': 'name: TEST\n',
      'posts/a.md': bytes,
      'posts/b-2.md': POST(),
      'work/w.md': WORK,
      'log/2026-01-a.yml': LOG,
    });
    const written = prepare({ mode: 'production', ...s });
    expect(written).toEqual([
      'log/2026-01-a.yml',
      'posts/a.md',
      'posts/b-2.md',
      'site.yml',
      'work/w.md',
    ]);
    expect(new Uint8Array(readFileSync(join(s.target, 'posts/a.md')))).toEqual(bytes);
    expect(read(s.target, 'log/2026-01-a.yml')).toBe(LOG);
    expect(existsSync(join(s.target, PREVIEW_FILE))).toBe(false);
  });

  it('prepares an empty tree as an empty root', () => {
    const s = setup({});
    expect(prepare({ mode: 'production', ...s })).toEqual([]);
    expect(fs.readdirSync(s.target)).toEqual([]);
  });

  it('fails on any path outside the allowlist, naming it', () => {
    for (const path of [
      'notes.txt',
      '.DS_Store',
      'preview.json',
      'site.yaml',
      'images/a.png',
      'posts/a.mdx',
      'posts/A.md',
      'posts/a_b.md',
      'posts/-a.md',
      'posts/.hidden.md',
      'posts/sub/a.md',
      'work/a.yml',
      'log/a.yaml',
      'log/a.md',
    ]) {
      fails(
        () => prepare({ mode: 'production', ...setup({ [path]: LOG }) }),
        new RegExp(`${path.replace(/\./g, '\\.')} is not a path of the publishable tree$`),
      );
    }
  });

  it('fails on a symbolic link, even to an allowlisted name', () => {
    const s = setup({});
    const outside = folder({ 'a.md': POST() });
    mkdirSync(join(s.tree, 'posts'));
    fs.symlinkSync(join(outside, 'a.md'), join(s.tree, 'posts', 'a.md'));
    fails(() => prepare({ mode: 'production', ...s }), /posts\/a\.md is not a path/);
  });

  it('fails on a draft key, whatever its value', () => {
    fails(
      () => prepare({ mode: 'production', ...setup({ 'posts/a.md': POST('draft: false\n') }) }),
      /posts\/a\.md has a draft key/,
    );
    fails(
      () => prepare({ mode: 'production', ...setup({ 'log/a.yml': `draft: true\n${LOG}` }) }),
      /log\/a\.yml has a draft key/,
    );
  });

  it('fails on an item marked mock (R-CNT-10)', () => {
    fails(
      () => prepare({ mode: 'production', ...setup({ 'site.yml': SITE }) }),
      /site\.yml is marked mock/,
    );
    fails(
      () => prepare({ mode: 'production', ...setup({ 'work/w.md': `---\nmock: true\n---\n` }) }),
      /work\/w\.md is marked mock/,
    );
    expect(
      prepare({ mode: 'production', ...setup({ 'log/a.yml': `mock: false\n${LOG}` }) }),
    ).toEqual(['log/a.yml']);
  });

  it('fails on a file whose fields cannot be read', () => {
    fails(
      () => prepare({ mode: 'production', ...setup({ 'posts/a.md': 'No front matter.\n' }) }),
      /posts\/a\.md has no front matter/,
    );
    fails(
      () => prepare({ mode: 'production', ...setup({ 'log/a.yml': 'a: [\n' }) }),
      /log\/a\.yml is not valid YAML/,
    );
    fails(
      () => prepare({ mode: 'production', ...setup({ 'posts/a.md': '---\na: [\n---\n' }) }),
      /posts\/a\.md is not valid YAML/,
    );
  });

  it('reads front matter written with CRLF and a byte order mark', () => {
    const s = setup({ 'posts/a.md': '\uFEFF---\r\ndraft: true\r\n---\r\n' });
    fails(() => prepare({ mode: 'production', ...s }), /posts\/a\.md has a draft key/);
    const t = setup({ 'posts/a.md': '---\r\nmock: true\r\n---' });
    fails(() => prepare({ mode: 'production', ...t }), /posts\/a\.md is marked mock/);
  });

  it('reads front matter only at the very start, and accepts it empty', () => {
    fails(
      () =>
        prepare({ mode: 'production', ...setup({ 'posts/a.md': 'x\n---\ndraft: true\n---\n' }) }),
      /posts\/a\.md has no front matter/,
    );
    expect(
      prepare({ mode: 'production', ...setup({ 'posts/a.md': '---\n---\nBody.\n' }) }),
    ).toEqual(['posts/a.md']);
  });

  it('accepts a file whose fields are not a mapping; the projection refuses it later', () => {
    expect(prepare({ mode: 'production', ...setup({ 'log/a.yml': '- a\n' }) })).toEqual([
      'log/a.yml',
    ]);
    expect(prepare({ mode: 'production', ...setup({ 'log/a.yml': '' }) })).toEqual(['log/a.yml']);
  });

  it('fails on an id in both the tree and drafts/', () => {
    const s = setup({ 'posts/a.md': POST(), 'drafts/posts/a.md': POST() });
    fails(
      () => prepare({ mode: 'production', ...s }),
      /posts\/a\.md is both published and in drafts\//,
    );
    const t = setup({ 'site.yml': 'name: x\n', 'drafts/site.yml': 'name: y\n' });
    fails(
      () => prepare({ mode: 'production', ...t }),
      /site\.yml is both published and in drafts\//,
    );
  });

  it('never reads mock content', () => {
    const s = setup({ 'posts/a.md': POST() }, MOCK);
    const touched = probe(() => prepare({ mode: 'production', ...s }));
    expect(touched.filter(({ path }) => path.startsWith(s.mock))).toEqual([]);
  });

  it('refuses a target that already exists', () => {
    const s = setup({});
    mkdirSync(s.target, { recursive: true });
    fails(() => prepare({ mode: 'production', ...s }), /.+\/new\/root already exists/);
  });
});

/** A filesystem call: its function's name and the path it was given. */
interface Access {
  call: string;
  path: string;
}

const PROBED = [
  'accessSync',
  'existsSync',
  'lstatSync',
  'openSync',
  'opendirSync',
  'readFileSync',
  'readdirSync',
  'readlinkSync',
  'realpathSync',
  'statSync',
] as const;

/**
 * A file-access probe: records every call `run` makes to node:fs's path functions, through the
 * module object and its named exports alike (syncBuiltinESMExports), then restores them.
 */
function probe(run: () => unknown): Access[] {
  const touched: Access[] = [];
  const target = fs as unknown as Record<string, (...args: unknown[]) => unknown>;
  const originals = PROBED.map((name) => [name, target[name]] as const);
  for (const [name, original] of originals) {
    target[name] = (...args: unknown[]) => {
      touched.push({ call: name, path: String(args[0]) });
      return (original as (...a: unknown[]) => unknown)(...args);
    };
  }
  syncBuiltinESMExports();
  try {
    run();
  } finally {
    for (const [name, original] of originals) target[name] = original as never;
    syncBuiltinESMExports();
  }
  return touched;
}

describe('the file-access probe: production never opens drafts/ (R-PUB-05)', () => {
  /** drafts/ holds files production would refuse, were it to read or list them. */
  const POISON = {
    'drafts/posts/secret.md': POST('draft: true\nmock: true\n'),
    'drafts/notes.txt': 'not allowlisted',
    'drafts/posts/sub/deep.md': POST(),
    'drafts/log/bad.yml': 'a: [\n',
  };

  it('lists nothing and reads nothing under drafts/; it only asks whether each published path is there', () => {
    const s = setup({ 'site.yml': 'name: x\n', 'posts/a.md': POST(), 'log/l.yml': LOG, ...POISON });
    const touched = probe(() => prepare({ mode: 'production', ...s }));
    const drafts = join(s.tree, 'drafts');
    const inDrafts = touched.filter(({ path }) => path === drafts || path.startsWith(drafts + sep));
    expect(inDrafts.map(({ call, path }) => `${call} ${relative(s.tree, path)}`).sort()).toEqual([
      'existsSync drafts/log/l.yml',
      'existsSync drafts/posts/a.md',
      'existsSync drafts/site.yml',
    ]);
    expect(touched.some(({ call, path }) => call === 'readFileSync' && path.endsWith('a.md'))).toBe(
      true,
    );
  });

  it('would see a read under drafts/: private mode reads them', () => {
    const s = setup({ 'posts/a.md': POST(), 'drafts/posts/b.md': POST() }, MOCK);
    const touched = probe(() => prepare({ mode: 'private', ...s }));
    expect(touched).toContainEqual({
      call: 'readFileSync',
      path: join(s.tree, 'drafts', 'posts', 'b.md'),
    });
  });
});

describe('private: the tree and drafts/, with mock for a missing type (R-PUB-04)', () => {
  it('adds each draft at the path publishing it would give, and lists the drafts in preview.json', () => {
    const s = setup(
      {
        'site.yml': 'name: x\n',
        'posts/a.md': POST(),
        'work/w.md': WORK,
        'log/l.yml': LOG,
        'drafts/posts/c.md': POST('tags: [c]\n'),
        'drafts/posts/b.md': POST(),
        'drafts/log/m.yml': LOG,
      },
      MOCK,
    );
    expect(prepare({ mode: 'private', ...s })).toEqual([
      'log/l.yml',
      'log/m.yml',
      'posts/a.md',
      'posts/b.md',
      'posts/c.md',
      'site.yml',
      'work/w.md',
      'preview.json',
    ]);
    expect(read(s.target, 'posts/c.md')).toBe(read(s.tree, 'drafts/posts/c.md'));
    expect(read(s.target, PREVIEW_FILE)).toBe('{"drafts":["log/m.yml","posts/b.md","posts/c.md"]}');
  });

  it('writes an empty list when there is no drafts/ folder', () => {
    const s = setup({
      'site.yml': 'name: x\n',
      'posts/a.md': POST(),
      'work/w.md': WORK,
      'log/l.yml': LOG,
    });
    prepare({ mode: 'private', ...s });
    expect(read(s.target, PREVIEW_FILE)).toBe('{"drafts":[]}');
  });

  it('falls back to mock for each type with no document in the tree or drafts/ (R-CNT-10)', () => {
    const s = setup({ 'drafts/work/w.md': WORK, 'log/l.yml': LOG }, MOCK);
    expect(prepare({ mode: 'private', ...s })).toEqual([
      'log/l.yml',
      'posts/mock-post.md',
      'site.yml',
      'work/w.md',
      'preview.json',
    ]);
    expect(read(s.target, 'site.yml')).toBe(SITE);
    expect(read(s.target, PREVIEW_FILE)).toBe('{"drafts":["work/w.md"]}');
  });

  it('keeps an item marked mock in the tree, which private builds may show', () => {
    const s = setup({
      'site.yml': SITE,
      'posts/a.md': POST(),
      'work/w.md': WORK,
      'log/l.yml': LOG,
    });
    expect(prepare({ mode: 'private', ...s })).toContain('site.yml');
  });

  it('fails on an id in both, and on a path drafts/ may not hold', () => {
    const both = setup({ 'log/l.yml': LOG, 'drafts/log/l.yml': LOG }, MOCK);
    fails(
      () => prepare({ mode: 'private', ...both }),
      /log\/l\.yml is both published and in drafts\//,
    );
    for (const path of ['drafts/notes.txt', 'drafts/drafts/posts/a.md', 'drafts/posts/A.md']) {
      fails(
        () => prepare({ mode: 'private', ...setup({ [path]: POST() }, MOCK) }),
        new RegExp(`${path.replace(/\./g, '\\.')} is not a path of the publishable tree`),
      );
    }
    fails(
      () => prepare({ mode: 'private', ...setup({ 'notes.txt': 'x' }, MOCK) }),
      /notes\.txt is not a path/,
    );
    fails(
      () => prepare({ mode: 'private', ...setup({}, { ...MOCK, 'posts/x.mdx': POST() }) }),
      /posts\/x\.mdx is not a path/,
    );
    fails(
      () =>
        prepare({
          mode: 'private',
          ...setup({ 'drafts/posts/a.md': POST('draft: true\n') }, MOCK),
        }),
      /drafts\/posts\/a\.md has a draft key/,
    );
  });
});

describe('preview: src/content/_mock/ only (R-CNT-10)', () => {
  it('reads the mock tree, never the content root and never the mock drafts', () => {
    const s = setup({ 'posts/real.md': POST() }, MOCK);
    const touched = probe(() => {
      expect(prepare({ mode: 'preview', ...s })).toEqual([
        'log/mock-log.yml',
        'posts/mock-post.md',
        'site.yml',
        'work/mock-work.md',
      ]);
    });
    expect(touched.filter(({ path }) => path.startsWith(s.tree))).toEqual([]);
    const mockDrafts = join(s.mock, 'drafts');
    expect(touched.filter(({ path }) => path.startsWith(mockDrafts))).toEqual([]);
    expect(existsSync(join(s.target, PREVIEW_FILE))).toBe(false);
  });

  it('fails on a path outside the allowlist or a draft key in the mock tree', () => {
    fails(
      () => prepare({ mode: 'preview', ...setup({}, { 'posts/a.mdx': POST() }) }),
      /posts\/a\.mdx is not a path/,
    );
    fails(
      () => prepare({ mode: 'preview', ...setup({}, { 'posts/a.md': POST('draft: true\n') }) }),
      /posts\/a\.md has a draft key/,
    );
  });
});
