import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  guardedChanges,
  isGuarded,
  LABEL,
  parseNameStatus,
  readPullRequest,
  reasonFor,
  snapshotGate,
  snapshotProblems,
} from '../scripts/snapshots.ts';
import { gitRepo } from './git-repo.ts';

describe('isGuarded', () => {
  it.each([
    ['golden', 'tests/golden/__snapshots__/bits/abc.txt'],
    ['golden', 'tests/golden/fingerprint/__snapshots__/svg.test.ts.snap'],
    ['visual', 'tests/e2e/visual.spec.ts-snapshots/home-chromium-linux.png'],
    ['visual', 'tests/e2e/pages/visual.spec.ts-snapshots/404-webkit-linux.png'],
  ] as const)('guards a %s file: %s', (kind, path) => {
    expect(isGuarded(kind, path)).toBe(true);
  });

  it.each([
    ['golden', 'tests/golden/bits.golden.test.ts'],
    ['golden', 'tests/unit/__snapshots__/a.txt'],
    ['golden', 'tests/e2e/visual.spec.ts-snapshots/home.png'],
    ['visual', 'tests/golden/__snapshots__/a.txt'],
    ['visual', 'tests/e2e/visual.spec.ts'],
    ['visual', 'tests/unit/a-snapshots/x.png'],
  ] as const)('leaves a %s check alone for %s', (kind, path) => {
    expect(isGuarded(kind, path)).toBe(false);
  });
});

describe('parseNameStatus', () => {
  it('reads git diff --name-status -z output, renames and copies included', () => {
    const z = ['M', 'a.txt', 'A', 'b.txt', 'D', 'c.txt', 'R087', 'old.txt', 'new.txt', 'T', 'd'];
    expect(parseNameStatus(`${z.join('\0')}\0`)).toEqual([
      { status: 'M', path: 'a.txt' },
      { status: 'A', path: 'b.txt' },
      { status: 'D', path: 'c.txt' },
      { status: 'R', path: 'new.txt', from: 'old.txt' },
      { status: 'T', path: 'd' },
    ]);
  });

  it('reads nothing from an empty diff', () => {
    expect(parseNameStatus('')).toEqual([]);
  });
});

describe('guardedChanges', () => {
  const snap = 'tests/golden/__snapshots__/x.txt';

  it('counts changed, deleted and type-changed snapshots, and the old name of a renamed one', () => {
    expect(
      guardedChanges('golden', [
        { status: 'M', path: snap },
        { status: 'D', path: 'tests/golden/__snapshots__/gone.txt' },
        { status: 'T', path: 'tests/golden/__snapshots__/link.txt' },
        { status: 'R', path: 'tests/golden/moved.txt', from: 'tests/golden/__snapshots__/old.txt' },
      ]),
    ).toEqual([
      snap,
      'tests/golden/__snapshots__/gone.txt',
      'tests/golden/__snapshots__/link.txt',
      'tests/golden/__snapshots__/old.txt',
    ]);
  });

  it('lets new snapshots through, including a copy and the new name of a rename', () => {
    expect(
      guardedChanges('golden', [
        { status: 'A', path: snap },
        { status: 'C', path: 'tests/golden/__snapshots__/copy.txt', from: snap },
        { status: 'R', path: 'tests/golden/__snapshots__/new.txt', from: 'tests/golden/a.txt' },
      ]),
    ).toEqual([]);
  });

  it('ignores changes to other files', () => {
    expect(guardedChanges('golden', [{ status: 'M', path: 'src/lib/crypto/bits.ts' }])).toEqual([]);
  });
});

describe('reasonFor', () => {
  const path = 'tests/golden/__snapshots__/bits/abc.txt';

  it.each([
    `${path}: the grid now starts at row 0`,
    `- ${path}: the grid now starts at row 0`,
    `* \`${path}\`: reason`,
    `  - \`${path}\` — reason`,
    `${path} - reason`,
  ])('finds the reason in %j', (line) => {
    expect(reasonFor(`Intro\n\n${line}\n\nMore`, path)).not.toBeNull();
  });

  it('returns the reason text', () => {
    expect(reasonFor(`- \`${path}\`: grid drawn from bit 0`, path)).toBe('grid drawn from bit 0');
  });

  it.each([
    '',
    `${path}`,
    `${path}:`,
    `${path}:   `,
    `See ${path}: reason`,
    `${path}x: reason`,
    'tests/golden/__snapshots__/bits/abc.txt.bak: reason',
  ])('finds no reason in %j', (body) => {
    expect(reasonFor(body, path)).toBeNull();
  });

  it('reads the path literally, not as a pattern', () => {
    expect(
      reasonFor('tests/golden/__snapshots__/a+b.txt: why', 'tests/golden/__snapshots__/a+b.txt'),
    ).toBe('why');
    expect(
      reasonFor('tests/golden/__snapshots__/aab.txt: why', 'tests/golden/__snapshots__/a+b.txt'),
    ).toBeNull();
  });

  it('accepts Windows line endings', () => {
    expect(reasonFor(`${path}: why\r\nnext`, path)).toBe('why');
  });
});

describe('snapshotProblems', () => {
  const a = 'tests/golden/__snapshots__/a.txt';
  const b = 'tests/golden/__snapshots__/b.txt';

  it('passes when nothing guarded changed', () => {
    expect(snapshotProblems('golden', [], [], '')).toEqual([]);
  });

  it('fails without the label, naming each file', () => {
    expect(snapshotProblems('golden', [a], [], `${a}: why`)).toEqual([
      `1 golden snapshot changed or deleted without the "${LABEL}" label: ${a}`,
    ]);
  });

  it('fails for each file without a one-line reason, even with the label', () => {
    expect(snapshotProblems('golden', [a, b], [LABEL], `${a}: why`)).toEqual([
      `${b}: changed or deleted without a one-line reason in the PR description ("${b}: <reason>").`,
    ]);
  });

  it('passes with the label and a reason for every file', () => {
    expect(snapshotProblems('visual', [a, b], ['other', LABEL], `${a}: one\n${b}: two`)).toEqual(
      [],
    );
  });

  it('names the kind in the message', () => {
    expect(snapshotProblems('visual', [a, b], [], `${a}: x\n${b}: y`)[0]).toMatch(
      /^2 visual baselines changed or deleted/,
    );
  });
});

describe('readPullRequest', () => {
  const event = (data: unknown) => {
    const root = gitRepo({});
    const path = join(root, 'event.json');
    writeFileSync(path, JSON.stringify(data));
    return path;
  };

  it('reads the labels, description and base commit of a pull request event', () => {
    const path = event({
      pull_request: {
        labels: [{ name: 'snapshot-update' }, { name: 'x' }],
        body: 'Why',
        base: { sha: 'abc123' },
      },
    });
    expect(readPullRequest(path)).toEqual({
      labels: ['snapshot-update', 'x'],
      body: 'Why',
      baseSha: 'abc123',
    });
  });

  it('treats a missing description as empty', () => {
    const path = event({ pull_request: { labels: [], body: null, base: { sha: 'abc' } } });
    expect(readPullRequest(path)).toEqual({ labels: [], body: '', baseSha: 'abc' });
  });

  it('reads an event without labels or a base as having none', () => {
    expect(readPullRequest(event({ pull_request: { body: 'x' } }))).toEqual({
      labels: [],
      body: 'x',
      baseSha: null,
    });
  });

  it('returns null outside a pull request', () => {
    expect(readPullRequest(undefined)).toBeNull();
    expect(readPullRequest(event({ ref: 'refs/heads/master' }))).toBeNull();
  });
});

describe('snapshotGate', () => {
  const snap = 'tests/golden/__snapshots__/bits/abc.txt';

  /** A repo with a master branch holding the snapshot, checked out on a feature branch. */
  function repo(): string {
    const root = gitRepo({ [snap]: 'old\n', 'src/a.ts': 'export {};\n' });
    const git = (...args: string[]) => execFileSync('git', args, { cwd: root });
    git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'base');
    git('branch', '-M', 'master');
    git('checkout', '-qb', 'feature');
    return root;
  }

  function run(root: string, env: NodeJS.ProcessEnv = {}, resultFile = true) {
    let output = '';
    const result = join(root, 'result.json');
    const status = snapshotGate('golden', {
      root,
      env,
      resultFile: resultFile ? result : undefined,
      write: (text) => {
        output += text;
      },
    });
    return { status, output, result };
  }

  const prEvent = (root: string, labels: string[], body: string) => {
    const base = execFileSync('git', ['rev-parse', 'master'], { cwd: root, encoding: 'utf8' });
    const path = join(root, '..', `${root.split('/').pop()}-event.json`);
    writeFileSync(
      path,
      JSON.stringify({
        pull_request: {
          labels: labels.map((name) => ({ name })),
          body,
          base: { sha: base.trim() },
        },
      }),
    );
    return { GITHUB_EVENT_PATH: path };
  };

  it('passes when no snapshot changed', () => {
    const root = repo();
    writeFileSync(join(root, 'src/a.ts'), 'export const a = 1;\n');
    const { status, output } = run(root);
    expect(status).toBe(0);
    expect(output).toContain('snapshots (golden): PASS. no golden snapshot changed');
  });

  it('passes when a snapshot is added', () => {
    const root = repo();
    const added = 'tests/golden/__snapshots__/bits/new.txt';
    mkdirSync(dirname(join(root, added)), { recursive: true });
    writeFileSync(join(root, added), 'new\n');
    execFileSync('git', ['add', added], { cwd: root });
    expect(run(root).status).toBe(0);
  });

  it('fails locally on a changed snapshot, uncommitted changes included', () => {
    const root = repo();
    writeFileSync(join(root, snap), 'new\n');
    const { status, output } = run(root);
    expect(status).toBe(1);
    expect(output).toContain(`without the "${LABEL}" label: ${snap}`);
  });

  it('fails on a deleted snapshot', () => {
    const root = repo();
    rmSync(join(root, snap));
    expect(run(root).status).toBe(1);
  });

  it('in a pull request, fails without the label and passes with it and a reason', () => {
    const root = repo();
    writeFileSync(join(root, snap), 'new\n');
    expect(run(root, prEvent(root, [], `${snap}: the grid changed`)).status).toBe(1);
    expect(run(root, prEvent(root, [LABEL], 'no reason here')).status).toBe(1);
    const { status, output } = run(root, prEvent(root, [LABEL], `- \`${snap}\`: the grid changed`));
    expect(status).toBe(0);
    expect(output).toContain('1 golden snapshot changed, each with the label and a reason');
  });

  it('adds its findings to the result another step of the gate wrote', () => {
    const root = repo();
    writeFileSync(join(root, snap), 'new\n');
    const result = join(root, 'result.json');
    writeFileSync(result, JSON.stringify({ value: '3/3 tests passed', problems: ['earlier'] }));
    run(root);
    expect(JSON.parse(readFileSync(result, 'utf8'))).toEqual({
      value: '3/3 tests passed; 1 golden snapshot changed without the label',
      problems: [
        'earlier',
        `1 golden snapshot changed or deleted without the "${LABEL}" label: ${snap}`,
        `${snap}: changed or deleted without a one-line reason in the PR description ("${snap}: <reason>").`,
      ],
      snapshots: { changed: [snap], labelled: false },
    });
  });

  it('writes a result of its own when no step wrote one, and none when asked for none', () => {
    const root = repo();
    run(root);
    expect(JSON.parse(readFileSync(join(root, 'result.json'), 'utf8'))).toEqual({
      value: 'no golden snapshot changed',
      problems: [],
      snapshots: { changed: [], labelled: false },
    });
    rmSync(join(root, 'result.json'));
    run(root, {}, false);
    expect(() => readFileSync(join(root, 'result.json'))).toThrow();
  });

  it('fails when it cannot find a base to compare with', () => {
    const root = gitRepo({ 'a.txt': 'a\n' });
    const { status, output } = run(root);
    expect(status).toBe(1);
    expect(output).toContain('no base to compare with');
  });
});

describe('snapshotGate arguments', () => {
  it('exits 2 and prints the usage unless the kind is golden or visual', () => {
    let output = '';
    const io = {
      root: '/nowhere',
      env: {},
      resultFile: undefined,
      write: (t: string) => {
        output += t;
      },
    };
    expect(snapshotGate(undefined, io)).toBe(2);
    expect(snapshotGate('gold', io)).toBe(2);
    expect(output).toContain('usage: node gates/scripts/snapshots.ts <golden|visual>');
  });
});
