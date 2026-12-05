// The snapshot rule, run by G-GOLD and G-VIS. Owner-controlled (whitepaper §2.4, §6.3; ADR-0007).
//
//   node gates/scripts/snapshots.ts <golden|visual>   run from the repo root; adds to $GATE_RESULT
//
// Changing or deleting an existing golden snapshot or visual baseline needs the snapshot-update
// label on the PR and a one-line reason per file in its description (§2.4). Adding one doesn't
// (docs/plan.md, Assumptions). The PR's labels, description and base commit come from the event
// file GitHub provides. Outside a PR, the gate compares with master and finds no label, so a
// changed snapshot fails locally too.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { refreshAllowed } from './baseline-refresh.ts';

export const LABEL = 'snapshot-update';
export type Kind = 'golden' | 'visual';

/** Where each kind lives (ADR-0002 §6): Vitest file snapshots and Playwright's baseline folders. */
const GUARDED: Record<Kind, RegExp> = {
  golden: /^tests\/golden\/(?:.+\/)?__snapshots__\//,
  visual: /^tests\/e2e\/(?:.+\/)?[^/]+-snapshots\//,
};

const NOUNS: Record<Kind, [string, string]> = {
  golden: ['golden snapshot', 'golden snapshots'],
  visual: ['visual baseline', 'visual baselines'],
};

const count = (kind: Kind, n: number) => `${n} ${NOUNS[kind][n === 1 ? 0 : 1]}`;

/** Whether a repo-relative path is a snapshot or baseline of this kind. */
export function isGuarded(kind: Kind, path: string): boolean {
  return GUARDED[kind].test(path);
}

export interface Change {
  /** git's status letter: A, C, D, M, R or T. */
  status: string;
  path: string;
  /** The old path of a rename or the source of a copy. */
  from?: string;
}

/** Parses `git diff --name-status -z`. */
export function parseNameStatus(output: string): Change[] {
  const parts = output.split('\0');
  const changes: Change[] = [];
  for (let i = 0; i + 1 < parts.length; ) {
    const status = (parts[i] ?? '').charAt(0);
    if (status === 'R' || status === 'C') {
      changes.push({ status, path: parts[i + 2] ?? '', from: parts[i + 1] ?? '' });
      i += 3;
    } else {
      changes.push({ status, path: parts[i + 1] ?? '' });
      i += 2;
    }
  }
  return changes;
}

/** Existing snapshots of this kind that the changes modify, delete or rename away. */
export function guardedChanges(kind: Kind, changes: Change[]): string[] {
  return changes.flatMap(({ status, path, from }) => {
    const touched = status === 'R' ? from : ['M', 'D', 'T'].includes(status) ? path : undefined;
    return touched !== undefined && isGuarded(kind, touched) ? [touched] : [];
  });
}

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The reason the PR description gives for a file: a line that starts with the path (after an
 * optional bullet, in optional backticks), then ":", "-", "–" or "—", then text.
 */
export function reasonFor(body: string, path: string): string | null {
  const line = new RegExp(
    `^[ \\t]*(?:[-*][ \\t]+)?\`?${literal(path)}\`?[ \\t]*[:\\-–—][ \\t]*(\\S.*?)\\s*$`,
    'm',
  );
  return line.exec(body)?.[1] ?? null;
}

/** What is wrong with these changed snapshots, given the PR's labels and description. */
export function snapshotProblems(
  kind: Kind,
  changed: string[],
  labels: string[],
  body: string,
): string[] {
  if (changed.length === 0) return [];
  const problems = labels.includes(LABEL)
    ? []
    : [
        `${count(kind, changed.length)} changed or deleted without the "${LABEL}" label: ${changed.join(', ')}`,
      ];
  for (const path of changed.filter((p) => reasonFor(body, p) === null)) {
    problems.push(
      `${path}: changed or deleted without a one-line reason in the PR description ("${path}: <reason>").`,
    );
  }
  return problems;
}

export interface PullRequest {
  labels: string[];
  body: string;
  baseSha: string | null;
}

/** The pull request in a GitHub event file, or null outside a pull request. */
export function readPullRequest(eventPath: string | undefined): PullRequest | null {
  if (!eventPath) return null;
  const pr = JSON.parse(readFileSync(eventPath, 'utf8')).pull_request;
  if (!pr) return null;
  return {
    labels: (pr.labels ?? []).map((label: { name: string }) => label.name),
    body: pr.body ?? '',
    baseSha: pr.base?.sha ?? null,
  };
}

function git(root: string, args: string[]): string | null {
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

/** Guarded snapshots changed since the base, uncommitted changes included; null without a base. */
function changedSince(kind: Kind, root: string, base: string | null): string[] | null {
  const diff = base === null ? null : git(root, ['diff', '--name-status', '-z', '-M', base]);
  return diff === null ? null : guardedChanges(kind, parseNameStatus(diff));
}

/** Where this branch left master, or null when there is no master to compare with. */
function mergeBase(root: string): string | null {
  const found = ['master', 'origin/master'].map((ref) => git(root, ['merge-base', 'HEAD', ref]));
  return found.find((sha) => sha !== null)?.trim() ?? null;
}

export interface SnapshotIo {
  root: string;
  env: NodeJS.ProcessEnv;
  resultFile: string | undefined;
  write: (text: string) => void;
}

function gateValue(kind: Kind, changed: string[], problems: string[], labelled: boolean): string {
  if (changed.length === 0) return `no ${NOUNS[kind][0]} changed`;
  const n = count(kind, changed.length);
  if (problems.length === 0) return `${n} changed, each with the label and a reason`;
  return labelled ? `${n} changed, not each with a reason` : `${n} changed without the label`;
}

/** The value of a run that uses the one-time refresh (ADR-0066); null for any other run. */
function refreshValue(kind: Kind, refresh: boolean, changed: string[]): string | null {
  if (!refresh || changed.length === 0) return null;
  return `${count(kind, changed.length)} replaced in the one-time refresh (ADR-0066)`;
}

/** Adds this step's findings to the gate's result file, after any earlier step's. */
function addToResult(file: string, value: string, problems: string[], snapshots: object): void {
  const earlier = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const result = {
    ...earlier,
    value: earlier.value ? `${earlier.value}; ${value}` : value,
    problems: [...(earlier.problems ?? []), ...problems],
    snapshots,
  };
  writeFileSync(file, JSON.stringify(result, null, 2));
}

/** The snapshots of one kind the PR changes, and what is wrong with them. */
function review(kind: Kind, root: string, pr: PullRequest) {
  const base = pr.baseSha ?? mergeBase(root);
  const found = changedSince(kind, root, base);
  // The one-time refresh of G-VIS's baselines needs neither the label nor reasons (ADR-0066).
  const refresh = kind === 'visual' && refreshAllowed(root, base, pr.labels);
  const changed = found ?? [];
  const problems =
    found === null
      ? ['no base to compare with: neither the PR event nor a master branch gives one.']
      : snapshotProblems(kind, refresh ? [] : changed, pr.labels, pr.body);
  return { changed, problems, refresh };
}

/** Checks the changed snapshots of one kind. Returns the exit code: 0 pass, 1 fail, 2 usage. */
export function snapshotGate(kind: string | undefined, io: SnapshotIo): number {
  if (kind !== 'golden' && kind !== 'visual') {
    io.write('usage: node gates/scripts/snapshots.ts <golden|visual>\n');
    return 2;
  }
  const pr = readPullRequest(io.env.GITHUB_EVENT_PATH) ?? { labels: [], body: '', baseSha: null };
  const { changed, problems, refresh } = review(kind, io.root, pr);
  const labelled = pr.labels.includes(LABEL);
  const value =
    refreshValue(kind, refresh, changed) ?? gateValue(kind, changed, problems, labelled);
  const lines = [`\nsnapshots (${kind}): ${problems.length === 0 ? 'PASS' : 'FAIL'}. ${value}.`];
  io.write(`${[...lines, ...problems.map((p) => `  - ${p}`)].join('\n')}\n`);
  if (io.resultFile) addToResult(io.resultFile, value, problems, { changed, labelled });
  return problems.length === 0 ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = snapshotGate(process.argv[2], {
    root: process.cwd(),
    env: process.env,
    resultFile: process.env.GATE_RESULT,
    write: (text) => process.stdout.write(text),
  });
}
