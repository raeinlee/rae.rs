// G-SELF: the gate self-test. Owner-controlled (whitepaper §6.1, §6.4; ADR-0002 §4, ADR-0017).
//
//   node gates/scripts/selftest.ts   run from the repo root; writes $GATE_RESULT
//
// Every patch in gates/selftest/ must make each gate its name lists fail. G-SELF fails when:
// - a gate in gates/gauntlet/, other than G-SELF, has no patch, or a patch names an unknown gate
//   (gates only the publish profile runs are proven through G-PUBLISH, which runs them, ADR-0152),
//   names G-SELF, or is not named <gates>--<what>.patch;
// - a named gate fails without any patch (the control run), so its patches would prove nothing;
// - a patch no longer applies, or any gate it names passes or writes no report with it applied;
// - in CI, a named gate is meant for another platform. Locally that patch is skipped, visibly.
//
// Each run happens in a fresh git worktree of HEAD in the system's temporary directory: the
// control run first, then one worktree per patch, one at a time (the browser gates use fixed
// ports). A patch is applied, installed (with the lockfile pnpm writes, if it changes
// package.json), committed with an agent co-author trailer (G-SECRETS reads commits),
// and its gates run with `node gates/run.mjs --profile pr --only <gates>`. The inner runs see
// neither the PR's event file nor the job summary, so they judge the patch alone and leave the
// PR's page alone. Their output goes to reports/selftest/<patch>.log.
//
// CI splits G-SELF across jobs (ADR-0061) the way gates/run.mjs splits the gauntlet: with
// SELFTEST_ONLY=<id,...> a job runs only the patches that name a listed gate; with
// SELFTEST_EXCEPT=<id,...>, the catch-all, every patch that names none of them. The control run
// covers exactly the gates the chosen patches name. Only a run without SELFTEST_ONLY checks the
// patch list itself (every gate has a patch, every name is valid), so the catch-all does it once.
// The result records the selection, which the merge of CI's reports checks (merge-reports.ts).
// Without either variable G-SELF runs every patch, as nightly and `pnpm gauntlet:selftest` do.
//
// CI also splits G-BDD's patches by engine (ADR-0091): with SELFTEST_ONLY=G-BDD and
// SELFTEST_ENGINES=<engine,...>, G-SELF sets BDD_ENGINES to those engines on its control run and
// patch runs, so each engine must catch the patch on its own. SELFTEST_ENGINES beside any other
// selection, or naming an unknown engine or one twice, is refused before anything runs. The inner
// runs never see a BDD_ENGINES set outside (ADR-0089): without SELFTEST_ENGINES, a G-BDD patch is
// judged in every engine. The result records the engines with the selection.
//
// The patch runs, never the control run, get SELFTEST_STOP_AT_FIRST_FAILURE=1: a gate that reads
// it (G-BDD, ADR-0091) stops at its first failure, which can make it fail sooner but never pass.
//
// G-SELF runs on the nightly profile and on PRs labelled gate-change (OD-8, whitepaper §6.1). Every
// other run reports it skipped: local runs, which have no PR, and PRs without the label, even ones
// that change gates/. `pnpm gauntlet:selftest` runs it on demand.

import { execFileSync, spawnSync } from 'node:child_process';
import {
  closeSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadManifests } from '../run.mjs';
import { addToResult, type GateIo, git } from './labels.ts';
import { BDD_ENGINES, ENGINES, STOP_AT_FIRST_FAILURE } from './playwright-gate.ts';
import { PUBLISH_PROFILE } from './publication.ts';
import { readPullRequest } from './snapshots.ts';

export const SELFTEST_DIR = 'gates/selftest';
export const MANIFESTS_DIR = 'gates/gauntlet';
export const LOG_DIR = 'reports/selftest';
/** Every patch is committed as an agent would commit it, so gates that read commits judge it so. */
export const AGENT_TRAILER = 'Co-Authored-By: Claude <noreply@anthropic.com>';
/** The longest one inner run may take. */
const RUN_TIMEOUT_MS = 20 * 60 * 1000;
/** Variables the inner runs must not see: the PR's event, the job summary, the outer gate's. */
const HIDDEN_ENV = [
  'GITHUB_EVENT_PATH',
  'GITHUB_EVENT_NAME',
  'GITHUB_STEP_SUMMARY',
  'GAUNTLET_PROFILE',
  'GAUNTLET_RUN',
  'GATE_ID',
  'GATE_RESULT',
  'SELFTEST_ONLY',
  'SELFTEST_EXCEPT',
  'SELFTEST_ENGINES',
  // Only G-SELF sets these on its inner runs: BDD_ENGINES from SELFTEST_ENGINES (ADR-0089,
  // ADR-0091), and the stop on its patch runs alone.
  BDD_ENGINES,
  STOP_AT_FIRST_FAILURE,
];
/** The gate whose patches SELFTEST_ENGINES splits by engine (ADR-0091). */
export const ENGINE_GATE = 'G-BDD';

export interface Patch {
  file: string;
  gates: string[];
  what: string;
}

const PATCH_NAME = /^(G-[A-Z0-9]+(?:\+G-[A-Z0-9]+)*)--([a-z0-9]+(?:-[a-z0-9]+)*)\.patch$/;

/** The gates a patch file must make fail, and what it does; null for a badly named file. */
export function parsePatchName(file: string): Patch | null {
  const match = PATCH_NAME.exec(file);
  if (!match?.[1] || !match[2]) return null;
  const gates = match[1].split('+');
  if (new Set(gates).size !== gates.length) return null;
  return { file, gates, what: match[2] };
}

/** The well-named patches, and what is wrong with the set of patches as a whole. */
export function planProblems(
  gates: { id: string }[],
  files: string[],
): { patches: Patch[]; problems: string[] } {
  const known = new Set(gates.map((g) => g.id));
  const patches: Patch[] = [];
  const problems: string[] = [];
  for (const file of [...files].sort()) {
    const patch = parsePatchName(file);
    const issue =
      patch === null
        ? `${file} is not named <gates>--<what>.patch (ADR-0002 §4).`
        : patchIssue(patch, known);
    if (patch !== null && issue === null) patches.push(patch);
    problems.push(...(issue === null ? [] : [issue]));
  }
  const covered = new Set(patches.flatMap((p) => p.gates));
  const bare = [...known].filter((id) => id !== 'G-SELF' && !covered.has(id)).sort();
  const missing = bare.map(
    (id) => `${id} has no self-test patch in ${SELFTEST_DIR}/, so nothing proves it can fail.`,
  );
  return { patches, problems: [...missing, ...problems] };
}

function patchIssue(patch: Patch, known: Set<string>): string | null {
  if (patch.gates.includes('G-SELF'))
    return `${patch.file} names G-SELF: G-SELF cannot prove itself.`;
  const unknown = patch.gates.find((id) => !known.has(id));
  if (unknown === undefined) return null;
  return `${patch.file} names ${unknown}, which has no manifest in ${MANIFESTS_DIR}/.`;
}

/**
 * Which patches a run proves: those naming a gate in `only`, or those naming none in `except`.
 * `engines`, only beside `only: ['G-BDD']`, are the engines G-BDD is judged in (ADR-0091).
 */
export type Selection = { only: string[]; engines?: string[] } | { except: string[] };

const idList = (value: string | undefined): string[] =>
  (value ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter((id) => id !== '');

/** The selection SELFTEST_ONLY or SELFTEST_EXCEPT asks for; null selection means every patch. */
export function readSelection(env: NodeJS.ProcessEnv): {
  selection: Selection | null;
  problem: string | null;
} {
  const only = idList(env.SELFTEST_ONLY);
  const except = idList(env.SELFTEST_EXCEPT);
  const engines = idList(env.SELFTEST_ENGINES);
  const refused = (problem: string) => ({ selection: null, problem });
  if (only.length > 0 && except.length > 0)
    return refused('SELFTEST_ONLY and SELFTEST_EXCEPT cannot be used together.');
  if (engines.length > 0) {
    const problem = engineProblem(only, engines);
    if (problem !== null) return refused(problem);
    return { selection: { only, engines: ENGINES.filter((e) => engines.includes(e)) }, problem };
  }
  if (only.length > 0) return { selection: { only }, problem: null };
  if (except.length > 0) return { selection: { except }, problem: null };
  return { selection: null, problem: null };
}

/** What is wrong with SELFTEST_ENGINES: a selection other than G-BDD's, or a bad engine. */
function engineProblem(only: string[], engines: string[]): string | null {
  if (only.length !== 1 || only[0] !== ENGINE_GATE)
    return `SELFTEST_ENGINES needs SELFTEST_ONLY=${ENGINE_GATE}: it splits only ${ENGINE_GATE}'s patches by engine (ADR-0091).`;
  const unknown = engines.find((e) => !(ENGINES as readonly string[]).includes(e));
  if (unknown !== undefined)
    return `SELFTEST_ENGINES names "${unknown}", which is not one of ${ENGINES.join(', ')}.`;
  const twice = engines.find((e, i) => engines.indexOf(e) !== i);
  return twice === undefined ? null : `SELFTEST_ENGINES names "${twice}" twice.`;
}

/** The patches a selection keeps. Together, `only` jobs and their `except` catch-all keep each once. */
export function selectPatches(patches: Patch[], selection: Selection | null): Patch[] {
  if (selection === null) return patches;
  const listed = 'only' in selection ? selection.only : selection.except;
  const names = (p: Patch) => p.gates.some((id) => listed.includes(id));
  return patches.filter((p) => ('only' in selection ? names(p) : !names(p)));
}

/** How a selection reads in the log and in problems. */
function selectionLabel(selection: Selection): string {
  if (!('only' in selection)) return `SELFTEST_EXCEPT=${selection.except.join(',')}`;
  const engines = selection.engines ? `, SELFTEST_ENGINES=${selection.engines.join(',')}` : '';
  return `SELFTEST_ONLY=${selection.only.join(',')}${engines}`;
}

/** The engines a selection judges G-BDD in, or null for every engine. */
const enginesOf = (selection: Selection | null): string[] | null =>
  selection !== null && 'only' in selection ? (selection.engines ?? null) : null;

/** What is wrong with a selection: a gate with no manifest, or `only` keeping no patch. */
function selectionProblems(
  selection: Selection | null,
  known: Set<string>,
  kept: Patch[],
): string[] {
  if (selection === null) return [];
  const [name, listed] =
    'only' in selection ? ['SELFTEST_ONLY', selection.only] : ['SELFTEST_EXCEPT', selection.except];
  const unknown = listed
    .filter((id) => !known.has(id))
    .map((id) => `${name} names ${id}, which has no manifest in ${MANIFESTS_DIR}/.`);
  if (unknown.length > 0) return unknown;
  return 'only' in selection && kept.length === 0
    ? [`${selectionLabel(selection)} selects no patch.`]
    : [];
}

/** Why G-SELF does not run, or null when it does: nightly, or on a gate-change PR (OD-8). */
export function skipReason(profile: string, labels: string[]): string | null {
  if (profile === 'nightly' || labels.includes('gate-change')) return null;
  return 'G-SELF runs nightly and on PRs labelled gate-change (OD-8); run it now with `pnpm gauntlet:selftest`.';
}

export type Status = 'pass' | 'fail' | 'skip';

export interface GateRun {
  status: Status;
  reason: string | null;
}

export interface Outcome {
  file: string;
  status: 'caught' | 'missed' | 'broken' | 'skipped';
  detail: string;
  gates: ({ id: string } & GateRun)[];
}

/** Whether every gate a patch names failed with it applied. */
export function judgePatch(patch: Patch, runs: Record<string, GateRun>): Outcome {
  const gates = patch.gates.flatMap((id) => {
    const r = runs[id];
    return r ? [{ id, ...r }] : [];
  });
  const outcome = (status: Outcome['status'], detail: string): Outcome => ({
    file: patch.file,
    status,
    detail,
    gates,
  });
  for (const id of patch.gates) {
    const r = runs[id];
    if (r === undefined) return outcome('broken', `${id} wrote no report.`);
    if (r.status === 'skip')
      return outcome('broken', `${id} skipped (${r.reason}), so the patch proves nothing.`);
    if (r.status === 'pass') return outcome('missed', `${id} passed with the patch applied.`);
  }
  const failed = patch.gates.join(' and ');
  return outcome('caught', `${failed} failed with the patch applied.`);
}

export interface SelftestIo extends GateIo {
  /** The operating system, as Node's process.platform names it. */
  platform: string;
  /** Installs dependencies in a worktree; lockfileChanged when the patch changed package.json. */
  install: (dir: string, lockfileChanged: boolean) => void;
}

type Manifest = { id: string; platforms?: string[] };
type LoadedManifest = Manifest & { profiles: string[] };

/** Why a gate can't run here, or null when it can. */
function platformBlock(gate: Manifest | undefined, platform: string): string | null {
  if (!gate?.platforms || gate.platforms.includes(platform)) return null;
  return `${gate.id} runs on ${gate.platforms.join(', ')} only; this is ${platform}.`;
}

/** The environment for an inner run: G-BDD judged in `engines`, or in every engine for null. */
function innerEnv(env: NodeJS.ProcessEnv, engines: string[] | null): NodeJS.ProcessEnv {
  const copy = { ...env };
  for (const name of HIDDEN_ENV) delete copy[name];
  if (engines !== null) copy[BDD_ENGINES] = engines.join(',');
  return copy;
}

/** A fresh worktree of HEAD, with the main checkout's tool downloads and incremental state. */
function openWorktree(root: string): string {
  const dir = join(mkdtempSync(join(tmpdir(), 'g-self-')), 'repo');
  execFileSync('git', ['worktree', 'add', '-q', '--detach', dir, 'HEAD'], {
    cwd: root,
    stdio: 'ignore',
  });
  mkdirSync(join(dir, '.cache'), { recursive: true });
  const tools = join(root, '.cache', 'tools');
  if (existsSync(tools)) symlinkSync(tools, join(dir, '.cache', 'tools'));
  const state = join(root, '.cache', 'state');
  if (existsSync(state)) cpSync(state, join(dir, '.cache', 'state'), { recursive: true });
  return dir;
}

function closeWorktree(root: string, dir: string): void {
  git(root, ['worktree', 'remove', '--force', dir]);
  rmSync(join(dir, '..'), { recursive: true, force: true });
  git(root, ['worktree', 'prune']);
}

/** Runs gates in a worktree and reads each one's report. */
function runGates(
  dir: string,
  gates: string[],
  env: NodeJS.ProcessEnv,
  log: string,
): Record<string, GateRun> {
  const fd = openSync(log, 'a');
  try {
    const args = ['gates/run.mjs', '--profile', 'pr', '--only', gates.join(',')];
    spawnSync(process.execPath, args, {
      cwd: dir,
      env,
      stdio: ['ignore', fd, fd],
      timeout: RUN_TIMEOUT_MS,
    });
  } finally {
    closeSync(fd);
  }
  const runs: Record<string, GateRun> = {};
  for (const id of gates) {
    const file = join(dir, 'reports', 'gates', `${id}.json`);
    if (!existsSync(file)) continue;
    const report = JSON.parse(readFileSync(file, 'utf8'));
    runs[id] = { status: report.status, reason: report.reason };
  }
  return runs;
}

/** Applies a patch to a worktree's index and files; returns why it failed, or null. */
function applyPatch(dir: string, patchFile: string): string | null {
  const applied = spawnSync('git', ['apply', '--index', patchFile], { cwd: dir, encoding: 'utf8' });
  if (applied.status === 0) return null;
  return applied.stderr.trim().replace(/\s+/g, ' ');
}

function commitPatch(dir: string, patch: Patch): void {
  execFileSync('git', ['add', '-A'], { cwd: dir });
  const message = `G-SELF: ${patch.file}\n\n${AGENT_TRAILER}\n`;
  const identity = ['-c', 'user.name=G-SELF', '-c', 'user.email=g-self@example.invalid'];
  const options = ['-c', 'commit.gpgsign=false', 'commit', '-q', '--no-verify', '-m', message];
  execFileSync('git', [...identity, ...options], { cwd: dir, stdio: 'ignore' });
}

interface Context {
  io: SelftestIo;
  manifests: Map<string, Manifest>;
  /** The control run's environment. */
  env: NodeJS.ProcessEnv;
  /** Where the inner runs judge G-BDD, for the logs: "in every engine", or the engines. */
  engines: string;
  ci: boolean;
  logDir: string;
}

/** A patch run's environment: the control run's, stopping at the first failure (ADR-0091). */
const patchEnv = (ctx: Context): NodeJS.ProcessEnv => ({
  ...ctx.env,
  [STOP_AT_FIRST_FAILURE]: '1',
});

/** The first line of an inner run's log, saying where G-BDD is judged when the run has it. */
const logHeader = (ctx: Context, what: string, gates: string[]) =>
  `G-SELF: ${what}${gates.includes(ENGINE_GATE) ? `; ${ENGINE_GATE} ${ctx.engines}` : ''}\n`;

/** Proves one patch in its own worktree. */
function provePatch(ctx: Context, patch: Patch): Outcome {
  const { io } = ctx;
  const log = join(ctx.logDir, patch.file.replace(/\.patch$/, '.log'));
  writeFileSync(log, logHeader(ctx, patch.file, patch.gates));
  const dir = openWorktree(io.root);
  try {
    const error = applyPatch(dir, join(io.root, SELFTEST_DIR, patch.file));
    if (error !== null)
      return {
        file: patch.file,
        status: 'broken',
        detail: `It no longer applies: ${error}`,
        gates: [],
      };
    const staged = gitOut(dir, ['diff', '--cached', '--name-only']);
    io.install(dir, staged.split('\n').includes('package.json'));
    commitPatch(dir, patch);
    return judgePatch(patch, runGates(dir, patch.gates, patchEnv(ctx), log));
  } catch (err) {
    const detail = `Preparing it failed: ${err instanceof Error ? err.message : String(err)}`;
    return { file: patch.file, status: 'broken', detail, gates: [] };
  } finally {
    closeWorktree(io.root, dir);
  }
}

/** Runs every gate the patches name, with no patch applied; returns the gates that failed. */
function controlRun(ctx: Context, gates: string[]): Set<string> {
  if (gates.length === 0) return new Set();
  const log = join(ctx.logDir, 'control.log');
  writeFileSync(log, logHeader(ctx, 'control run, no patch applied', gates));
  const dir = openWorktree(ctx.io.root);
  try {
    ctx.io.install(dir, false);
    const runs = runGates(dir, gates, ctx.env, log);
    return new Set(
      gates.filter((id) => runs[id]?.status !== 'pass' && runs[id]?.status !== 'skip'),
    );
  } finally {
    closeWorktree(ctx.io.root, dir);
  }
}

/** Why a patch can't be proven before running it, or null. */
function blocked(ctx: Context, patch: Patch, failedControl: Set<string>): Outcome | null {
  const outcome = (status: Outcome['status'], detail: string): Outcome => ({
    file: patch.file,
    status,
    detail,
    gates: [],
  });
  for (const id of patch.gates) {
    const reason = platformBlock(ctx.manifests.get(id), ctx.io.platform);
    if (reason !== null && ctx.ci)
      return outcome('broken', `${reason.slice(0, -1)}, and CI must prove every patch.`);
    if (reason !== null) return outcome('skipped', reason);
  }
  const failed = patch.gates.find((id) => failedControl.has(id));
  return failed === undefined ? null : outcome('broken', `The control run failed for ${failed}.`);
}

function summary(outcomes: Outcome[]): string {
  const caught = outcomes.filter((o) => o.status === 'caught').length;
  const skipped = outcomes.filter((o) => o.status === 'skipped').map((o) => o.file);
  const base = `${caught} of ${outcomes.length} patches caught`;
  return skipped.length === 0 ? base : `${base}, ${skipped.length} skipped (${skipped.join(', ')})`;
}

function proveAll(ctx: Context, patches: Patch[]): { outcomes: Outcome[]; problems: string[] } {
  const runnable = (id: string) => platformBlock(ctx.manifests.get(id), ctx.io.platform) === null;
  const named = [...new Set(patches.flatMap((p) => p.gates))].filter(runnable).sort();
  const failedControl = controlRun(ctx, named);
  const problems = [...failedControl].map(
    (id) => `${id} fails without any patch applied (control run), so its patches prove nothing.`,
  );
  const outcomes: Outcome[] = [];
  for (const patch of patches) {
    const outcome = blocked(ctx, patch, failedControl) ?? provePatch(ctx, patch);
    ctx.io.write(`  ${outcome.status.padEnd(7)} ${patch.file}: ${outcome.detail}\n`);
    outcomes.push(outcome);
    if (outcome.status === 'missed' || outcome.status === 'broken') {
      problems.push(`${patch.file}: ${outcome.status}. ${outcome.detail}`);
    }
  }
  return { outcomes, problems };
}

/** Runs git and returns what it printed; throws if git fails. */
const gitOut = (cwd: string, args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8' });

function patchFiles(root: string): string[] {
  const dir = join(root, SELFTEST_DIR);
  return existsSync(dir) ? readdirSync(dir) : [];
}

/** Fails G-SELF before proving anything, for a selection that cannot run. */
function refuse(io: SelftestIo, problems: string[], recorded: object): number {
  io.write(`\nselftest: FAIL.\n${problems.map((p) => `  - ${p}\n`).join('')}`);
  addToResult(io.resultFile, 'bad selection', problems, recorded);
  return 1;
}

/** Clears the log folder and says what this run proves. Returns the log folder. */
function startRun(io: SelftestIo, count: number, selection: Selection | null): string {
  const logDir = join(io.root, LOG_DIR);
  rmSync(logDir, { recursive: true, force: true });
  mkdirSync(logDir, { recursive: true });
  const dirty = gitOut(io.root, ['status', '--porcelain', '--', '.', ':!reports']);
  const head = gitOut(io.root, ['rev-parse', '--short', 'HEAD']).trim();
  const which = selection === null ? '' : ` (${selectionLabel(selection)})`;
  io.write(`\nselftest: proving ${count} patches${which} against ${head}.\n`);
  if (dirty.trim() !== '') io.write('  note: uncommitted changes are not part of the worktrees.\n');
  return logDir;
}

/** Proves the selected patches, after the control run for the gates they name. */
function proveSelected(io: SelftestIo, selection: Selection | null, recorded: object): number {
  const manifests = (loadManifests(join(io.root, MANIFESTS_DIR)) as LoadedManifest[])
    .filter((m) => m.profiles.some((profile) => profile !== PUBLISH_PROFILE))
    .map((m) => ({ id: m.id, ...(m.platforms ? { platforms: m.platforms } : {}) }));
  const plan = planProblems(manifests, patchFiles(io.root));
  const patches = selectPatches(plan.patches, selection);
  const known = new Set(manifests.map((m) => m.id));
  const chosen = selectionProblems(selection, known, patches);
  if (chosen.length > 0) return refuse(io, chosen, recorded);
  // The patch-list checks belong to the run that sees every patch no other job takes.
  const listProblems = selection !== null && 'only' in selection ? [] : plan.problems;
  const engines = enginesOf(selection);
  const ctx: Context = {
    io,
    manifests: new Map(manifests.map((m) => [m.id, m])),
    env: innerEnv(io.env, engines),
    engines:
      engines === null
        ? 'in every engine'
        : `in ${engines.join(', ')} only (${BDD_ENGINES}=${engines.join(',')})`,
    ci: io.env.GITHUB_ACTIONS === 'true',
    logDir: startRun(io, patches.length, selection),
  };
  const { outcomes, problems } = proveAll(ctx, patches);
  const all = [...listProblems, ...problems];
  const value = summary(outcomes);
  io.write(
    `\nselftest: ${all.length === 0 ? 'PASS' : 'FAIL'}. ${value}.\n${all.map((p) => `  - ${p}\n`).join('')}`,
  );
  addToResult(io.resultFile, value, all, { patches: outcomes, ...recorded });
  return all.length === 0 ? 0 : 1;
}

/** Runs G-SELF. Returns the exit code: 0 pass, 1 fail. */
export async function selftestGate(io: SelftestIo): Promise<number> {
  const { selection, problem } = readSelection(io.env);
  const recorded = selection === null ? {} : { selection };
  if (problem !== null) return refuse(io, [problem], recorded);
  const labels = readPullRequest(io.env.GITHUB_EVENT_PATH)?.labels ?? [];
  const skipped = skipReason(io.env.GAUNTLET_PROFILE ?? 'pr', labels);
  if (skipped !== null) {
    io.write(`\nselftest: SKIP. ${skipped}\n`);
    addToResult(io.resultFile, 'skipped', [], { skipped, ...recorded });
    return 0;
  }
  return proveSelected(io, selection, recorded);
}

/** Installs a worktree's dependencies from the pnpm store, writing the lockfile if needed. */
export function pnpmInstall(dir: string, lockfileChanged: boolean): void {
  const lockfile = lockfileChanged ? '--no-frozen-lockfile' : '--frozen-lockfile';
  execFileSync('pnpm', ['install', lockfile, '--prefer-offline', '--silent'], {
    cwd: dir,
    stdio: 'ignore',
  });
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = await selftestGate({
    root: process.cwd(),
    env: process.env,
    resultFile: process.env.GATE_RESULT,
    write: process.stdout.write.bind(process.stdout),
    platform: process.platform,
    install: pnpmInstall,
  });
}
