// The ratchet, G-RATCHET's first step. Owner-controlled (whitepaper §6.1, §6.2; ADR-0013).
//
//   node gates/scripts/ratchet.ts [thresholds|scores]   from the repo root; adds to $GATE_RESULT
//
// With no argument it checks both. G-RATCHET runs them as two steps (ADR-0015): thresholds on
// every platform, scores only on Linux, where master's scores were measured. Scores run after
// G-COV and G-MUT.
//
// Fails when:
// - a limit in gates/thresholds.json is looser than master's, judged by its direction, is
//   removed, changes direction or stops blocking;
// - trace.enforcedMilestones loses a milestone;
// - a coverage or mutation score this run measured is below the score in the reports of
//   master's latest successful gauntlet run (the gauntlet-reports artifact);
// - master has never had a successful run, and a score is below its floor in master's
//   gates/thresholds.json (ADR-0031: a new repository has no baseline yet).
// A score only one side has, or with no floor, is listed as skipped, not failed: new areas have
// no record on master, and areas with no code yet have no score.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { addToResult, baseCommit, type GateIo, git } from './labels.ts';
import { readPullRequest } from './snapshots.ts';
import { parseThresholds, readThresholds, THRESHOLDS_FILE, type Thresholds } from './thresholds.ts';

/** Gates whose `result.metrics` hold the measured scores, and the score names they own. */
const SCORED = { 'G-COV': 'coverage.', 'G-MUT': 'mutation.' };

export interface Baseline {
  /** Which master run the scores come from, for the report. */
  run: string;
  metrics: Record<string, number>;
}

type Limit = Thresholds['limits'][string];

/** How one limit that exists on both sides loosened. */
function loosened(id: string, was: Limit, now: Limit): string[] {
  if (now.direction !== was.direction) {
    return [`limit "${id}" changed direction from "${was.direction}" to "${now.direction}".`];
  }
  const looser = was.direction === 'min' ? now.value < was.value : now.value > was.value;
  const problems = looser
    ? [
        `limit "${id}" (${was.direction}) went from ${was.value} to ${now.value}, looser than master.`,
      ]
    : [];
  if (was.blocking !== false && now.blocking === false) {
    problems.push(`limit "${id}" stopped blocking.`);
  }
  return problems;
}

function limitProblems(base: Thresholds, head: Thresholds): string[] {
  return Object.entries(base.limits).flatMap(([id, was]) => {
    const now = head.limits[id];
    return now === undefined ? [`limit "${id}" was removed.`] : loosened(id, was, now);
  });
}

/** How the thresholds loosened compared with master's. */
export function thresholdProblems(base: Thresholds, head: Thresholds): string[] {
  const dropped = base.trace.enforcedMilestones.filter(
    (m) => !head.trace.enforcedMilestones.includes(m),
  );
  return [
    ...limitProblems(base, head),
    ...dropped.map((m) => `trace.enforcedMilestones no longer lists ${m}.`),
  ];
}

/** Scores below master's, and scores only one side has. */
export function scoreComparison(
  base: Record<string, number>,
  head: Record<string, number>,
): { problems: string[]; skipped: string[] } {
  const problems: string[] = [];
  const skipped: string[] = [];
  for (const id of [...new Set([...Object.keys(base), ...Object.keys(head)])].sort()) {
    const was = base[id];
    const now = head[id];
    if (was === undefined) skipped.push(`${id}: master has no recorded score.`);
    else if (now === undefined) skipped.push(`${id}: not measured on this run.`);
    else if (now < was) problems.push(`${id}: ${now} is below master's ${was}.`);
  }
  return { problems, skipped };
}

/** Scores below their floor (a blocking `min` limit), and scores with no floor. */
export function floorComparison(
  thresholds: Thresholds,
  head: Record<string, number>,
): { problems: string[]; skipped: string[] } {
  const problems: string[] = [];
  const skipped: string[] = [];
  for (const [id, now] of Object.entries(head).sort(([a], [b]) => a.localeCompare(b))) {
    const floor = thresholds.limits[id];
    if (floor?.direction !== 'min' || floor.blocking === false) {
      skipped.push(`${id}: ${THRESHOLDS_FILE} has no floor for it.`);
    } else if (now < floor.value) {
      problems.push(`${id}: ${now} is below its floor of ${floor.value} in ${THRESHOLDS_FILE}.`);
    }
  }
  return { problems, skipped };
}

/** The coverage and mutation scores in a reports directory's gate reports. */
export function metricsFromReports(reportsDir: string): Record<string, number> {
  const found: Record<string, number> = {};
  for (const [gate, prefix] of Object.entries(SCORED)) {
    const file = join(reportsDir, 'gates', `${gate}.json`);
    if (!existsSync(file)) continue;
    const metrics = JSON.parse(readFileSync(file, 'utf8')).result?.metrics ?? {};
    for (const [id, value] of Object.entries(metrics)) {
      if (id.startsWith(prefix) && typeof value === 'number') found[id] = value;
    }
  }
  return found;
}

/** Runs the gh CLI and returns what it printed. */
export type Gh = (args: string[]) => string;

export const realGh =
  (root: string): Gh =>
  (args) =>
    execFileSync('gh', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

/** Master's latest successful gauntlet run, through the gh CLI; null if there is none. */
export function fetchMasterBaseline(root: string, gh: Gh = realGh(root)): Baseline | null {
  const list = gh([
    ...['run', 'list', '--workflow', 'gauntlet.yml', '--branch', 'master', '--event', 'push'],
    ...['--status', 'success', '--limit', '1', '--json', 'databaseId,headSha'],
  ]);
  const [run] = JSON.parse(list) as { databaseId: number; headSha: string }[];
  if (!run) return null;
  const dir = mkdtempSync(join(tmpdir(), 'ratchet-'));
  try {
    gh(['run', 'download', String(run.databaseId), '--name', 'gauntlet-reports', '--dir', dir]);
    const label = `run ${run.databaseId} (${run.headSha.slice(0, 7)})`;
    return { run: label, metrics: metricsFromReports(dir) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export interface RatchetIo extends GateIo {
  fetchBaseline: () => Baseline | null;
}

/**
 * Master's thresholds (the PR's base), or why they can't be read. Only the parts the ratchet
 * compares are read, so a gate-change that retires another section still compares (ADR-0077).
 */
function masterThresholds(io: RatchetIo): Thresholds | string {
  const base = baseCommit(io.root, readPullRequest(io.env.GITHUB_EVENT_PATH)?.baseSha ?? null);
  const text = base === null ? null : git(io.root, ['show', `${base}:${THRESHOLDS_FILE}`]);
  if (text === null) return `no ${THRESHOLDS_FILE} on master to compare with.`;
  try {
    const { limits, trace } = JSON.parse(text) ?? {};
    return parseThresholds(JSON.stringify({ limits, trace }));
  } catch (err) {
    return String(err);
  }
}

function compareThresholds(io: RatchetIo): string[] {
  const base = masterThresholds(io);
  if (typeof base === 'string') return [base];
  try {
    return thresholdProblems(base, readThresholds(io.root));
  } catch (err) {
    return [String(err)];
  }
}

/** Master's baseline; null if master has never had a successful run; a string if reading failed. */
function fetchSafely(io: RatchetIo): Baseline | null | string {
  try {
    return io.fetchBaseline();
  } catch (err) {
    return `no baseline: reading master's gauntlet-reports failed (${String(err)}).`;
  }
}

/** What one step of G-RATCHET checks: both parts, or one of them. */
export type RatchetPart = 'all' | 'thresholds' | 'scores';

const PARTS: readonly RatchetPart[] = ['thresholds', 'scores'];

interface PartResult {
  problems: string[];
  value: string;
  skipped: string[];
  extra: Record<string, unknown>;
}

/**
 * Master has never had a successful run, so there are no scores to compare with: checks the
 * floors in master's thresholds instead (ADR-0031). A failed download never comes here.
 */
function compareFloors(io: RatchetIo, head: Record<string, number>): PartResult {
  const value =
    'no baseline: master has no successful gauntlet run; ' +
    `checked ${Object.keys(head).length} scores against the ${THRESHOLDS_FILE} floors on master`;
  const base = masterThresholds(io);
  const floors =
    typeof base === 'string' ? { problems: [base], skipped: [] } : floorComparison(base, head);
  const extra = { skipped: floors.skipped, baseline: null, fallback: 'thresholds', metrics: head };
  return { problems: floors.problems, value, skipped: floors.skipped, extra };
}

/** Compares this run's scores with master's latest successful gauntlet run. */
function compareScores(io: RatchetIo): PartResult {
  const baseline = fetchSafely(io);
  const head = metricsFromReports(join(io.root, 'reports'));
  if (baseline === null) return compareFloors(io, head);
  const from = typeof baseline === 'string' ? null : baseline.run;
  const value = `${Object.keys(head).length} scores against master${from ? ` ${from}` : ''}`;
  if (typeof baseline === 'string') {
    return {
      problems: [baseline],
      value,
      skipped: [],
      extra: { skipped: [], baseline: from, fallback: null, metrics: head },
    };
  }
  const scores = scoreComparison(baseline.metrics, head);
  const extra = { skipped: scores.skipped, baseline: from, fallback: null, metrics: head };
  return { problems: scores.problems, value, skipped: scores.skipped, extra };
}

function checkPart(io: RatchetIo, part: RatchetPart): PartResult {
  if (part === 'thresholds') {
    return {
      problems: compareThresholds(io),
      value: 'thresholds against master',
      skipped: [],
      extra: {},
    };
  }
  const scores = compareScores(io);
  if (part === 'scores') return scores;
  return {
    ...scores,
    problems: [...compareThresholds(io), ...scores.problems],
    value: `thresholds and ${scores.value}`,
  };
}

/** Runs the ratchet, or one part of it. Returns the exit code: 0 pass, 1 fail. */
export function ratchetGate(io: RatchetIo, part: RatchetPart = 'all'): number {
  const { problems, value, skipped, extra } = checkPart(io, part);
  const name = part === 'all' ? 'ratchet' : `ratchet (${part})`;
  const lines = [`\n${name}: ${problems.length === 0 ? 'PASS' : 'FAIL'}. ${value}.`];
  lines.push(...problems.map((p) => `  - ${p}`), ...skipped.map((s) => `  skipped: ${s}`));
  io.write(`${lines.join('\n')}\n`);
  addToResult(io.resultFile, value, problems, extra);
  return problems.length === 0 ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  const root = process.cwd();
  const args = process.argv.slice(2);
  const part = args.length === 0 ? 'all' : PARTS.find((p) => p === args[0] && args.length === 1);
  if (part === undefined) {
    process.stdout.write('usage: node gates/scripts/ratchet.ts [thresholds|scores]\n');
    process.exitCode = 2;
  } else {
    process.exitCode = ratchetGate(
      {
        root,
        env: process.env,
        resultFile: process.env.GATE_RESULT,
        write: (text) => process.stdout.write(text),
        fetchBaseline: () => fetchMasterBaseline(root),
      },
      part,
    );
  }
}
