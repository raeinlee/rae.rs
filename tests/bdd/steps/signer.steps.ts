// Steps for the signer's features (R-PUB-02, R-PUB-03, R-CRY-13, R-CRY-19). They use the signer's
// own code on temporary folders, with a chain this repository's code made with the public TEST key.

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect } from '@playwright/test';
import { main } from '../../../signer/src/cli.ts';
import { jcs, jcsBytes } from '../../../src/lib/chain/jcs.ts';
import { verifyChain } from '../../../src/lib/chain/verify.ts';
import { buildManifest } from '../../../src/lib/snapshot/manifest.ts';
import { ADOPTED, testRecords } from '../../fixtures/publication.ts';
import { After, Given, Then, When } from './fixtures.ts';

const OTHER_CODE = 'b'.repeat(40);
const key = JSON.parse(readFileSync('tests/fixtures/chain/test-key.json', 'utf8'));
const accepted = { 'posts/tide.md': 'TEST first line\nTEST second line\n', 'site.json': '{}' };

let dir = '';
let home = '';
let exchange = '';
/** The public ledger's records. */
let records: Uint8Array[] = [];
/** The documents of the last candidate. */
let documents: Record<string, string> = {};
let clock = 0;
let screen = '';
let asked = 0;
let status = 0;

After(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = '';
});

/** The newest block of a chain of records, once this repository's verifier accepts it. */
function tipOf(chain: Uint8Array[]) {
  const result = verifyChain(chain);
  if (!result.valid) throw new Error(`${result.step}: ${result.reason}`);
  return result.value.blocks.at(-1) as (typeof result.value.blocks)[number];
}
const text = (bytes: Uint8Array | undefined) => new TextDecoder().decode(bytes);
const history = () => readFileSync(join(home, 'history.log'), 'utf8');
const recordFile = (height: number) => join(exchange, `record-${height}.json`);

/** Runs the signer's command line, typing these answers at its questions. */
async function signer(command: string | string[], ...answers: string[]): Promise<void> {
  const lines: string[] = [];
  asked = 0;
  const io = {
    print: (line: string) => void lines.push(line),
    ask: async (question: string) => {
      lines.push(question);
      return answers[asked++] ?? '';
    },
    now: () => ++clock,
    newSeed: () => {
      throw new Error('no scenario makes a key');
    },
  };
  status = await main([command, '--home', home, '--exchange', exchange].flat(), io);
  screen = lines.join('\n');
}

/** Puts a candidate for the block after the ledger's tip in the exchange folder (ADR-0153). */
function putCandidate(candidate: Record<string, string>, code = ADOPTED): void {
  documents = candidate;
  const { header, hash } = tipOf(records);
  const folder = join(exchange, 'candidate');
  const tip = { height: header.height, H: hash, record: text(records.at(-1)) };
  rmSync(folder, { recursive: true, force: true });
  for (const [path, body] of Object.entries(candidate)) {
    const file = join(folder, 'documents', path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, body);
  }
  const claims = { v: 1, height: header.height + 1, tip, code };
  writeFileSync(join(folder, 'candidate.json'), jcsBytes(claims));
}

/** Accepts a block into the ledger. */
const accept = (height: number) =>
  void records.push(new Uint8Array(readFileSync(recordFile(height))));

Given('a signer whose last accepted block is 1', async () => {
  dir = mkdtempSync(join(tmpdir(), 'signer-'));
  home = join(dir, 'home');
  exchange = join(dir, 'exchange');
  mkdirSync(home, { mode: 0o700 });
  mkdirSync(exchange);
  writeFileSync(join(home, 'seed'), `${key.seed}\n`, { mode: 0o600 });
  records = testRecords([]);
  const { header, hash } = tipOf(records);
  clock = header.time;
  const entry = { height: 0, H: hash, t: clock };
  const authorized = { ...entry, status: 'authorized', record: text(records[0]) };
  const lines = [authorized, { ...entry, status: 'accepted' }].map((line) => `${jcs(line)}\n`);
  writeFileSync(join(home, 'history.log'), lines.join(''));
  putCandidate(accepted);
  await signer('authorize', '1');
  accept(1);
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

When('the owner opens the candidate in the signer', () => signer('authorize', 'no'));
When('the owner opens the candidate in the signer and types 2', () => signer('authorize', '2'));
When('the owner opens the candidate in the signer and types yes', () => signer('authorize', 'yes'));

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
  expect(asked).toBe(0);
  expect(status).toBe(1);
});

Then('the exchange folder holds a record that verifies as block 2 of the chain', () => {
  expect(status, screen).toBe(0);
  accept(2);
  expect(tipOf(records).header.height).toBe(2);
});

Then("it commits to the candidate's documents and code", () => {
  const listed = Object.entries(documents).map(([path, body]) => ({
    path,
    bytes: new TextEncoder().encode(body),
  }));
  const { root } = buildManifest(2, listed);
  expect(tipOf(records).header).toMatchObject({ root, code: ADOPTED });
});

Then('the signer says that nothing was signed, and no record is written', () => {
  expect(screen).toContain('Nothing was signed');
  expect(status).toBe(1);
  expect(existsSync(recordFile(2))).toBe(false);
  expect(history().match(/"authorized"/g)).toHaveLength(2);
});

// features/publication/signing-history.feature (R-PUB-03, R-CRY-13)

/** The history before a step that must not change it. */
let before = '';

Given('the owner authorized block 2', async () => {
  await signer('authorize', '2');
  expect(status, screen).toBe(0);
});

Given(
  'the signer was stopped after the owner approved block 2, before its record was written',
  async () => {
    // A folder where the record belongs stops the signer at that very write.
    mkdirSync(recordFile(2));
    await signer('authorize', '2');
    expect(status, screen).toBe(1);
    rmSync(recordFile(2), { recursive: true });
    before = history();
  },
);

When('the owner opens the candidate in the signer again, an hour later', async () => {
  clock += 3600;
  await signer('authorize', '2');
});

Then(
  'the exchange folder holds the very record the history kept, with no new question asked',
  () => {
    expect(status, screen).toBe(0);
    expect(asked).toBe(0);
    expect(history()).toBe(before);
    const kept = JSON.parse(before.trimEnd().split('\n').at(-1) as string);
    expect(readFileSync(recordFile(2), 'utf8')).toBe(kept.record);
    accept(2);
    expect(tipOf(records).hash).toBe(kept.H);
  },
);

Given('block 2 was accepted, and the signer saw the candidate that follows it', async () => {
  accept(2);
  putCandidate(accepted, ADOPTED);
  await signer('authorize', 'no');
});

When('the owner voids block 2 in the signer', async () => {
  before = history();
  await signer('void', 'void 2');
});

Then(
  'the record is gone from the exchange folder and from the history, which keeps its hash',
  () => {
    expect(status, screen).toBe(0);
    const { record, H } = JSON.parse(before.trimEnd().split('\n').at(-1) as string);
    const { sig } = JSON.parse(record);
    expect(existsSync(recordFile(2))).toBe(false);
    expect(history()).not.toContain(sig);
    expect(history()).toContain(`"H":"${H}","height":2,"status":"voided"`);
  },
);

async function authorizeBlock2(): Promise<void> {
  await signer('authorize', '2');
  accept(2);
  expect(tipOf(records).header.height).toBe(2);
}
Then('another block 2 can be authorized', authorizeBlock2);

Then('the signer refuses, and its history is unchanged', () => {
  expect(status).toBe(1);
  expect(asked).toBe(0);
  expect(history()).toBe(before);
});

// features/publication/signer-recovery.feature (R-PUB-03)

const statement = 'no surviving authorization above 1';
let survivor = '';

Given("the signer's history is lost", () => {
  // What the owner's journal would still hold.
  if (existsSync(recordFile(2))) {
    survivor = join(dir, 'survivor.json');
    renameSync(recordFile(2), survivor);
  }
  rmSync(join(home, 'history.log'));
});

Then('the signer refuses and names the recovery, and no record is written', () => {
  expect(status).toBe(1);
  expect(asked).toBe(0);
  expect(screen).toContain('vpw-sign recover');
  expect(existsSync(recordFile(2))).toBe(false);
});

/** Recovers, typing the ledger's height, the start of a hash, and the decision. */
const recovers = (hash: string, decision: string, ...options: string[]) =>
  signer(['recover', ...options], '1', hash.slice(0, 12), decision);

When(
  "the owner recovers the signer from the ledger's newest block and states that no record survives",
  () => recovers(tipOf(records).hash, statement),
);

When('the owner recovers the signer with the record of block 2 and completes it', () =>
  recovers(tipOf(records).hash, 'complete 2', '--pending', survivor),
);

When("the owner recovers the signer with another block's hash", () =>
  recovers(tipOf(records.slice(0, 1)).hash, statement),
);

Then('the statement is kept with the block it was made for', () => {
  expect(status, screen).toBe(0);
  const kept = JSON.parse(readFileSync(join(home, 'recovery.log'), 'utf8'));
  expect(kept).toMatchObject({
    attestation: statement,
    tip: { height: 1, H: tipOf(records).hash },
  });
});

Then('block 2 can be authorized', authorizeBlock2);

Then('the exchange folder holds that same record, and it verifies as block 2', () => {
  expect(status, screen).toBe(0);
  expect(readFileSync(recordFile(2))).toEqual(readFileSync(survivor));
  accept(2);
  expect(tipOf(records).header.height).toBe(2);
});

Then('the recovery stops, and the signer still has no history', () => {
  expect(status).toBe(1);
  expect(asked).toBe(2);
  expect(existsSync(join(home, 'history.log'))).toBe(false);
});
