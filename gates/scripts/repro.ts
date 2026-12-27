// G-REPRO: two clean builds of the same commit are byte-identical. Owner-controlled (whitepaper
// §2.4, §6.1, P6, R-NFR-08; ADR-0022, ADR-0136).
//
//   node gates/scripts/repro.ts      writes $GATE_RESULT
//
// The files git tracks or would add (tracked, plus untracked files it doesn't ignore) are copied
// into two new temporary directories with different paths, so nothing ignored comes along: no
// dist/, no .astro/, no other cache. Each copy gets its own node_modules folder whose entries link
// to the repository's packages, without the hidden tool caches (.vite, .astro, ...) kept there.
// `pnpm build` runs in each, one after the other, the second time with no network, so a build that
// fetches anything fails. The two dist/ trees are then compared byte for
// byte: every file missing on either side and every file that differs is listed by path.
//
// gates/repro-allowlist.json excuses a difference by its exact path in dist/. It starts empty, and
// only the owner adds entries (R-NFR-08).

import { execFileSync, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ALLOWLIST_FILE = 'gates/repro-allowlist.json';

/** A build that takes longer than this has hung. A clean build of the site takes seconds. */
export const BUILD_TIMEOUT_MS = 600_000;

/** Hidden entries of node_modules that hold packages; every other hidden entry is a tool cache. */
const PACKAGE_DIRS = new Set(['.bin', '.pnpm']);

/** The two builds. Different names give the two copies paths of different lengths too. */
const BUILDS = ['first', 'second'] as const;

/** How much of a failed build's output the gate shows. */
const OUTPUT_LINES = 20;

// ---------------------------------------------------------------------------------------------
// The allowlist.

export interface AllowEntry {
  /** A file's path inside dist/, exactly. */
  path: string;
  /** Why the owner allowed it. */
  reason: string;
}

const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

function isEntry(v: unknown): v is AllowEntry {
  if (typeof v !== 'object' || v === null) return false;
  const record = v as Record<string, unknown>;
  return Object.keys(record).length === 2 && isText(record.path) && isText(record.reason);
}

/** Reads the allowlist: entries that are well formed, and what is wrong with the others. */
export function parseAllowlist(text: string): { entries: AllowEntry[]; problems: string[] } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { entries: [], problems: [`${ALLOWLIST_FILE} is not valid JSON.`] };
  }
  if (!Array.isArray(data)) {
    return { entries: [], problems: [`${ALLOWLIST_FILE} must be a JSON list.`] };
  }
  const entries: AllowEntry[] = [];
  const problems: string[] = [];
  data.forEach((item: unknown, i) => {
    if (isEntry(item)) entries.push({ path: item.path, reason: item.reason });
    else
      problems.push(
        `${ALLOWLIST_FILE} entry ${i + 1} needs a "path" and a "reason", and nothing else.`,
      );
  });
  return { entries, problems };
}

function readAllowlist(root: string): { entries: AllowEntry[]; problems: string[] } {
  const file = join(root, ALLOWLIST_FILE);
  if (!existsSync(file)) return { entries: [], problems: [`${ALLOWLIST_FILE} is missing.`] };
  return parseAllowlist(readFileSync(file, 'utf8'));
}

// ---------------------------------------------------------------------------------------------
// Comparing two builds.

export interface Difference {
  /** The file's path inside dist/. */
  path: string;
  kind: 'only-in-first' | 'only-in-second' | 'differs';
  detail: string;
}

/** Splits differences into those the allowlist excuses, by exact path, and the rest. */
export function excuse(
  differences: Difference[],
  entries: AllowEntry[],
): { remaining: Difference[]; excused: Difference[] } {
  const allowed = new Set(entries.map((entry) => entry.path));
  return {
    remaining: differences.filter((d) => !allowed.has(d.path)),
    excused: differences.filter((d) => allowed.has(d.path)),
  };
}

/** Every file in a tree (not folders), by path relative to it with "/", sorted. */
function filesIn(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((path) => !statSync(join(dir, path)).isDirectory())
    .map((path) => path.split('\\').join('/'))
    .sort();
}

/** The offset of the first byte where two different files differ. */
function firstDifference(a: Buffer, b: Buffer): number {
  const length = Math.min(a.length, b.length);
  let i = 0;
  while (i < length && a[i] === b[i]) i++;
  return i;
}

/** Every file missing from either tree, and every file whose bytes differ, sorted by path. */
export function compareTrees(first: string, second: string): Difference[] {
  const a = new Set(filesIn(first));
  const b = new Set(filesIn(second));
  const differences: Difference[] = [];
  for (const path of [...new Set([...a, ...b])].sort()) {
    if (!b.has(path)) {
      differences.push({ path, kind: 'only-in-first', detail: 'only in the first build' });
    } else if (!a.has(path)) {
      differences.push({ path, kind: 'only-in-second', detail: 'only in the second build' });
    } else {
      const bytesA = readFileSync(join(first, path));
      const bytesB = readFileSync(join(second, path));
      if (!bytesA.equals(bytesB)) {
        const at = firstDifference(bytesA, bytesB);
        differences.push({ path, kind: 'differs', detail: `differs from byte ${at}` });
      }
    }
  }
  return differences;
}

// ---------------------------------------------------------------------------------------------
// Clean copies and builds.

/** The files git tracks or would add, as they are in the working tree. Deleted files are left out. */
export function sourceFiles(root: string): string[] {
  const out = execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  const files = new Set(out.split('\0').filter((path) => path !== ''));
  return [...files].filter((path) => existsSync(join(root, path))).sort();
}

/**
 * A node_modules folder in `dir` whose entries link to the repository's, without tool caches.
 * pnpm would take it for one that needs an install, and run that before the build: the install
 * follows the links and rewrites the commands in the repository's own .bin, to point into a copy
 * that is then removed. The setting that stops it goes in the copy, so every build there has it.
 */
function linkPackages(root: string, dir: string): void {
  const from = join(root, 'node_modules');
  if (!existsSync(from)) return;
  const to = join(dir, 'node_modules');
  mkdirSync(to);
  for (const name of readdirSync(from)) {
    if (name.startsWith('.') && !PACKAGE_DIRS.has(name)) continue;
    symlinkSync(join(from, name), join(to, name));
  }
  appendFileSync(join(dir, 'pnpm-workspace.yaml'), '\nverifyDepsBeforeRun: false\n');
}

/** Copies the source into `dir`, an empty folder, and links the packages. */
function copyInto(root: string, files: string[], dir: string): void {
  for (const path of files) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    cpSync(join(root, path), join(dir, path), { verbatimSymlinks: true });
  }
  linkPackages(root, dir);
}

/**
 * A clean copy of the source in a new temporary folder whose name starts with `prefix`. The
 * harness scenarios (features/harness/) use it too.
 */
export function cleanCopy(root: string, prefix: string, files = sourceFiles(root)): string {
  const dir = mkdtempSync(join(tmpdir(), `${prefix}-`));
  try {
    copyInto(root, files, dir);
  } catch (err) {
    removeCopies([dir]);
    throw err;
  }
  return dir;
}

/** Two clean copies of the source, each in a new temporary folder with a different path. */
export function cleanCopies(root: string): string[] {
  const files = sourceFiles(root);
  return BUILDS.map((name) => cleanCopy(root, `g-repro-${name}`, files));
}

/**
 * Removes the copies and everything built in them. A process started in a copy can still be
 * writing while the tree is walked, which fails once with ENOTEMPTY or EBUSY; Node retries
 * those, and an error that persists is still thrown (ADR-0037).
 */
export function removeCopies(dirs: string[], remove: typeof rmSync = rmSync): void {
  for (const dir of dirs) {
    remove(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  }
}

const tail = (text: string) => text.trimEnd().split('\n').slice(-OUTPUT_LINES).join('\n');

/** The command that runs another with no network, not even this machine's own addresses. */
const OFFLINE: Partial<Record<string, string[]>> = {
  // A network namespace of its own. The user namespace lets an ordinary user make one.
  linux: ['unshare', '--map-current-user', '--net', '--'],
  darwin: ['sandbox-exec', '-p', '(version 1)(allow default)(deny network*)'],
};

/** How to run a command with no network on a platform. */
export function offline(platform: string): string[] {
  const command = OFFLINE[platform];
  if (command) return command;
  throw new Error(`G-REPRO has no way to deny the network on ${platform}.`);
}

/**
 * Runs `pnpm build` in a folder, with `env` added to the environment, and through the command
 * `through` when there is one. Returns what went wrong, or null when it wrote dist/.
 */
export function buildIn(
  dir: string,
  timeoutMs = BUILD_TIMEOUT_MS,
  env: NodeJS.ProcessEnv = {},
  through: string[] = [],
): string | null {
  const command = [...through, 'pnpm', 'build'];
  const out = spawnSync(command[0] as string, command.slice(1), {
    cwd: dir,
    env: { ...process.env, ...env },
    encoding: 'utf8',
    timeout: timeoutMs,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const output = tail(`${out.stdout}${out.stderr}`);
  if (out.status === null) return `did not finish within ${timeoutMs / 1000} s.\n${output}`;
  if (out.status !== 0) return `failed (exit code ${out.status}):\n${output}`;
  return existsSync(join(dir, 'dist')) ? null : 'wrote no dist/.';
}

// ---------------------------------------------------------------------------------------------
// The gate.

interface Reproduction {
  files: number;
  differences: Difference[];
  problems: string[];
  seconds: number[];
}

/** Copies, builds twice and compares. The copies are removed whatever happens. */
function reproduce(root: string, timeoutMs: number): Reproduction {
  const noNetwork = offline(process.platform);
  const dirs = cleanCopies(root);
  try {
    const problems: string[] = [];
    const seconds: number[] = [];
    BUILDS.forEach((name, i) => {
      const denied = name === 'second';
      const started = performance.now();
      const problem = buildIn(dirs[i] as string, timeoutMs, {}, denied ? noNetwork : []);
      seconds.push(Math.round((performance.now() - started) / 100) / 10);
      const how = denied ? '\nIt ran with no network.' : '';
      if (problem !== null) problems.push(`The ${name} build ${problem}${how}`);
    });
    if (problems.length > 0) return { files: 0, differences: [], problems, seconds };
    const [first, second] = dirs.map((dir) => join(dir, 'dist')) as [string, string];
    const files = new Set([...filesIn(first), ...filesIn(second)]).size;
    return { files, differences: compareTrees(first, second), problems, seconds };
  } finally {
    removeCopies(dirs);
  }
}

export interface ReproIo {
  root: string;
  resultFile: string | undefined;
  write: (text: string) => void;
  /** How long one build may take. */
  timeoutMs?: number;
}

function run(io: ReproIo) {
  const allowlist = readAllowlist(io.root);
  try {
    const built = reproduce(io.root, io.timeoutMs ?? BUILD_TIMEOUT_MS);
    const { remaining, excused } = excuse(built.differences, allowlist.entries);
    const allowed = excused.length > 0 ? `, ${excused.length} allowed` : '';
    return {
      value: `2 clean builds: ${built.files} file(s), ${remaining.length} difference(s)${allowed}`,
      metrics: {
        files: built.files,
        differences: remaining.length,
        allowed: excused.length,
        buildSeconds: built.seconds,
      },
      differences: remaining,
      excused,
      problems: [
        ...allowlist.problems,
        ...built.problems,
        ...remaining.map((d) => `dist/${d.path}: ${d.detail}`),
      ],
    };
  } catch (err) {
    // Only Errors are thrown here: from git, the file system or the copies.
    const problems = [...allowlist.problems, (err as Error).message.trim()];
    return { value: 'could not run', metrics: {}, differences: [], excused: [], problems };
  }
}

/** Runs G-REPRO. Returns the exit code: 0 pass, 1 fail. */
export function reproGate(io: ReproIo): number {
  const result = run(io);
  const status = result.problems.length === 0 ? 'PASS' : 'FAIL';
  const lines = result.problems.map((p) => `  - ${p.split('\n').join('\n    ')}\n`);
  io.write(`\nrepro: ${status}. ${result.value}.\n${lines.join('')}`);
  if (io.resultFile) writeFileSync(io.resultFile, JSON.stringify(result, null, 2));
  return result.problems.length === 0 ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = reproGate({
    root: process.cwd(),
    resultFile: process.env.GATE_RESULT,
    write: (text) => process.stdout.write(text),
  });
}
