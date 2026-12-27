// What /verify/ does with each mode's input (R-CRY-12, R-CRY-17): the verdict, the reason, and the
// input and output it shows for every step. The verifier itself is tested in tests/unit/chain.

import { describe, expect, it } from 'vitest';
import type { Header } from '../../../src/lib/chain/header.ts';
import { jcsBytes } from '../../../src/lib/chain/jcs.ts';
import { mirrorFiles } from '../../../src/lib/chain/mirrors.ts';
import { sha256Hex } from '../../../src/lib/crypto/hash.ts';
import { buildManifest, manifestBytes } from '../../../src/lib/snapshot/manifest.ts';
import {
  checkCheckpoint,
  checkDocument,
  checkWebsite,
  type Report,
} from '../../../src/lib/verify/check.ts';
import {
  DOCUMENTS,
  GENESIS,
  hashOf,
  MANIFEST,
  ONE,
  OTHER_ONE,
  seal,
  TEST_KEY,
  TWO,
} from '../chain/test-chain.ts';

const utf8 = (text: string) => new TextEncoder().encode(text);

/** The files a site with this chain serves. */
const siteOf = (...headers: Header[]) =>
  new Map([
    ...mirrorFiles(headers.map(seal), 250),
    ['manifest.json', manifestBytes(MANIFEST)] as const,
    ...DOCUMENTS.map(({ path, bytes }) => [path, bytes] as const),
  ]);

/** Fetches from the files, and notes what was asked for. */
function serve(files: Map<string, Uint8Array>) {
  const asked: string[] = [];
  const get = async (path: string) => {
    asked.push(path);
    return files.get(path);
  };
  return { get, asked };
}

const site = siteOf(GENESIS, ONE, TWO);
const { get } = serve(site);
const shown = ({ steps }: Report) => steps.map(({ name, passed }) => [name, passed]);
const B = { name: 'b.md', bytes: utf8('TEST b') };
const tip = { height: 2, hash: hashOf(TWO) };

/** The site with block 1's header changed under its old signature. */
function withRecordOne(change: object) {
  const list = JSON.parse(new TextDecoder().decode(site.get('chain.json')));
  Object.assign(list.blocks[1].record.header, change);
  return serve(new Map(site).set('chain.json', jcsBytes(list))).get;
}

describe('a document', () => {
  it('is accepted, with the input and output of every step', async () => {
    const entry = MANIFEST.documents[1];
    expect(await checkDocument(get, B)).toEqual({
      mode: 'document',
      verdict: 'accepted',
      keep: tip,
      steps: [
        {
          name: 'document',
          passed: true,
          input: [
            ['file', 'b.md'],
            ['bytes', '6'],
          ],
          output: [['hash', sha256Hex(B.bytes)]],
        },
        {
          name: 'chain',
          passed: true,
          input: [['records', '3']],
          output: [
            ['block 0', hashOf(GENESIS)],
            ['block 1', hashOf(ONE)],
            ['block 2', hashOf(TWO)],
            ['key', TEST_KEY],
            ['msg', 'TEST chain'],
          ],
        },
        {
          name: 'proof',
          passed: true,
          input: [
            ['path', 'posts/b.md'],
            ['hash', entry?.hash],
            ['index', '1'],
            ['size', '3'],
            ...(entry?.proof ?? []).map((hash, i) => [`proof[${i}]`, hash]),
          ],
          output: [
            ['height', '2'],
            ['root', MANIFEST.root],
          ],
        },
      ],
    });
  });

  it('is accepted whatever its file is called, and when it was pasted', async () => {
    for (const name of ['b (1).md', undefined]) {
      const report = await checkDocument(get, { ...B, name });
      expect(report.verdict).toBe('accepted');
      expect(report.steps[2]?.input[0]).toEqual(['path', 'posts/b.md']);
    }
    const pasted = await checkDocument(get, { bytes: B.bytes, name: undefined });
    expect(pasted.steps[0]?.input).toEqual([['bytes', '6']]);
  });

  it('is matched by its name when two documents have the same bytes', async () => {
    const twins = [
      { path: 'posts/a.md', bytes: B.bytes },
      { path: 'work/b.md', bytes: B.bytes },
    ];
    const files = new Map(site).set('manifest.json', manifestBytes(buildManifest(2, twins)));
    const report = await checkDocument(serve(files).get, B);
    expect(report.steps[2]?.input[0]).toEqual(['path', 'work/b.md']);
  });

  it('is rejected when one byte changed, showing both hashes', async () => {
    const report = await checkDocument(get, { ...B, bytes: utf8('TEST c') });
    expect(report).toMatchObject({ verdict: 'rejected', reason: 'proof' });
    expect(report).not.toHaveProperty('keep');
    expect(shown(report)).toEqual([
      ['document', true],
      ['chain', true],
      ['proof', false],
    ]);
    expect(report.steps[2]?.input).toContainEqual(['hash', sha256Hex(utf8('TEST c'))]);
    expect(report.steps[2]?.output).toEqual([['manifest hash', MANIFEST.documents[1]?.hash]]);
  });

  it('is rejected when the tip lists neither its bytes nor its name', async () => {
    const other = { name: 'elsewhere.md', bytes: utf8('TEST z') };
    const report = await checkDocument(get, other);
    expect(report).toMatchObject({ verdict: 'rejected', reason: 'unlisted' });
    expect(report.steps[2]).toEqual({
      name: 'proof',
      passed: false,
      input: [
        ['hash', sha256Hex(other.bytes)],
        ['size', '3'],
      ],
      output: [],
    });
  });

  it("is checked against the tip's root, never an older state's", async () => {
    const newer = siteOf(GENESIS, OTHER_ONE);
    const old = manifestBytes({ ...MANIFEST, height: 1 });
    const report = await checkDocument(serve(newer.set('manifest.json', old)).get, B);
    expect(report).toMatchObject({ verdict: 'rejected', reason: 'proof' });
  });

  it('is rejected when the manifest is malformed, even nested too deep to read', async () => {
    for (const manifest of ['{}', '['.repeat(1e5) + ']'.repeat(1e5)]) {
      const files = new Map(site).set('manifest.json', utf8(manifest));
      const report = await checkDocument(serve(files).get, B);
      expect(report).toMatchObject({ verdict: 'rejected', reason: 'format' });
      expect(shown(report).at(-1)).toEqual(['proof', false]);
    }
  });
});

describe('the chain, in every mode', () => {
  const modes = {
    document: (from: typeof get) => checkDocument(from, B),
    website: checkWebsite,
    checkpoint: (from: typeof get) => checkCheckpoint(from, tip),
  };

  it.each(Object.entries(modes))('%s: is rejected when a record fails', async (mode, check) => {
    for (const [change, reason] of [
      [{ nonce: ONE.nonce + 1 }, 'work'],
      [OTHER_ONE, 'signature'],
    ] as const) {
      const report = await check(withRecordOne(change));
      expect(report).toMatchObject({ mode, verdict: 'rejected', reason });
      expect(report.steps.at(-1)).toMatchObject({
        name: 'chain',
        passed: false,
        output: [['height', '1']],
      });
    }
  });

  it.each(Object.entries(modes))('%s: is rejected when its list is malformed', async (_, check) => {
    const report = await check(serve(new Map(site).set('chain.json', utf8('{}'))).get);
    expect(report).toMatchObject({ verdict: 'rejected', reason: 'format' });
    expect(report.steps.at(-1)).toEqual({ name: 'chain', passed: false, input: [], output: [] });
  });

  it.each(Object.entries(modes))('%s: gives no verdict without a chain', async (_, check) => {
    const report = await check(serve(new Map()).get);
    expect(report).toMatchObject({ verdict: 'unchecked', reason: 'load' });
    expect(report).not.toHaveProperty('keep');
  });

  it.each(Object.entries(modes))('%s: gives no verdict when a fetch fails', async (_, check) => {
    const report = await check(() => Promise.reject(new TypeError('offline')));
    expect(report).toMatchObject({ verdict: 'unchecked', reason: 'load' });
  });
});

it("throws on a caller's mistake, which is not a verdict", async () => {
  const broken = () => {
    throw new RangeError('a bug');
  };
  await expect(checkWebsite(broken)).rejects.toThrow('a bug');
});

describe('the whole website', () => {
  it('is accepted, showing every document and its hash', async () => {
    const report = await checkWebsite(get);
    expect(report).toMatchObject({ mode: 'website', verdict: 'accepted', keep: tip });
    expect(shown(report)).toEqual([
      ['chain', true],
      ['manifest', true],
      ['documents', true],
    ]);
    expect(report.steps[1]).toMatchObject({
      input: [['documents', '3']],
      output: [
        ['height', '2'],
        ['root', MANIFEST.root],
      ],
    });
    expect(report.steps[2]).toMatchObject({
      input: [['documents', '3']],
      output: DOCUMENTS.map(({ path, bytes }) => [path, sha256Hex(bytes)]),
    });
  });

  it('is rejected when a document is changed or missing, naming it', async () => {
    const changed = await checkWebsite(serve(new Map(site).set('posts/b.md', utf8('TEST c'))).get);
    expect(changed).toMatchObject({ verdict: 'rejected', reason: 'document' });
    expect(shown(changed)).toEqual([
      ['chain', true],
      ['manifest', true],
      ['documents', false],
    ]);
    expect(changed.steps[2]?.output).toEqual([
      ['path', 'posts/b.md'],
      ['hash', sha256Hex(utf8('TEST c'))],
      ['manifest hash', MANIFEST.documents[1]?.hash],
    ]);
    const files = new Map(site);
    files.delete('site.json');
    const missing = await checkWebsite(serve(files).get);
    expect(missing).toMatchObject({ verdict: 'rejected', reason: 'document' });
    expect(missing.steps[2]?.output).toEqual([
      ['path', 'site.json'],
      ['manifest hash', MANIFEST.documents[2]?.hash],
    ]);
  });

  it("is rejected when the manifest is not the tip's", async () => {
    const files = new Map(site).set('manifest.json', jcsBytes({ ...MANIFEST, height: 1 }));
    const report = await checkWebsite(serve(files).get);
    expect(report).toMatchObject({ verdict: 'rejected', reason: 'tip' });
    expect(shown(report)).toEqual([
      ['chain', true],
      ['manifest', false],
    ]);
  });

  it('is rejected when the manifest is malformed', async () => {
    const files = new Map(site).set('manifest.json', utf8('{}'));
    const report = await checkWebsite(serve(files).get);
    expect(report).toMatchObject({ verdict: 'rejected', reason: 'format' });
    expect(report.steps.at(-1)).toMatchObject({ name: 'manifest', input: [] });
  });

  it('never asks for a path that is not a document of the site', async () => {
    const [first, ...rest] = MANIFEST.documents;
    const documents = [{ ...first, path: '/elsewhere.example/a.md' }, ...rest];
    const files = new Map(site).set('manifest.json', jcsBytes({ ...MANIFEST, documents }));
    const from = serve(files);
    expect(await checkWebsite(from.get)).toMatchObject({ verdict: 'rejected', reason: 'paths' });
    expect(from.asked).toEqual(['chain.json', 'manifest.json', 'posts/b.md', 'site.json']);
  });

  it('gives no verdict without a manifest', async () => {
    const files = new Map(site);
    files.delete('manifest.json');
    expect(await checkWebsite(serve(files).get)).toMatchObject({
      verdict: 'unchecked',
      reason: 'load',
    });
  });
});

describe('a checkpoint', () => {
  it('is accepted when the chain still holds it', async () => {
    const kept = { height: 1, hash: hashOf(ONE) };
    const report = await checkCheckpoint(get, kept);
    expect(report).toMatchObject({ mode: 'checkpoint', verdict: 'accepted', keep: tip });
    expect(report.steps[1]).toEqual({
      name: 'checkpoint',
      passed: true,
      input: [
        ['height', '1'],
        ['hash', kept.hash],
      ],
      output: [['block 1', kept.hash]],
    });
  });

  it('is rejected when the chain has another block there, or none', async () => {
    const other = await checkCheckpoint(get, { height: 1, hash: hashOf(OTHER_ONE) });
    expect(other).toMatchObject({ verdict: 'rejected', reason: 'checkpoint' });
    expect(other.steps[1]?.output).toEqual([['block 1', hashOf(ONE)]]);
    const cut = await checkCheckpoint(get, { height: 3, hash: hashOf(ONE) });
    expect(cut).toMatchObject({ verdict: 'rejected', reason: 'checkpoint' });
    expect(cut.steps[1]).toMatchObject({ passed: false, output: [] });
  });
});
