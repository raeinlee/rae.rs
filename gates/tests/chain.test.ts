import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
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

const ROOT = join(import.meta.dirname, '..', '..');
const KEY = JSON.parse(readFileSync(join(ROOT, 'tests/fixtures/chain/test-key.json'), 'utf8')) as {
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

/** A repository whose dist/ is SITE with some files changed, or left out when undefined. */
function project(changes: Files = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'g-chain-'));
  for (const [path, content] of Object.entries({ ...SITE, ...changes })) {
    if (content === undefined) continue;
    mkdirSync(dirname(join(root, 'dist', path)), { recursive: true });
    writeFileSync(join(root, 'dist', path), content);
  }
  return root;
}

function run(root: string) {
  const out: string[] = [];
  const resultFile = join(root, 'result.json');
  const code = chainGate({ root, resultFile, write: (t) => out.push(t) });
  return { code, out: out.join(''), result: JSON.parse(readFileSync(resultFile, 'utf8')) };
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
    const { code, out, result } = run(project());
    expect(result.problems).toEqual([]);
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
    const { result } = run(project({ 'posts/two.md': '# Two\n' }));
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

  it('fails when dist/ is missing', () => {
    const { code, result } = run(mkdtempSync(join(tmpdir(), 'g-chain-none-')));
    expect(code).toBe(1);
    expect(result.problems).toEqual(['dist/ is missing: run pnpm build first.']);
  });
});

// G-CHAIN started the way its manifest starts it: directly by Node, in the repository root.
describe('chain.ts on the command line', () => {
  const cli = (cwd: string, resultFile: string) =>
    spawnSync(process.execPath, [join(ROOT, 'gates/scripts/chain.ts')], {
      cwd,
      env: { ...process.env, GATE_RESULT: resultFile },
      encoding: 'utf8',
    });

  it('passes a good site without a result file, and fails a bad one with it', () => {
    const good = project();
    expect(cli(good, '').status).toBe(0);
    expect(existsSync(join(good, 'result.json'))).toBe(false);
    const bad = project({ 'manifest.json': undefined });
    const out = cli(bad, join(bad, 'result.json'));
    expect(out.status).toBe(1);
    expect(out.stdout).toContain('chain: FAIL.');
    expect(existsSync(join(bad, 'result.json'))).toBe(true);
  });
});
