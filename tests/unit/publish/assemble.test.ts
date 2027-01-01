// The assembly (whitepaper §4.6.2 stage 4, R-PUB-01, R-PUB-03, ADR-0147). The site is a small
// stand-in for a real build: the documents, the mirrors, a chain page with the block's slots and a
// page without any. Every store and ledger is a TEST fixture in a temporary folder.

import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type Candidate, prepareCandidate } from '../../../scripts/publish/candidate.ts';
import { defaultIo, main } from '../../../scripts/publish/cli.ts';
import { readSite, treeHash } from '../../../scripts/publish/slots.ts';
import { blockHash } from '../../../src/lib/chain/mine.ts';
import { mirrorFiles } from '../../../src/lib/chain/mirrors.ts';
import { parseRecord } from '../../../src/lib/chain/record.ts';
import { bytesToHex } from '../../../src/lib/crypto/hex.ts';
import { buildManifest, manifestBytes } from '../../../src/lib/snapshot/manifest.ts';
import {
  ADOPTED,
  bareLedger,
  blockFiles,
  someState,
  testRecords,
  testSign,
  testStore,
} from '../../fixtures/publication.ts';

/** The list item of the block a record holds, as the chain page shows it. */
function item(record: Uint8Array): string {
  const { header } = parseRecord(record);
  const hash = bytesToHex(blockHash(header));
  const time = new Date(header.time * 1000).toISOString().replace('.000Z', 'Z');
  const label = `${header.height}, ${hash.slice(0, 16)}`;
  const drawing = `<svg aria-label="${label}"><path d="M${parseInt(hash.slice(-6), 16)}"/></svg>`;
  return `<li id="block-${header.height}">${drawing}<b>${hash}</b><time>${time}</time></li>`;
}

/** Writes the stand-in site for the records and documents in `place`, as `<place>/<name>/`. */
function build(place: string, name: string): number {
  const folder = join(place, 'ledger');
  const records = readdirSync(folder).map(
    (_, h) => new Uint8Array(readFileSync(join(folder, `${h}.json`))),
  );
  const documents = [...readSite(join(place, 'documents'))].map(([path, bytes]) => ({
    path,
    bytes,
  }));
  const { time } = parseRecord(records.at(-1) as Uint8Array).header;
  const files = new Map<string, Uint8Array | string>([
    ...mirrorFiles(records, time),
    ...documents.map(({ path, bytes }) => [path, bytes] as const),
    ['manifest.json', manifestBytes(buildManifest(records.length - 1, documents))],
    ['chain/index.html', `<ol>${records.map(item).reverse().join('')}</ol>`],
    ['index.html', '<p>TEST home</p>'],
  ]);
  const site = join(place, name);
  rmSync(site, { recursive: true, force: true });
  for (const [path, bytes] of files) {
    mkdirSync(dirname(join(site, path)), { recursive: true });
    writeFileSync(join(site, path), bytes);
  }
  return 0;
}

const records = testRecords([someState()]);
const { dir, store } = testStore();
const ledger = bareLedger(dir, blockFiles(records));

/** This code stands in for the adopted version. */
const enter = async () => ({ code: ADOPTED, home: process.cwd() });

/** Runs the command. `change` alters the built site; `reference` is the second verifier. */
async function vpw(
  argv: string[],
  io: { change?: (site: string) => void; reference?: () => void } = {},
) {
  const printed: string[] = [];
  const status = await main(
    [...argv.slice(0, 2), '--ledger', ledger, ...argv.slice(2)],
    process.cwd(),
    {
      ...defaultIo,
      print: (line) => printed.push(line),
      enter,
      newer: async () => undefined,
      prepare: prepareCandidate,
      rehearse: (_, place) => build(place, 'rehearsal'),
      assemble: (_, place) => {
        build(place, 'site');
        io.change?.(join(place, 'site'));
        return 0;
      },
      reference: io.reference ?? (() => {}),
    },
  );
  return { status, printed: printed.join('\n') };
}

await vpw(['publish', store]);
const candidate = JSON.parse(
  readFileSync(join(store, 'journal/2/state.json'), 'utf8'),
) as Candidate;
/** The candidate's record. Mined once: it takes a while. */
const signed = testSign(candidate);

/** A store whose next block was rehearsed, and its signed record in a file. */
function rehearsed(record: Uint8Array = signed) {
  const copy = testStore();
  cpSync(join(store, 'journal'), join(copy.store, 'journal'), { recursive: true });
  const file = join(copy.dir, 'record.json');
  writeFileSync(file, record);
  const place = join(copy.store, 'journal/2');
  return {
    store: copy.store,
    place,
    file,
    argv: ['assemble', copy.store, '--record', file],
    state: () => JSON.parse(readFileSync(join(place, 'state.json'), 'utf8')),
  };
}

describe('the assembly', () => {
  it('keeps the site, its tree hash and the record when only the slots changed', async () => {
    const { argv, place, state } = rehearsed();
    const { status, printed } = await vpw(argv);
    expect(printed).toContain('Assembled block 2');
    expect(status).toBe(0);
    const tree = treeHash(readSite(join(place, 'site')));
    expect(state()).toEqual({ ...candidate, stage: 'assembled', tree });
    expect(printed).toContain(tree);
    expect(new Uint8Array(readFileSync(join(place, 'record.json')))).toEqual(signed);
    expect(new Uint8Array(readFileSync(join(place, 'site/chain/2.json')))).toEqual(signed);
  });

  const append = (path: string) => (site: string) =>
    writeFileSync(join(site, path), `${readFileSync(join(site, path), 'utf8')}x`);
  const inPage = (from: RegExp, to: string) => (site: string) => {
    const page = join(site, 'chain/index.html');
    const text = readFileSync(page, 'utf8');
    expect(text).toMatch(from);
    writeFileSync(page, text.replace(from, to));
  };
  it.each<[string, (site: string) => void, string]>([
    ['a page without slots', append('index.html'), 'index.html'],
    ['the chain page after the slots', append('chain/index.html'), 'chain/index.html'],
    ['a word inside the block', inPage(/<b>/, '<b>x'), 'chain/index.html'],
    ['another hash in the block', inPage(/<b>0000/, '<b>0001'), 'chain/index.html'],
    ["an older block's time", inPage(/(<li id="block-1".*?<time>)2/, '$13'), 'chain/index.html'],
    ['no such block', inPage(/<li id="block-2"/, '<li'), 'chain/index.html'],
    ['a mirror that is not the record', append('chain/2.json'), 'chain/2.json'],
    ['an older mirror', append('chain/1.json'), 'chain/1.json'],
    ['the list of records', append('chain.json'), 'chain.json'],
    ['a new file', (site) => writeFileSync(join(site, 'new.txt'), 'x'), 'new.txt'],
    ['a missing file', (site) => rmSync(join(site, 'index.html')), 'index.html'],
  ])('stops on a difference: %s', async (_, change, path) => {
    const { argv, state } = rehearsed();
    const { status, printed } = await vpw(argv, { change });
    expect(status).toBe(1);
    expect(printed.split('\n').slice(1)).toEqual([`  - ${path}`]);
    expect(state().stage).toBe('authorized');
  });

  it('refuses a link in the site', async () => {
    const { argv } = rehearsed();
    const change = (site: string) => symlinkSync('index.html', join(site, 'link'));
    expect((await vpw(argv, { change })).printed).toContain('link is not a regular file');
  });

  // The rehearsal has the same fault, so only a verifier can see it.
  it.each([
    ['a changed document', 'site.json', 'document: site.json'],
    ['no manifest', 'manifest.json', 'The site does not verify'],
  ])('stops when our verifier refuses the site: %s', async (_, path, message) => {
    const { argv, place, state } = rehearsed();
    const spoil = (site: string) =>
      path === 'manifest.json' ? rmSync(join(site, path)) : append(path)(site);
    spoil(join(place, 'rehearsal'));
    const { status, printed } = await vpw(argv, { change: spoil });
    expect(status).toBe(1);
    expect(printed).toContain(message);
    expect(state().stage).toBe('authorized');
  });

  it('stops when the reference verifier refuses the site', async () => {
    const { argv, state } = rehearsed();
    const reference = () => {
      throw new Error('TEST refusal');
    };
    expect(await vpw(argv, { reference })).toEqual({ status: 1, printed: 'TEST refusal' });
    expect(state().stage).toBe('authorized');
  });

  it('can be repeated with the same record, and gives the same site', async () => {
    const { argv, state } = rehearsed();
    await vpw(argv, { change: append('index.html') });
    expect((await vpw(argv)).status).toBe(0);
    const { tree } = state();
    expect((await vpw(argv)).status).toBe(0);
    expect(state().tree).toBe(tree);
  });

  it('stops when the site does not build, and keeps the record', async () => {
    const { argv, place } = rehearsed();
    const status = await main(
      ['assemble', argv[1] as string, '--ledger', ledger, '--record', argv[3] as string],
      process.cwd(),
      { ...defaultIo, print: () => {}, enter, assemble: () => 1 },
    );
    expect(status).toBe(1);
    expect(existsSync(join(place, 'record.json'))).toBe(true);
  });
});

describe('a record it refuses', () => {
  it('has a bad signature', async () => {
    const bad = new TextDecoder()
      .decode(signed)
      .replace(/"sig":"(.)/, (_, c) => `"sig":"${c === '0' ? 1 : 0}`);
    const { argv, place, state } = rehearsed(new TextEncoder().encode(bad));
    expect((await vpw(argv)).printed).toContain('The record does not verify');
    expect(state().stage).toBe('rehearsed');
    expect(existsSync(join(place, 'record.json'))).toBe(false);
  });

  it.each([
    ['content', { root: '1'.repeat(64) }],
    ['code', { code: 'b'.repeat(40) }],
  ])('names other %s', async (_, other) => {
    const { argv, state } = rehearsed(testSign({ ...candidate, ...other }));
    expect((await vpw(argv)).printed).toContain('does not name the content and code');
    expect(state().stage).toBe('rehearsed');
  });

  it('is not the one kept before', async () => {
    const { argv, place } = rehearsed();
    writeFileSync(join(place, 'record.json'), 'another');
    expect((await vpw(argv)).printed).toContain('Another record');
    expect(readFileSync(join(place, 'record.json'), 'utf8')).toBe('another');
  });
});

describe('a store it refuses', () => {
  it('has no candidate', async () => {
    const { argv, place } = rehearsed();
    rmSync(place, { recursive: true });
    expect((await vpw(argv)).printed).toContain('was not prepared');
  });

  it.each([
    ['was not rehearsed', { stage: 'prepared' }],
    ['The ledger changed', { prev: '0'.repeat(64) }],
    // Another version was adopted in between: what it builds is not what the block names.
    [`was prepared with the code ${'b'.repeat(40)}`, { code: 'b'.repeat(40) }],
  ])('%s', async (message, change) => {
    const { argv, place, state } = rehearsed();
    writeFileSync(join(place, 'state.json'), JSON.stringify({ ...state(), ...change }));
    expect((await vpw(argv)).printed).toContain(message);
  });
});
