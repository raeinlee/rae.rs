// The §6.3 label rules, run by G-RATCHET. Owner-controlled (whitepaper §2.4, §6.3; ADR-0013).
//
//   node gates/scripts/labels.ts   run from the repo root; adds to $GATE_RESULT
//
// A PR carries at most one of snapshot-update, spec-change and gate-change, and a labelled PR
// changes only the files its label allows. Every PR, labelled or not, leaves chain.pin.json
// unchanged once it is on master (ADR-0077). The PR's labels and base commit come from the event
// file GitHub provides. Outside a PR there are no labels, and the base is where the branch left
// master.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BASELINES, refreshAllowed } from './baseline-refresh.ts';
import { parseNameStatus, readPullRequest } from './snapshots.ts';

/** Owner-controlled paths (CLAUDE.md, whitepaper §6.3). A trailing "/" means everything under it. */
export const OWNER_CONTROLLED = [
  'gates/',
  '.github/',
  'CODEOWNERS',
  'CLAUDE.md',
  '.claude/',
  'docs/whitepaper.md',
  'docs/requirements.yml',
  'features/',
  'lefthook.yml',
  // The signer, the ledger repository's workflows and the pinned genesis (D-24).
  'signer/',
  'ops/ledger-repo/',
  'chain.pin.json',
];

const SPEC_CHANGE = [
  'features/',
  'docs/whitepaper.md',
  'docs/requirements.yml',
  'docs/plan.md',
  'docs/adr/',
];

const GATE_CHANGE = [
  'gates/',
  '.github/',
  'CODEOWNERS',
  'CLAUDE.md',
  '.claude/',
  'docs/adr/',
  'package.json',
  'pnpm-lock.yaml',
  // The pre-commit hook, and what a harness change needs with it: install settings, the harness
  // scenarios and their steps, and the spec text that describes the harness (ADR-0057).
  'lefthook.yml',
  'pnpm-workspace.yaml',
  '.gitignore',
  'features/harness/',
  'tests/bdd/steps/stop-hook.steps.ts',
  'docs/whitepaper.md',
  'docs/plan.md',
  // The owner-controlled code of publication (D-24). The pin is in no label's scope.
  'signer/',
  'ops/ledger-repo/',
];

/** The chain's identity (R-CRY-05). Once it is on master, no PR may change it (ADR-0077). */
export const PIN = 'chain.pin.json';

/** The PIN problem, when the changed paths touch a pin that is on the base. */
function pinProblems(root: string, base: string, paths: string[]): string[] {
  if (!paths.includes(PIN) || git(root, ['cat-file', '-e', `${base}:${PIN}`]) === null) return [];
  return [`${PIN}: it is on master, and no PR may change, rename or delete it (ADR-0077).`];
}

const matches = (patterns: string[], path: string) =>
  patterns.some((p) => (p.endsWith('/') ? path.startsWith(p) : path === p));

/** Each label and whether it allows a changed path. */
const RULES: Record<string, { allows: (path: string) => boolean; scope: string }> = {
  'snapshot-update': {
    allows: (path) => !matches(OWNER_CONTROLLED, path),
    scope: 'snapshots, baselines and the code that causes them, but no owner-controlled file',
  },
  'spec-change': { allows: (path) => matches(SPEC_CHANGE, path), scope: SPEC_CHANGE.join(', ') },
  'gate-change': { allows: (path) => matches(GATE_CHANGE, path), scope: GATE_CHANGE.join(', ') },
};

/** What is wrong with a PR that has these labels and changes these paths. */
export function labelProblems(labels: string[], paths: string[]): string[] {
  const used = Object.keys(RULES).filter((label) => labels.includes(label));
  if (used.length > 1) {
    return [`the PR carries ${used.join(', ')}: a PR may carry at most one of these labels.`];
  }
  const [label] = used;
  const rule = label === undefined ? undefined : RULES[label];
  if (label === undefined || rule === undefined) return [];
  return paths
    .filter((path) => !rule.allows(path))
    .map((path) => `${path}: a "${label}" PR may only change ${rule.scope}.`);
}

/** Runs git, or returns null if it fails. */
export function git(root: string, args: string[]): string | null {
  try {
    return execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return null;
  }
}

/** The PR's base commit, or where this branch left master; null when there is neither. */
export function baseCommit(root: string, baseSha: string | null): string | null {
  if (baseSha !== null) return baseSha;
  const found = ['master', 'origin/master'].map((ref) => git(root, ['merge-base', 'HEAD', ref]));
  return found.find((sha) => sha !== null)?.trim() ?? null;
}

/** Every path changed since the base, both sides of a rename; null if git can't compare. */
export function changedPaths(root: string, base: string): string[] | null {
  const diff = git(root, ['diff', '--name-status', '-z', '-M', base]);
  if (diff === null) return null;
  const paths = parseNameStatus(diff).flatMap(({ path, from }) => (from ? [from, path] : [path]));
  return [...new Set(paths)];
}

export interface GateIo {
  root: string;
  env: NodeJS.ProcessEnv;
  resultFile: string | undefined;
  write: (text: string) => void;
}

/** Adds this step's findings to the gate's result file, after any earlier step's. */
export function addToResult(
  file: string | undefined,
  value: string,
  problems: string[],
  extra: object,
): void {
  if (!file) return;
  const earlier = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const result = {
    ...earlier,
    ...extra,
    value: earlier.value ? `${earlier.value}; ${value}` : value,
    problems: [...(earlier.problems ?? []), ...problems],
  };
  writeFileSync(file, JSON.stringify(result, null, 2));
}

/** Changed paths outside the scope of the PR's label. */
function scopeProblems(
  root: string,
  labels: string[],
  base: string | null,
  paths: string[] | null,
): string[] {
  if (paths === null) {
    return ['no base to compare with: neither the PR event nor a master branch gives one.'];
  }
  // The one-time refresh of G-VIS's baselines (ADR-0066) is outside every label's scope.
  const refresh = refreshAllowed(root, base);
  return labelProblems(
    labels,
    paths.filter((p) => !(refresh && p.startsWith(BASELINES))),
  );
}

/** Checks the PR's labels against its changes. Returns the exit code: 0 pass, 1 fail. */
export function labelGate(io: GateIo): number {
  const pr = readPullRequest(io.env.GITHUB_EVENT_PATH);
  const labels = pr?.labels ?? [];
  const labelled = labels.filter((l) => Object.hasOwn(RULES, l));
  const base = baseCommit(io.root, pr?.baseSha ?? null);
  const paths = base === null ? null : changedPaths(io.root, base);
  const problems = [
    ...(labelled.length > 0 ? scopeProblems(io.root, labels, base, paths) : []),
    // Every PR, labelled or not: the pin never changes once it is on master.
    ...(base !== null && paths !== null ? pinProblems(io.root, base, paths) : []),
  ];
  const value = labelled.length === 0 ? 'no scoped label' : `labels ${labelled.join(', ')}`;
  const status = problems.length === 0 ? 'PASS' : 'FAIL';
  io.write(`\nlabels: ${status}. ${value}.\n${problems.map((p) => `  - ${p}\n`).join('')}`);
  addToResult(io.resultFile, value, problems, { labels: labelled });
  return problems.length === 0 ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = labelGate({
    root: process.cwd(),
    env: process.env,
    resultFile: process.env.GATE_RESULT,
    write: (text) => process.stdout.write(text),
  });
}
