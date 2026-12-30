// The protocol fixtures (R-CRY-18, G-KAT): the TypeScript implementation regenerates them byte
// for byte, and its verifier accepts them. The Python implementation gives the same bytes from the
// same cases.json (tests/cross-check/). All of it is TEST material.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { verifyChain, verifyWebsite } from '../../src/lib/chain/verify.ts';
import { sha256Hex } from '../../src/lib/crypto/hash.ts';
import { cases, EXPECTED, generate, stored, TEST_KEY } from '../fixtures/chain/generate.ts';

const generated = generate();
const files = stored(generated);
const onDisk = (name: string) => new Uint8Array(readFileSync(join(EXPECTED, name)));
const names = readdirSync(EXPECTED, { recursive: true, encoding: 'utf8' })
  .filter((name) => /\.(expected|sha256)$/.test(name))
  .map((name) => name.split('\\').join('/'))
  .sort();
/** The stored records. Genesis, stored as its hash, is the generated one that hash matches. */
const records = [
  generated.get('blocks/0.json') as Uint8Array,
  ...cases.states.map((_, i) => onDisk(`blocks/${i + 1}.json.expected`)),
];

describe('the TEST key', () => {
  it('is the public one of §4.4.11, and says so', () => {
    expect(TEST_KEY.seed).toBe(sha256Hex(new TextEncoder().encode('vpw-test-seed-v1')));
    expect(TEST_KEY.label).toMatch(/^TEST KEY/);
  });
});

describe('the protocol fixtures', () => {
  it('are one record per block and one manifest per state', () => {
    expect(names).toHaveLength(13);
    expect([...files.keys()].sort()).toEqual(names);
  });

  it.each(names)('%s regenerates byte for byte', (name) => {
    expect(Buffer.from(files.get(name) ?? []).equals(onDisk(name))).toBe(true);
  });

  it.each(cases.states.map(({ name }, i) => [name, i + 1] as const))(
    'the website verifies with %s',
    (_, height) => {
      const chain = verifyChain(records.slice(0, height + 1));
      if (!chain.valid) throw new Error(chain.reason);
      const documents = cases.states[height - 1]?.documents ?? [];
      const served = new Map(documents.map((d) => [d.path, new TextEncoder().encode(d.text)]));
      const website = verifyWebsite(
        chain.value,
        onDisk(`manifests/${height}.json.expected`),
        served,
      );
      expect(website).toMatchObject({ valid: true, value: { height } });
    },
  );

  it('one changed byte in any record breaks the chain at its height', () => {
    for (const height of records.keys()) {
      const changed = records.map((record, h) =>
        h === height
          ? record.map((byte, i) => (i === record.length - 3 ? byte ^ 1 : byte))
          : record,
      );
      expect(verifyChain(changed)).toMatchObject({ valid: false, height });
    }
  });
});
