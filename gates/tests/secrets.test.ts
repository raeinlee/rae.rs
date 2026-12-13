import { execFileSync, spawn, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  archiveFor,
  GITLEAKS_CONFIG,
  installGitleaks,
  scanBase,
  secretsGate,
  TOOLS_DIR,
} from '../scripts/secrets.ts';

const ROOT = join(import.meta.dirname, '..', '..');

// A fake key, put together at run time so this file holds no secret for gitleaks to find.
const KEY = ['q7Vd2mX9', 'pL4tR8wZ', '1nB6cK3y', 'H5jF0sGa'].join('');
const LEAK = `export SELFTEST_API_KEY="${KEY}"\n`;

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.invalid',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.invalid',
    },
  }).trim();

function write(root: string, files: Record<string, string>): void {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
}

function commit(root: string, files: Record<string, string>, message = 'change'): string {
  write(root, files);
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '--allow-empty', '-m', message);
  return git(root, 'rev-parse', 'HEAD');
}

/**
 * A repository with the real G-SECRETS config on `master`, a branch `work` checked out from it,
 * and a link to this repository's tool cache, so gitleaks is downloaded once.
 */
function repo(): string {
  const root = mkdtempSync(join(tmpdir(), 'g-secrets-'));
  git(root, 'init', '-q', '-b', 'master');
  mkdirSync(join(root, 'gates'), { recursive: true });
  copyFileSync(join(ROOT, GITLEAKS_CONFIG), join(root, GITLEAKS_CONFIG));
  write(root, { '.gitignore': '.cache/\nreports/\n' });
  commit(root, { 'README.md': 'hello\n' }, 'base');
  git(root, 'checkout', '-q', '-b', 'work');
  mkdirSync(join(root, '.cache'), { recursive: true });
  execFileSync('ln', ['-s', join(ROOT, '.cache', 'tools'), join(root, '.cache', 'tools')]);
  return root;
}

async function run(root: string, env: NodeJS.ProcessEnv = {}) {
  const out: string[] = [];
  const resultFile = join(root, 'result.json');
  const code = await secretsGate({ root, env, resultFile, write: (t) => out.push(t) });
  const text = readFileSync(resultFile, 'utf8');
  return { code, out: out.join(''), text, result: JSON.parse(text) };
}

describe('archiveFor', () => {
  it('names the pinned release archive and its SHA-256 for each supported system', () => {
    expect(archiveFor('linux', 'x64')).toEqual({
      file: 'gitleaks_8.30.1_linux_x64.tar.gz',
      sha256: '551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb',
    });
    expect(archiveFor('darwin', 'arm64').file).toBe('gitleaks_8.30.1_darwin_arm64.tar.gz');
    expect(() => archiveFor('win32', 'x64')).toThrow(/no pinned gitleaks archive for win32-x64/);
  });
});

describe('installGitleaks', () => {
  it('refuses an archive whose checksum does not match, and keeps nothing', async () => {
    const root = mkdtempSync(join(tmpdir(), 'g-secrets-install-'));
    await expect(
      installGitleaks(root, async () => new TextEncoder().encode('not gitleaks')),
    ).rejects.toThrow(/SHA-256 .* does not match the pinned/);
    const again = installGitleaks(root, async () => new TextEncoder().encode('still not'));
    await expect(again).rejects.toThrow(/does not match/);
  });
});

describe('installGitleaks, one folder per run', () => {
  const pinned = archiveFor(process.platform, process.arch);
  const cached = () => readFileSync(join(ROOT, TOOLS_DIR, pinned.file));
  const tools = (root: string) => readdirSync(join(root, TOOLS_DIR)).sort();

  beforeAll(async () => {
    (await installGitleaks(ROOT)).remove();
  }, 120_000);

  it('renames a first download into place, leaving no partial file, and removes its folder', async () => {
    const root = mkdtempSync(join(tmpdir(), 'g-secrets-install-'));
    const gitleaks = await installGitleaks(root, async () => cached());
    expect(execFileSync(gitleaks.binary, ['version'], { encoding: 'utf8' })).toContain('8.30.1');
    const [run1, ...rest] = tools(root).filter((name) => name !== pinned.file);
    expect(run1).toMatch(/^run-/);
    expect(rest).toEqual([]);
    expect(tools(root)).toContain(pinned.file);
    gitleaks.remove();
    expect(tools(root)).toEqual([pinned.file]);
  });

  it('gives each run its own gitleaks, which outlives another run removing its own', async () => {
    const root = mkdtempSync(join(tmpdir(), 'g-secrets-install-'));
    const first = await installGitleaks(root, async () => cached());
    const second = await installGitleaks(root, async () => {
      throw new Error('the archive is cached, so nothing is downloaded');
    });
    expect(second.binary).not.toBe(first.binary);
    second.remove();
    expect(execFileSync(first.binary, ['version'], { encoding: 'utf8' })).toContain('8.30.1');
    first.remove();
  });

  it('leaves neither archive nor partial file when the checksum does not match', async () => {
    const root = mkdtempSync(join(tmpdir(), 'g-secrets-install-'));
    await expect(
      installGitleaks(root, async () => new TextEncoder().encode('not gitleaks')),
    ).rejects.toThrow(/does not match the pinned/);
    expect(tools(root)).toEqual([]);
  });

  describe('from the release, when nothing is cached', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('downloads the pinned archive from its GitHub release', async () => {
      const root = mkdtempSync(join(tmpdir(), 'g-secrets-install-'));
      const urls: string[] = [];
      vi.stubGlobal('fetch', async (url: string) => {
        urls.push(url);
        return new Response(cached());
      });
      (await installGitleaks(root)).remove();
      expect(urls).toEqual([
        `https://github.com/gitleaks/gitleaks/releases/download/v8.30.1/${pinned.file}`,
      ]);
      expect(tools(root)).toEqual([pinned.file]);
    });

    it('fails, keeping nothing, when the download fails', async () => {
      const root = mkdtempSync(join(tmpdir(), 'g-secrets-install-'));
      vi.stubGlobal('fetch', async () => new Response('gone', { status: 404 }));
      await expect(installGitleaks(root)).rejects.toThrow(/failed: HTTP 404/);
      expect(tools(root)).toEqual([]);
    });
  });

  it('removes its folder when extracting fails', async () => {
    const root = mkdtempSync(join(tmpdir(), 'g-secrets-install-'));
    const bin = mkdtempSync(join(tmpdir(), 'g-secrets-tar-'));
    writeFileSync(join(bin, 'tar'), '#!/bin/sh\nexit 2\n', { mode: 0o755 });
    const path = process.env.PATH;
    process.env.PATH = `${bin}:${path}`;
    try {
      await expect(installGitleaks(root, async () => cached())).rejects.toThrow(/tar/);
    } finally {
      process.env.PATH = path;
    }
    expect(tools(root)).toEqual([pinned.file]);
  });
});

describe('secretsGate fails closed when gitleaks misbehaves', () => {
  /** Runs the gate with a stand-in for tar that installs `gitleaks` as the given script. */
  async function withGitleaks(script: string) {
    const root = repo();
    commit(root, { 'src/a.ts': 'export const a = 1;\n' });
    const bin = mkdtempSync(join(tmpdir(), 'g-secrets-tar-'));
    writeFileSync(join(bin, 'gitleaks.sh'), `#!/bin/sh\n${script}\n`);
    // Called as: tar -xzf <archive> -C <folder> gitleaks
    writeFileSync(
      join(bin, 'tar'),
      `#!/bin/sh\ncp "${join(bin, 'gitleaks.sh')}" "$4/gitleaks"\nchmod +x "$4/gitleaks"\n`,
      { mode: 0o755 },
    );
    const path = process.env.PATH;
    process.env.PATH = `${bin}:${path}`;
    try {
      return await run(root);
    } finally {
      process.env.PATH = path;
    }
  }

  it('fails when gitleaks writes no report', async () => {
    const { code, result } = await withGitleaks('exit 0');
    expect(code).toBe(1);
    expect(result.problems).toEqual(['Error: gitleaks wrote no report (exit code 0).']);
  });

  it('fails when gitleaks exits with an error but reports no finding', async () => {
    const { code, result } = await withGitleaks(
      `for a in "$@"; do case "$a" in --report-path=*) echo '[]' > "\${a#--report-path=}";; esac; done\nexit 2`,
    );
    expect(code).toBe(1);
    expect(result.problems).toEqual(['gitleaks exited with code 2.']);
  });
});

describe('scanBase', () => {
  const event = (data: object) => {
    const file = join(mkdtempSync(join(tmpdir(), 'event-')), 'event.json');
    writeFileSync(file, JSON.stringify(data));
    return file;
  };

  it("scans a pull request's commits from its base", () => {
    const root = repo();
    const base = git(root, 'rev-parse', 'master');
    const path = event({ pull_request: { base: { sha: base } } });
    expect(scanBase(root, { GITHUB_EVENT_PATH: path })).toBe(base);
  });

  it("scans a push's new commits, or every commit when the branch is new", () => {
    const root = repo();
    const before = git(root, 'rev-parse', 'master');
    expect(scanBase(root, { GITHUB_EVENT_PATH: event({ before }) })).toBe(before);
    const zero = '0'.repeat(40);
    expect(scanBase(root, { GITHUB_EVENT_PATH: event({ before: zero }) })).toBeNull();
  });

  it('scans from where the branch left master, outside CI', () => {
    const root = repo();
    const base = git(root, 'rev-parse', 'master');
    commit(root, { 'a.txt': 'a\n' });
    expect(scanBase(root, {})).toBe(base);
  });
});

describe('secretsGate, with the real gitleaks', () => {
  beforeAll(async () => {
    (await installGitleaks(ROOT)).remove();
  }, 120_000);

  it('passes a branch with no secrets', async () => {
    const root = repo();
    commit(root, { 'src/a.ts': 'export const a = 1;\n' });
    const { code, out, result } = await run(root);
    expect(code).toBe(0);
    expect(out).toContain('secrets: PASS.');
    expect(result.metrics.findings).toBe(0);
  });

  it("fails a secret in the branch's commits, naming file and commit but never the secret", async () => {
    const root = repo();
    const sha = commit(root, { 'scripts/deploy.sh': LEAK });
    const { code, out, text, result } = await run(root);
    expect(code).toBe(1);
    expect(result.findings).toEqual([
      { rule: 'generic-api-key', file: 'scripts/deploy.sh', line: 1, commit: sha.slice(0, 7) },
    ]);
    expect(out).toContain(`scripts/deploy.sh:1 generic-api-key, in commit ${sha.slice(0, 7)}.`);
    expect(out).not.toContain(KEY);
    expect(text).not.toContain(KEY);
  });

  it('fails a secret committed and then removed, which history still holds', async () => {
    const root = repo();
    commit(root, { 'scripts/deploy.sh': LEAK });
    commit(root, { 'scripts/deploy.sh': 'export SELFTEST_API_KEY="$FROM_ENV"\n' });
    expect((await run(root)).code).toBe(1);
  });

  it('fails a secret in uncommitted changes and new files', async () => {
    const staged = repo();
    write(staged, { 'notes/key.txt': LEAK });
    const { code, result } = await run(staged);
    expect(code).toBe(1);
    expect(result.findings[0]).toMatchObject({ file: 'notes/key.txt', commit: 'uncommitted' });
  });

  it('ignores secrets committed before the branch left master', async () => {
    const root = repo();
    git(root, 'checkout', '-q', 'master');
    commit(root, { 'old.sh': LEAK });
    git(root, 'checkout', '-q', '-b', 'later');
    commit(root, { 'b.txt': 'b\n' });
    expect((await run(root)).code).toBe(0);
  });

  it('scans the whole history for a push that creates a branch', async () => {
    const root = repo();
    git(root, 'checkout', '-q', 'master');
    commit(root, { 'old.sh': LEAK });
    const file = join(mkdtempSync(join(tmpdir(), 'event-')), 'event.json');
    writeFileSync(file, JSON.stringify({ before: '0'.repeat(40) }));
    const { code, out } = await run(root, { GITHUB_EVENT_PATH: file });
    expect(code).toBe(1);
    expect(out).toContain('in the whole history');
  });

  it('allows fake secrets in gates/selftest/ only', async () => {
    const root = repo();
    commit(root, { 'gates/selftest/G-SECRETS--x.patch': LEAK });
    expect((await run(root)).code).toBe(0);
  });

  describe('the TEST key (whitepaper §4.4.11, ADR-0103)', () => {
    const TEST_KEY_FILE = 'tests/fixtures/chain/test-key.json';
    // The public TEST seed of §4.4.11, SHA-256("vpw-test-seed-v1"), split so this file holds it
    // in no form gitleaks could match.
    const SEED = ['52ac5c7bd81d4bb2', 'cab35862118be2fd', '4c591a412f82746b', 'a6752153282b1eb5'];
    const keyFile = (seed: string) => `{"label":"TEST","secretKey":"${seed}"}\n`;
    const other = [...SEED].reverse().join('');

    it('allows the TEST seed in the TEST-key file', async () => {
      const root = repo();
      commit(root, { [TEST_KEY_FILE]: keyFile(SEED.join('')) });
      expect((await run(root)).code).toBe(0);
    });

    it('fails the TEST seed in any other file', async () => {
      const root = repo();
      commit(root, { 'tests/fixtures/chain/other.json': keyFile(SEED.join('')) });
      expect((await run(root)).code).toBe(1);
    });

    it('fails any other key in the TEST-key file', async () => {
      const root = repo();
      commit(root, { [TEST_KEY_FILE]: keyFile(other) });
      expect((await run(root)).code).toBe(1);
    });
  });

  it('ignores every way to allow a secret except gates/gitleaks.toml', async () => {
    const root = repo();
    const first = commit(root, { 'scripts/deploy.sh': `${LEAK.trim()} # gitleaks:allow\n` });
    const fingerprint = `${first}:scripts/deploy.sh:generic-api-key:1`;
    commit(root, {
      '.gitleaksignore': `${fingerprint}\n`,
      '.gitleaks.toml': "[[allowlists]]\npaths = ['''.*''']\n",
    });
    const { code, result } = await run(root, {
      GITLEAKS_CONFIG: join(root, '.gitleaks.toml'),
    });
    expect(code).toBe(1);
    expect(result.problems).toContain(
      '.gitleaksignore switches findings off. G-SECRETS allows exceptions only in gates/gitleaks.toml.',
    );
  });

  it('reports the secret even when .gitleaksignore is not committed', async () => {
    const root = repo();
    commit(root, { 'scripts/deploy.sh': LEAK });
    write(root, { '.gitleaksignore': 'anything\n' });
    const { result } = await run(root);
    expect(result.problems).toHaveLength(2);
  });

  it('runs directly, as its manifest starts it', () => {
    const root = repo();
    commit(root, { 'scripts/deploy.sh': LEAK });
    const out = spawnSync(process.execPath, [join(ROOT, 'gates/scripts/secrets.ts')], {
      cwd: root,
      env: { ...process.env, GATE_RESULT: '', GITHUB_EVENT_PATH: '' },
      encoding: 'utf8',
    });
    expect(out.status).toBe(1);
    expect(out.stdout).toContain('secrets: FAIL.');
  });

  it("removes the run's gitleaks folder after a pass, a fail and an error", async () => {
    const pinned = archiveFor(process.platform, process.arch);
    const own = (root: string) => {
      // Its own tool cache, not the shared link, so other runs' folders don't show here.
      rmSync(join(root, '.cache', 'tools'));
      mkdirSync(join(root, TOOLS_DIR), { recursive: true });
      copyFileSync(join(ROOT, TOOLS_DIR, pinned.file), join(root, TOOLS_DIR, pinned.file));
      return root;
    };
    const tools = (root: string) => readdirSync(join(root, TOOLS_DIR));

    const passing = own(repo());
    commit(passing, { 'src/a.ts': 'export const a = 1;\n' });
    expect((await run(passing)).code).toBe(0);
    expect(tools(passing)).toEqual([pinned.file]);

    const failing = own(repo());
    commit(failing, { 'scripts/deploy.sh': LEAK });
    expect((await run(failing)).code).toBe(1);
    expect(tools(failing)).toEqual([pinned.file]);

    const broken = own(repo());
    const event = join(broken, 'event.json');
    writeFileSync(event, 'not json');
    const { code, result } = await run(broken, { GITHUB_EVENT_PATH: event });
    expect(code).toBe(1);
    expect(result.problems[0]).toMatch(/JSON/);
    expect(tools(broken)).toEqual([pinned.file]);
  });

  it('lets two runs at once, sharing .cache/tools, each finish with the right result', async () => {
    const clean = repo();
    commit(clean, { 'src/a.ts': 'export const a = 1;\n' });
    const leaky = repo();
    const sha = commit(leaky, { 'scripts/deploy.sh': LEAK });
    const first = startPaused(clean, 'after');
    const second = startPaused(leaky, 'before');
    const codes: (number | null)[] = [];
    try {
      // The first run has gitleaks extracted and is about to run it; the second then starts its
      // own install and is held just before it extracts. The first finishes before the second
      // goes on.
      await first.ready();
      second.start();
      await second.ready();
      first.go();
      codes.push(await first.done);
    } finally {
      first.go();
      second.go();
    }
    codes.push(await second.done);
    expect(codes).toEqual([0, 1]);
    expect(second.result().findings).toEqual([
      { rule: 'generic-api-key', file: 'scripts/deploy.sh', line: 1, commit: sha.slice(0, 7) },
    ]);
  });
});

/**
 * Starts the gate as its manifest does, with a stand-in for tar that holds the run until go() is
 * called: after extracting gitleaks ('after') or before extracting it ('before'). This makes two
 * runs overlap the same way every time.
 */
function startPaused(root: string, pause: 'after' | 'before') {
  const bin = mkdtempSync(join(tmpdir(), 'g-secrets-tar-'));
  const realTar = execFileSync('sh', ['-c', 'command -v tar'], { encoding: 'utf8' }).trim();
  writeFileSync(
    join(bin, 'tar'),
    [
      '#!/bin/sh',
      `if [ "$TAR_PAUSE" = after ]; then "${realTar}" "$@" || exit $?; fi`,
      ': > "$TAR_READY"',
      'while [ ! -e "$TAR_GO" ]; do sleep 0.05; done',
      `if [ "$TAR_PAUSE" = before ]; then exec "${realTar}" "$@"; fi`,
      '',
    ].join('\n'),
    { mode: 0o755 },
  );
  const ready = join(bin, 'ready');
  const go = join(bin, 'go');
  const resultFile = join(root, 'result.json');
  let resolveDone: (code: number | null) => void = () => undefined;
  const done = new Promise<number | null>((resolve) => {
    resolveDone = resolve;
  });
  const start = () => {
    const child = spawn(process.execPath, [join(ROOT, 'gates/scripts/secrets.ts')], {
      cwd: root,
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH}`,
        TAR_PAUSE: pause,
        TAR_READY: ready,
        TAR_GO: go,
        GATE_RESULT: resultFile,
        GITHUB_EVENT_PATH: '',
      },
      stdio: 'ignore',
    });
    child.on('exit', (code) => resolveDone(code));
  };
  if (pause === 'after') start();
  return {
    start,
    ready: async () => {
      for (let waited = 0; !existsSync(ready); waited += 50) {
        if (waited > 20_000) throw new Error(`The ${pause} run never reached tar.`);
        await new Promise((r) => setTimeout(r, 50));
      }
    },
    go: () => writeFileSync(go, ''),
    done,
    result: () => JSON.parse(readFileSync(resultFile, 'utf8')),
  };
}
