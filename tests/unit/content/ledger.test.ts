// What /chain/ and /key/ show (whitepaper §4.4.4, §4.4.6, R-CRY-03, R-CRY-10, ADR-0139), read from the
// chain the build wrote. Expected hashes are worked out here from the record files' bytes.

import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mirrorFiles } from '../../../src/lib/chain/mirrors.ts';
import { buildContent } from '../../../src/lib/content/build.ts';
import { buildChain, CHAIN_ROOT } from '../../../src/lib/content/chain.ts';
import { MOCK_TREE } from '../../../src/lib/content/collections.ts';
import { fillIn, loadLedger, shownChain } from '../../../src/lib/content/ledger.ts';
import { GENESIS, hashOf, ONE, seal, TEST_KEY, TWO } from '../chain/test-chain.ts';

const SAMPLE_SITE = 'tests/fixtures/sample-site';
const LABEL = 'TEST {height}: {hash}';
const chainFile = (headers: Parameters<typeof seal>[0][]) =>
  mirrorFiles(headers.map(seal), 200).get('chain.json') as Uint8Array;

describe('fillIn', () => {
  it('puts each value where its placeholder is, as often as it appears', () => {
    expect(fillIn('{height} and {hash}, {height}', { height: 7, hash: 'ab' })).toBe('7 and ab, 7');
  });

  it('leaves other braces alone, and takes a value literally', () => {
    expect(fillIn('{other} {hash}', { hash: '$&' })).toBe('{other} $&');
  });
});

describe('shownChain', () => {
  const chain = shownChain(chainFile([GENESIS, ONE, TWO]), LABEL);

  it('lists the blocks newest first, genesis apart', () => {
    expect(chain.blocks.map(({ height, hash }) => [height, hash])).toEqual([
      [2, hashOf(TWO)],
      [1, hashOf(ONE)],
    ]);
    expect(chain.genesis).toMatchObject({ height: 0, hash: hashOf(GENESIS) });
  });

  it("gives each block's time in UTC and its code", () => {
    expect(chain.blocks[0]).toMatchObject({ time: '1970-01-01T00:03:20Z', code: '12'.repeat(20) });
  });

  it("labels each fingerprint with its block's height and the hash's first 16 characters", () => {
    for (const block of [...chain.blocks, chain.genesis]) {
      const label = `TEST ${block.height}: ${block.hash.slice(0, 16)}`;
      expect(block.fingerprint).toContain(`aria-label="${label}"`);
    }
  });

  it("gives genesis's message and key, and the SHA-256 of the key's bytes", () => {
    expect(chain.genesis).toMatchObject({ message: 'TEST chain', key: TEST_KEY });
    expect(chain.genesis.keyHash).toBe(
      createHash('sha256').update(Buffer.from(TEST_KEY, 'hex')).digest('hex'),
    );
  });

  it('shows a chain that holds only its genesis', () => {
    expect(shownChain(chainFile([GENESIS]), LABEL).blocks).toEqual([]);
  });
});

describe('loadLedger', () => {
  const project = (env: Record<string, string>) => {
    const cwd = mkdtempSync(join(tmpdir(), 'ledger-'));
    for (const path of [MOCK_TREE, SAMPLE_SITE, 'tests/fixtures/chain']) {
      cpSync(path, join(cwd, path), { recursive: true });
    }
    buildContent(env, cwd, { has: () => false } as never);
    buildChain(env, cwd);
    return cwd;
  };

  it("shows a preview build's chain, marked as a TEST chain", () => {
    const cwd = project({});
    const record = readFileSync(join(cwd, CHAIN_ROOT, 'chain/1.json'), 'utf8');
    const header = record.slice('{"header":'.length, record.lastIndexOf(',"sig":'));
    const ledger = loadLedger(LABEL, {}, cwd);
    expect(ledger?.test).toBe(true);
    expect(ledger?.blocks.map(({ hash }) => hash)).toEqual([
      createHash('sha256').update(header).digest('hex'),
    ]);
  });

  it.each(['production', 'private'])('has nothing to show in a %s build, before M5', (mode) => {
    const env = { SITE_ENV: mode, CONTENT_ROOT: SAMPLE_SITE };
    expect(loadLedger(LABEL, env, project(env))).toBeUndefined();
  });

  it('never shows a chain an earlier preview build left behind', () => {
    const cwd = project({});
    expect(loadLedger(LABEL, { SITE_ENV: 'production' }, cwd)).toBeUndefined();
  });
});
