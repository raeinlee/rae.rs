// Golden outputs (G-GOLD): the fingerprint's SVG (§4.4.4, R-CRY-10) for fixed hashes. Each is a file
// under __snapshots__/fingerprint/. Changing or deleting one needs the snapshot-update label and a
// one-line reason in the PR (§2.4); adding one doesn't.

import { describe, expect, it } from 'vitest';
import { fingerprintSvg } from '../../src/lib/chain/fingerprint.ts';
import { hexToBytes } from '../../src/lib/crypto/hex.ts';

/** Both blocks of the whitepaper's worked example (§4.4.11), and a pattern with no long runs. */
const HASHES: [name: string, hex: string][] = [
  ['worked-genesis', '0000c21358b2bd0388e285922318f66c1fd178ec77e470daf1ae1b5fe1cd77e7'],
  ['worked-block-1', '00001c660d482ec69193941ea95c343a459a8d263a4c3fae119bc830abc47037'],
  ['alternating', 'aa55'.repeat(16)],
];

describe('fingerprint, golden', () => {
  it.each(HASHES)('%s', async (name, hex) => {
    await expect(fingerprintSvg(hexToBytes(hex), `TEST ${name}`)).toMatchFileSnapshot(
      `./__snapshots__/fingerprint/${name}.svg`,
    );
  });
});
