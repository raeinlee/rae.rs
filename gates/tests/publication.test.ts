// The publish profile's context (whitepaper §6.1, ADR-0152): the journal folder it reads, and which
// pages a publication left unchanged, the only ones G-A11Y may skip (Q12).

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PUBLICATION,
  publicationIn,
  readPublication,
  unchangedPages,
} from '../scripts/publication.ts';
import { testStore } from './publication-store.ts';

describe('publicationIn', () => {
  it('is nothing outside the publish profile, whatever PUBLICATION says', () => {
    expect(publicationIn({})).toBeUndefined();
    expect(publicationIn({ GAUNTLET_PROFILE: 'pr', [PUBLICATION]: '/nowhere' })).toBeUndefined();
  });

  it('reads the journal folder in the publish profile, and refuses to go without one', () => {
    const { place, store, candidate } = testStore();
    const env = { GAUNTLET_PROFILE: 'publish', [PUBLICATION]: place };
    expect(publicationIn(env)).toEqual({
      place,
      store,
      candidate: { ...candidate, stage: 'rehearsed' },
    });
    expect(() => publicationIn({ GAUNTLET_PROFILE: 'publish' })).toThrow(/publish-gate\.ts/);
  });
});

describe('readPublication', () => {
  it('refuses a folder that is not a rehearsed publication in a store', () => {
    const empty = mkdtempSync(join(tmpdir(), 'no-publication-'));
    expect(() => readPublication(empty)).toThrow(/is not a rehearsed publication: .*state\.json/);
    const { place, candidate } = testStore();
    const state = (change: object) =>
      writeFileSync(join(place, 'state.json'), JSON.stringify({ ...candidate, ...change }));
    state({ stage: 'prepared' });
    expect(() => readPublication(place)).toThrow('its stage is prepared');
    state({ stage: 'rehearsed', height: 7 });
    expect(() => readPublication(place)).toThrow('it is block 7');
    state({ stage: 'rehearsed' });
    rmSync(join(place, 'rehearsal'), { recursive: true });
    expect(() => readPublication(place)).toThrow('it has no rehearsal/');
  });
});

describe('unchangedPages', () => {
  const POST = 'posts/sample-low-tide.md';
  const pages = (place: string) => {
    const { files, every } = unchangedPages(readPublication(place));
    return { files: [...files].sort(), every };
  };

  it('leaves out the pages of posts and work entries whose document is the same', () => {
    const s = testStore();
    s.edit(
      'posts/second.md',
      () => '---\ntitle: "New"\nsummary: "New"\ndate: 2026-02-01\n---\n\nNew.\n',
    );
    s.edit('work/sample-keeper.md', (text) => text.replace('A fictional job', 'Another job'));
    s.next();
    expect(pages(s.place)).toEqual({
      files: ['posts/sample-low-tide/index.html', 'work/sample-harbour-survey/index.html'],
      every: undefined,
    });
  });

  it.each<[string, (s: ReturnType<typeof testStore>) => void, string]>([
    ['the first publication', () => {}, 'this is the first publication'],
    [
      'a change to site.yml',
      (s) => {
        s.edit('site.yml', (text) => text.replace('tide tables kept', 'tide tables written'));
        s.next();
      },
      'site.json changed',
    ],
    ['another code version', (s) => s.next('d'.repeat(40)), 'the code changed'],
    [
      'a journal without the last publication',
      (s) => {
        s.edit(POST, (text) => `${text}More.\n`);
        s.next();
        rmSync(join(s.store, 'journal/1'), { recursive: true });
      },
      'the journal does not hold the documents of block 1',
    ],
    [
      'a journal whose last publication is not the one in the ledger',
      (s) => {
        s.edit(POST, (text) => `${text}More.\n`);
        s.next();
        writeFileSync(join(s.store, 'journal/1/documents', POST), 'changed since');
      },
      'the journal does not hold the documents of block 1',
    ],
  ])('checks every page on %s', (_, change, every) => {
    const s = testStore();
    change(s);
    expect(pages(s.place)).toEqual({ files: [], every });
  });
});
