// The reference verifier's Python environment, for G-KAT and G-CHAIN. Owner-controlled
// (whitepaper §2.4, §6.1, R-CRY-18; ADR-0151).
//
//   node gates/scripts/python-env.ts   run by the runner's "python" shared step
//
// Makes an environment with Python 3.13, the version the pinned hashes cover, and installs the
// packages tools/reference-verifier/ pins: wheels only, each with a pinned hash. It is kept in
// .cache/tools, which CI caches and G-SELF's worktrees share, in a folder named after the
// requirements, so a changed requirement gets a new one. A kept environment is used only if it
// was finished and still starts. Any failure fails the step, and with it every gate that needs it.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const VERIFIER = 'tools/reference-verifier';
/** The interpreter, as setup-python and a developer's installation name it. */
export const PYTHON = 'python3.13';
const ENVIRONMENTS = '.cache/tools/reference-verifier';
/** Written last, so a half-made environment is never taken for a finished one. */
const FINISHED = 'finished';
/** Isolated, so that no variable and no file beside the repository's changes what is imported. */
const PROBE = 'import nacl, pytest, sys; sys.exit(sys.version_info[:2] != (3, 13))';

const requirements = (root: string) =>
  ['requirements.txt', 'requirements-dev.txt'].map((name) => join(root, VERIFIER, name));

function environment(root: string): string {
  const hash = createHash('sha256');
  for (const file of requirements(root)) hash.update(readFileSync(file)).update('\0');
  return join(root, ENVIRONMENTS, hash.digest('hex').slice(0, 16));
}

/** The environment's interpreter. It exists once the "python" shared step has run. */
export const pythonIn = (root: string): string => join(environment(root), 'bin', 'python');

export interface EnvironmentIo {
  root: string;
  write: (text: string) => void;
  /** Runs a command. A null status means that it could not start. */
  run: (command: string, args: string[]) => { status: number | null; output: string };
}

/** Makes the environment, unless a finished one still works. Returns the exit code: 0 or 1. */
export function installEnvironment({ root, write, run }: EnvironmentIo): number {
  const folder = environment(root);
  const python = pythonIn(root);
  const probe: [string, string, string[]] = ['Starting it', python, ['-I', '-c', PROBE]];
  if (existsSync(join(folder, FINISHED)) && run(python, probe[2]).status === 0) {
    write('python-env: the environment is in place.\n');
    return 0;
  }
  rmSync(join(root, ENVIRONMENTS), { recursive: true, force: true });
  mkdirSync(dirname(folder), { recursive: true });
  const pinned = ['--require-hashes', '--only-binary', ':all:'];
  const quiet = ['--quiet', '--disable-pip-version-check', '--no-input'];
  const files = requirements(root).flatMap((file) => ['-r', file]);
  const steps: [string, string, string[]][] = [
    ['Making the environment', PYTHON, ['-I', '-m', 'venv', folder]],
    [
      'Installing the packages',
      python,
      ['-I', '-m', 'pip', 'install', ...quiet, ...pinned, ...files],
    ],
    probe,
  ];
  for (const [what, command, args] of steps) {
    const { status, output } = run(command, args);
    if (status === 0) continue;
    const why =
      status === null
        ? `${command} could not start. Install Python 3.13 (${VERIFIER}/README.md)`
        : `${what} ended with exit code ${status}`;
    write(`python-env: FAIL. ${why}.\n${output}`);
    return 1;
  }
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, FINISHED), '');
  write('python-env: installed the pinned packages.\n');
  return 0;
}

// Not import.meta.main: Node versions without it would skip the step and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = installEnvironment({
    root: process.cwd(),
    write: (text) => process.stdout.write(text),
    run: (command, args) => {
      const out = spawnSync(command, args, { encoding: 'utf8' });
      return { status: out.status, output: [out.stdout, out.stderr].join('') };
    },
  });
}
