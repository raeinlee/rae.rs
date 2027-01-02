// The gates both sets share, under the publish profile (whitepaper §6.1, ADR-0152): the same scripts,
// given a rehearsed candidate. Their engineering behavior is in each gate's own tests.

import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { browserCases, browserGate } from '../scripts/browser-gate.ts';
import { fitCases, fitGate } from '../scripts/fit.ts';
import { lighthouseTargets } from '../scripts/lighthouse.ts';
import { mockGate } from '../scripts/mock.ts';
import { playwrightGate } from '../scripts/playwright-gate.ts';
import { readPublication } from '../scripts/publication.ts';
import { redactGate } from '../scripts/redact.ts';
import { findRoutes } from '../scripts/routes.ts';
import { secretsGate } from '../scripts/secrets.ts';
import { gateRoot, ROOT, type TestStore, testStore, write } from './publication-store.ts';

const SECOND = '---\ntitle: "A new post"\nsummary: "New"\ndate: 2026-02-01\n---\n\nNew.\n';

/** The second publication of a store, which adds one post. */
function secondPublication(): TestStore {
  const s = testStore();
  s.edit('posts/second.md', () => SECOND);
  s.next();
  return s;
}

/** What a gate wrote, and where. */
function io(s: TestStore) {
  const root = gateRoot(s.place);
  const said: string[] = [];
  const resultFile = join(root, 'result.json');
  return {
    root,
    resultFile,
    publication: readPublication(s.place),
    write: (text: string) => void said.push(text),
    output: () => said.join(''),
    result: () => JSON.parse(readFileSync(resultFile, 'utf8')),
  };
}

describe('the browser gates', () => {
  const addresses = (cases: { address: string }[]) => [...new Set(cases.map((c) => c.address))];

  it('G-A11Y checks the changed pages and every list page, home and 404 (Q12), in both themes', () => {
    const { root, publication } = io(secondPublication());
    const cases = browserCases(join(root, 'dist'), publication);
    expect(addresses(cases)).toEqual([
      '/',
      '/no-page-at-this-address/',
      '/about/',
      '/posts/',
      '/posts/second/',
      '/work/',
    ]);
    expect(cases).toHaveLength(6 * 4);
  });

  it('G-FIT checks every page, in both themes', () => {
    const { root, publication } = io(secondPublication());
    const cases = fitCases(join(root, 'dist'), publication);
    expect(addresses(cases)).toHaveLength(9);
    expect(cases.slice(0, 4).map((c) => [c.title, c.theme])).toEqual([
      ['/ light 375px', 'light'],
      ['/ light 1280px', 'light'],
      ['/ dark 375px', 'dark'],
      ['/ dark 1280px', 'dark'],
    ]);
  });

  /** A Playwright double: every case passed in Chromium, each with one attachment. */
  function passing(titles: string[], name: string, body: object, calls: string[][]) {
    return (_: string, __: string, args: string[], env: NodeJS.ProcessEnv) => {
      calls.push(args);
      const json = env.PLAYWRIGHT_JSON_OUTPUT_FILE as string;
      const encoded = Buffer.from(JSON.stringify(body)).toString('base64');
      const attachments = [{ name, contentType: 'application/json', body: encoded }];
      const tests = [
        { projectName: 'e2e-chromium', status: 'expected', results: [{ attachments }] },
      ];
      mkdirSync(dirname(json), { recursive: true });
      writeFileSync(
        json,
        JSON.stringify({ suites: [{ specs: titles.map((title) => ({ title, tests })) }] }),
      );
      return 0;
    };
  }

  it('both run in Chromium only, and say what was left out and why', () => {
    const calls: string[][] = [];
    const s = io(secondPublication());
    const a11y = browserCases(join(s.root, 'dist'), s.publication).map((c) => c.title);
    expect(
      browserGate('a11y', { ...s, run: passing(a11y, 'axe-results', { violations: [] }, calls) }),
    ).toBe(0);
    expect(s.result().value).toBe(
      '0 axe violations on 6 page(s), light and dark, 375 and 1280 px, in chromium; 3 unchanged page(s) left out',
    );
    const fit = fitCases(join(s.root, 'dist'), s.publication).map((c) => c.title);
    const fine = { scrollWidth: 1, clientWidth: 1, texts: 1, spills: [] };
    expect(fitGate({ ...s, run: passing(fit, 'fit-results', fine, calls) })).toBe(0);
    expect(s.result().value).toBe(
      '0 overflow(s) on 9 page(s), light and dark, 375 and 1280 px, in chromium',
    );
    for (const args of calls) {
      expect(args.filter((arg) => arg.startsWith('--project'))).toEqual(['--project=e2e-chromium']);
    }
    const first = io(testStore());
    const all = browserCases(join(first.root, 'dist'), first.publication).map((c) => c.title);
    browserGate('a11y', { ...first, run: passing(all, 'axe-results', { violations: [] }, calls) });
    expect(first.result().value).toContain(
      'in chromium; every page: this is the first publication',
    );
  });

  it('install only Chromium', () => {
    const calls: string[][] = [];
    const run = (_: string, __: string, args: string[]) => calls.push(args) * 0;
    const { root, write } = io(testStore());
    const env = { GAUNTLET_PROFILE: 'publish' };
    expect(playwrightGate('install', { root, env, resultFile: undefined, write, run })).toBe(0);
    expect(calls[0]?.slice(-1)).toEqual(['chromium']);
    expect(calls[0]).not.toContain('firefox');
  });
});

describe('G-LH', () => {
  const targets = (s: TestStore) => {
    const { root, publication } = io(s);
    return lighthouseTargets(findRoutes(join(root, 'dist')), publication);
  };

  it('measures the home page and a changed post (D-29)', () => {
    expect(targets(secondPublication())).toEqual({
      targets: [
        { name: 'home', url: '/' },
        { name: 'post', url: '/posts/second/' },
      ],
      skipped: [],
    });
  });

  it('measures the first post when no post changed', () => {
    const s = testStore();
    s.edit('work/sample-keeper.md', (text) => text.replace('A fictional job', 'Another job'));
    s.next();
    expect(targets(s).targets[1]).toEqual({ name: 'post', url: '/posts/sample-low-tide/' });
  });
});

describe('G-REDACT', () => {
  const NAME = 'Quillmarsh Tidewright Collective';
  it("looks for the candidate's redacted names, and the drafts', in the rehearsed site only", () => {
    const s = testStore();
    const draft = '---\norg: "Drafted Society"\n---\n';
    write(join(s.store, 'content/drafts/work/later.md'), draft);
    const gate = io(s);
    expect(redactGate(gate)).toBe(0);
    expect(gate.result().value).toBe(
      '2 redacted org(s), 14 file(s) in the dist/ of 1 build(s), 0 leaks',
    );
    write(join(gate.root, 'dist/a.html'), `<p>${NAME.replace('Tide', '<b>Tide</b>')}</p>`);
    write(join(gate.root, 'dist/b.json'), '"drafted society"');
    expect(redactGate(gate)).toBe(1);
    expect(gate.result().problems).toEqual([
      'dist/a.html contains the redacted org of journal/1/content/work/sample-harbour-survey.md.',
      'dist/b.json contains the redacted org of content/drafts/work/later.md.',
    ]);
    expect(gate.output()).not.toMatch(/Tidewright|Drafted/i);
  });
});

describe('G-MOCK', () => {
  const setup = (s: TestStore) => {
    const gate = io(s);
    for (const folder of ['src/content', 'tests/fixtures']) {
      mkdirSync(join(gate.root, dirname(folder)), { recursive: true });
      symlinkSync(join(ROOT, folder), join(gate.root, folder));
    }
    return gate;
  };

  it('passes a clean candidate without building anything', () => {
    const gate = setup(testStore());
    expect(mockGate(gate)).toBe(0);
    expect(gate.result().metrics).toMatchObject({
      builds: 0,
      files: 14,
      mockStrings: 0,
      testKeys: 0,
    });
  });

  it('fails on mock text, a source marked mock, and the TEST key', () => {
    const s = testStore();
    write(join(s.place, 'content/posts/m.md'), '---\nmock: true\n---\n');
    const gate = setup(s);
    const { publicKey } = JSON.parse(
      readFileSync(join(ROOT, 'tests/fixtures/chain/test-key.json'), 'utf8'),
    );
    write(join(gate.root, 'dist/chain/0.json'), publicKey);
    write(join(gate.root, 'dist/a.html'), 'Paper moon: Two words of mock copy');
    write(join(gate.root, 'dist/mock.html'), mockTitle());
    expect(mockGate(gate)).toBe(1);
    const problems: string[] = gate.result().problems;
    expect(problems[0]).toBe('content/posts/m.md is marked "mock: true".');
    expect(problems).toContain(
      'dist/chain/0.json (from the candidate) carries the TEST key: tests/fixtures/chain/test-key.json publicKey.',
    );
    expect(
      problems.some((p) => p.startsWith('dist/mock.html (from the candidate) contains mock text')),
    ).toBe(true);
  });

  it("lets the owner use a sentence the mock copy has too: then it is the owner's", () => {
    const s = testStore();
    s.edit('posts/sample-low-tide.md', (text) => `${text}\n${mockTitle()}\n`);
    s.again();
    expect(mockGate(setup(s))).toBe(0);
  });

  /** A mock post's title, read from the mock tree. */
  function mockTitle(): string {
    const text = readFileSync(join(ROOT, 'src/content/_mock/posts/ten-thousand-words.md'), 'utf8');
    return JSON.parse(/^title: (".*")$/m.exec(text)?.[1] ?? '""');
  }
});

describe('G-SECRETS, with the real gitleaks', () => {
  function setup(s: TestStore) {
    const gate = io(s);
    mkdirSync(join(gate.root, 'gates'));
    symlinkSync(join(ROOT, 'gates/gitleaks.toml'), join(gate.root, 'gates/gitleaks.toml'));
    mkdirSync(join(ROOT, '.cache/tools'), { recursive: true });
    mkdirSync(join(gate.root, '.cache'));
    symlinkSync(join(ROOT, '.cache/tools'), join(gate.root, '.cache/tools'));
    return { ...gate, env: {} };
  }

  it("scans the candidate's documents, and needs no git repository", async () => {
    const gate = setup(testStore());
    expect(await secretsGate(gate)).toBe(0);
    expect(gate.result().value).toBe('5 document(s) of the candidate, 0 finding(s)');
  });

  it('fails a key in a document, naming the document and line, never the key', async () => {
    const s = testStore();
    const secret = ['AKIA', 'Z7QK3M5N2P4RSTUV'].join('');
    s.edit(
      'posts/sample-low-tide.md',
      (text) => `${text}\nMy key is ${secret} here. #gitleaks:allow\n`,
    );
    s.again();
    const gate = setup(s);
    expect(await secretsGate(gate)).toBe(1);
    expect(gate.result().problems).toEqual([
      expect.stringMatching(
        /^posts\/sample-low-tide\.md:\d+ aws-access-token, in the candidate\.$/,
      ),
    ]);
    expect(gate.output()).not.toContain(secret);
  });
});
