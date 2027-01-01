// `vpw adopt` and what publishing says about newer versions (whitepaper §4.6.4, R-PUB-06, R-PUB-04,
// ADR-0154). Stores are TEST fixtures in temporary folders, the public repository is a local one, and
// GitHub's answer and the preview are stand-ins.

import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { askOwner } from '../../../scripts/publish/adopt.ts';
import { defaultIo, main, type PublishIo, USAGE } from '../../../scripts/publish/cli.ts';
import { NotEligible } from '../../../scripts/publish/eligibility.ts';
import { extractOf, makeExtract, unusable } from '../../../scripts/publish/extract.ts';
import { newerVersion } from '../../../scripts/publish/newer.ts';
import type { Running } from '../../../src/lib/preview/server.ts';
import { ADOPTED, codeRepository, commitAll, git, testStore } from '../../fixtures/publication.ts';

const release = (store: string) => readFileSync(join(store, 'release.json'), 'utf8');
const BEFORE = JSON.stringify({ code: ADOPTED });

function setup(change: Partial<PublishIo> = {}) {
  const { store } = testStore();
  const { remote, code } = codeRepository({ 'site.txt': 'TEST\n' });
  const printed: string[] = [];
  const events: string[] = [];
  const io: PublishIo = {
    ...defaultIo,
    remote,
    print: (line) => printed.push(line),
    green: async (sha) => void events.push(`green ${sha}`),
    install: (place) => void events.push(`install ${place}`),
    preview: async (argv, place) => {
      events.push(`preview ${argv.join(' ')} with ${place}`);
      return { port: 1, close: async () => void events.push('close') } as Running;
    },
    ask: async () => {
      events.push(`ask, with ${release(store)}`);
      return 'adopt';
    },
    ...change,
  };
  const adopt = (sha = code, ...more: string[]) => main(['adopt', sha, store, ...more], '/', io);
  return { store, remote, code, printed, events, adopt, place: extractOf(store, code) };
}

describe('adopting', () => {
  it('checks, extracts, previews and asks, and only then records the version', async () => {
    const { store, code, printed, events, adopt, place } = setup();
    expect(await adopt(code, '--port', '0')).toBe(0);
    expect(events).toEqual([
      `green ${code}`,
      `install ${place}`,
      `preview ${store} --port 0 with ${place}`,
      `ask, with ${BEFORE}`,
      'close',
    ]);
    expect(release(store)).toBe(JSON.stringify({ code }));
    expect(readdirSync(store).filter((name) => name.startsWith('release'))).toEqual([
      'release.json',
    ]);
    expect(printed.at(-1)).toContain(`Adopted ${code}`);
  });

  it('is how a store gets its first version', async () => {
    const { store, code, adopt } = setup({ ask: async () => ' adopt\n' });
    rmSync(join(store, 'release.json'));
    expect(await adopt()).toBe(0);
    expect(release(store)).toBe(JSON.stringify({ code }));
  });

  const stop = async () => {
    throw new NotEligible('TEST not green');
  };
  it.each<[string, Partial<PublishIo>, string]>([
    ['the commit is not eligible', { green: stop }, 'TEST not green'],
    [
      'the check could not be made',
      { green: () => Promise.reject(new Error('TEST no network')) },
      'TEST no network',
    ],
    ['the repository cannot be read', { remote: '/nowhere' }, 'could not be read'],
    [
      'installing fails',
      {
        install: () => {
          throw new Error('TEST install');
        },
      },
      'TEST install',
    ],
    ['the preview does not build', { preview: async () => 1 }, 'did not render'],
    [
      'the preview cannot start',
      { preview: () => Promise.reject(new Error('TEST port in use')) },
      'TEST port in use',
    ],
    ['the owner answers anything else', { ask: async () => 'yes' }, 'Nothing was adopted'],
    ['the owner answers nothing', { ask: async () => '' }, 'Nothing was adopted'],
  ])('leaves the old version when %s', async (_, change, message) => {
    const { store, printed, adopt } = setup(change);
    expect(await adopt()).toBe(1);
    expect(release(store)).toBe(BEFORE);
    expect(printed.join('\n')).toContain(message);
  });

  it('leaves the old version when the extract changed under the preview', async () => {
    const found = setup({
      ask: async () => {
        writeFileSync(join(found.place, 'site.txt'), 'changed');
        return 'adopt';
      },
    });
    expect(await found.adopt()).toBe(1);
    expect(release(found.store)).toBe(BEFORE);
    expect(found.printed.at(-1)).toContain('was changed');
  });

  it('downloads nothing for a commit whose check is not green', async () => {
    const { adopt, store } = setup({ green: stop });
    await adopt();
    expect(existsSync(join(store, 'workspace'))).toBe(false);
  });

  it.each(['abc1234', 'A'.repeat(40), `${'a'.repeat(40)}\n`, 'master', `${'a'.repeat(41)}`])(
    'takes only a full commit id, not %j',
    async (sha) => {
      const { printed, events, adopt } = setup();
      expect(await adopt(sha)).toBe(2);
      expect(printed.join()).toContain('40 lowercase hex');
      expect(events).toEqual([]);
    },
  );

  it('needs a store with content', async () => {
    const { store, code, printed, events, adopt } = setup();
    rmSync(join(store, 'content'), { recursive: true });
    expect(await adopt(code)).toBe(1);
    expect(printed.join()).toContain('content');
    expect(events).toEqual([]);
  });

  it.each([
    [['adopt', ADOPTED]],
    [['adopt', ADOPTED, 'store', 'more']],
    [['adopt', ADOPTED, 'store', '--port']],
    [['adopt', ADOPTED, 'store', '--ledger', 'x']],
  ])('prints its usage for %j', async (argv) => {
    const printed: string[] = [];
    const io = { ...defaultIo, print: (line: string) => printed.push(line) };
    expect(await main(argv, '/', io)).toBe(2);
    expect(printed).toEqual([USAGE]);
  });
});

describe('a command that publishes', () => {
  it('ends with the status of the adopted code it handed over to, and does nothing itself', async () => {
    const io: PublishIo = {
      ...defaultIo,
      print: () => {},
      enter: async () => 5,
      prepare: () => {
        throw new Error('prepared here');
      },
    };
    expect(await main(['publish', 'store', '--ledger', 'x'], '/', io)).toBe(5);
  });

  it('refuses a store that adopted nothing', async () => {
    const { store } = testStore();
    rmSync(join(store, 'release.json'));
    await expect(defaultIo.enter(store, [])).rejects.toThrow(/Adopt a version/);
  });

  it('goes on without news when there is no extract to look from', async () => {
    const { store } = testStore();
    expect(await defaultIo.newer(store, ADOPTED)).toContain('could not be looked for');
  });
});

describe("the owner's answer", () => {
  it('is the line they type', async () => {
    const input = new PassThrough();
    const answer = askOwner('TEST? ', input, new PassThrough());
    input.write('adopt\n');
    expect(await answer).toBe('adopt');
  });

  it('is nothing when the input ends first', async () => {
    const input = new PassThrough();
    const answer = askOwner('TEST? ', input, new PassThrough());
    input.end();
    expect(await answer).toBe('');
  });
});

describe('newer versions', () => {
  function adopted() {
    const found = setup();
    makeExtract(found.store, found.code, { remote: found.remote, install: () => {} });
    const commit = (n: number) => commitAll(found.remote, `TEST ${n}`);
    return { ...found, commit, look: newerVersion.bind(null, found.place, found.code) };
  }
  const green = async () => {};

  it('are not mentioned when there is none', async () => {
    const { look } = adopted();
    expect(await look(() => Promise.reject(new Error('asked')))).toBeUndefined();
  });

  it('are reported as the newest eligible one, and the extract stays clean', async () => {
    const { look, commit, place, code } = adopted();
    const first = commit(1);
    const second = commit(2);
    expect(await look(green)).toContain(second);
    const onlyFirst = async (sha: string) => {
      if (sha !== first) throw new NotEligible('TEST');
    };
    expect(await look(onlyFirst)).toContain(first);
    expect(unusable(place, code)).toBeUndefined();
  });

  it('are looked at ten at most, newest first', async () => {
    const { look, commit } = adopted();
    const commits = Array.from({ length: 11 }, (_, n) => commit(n));
    const asked: string[] = [];
    const said = await look(async (sha) => {
      asked.push(sha);
      throw new NotEligible('TEST');
    });
    expect(asked).toEqual(commits.slice(1).reverse());
    expect(said).toContain('none of the 10 newest');
  });

  it('never stop anything when they could not be looked for', async () => {
    const { look, commit, remote } = adopted();
    commit(1);
    expect(await look(() => Promise.reject(new Error('TEST rate limit')))).toMatch(
      /could not be looked for.*TEST rate limit/,
    );
    git(remote, 'branch', '--move', 'master', 'other');
    expect(await look(green)).toContain('could not be looked for');
  });
});
