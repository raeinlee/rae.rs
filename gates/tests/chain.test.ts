import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Header } from '../../src/lib/chain/header.ts';
import { jcsBytes } from '../../src/lib/chain/jcs.ts';
import { blockHash, genesisFields, mine } from '../../src/lib/chain/mine.ts';
import { mirrorFiles } from '../../src/lib/chain/mirrors.ts';
import { recordBytes } from '../../src/lib/chain/record.ts';
import { signBlockHash } from '../../src/lib/chain/signature.ts';
import { bytesToHex, hexToBytes } from '../../src/lib/crypto/hex.ts';
import { buildManifest, manifestBytes } from '../../src/lib/snapshot/manifest.ts';
import { chainGate } from '../scripts/chain.ts';
import { pythonIn, VERIFIER } from '../scripts/python-env.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const TEST_KEY = 'tests/fixtures/chain/test-key.json';
const KEY = JSON.parse(readFileSync(join(ROOT, TEST_KEY), 'utf8')) as {
  seed: string;
  publicKey: string;
};
const utf8 = (text: string) => new TextEncoder().encode(text);

const seal = (header: Header) =>
  recordBytes(header, signBlockHash(blockHash(header), hexToBytes(KEY.seed)));
const DOCUMENTS = [
  { path: 'posts/one.md', bytes: utf8('# One\n') },
  { path: 'site.json', bytes: utf8('{}') },
];
const MANIFEST = buildManifest(1, DOCUMENTS);
const GENESIS = mine(genesisFields({ time: 1, msg: 'TEST', key: KEY.publicKey }));
const TIP = mine({
  v: 1,
  height: 1,
  prev: bytesToHex(blockHash(GENESIS)),
  time: 2,
  root: MANIFEST.root,
  code: '0'.repeat(40),
});
const RECORDS = [GENESIS, TIP].map(seal) as [Uint8Array, Uint8Array];

type Files = Record<string, Uint8Array | string | undefined>;

/** A built site that verifies: a page, two documents, their manifest and the chain's files. */
const SITE: Files = {
  'index.html': '<!doctype html>',
  'chain/index.html': '<!doctype html>',
  ...Object.fromEntries(DOCUMENTS.map(({ path, bytes }) => [path, bytes])),
  ...Object.fromEntries(mirrorFiles(RECORDS, 2)),
  'manifest.json': manifestBytes(MANIFEST),
};

/** A repository with the TEST key, whose dist/ is SITE with some files changed, or left out when undefined. */
function project(changes: Files = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'g-chain-'));
  for (const [path, content] of Object.entries({ ...SITE, ...changes })) {
    if (content === undefined) continue;
    mkdirSync(dirname(join(root, 'dist', path)), { recursive: true });
    writeFileSync(join(root, 'dist', path), content);
  }
  mkdirSync(dirname(join(root, TEST_KEY)), { recursive: true });
  writeFileSync(join(root, TEST_KEY), JSON.stringify(KEY));
  return root;
}

/** What the reference verifier answers: its exit code and what it prints. */
type Reply = { status: number | null; stdout: string; stderr?: string };
const TIP_HASH = bytesToHex(blockHash(TIP));
const FACTS = {
  genesis: bytesToHex(blockHash(GENESIS)),
  key: KEY.publicKey,
  tip: { height: 1, hash: TIP_HASH },
  documents: 2,
};
const reply = (status: number, answer: object): Reply => ({
  status,
  stdout: `${JSON.stringify(answer)}\n`,
});
const ACCEPTS = reply(0, { result: 'valid', checked: 'website', ...FACTS, notes: [] });
const REFUSES = reply(3, {
  result: 'invalid',
  step: 'record.4',
  reason: 'bad-signature',
  detail: 'R',
  height: 1,
});

function run(root: string, answer: Reply = REFUSES, testKey?: string) {
  const out: string[] = [];
  const calls: string[][] = [];
  const resultFile = join(root, 'result.json');
  const code = chainGate({
    root,
    resultFile,
    write: (t) => out.push(t),
    ...(testKey === undefined ? {} : { testKey }),
    reference: (args) => {
      calls.push(args);
      return { stderr: '', ...answer };
    },
  });
  const result = JSON.parse(readFileSync(resultFile, 'utf8'));
  return { code, calls, out: out.join(''), result };
}

/** The same bytes with the last hex digit of the signature changed. */
function otherSignature(record: Uint8Array): Uint8Array {
  const bytes = Uint8Array.from(record);
  const at = bytes.length - 3;
  bytes[at] = bytes[at] === 48 ? 49 : 48;
  return bytes;
}

describe('chainGate', () => {
  it('passes a built site whose chain, manifest and documents verify', () => {
    const { code, calls, out, result } = run(project(), ACCEPTS);
    expect(result.problems).toEqual([]);
    expect(calls).toEqual([['website', 'dist', '--json']]);
    expect(out).toContain('The reference verifier accepts the site.');
    expect(code).toBe(0);
    expect(out).toContain('chain: PASS. 2 blocks, 2 documents under the tip, 0 problems.');
    expect(result.metrics).toEqual({ blocks: 2, documents: 2, problems: 0 });
  });

  it('fails one changed byte in a record, naming the block and the step', () => {
    const files = Object.fromEntries(mirrorFiles([RECORDS[0], otherSignature(RECORDS[1])], 2));
    const { code, out, result } = run(project(files));
    expect(code).toBe(1);
    expect(out).toContain('chain: FAIL.');
    expect(result.problems).toEqual([
      "The chain fails at block 1, step signature: the signature is not the key's over this block.",
    ]);
  });

  it('fails one changed byte in a document, naming the document', () => {
    const { result } = run(project({ 'posts/one.md': '# one\n' }));
    expect(result.problems).toEqual([
      'The website fails at step document: posts/one.md is not the document the chain commits to.',
    ]);
  });

  it('fails a document the manifest does not list, so no block commits to it', () => {
    const { result } = run(project({ 'posts/two.md': '# Two\n' }), ACCEPTS);
    expect(result.problems).toEqual([
      'dist/posts/two.md is served, but the tip does not commit it.',
    ]);
  });

  it('fails a missing chain, a gap in it, or a missing manifest', () => {
    const none = run(project({ 'chain/0.json': undefined, 'chain/1.json': undefined }));
    expect(none.result.problems).toContain(
      'The chain fails at block 0, step genesis: the chain has no genesis block.',
    );
    const gap = run(project({ 'chain/1.json': undefined, 'chain/2.json': RECORDS[1] }));
    expect(gap.result.problems).toContain(
      'dist/chain/ must hold the records 0.json to 1.json, not 0.json, 2.json.',
    );
    const { result } = run(project({ 'manifest.json': undefined }));
    expect(result.problems).toEqual(['dist/manifest.json is missing.']);
  });

  it('fails when /chain.json is missing, unreadable or lists other records than /chain/<h>.json', () => {
    expect(run(project({ 'chain.json': undefined })).result.problems).toEqual([
      'dist/chain.json is missing.',
    ]);
    expect(run(project({ 'chain.json': '{' })).result.problems).toEqual([
      'dist/chain.json is not the list of blocks §4.4.8 describes: is not valid JSON.',
    ]);
    const list = (blocks: unknown) => ({ 'chain.json': jcsBytes({ v: 1, asOf: 2, blocks }) });
    for (const blocks of ['none', ['none']]) {
      expect(run(project(list(blocks))).result.problems[0]).toMatch(
        /^dist\/chain\.json is not the list of blocks §4\.4\.8 describes: .* must be /,
      );
    }
    const other = 'dist/chain.json does not list exactly the records in dist/chain/.';
    const record = (bytes: Uint8Array) => JSON.parse(new TextDecoder().decode(bytes));
    const block = (bytes: Uint8Array) => ({ record: record(bytes), ots: { status: 'none' } });
    const short = list([block(RECORDS[0])]);
    const changed = list([block(RECORDS[0]), block(otherSignature(RECORDS[1]))]);
    for (const files of [short, changed]) {
      expect(run(project(files)).result.problems).toEqual([other]);
    }
  });

  // R-CRY-18: a mistake the site and its own verifier share shows only in the other implementation.
  it('fails a site only the reference verifier refuses, naming its step', () => {
    const { code, result } = run(project(), REFUSES);
    expect(code).toBe(1);
    expect(result.problems).toEqual([
      'The two verifiers disagree. The TypeScript verifier accepts the site. The reference verifier refuses the site at block 1, step record.4: bad-signature (R).',
    ]);
    const bare = reply(3, { result: 'invalid', step: 'website.4', reason: 'root', detail: '' });
    expect(run(project(), bare).result.problems[0]).toMatch(
      /refuses the site at step website\.4: root\.$/,
    );
  });

  it('fails a site only the TypeScript verifier refuses, beside the reason', () => {
    const { result } = run(project({ 'posts/one.md': '# one\n' }), ACCEPTS);
    expect(result.problems).toEqual([
      'The website fails at step document: posts/one.md is not the document the chain commits to.',
      'The two verifiers disagree. The TypeScript verifier refuses the site. The reference verifier accepts the site.',
    ]);
  });

  it('fails when both accept the site but read another tip or number of documents', () => {
    for (const other of [{ tip: { height: 1, hash: FACTS.genesis } }, { documents: 3 }]) {
      const answer = reply(0, { result: 'valid', ...FACTS, ...other });
      const { code, result } = run(project(), answer);
      expect(code).toBe(1);
      expect(result.problems).toHaveLength(1);
      expect(result.problems[0]).toMatch(
        /^The two verifiers accept the site but read it differently: /,
      );
    }
  });

  it.each<[string, Reply, string]>([
    ['is not installed', { status: null, stdout: '' }, 'it could not start'],
    [
      'could not check',
      reply(2, { result: 'unchecked', detail: 'libsodium is too old' }),
      'libsodium is too old',
    ],
    [
      'crashed',
      { status: 1, stdout: '', stderr: 'Traceback\nImportError: nacl\n' },
      'ImportError: nacl',
    ],
    ['was killed', { status: 137, stdout: '' }, 'exit code 137'],
    ['passed without an answer', { status: 0, stdout: '{}' }, 'exit code 0 without a verdict'],
  ])('fails when the reference verifier %s: that is never a pass or a skip', (_, answer, why) => {
    const { code, result } = run(project(), answer);
    expect(code).toBe(1);
    expect(result.problems).toEqual([`The reference verifier gave no verdict: ${why}.`]);
  });

  it('checks the pin once there is one, but not on a TEST chain, which is never the pinned one', () => {
    const pin = { genesis: '0'.repeat(64), key: FACTS.key };
    const withPin = (root: string, content: string) => {
      writeFileSync(join(root, 'chain.pin.json'), content);
      return root;
    };
    const test = run(withPin(project(), JSON.stringify(pin)), ACCEPTS);
    expect(test.result.problems).toEqual([]);
    expect(test.calls).toEqual([['website', 'dist', '--json']]);

    // The same chain, when the TEST key is said to be another one: the pin applies to it.
    const real = (content: object | string, answer?: Reply) =>
      run(
        withPin(project(), typeof content === 'string' ? content : JSON.stringify(content)),
        answer,
        '0'.repeat(64),
      );
    const own = real({ genesis: FACTS.genesis, key: FACTS.key }, ACCEPTS);
    expect(own.result.problems).toEqual([]);
    expect(own.calls).toEqual([['website', 'dist', '--json', '--pin', 'chain.pin.json']]);
    expect(real(pin).result.problems).toEqual([
      'The chain fails at block 0, step pin: genesis or its key is not the pinned one.',
    ]);
    expect(real('{').result.problems[0]).toMatch(/chain\.pin\.json could not be read/);
  });

  it.each<[string, string | undefined]>([
    ['is missing', undefined],
    ['is not JSON', '{'],
    ['holds no object', 'null'],
    ['names no public key', JSON.stringify({ seed: KEY.seed })],
    ['names a public key that is not 64 hex digits', JSON.stringify({ publicKey: 'abc' })],
  ])(
    'fails when the TEST key file %s, pin or no pin: it is never "not a TEST chain"',
    (_, text) => {
      const root = project();
      if (text === undefined) rmSync(join(root, TEST_KEY));
      else writeFileSync(join(root, TEST_KEY), text);
      for (const pinned of [false, true]) {
        const pin = { genesis: FACTS.genesis, key: FACTS.key };
        if (pinned) writeFileSync(join(root, 'chain.pin.json'), JSON.stringify(pin));
        const { code, result } = run(root, ACCEPTS);
        expect(code).toBe(1);
        expect(result.problems).toHaveLength(1);
        expect(result.problems[0]).toContain(
          `${TEST_KEY} does not hold the TEST key's "publicKey"`,
        );
      }
    },
  );

  it('fails when dist/ is missing', () => {
    const { code, result } = run(mkdtempSync(join(tmpdir(), 'g-chain-none-')));
    expect(code).toBe(1);
    expect(result.problems).toEqual(['dist/ is missing: run pnpm build first.']);
  });
});

// G-CHAIN started the way its manifest starts it: directly by Node, in the repository root.
describe('chain.ts on the command line', () => {
  /** Adds a reference verifier that accepts the site, when it is started as the real one is. */
  function withReference(root: string): string {
    mkdirSync(join(root, VERIFIER), { recursive: true });
    for (const name of ['requirements.txt', 'requirements-dev.txt'])
      writeFileSync(join(root, VERIFIER, name), 'TEST==1\n');
    const python = pythonIn(root);
    mkdirSync(dirname(python), { recursive: true });
    const wanted = `-I -B ${VERIFIER}/verify.py website dist --json`;
    writeFileSync(python, `#!/bin/sh\n[ "$*" = "${wanted}" ] && echo '${ACCEPTS.stdout.trim()}'\n`);
    chmodSync(python, 0o755);
    return root;
  }

  const cli = (cwd: string, resultFile: string) =>
    spawnSync(process.execPath, [join(ROOT, 'gates/scripts/chain.ts')], {
      cwd,
      env: { ...process.env, GATE_RESULT: resultFile },
      encoding: 'utf8',
    });

  it('passes a good site without a result file, and fails a bad one with it', () => {
    const good = withReference(project());
    expect(cli(good, '').stdout).toContain('chain: PASS.');
    expect(cli(good, '').status).toBe(0);
    expect(existsSync(join(good, 'result.json'))).toBe(false);
    const bad = withReference(project({ 'manifest.json': undefined }));
    const out = cli(bad, join(bad, 'result.json'));
    expect(out.status).toBe(1);
    expect(out.stdout).toContain('chain: FAIL.');
    expect(existsSync(join(bad, 'result.json'))).toBe(true);
  });

  it('fails a good site when the reference verifier was never installed', () => {
    const root = withReference(project());
    writeFileSync(join(root, VERIFIER, 'requirements.txt'), 'another==1\n');
    const out = cli(root, '');
    expect(out.status).toBe(1);
    expect(out.stdout).toContain('The reference verifier gave no verdict: it could not start.');
  });
});
