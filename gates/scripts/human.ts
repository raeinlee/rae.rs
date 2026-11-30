// G-HUMAN: human-owned content. Owner-controlled (whitepaper §2.3, §6.1; ADR-0016).
//
//   node gates/scripts/human.ts   run from the repo root; writes $GATE_RESULT
//
// No commit in the PR that carries an agent signature may touch src/content/** outside
// src/content/_mock/, or ledger/genesis.txt. The PR's commits are those after its base commit
// (from the event file GitHub provides; outside a PR, where the branch left master). Without a
// base the gate fails: a check that can't see the PR's commits must not pass.

import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { addToResult, baseCommit, type GateIo, git } from './labels.ts';
import { readPullRequest } from './snapshots.ts';

/** True for a path only the owner may change (§2.3): real content and the genesis message. */
export function isHumanOwned(path: string): boolean {
  if (path === 'ledger/genesis.txt') return true;
  return path.startsWith('src/content/') && !path.startsWith('src/content/_mock/');
}

/** Names, emails and domains that mark a coding agent or a bot (ADR-0016). */
const AGENT = /claude|anthropic|copilot|cursor|devin|codex|openai|gemini|aider|\[bot\]/i;
const CO_AUTHOR = /^co-authored-by:\s*(.+?)\s*$/gim;
const GENERATED = /^.*generated with \[?(claude|copilot|cursor|codex|gemini|aider).*$/im;

export interface Commit {
  author: string;
  committer: string;
  message: string;
}

/** Why a commit counts as agent-signed, or null if it carries no agent signature. */
export function agentSignature(commit: Commit): string | null {
  for (const [, who] of commit.message.matchAll(CO_AUTHOR)) {
    if (who !== undefined && AGENT.test(who)) return `co-author ${who}`;
  }
  const generated = commit.message.match(GENERATED);
  if (generated) return `the line "${generated[0].trim()}"`;
  if (AGENT.test(commit.author)) return `author ${commit.author}`;
  if (AGENT.test(commit.committer)) return `committer ${commit.committer}`;
  return null;
}

const FIELD = '\x1f';
const RECORD = '\x1e';

interface Listed extends Commit {
  sha: string;
  subject: string;
}

/** Every commit after the base, newest first; null if git can't list them. */
function commitsSince(root: string, base: string): Listed[] | null {
  const format = ['%H', '%s', '%an <%ae>', '%cn <%ce>', '%B'].join(FIELD) + RECORD;
  const log = git(root, ['log', `--format=${format}`, `${base}..HEAD`]);
  if (log === null) return null;
  return log
    .split(RECORD)
    .filter((record) => record.trim() !== '')
    .map((record) => {
      const [sha = '', subject = '', author = '', committer = '', message = ''] = record
        .replace(/^\n/, '')
        .split(FIELD);
      return { sha, subject, author, committer, message };
    });
}

/**
 * The paths a commit changes. Renames count on both sides. For a merge, only the paths whose
 * merged content matches none of its parents: what was changed while merging (`--cc`).
 */
function touchedPaths(root: string, sha: string): string[] {
  const args = ['diff-tree', '-r', '--root', '--cc', '--no-renames', '--no-commit-id'];
  const out = git(root, [...args, '--name-only', '-z', sha]) ?? '';
  return out.split('\0').filter((path) => path !== '');
}

interface Findings {
  checked: number;
  signed: number;
  flagged: string[];
  problems: string[];
}

/** Checks every commit after the base; null if the commits can't be listed. */
export function humanFindings(root: string, base: string): Findings | null {
  const commits = commitsSince(root, base);
  if (commits === null) return null;
  const findings: Findings = { checked: commits.length, signed: 0, flagged: [], problems: [] };
  for (const commit of commits) {
    const signature = agentSignature(commit);
    if (signature === null) continue;
    findings.signed += 1;
    const owned = touchedPaths(root, commit.sha).filter(isHumanOwned);
    if (owned.length === 0) continue;
    findings.flagged.push(commit.sha);
    findings.problems.push(
      `${commit.sha.slice(0, 7)} "${commit.subject}" is agent-signed (${signature}) and ` +
        `touches human-owned content: ${owned.join(', ')}. Only the owner writes these (§2.3).`,
    );
  }
  return findings;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Runs G-HUMAN. Returns the exit code: 0 pass, 1 fail. */
export function humanGate(io: GateIo): number {
  const pr = readPullRequest(io.env.GITHUB_EVENT_PATH);
  const base = baseCommit(io.root, pr?.baseSha ?? null);
  const findings = base === null ? null : humanFindings(io.root, base);
  const problems = findings?.problems ?? [
    base === null
      ? 'no base to compare with: neither the PR event nor a master branch gives one.'
      : `cannot list the commits after the base ${base}.`,
  ];
  const value =
    findings === null
      ? 'no commits checked'
      : `${plural(findings.checked, 'commit')} checked, ${findings.signed} agent-signed`;
  const status = problems.length === 0 ? 'PASS' : 'FAIL';
  io.write(`\nhuman: ${status}. ${value}.\n${problems.map((p) => `  - ${p}\n`).join('')}`);
  addToResult(io.resultFile, value, problems, { flagged: findings?.flagged ?? [] });
  return problems.length === 0 ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = humanGate({
    root: process.cwd(),
    env: process.env,
    resultFile: process.env.GATE_RESULT,
    write: (text) => process.stdout.write(text),
  });
}
