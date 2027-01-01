// Clean extracts of the code (whitepaper §2.5, §4.6.4, §4.7, R-PUB-06, ADR-0154): a clone of the
// public repository in <store>/workspace/<commit>/, at that commit, with the dependencies its
// lockfiles name. Production and private builds run nowhere else.
//
// An extract is finished when its mark is there, which is written last. It can be used while it is
// at its commit and git sees no change in it. What git ignores (builds, caches, node_modules) is not
// looked at. Git runs without the account's settings, so without its logins too.

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { NotEligible } from './eligibility.ts';

/** The mark of a finished extract, inside its .git, where git doesn't see it. */
const DONE = '.git/vpw-finished';
const GIT_TIMEOUT_MS = 600_000;
const MASTER = 'refs/remotes/origin/master';
/** The Python the reference verifier's hashes cover (its README). */
const PYTHON = 'python3.13';
const VERIFIER = 'tools/reference-verifier';

/** Where an extract comes from, and how its dependencies get there. */
export interface Source {
  /** The public repository: an address, or a folder in tests. */
  remote: string;
  /** Installs the dependencies of the code in `place`. Throws when that fails. */
  install(place: string): void;
}

/** The folder of a commit's extract. */
export const extractOf = (store: string, code: string): string => join(store, 'workspace', code);

/** The environment without git's variables and the account's git settings. */
function cleanEnv(): NodeJS.ProcessEnv {
  const kept = Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_'));
  return {
    ...Object.fromEntries(kept),
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_TERMINAL_PROMPT: '0',
  };
}

/** Runs git, and returns what it prints. Fails with git's own words. */
function git(args: string[], timeout = GIT_TIMEOUT_MS): string {
  // No maintenance in the background: it would move objects while another command reads them.
  return execFileSync('git', ['-c', 'maintenance.auto=false', ...args], {
    env: cleanEnv(),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout,
  }).trim();
}

/** Arguments that name the repository in `place` outright, so git never finds a parent's. */
const inside = (place: string) => ['--git-dir', join(place, '.git'), '--work-tree', place];

/** How the files in `place` differ from the commit `code`, or undefined when they don't. */
function difference(place: string, code: string): string | undefined {
  if (git([...inside(place), 'rev-parse', 'HEAD']) !== code) return 'holds another commit';
  const status = ['--no-optional-locks', 'status', '--porcelain', '--untracked-files=all'];
  const changes = git([...inside(place), ...status]);
  return changes === '' ? undefined : `was changed:\n${changes}`;
}

/** Why the extract of `code` in `place` can't be used, or undefined when it can. */
export function unusable(place: string, code: string): string | undefined {
  const found = lstatSync(place, { throwIfNoEntry: false });
  if (!found) return 'is missing';
  if (!found.isDirectory()) return 'is not a folder';
  if (!existsSync(join(place, DONE))) return 'was not finished';
  try {
    return difference(place, code);
  } catch (error) {
    return `could not be read: ${(error as Error).message}`;
  }
}

/** Fetches the newest `master` of the repository the extract came from. */
export function fetchMaster(place: string, timeout?: number): void {
  const branch = `+refs/heads/master:${MASTER}`;
  git([...inside(place), 'fetch', '--quiet', '--no-tags', 'origin', branch], timeout);
}

/** The commits `master` has beyond `code`, newest first, as last fetched. */
export const commitsSince = (place: string, code: string): string[] =>
  git([...inside(place), 'rev-list', `${code}..${MASTER}`])
    .split('\n')
    .filter((line) => line !== '');

/** Refuses a commit that `master` doesn't reach. */
function requireReachable(place: string, code: string): void {
  try {
    git([...inside(place), 'merge-base', '--is-ancestor', code, MASTER]);
  } catch {
    throw new NotEligible(`${code} is not eligible: master does not reach it`);
  }
}

/** Clones the repository into `place`, at `code`. */
function clone(place: string, code: string, { remote, install }: Source): void {
  try {
    const only = ['--no-checkout', '--single-branch', '--branch', 'master', '--no-tags'];
    git(['clone', '--quiet', ...only, '--', remote, place]);
  } catch (error) {
    throw new Error(`The code could not be read: ${(error as Error).message.trim()}`);
  }
  requireReachable(place, code);
  git([...inside(place), 'checkout', '--quiet', '--detach', code]);
  install(place);
  const reason = difference(place, code);
  if (reason !== undefined) throw new Error(`The new extract of ${code} ${reason}`);
  writeFileSync(join(place, DONE), '');
}

/**
 * The folder of a clean extract of `code`, which `master` must reach. One that can still be used is
 * kept; any other is made again.
 */
export function makeExtract(store: string, code: string, source: Source): string {
  const place = extractOf(store, code);
  if (unusable(place, code) === undefined) {
    fetchMaster(place);
    requireReachable(place, code);
    return place;
  }
  mkdirSync(join(store, 'workspace'), { recursive: true, mode: 0o700 });
  rmSync(place, { recursive: true, force: true });
  try {
    clone(place, code, source);
  } catch (error) {
    if (error instanceof NotEligible) rmSync(place, { recursive: true, force: true });
    throw error;
  }
  return place;
}

type Run = (
  command: string,
  args: string[],
  options: { cwd: string; env: NodeJS.ProcessEnv; stdio: 'inherit' },
) => { status: number | null };

/**
 * Installs what the lockfiles in `place` name, by their hashes and without any install script: the
 * packages, and the reference verifier's Python environment, which the assembly needs.
 */
export function installDependencies(place: string, run: Run = spawnSync): void {
  const verifier = join(place, VERIFIER);
  const pip = ['-I', '-m', 'pip', '--isolated', '--disable-pip-version-check', 'install'];
  const pinned = ['--require-hashes', '--only-binary', ':all:', '-r', 'requirements.txt'];
  const steps: [string, string[], string][] = [
    ['pnpm', ['install', '--frozen-lockfile', '--ignore-scripts'], place],
    [PYTHON, ['-m', 'venv', '--clear', '.venv'], verifier],
    [join(verifier, '.venv/bin/python'), [...pip, ...pinned], verifier],
  ];
  for (const [command, args, cwd] of steps) {
    if (run(command, args, { cwd, env: cleanEnv(), stdio: 'inherit' }).status !== 0) {
      throw new Error(`Installing failed: "${command} ${args.join(' ')}" failed in ${cwd}`);
    }
  }
}
