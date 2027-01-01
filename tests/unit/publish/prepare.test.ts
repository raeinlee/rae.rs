// Preparing a candidate and the no-op (whitepaper §4.6.2, R-PUB-01, R-PUB-05), and `vpw publish`,
// which runs them. Every store and ledger is a TEST fixture in a temporary folder.

import {
  appendFileSync,
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { type Candidate, prepareCandidate } from '../../../scripts/publish/candidate.ts';
import { defaultIo, main, run, USAGE } from '../../../scripts/publish/cli.ts';
import { parseRecord } from '../../../src/lib/chain/record.ts';
import {
  ADOPTED,
  bareLedger,
  blockFiles,
  contentRootOf,
  testRecords,
  testStore,
} from '../../fixtures/publication.ts';

const POST = 'content/posts/draft-canary.md';
const POST_TEXT =
  '---\ntitle: TEST post\nsummary: A TEST summary.\ndate: 2026-01-15\n---\n\nBody.\n';

/** Runs the command with preparation in this process and a stand-in for the site's build. */
async function publish(argv: string[], built = 0, news?: string) {
  const printed: string[] = [];
  const builds: string[] = [];
  const status = await main(argv, process.cwd(), {
    ...defaultIo,
    print: (line) => printed.push(line),
    enter: async () => ({ code: ADOPTED, home: process.cwd() }),
    newer: async () => news,
    prepare: prepareCandidate,
    rehearse: (_, place) => {
      builds.push(place);
      return built;
    },
  });
  return { status, printed: printed.join('\n'), builds };
}

const stateOf = (store: string, height: number) =>
  JSON.parse(readFileSync(join(store, `journal/${height}/state.json`), 'utf8'));

/** The sample site's root. */
const root = contentRootOf(testStore().store);

/** A store whose ledger's tip is the sample site as it stands, made by `code`. */
function published(code = ADOPTED) {
  const { dir, store } = testStore();
  const ledger = bareLedger(dir, blockFiles(testRecords([{ root, code }])));
  return { store, args: ['publish', store, '--ledger', ledger] };
}

describe('nothing changed', () => {
  it('ends the run and leaves no candidate', async () => {
    const { store, args } = published();
    const { status, printed, builds } = await publish(args);
    expect(status).toBe(0);
    expect(printed).toContain('Nothing to publish');
    expect(builds).toEqual([]);
    expect(readdirSync(join(store, 'journal'))).toEqual([]);
  });

  it('drops the candidate of an edit that was undone', async () => {
    const { store, args } = published();
    writeFileSync(join(store, POST), POST_TEXT);
    expect((await publish(args)).status).toBe(1);
    rmSync(join(store, POST));
    expect((await publish(args)).status).toBe(0);
    expect(readdirSync(join(store, 'journal'))).toEqual([]);
  });
});

describe('something changed', () => {
  it('prepares the next block for a change of content', async () => {
    const { store, args } = published();
    writeFileSync(join(store, POST), POST_TEXT);
    const { status, printed } = await publish(args);
    expect(status).toBe(1);
    expect(printed).toContain('block 2');
    expect(stateOf(store, 2)).toEqual({
      v: 1,
      stage: 'rehearsed',
      height: 2,
      prev: expect.stringMatching(/^0000[0-9a-f]{60}$/),
      code: ADOPTED,
      root: expect.not.stringMatching(root),
    });
    const document = readFileSync(join(store, 'journal/2/documents/posts/draft-canary.md'), 'utf8');
    expect(document).toContain('"title":"TEST post"');
    expect(existsSync(join(store, 'journal/2/content/posts/draft-canary.md'))).toBe(true);
    expect(statSync(join(store, 'journal')).mode & 0o777).toBe(0o700);
  });

  it('prepares the next block for a change of code alone', async () => {
    const { store, args } = published('b'.repeat(40));
    expect((await publish(args)).status).toBe(1);
    expect(stateOf(store, 2)).toMatchObject({ code: ADOPTED, root });
  });

  it('prepares again from the content as it is now', async () => {
    const { store, args } = published();
    writeFileSync(join(store, POST), POST_TEXT);
    await publish(args);
    const first = stateOf(store, 2).root;
    appendFileSync(join(store, POST), 'More.\n');
    await publish(args);
    expect(stateOf(store, 2).root).not.toBe(first);
    expect(readdirSync(join(store, 'journal'))).toEqual(['2']);
  });

  it('never replaces a publication that went further than preparing', async () => {
    const { store, args } = published();
    writeFileSync(join(store, POST), POST_TEXT);
    await publish(args);
    const state = join(store, 'journal/2/state.json');
    writeFileSync(state, JSON.stringify({ ...stateOf(store, 2), stage: 'authorized' }));
    const { status, printed } = await publish(args);
    expect(status).toBe(1);
    expect(printed).toContain('authorized');
    expect(stateOf(store, 2).stage).toBe('authorized');
  });
});

describe('newer versions of the code', () => {
  it('are said, and change nothing', async () => {
    const { store, args } = published();
    const { status, printed } = await publish(args, 0, 'TEST news');
    expect(status).toBe(0);
    expect(printed).toMatch(/^TEST news\nNothing to publish/);
    expect(readFileSync(join(store, 'release.json'), 'utf8')).toContain(ADOPTED);
  });
});

describe('the rehearsal', () => {
  it('builds the candidate where it waits in the journal, and says so', async () => {
    const { store, args } = published('b'.repeat(40));
    const { printed, builds } = await publish(args);
    expect(builds).toEqual([join(store, 'journal/2')]);
    expect(printed).toContain('Rehearsed block 2');
  });

  it("gives the build the ledger's records and a placeholder of the next block's shape", async () => {
    const { store, args } = published('b'.repeat(40));
    await publish(args);
    const at = (height: number) => join(store, `journal/2/ledger/${height}.json`);
    const [tip, next] = [1, 2].map((height) => parseRecord(readFileSync(at(height))));
    const { prev, code, root } = stateOf(store, 2) as Candidate;
    expect(readdirSync(join(store, 'journal/2/ledger')).sort()).toEqual([
      '0.json',
      '1.json',
      '2.json',
    ]);
    expect(next?.header).toEqual({
      v: 1,
      height: 2,
      prev,
      time: tip?.header.time,
      nonce: 0,
      root,
      code,
    });
    expect(next?.sig).toBe('0'.repeat(128));
  });

  it('stops when the site does not build, and the next run may prepare again', async () => {
    const { store, args } = published('b'.repeat(40));
    const { status, printed } = await publish(args, 1);
    expect([status, stateOf(store, 2).stage]).toEqual([1, 'prepared']);
    expect(printed).toContain('did not build');
    await publish(args);
    expect(stateOf(store, 2).stage).toBe('rehearsed');
    expect((await publish(args)).status).toBe(1);
  });
});

describe('refusals leave no candidate', () => {
  it('names a file outside the publishable tree', async () => {
    const { store, args } = published();
    writeFileSync(join(store, 'content/notes.txt'), 'x');
    const { status, printed } = await publish(args);
    expect(status).toBe(1);
    expect(printed).toContain('content/notes.txt');
    expect(readdirSync(join(store, 'journal'))).toEqual([]);
  });

  it('stops on a redacted name in another document', async () => {
    const { store, args } = published();
    const work = readFileSync(join(store, 'content/work/sample-harbour-survey.md'), 'utf8');
    const org = /^org: "(.+)"$/m.exec(work)?.[1];
    expect(org).toBeTruthy();
    writeFileSync(join(store, POST), POST_TEXT.replace('Body.', `With ${org}.`));
    expect((await publish(args)).status).toBe(1);
    expect(readdirSync(join(store, 'journal'))).toEqual([]);
  });

  it('needs a site.yml', async () => {
    const { store, args } = published();
    rmSync(join(store, 'content/site.yml'));
    expect((await publish(args)).printed).toContain('content/site.yml');
  });
});

describe('the command', () => {
  it.each([
    [[]],
    [['adopt', 'store']],
    [['publish']],
    [['publish', 'store']],
    [['publish', 'store', '--ledger']],
    [['publish', '--ledger', 'x']],
    [['publish', 'store', 'other', '--ledger', 'x']],
    [['publish', 'store', '--ledger', 'x', '--record', 'y']],
    [['assemble', 'store', '--ledger', 'x']],
    [['assemble', 'store', '--ledger', 'x', '--record']],
    [['assemble', 'store', '--ledger', 'x', '--other', 'y']],
    [['assemble', 'store', '--ledger', 'x', '--record', 'y', 'z']],
  ])('prints its usage for %j', async (argv) => {
    expect(await publish(argv)).toEqual({ status: 2, printed: USAGE, builds: [] });
  });

  // In this process: the scenarios start the command in its own (publish.feature).
  it('runs from its script with the arguments given', async () => {
    const { argv, exitCode } = process;
    const log = vi.spyOn(console, 'log').mockReturnValue();
    process.argv = ['node', 'scripts/vpw.ts', 'publish'];
    try {
      await import('../../../scripts/vpw.ts');
      expect([process.exitCode, log.mock.calls]).toEqual([2, [[USAGE]]]);
    } finally {
      process.argv = argv;
      process.exitCode = exitCode;
      log.mockRestore();
    }
  });

  it('sets the exit status', async () => {
    const proc = { exitCode: 0 };
    await run(['publish'], process.cwd(), { ...defaultIo, print: () => {} }, proc);
    expect(proc.exitCode).toBe(2);
  });
});
