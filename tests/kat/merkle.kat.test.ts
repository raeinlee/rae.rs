// Known answers for the snapshot tree (whitepaper §4.4.3, §4.4.11, G-KAT).
//
// The RFC 6962 leaf inputs and roots are the Certificate Transparency reference values:
// https://github.com/transparency-dev/merkle, testonly/constants.go, commit
// 6287513ca898db91fa5e4b151c7a4622714dac2c, Copyright 2019 Google LLC, Apache License 2.0.
// vectors/rfc6962-inclusion.json holds that repository's inclusion proofs, valid and tampered.
// The three documents of §4.4.11 are those of the projection's known answers.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { jcs } from '../../src/lib/chain/jcs.ts';
import { sha256, sha256Hex } from '../../src/lib/crypto/hash.ts';
import { bytesToHex, hexToBytes } from '../../src/lib/crypto/hex.ts';
import { buildManifest, manifestBytes, parseManifest } from '../../src/lib/snapshot/manifest.ts';
import {
  inclusionProof,
  leafHash,
  merkleRoot,
  verifyInclusion,
} from '../../src/lib/snapshot/merkle.ts';

const VECTORS = join(import.meta.dirname, 'vectors');

const INPUTS = [
  '',
  '00',
  '10',
  '2021',
  '3031',
  '40414243',
  '5051525354555657',
  '606162636465666768696a6b6c6d6e6f',
];
const ROOTS = [
  'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  '6e340b9cffb37a989ca544e6bb780a2c78901d3fb33738768511a30617afa01d',
  'fac54203e7cc696cf0dfcb42c92a1d9dbaf70ad9e621f4bd8d98662f00e3c125',
  'aeb6bcfe274b70a14fb067a5e5578264db0fa9b51af5e0ba159158f329e06e77',
  'd37ee418976dd95753c1c73862b9398fa2a2cf9b4ff0fdfe8b30cd95209614b7',
  '4e3bbb1f7b478dcfe71fb631631519a3bca12c9aefca1612bfce4c13a86264d4',
  '76e67dadbcdf1e10e1b74ddc608abd2f98dfb16fbce75277b5232a127f2087ef',
  'ddb89be403809e325750d3d263cd78929c2942b7942a34b77e122c9594a74c8c',
  '5dc9da79a70659a9ad559cb701ded9a2ab9d823aad2f4960cfe370eff4604328',
];
/** RFC 6962's own leaves: SHA-256(0x00 ‖ input). */
const LEAVES = INPUTS.map((input) => sha256(Uint8Array.of(0, ...hexToBytes(input))));

interface Vector {
  name: string;
  leafIdx: number;
  treeSize: number;
  root: string;
  leafHash: string;
  proof: string[] | null;
  wantErr: boolean;
}
const { vectors } = JSON.parse(readFileSync(join(VECTORS, 'rfc6962-inclusion.json'), 'utf8')) as {
  vectors: Vector[];
};
const base64 = (text: string) => new Uint8Array(Buffer.from(text, 'base64'));

describe('RFC 6962 reference values', () => {
  it.each(ROOTS.map((root, n) => [n, root]))('the root of the first %i leaves', (n, root) => {
    expect(bytesToHex(merkleRoot(LEAVES.slice(0, n as number)))).toBe(root);
  });

  it('reads all 98 inclusion proofs, valid ones among them', () => {
    expect(vectors).toHaveLength(98);
    expect(vectors.some((v) => !v.wantErr)).toBe(true);
  });

  it.each(vectors.map((v) => [v.name, v] as const))('inclusion proof %s', (_, v) => {
    const valid = verifyInclusion({
      index: v.leafIdx,
      size: v.treeSize,
      leaf: base64(v.leafHash),
      proof: (v.proof ?? []).map(base64),
      root: base64(v.root),
    });
    expect(valid).toBe(!v.wantErr);
  });
});

describe('the §4.4.11 worked example', () => {
  const EXAMPLE = [
    {
      path: 'log/2026-01-test.json',
      hash: '065bfeb203c4a04cf6ee4f75cac59022a5c2731a614ee80963fdff8b2bc36b11',
      leaf: 'b37119d63e49e773d1161e45a043519a26f904c1e0926db3129cd11956512469',
    },
    {
      path: 'posts/worked-example.md',
      hash: 'b311b978ef65f409a424f623b4693e02a6f20c35b8b1ca69383543f6bbd23bfd',
      leaf: 'ecabe214d0a8dff55e295da572c37dfce885d15d120f500153d1af379d93b7fb',
    },
    {
      path: 'work/test-entry.md',
      hash: '8c03a2486750fc201fb47e1907c27da4ed1138fe26dcf1a5607f3aa8dd6243e1',
      leaf: '62ceef725587ad6e51ad412607073f50550678f543fb93f2b665bb327ab05b8e',
    },
  ];
  const ROOT = '8ed2ba3cf647abcd8b585c6d50ef206c9a58bc095688ae6fcae5a2303447c179';
  const NODE = '70d267266cad10bb176477a7a1694cf175dec07eb53ad1f82275d2eac9bf79a1';
  const [leaf0, leaf1, leaf2] = EXAMPLE.map(({ leaf }) => leaf);
  const PROOFS = [[leaf1, leaf2], [leaf0, leaf2], [NODE]];
  const documents = EXAMPLE.map(({ path }) => ({
    path,
    bytes: new Uint8Array(
      readFileSync(join(VECTORS, 'projection', 'expected', `${path}.expected`)),
    ),
  }));

  it('its leaves, root and proofs', () => {
    const leaves = documents.map(({ path, bytes }) => leafHash(sha256(bytes), path));
    expect(leaves.map(bytesToHex)).toEqual(EXAMPLE.map(({ leaf }) => leaf));
    expect(bytesToHex(merkleRoot(leaves))).toBe(ROOT);
    expect(leaves.map((_, i) => inclusionProof(leaves, i).map(bytesToHex))).toEqual(PROOFS);
  });

  it('its manifest, from the documents in any order', () => {
    const manifest = {
      documents: EXAMPLE.map(({ path, hash }, index) => ({
        hash,
        index,
        path,
        proof: PROOFS[index],
      })),
      height: 1,
      root: ROOT,
      v: 1,
    };
    const built = buildManifest(1, documents.toReversed());
    expect(built).toEqual(manifest);
    const bytes = manifestBytes(built);
    expect(new TextDecoder().decode(bytes)).toBe(jcs(manifest));
    expect(parseManifest(bytes)).toEqual(manifest);
    expect(documents.map(({ bytes }) => sha256Hex(bytes))).toEqual(EXAMPLE.map((d) => d.hash));
  });
});
