// What the owner reads before typing the height (whitepaper §4.4.9 steps 5 to 7, R-PUB-02, R-CRY-19).

import { describe, expect, it } from 'vitest';
import { parseRecord } from '../src/block.ts';
import { approves, type Review, reviewLines } from '../src/review.ts';
import {
  asBytes,
  BLOCK_1_H,
  BLOCK_1_RECORD,
  BLOCK_1_ROOT,
  CODE,
  DOCUMENTS,
  GENESIS_H,
  GENESIS_RECORD,
  TEST_KEY,
} from './support.ts';

const NEXT = 'b'.repeat(40);
const before = asBytes({ 'posts/a.md': 'one\n', 'posts/b.md': 'two\n', 'posts/c.md': 'same\n' });
const after = asBytes({
  'work/new.md': 'new\u202E\n',
  'posts/c.md': 'same\n',
  'posts/a.md': 'ONE\n',
});

const review: Review = {
  key: TEST_KEY,
  genesis: GENESIS_H,
  tip: parseRecord(BLOCK_1_RECORD),
  time: 1798934400,
  code: CODE,
  documents: after,
  before,
};

describe('the review', () => {
  it('sums up the block, then shows every difference', () => {
    const lines = reviewLines(review);
    expect(lines.slice(0, 7)).toEqual([
      `Chain      key ${TEST_KEY}`,
      `           genesis ${GENESIS_H}`,
      'Block      2',
      `Previous   block 1, ${BLOCK_1_H}`,
      'Time       2027-01-03T00:00:00Z',
      `Code       unchanged, ${CODE}`,
      expect.stringMatching(/^Root {7}[0-9a-f]{64}$/),
    ]);
    expect(lines.slice(7)).toEqual([
      'Documents  3: 1 added, 1 changed, 1 removed',
      '  changed  posts/a.md',
      '  removed  posts/b.md',
      '  added    work/new.md',
      '',
      '--- a/posts/a.md',
      '+++ b/posts/a.md',
      '@@ -1 +1 @@',
      '-one',
      '+ONE',
      '',
      '--- a/posts/b.md',
      '+++ /dev/null',
      '@@ -1 +0,0 @@',
      '-two',
      '',
      '--- /dev/null',
      '+++ b/work/new.md',
      '@@ -0,0 +1 @@',
      '+new<U+202E>',
      '',
    ]);
  });

  it('says what the documents’ root is', () => {
    const lines = reviewLines({ ...review, documents: asBytes(DOCUMENTS) });
    expect(lines).toContain(`Root       ${BLOCK_1_ROOT}`);
  });

  it('warns of a change of code in the summary and again after the differences', () => {
    const lines = reviewLines({ ...review, code: NEXT });
    const warning = ['!!! THE CODE CHANGES', `!!! ${CODE} → ${NEXT} (adopted)`];
    expect(lines.slice(5, 7)).toEqual(warning);
    expect(lines.slice(-3)).toEqual([...warning, '']);
    expect(lines.join('\n')).not.toContain('unchanged');
  });

  it('calls the first content block’s code a change from none', () => {
    const lines = reviewLines({ ...review, tip: parseRecord(GENESIS_RECORD), before: new Map() });
    expect(lines).toContain(`!!! none → ${CODE} (adopted)`);
    expect(lines).toContain('Block      1');
    expect(lines).toContain('Documents  3: 3 added, 0 changed, 0 removed');
  });

  it('says so when the signer has no copy of the last accepted state, or of genesis', () => {
    const lines = reviewLines({ ...review, before: undefined, genesis: undefined });
    expect(lines).toContain(
      '!!! This signer has no copy of block 1’s documents: every document is shown as added',
    );
    expect(lines).toContain('Documents  3: 3 added, 0 changed, 0 removed');
    expect(lines[1]).toBe('           genesis not in this signer’s history, which was recovered');
    expect(reviewLines(review).join('\n')).not.toContain('no copy');
  });
});

describe('approval', () => {
  it('is the height, typed exactly', () => {
    expect(approves('12', 12)).toBe(true);
    for (const answer of ['', '1', '012', ' 12', '12 ', '1２', 'yes', '12.0', '13']) {
      expect(approves(answer, 12)).toBe(false);
    }
  });
});
