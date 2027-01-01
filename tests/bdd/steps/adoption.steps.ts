// Steps for features/publication/adoption.feature (R-PUB-06, R-PUB-04). They run the command in this
// process, so that GitHub's answers and the owner's can be stand-ins. The extract, the private
// preview's build and its server are the real ones.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { defaultIo, main, type PublishIo } from '../../../scripts/publish/cli.ts';
import { requireSuccess } from '../../../scripts/publish/eligibility.ts';
import { enterAdopted } from '../../../scripts/publish/enter.ts';
import { extractOf } from '../../../scripts/publish/extract.ts';
import { newerVersion } from '../../../scripts/publish/newer.ts';
import { BASE_FILE } from '../../../src/lib/preview/base.ts';
import {
  bareLedger,
  blockFiles,
  commitAll,
  contentRootOf,
  testRecords,
  testStore,
} from '../../fixtures/publication.ts';
import { adoptCode, linkPackages } from './adopted-code.ts';
import { After, Given, Then, test, When } from './fixtures.ts';
import { frontmatter } from './site-build.ts';

const DRAFT = 'scenario-draft-for-adoption';
const DRAFT_TITLE = 'Scenario draft that only a private preview shows';

let dir = '';
let store = '';
let remote = '';
let older = { code: '', home: '' };
let newest = '';
let ledger = '';
let conclusion = 'success';
let result = { status: 0, output: '' };
/** What the owner saw when asked: the draft's page, and the version in use at that moment. */
let seen = { page: '', version: '' };

After(() => {
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  dir = '';
  conclusion = 'success';
  seen = { page: '', version: '' };
});

const version = () => JSON.parse(readFileSync(join(store, 'release.json'), 'utf8')).code as string;

/** GitHub's answer about a commit, as the scenario wants it. */
const green = async (sha: string) =>
  requireSuccess(sha, {
    total_count: 1,
    check_runs: [
      {
        name: 'gauntlet',
        head_sha: sha,
        status: 'completed',
        conclusion,
        app: { slug: 'github-actions' },
      },
    ],
  });

/** Runs the command as the older version would: it is the code in use. */
async function vpw(argv: string[], io: Partial<PublishIo> = {}): Promise<void> {
  const printed: string[] = [];
  const status = await main(argv, dir, {
    ...defaultIo,
    print: (line) => printed.push(line),
    remote,
    install: linkPackages,
    green,
    enter: (at, given) => enterAdopted(at, 'scripts/vpw.ts', given, older.home),
    newer: (home, code) => newerVersion(home, code, green),
    ...io,
  });
  result = { status, output: printed.join('\n') };
}

Given(
  "a fictional store that uses an older version of the code than the public repository's newest",
  () => {
    test.setTimeout(120_000);
    ({ dir, store } = testStore());
    remote = join(dir, 'public-code');
    older = adoptCode(store, remote);
    newest = commitAll(remote, 'TEST newer version');
  },
);

Given('the store holds a draft post', () => {
  const drafts = join(store, 'content/drafts/posts');
  mkdirSync(drafts, { recursive: true });
  const fields = [`title: ${DRAFT_TITLE}`, 'summary: A fictional draft.', 'date: 2026-04-02'];
  writeFileSync(join(drafts, `${DRAFT}.md`), frontmatter(fields));
});

Given('the checks of the newest version failed', () => {
  conclusion = 'failure';
});

Given("the ledger's newest block holds that store's content and older version", () => {
  const state = { root: contentRootOf(store), code: older.code };
  ledger = bareLedger(dir, blockFiles(testRecords([state])));
});

When('the owner adopts the newest version', async () => {
  let port = 0;
  await vpw(['adopt', newest, store, '--port', '0'], {
    preview: async (argv, place) => {
      const running = await defaultIo.preview(argv, place);
      if (typeof running !== 'number') port = running.port;
      return running;
    },
    ask: async () => {
      const base = readFileSync(join(store, BASE_FILE), 'utf8').trim();
      const page = await fetch(`http://127.0.0.1:${port}${base}posts/${DRAFT}/`);
      seen = { page: await page.text(), version: version() };
      return 'adopt';
    },
  });
});

Then('the private preview made with that version showed the draft before anything changed', () => {
  expect(existsSync(join(extractOf(store, newest), 'dist/posts', DRAFT, 'index.html'))).toBe(true);
  expect(seen.page).toContain(DRAFT_TITLE);
  expect(seen.version).toBe(older.code);
});

Then('once the owner agreed, the store uses that version', () => {
  expect(result.status, result.output).toBe(0);
  expect(version()).toBe(newest);
});

Then('the command stops and says that version is not eligible', () => {
  expect(result.status).toBe(1);
  expect(result.output).toContain(`${newest} is not eligible`);
});

Then('the store still uses the older version', () => {
  expect(seen.page).toBe('');
  expect(version()).toBe(older.code);
});

When('the owner publishes with a newer version available', async () => {
  await vpw(['publish', store, '--ledger', ledger]);
});

Then('the newer version is named', () => {
  expect(result.output).toContain(newest);
});

Then('there is nothing to publish, because the store still uses the older version', () => {
  expect(result.output).toContain('Nothing to publish');
  expect(result.status).toBe(0);
  expect(version()).toBe(older.code);
});
