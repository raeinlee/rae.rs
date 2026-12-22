// Generates the protocol fixtures (R-CRY-18) from cases.json and the TEST key: the records of a
// TEST chain and the manifest of each state it commits to. All of it is TEST material.
//
//   node tests/fixtures/chain/generate.ts          writes expected/
//
// The files end in .expected so that no formatter touches their bytes. The genesis record is kept
// as its SHA-256 only: it holds `"key":"<64 hex characters>"`, which the secrets gate reads as an
// API key, though it is the public TEST key. A change to any of them is
// a change to protocol v1, which is frozen: G-KAT compares them with what this generates.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Header } from '../../../src/lib/chain/header.ts';
import { blockHash, genesisFields, mine } from '../../../src/lib/chain/mine.ts';
import { recordBytes } from '../../../src/lib/chain/record.ts';
import { signBlockHash } from '../../../src/lib/chain/signature.ts';
import { sha256Hex } from '../../../src/lib/crypto/hash.ts';
import { bytesToHex, hexToBytes } from '../../../src/lib/crypto/hex.ts';
import { buildManifest, manifestBytes } from '../../../src/lib/snapshot/manifest.ts';

interface Cases {
  genesis: { time: number; msg: string };
  /** One block each, in order, from height 1. */
  states: {
    name: string;
    time: number;
    code: string;
    documents: { path: string; text: string }[];
  }[];
}

const read = (name: string): unknown =>
  JSON.parse(readFileSync(join(import.meta.dirname, name), 'utf8'));

export const EXPECTED = join(import.meta.dirname, 'expected');
export const TEST_KEY = read('test-key.json') as { label: string; seed: string; publicKey: string };
export const cases = read('cases.json') as Cases;

/** Every record and manifest, by name. */
export function generate(): Map<string, Uint8Array> {
  const files = new Map<string, Uint8Array>();
  const seed = hexToBytes(TEST_KEY.seed);
  /** Signs a mined block, keeps its record and returns its hash. */
  const seal = (header: Header): string => {
    const hash = blockHash(header);
    files.set(`blocks/${header.height}.json`, recordBytes(header, signBlockHash(hash, seed)));
    return bytesToHex(hash);
  };
  let prev = seal(mine(genesisFields({ ...cases.genesis, key: TEST_KEY.publicKey })));
  for (const [i, { time, code, documents }] of cases.states.entries()) {
    const height = i + 1;
    const manifest = buildManifest(
      height,
      documents.map(({ path, text }) => ({ path, bytes: new TextEncoder().encode(text) })),
    );
    files.set(`manifests/${height}.json`, manifestBytes(manifest));
    prev = seal(mine({ v: 1, height, prev, time, root: manifest.root, code }));
  }
  return files;
}

/** The files under expected/, as stored. */
export function stored(generated: Map<string, Uint8Array>): Map<string, Uint8Array> {
  return new Map(
    [...generated].map(([name, bytes]) =>
      name === 'blocks/0.json'
        ? [`${name}.sha256`, new TextEncoder().encode(`${sha256Hex(bytes)}\n`)]
        : [`${name}.expected`, bytes],
    ),
  );
}

if (import.meta.main) {
  for (const [name, bytes] of stored(generate())) {
    const file = join(EXPECTED, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, bytes);
  }
}
