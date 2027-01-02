// G-CANARY: a planted draft and a planted redacted name must appear nowhere in a build (whitepaper
// §6.1, R-CNT-04, R-CNT-08, ADR-0152). The build is a stand-in; G-PUBLISH runs the real one.

import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { canaryGate, type Planted } from '../scripts/canary.ts';
import { readPublication } from '../scripts/publication.ts';
import { filesIn } from '../scripts/routes.ts';
import { fakeBuild, ROOT, testStore, write } from './publication-store.ts';

/** Every file of a folder with its text, to show that nothing in it changed. */
const snapshot = (dir: string) =>
  filesIn(dir).map((f) => [f, readFileSync(join(dir, f), 'latin1')]);

const PLANTED: Planted = {
  draft: { id: 'canary0a', title: 'Planted draft canary1b' },
  name: 'Planted canary2c Society',
  entry: 'Planted entry canary3d',
};

function setup(build: (place: string, planted: Planted) => void = () => {}, status = 0) {
  const { store, place } = testStore();
  write(join(store, 'content/drafts/posts/real.md'), 'A draft of the owner.');
  const before = snapshot(store);
  const said: string[] = [];
  const resultFile = join(store, '..', 'result.json');
  let built = '';
  let sources = '';
  let draft = '';
  const drafts: string[] = [];
  const io = {
    root: ROOT,
    resultFile,
    write: (t: string) => void said.push(t),
    publication: readPublication(place),
    build: (_: string, journal: string) => {
      built = journal;
      sources = join(journal, '../../content');
      drafts.push(...readdirSync(join(sources, 'drafts/posts')));
      draft = readFileSync(join(sources, 'drafts/posts', drafts[0] as string), 'utf8');
      fakeBuild(journal);
      build(journal, PLANTED);
      return status;
    },
  };
  // Plants of its own, as the command uses, unless the test must know them.
  const code = build.length === 2 ? canaryGate(io, PLANTED) : canaryGate(io);
  expect(snapshot(store)).toEqual(before);
  expect(readdirSync(place).filter((f) => f.startsWith('canary'))).toEqual([]);
  return {
    code,
    place,
    built,
    drafts,
    draft,
    said: said.join(''),
    ...JSON.parse(readFileSync(resultFile, 'utf8')),
  };
}

describe('canaryGate', () => {
  it('passes when neither is in the output, and leaves the store as it was', () => {
    const s = setup();
    expect(s.problems).toEqual([]);
    expect(s.code).toBe(0);
    expect(s.value).toBe('a draft and a redacted name, in 0 place(s) of 16 file(s)');
    expect(s.built.startsWith(s.place)).toBe(true);
    // Its own draft lay where a build could find it, and the owner's was not copied.
    expect(s.drafts).toEqual([expect.stringMatching(/^canary[0-9a-f]{32}\.md$/)]);
    expect(s.draft).toMatch(/^title: "Planted draft canary[0-9a-f]{32}"$/m);
    expect(existsSync(s.built)).toBe(false);
  });

  it('fails when the draft is built, in a file or in an address', () => {
    const s = setup((journal, { draft }) => {
      write(join(journal, 'rehearsal/rss.xml'), `<title>${draft.title.toUpperCase()}</title>`);
      write(join(journal, `rehearsal/posts/${draft.id}/index.html`), 'x');
    });
    expect(s.code).toBe(1);
    expect(s.problems).toEqual([
      expect.stringMatching(/^rehearsal\/posts\/canary0a\/index\.html holds the planted draft\.$/),
      'rehearsal/rss.xml holds the planted draft.',
    ]);
  });

  it('fails when the redacted name is built, even with markup inside it', () => {
    const s = setup((journal, { name }) => {
      write(join(journal, 'rehearsal/a.html'), `<p>${name.replace('anary', '<b>anary</b>')}</p>`);
    });
    expect(s.problems).toEqual(['rehearsal/a.html holds the planted redacted name.']);
  });

  it('fails when the planted work entry never reached the build, which then proves nothing', () => {
    const s = setup((journal) => {
      renameSync(join(journal, 'rehearsal'), join(journal, 'other'));
      cpSync(join(journal, 'other/posts'), join(journal, 'rehearsal/posts'), { recursive: true });
    });
    expect(s.problems).toEqual([
      'The planted work entry is not in the build, so the canary proves nothing.',
    ]);
  });

  it('fails when the build fails', () => {
    const s = setup(() => {}, 1);
    expect(s.code).toBe(1);
    expect(s.problems).toEqual(['The site did not build: block 1 goes no further']);
    expect(s.said).toContain('canary: FAIL.');
  });
});

it('canary.ts on the command line runs under the publish profile only', () => {
  const out = spawnSync(process.execPath, ['gates/scripts/canary.ts'], {
    cwd: ROOT,
    env: { ...process.env, GAUNTLET_PROFILE: 'pr', GATE_RESULT: '' },
    encoding: 'utf8',
  });
  expect([out.status, out.stdout]).toEqual([1, expect.stringContaining('publish profile only')]);
});
