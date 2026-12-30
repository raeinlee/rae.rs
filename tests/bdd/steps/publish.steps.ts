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
  ADOPTED,
  bareLedger,
  blockFiles,
  git,
  testRecords,
  testStore,
} from '../../fixtures/publication.ts';
import { After, Given, Then, When } from './fixtures.ts';

const POST = 'TEST-added';
const postText = (title: string) =>
  `---\ntitle: ${title}\nsummary: A fictional post.\ndate: 2026-05-01\n---\n\nScenario body.\n`;

let dir = '';
let store = '';
let ledger = '';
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
  const out = spawnSync(process.execPath, args, { encoding: 'utf8' });
  return { status: out.status, output: `${out.stdout}${out.stderr}` };
}

const prepared = (height: number) => join(store, 'journal', String(height));

Given("a fictional store whose content and code equal the ledger's newest block", () => {
  ({ dir, store } = testStore());
  // The state's root is what preparing the same content on an empty chain gives.
  vpw(bareLedger(dir, blockFiles(testRecords([]))));
  const { root } = JSON.parse(readFileSync(join(prepared(1), 'state.json'), 'utf8'));
  rmSync(join(store, 'journal'), { recursive: true });
  ledger = bareLedger(dir, blockFiles(testRecords([{ root, code: ADOPTED }])));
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
  expect(result.output).toContain('Prepared block 2');
  const documents = join(prepared(2), 'documents/posts');
  expect(readFileSync(join(documents, 'added.md'), 'utf8')).toContain(POST);
  expect(existsSync(join(documents, 'hidden.md'))).toBe(false);
});

Then('the ledger is unchanged', () => {
  expect(git(ledger, 'rev-parse', 'HEAD')).toBe(tip);
});
