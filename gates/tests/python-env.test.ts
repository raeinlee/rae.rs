import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadManifests, loadSharedSteps } from '../run.mjs';
import { installEnvironment, PYTHON, pythonIn, VERIFIER } from '../scripts/python-env.ts';

const ROOT = join(import.meta.dirname, '..', '..');

/** A repository that holds only the verifier's requirements. */
function project(): string {
  const root = mkdtempSync(join(tmpdir(), 'python-env-'));
  mkdirSync(join(root, VERIFIER), { recursive: true });
  writeFileSync(join(root, VERIFIER, 'requirements.txt'), 'a==1\n');
  writeFileSync(join(root, VERIFIER, 'requirements-dev.txt'), 'b==1\n');
  return root;
}

/** Runs the install; `status` gives each command's exit code, 0 unless it says otherwise. */
function install(root: string, status: (call: string) => number | null = () => 0) {
  const calls: string[] = [];
  const out: string[] = [];
  const code = installEnvironment({
    root,
    write: (t) => out.push(t),
    run: (command, args) => {
      const call = [command, ...args].join(' ');
      calls.push(call);
      return { status: status(call), output: `output of ${args[2]}\n` };
    },
  });
  return { code, calls, out: out.join('') };
}

describe('installEnvironment', () => {
  it('makes an environment with Python 3.13 and installs only wheels with a pinned hash', () => {
    const root = project();
    const { code, calls } = install(root);
    expect(code).toBe(0);
    expect(calls).toHaveLength(3);
    expect(calls[0]).toBe(`${PYTHON} -I -m venv ${join(pythonIn(root), '..', '..')}`);
    expect(calls[1]).toMatch(/ -I -m pip install .*--require-hashes --only-binary :all: -r /);
    for (const name of ['requirements.txt', 'requirements-dev.txt'])
      expect(calls[1]).toContain(`-r ${join(root, VERIFIER, name)}`);
    expect(calls[2]).toContain('import nacl, pytest, sys');
    expect(pythonIn(root).startsWith(join(root, '.cache', 'tools'))).toBe(true);
  });

  it('reuses a finished environment that still works', () => {
    const root = project();
    install(root);
    const again = install(root);
    expect(again.code).toBe(0);
    expect(again.calls).toHaveLength(1);
    expect(again.calls[0]).toContain('import nacl');
  });

  it('starts over when the environment stopped working or the requirements changed', () => {
    const root = project();
    install(root);
    let first = true;
    const broken = install(root, (call) => {
      if (!call.includes('import nacl') || !first) return 0;
      first = false;
      return null;
    });
    expect(broken.code).toBe(0);
    expect(broken.calls).toHaveLength(4);
    const before = pythonIn(root);
    writeFileSync(join(root, VERIFIER, 'requirements.txt'), 'a==2\n');
    expect(pythonIn(root)).not.toBe(before);
    expect(install(root).calls).toHaveLength(3);
  });

  it('fails when a step fails, and never takes the half-made environment for a finished one', () => {
    const root = project();
    const failed = install(root, (call) => (call.includes(' pip ') ? 1 : 0));
    expect(failed.code).toBe(1);
    expect(failed.out).toContain(
      'python-env: FAIL. Installing the packages ended with exit code 1',
    );
    expect(failed.out).toContain('output of pip');
    expect(install(root).calls).toHaveLength(3);
    const none = install(project(), () => null);
    expect(none.code).toBe(1);
    expect(none.out).toContain(`${PYTHON} could not start`);
  });
});

describe('python-env.ts on the command line', () => {
  /** A python3.13 that makes an environment whose python does nothing and succeeds. */
  const FAKE = [
    '#!/bin/sh',
    'mkdir -p "$4/bin" && printf "#!/bin/sh\\n" > "$4/bin/python" && chmod +x "$4/bin/python"',
    '',
  ].join('\n');
  const cli = (cwd: string, path: string) =>
    spawnSync(process.execPath, [join(ROOT, 'gates/scripts/python-env.ts')], {
      cwd,
      env: { ...process.env, PATH: path },
      encoding: 'utf8',
    });

  it('installs with the python3.13 on the PATH, and fails without one', () => {
    const root = project();
    const bin = join(root, 'bin');
    mkdirSync(bin);
    writeFileSync(join(bin, PYTHON), FAKE);
    chmodSync(join(bin, PYTHON), 0o755);
    const out = cli(root, [bin, process.env.PATH].join(delimiter));
    expect(out.status, out.stdout).toBe(0);
    expect(existsSync(pythonIn(root))).toBe(true);
    rmSync(join(root, '.cache'), { recursive: true });
    expect(cli(root, join(root, 'empty')).status).toBe(1);
  });
});

describe('the gates that run the reference verifier', () => {
  it('are G-KAT and G-CHAIN, and each waits for the environment', () => {
    const dir = join(ROOT, 'gates', 'gauntlet');
    const needing = loadManifests(dir).filter((m) => m.needs?.includes('python'));
    expect(needing.map((m) => m.id)).toEqual(['G-KAT', 'G-CHAIN']);
    expect(loadSharedSteps(join(dir, 'shared')).get('python')?.run).toEqual([
      'pnpm exec node gates/scripts/python-env.ts',
    ]);
    const readme = readFileSync(join(ROOT, VERIFIER, 'README.md'), 'utf8');
    expect(readme).toContain(`${PYTHON} -m venv`);
  });
});
