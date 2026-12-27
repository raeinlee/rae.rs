// How /verify/ words and lays out a report (R-CRY-12). Every sentence is site.yml's; the names of
// the values are the protocol's.

import { expect, it } from 'vitest';
import { loadSite } from '../../../src/lib/content/site.ts';
import type { Report } from '../../../src/lib/verify/check.ts';
import { type Element, readCheckpoint, reportView } from '../../../src/lib/verify/view.ts';

const { verify: copy } = loadSite();
const hash = '0000'.padEnd(64, 'a');
const report: Report = {
  mode: 'website',
  verdict: 'accepted',
  keep: { height: 7, hash },
  steps: [{ name: 'chain', passed: true, input: [['records', '8']], output: [['block 7', hash]] }],
};

/** Every text in the view, in order. */
const texts = (all: readonly Element[]): string[] =>
  all.flatMap((e) => [...(e.text === undefined ? [] : [e.text]), ...texts(e.children ?? [])]);

it('says what was accepted, shows each step, and gives the checkpoint to keep', () => {
  const view = reportView(report, copy);
  expect(view[0]).toEqual({ tag: 'p', class: 'verdict accepted', text: copy.accepted.website });
  expect(texts(view)).toEqual([
    copy.accepted.website,
    copy.steps.chain,
    copy.passed,
    copy.input,
    'records',
    '8',
    copy.output,
    'block 7',
    hash,
    copy.keep,
    'height',
    '7',
    'hash',
    hash,
  ]);
});

it('says why it was rejected, marks the step that failed, and offers nothing to keep', () => {
  const { keep: _, ...rest } = report;
  const steps = [{ name: 'chain', passed: false, input: [], output: [['height', '1']] }] as const;
  const view = reportView({ ...rest, verdict: 'rejected', reason: 'signature', steps }, copy);
  expect(view[0]).toEqual({ tag: 'p', class: 'verdict rejected', text: copy.rejected });
  expect(texts(view)).toEqual([
    copy.rejected,
    copy.reasons.signature,
    copy.steps.chain,
    copy.failed,
    copy.output,
    'height',
    '1',
  ]);
});

it('says when nothing could be checked', () => {
  const view = reportView(
    { mode: 'document', verdict: 'unchecked', reason: 'load', steps: [] },
    copy,
  );
  expect(texts(view)).toEqual([copy.unchecked, copy.reasons.load]);
});

it('reads a typed checkpoint, ignoring space around it, and refuses anything else', () => {
  expect(readCheckpoint(' 7 ', ` ${hash}\n`)).toEqual({ height: 7, hash });
  expect(readCheckpoint('0', hash)).toEqual({ height: 0, hash });
  for (const height of ['', '-1', '1.5', '1e3', 'one', '9007199254740992']) {
    expect(readCheckpoint(height, hash), height).toBeUndefined();
  }
  for (const wrong of ['', hash.slice(1), `${hash}a`, hash.toUpperCase(), hash.replace('a', 'g')]) {
    expect(readCheckpoint('7', wrong), wrong).toBeUndefined();
  }
});
