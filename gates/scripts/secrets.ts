// G-SECRETS: no secrets in the repository. Owner-controlled (whitepaper §2.4, §6.1; ADR-0012).
//
//   node gates/scripts/secrets.ts      writes $GATE_RESULT
//
// Downloads gitleaks 8.30.1 into .cache/tools/gitleaks/ from its GitHub release, refusing any
// archive whose SHA-256 differs from the one pinned here. Each run extracts the binary into a new
// folder of its own and removes it when the scan ends, so runs at the same time never touch each
// other's gitleaks (ADR-0024). It scans every commit the change adds:
// a pull request's commits from its base, a push's new commits, or, outside CI, the commits since
// the branch left master. Uncommitted changes and new files are scanned too, as one more commit
// made only for the scan, so a patch applied to the working tree is caught as well.
//
// gates/gitleaks.toml is the only source of exceptions: gitleaks runs with --config (so no
// .gitleaks.toml and no GITLEAKS_CONFIG is read), --ignore-gitleaks-allow, and a .gitleaksignore
// path that holds no file. gitleaks 8.30.1 still reads a .gitleaksignore at the repository's
// root, so the gate fails while one exists. Secrets are redacted from its output; the gate prints
// file, line, rule and commit only.
//
// Under the publish profile it scans the candidate's documents instead, with the same settings and
// without git: a clean extract has no history, and the documents are in none (ADR-0152).

import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Publication, publicationIn } from './publication.ts';
import { filesIn } from './routes.ts';

export const GITLEAKS_VERSION = '8.30.1';
export const GITLEAKS_CONFIG = 'gates/gitleaks.toml';
export const TOOLS_DIR = `.cache/tools/gitleaks/${GITLEAKS_VERSION}`;
export const REPORT = 'reports/gitleaks/report.json';
const RELEASES = `https://github.com/gitleaks/gitleaks/releases/download/v${GITLEAKS_VERSION}`;

/**
 * SHA-256 of each release archive, from gitleaks_8.30.1_checksums.txt, checked against the
 * digests GitHub lists for the release's assets (2026-11-29).
 */
const ARCHIVES: Record<string, string> = {
  'darwin-arm64': 'b40ab0ae55c505963e365f271a8d3846efbc170aa17f2607f13df610a9aeb6a5',
  'darwin-x64': 'dfe101a4db2255fc85120ac7f3d25e4342c3c20cf749f2c20a18081af1952709',
  'linux-arm64': 'e4a487ee7ccd7d3a7f7ec08657610aa3606637dab924210b3aee62570fb4b080',
  'linux-x64': '551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb',
};

/** The pinned archive for a system, as Node names it (process.platform, process.arch). */
export function archiveFor(platform: string, arch: string): { file: string; sha256: string } {
  const sha256 = ARCHIVES[`${platform}-${arch}`];
  if (!sha256) throw new Error(`There is no pinned gitleaks archive for ${platform}-${arch}.`);
  return { file: `gitleaks_${GITLEAKS_VERSION}_${platform}_${arch}.tar.gz`, sha256 };
}

export type Download = (url: string) => Promise<Uint8Array>;

const fetchBytes: Download = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Downloading ${url} failed: HTTP ${response.status}.`);
  return new Uint8Array(await response.arrayBuffer());
};

const sha256Of = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/** A run's own copy of gitleaks, and how to remove it. */
export interface Gitleaks {
  binary: string;
  remove: () => void;
}

/**
 * Installs gitleaks for one run. The archive is cached in .cache/tools and checked against its
 * pinned SHA-256 every time. A first download is written under a name of its own and then renamed
 * into place, so no run ever reads a partly written archive. The binary is extracted into a new
 * folder that belongs to this run alone; call remove() when the run ends.
 */
export async function installGitleaks(
  root: string,
  download: Download = fetchBytes,
): Promise<Gitleaks> {
  const { file, sha256 } = archiveFor(process.platform, process.arch);
  const dir = join(root, TOOLS_DIR);
  const archive = join(dir, file);
  mkdirSync(dir, { recursive: true });
  if (!existsSync(archive)) {
    const bytes = await download(`${RELEASES}/${file}`);
    const partial = `${archive}.${randomUUID()}.download`;
    try {
      writeFileSync(partial, bytes);
      renameSync(partial, archive);
    } finally {
      rmSync(partial, { force: true });
    }
  }
  const actual = sha256Of(readFileSync(archive));
  if (actual !== sha256) {
    rmSync(archive, { force: true });
    throw new Error(
      `The SHA-256 of ${file} is ${actual}, which does not match the pinned ${sha256}.`,
    );
  }
  const folder = mkdtempSync(join(dir, 'run-'));
  const remove = () => rmSync(folder, { recursive: true, force: true });
  try {
    execFileSync('tar', ['-xzf', archive, '-C', folder, 'gitleaks']);
  } catch (err) {
    remove();
    throw err;
  }
  return { binary: join(folder, 'gitleaks'), remove };
}

const git = (root: string, args: string[], env: NodeJS.ProcessEnv = {}) =>
  execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  }).trim();

function tryGit(root: string, args: string[]): string | null {
  try {
    return git(root, args);
  } catch {
    return null;
  }
}

const ZERO = /^0+$/;

/**
 * Where the scan starts: the commit before the change's first one, or null for the whole history.
 * A pull request starts at its base, a push at the commit it replaced, and anything else where
 * the branch left master.
 */
export function scanBase(root: string, env: NodeJS.ProcessEnv): string | null {
  if (env.GITHUB_EVENT_PATH) {
    const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
    const base: unknown = event.pull_request?.base?.sha ?? event.before;
    return typeof base === 'string' && !ZERO.test(base) ? base : null;
  }
  return (
    tryGit(root, ['merge-base', 'HEAD', 'origin/master']) ??
    tryGit(root, ['merge-base', 'HEAD', 'master'])
  );
}

const SCAN_AUTHOR = {
  GIT_AUTHOR_NAME: 'G-SECRETS',
  GIT_AUTHOR_EMAIL: 'g-secrets@example.invalid',
  GIT_COMMITTER_NAME: 'G-SECRETS',
  GIT_COMMITTER_EMAIL: 'g-secrets@example.invalid',
};

/**
 * HEAD, or a commit made only for the scan, on top of HEAD, holding the working tree with every
 * new file git doesn't ignore. Neither the index nor any branch changes.
 */
function workingTreeCommit(root: string): { tip: string; extra: string | null } {
  const head = git(root, ['rev-parse', 'HEAD']);
  const index = join(mkdtempSync(join(tmpdir(), 'g-secrets-index-')), 'index');
  const env = { GIT_INDEX_FILE: index };
  git(root, ['read-tree', 'HEAD'], env);
  git(root, ['add', '-A'], env);
  const tree = git(root, ['write-tree'], env);
  if (tree === git(root, ['rev-parse', 'HEAD^{tree}'])) return { tip: head, extra: null };
  const extra = git(
    root,
    ['commit-tree', tree, '-p', head, '-m', 'G-SECRETS: uncommitted changes'],
    {
      ...env,
      ...SCAN_AUTHOR,
    },
  );
  return { tip: extra, extra };
}

interface GitleaksFinding {
  RuleID: string;
  File: string;
  StartLine: number;
  Commit: string;
}

export interface Finding {
  rule: string;
  file: string;
  line: number;
  /** The commit's short hash, "uncommitted", or "" in a candidate's documents. */
  commit: string;
}

/** The environment without variables gitleaks reads as settings. */
const gitleaksEnv = (env: NodeJS.ProcessEnv) =>
  Object.fromEntries(
    Object.entries(process.env)
      .concat(Object.entries(env))
      .filter(([k]) => !/^gitleaks/i.test(k)),
  );

async function scan({ root, env, publication }: SecretsIo): Promise<Scan> {
  const gitleaks = await installGitleaks(root);
  try {
    return publication
      ? scanDocuments(root, env, gitleaks.binary, publication)
      : scanCommits(root, env, gitleaks.binary);
  } finally {
    gitleaks.remove();
  }
}

interface Scan {
  findings: Finding[];
  problems: string[];
  /** What was scanned, in words. */
  scope: string;
  metrics: Record<string, number>;
}

/** Runs one gitleaks command from the root, and reads what it found and how it ended. */
function runGitleaks(
  root: string,
  env: NodeJS.ProcessEnv,
  binary: string,
  command: 'git' | 'dir',
  target: string[],
): { found: GitleaksFinding[]; problems: string[] } {
  const report = join(root, REPORT);
  mkdirSync(join(root, 'reports', 'gitleaks'), { recursive: true });
  rmSync(report, { force: true });
  const noIgnoreFile = mkdtempSync(join(tmpdir(), 'g-secrets-ignore-'));
  const args = [
    command,
    '--no-banner',
    `--config=${GITLEAKS_CONFIG}`,
    '--ignore-gitleaks-allow',
    `--gitleaks-ignore-path=${noIgnoreFile}`,
    '--redact',
    '--report-format=json',
    `--report-path=${report}`,
    '--exit-code=1',
    ...target,
  ];
  const out = spawnSync(binary, args, { cwd: root, env: gitleaksEnv(env), stdio: 'inherit' });
  if (!existsSync(report)) throw new Error(`gitleaks wrote no report (exit code ${out.status}).`);
  const found = JSON.parse(readFileSync(report, 'utf8')) as GitleaksFinding[];
  const problems =
    out.status === 0 || found.length > 0 ? [] : [`gitleaks exited with code ${out.status}.`];
  if (existsSync(join(root, '.gitleaksignore'))) {
    problems.push(
      '.gitleaksignore switches findings off. G-SECRETS allows exceptions only in gates/gitleaks.toml.',
    );
  }
  return { found, problems };
}

function scanCommits(root: string, env: NodeJS.ProcessEnv, binary: string): Scan {
  const base = scanBase(root, env);
  const { tip, extra } = workingTreeCommit(root);
  const range = base ? `${base}..${tip}` : tip;
  const { found, problems } = runGitleaks(root, env, binary, 'git', [`--log-opts=${range}`, '.']);
  const findings = found.map((f) => ({
    rule: f.RuleID,
    file: f.File,
    line: f.StartLine,
    commit: f.Commit === extra ? 'uncommitted' : f.Commit.slice(0, 7),
  }));
  const commits = Number(git(root, ['rev-list', '--count', range]));
  const from = base ? `since ${base.slice(0, 7)}` : 'in the whole history';
  return { findings, problems, scope: `${commits} commit(s) ${from}`, metrics: { commits } };
}

function scanDocuments(
  root: string,
  env: NodeJS.ProcessEnv,
  binary: string,
  { place }: Publication,
): Scan {
  const folder = join(place, 'documents');
  const { found, problems } = runGitleaks(root, env, binary, 'dir', [folder]);
  const findings = found.map((f) => ({
    rule: f.RuleID,
    file: relative(folder, f.File),
    line: f.StartLine,
    commit: '',
  }));
  const documents = filesIn(folder).length;
  return {
    findings,
    problems,
    scope: `${documents} document(s) of the candidate`,
    metrics: { documents },
  };
}

/** Where a finding is, for its message. */
const placeOfFinding = ({ commit }: Finding): string => {
  if (commit === '') return 'the candidate';
  return commit === 'uncommitted' ? 'uncommitted changes' : `commit ${commit}`;
};

export interface SecretsIo {
  root: string;
  env: NodeJS.ProcessEnv;
  resultFile: string | undefined;
  write: (text: string) => void;
  /** The candidate to check, under the publish profile. */
  publication?: Publication | undefined;
}

/** Runs G-SECRETS. Returns the exit code: 0 pass, 1 fail. */
export async function secretsGate(io: SecretsIo): Promise<number> {
  let outcome: Scan = {
    findings: [],
    problems: [],
    scope: '0 commit(s) in the whole history',
    metrics: { commits: 0 },
  };
  try {
    outcome = await scan(io);
  } catch (err) {
    outcome.problems.push(String(err));
  }
  const { findings, scope } = outcome;
  const problems = [
    ...outcome.problems,
    ...findings.map((f) => `${f.file}:${f.line} ${f.rule}, in ${placeOfFinding(f)}.`),
  ];
  const value = `${scope}, ${findings.length} finding(s)`;
  io.write(
    `\nsecrets: ${problems.length === 0 ? 'PASS' : 'FAIL'}. ${value}.\n${problems.map((p) => `  - ${p}\n`).join('')}`,
  );
  if (io.resultFile) {
    const metrics = { ...outcome.metrics, findings: findings.length };
    writeFileSync(io.resultFile, JSON.stringify({ value, metrics, findings, problems }, null, 2));
  }
  return problems.length === 0 ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = await secretsGate({
    root: process.cwd(),
    env: process.env,
    resultFile: process.env.GATE_RESULT,
    write: (text) => process.stdout.write(text),
    publication: publicationIn(process.env),
  });
}
