// The candidate in the exchange folder (whitepaper §4.4.9 steps 2 and 3, R-PUB-02, ADR-0153). The
// Owner account writes it, so nothing in it is trusted.

import { mkdirSync, renameSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LIMITS, readClaims, readDocuments, readTree } from '../src/candidate.ts';
import {
  asBytes,
  CLAIMS_1,
  CODE,
  DOCUMENTS,
  GENESIS_H,
  GENESIS_RECORD,
  put,
  putCandidate,
  temporaryFolder,
} from './support.ts';

const claims = 'candidate/candidate.json';

describe('the claims', () => {
  it('are the height, the ledger’s tip with its record, and the code', () => {
    const exchange = temporaryFolder();
    putCandidate(exchange);
    const read = readClaims(exchange);
    expect(read).toMatchObject({ height: 1, code: CODE });
    expect(read.tip).toMatchObject({ H: GENESIS_H, record: GENESIS_RECORD });
  });

  it.each([
    [{ ...CLAIMS_1, v: 2 }, 'v must be the integer 1'],
    [{ ...CLAIMS_1, height: 0 }, 'height must be an integer from 1 to 2^53 − 1'],
    [{ ...CLAIMS_1, code: 'main' }, 'code must be 40 lowercase hex characters'],
    [{ ...CLAIMS_1, extra: 1 }, 'the file must have exactly the fields v, height, tip, code'],
    [
      { ...CLAIMS_1, tip: { height: 0, H: GENESIS_H } },
      'tip must have exactly the fields height, H, record',
    ],
    [{ ...CLAIMS_1, tip: { ...CLAIMS_1.tip, record: 1 } }, 'tip.record must be a string'],
    [
      { ...CLAIMS_1, tip: { ...CLAIMS_1.tip, record: '{}' } },
      'tip.record: record must have exactly the fields header, sig',
    ],
    [
      { ...CLAIMS_1, tip: { ...CLAIMS_1.tip, height: 1 } },
      'tip.height and tip.H must be those of tip.record',
    ],
    [
      { ...CLAIMS_1, tip: { ...CLAIMS_1.tip, H: '0'.repeat(64) } },
      'tip.height and tip.H must be those of tip.record',
    ],
    ['{"v": 1}', 'the file must have exactly the fields v, height, tip, code'],
    ['', 'is not valid JSON'],
  ])('are refused in case %#', (value, reason) => {
    const exchange = temporaryFolder();
    putCandidate(exchange, value);
    expect(() => readClaims(exchange)).toThrow(new Error(`${claims}: ${reason}`));
  });

  it('are refused when the file is a link, too large, not text or missing', () => {
    const exchange = temporaryFolder();
    putCandidate(exchange, ' '.repeat(LIMITS.claims + 1));
    expect(() => readClaims(exchange)).toThrow(new Error(`${claims}: is larger than 131072 bytes`));
    putCandidate(exchange);
    renameSync(join(exchange, claims), join(exchange, 'elsewhere'));
    symlinkSync(join(exchange, 'elsewhere'), join(exchange, claims));
    expect(() => readClaims(exchange)).toThrow(new Error(`${claims}: is not a regular file`));
    rmSync(join(exchange, claims));
    put(join(exchange, claims), Uint8Array.of(0xff));
    expect(() => readClaims(exchange)).toThrow(new Error(`${claims}: is not valid UTF-8`));
    rmSync(join(exchange, 'candidate'), { recursive: true });
    expect(() => readClaims(exchange)).toThrow(new Error('candidate: is missing'));
  });

  it('are refused when the candidate’s folder is a link or holds anything else', () => {
    const exchange = temporaryFolder();
    putCandidate(exchange);
    put(join(exchange, 'candidate/.DS_Store'), '');
    const reason = 'candidate: must hold candidate.json and documents only, not .DS_Store';
    expect(() => readClaims(exchange)).toThrow(new Error(reason));
    putCandidate(exchange);
    renameSync(join(exchange, 'candidate'), join(exchange, 'elsewhere'));
    symlinkSync(join(exchange, 'elsewhere'), join(exchange, 'candidate'));
    expect(() => readClaims(exchange)).toThrow(new Error('candidate: is not a folder'));
  });
});

describe('the documents', () => {
  it('are read whole, by path', () => {
    const exchange = temporaryFolder();
    putCandidate(exchange, CLAIMS_1, { ...DOCUMENTS, 'site.json': '{}' });
    expect(readDocuments(exchange)).toEqual(asBytes({ ...DOCUMENTS, 'site.json': '{}' }));
  });

  it.each([
    ['drafts/a.md', 'is not the path of a published document'],
    ['posts/A.md', 'is not the path of a published document'],
    ['posts/.DS_Store', 'is not the path of a published document'],
    ['notes.md', 'is not the path of a published document'],
  ])('may not be at %s', (path, reason) => {
    const exchange = temporaryFolder();
    putCandidate(exchange, CLAIMS_1, { ...DOCUMENTS, [path]: 'x' });
    const named = path.startsWith('drafts/') ? 'drafts' : path;
    expect(() => readDocuments(exchange)).toThrow(
      new Error(`candidate/documents/${named}: ${reason}`),
    );
  });

  it('show hidden characters when a name is refused', () => {
    const exchange = temporaryFolder();
    putCandidate(exchange, CLAIMS_1, { 'posts/a\u202E\u001B.md': 'x' });
    expect(() => readDocuments(exchange)).toThrow(
      new Error(
        'candidate/documents/posts/a<U+202E><U+001B>.md: is not the path of a published document',
      ),
    );
  });

  it('may not hold control characters or be links or folders', () => {
    const exchange = temporaryFolder();
    const at = 'candidate/documents/posts/a.md';
    putCandidate(exchange, CLAIMS_1, { 'posts/a.md': 'a\r\n' });
    expect(() => readDocuments(exchange)).toThrow(
      new Error(`${at}: holds the control character <U+000D>`),
    );
    rmSync(join(exchange, at));
    symlinkSync('/etc/hosts', join(exchange, at));
    expect(() => readDocuments(exchange)).toThrow(new Error(`${at}: is not a regular file`));
    rmSync(join(exchange, at));
    mkdirSync(join(exchange, at));
    expect(() => readDocuments(exchange)).toThrow(new Error(`${at}: is not a regular file`));
  });

  it('may not sit in a linked folder', () => {
    const exchange = temporaryFolder();
    putCandidate(exchange);
    const posts = join(exchange, 'candidate/documents/posts');
    renameSync(posts, join(exchange, 'elsewhere'));
    symlinkSync(join(exchange, 'elsewhere'), posts);
    expect(() => readDocuments(exchange)).toThrow(
      new Error('candidate/documents/posts: is not a folder'),
    );
  });

  it('are refused when there are none', () => {
    const exchange = temporaryFolder();
    putCandidate(exchange, CLAIMS_1, {});
    expect(() => readDocuments(exchange)).toThrow(
      new Error('candidate/documents: holds no document'),
    );
  });
});

describe('the size limits', () => {
  it('are 1 MiB a document, 64 MiB and 10,000 documents a candidate', () => {
    expect(LIMITS).toEqual({
      claims: 131_072,
      document: 1_048_576,
      total: 67_108_864,
      count: 10_000,
    });
  });

  it.each([
    [{ document: 1 }, 'x/posts/b.md: is larger than 1 bytes'],
    [{ total: 2 }, 'x: holds more than 2 bytes'],
    [{ count: 1 }, 'x: holds more than 1 documents'],
  ])('stop a tree past %j', (change, reason) => {
    const folder = temporaryFolder();
    put(join(folder, 'posts/a.md'), 'x');
    put(join(folder, 'posts/b.md'), 'yz');
    const limits = { ...LIMITS, document: 2, total: 3, count: 2 };
    expect(readTree(folder, 'x', limits).size).toBe(2);
    expect(() => readTree(folder, 'x', { ...limits, ...change })).toThrow(new Error(reason));
  });
});
