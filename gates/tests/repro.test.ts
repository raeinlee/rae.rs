import { execFileSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ALLOWLIST_FILE,
  buildIn,
  cleanCopies,
  cleanCopy,
  compareTrees,
  type Difference,
  excuse,
  offline,
  parseAllowlist,
  removeCopies,
  reproGate,
  sourceFiles,
} from '../scripts/repro.ts';
import { type Files, gitRepo } from './git-repo.ts';

const ROOT = join(import.meta.dirname, '..', '..');

/** A fixture site whose `pnpm build` runs build.mjs. */
function site(build: string, extra: Files = {}, untracked: Files = {}): string {
  return gitRepo(
    {
      'package.json': JSON.stringify({
        name: 'fixture',
        private: true,
        scripts: { build: 'node build.mjs' },
      }),
      'build.mjs': `import { mkdirSync, writeFileSync } from 'node:fs';\n${build}\n`,
      [ALLOWLIST_FILE]: '[]\n',
      ...extra,
    },
    untracked,
  );
}

const SAME = `mkdirSync('dist/a', { recursive: true });
writeFileSync('dist/index.html', '<p>same</p>');
writeFileSync('dist/a/b.txt', 'b');`;

/** Each build writes its own folder's name into a page, and a file named after it. */
const PATH_IN_OUTPUT = `import { basename } from 'node:path';
mkdirSync('dist', { recursive: true });
const name = basename(process.cwd()).split('-').slice(0, 3).join('-');
writeFileSync('dist/index.html', '<p>' + name + '</p>');
writeFileSync('dist/same.txt', 'same');
writeFileSync('dist/' + name + '.txt', 'x');`;

/** Each build asks a server on this machine for its page, which takes a network, if only loopback. */
const NEEDS_NETWORK = `import { createServer } from 'node:http';
const server = createServer((_, response) => response.end('<p>same</p>'));
await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', resolve);
});
const page = await (await fetch('http://127.0.0.1:' + server.address().port)).text();
mkdirSync('dist');
writeFileSync('dist/index.html', page);
process.exit(0);`;

/** A directory tree from repo-relative paths. */
function tree(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'repro-tree-'));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return dir;
}

function gate(root: string, timeoutMs?: number) {
  const out: string[] = [];
  const resultFile = join(mkdtempSync(join(tmpdir(), 'repro-result-')), 'result.json');
  const status = reproGate({
    root,
    resultFile,
    write: (text) => out.push(text),
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  });
  return { status, output: out.join(''), result: JSON.parse(readFileSync(resultFile, 'utf8')) };
}

let made: string[] = [];
afterEach(() => {
  removeCopies(made);
  made = [];
  vi.unstubAllEnvs();
});

describe('parseAllowlist', () => {
  it('reads entries, each a path in dist/ and the reason the owner allowed it', () => {
    const text = JSON.stringify([{ path: 'index.html', reason: 'why' }]);
    expect(parseAllowlist(text)).toEqual({
      entries: [{ path: 'index.html', reason: 'why' }],
      problems: [],
    });
  });

  it('accepts the empty list it starts with', () => {
    expect(parseAllowlist('[]')).toEqual({ entries: [], problems: [] });
  });

  it('fails text that is not JSON, or not a list', () => {
    expect(parseAllowlist('{').problems).toEqual([`${ALLOWLIST_FILE} is not valid JSON.`]);
    expect(parseAllowlist('{}').problems).toEqual([`${ALLOWLIST_FILE} must be a JSON list.`]);
  });

  it('fails an entry without a path or a reason, or with other fields, and keeps the rest', () => {
    const text = JSON.stringify([
      { path: 'a.txt', reason: 'ok' },
      { path: 'b.txt' },
      { path: '', reason: 'empty path' },
      { path: 'c.txt', reason: ' ' },
      { path: 'd.txt', reason: 'x', glob: true },
      'e.txt',
    ]);
    const { entries, problems } = parseAllowlist(text);
    expect(entries).toEqual([{ path: 'a.txt', reason: 'ok' }]);
    expect(problems).toEqual([
      `${ALLOWLIST_FILE} entry 2 needs a "path" and a "reason", and nothing else.`,
      `${ALLOWLIST_FILE} entry 3 needs a "path" and a "reason", and nothing else.`,
      `${ALLOWLIST_FILE} entry 4 needs a "path" and a "reason", and nothing else.`,
      `${ALLOWLIST_FILE} entry 5 needs a "path" and a "reason", and nothing else.`,
      `${ALLOWLIST_FILE} entry 6 needs a "path" and a "reason", and nothing else.`,
    ]);
  });
});

describe('excuse', () => {
  const diffs: Difference[] = [
    { path: 'a.txt', kind: 'differs', detail: 'differs from byte 0' },
    { path: 'b.txt', kind: 'only-in-first', detail: 'only in the first build' },
  ];

  it('excuses exactly the paths on the allowlist', () => {
    expect(excuse(diffs, [{ path: 'b.txt', reason: 'r' }])).toEqual({
      remaining: [diffs[0]],
      excused: [diffs[1]],
    });
  });

  it('matches whole paths only', () => {
    expect(excuse(diffs, [{ path: 'a', reason: 'r' }]).remaining).toEqual(diffs);
  });
});

describe('compareTrees', () => {
  it('finds nothing in two identical trees, nested files included', () => {
    const files = { 'index.html': '<p>x</p>', 'a/b/c.txt': 'c' };
    expect(compareTrees(tree(files), tree(files))).toEqual([]);
  });

  it('lists files missing on either side and every differing file, by path, sorted', () => {
    const first = tree({ 'same.txt': 's', 'z.txt': '1', 'only-first.txt': 'f', 'a/x.txt': 'abc' });
    const second = tree({
      'same.txt': 's',
      'z.txt': '2',
      'only-second.txt': 's',
      'a/x.txt': 'abd',
    });
    expect(compareTrees(first, second)).toEqual([
      { path: 'a/x.txt', kind: 'differs', detail: 'differs from byte 2' },
      { path: 'only-first.txt', kind: 'only-in-first', detail: 'only in the first build' },
      { path: 'only-second.txt', kind: 'only-in-second', detail: 'only in the second build' },
      { path: 'z.txt', kind: 'differs', detail: 'differs from byte 0' },
    ]);
  });

  it('finds a file that only grew, at the byte where the shorter one ends', () => {
    expect(compareTrees(tree({ 'a.txt': 'abc' }), tree({ 'a.txt': 'abcdef' }))).toEqual([
      { path: 'a.txt', kind: 'differs', detail: 'differs from byte 3' },
    ]);
  });

  it('ignores empty folders, which hold no file to serve', () => {
    const first = tree({ 'a.txt': 'a' });
    mkdirSync(join(first, 'empty'));
    expect(compareTrees(first, tree({ 'a.txt': 'a' }))).toEqual([]);
  });

  it('fails when a tree is missing', () => {
    expect(() => compareTrees(join(tmpdir(), 'no-such-tree-here'), tree({}))).toThrow();
  });
});

describe('sourceFiles', () => {
  it('lists tracked files and untracked ones git does not ignore, but not deleted or ignored ones', () => {
    const root = gitRepo(
      { '.gitignore': '.astro/\ndist/\n', 'a.txt': 'a', 'gone.txt': 'g' },
      { 'new.txt': 'n', '.astro/cache.json': '{}', 'dist/index.html': 'old' },
    );
    rmSync(join(root, 'gone.txt'));
    expect(sourceFiles(root)).toEqual(['.gitignore', 'a.txt', 'new.txt']);
  });

  it('fails outside a git repository', () => {
    expect(() => sourceFiles(mkdtempSync(join(tmpdir(), 'not-git-')))).toThrow(/git/);
  });
});

describe('cleanCopies', () => {
  it('copies the source into two new folders with different paths, with no build caches', () => {
    const root = gitRepo(
      { '.gitignore': '.astro/\ndist/\nnode_modules/\n', 'src/a.txt': 'a' },
      {
        'new.txt': 'n',
        '.astro/data.json': '{}',
        'dist/index.html': 'old',
        'node_modules/pkg/index.js': 'export {};',
        'node_modules/.bin/tool': '#!/bin/sh',
        'node_modules/.pnpm/pkg@1/index.js': '',
        'node_modules/.vite/deps.json': '{}',
        'node_modules/.astro/data.json': '{}',
      },
    );
    made = cleanCopies(root);
    expect(made).toHaveLength(2);
    expect(made[0]).not.toBe(made[1]);
    for (const dir of made) {
      expect(readFileSync(join(dir, 'src/a.txt'), 'utf8')).toBe('a');
      expect(existsSync(join(dir, 'new.txt'))).toBe(true);
      expect(existsSync(join(dir, '.astro'))).toBe(false);
      expect(existsSync(join(dir, 'dist'))).toBe(false);
      expect(lstatSync(join(dir, 'node_modules')).isDirectory()).toBe(true);
      for (const linked of ['pkg', '.bin', '.pnpm']) {
        expect(lstatSync(join(dir, 'node_modules', linked)).isSymbolicLink()).toBe(true);
      }
      expect(existsSync(join(dir, 'node_modules/.vite'))).toBe(false);
      expect(existsSync(join(dir, 'node_modules/.astro'))).toBe(false);
    }
  });

  // pnpm installs before a script when node_modules looks out of date, which a copy's always does.
  // That install rewrote the commands in the repository's own .bin, to point into the copy.
  // `pnpm exec`, which starts the gates and these tests, turns it off for what it starts.
  it('builds in a copy without pnpm installing anything first', () => {
    const manifest = {
      name: 'fixture',
      private: true,
      scripts: { build: 'node build.mjs' },
      dependencies: { local: 'link:./local' },
    };
    const root = site(
      SAME,
      {
        '.gitignore': 'node_modules/\n',
        'package.json': JSON.stringify(manifest),
        'pnpm-workspace.yaml': 'packages: []\n',
        'local/package.json': '{"name":"local","version":"1.0.0"}',
      },
      { 'node_modules/local/package.json': '{"name":"local","version":"1.0.0"}' },
    );
    vi.stubEnv('pnpm_config_verify_deps_before_run', undefined);
    const dir = cleanCopy(root, 'g-repro-install');
    made = [dir];
    expect(buildIn(dir)).toBeNull();
    expect(readdirSync(join(dir, 'node_modules'))).toEqual(['local']);
    expect(readFileSync(join(root, 'pnpm-workspace.yaml'), 'utf8')).toBe('packages: []\n');
  });

  it('works without node_modules', () => {
    made = cleanCopies(gitRepo({ 'a.txt': 'a' }));
    for (const dir of made) expect(existsSync(join(dir, 'node_modules'))).toBe(false);
  });

  it('fails on a source file it cannot copy, rather than build an incomplete copy', () => {
    // A submodule is a folder in the working tree that git lists as one file.
    const root = gitRepo({ 'a.txt': 'a' });
    mkdirSync(join(root, 'sub'));
    const gitlink = ['update-index', '--add', '--cacheinfo', `160000,${'a'.repeat(40)},sub`];
    execFileSync('git', gitlink, { cwd: root });
    expect(() => cleanCopies(root)).toThrow();
  });

  it('makes a single copy too, named by its prefix', () => {
    const dir = cleanCopy(gitRepo({ 'a.txt': 'a' }), 'g-harness');
    made = [dir];
    expect(basename(dir)).toMatch(/^g-harness-/);
    expect(readFileSync(join(dir, 'a.txt'), 'utf8')).toBe('a');
  });

  it('keeps nothing once removed', () => {
    const dirs = cleanCopies(gitRepo({ 'a.txt': 'a' }));
    removeCopies(dirs);
    for (const dir of dirs) expect(existsSync(dir)).toBe(false);
  });

  // A process started in a copy (a hook, git, a build) can still be writing while the tree is
  // removed, which fails once with ENOTEMPTY or EBUSY. Node retries those when asked (ADR-0037).
  it('asks the remover to retry transient failures, and removes every copy', () => {
    const calls: [string, unknown][] = [];
    removeCopies(['a', 'b'], (path, options) => calls.push([String(path), options]));
    const options = { recursive: true, force: true, maxRetries: 3, retryDelay: 100 };
    expect(calls).toEqual([
      ['a', options],
      ['b', options],
    ]);
  });

  it('still fails when removing keeps failing', () => {
    const notEmpty = Object.assign(new Error('ENOTEMPTY: directory not empty'), {
      code: 'ENOTEMPTY',
    });
    const remove = () => {
      throw notEmpty;
    };
    expect(() => removeCopies(['a'], remove)).toThrow(notEmpty);
  });
});

describe('buildIn', () => {
  it('runs pnpm build and returns null when it writes dist/', () => {
    const root = site(SAME);
    expect(buildIn(root)).toBeNull();
    expect(readFileSync(join(root, 'dist/index.html'), 'utf8')).toBe('<p>same</p>');
  });

  it('reports a failed build with its exit code and the end of its output', () => {
    const problem = buildIn(site(`console.error('the build broke here'); process.exit(3);`));
    expect(problem).toMatch(/^failed \(exit code \d+\)/);
    expect(problem).toContain('the build broke here');
  });

  it('reports a build that wrote no dist/', () => {
    expect(buildIn(site('// writes nothing'))).toBe('wrote no dist/.');
  });

  it('stops a build that runs too long', () => {
    const slow = site(`setTimeout(() => {}, 5000);`);
    expect(buildIn(slow, 300)).toMatch(/^did not finish within 0\.3 s/);
  });
});

describe('reproGate', () => {
  it('passes when both builds are byte-identical, and writes its result', () => {
    const { status, output, result } = gate(site(SAME));
    expect(status).toBe(0);
    expect(output).toContain('repro: PASS. 2 clean builds: 2 file(s), 0 difference(s).');
    expect(result.value).toBe('2 clean builds: 2 file(s), 0 difference(s)');
    expect(result.metrics).toMatchObject({ files: 2, differences: 0, allowed: 0 });
    expect(result.metrics.buildSeconds).toHaveLength(2);
    expect(result.problems).toEqual([]);
  });

  it('fails, listing every difference by path, when the output depends on the folder', () => {
    const { status, output, result } = gate(site(PATH_IN_OUTPUT));
    expect(status).toBe(1);
    expect(result.problems).toEqual([
      'dist/g-repro-first.txt: only in the first build',
      'dist/g-repro-second.txt: only in the second build',
      'dist/index.html: differs from byte 11',
    ]);
    expect(result.differences).toHaveLength(3);
    expect(output).toContain('repro: FAIL. 2 clean builds: 4 file(s), 3 difference(s).');
    expect(output).toContain('  - dist/index.html: differs from byte 11');
  });

  it('excuses only the differences on the allowlist, and says how many', () => {
    const allow = JSON.stringify([
      { path: 'index.html', reason: 'owner-approved' },
      { path: 'g-repro-first.txt', reason: 'owner-approved' },
    ]);
    const { status, result } = gate(site(PATH_IN_OUTPUT, { [ALLOWLIST_FILE]: allow }));
    expect(status).toBe(1);
    expect(result.value).toBe('2 clean builds: 4 file(s), 1 difference(s), 2 allowed');
    expect(result.problems).toEqual(['dist/g-repro-second.txt: only in the second build']);
    expect(result.excused.map((d: Difference) => d.path)).toEqual([
      'g-repro-first.txt',
      'index.html',
    ]);
  });

  it('passes when the allowlist excuses every difference', () => {
    const allow = JSON.stringify(
      ['index.html', 'g-repro-first.txt', 'g-repro-second.txt'].map((path) => ({
        path,
        reason: 'r',
      })),
    );
    expect(gate(site(PATH_IN_OUTPUT, { [ALLOWLIST_FILE]: allow })).status).toBe(0);
  });

  it('fails on a missing or broken allowlist, and still compares the builds', () => {
    const missing = gate(
      gitRepo({
        'package.json': JSON.stringify({ scripts: { build: 'node build.mjs' } }),
        'build.mjs': `import { mkdirSync } from 'node:fs'; mkdirSync('dist');`,
      }),
    );
    expect(missing.status).toBe(1);
    expect(missing.result.problems).toEqual([`${ALLOWLIST_FILE} is missing.`]);
    const broken = gate(site(SAME, { [ALLOWLIST_FILE]: '{}' }));
    expect(broken.result.problems).toEqual([`${ALLOWLIST_FILE} must be a JSON list.`]);
    expect(broken.result.metrics.files).toBe(2);
  });

  it('fails, naming the build, when a build fails, and compares nothing', () => {
    const { status, result } = gate(site('process.exit(4);'));
    expect(status).toBe(1);
    expect(result.problems).toHaveLength(2);
    expect(result.problems[0]).toMatch(/^The first build failed \(exit code \d+\)/);
    expect(result.problems[1]).toMatch(/^The second build failed/);
    expect(result.metrics.files).toBe(0);
  });

  it('fails a build that needs the network: the second one has none (R-NFR-08)', () => {
    const { status, result } = gate(site(NEEDS_NETWORK));
    expect(status).toBe(1);
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toMatch(/^The second build failed \(exit code \d+\)/);
    expect(result.problems[0]).toMatch(/It ran with no network\.$/);
  });

  it('fails, rather than build with the network, where it cannot take it away', () => {
    expect(() => offline('win32')).toThrow('G-REPRO has no way to deny the network on win32.');
  });

  it('passes the time limit to the builds', () => {
    const { result } = gate(site(`setTimeout(() => {}, 5000);`), 300);
    expect(result.problems[0]).toMatch(/^The first build did not finish within 0\.3 s/);
  });

  it('fails, rather than crash, outside a git repository', () => {
    const { status, result } = gate(mkdtempSync(join(tmpdir(), 'not-git-')));
    expect(status).toBe(1);
    expect(result.value).toBe('could not run');
    expect(result.problems.join('\n')).toMatch(/git/);
  });

  it('the repository starts with an empty allowlist, which only the owner adds to', () => {
    expect(JSON.parse(readFileSync(join(ROOT, ALLOWLIST_FILE), 'utf8'))).toEqual([]);
  });
});
