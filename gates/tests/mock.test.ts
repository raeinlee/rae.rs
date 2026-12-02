import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  fixtureHashes,
  MOCK_DIR,
  mockGate,
  mockMarked,
  mockStrings,
  REPO_CONTENT,
  SAMPLE_SITE,
} from '../scripts/mock.ts';
import { THRESHOLDS_FILE } from '../scripts/thresholds.ts';
import { type Files, gitRepo } from './git-repo.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const thresholds = (enforceOnRepo: boolean) => {
  const data = JSON.parse(readFileSync(join(ROOT, THRESHOLDS_FILE), 'utf8'));
  data.mock.enforceOnRepo = enforceOnRepo;
  return JSON.stringify(data);
};

/**
 * A build that stands in for `pnpm build`: it copies `<CONTENT_ROOT>/out/` to dist/, and fails
 * when the content folder holds a file named `fail`, or when it isn't a production build.
 */
const BUILD = `import { cpSync, existsSync, mkdirSync } from 'node:fs';
const root = process.env.CONTENT_ROOT;
if (process.env.SITE_ENV !== 'production') { console.error('not a production build'); process.exit(2); }
if (existsSync(root + '/fail')) { console.error('the build broke on ' + root); process.exit(1); }
mkdirSync('dist');
cpSync(root + '/out', 'dist', { recursive: true });
`;

const MOCK_SITE = [
  'mock: true',
  'lang: en',
  'home:',
  `  heading: "Mock heading, with the mock's apostrophe"`,
  '  links: ["Mock link words", "one"]',
  'footer:',
  '  mockMarker: "Mock marker text"',
  '',
].join('\n');

const post = (fields: string[]) => `---\n${fields.join('\n')}\n---\n\nBody.\n`;

/** A repository whose sample site builds cleanly, plus `extra` files. */
function repo(extra: Files = {}, enforceOnRepo = false): string {
  return gitRepo({
    'package.json': JSON.stringify({ scripts: { build: 'node build.mjs' } }),
    'build.mjs': BUILD,
    [THRESHOLDS_FILE]: thresholds(enforceOnRepo),
    [`${MOCK_DIR}/site.yml`]: MOCK_SITE,
    [`${MOCK_DIR}/posts/a.md`]: post(['title: "A mock post title"', 'mock: true']),
    [`${MOCK_DIR}/posts/pi.md`]: post(['title: "π"', 'mock: true']),
    [`${MOCK_DIR}/log/a.yml`]: 'title: Mock log title\nmock: true\n',
    [`${SAMPLE_SITE}/site.yml`]: 'lang: en\nhome:\n  heading: Sample heading words\n',
    [`${SAMPLE_SITE}/posts/s.md`]: post(['title: "Sample post words"']),
    [`${SAMPLE_SITE}/out/index.html`]: '<html lang="en"><p>Sample heading words</p></html>',
    ...extra,
  });
}

function run(root: string) {
  const out: string[] = [];
  const resultFile = join(mkdtempSync(join(tmpdir(), 'g-mock-result-')), 'result.json');
  const code = mockGate({ root, resultFile, write: (t) => out.push(t) });
  const result = JSON.parse(readFileSync(resultFile, 'utf8'));
  return { code, out: out.join(''), result };
}

describe('mockStrings', () => {
  it("reads every sentence of the mock site copy and every mock entry's title", () => {
    const { needles, problems } = mockStrings(repo());
    expect(problems).toEqual([]);
    expect(needles).toEqual([
      { source: `${MOCK_DIR}/log/a.yml title`, text: 'Mock log title' },
      { source: `${MOCK_DIR}/posts/a.md title`, text: 'A mock post title' },
      { source: `${MOCK_DIR}/site.yml footer.mockMarker`, text: 'Mock marker text' },
      {
        source: `${MOCK_DIR}/site.yml home.heading`,
        text: "Mock heading, with the mock's apostrophe",
      },
      { source: `${MOCK_DIR}/site.yml home.links.0`, text: 'Mock link words' },
    ]);
  });

  it('reports mock files it cannot read, and finds nothing without a mock folder', () => {
    const root = repo({
      [`${MOCK_DIR}/log/bad.yml`]: 'title: [unclosed\n',
      [`${MOCK_DIR}/posts/plain.md`]: 'No frontmatter.\n',
    });
    expect(mockStrings(root).problems).toEqual([`${MOCK_DIR}/log/bad.yml is not valid YAML.`]);
    expect(mockStrings(mkdtempSync(join(tmpdir(), 'g-mock-empty-')))).toEqual({
      needles: [],
      problems: [],
    });
  });

  it("reads the repository's mock copy, marker included", () => {
    const { needles, problems } = mockStrings(ROOT);
    expect(problems).toEqual([]);
    expect(needles.map((n) => n.source)).toContain(`${MOCK_DIR}/site.yml footer.mockMarker`);
  });
});

describe('mockMarked', () => {
  it('lists the content files marked mock: true, outside _mock/', () => {
    const root = repo({
      [`${SAMPLE_SITE}/posts/m.mdx`]: post(['title: "x"', 'mock: true']),
      [`${SAMPLE_SITE}/log/m.yaml`]: 'title: x\nmock: true\n',
      [`${SAMPLE_SITE}/work/not.md`]: post(['title: "x"', 'mock: false']),
      [`${SAMPLE_SITE}/_mock/posts/ignored.md`]: post(['mock: true']),
    });
    expect(mockMarked(root, SAMPLE_SITE)).toEqual({
      files: [`${SAMPLE_SITE}/log/m.yaml`, `${SAMPLE_SITE}/posts/m.mdx`],
      problems: [],
    });
  });

  it('reports a file it cannot read, since it could not check it', () => {
    const root = repo({ [`${SAMPLE_SITE}/bad.md`]: '---\nmock: [unclosed\n---\n' });
    expect(mockMarked(root, SAMPLE_SITE).problems).toEqual([
      `${SAMPLE_SITE}/bad.md is not valid YAML.`,
    ]);
  });

  it("finds nothing marked in the repository's sample site", () => {
    expect(mockMarked(ROOT, SAMPLE_SITE)).toEqual({ files: [], problems: [] });
  });
});

describe('fixtureHashes', () => {
  it('is null without a fixtures ledger, as before S2.3', () => {
    expect(fixtureHashes(repo())).toBeNull();
  });

  it('reads the hash of every block in the fixtures ledger', () => {
    const root = repo({
      'ledger/fixtures/chain.json': JSON.stringify([
        { header: {}, hash: 'AB12' },
        { header: {}, hash: 'cd34' },
      ]),
    });
    expect(fixtureHashes(root)).toEqual(['AB12', 'cd34']);
  });

  it('says why a fixtures ledger it cannot read was not checked', () => {
    const notJson = repo({ 'ledger/fixtures/chain.json': '[' });
    const noHash = repo({ 'ledger/fixtures/chain.json': '[{"header":{}}]' });
    const notList = repo({ 'ledger/fixtures/chain.json': '{}' });
    const notEntries = repo({ 'ledger/fixtures/chain.json': '[1]' });
    for (const root of [notJson, noHash, notList, notEntries]) {
      expect(fixtureHashes(root)).toBe(
        'ledger/fixtures/chain.json is not a list of ledger entries with a "hash" (§4.4.2).',
      );
    }
  });
});

describe('mockGate', () => {
  it('passes on a clean production build of the sample site', () => {
    const { code, out, result } = run(repo());
    expect(code).toBe(0);
    expect(out).toContain(
      'mock: PASS. 1 production build(s), 1 file(s) in dist/, 0 mock item(s), 0 mock string(s), 0 fixtures-ledger block(s).',
    );
    expect(out).toContain('No fixtures ledger yet (S2.3)');
    expect(out).toContain("The repository's own production build is checked from S7.2");
    expect(result.metrics).toEqual({
      builds: 1,
      files: 1,
      mockItems: 0,
      mockStrings: 0,
      fixtureBlocks: 0,
    });
  });

  it('fails when the production build fails, with the end of its output', () => {
    const { code, result } = run(repo({ [`${SAMPLE_SITE}/fail`]: '' }));
    expect(code).toBe(1);
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toMatch(
      new RegExp(`^The production build of ${SAMPLE_SITE} failed \\(exit code 1, signal null\\)`),
    );
    expect(result.problems[0]).toContain(`the build broke on ${SAMPLE_SITE}`);
  });

  it('fails on a content file marked mock, even when the build lets it through', () => {
    const { code, result } = run(
      repo({ [`${SAMPLE_SITE}/posts/m.md`]: post(['title: "x"', 'mock: true']) }),
    );
    expect(code).toBe(1);
    expect(result.problems).toEqual([`${SAMPLE_SITE}/posts/m.md is marked "mock: true".`]);
    expect(result.metrics.mockItems).toBe(1);
  });

  it('fails on mock copy or a mock title in dist/, however it is encoded', () => {
    const { code, result } = run(
      repo({
        [`${SAMPLE_SITE}/out/index.html`]: '<p>Mock heading, with the mock&#39;s apostrophe</p>',
        [`${SAMPLE_SITE}/out/rss.xml`]: '<title>A MOCK\n  post title</title>',
      }),
    );
    expect(code).toBe(1);
    expect(result.problems).toEqual([
      `dist/index.html (from ${SAMPLE_SITE}) contains mock text: ${MOCK_DIR}/site.yml home.heading.`,
      `dist/rss.xml (from ${SAMPLE_SITE}) contains mock text: ${MOCK_DIR}/posts/a.md title.`,
    ]);
    expect(result.metrics.mockStrings).toBe(2);
  });

  it('fails when dist/ shows a block of the fixtures ledger', () => {
    const ledger = { 'ledger/fixtures/chain.json': JSON.stringify([{ header: {}, hash: 'AB12' }]) };
    const unused = run(repo(ledger));
    expect(unused.code).toBe(0);
    expect(unused.out).toContain('1 block(s) in the fixtures ledger, none of them in dist/.');
    const used = run(repo({ ...ledger, [`${SAMPLE_SITE}/out/chain.json`]: '{"hash":"ab12"}' }));
    expect(used.code).toBe(1);
    expect(used.result.problems).toEqual([
      `dist/chain.json (from ${SAMPLE_SITE}) shows block AB12 of the fixtures ledger.`,
    ]);
    expect(used.result.metrics.fixtureBlocks).toBe(1);
  });

  it('fails when the fixtures ledger cannot be read, or mock files cannot', () => {
    const { result } = run(
      repo({
        'ledger/fixtures/chain.json': '[',
        [`${MOCK_DIR}/log/bad.yml`]: 'title: [unclosed\n',
      }),
    );
    expect(result.problems).toEqual([
      `${MOCK_DIR}/log/bad.yml is not valid YAML.`,
      'ledger/fixtures/chain.json is not a list of ledger entries with a "hash" (§4.4.2).',
    ]);
  });

  it("also builds the repository's own content once mock.enforceOnRepo is on (S7.2)", () => {
    const own = { [`${REPO_CONTENT}/out/index.html`]: '<footer>Mock marker text</footer>' };
    expect(run(repo(own, false)).code).toBe(0);
    const { code, out, result } = run(repo(own, true));
    expect(code).toBe(1);
    expect(out).toContain('2 production build(s)');
    expect(result.problems).toEqual([
      `dist/index.html (from ${REPO_CONTENT}) contains mock text: ${MOCK_DIR}/site.yml footer.mockMarker.`,
    ]);
  });

  it('fails when gates/thresholds.json cannot be read, or the root is not a repository', () => {
    const noThresholds = run(repo({ [THRESHOLDS_FILE]: '{' }));
    expect(noThresholds.code).toBe(1);
    expect(noThresholds.result.problems[0]).toContain(THRESHOLDS_FILE);
    const notRepo = run(mkdtempSync(join(tmpdir(), 'g-mock-none-')));
    expect(notRepo.code).toBe(1);
    expect(notRepo.result.metrics.builds).toBe(0);
  });
});

// G-MOCK started the way its manifest starts it: directly by Node, in the repository root.
describe('mock.ts on the command line', () => {
  function cli(cwd: string, withResult: boolean) {
    const result = join(mkdtempSync(join(tmpdir(), 'g-mock-cli-')), 'result.json');
    const out = spawnSync(process.execPath, [join(ROOT, 'gates/scripts/mock.ts')], {
      cwd,
      env: { ...process.env, GATE_RESULT: withResult ? result : '' },
      encoding: 'utf8',
    });
    return { status: out.status, stdout: out.stdout, result };
  }

  it('passes on a clean sample site, and writes its result', () => {
    const { status, stdout, result } = cli(repo(), true);
    expect(status).toBe(0);
    expect(stdout).toContain('mock: PASS.');
    expect(JSON.parse(readFileSync(result, 'utf8')).metrics.builds).toBe(1);
  });

  it('fails on a mock-marked post, without a result file', () => {
    const { status, stdout } = cli(
      repo({ [`${SAMPLE_SITE}/posts/m.md`]: post(['title: "x"', 'mock: true']) }),
      false,
    );
    expect(status).toBe(1);
    expect(stdout).toContain('mock: FAIL.');
  });
});
