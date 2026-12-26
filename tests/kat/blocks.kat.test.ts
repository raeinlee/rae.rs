// Known answers for blocks (whitepaper §4.4.2, §4.4.6, §4.4.11, G-KAT): the TEST chain's genesis
// and block 1, mined from nonce 0, and their records. All of it is TEST material.

import { ed25519 } from '@noble/curves/ed25519.js';
import { describe, expect, it } from 'vitest';
import { checkHeader } from '../../src/lib/chain/header.ts';
import { jcs } from '../../src/lib/chain/jcs.ts';
import { blockHash, genesisFields, meetsWork, mine } from '../../src/lib/chain/mine.ts';
import { parseRecord, recordBytes } from '../../src/lib/chain/record.ts';
import { sha256 } from '../../src/lib/crypto/hash.ts';
import { bytesToHex, hexToBytes } from '../../src/lib/crypto/hex.ts';

// The public key of the TEST seed. The hashes and signatures below pin its value.
const KEY = bytesToHex(ed25519.getPublicKey(sha256(new TextEncoder().encode('vpw-test-seed-v1'))));
const GENESIS_HASH = '0000c21358b2bd0388e285922318f66c1fd178ec77e470daf1ae1b5fe1cd77e7';
const BLOCKS = [
  {
    name: 'genesis',
    header: `{"height":0,"key":"${KEY}","msg":"TEST genesis for the protocol v1 worked examples. This is not the owner's chain.","nonce":460,"prev":"${'0'.repeat(64)}","time":1798761600,"v":1}`,
    hash: GENESIS_HASH,
    sig: 'c0852f677a7318d9e146b907dca3456d840f0697f10d9cad3be9f12840df96df4b822c7245063a04211c869473acabe55f92eeaefe30843180c13f2b02633b00',
  },
  {
    name: 'block 1',
    header: `{"code":"3124169ea38e3f58aa6ec3fb937d4ce8b63b3e34","height":1,"nonce":104184,"prev":"${GENESIS_HASH}","root":"8ed2ba3cf647abcd8b585c6d50ef206c9a58bc095688ae6fcae5a2303447c179","time":1798848000,"v":1}`,
    hash: '00001c660d482ec69193941ea95c343a459a8d263a4c3fae119bc830abc47037',
    sig: '79638636c5addc4fd139d076b9436218d5672947fd0a12247b4f0d18fbae0ab66e54dff683561473ea5a4622d496019e62a38c6c8b960e238557c7c8e88fe60c',
  },
];

describe.each(BLOCKS)('the §4.4.11 $name', ({ header, hash, sig }) => {
  const parsed = checkHeader(JSON.parse(header));

  it('has the hash listed', () => {
    expect(jcs(parsed)).toBe(header);
    expect(bytesToHex(blockHash(parsed))).toBe(hash);
  });

  it('is mined from nonce 0 to the nonce listed', () => {
    const { nonce: _, ...unmined } = parsed;
    expect(mine(unmined)).toEqual(parsed);
  });

  it('has the record listed, which reads back', () => {
    const bytes = recordBytes(parsed, hexToBytes(sig));
    expect(new TextDecoder().decode(bytes)).toBe(`{"header":${header},"sig":"${sig}"}`);
    expect(parseRecord(bytes)).toEqual({ header: parsed, sig });
  });
});

describe('a genesis whose message looks like the nonce field', () => {
  it('is still mined to the first nonce that meets the proof of work', () => {
    const fields = genesisFields({ time: 0, msg: 'TEST {"nonce":0} \\ "nonce":0', key: KEY });
    const mined = mine(fields);
    let nonce = 0;
    while (!meetsWork(blockHash({ ...fields, nonce }))) nonce++;
    expect(mined).toEqual({ ...fields, nonce });
  });
});
