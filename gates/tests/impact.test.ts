// The impact decision (ADR-0116): which gates a pull request's whole diff needs before merge, and
// what waits for the push to master and the scheduled runs.

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadManifests } from '../run.mjs';
import {
  ALL_ENGINES,
  BASELINE_DIR,
  baselinePage,
  type Change,
  classify,
  cssLinesOf,
  type Decision,
  decide,
  JOBS,
  jobsFor,
  LIGHT_CODE,
  pageKey,
  parseRaw,
  plan,
  STYLE_VIEWS,
  TRUSTED_LENGTHS,
  unionOf,
  viewMatches,
} from '../scripts/impact.ts';
import { ENGINES } from '../scripts/playwright-gate.ts';
import { skipReason } from '../scripts/selftest.ts';
import { LIGHT_FOLDERS, STRICT_INSIDE_LIGHT } from '../scripts/tiers.ts';
import { gitRepo } from './git-repo.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const POSTS_CSS = 'src/styles/posts.css';
const FILE = '100644';

const mod = (path: string, extra: Partial<Change> = {}): Change => ({
  status: 'M',
  path,
  oldMode: FILE,
  newMode: FILE,
  ...extra,
});
const png = (page: string, engine = 'chromium') =>
  `${BASELINE_DIR}${page}-light-375-e2e-${engine}-linux.png`;

/** A CSS diff of spacing declarations only: the post-list spacing edit. */
const SPACING = [
  '-  padding: calc(var(--space) / 2) 0;',
  '+  padding: calc(var(--space) * 0.75) 0;',
];
const lines =
  (by: Record<string, string[]>) =>
  (path: string): string[] | null =>
    by[path] ?? null;

describe('classify', () => {
  it('proves a spacing edit to posts.css, with its views’ baselines and plan status, cosmetic', () => {
    const changes = [
      mod(POSTS_CSS),
      mod('docs/plan.md'),
      mod(png('index')),
      mod(png('posts')),
      mod(png('posts-code-sampler', 'webkit')),
    ];
    const got = classify(changes, lines({ [POSTS_CSS]: SPACING }));
    expect(got.class).toBe('cosmetic');
    expect(got.views).toBe(STYLE_VIEWS[POSTS_CSS]);
  });

  it('accepts spacing properties, comments and blank lines, and nothing that can hide or move content', () => {
    const ok = [
      '+  margin-block-end: var(--space);',
      '+  gap: 0 1.5em;',
      '-  padding: 0.5rem 1rem 0 2px;',
      '+  letter-spacing: 0.02em;',
      '+  margin: 0 0 calc(var(--space) / 1.5);',
      '+',
      '+/* Rows breathe a little more. */',
    ];
    expect(classify([mod(POSTS_CSS)], lines({ [POSTS_CSS]: ok })).class).toBe('cosmetic');
    for (const bad of [
      '+  display: none;',
      '+  margin-top: -9999px;',
      '+  margin: calc(var(--space) - 40em);',
      '+  padding: 0 !important;',
      '+.draft-marker {',
      '+}',
      '+  color: var(--bg);',
      '+  font-size: 0;',
      '+  padding: 1em; margin: 0;',
      '+   list rows (§5.3). A comment that runs over lines',
      // ADR-0116 amended: no line height, nothing whose sign or value can't be read off the line.
      '-  line-height: 1.4;',
      '+  line-height: 0;',
      '+  margin: calc(1px * cos(180deg));',
      '+  margin: calc(var(--space) * log(0.5));',
      '+  margin: calc(var(--gutter) * 2);',
      '+  margin: var(--space-negative);',
      '+  padding: calc(var(--space) / 0);',
      '+  padding: calc(var(--space) * 0);',
      '+  margin: 0 auto;',
      '+  margin: inherit;',
      '+  padding: .5rem;',
      '+  padding: 1% 0;',
      '+  padding: 1rem 1rem 1rem 1rem 1rem;',
      '+  letter-spacing: 0.1em 0.2em;',
      '+  gap: 1rem 1rem 1rem;',
      '+  padding:  ;',
      '+  padding: 1rem;\r',
      '+/* \u0000 */',
      '+/* Zeilen atmen – etwas mehr. */',
    ]) {
      const got = classify([mod(POSTS_CSS)], lines({ [POSTS_CSS]: [bad] }));
      expect(got.class, bad).toBe('behavior');
      expect(got.reasons.join(' '), bad).toContain(POSTS_CSS);
    }
  });

  it('reads no changed lines, an unreadable diff or a binary one as behavior, never cosmetic', () => {
    for (const read of [[], null]) {
      const got = classify([mod(POSTS_CSS)], () => read);
      expect(got.class).toBe('behavior');
      expect(got.reasons.join(' ')).toContain(POSTS_CSS);
    }
  });

  it.each([
    ['0 1.5em', 'cosmetic'],
    ['0 2%', 'behavior'],
    ['0 clamp(1em, 2vw, 2em)', 'behavior'],
  ])('classifies a change to gap: %s as %s', (gap, expected) => {
    const diff = ['-  gap: 0 1.2em;', `+  gap: ${gap};`];
    expect(classify([mod(POSTS_CSS)], () => diff).class).toBe(expected);
  });

  it('trusts a custom property only where every definition in src/ is a non-negative length', () => {
    const files = readdirSync(join(ROOT, 'src'), { recursive: true, encoding: 'utf8' })
      .map((f) => join(ROOT, 'src', f))
      .filter((f) => /\.(?:css|astro|ts|tsx|js|mjs|html|md|ya?ml|json)$/.test(f));
    expect(TRUSTED_LENGTHS.length).toBeGreaterThan(0);
    for (const name of TRUSTED_LENGTHS) {
      const uses = files.flatMap(
        (f) => readFileSync(f, 'utf8').match(new RegExp(`${name}(?![\\w-])[^;\\n]*`, 'g')) ?? [],
      );
      const definitions = uses.filter((u) => !u.startsWith(`${name})`));
      expect(definitions.length, name).toBeGreaterThan(0);
      for (const d of definitions)
        expect(d, name).toMatch(
          new RegExp(`^${name}\\s*:\\s*(?:0|\\d+(?:\\.\\d+)?(?:px|rem|em))\\s*$`),
        );
    }
  });

  it('runs every gate for a light-tier behavior change, on every view', () => {
    const got = classify([mod('src/components/PostList.astro')], lines({}));
    expect(got).toMatchObject({ class: 'behavior', views: null });
  });

  it('treats unknown CSS files, shared styles and unrelated baselines as behavior, never cosmetic', () => {
    expect(classify([mod('src/styles/base.css')], lines({})).class).toBe('behavior');
    const unrelated = [mod(POSTS_CSS), mod(png('about'))];
    expect(classify(unrelated, lines({ [POSTS_CSS]: SPACING })).class).toBe('behavior');
    const css = lines({ [POSTS_CSS]: SPACING });
    expect(classify([mod(POSTS_CSS)], () => null).class).toBe('behavior');
    expect(classify([mod(POSTS_CSS), mod('src/pages/index.astro')], css).class).toBe('behavior');
  });

  it('runs every gate for strict code, protected files, the verify page, tests and anything unclassified', () => {
    for (const path of [
      'src/lib/crypto/sha256.ts',
      'src/lib/ascii/torus.ts',
      'src/pages/verify/index.astro',
      'gates/run.mjs',
      'features/posts.feature',
      'package.json',
      'pnpm-lock.yaml',
      'tests/unit/x.test.ts',
      'src/content/_mock/site.yml',
      'tools/reference-verifier/verify.py',
      'docs/plan.md',
    ]) {
      expect(classify([mod(path)], lines({})).class, path).toBe('full');
    }
  });

  it('never buys a shortcut with a rename, deletion, copy, new path, mode change or empty diff', () => {
    const css = lines({ [POSTS_CSS]: SPACING });
    const cases: [string, Change[]][] = [
      ['rename', [mod('src/styles/post-list.css', { status: 'R', from: POSTS_CSS })]],
      ['deletion', [mod(POSTS_CSS, { status: 'D' })]],
      ['copy', [mod('src/styles/b.css', { status: 'C', from: POSTS_CSS })]],
      ['new path', [mod(POSTS_CSS), mod('src/styles/new.css', { status: 'A' })]],
      ['type change', [mod(POSTS_CSS, { status: 'T' })]],
      ['mode change', [mod(POSTS_CSS, { newMode: '100755' })]],
      ['new baseline', [mod(POSTS_CSS), mod(png('posts'), { status: 'A' })]],
      ['empty diff', []],
    ];
    for (const [name, changes] of cases) {
      const got = classify(changes, css);
      expect(got.class, name).toBe('full');
      expect(got.reasons.length, name).toBeGreaterThan(0);
    }
  });
});

describe('parseRaw', () => {
  it('reads statuses, modes and both names of a rename from git diff --raw -z', () => {
    const z = [
      ':100644 100644 aaa bbb M',
      'src/styles/posts.css',
      ':100644 100755 aaa aaa M',
      'run.sh',
      ':100644 100644 aaa bbb R087',
      'src/styles/posts.css',
      'src/styles/list.css',
      '',
    ].join('\0');
    expect(parseRaw(z)).toEqual([
      mod('src/styles/posts.css'),
      mod('run.sh', { newMode: '100755' }),
      mod('src/styles/list.css', { status: 'R', from: 'src/styles/posts.css' }),
    ]);
  });
});

describe('parseRaw and unionOf, at their edges', () => {
  it('reads a truncated record as one that buys no shortcut', () => {
    const [change] = parseRaw(':100644\0');
    expect(change).toMatchObject({ status: '', path: '', oldMode: '100644', newMode: '' });
    expect(classify(parseRaw(':100644\0'), lines({})).class).toBe('full');
    expect(parseRaw(':100644 100644 a b R100\0old')[0]).toMatchObject({
      status: 'R',
      from: 'old',
      path: '',
    });
  });

  it('joins the views of several style files into one pattern', () => {
    const both = unionOf(['^a$', '^b$']) ?? '';
    expect(['a', 'b', 'c'].filter((p) => viewMatches(both, p))).toEqual(['a', 'b']);
    expect(unionOf(['^a$'])).toBe('^a$');
    expect(unionOf([])).toBeNull();
  });
});

describe("posts.css's views", () => {
  const importers = (needle: string) =>
    (readdirSync(join(ROOT, 'src'), { recursive: true, encoding: 'utf8' }) as string[])
      .map((f) => `src/${f.split('\\').join('/')}`)
      .filter((f) => /\.(astro|ts|tsx|js|mjs|css|md|mdx)$/.test(f))
      .filter((f) => readFileSync(join(ROOT, f), 'utf8').includes(needle))
      .sort();

  it('are proved complete against the current imports: the home page, the posts index and every post', () => {
    expect(importers('styles/posts.css')).toEqual([
      'src/components/PostList.astro',
      'src/pages/posts/[slug].astro',
    ]);
    expect(importers('PostList').filter((f) => f !== 'src/components/PostList.astro')).toEqual([
      'src/pages/index.astro',
      'src/pages/posts/index.astro',
    ]);
  });

  it('select exactly those routes among the committed baselines', () => {
    const pages = [
      ...new Set(
        readdirSync(join(ROOT, BASELINE_DIR)).flatMap((f) => {
          const page = baselinePage(`${BASELINE_DIR}${f}`);
          return page ? [page] : [];
        }),
      ),
    ];
    const views = STYLE_VIEWS[POSTS_CSS] ?? '';
    const chosen = pages.filter((p) => viewMatches(views, p)).sort();
    expect(chosen).toContain('index');
    expect(chosen).toContain('posts');
    expect(chosen.filter((p) => p.startsWith('posts-')).length).toBeGreaterThan(3);
    expect(chosen.every((p) => p === 'index' || p === 'posts' || p.startsWith('posts-'))).toBe(
      true,
    );
    expect(pages.filter((p) => !chosen.includes(p))).toEqual(
      expect.arrayContaining(['about', 'work', '404-html']),
    );
  });

  it('name pages as Playwright names their baselines', () => {
    expect(pageKey('/')).toBe('index');
    expect(pageKey('/posts/')).toBe('posts');
    expect(pageKey('/posts/code-sampler/')).toBe('posts-code-sampler');
    expect(pageKey('/404.html')).toBe('404-html');
    expect(baselinePage(`${BASELINE_DIR}posts-x-dark-1280-part2-e2e-webkit-linux.png`)).toBe(
      'posts-x',
    );
    expect(baselinePage(`${BASELINE_DIR}posts-x.png`)).toBeNull();
    expect(baselinePage('tests/e2e/other/posts-x-dark-1280-e2e-webkit-linux.png')).toBeNull();
  });
});

describe('the decision and its CI jobs', () => {
  const groups = (d: Decision) => jobsFor(d).map((j) => j.group);
  const rest = (d: Decision) => jobsFor(d).find((j) => j.group === 'rest')?.select;
  const base: Decision = {
    event: 'pull_request',
    class: 'full',
    reasons: [],
    deferred: [],
    notes: [],
    bddEngines: [...ALL_ENGINES],
    visualViews: null,
    selftest: true,
    scores: 'master',
  };

  it('keeps the light folders and the engines in step with tiers.ts and playwright-gate.ts', () => {
    expect(LIGHT_CODE.folders).toEqual(LIGHT_FOLDERS);
    expect(LIGHT_CODE.strictInside).toEqual(STRICT_INSIDE_LIGHT);
    expect([...ALL_ENGINES]).toEqual([...ENGINES]);
  });

  it('starts every job for a gate-change PR, and no selftest job when G-SELF would skip', () => {
    expect(groups(base)).toEqual(JOBS.map((j) => j.group));
    const noSelf = { ...base, selftest: false };
    expect(groups(noSelf)).toEqual(
      JOBS.filter((j) => !j.group.startsWith('selftest-')).map((j) => j.group),
    );
  });

  it('starts only Chromium G-BDD and leaves G-MUT and G-REPRO out of rest for a cosmetic change', () => {
    const cosmetic: Decision = {
      ...base,
      class: 'cosmetic',
      selftest: false,
      bddEngines: ['chromium'],
      deferred: [
        { gate: 'G-MUT', why: 'w', when: 'n' },
        { gate: 'G-REPRO', why: 'w', when: 'n' },
        { gate: 'G-SELF', why: 'w', when: 'n' },
      ],
    };
    expect(groups(cosmetic)).toEqual(['lighthouse', 'bdd-chromium', 'a11y', 'pages', 'rest']);
    expect(rest(cosmetic)).toBe(
      '--except G-LH,G-BDD,G-A11Y,G-VIS,G-NOJS,G-FIT,G-SELF,G-MUT,G-REPRO',
    );
    expect(rest(base)).toBe('--except G-LH,G-BDD,G-A11Y,G-VIS,G-NOJS,G-FIT,G-SELF');
  });

  it('decides G-SELF the way G-SELF decides to skip itself', () => {
    for (const labels of [[], ['gate-change'], ['snapshot-update']]) {
      const root = mergedRepo({ 'a.txt': 'b' });
      const d = decide(root.root, root.env(labels));
      expect(d.selftest).toBe(skipReason('pr', labels) === null);
    }
  });
});

const git = (root: string, ...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
    cwd: root,
    encoding: 'utf8',
  }).trim();

const PR_FILES = {
  'src/styles/posts.css': '.post-list li {\n  padding: 1em 0;\n}\n',
  'src/lib/x.ts': 'export const x = 1;\n',
  'README.md': 'r\n',
};

/**
 * A repository laid out as GitHub's pull_request checkout: HEAD is the merge commit, its first
 * parent the base and its second the PR's head; `change` is what the PR commits.
 */
function mergedRepo(change: Record<string, string>) {
  const root = gitRepo(PR_FILES);
  git(root, 'commit', '-qm', 'base');
  const baseSha = git(root, 'rev-parse', 'HEAD');
  git(root, 'checkout', '-qb', 'pr');
  for (const [path, text] of Object.entries(change)) writeFileSync(join(root, path), text);
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'pr', '--allow-empty');
  const headSha = git(root, 'rev-parse', 'HEAD');
  git(root, 'checkout', '-q', '--detach', baseSha);
  git(root, 'merge', '-q', '--no-ff', '-m', 'merge', headSha);
  const env = (labels: string[] = [], head = headSha, eventName = 'pull_request') => {
    const path = join(mkdtempSync(join(tmpdir(), 'event-')), 'event.json');
    const pull_request = {
      labels: labels.map((name) => ({ name })),
      body: '',
      base: { sha: baseSha },
      head: { sha: head },
    };
    writeFileSync(path, JSON.stringify({ pull_request }));
    return { GITHUB_EVENT_NAME: eventName, GITHUB_EVENT_PATH: path };
  };
  return { root, env, baseSha };
}

describe('decide', () => {
  const spacing = { 'src/styles/posts.css': '.post-list li {\n  padding: 1.25em 0;\n}\n' };

  it('decides from the trusted base-to-merge diff of a pull request', () => {
    const repo = mergedRepo(spacing);
    const d = decide(repo.root, repo.env());
    expect(d).toMatchObject({
      class: 'cosmetic',
      bddEngines: ['chromium'],
      visualViews: STYLE_VIEWS[POSTS_CSS],
      selftest: false,
      scores: 'floors',
    });
    expect(d.deferred.map((x) => x.gate)).toEqual(['G-MUT', 'G-REPRO', 'G-SELF']);
    for (const x of d.deferred) {
      expect(x.why.length).toBeGreaterThan(0);
      expect(x.when.length).toBeGreaterThan(0);
    }
  });

  it('reads a style file git calls binary as behavior: a NUL byte hides no rule (review of PR #112)', () => {
    const css = readFileSync(join(ROOT, POSTS_CSS), 'utf8');
    const hidden = `/* \u0000 */\n.post-list {\n  display: none;\n}\n\n${css}`;
    const repo = mergedRepo({ [POSTS_CSS]: hidden });
    expect(cssLinesOf(repo.root, repo.baseSha)(POSTS_CSS)).toBeNull();
    const d = decide(repo.root, repo.env());
    expect(d.class).toBe('behavior');
    expect(d.reasons.join(' ')).toContain(`${POSTS_CSS}: its diff could not be read as text`);
    expect(d.scores).toBe('master');
    expect(d.bddEngines).toEqual([...ALL_ENGINES]);
  });

  it('runs everything, strictly, for a behavior or strict change', () => {
    const repo = mergedRepo({ 'src/lib/x.ts': 'export const x = 2;\n' });
    const d = decide(repo.root, repo.env());
    expect(d).toMatchObject({ class: 'full', visualViews: null, scores: 'master' });
    expect(d.bddEngines).toEqual([...ALL_ENGINES]);
    expect(d.deferred.map((x) => x.gate)).toEqual(['G-SELF']);
  });

  it('keeps G-SELF on a cosmetic gate-change PR, and reads an event with no labels or head', () => {
    const repo = mergedRepo(spacing);
    const d = decide(repo.root, repo.env(['gate-change']));
    expect(d).toMatchObject({ class: 'cosmetic', selftest: true });
    expect(d.deferred.map((x) => x.gate)).toEqual(['G-MUT', 'G-REPRO']);
    const bare = join(mkdtempSync(join(tmpdir(), 'event-')), 'event.json');
    writeFileSync(bare, JSON.stringify({ pull_request: {} }));
    const env = { GITHUB_EVENT_NAME: 'pull_request', GITHUB_EVENT_PATH: bare };
    expect(decide(repo.root, env)).toMatchObject({ class: 'full', selftest: false });
    for (const text of [JSON.stringify({ push: {} }), '{']) {
      writeFileSync(bare, text);
      expect(decide(repo.root, env).reasons).toEqual(['the event file holds no pull request']);
    }
  });

  it('runs everything outside a git repository, and reads no CSS lines git cannot give', () => {
    const repo = mergedRepo(spacing);
    const outside = mkdtempSync(join(tmpdir(), 'no-git-'));
    expect(decide(outside, repo.env()).reasons).toEqual(['git could not read the working tree']);
    const empty = mkdtempSync(join(tmpdir(), 'no-commit-'));
    git(empty, 'init', '-q');
    expect(decide(empty, repo.env()).reasons).toEqual([
      'HEAD is not the merge commit of a pull request',
    ]);
    expect(cssLinesOf(repo.root, 'f'.repeat(40))(POSTS_CSS)).toBeNull();
    expect(cssLinesOf(repo.root, repo.baseSha)(POSTS_CSS)).toEqual([
      '-  padding: 1em 0;',
      '+  padding: 1.25em 0;',
    ]);
  });

  it('runs everything when the diff cannot be trusted: wrong head, no merge commit, a dirty tree', () => {
    const repo = mergedRepo(spacing);
    expect(decide(repo.root, repo.env([], repo.baseSha)).class).toBe('full');
    const dirty = mergedRepo(spacing);
    writeFileSync(join(dirty.root, 'README.md'), 'changed\n');
    expect(decide(dirty.root, dirty.env()).class).toBe('full');
    const flat = mergedRepo(spacing);
    git(flat.root, 'checkout', '-q', 'pr');
    expect(decide(flat.root, flat.env()).class).toBe('full');
    expect(decide(flat.root, { GITHUB_EVENT_NAME: 'pull_request' }).class).toBe('full');
  });

  it('runs everything on pushes, scheduled runs and local runs, with G-SELF left to nightly', () => {
    const repo = mergedRepo(spacing);
    for (const event of ['push', 'schedule', 'workflow_dispatch']) {
      const d = decide(repo.root, repo.env(['gate-change'], undefined, event));
      expect(d).toMatchObject({ class: 'full', selftest: false, scores: 'master', event });
      expect(d.reasons.join(' ')).toContain(event);
    }
    expect(decide(repo.root, {}).class).toBe('full');
  });
});

describe('impact.ts plan, run as the workflow runs it', () => {
  it('writes the decision and the job matrix to $GITHUB_OUTPUT', () => {
    const repo = mergedRepo({ 'src/styles/posts.css': '.post-list li {\n  padding: 2em 0;\n}\n' });
    const out = join(mkdtempSync(join(tmpdir(), 'out-')), 'output');
    writeFileSync(out, '');
    const run = spawnSync(process.execPath, [join(ROOT, 'gates/scripts/impact.ts'), 'plan'], {
      cwd: repo.root,
      env: { ...process.env, ...repo.env(), GITHUB_OUTPUT: out },
      encoding: 'utf8',
    });
    expect(run.status).toBe(0);
    expect(run.stdout).toContain('cosmetic');
    const written = Object.fromEntries(
      readFileSync(out, 'utf8')
        .trim()
        .split('\n')
        .map((l) => [l.slice(0, l.indexOf('=')), JSON.parse(l.slice(l.indexOf('=') + 1))]),
    );
    expect(written.decision.class).toBe('cosmetic');
    expect(written.matrix.map((j: { group: string }) => j.group)).toEqual([
      'lighthouse',
      'bdd-chromium',
      'a11y',
      'pages',
      'rest',
    ]);
  });

  it('prints the outputs without $GITHUB_OUTPUT, and writes the job summary', () => {
    const repo = mergedRepo({ 'src/lib/x.ts': 'export const x = 3;\n' });
    const summary = join(mkdtempSync(join(tmpdir(), 'sum-')), 'summary.md');
    let out = '';
    plan(repo.root, { ...repo.env(), GITHUB_STEP_SUMMARY: summary }, (t) => {
      out += t;
    });
    expect(out).toContain('impact: full (pull_request). src/lib/x.ts: needs every gate.');
    expect(out).toMatch(/^matrix=\[/m);
    expect(readFileSync(summary, 'utf8')).toContain('## Impact');
  });

  it('exits 2 on an unknown command', () => {
    const run = spawnSync(process.execPath, [join(ROOT, 'gates/scripts/impact.ts'), 'go'], {
      encoding: 'utf8',
    });
    expect(run.status).toBe(2);
  });
});

describe('the gauntlet profiles', () => {
  it('keeps G-MUT out of quick, and in pr and nightly', () => {
    const mut = loadManifests(join(ROOT, 'gates', 'gauntlet')).find((m) => m.id === 'G-MUT');
    expect(mut?.profiles).toEqual(['pr', 'nightly']);
  });
});
