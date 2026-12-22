// Steps for features/verification/protocol.feature (R-CRY-01, 02, 04, 05, 06). They open no page:
// the chain reaches the site in M4. What a scenario expects is worked out here with node:crypto
// and the records' own text, so the site's hashing and mining are checked, not repeated.

import { createHash, createPublicKey, verify } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { type Result, verifyChain, verifyWebsite } from '../../../src/lib/chain/verify.ts';
import type { Manifest } from '../../../src/lib/snapshot/manifest.ts';
import { projectSource } from '../../../src/lib/snapshot/project.ts';
import { cases, generate, TEST_KEY } from '../../fixtures/chain/generate.ts';
import {
  FOREIGN_GENESIS,
  GENESIS,
  hashOf,
  ONE,
  OTHER_GENESIS,
  seal,
  TWO,
  TWO_EARLIER,
  TWO_ELSEWHERE,
} from '../../unit/chain/test-chain.ts';
import { Given, Then, When } from './fixtures.ts';

const MOCK_POSTS = 'src/content/_mock/posts';
const utf8 = (text: string) => new TextEncoder().encode(text);
const textOf = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');

// R-CRY-01: documents

let sources: { path: string; bytes: Uint8Array }[] = [];
let documents: Uint8Array[][] = [];

Given('the mock posts', () => {
  sources = readdirSync(MOCK_POSTS)
    .filter((name) => name.endsWith('.md'))
    .map((name) => ({ path: `posts/${name}`, bytes: readFileSync(join(MOCK_POSTS, name)) }));
  expect(sources.length).toBeGreaterThan(0);
});

When("each post's document is produced twice", () => {
  documents = [1, 2].map(() => sources.map(({ path, bytes }) => projectSource(path, bytes).bytes));
});

Then('both times give the same bytes', () => {
  const [first = [], second = []] = documents.map((all) => all.map(sha256));
  expect(first).toHaveLength(sources.length);
  expect(second).toEqual(first);
});

/** What follows the front matter, without the blank lines around it. */
const markdownOf = (text: string) =>
  text.slice(text.indexOf('\n---\n', 3) + 5).replace(/^\n+|\n+$/g, '');

Then("each document holds the post's Markdown as it was written", () => {
  for (const [i, { path, bytes }] of sources.entries()) {
    const written = markdownOf(textOf(bytes));
    expect(written, path).not.toBe('');
    expect(markdownOf(textOf(documents[0]?.[i] ?? utf8(''))), path).toBe(written);
  }
});

// The fixture chain: a genesis and one block per state of tests/fixtures/chain/cases.json

let records: Uint8Array[] = [];
let manifest: Uint8Array = utf8('');
let served = new Map<string, Uint8Array>();
let website: Result<Manifest>[] = [];

function valid<T>(result: Result<T>): T {
  if (!result.valid) throw new Error(`${result.step}: ${result.reason}`);
  return result.value;
}

Given('a TEST chain and the documents it commits to', () => {
  const files = generate();
  const tip = cases.states.length;
  records = Array.from({ length: tip + 1 }, (_, h) => files.get(`blocks/${h}.json`) ?? utf8(''));
  manifest = files.get(`manifests/${tip}.json`) ?? utf8('');
  served = new Map(cases.states.at(-1)?.documents.map((d) => [d.path, utf8(d.text)]));
  expect(served.size).toBeGreaterThan(1);
});

Then('the hash listed for each document is the SHA-256 of its bytes, in lowercase hex', () => {
  const listed = (JSON.parse(textOf(manifest)) as Manifest).documents;
  expect(new Map(listed.map(({ path, hash }) => [path, hash]))).toEqual(
    new Map([...served].map(([path, bytes]) => [path, sha256(bytes)])),
  );
});

Then('the website those documents make is valid', () => {
  valid(verifyWebsite(valid(verifyChain(records)), manifest, served));
});

When('one byte of any document changes', () => {
  const chain = valid(verifyChain(records));
  website = [...served].map(([path, bytes]) => {
    const changed = bytes.length === 0 ? utf8('x') : bytes.map((b, i) => (i === 0 ? b ^ 1 : b));
    return verifyWebsite(chain, manifest, new Map(served).set(path, changed));
  });
});

Then('the website is refused, naming that document', () => {
  expect(website).toHaveLength(served.size);
  for (const [i, path] of [...served.keys()].entries()) {
    expect(website[i]).toMatchObject({ valid: false, step: 'document' });
    expect(website[i]).toHaveProperty('reason', expect.stringContaining(path));
  }
});

// R-CRY-04: proof of work

/** A record is `{"header":<header>,"sig":"<128 hex>"}`, and the block hash covers <header>. */
function parts(record: Uint8Array): { header: string; nonce: number; sig: string } {
  const match = /^\{"header":(\{.*"nonce":(\d+).*\}),"sig":"([0-9a-f]{128})"\}$/s.exec(
    textOf(record),
  );
  if (!match) throw new Error('The record does not have the form of §4.4.2.');
  return { header: match[1] as string, nonce: Number(match[2]), sig: match[3] as string };
}

/** 16 zero bits are 4 zero hex digits. */
const hasWork = (header: string) => sha256(header).startsWith('0000');

Then("every block's hash starts with 16 zero bits", () => {
  expect(records.filter((record) => !hasWork(parts(record).header))).toEqual([]);
});

Then('no lower nonce would have given any of those blocks such a hash', () => {
  for (const record of records) {
    const { header, nonce } = parts(record);
    const [before, after] = header.split(`"nonce":${nonce}`);
    for (let lower = 0; lower < nonce; lower++) {
      if (hasWork(`${before}"nonce":${lower}${after}`)) throw new Error(`${lower} comes first.`);
    }
  }
});

Then("each block's signature is over its mined hash", () => {
  const key = createPublicKey({
    key: {
      kty: 'OKP',
      crv: 'Ed25519',
      x: Buffer.from(TEST_KEY.publicKey, 'hex').toString('base64url'),
    },
    format: 'jwk',
  });
  for (const record of records) {
    const { header, sig } = parts(record);
    const message = Buffer.concat([utf8('vpw-block-v1\n'), Buffer.from(sha256(header), 'hex')]);
    expect(verify(null, message, key, Buffer.from(sig, 'hex'))).toBe(true);
  }
});

// R-CRY-05 and R-CRY-06: the three-block TEST chain

const PIN = { genesis: hashOf(GENESIS), key: GENESIS.key };
let chain: Uint8Array[] = [];

Given('a TEST chain that holds only its genesis block', () => {
  chain = [seal(GENESIS)];
});

Then('the chain is valid, and its identity is the genesis hash and public key', () => {
  const { genesis, key, blocks } = valid(verifyChain(chain));
  expect(blocks).toHaveLength(1);
  expect({ genesis, key }).toEqual({
    genesis: sha256(parts(chain[0] ?? utf8('')).header),
    key: GENESIS.key,
  });
});

Then(
  'the genesis block holds a message and a public key, but no content and no software version',
  () => {
    const header = JSON.parse(parts(chain[0] ?? utf8('')).header) as object;
    expect(header).toMatchObject({ height: 0, msg: GENESIS.msg, key: GENESIS.key });
    expect(header).not.toHaveProperty('root');
    expect(header).not.toHaveProperty('code');
  },
);

Then('no website can be deployed from it, because it commits no content', () => {
  const refused = verifyWebsite(valid(verifyChain(chain)), utf8('{}'), new Map());
  expect(refused).toMatchObject({ valid: false, step: 'no-content' });
});

Then('the block after it is the first that commits to content', () => {
  const { blocks } = valid(verifyChain([...chain, seal(ONE)]));
  expect(blocks[1]?.header).toMatchObject({
    height: 1,
    root: expect.stringMatching(/^[0-9a-f]{64}$/),
    code: expect.stringMatching(/^[0-9a-f]{40}$/),
  });
});

Given('a TEST chain of three blocks', () => {
  chain = [GENESIS, ONE, TWO].map(seal);
});

Then('the chain is valid under its pinned identity', () => {
  expect(valid(verifyChain(chain, PIN)).blocks).toHaveLength(3);
});

const [genesis, one, two] = [GENESIS, ONE, TWO].map(seal) as [Uint8Array, Uint8Array, Uint8Array];

When("block 1's record gains a space", () => {
  chain = [genesis, utf8(`${textOf(one)} `), two];
});

When('block 1 is left out', () => {
  chain = [genesis, two];
});

When('block 1 has a nonce that gives no proof of work', () => {
  chain = [genesis, seal({ ...ONE, nonce: ONE.nonce + 1 }), two];
});

When('block 1 carries the signature of block 2', () => {
  chain = [genesis, utf8(textOf(one).replace(parts(one).sig, parts(two).sig)), two];
});

When('genesis names a key that did not sign it', () => {
  chain = [seal(FOREIGN_GENESIS), one, two];
});

When('block 2 follows a different block 1', () => {
  chain = [genesis, one, seal(TWO_ELSEWHERE)];
});

When('block 2 is dated before block 1', () => {
  chain = [genesis, one, seal(TWO_EARLIER)];
});

When('the chain starts from another genesis than the pin', () => {
  chain = [seal(OTHER_GENESIS)];
});

Then(
  'the chain is refused at the {string} check of block {int}',
  ({ $testInfo: _info }, step: string, height: number) => {
    expect(verifyChain(chain, PIN)).toMatchObject({ valid: false, step, height });
  },
);
