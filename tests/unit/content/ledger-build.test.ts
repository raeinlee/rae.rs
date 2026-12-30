// A production build given the ledger's records (whitepaper §4.3, §4.4.8, R-PUB-01, ADR-0145). The
// TypeScript verifier judges what it would serve. The sample site and TEST key only.

import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { jcs } from '../../../src/lib/chain/jcs.ts';
import { parseRecord } from '../../../src/lib/chain/record.ts';
import { verifyChain, verifyWebsite } from '../../../src/lib/chain/verify.ts';
import { buildContent } from '../../../src/lib/content/build.ts';
import {
  buildChain,
  CHAIN_ROOT,
  publish,
  TEST_PUBLIC_KEY,
} from '../../../src/lib/content/chain.ts';
import { DOCUMENTS_ROOT } from '../../../src/lib/content/collections.ts';
import { loadLedger } from '../../../src/lib/content/ledger.ts';
import { loadPostProof } from '../../../src/lib/content/post-proof.ts';
import {
  ADOPTED,
  contentRootOf,
  someState,
  testRecords,
  testSign,
  testStore,
} from '../../fixtures/publication.ts';

const root = contentRootOf(testStore().store);
const POST = 'sample-low-tide';

function project(records: Uint8Array[]) {
  const cwd = mkdtempSync(join(tmpdir(), 'ledger-build-'));
  cpSync('tests/fixtures/sample-site', join(cwd, 'store'), { recursive: true });
  mkdirSync(join(cwd, 'ledger'));
  for (const [height, record] of records.entries()) {
    writeFileSync(join(cwd, 'ledger', `${height}.json`), record);
  }
  const env = { SITE_ENV: 'production', CONTENT_ROOT: 'store', LEDGER_ROOT: join(cwd, 'ledger') };
  buildContent(env, cwd);
  return { cwd, env };
}

describe('a production build with the ledger', () => {
  const before = testRecords([someState()]);
  const prev = createHash('sha256')
    .update(jcs(parseRecord(before[1] as Uint8Array).header))
    .digest('hex');
  const records = [...before, testSign({ height: 2, prev, root, code: ADOPTED })];

  it('serves a chain and a website the verifier accepts', () => {
    const { cwd, env } = project(records);
    buildChain(env, cwd);
    const dist = mkdtempSync(join(tmpdir(), 'dist-'));
    publish(dist, cwd);
    const read = (path: string) => new Uint8Array(readFileSync(join(dist, path)));
    const chain = verifyChain([0, 1, 2].map((height) => read(`chain/${height}.json`)));
    if (!chain.valid) throw new Error(chain.reason);
    const { documents } = JSON.parse(readFileSync(join(dist, 'manifest.json'), 'utf8'));
    const served = new Map(documents.map(({ path }: { path: string }) => [path, read(path)]));
    expect(verifyWebsite(chain.value, read('manifest.json'), served as never).valid).toBe(true);
  });

  it('shows the chain on its pages, and labels one under the TEST key', () => {
    const { cwd, env } = project(records);
    buildChain(env, cwd);
    expect(loadLedger('{height}', env, cwd)).toMatchObject({
      test: true,
      blocks: [{ height: 2 }, { height: 1 }],
    });
    expect(loadPostProof(POST, env, cwd).snapshot).toMatchObject({ test: true, height: 2, root });
    const fixture = JSON.parse(readFileSync('tests/fixtures/chain/test-key.json', 'utf8'));
    expect(TEST_PUBLIC_KEY).toBe(fixture.publicKey);
    // Another key: the same files with the TEST key replaced. The build verifies nothing (R-CRY-06).
    const file = join(cwd, CHAIN_ROOT, 'chain.json');
    writeFileSync(file, readFileSync(file, 'utf8').replaceAll(TEST_PUBLIC_KEY, 'ab'.repeat(32)));
    expect(loadLedger('{height}', env, cwd)?.test).toBe(false);
    expect(loadPostProof(POST, env, cwd).snapshot?.test).toBe(false);
  });

  it('stops when the tip commits to other documents', () => {
    const { cwd, env } = project(records);
    writeFileSync(join(cwd, DOCUMENTS_ROOT, 'site.json'), '{}');
    expect(() => buildChain(env, cwd)).toThrow(/block 2 .*other documents/);
  });

  it('stops when the ledger holds only genesis, or nothing', () => {
    const only = project(testRecords([]));
    expect(() => buildChain(only.env, only.cwd)).toThrow(/no content/);
    rmSync(join(only.cwd, 'ledger/0.json'));
    expect(() => buildChain(only.env, only.cwd)).toThrow(/no content/);
  });
});
