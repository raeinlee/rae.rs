// Steps for the signer's features (R-PUB-02, R-PUB-03, R-CRY-13, R-CRY-19). They use the signer's
// own code on temporary folders, with a chain this repository's code made with the public TEST key.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect } from '@playwright/test';
import { readClaims, readDocuments } from '../../../signer/src/candidate.ts';
import { reviewLines } from '../../../signer/src/review.ts';
import { jcsBytes } from '../../../src/lib/chain/jcs.ts';
import { verifyChain } from '../../../src/lib/chain/verify.ts';
import { buildManifest } from '../../../src/lib/snapshot/manifest.ts';
import { ADOPTED, testRecords } from '../../fixtures/publication.ts';
import { After, Given, Then, When } from './fixtures.ts';

const OTHER_CODE = 'b'.repeat(40);
const key = JSON.parse(readFileSync('tests/fixtures/chain/test-key.json', 'utf8'));
const accepted = { 'posts/tide.md': 'TEST first line\nTEST second line\n', 'site.json': '{}' };

let dir = '';
let exchange = '';
let records: Uint8Array[] = [];
let screen = '';
let asked = false;

After(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = '';
});

const utf8 = (text: string) => new TextEncoder().encode(text);
const asMap = (documents: Record<string, string>) =>
  new Map(Object.entries(documents).map(([path, text]) => [path, utf8(text)]));
const tipOf = (chain: Uint8Array[]) => {
  const result = verifyChain(chain);
  if (!result.valid) throw new Error(result.reason);
  return result.value.blocks.at(-1) as (typeof result.value.blocks)[number];
};

/** Puts a candidate for the block after the ledger's tip in the exchange folder (ADR-0153). */
function putCandidate(documents: Record<string, string>, code = ADOPTED): void {
  const { header, hash } = tipOf(records);
  const record = new TextDecoder().decode(records.at(-1));
  const folder = join(exchange, 'candidate');
  const tip = { height: header.height, H: hash, record };
  rmSync(folder, { recursive: true, force: true });
  for (const [path, text] of Object.entries(documents)) {
    const file = join(folder, 'documents', path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  const claims = { v: 1, height: header.height + 1, tip, code };
  writeFileSync(join(folder, 'candidate.json'), jcsBytes(claims));
}

Given('a signer whose last accepted block is 1', () => {
  dir = mkdtempSync(join(tmpdir(), 'signer-'));
  exchange = join(dir, 'exchange');
  mkdirSync(exchange);
  const documents = Object.entries(accepted).map(([path, text]) => ({ path, bytes: utf8(text) }));
  records = testRecords([{ root: buildManifest(1, documents).root, code: ADOPTED }]);
});

Given(
  'a candidate that edits one post, hiding a character that reverses text in it, and adds another post',
  () => {
    const edited = accepted['posts/tide.md'].replace('second', 'sec\u202Eond');
    putCandidate({ ...accepted, 'posts/tide.md': edited, 'posts/wave.md': 'TEST new\n' });
  },
);

Given('a candidate with the same documents, built by another version of the code', () => {
  putCandidate(accepted, OTHER_CODE);
});

Given('a candidate that also holds a file under drafts\\/', () => {
  putCandidate({ ...accepted, 'drafts/posts/secret.md': 'TEST draft\n' });
});

When('the owner opens the candidate in the signer', () => {
  asked = false;
  try {
    const { tip, code } = readClaims(exchange);
    const documents = readDocuments(exchange);
    const before = asMap(accepted);
    const time = tip.header.time + 60;
    const review = { key: key.publicKey, genesis: undefined, tip, time, code, documents, before };
    screen = reviewLines(review).join('\n');
    asked = true;
  } catch (error) {
    screen = (error as Error).message;
  }
});

Then('the signer shows block 2 with both posts named as changed and added', () => {
  expect(screen).toMatch(/^Block +2$/m);
  expect(screen).toMatch(/^ +changed +posts\/tide\.md$/m);
  expect(screen).toMatch(/^ +added +posts\/wave\.md$/m);
});

Then('the edited line shows the hidden character as <U+202E>', () => {
  expect(screen).toContain('\n-TEST second line\n+TEST sec<U+202E>ond line\n');
});

Then("the candidate's own text reaches the screen with no hidden character left", () => {
  expect(screen.replaceAll('\n', '')).not.toMatch(/[\p{C}\p{Bidi_Control}]/u);
});

Then('the signer warns that the code changes, naming the old version and the new one', () => {
  expect(screen).toMatch(/^!!! THE CODE CHANGES$/m);
  expect(screen).toContain(`${ADOPTED} → ${OTHER_CODE}`);
});

Then('the signer refuses it, naming that place, and asks for no approval', () => {
  expect(screen).toContain('candidate/documents/drafts: is not the path of a published document');
  expect(asked).toBe(false);
});
