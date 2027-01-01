// Steps for features/publication/publish.feature (R-PUB-01, R-PUB-05). They run `vpw` as the owner
// would, on a fictional store and a local ledger (tests/fixtures/publication.ts).

import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import {
  bareLedger,
  blockFiles,
  contentRootOf,
  git,
  testRecords,
  testSign,
  testStore,
} from '../../fixtures/publication.ts';
import { adoptCode } from './adopted-code.ts';
import { After, Given, Then, test, When } from './fixtures.ts';

const POST = 'TEST-added';
const postText = (title: string) =>
  `---\ntitle: ${title}\nsummary: A fictional post.\ndate: 2026-05-01\n---\n\nScenario body.\n`;

let dir = '';
let store = '';
let ledger = '';
/** The store's clean extract of the code it adopted. */
let home = '';
let tip = '';
let drafts: string | undefined;
let result = { status: null as number | null, output: '' };

After(() => {
  if (drafts) chmodSync(drafts, 0o755);
  if (dir) rmSync(dir, { recursive: true, force: true });
  drafts = undefined;
  dir = '';
});

function vpw(repository: string) {
  const args = ['scripts/vpw.ts', 'publish', store, '--ledger', repository];
  // From the adopted code's clean extract: the rehearsal builds the site there.
  const out = spawnSync(process.execPath, args, { cwd: home, encoding: 'utf8' });
  return { status: out.status, output: `${out.stdout}${out.stderr}` };
}

const prepared = (height: number) => join(store, 'journal', String(height));

Given("a fictional store whose content and code equal the ledger's newest block", () => {
  ({ dir, store } = testStore());
  const adopted = adoptCode(store, join(dir, 'public-code'));
  home = adopted.home;
  const state = { root: contentRootOf(store), code: adopted.code };
  ledger = bareLedger(dir, blockFiles(testRecords([state])));
  tip = git(ledger, 'rev-parse', 'HEAD');
});

Given('a post was added, and drafts\\/ holds a post nobody can read', () => {
  writeFileSync(join(store, 'content/posts/added.md'), postText(POST));
  drafts = join(store, 'content/drafts');
  mkdirSync(join(drafts, 'posts'), { recursive: true });
  writeFileSync(join(drafts, 'posts/hidden.md'), postText('TEST-hidden'));
  chmodSync(drafts, 0o000);
});

When('the owner publishes', () => {
  test.setTimeout(120_000);
  result = vpw(ledger);
});

Then('the command succeeds and says there is nothing to publish', () => {
  expect(result.output).toContain('Nothing to publish');
  expect(result.status).toBe(0);
});

Then('no block is prepared and the ledger is unchanged', () => {
  expect(readdirSync(join(store, 'journal'))).toEqual([]);
  expect(git(ledger, 'rev-parse', 'HEAD')).toBe(tip);
});

Then('the next block is prepared with the added post and without the draft', () => {
  expect(result.output, result.output).toContain('Prepared block 2');
  const documents = join(prepared(2), 'documents/posts');
  expect(readFileSync(join(documents, 'added.md'), 'utf8')).toContain(POST);
  expect(existsSync(join(documents, 'hidden.md'))).toBe(false);
});

Then('the ledger is unchanged', () => {
  expect(git(ledger, 'rev-parse', 'HEAD')).toBe(tip);
});

Then('the site was rehearsed on the ledger with a placeholder for that block', () => {
  expect(result.output, result.output).toContain('Rehearsed block 2');
  const site = join(prepared(2), 'rehearsal');
  const page = readFileSync(join(site, 'chain/index.html'), 'utf8');
  for (const height of [0, 1, 2]) expect(page).toContain(`data-block-h="${height}"`);
  const { header, sig } = JSON.parse(readFileSync(join(site, 'chain/2.json'), 'utf8'));
  const { root, prev } = JSON.parse(readFileSync(join(prepared(2), 'state.json'), 'utf8'));
  expect(header).toMatchObject({ height: 2, root, prev });
  expect(sig).toMatch(/^0+$/);
  expect(readFileSync(join(site, 'posts/added/index.html'), 'utf8')).toContain(POST);
  expect(existsSync(join(site, 'posts/hidden/index.html'))).toBe(false);
});

// features/publication/assembly.feature (R-PUB-01, R-PUB-03)

let differing = '';

Given('the next block was rehearsed and signed', () => {
  test.setTimeout(120_000);
  writeFileSync(join(store, 'content/posts/added.md'), postText(POST));
  const out = vpw(ledger);
  expect(out.output, out.output).toContain('Rehearsed block 2');
  const state = JSON.parse(readFileSync(join(prepared(2), 'state.json'), 'utf8'));
  writeFileSync(join(dir, 'record.json'), testSign(state));
});

Given('one word of one page is not what the build with the signed block makes', () => {
  differing = 'posts/added/index.html';
  const page = join(prepared(2), 'rehearsal', differing);
  writeFileSync(page, readFileSync(page, 'utf8').replace('Scenario body', 'Another body'));
});

When('the owner assembles the publication', () => {
  test.setTimeout(120_000);
  const record = join(dir, 'record.json');
  const args = ['scripts/vpw.ts', 'assemble', store, '--ledger', ledger, '--record', record];
  const out = spawnSync(process.execPath, args, { cwd: home, encoding: 'utf8' });
  result = { status: out.status, output: `${out.stdout}${out.stderr}` };
});

Then('the command stops and names that page, and no other file', () => {
  expect(result.status, result.output).toBe(1);
  expect(result.output.match(/^ {2}- .*$/gm)).toEqual([`  - ${differing}`]);
});

Then('the publication is not assembled', () => {
  const state = JSON.parse(readFileSync(join(prepared(2), 'state.json'), 'utf8'));
  expect(state.stage).toBe('authorized');
});
