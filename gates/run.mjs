// @ts-check
// Gauntlet runner. Owner-controlled (whitepaper §2.4, §6.1; ADR-0002, ADR-0014).
//
// Runs every gate manifest in gates/gauntlet/ for one profile. It never stops at the first
// failure: each gate gets reports/gates/<id>.json and <id>.log, the run gets
// reports/gauntlet.json, and the exit code is 1 only if a blocking gate failed.
//
//   node gates/run.mjs [--profile <name>] [--only <id,id,...> | --except <id,id,...>] [--jobs <n>]
//
// --only runs exactly the named gates, whatever their profile. --except runs the profile's gates
// but the named ones; CI splits the pr profile into jobs with the two (ADR-0059).
//
// Each gate report and the summary record the run's id ($GAUNTLET_RUN), so a reader can tell a
// report from an earlier run; each gate gets the run's selected gates in $GAUNTLET_GATES.
//
// Shared steps (gates/gauntlet/shared/<id>.json) produce what several gates check, such as the
// built site. A step runs once per run, before the first gate that `needs` it, and every run runs
// it again: nothing is reused from an earlier run. A gate whose shared step failed fails too.
//
// Up to --jobs gates run at once (ADR-0014). Gates that name the same resource in `uses` never
// overlap; an `exclusive` gate runs alone, before the others; `after` waits for earlier gates.
// Output is printed, and reports are written, in manifest order whatever finishes first.
//
// `platforms` (ADR-0015) limits a gate, or one step written as { "cmd", "platforms" }, to the
// operating systems it is meant for. Elsewhere the runner skips it, visibly, without starting it.
// In CI it fails instead: CI must run every gate and every step.
//
// Exit codes: 0 pass, 1 a blocking gate failed, 2 bad manifest or bad arguments.

import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { availableParallelism } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

/**
 * @typedef {{ id: string, title: string, order: number, blocking: boolean, profiles: string[],
 *   run: Step[], needs?: string[], uses?: string[], after?: string[], exclusive?: boolean,
 *   platforms?: string[] }} Manifest
 * @typedef {string | { cmd: string, platforms: string[] }} Step
 * @typedef {{ id: string, title: string, run: Step[], uses?: string[] }} SharedStep
 * @typedef {'pass' | 'fail' | 'skip'} Status
 * @typedef {{ run: string, exitCode: number, durationMs: number, skipped?: string }} StepResult
 * @typedef {{ id: string, title: string, blocking: boolean, status: Status, reason: string | null,
 *   durationMs: number, steps: StepResult[], log: string, result: Record<string, unknown> | null,
 *   run: string }} GateReport
 * @typedef {{ id: string, title: string, status: 'pass' | 'fail', durationMs: number,
 *   steps: StepResult[], log: string }} SharedReport
 * @typedef {{ root: string, gateReportsDir: string, sharedReportsDir: string, profile: string,
 *   runId: string, gates: string, env: NodeJS.ProcessEnv, ci: boolean, platform: string }} RunContext
 */

/** A problem with the manifests or the arguments, as opposed to a failing gate. */
export class GauntletError extends Error {}

const ID = /^G-[A-Z0-9]+$/;
const PROFILE = /^[a-z][a-z0-9-]*$/;
/** Shared step ids and resource names. */
const NAME = /^[a-z][a-z0-9-]*$/;
/** Operating systems, as Node's process.platform names them: linux, darwin, win32. */
const PLATFORM = /^[a-z][a-z0-9]*$/;

/** @typedef {Record<string, (v: unknown) => boolean>} Fields */

/** @param {unknown} v */
const validTitle = (v) => typeof v === 'string' && v.trim() !== '';
/** @param {unknown} v */
const validPlatforms = (v) => nonEmptyStrings(v, PLATFORM);

/**
 * A step: a command, or { "cmd": command, "platforms": [...] }.
 * @param {unknown} v
 */
function validStep(v) {
  if (typeof v === 'string') return /\S/.test(v);
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const { cmd, platforms, ...rest } = /** @type {Record<string, unknown>} */ (v);
  return (
    Object.keys(rest).length === 0 &&
    typeof cmd === 'string' &&
    /\S/.test(cmd) &&
    validPlatforms(platforms)
  );
}

/** @param {unknown} v */
const validRun = (v) => Array.isArray(v) && v.length > 0 && v.every(validStep);
/** @param {unknown} v */
const validUses = (v) => nonEmptyStrings(v, NAME);

/** @type {Fields} */
const GATE_FIELDS = {
  id: (v) => typeof v === 'string' && ID.test(v),
  title: validTitle,
  order: (v) => Number.isInteger(v) && Number(v) >= 0,
  blocking: (v) => typeof v === 'boolean',
  profiles: (v) => nonEmptyStrings(v, PROFILE),
  run: validRun,
};

/** @type {Fields} */
const GATE_OPTIONAL = {
  needs: (v) => nonEmptyStrings(v, NAME),
  uses: validUses,
  after: (v) => nonEmptyStrings(v, ID),
  exclusive: (v) => typeof v === 'boolean',
  platforms: validPlatforms,
};

/** @type {Fields} */
const SHARED_FIELDS = {
  id: (v) => typeof v === 'string' && NAME.test(v),
  title: validTitle,
  run: validRun,
};

/** @type {Fields} */
const SHARED_OPTIONAL = { uses: validUses };

/**
 * @param {unknown} v
 * @param {RegExp} pattern
 */
function nonEmptyStrings(v, pattern) {
  return (
    Array.isArray(v) && v.length > 0 && v.every((s) => typeof s === 'string' && pattern.test(s))
  );
}

/** @param {string} file */
function readObject(file) {
  /** @type {unknown} */
  let data;
  try {
    data = JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    throw new GauntletError(`${file}: not valid JSON (${String(err)})`);
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new GauntletError(`${file}: a manifest must be a JSON object`);
  }
  return /** @type {Record<string, unknown>} */ (data);
}

/**
 * Reads one manifest and checks its fields and its file name.
 * @param {string} file
 * @param {Fields} required
 * @param {Fields} optional
 */
function parseFile(file, required, optional) {
  const record = readObject(file);
  const unknown = Object.keys(record).filter((k) => !(k in required || k in optional));
  if (unknown.length > 0)
    throw new GauntletError(`${file}: unknown field(s) ${unknown.join(', ')}`);
  for (const [key, valid] of Object.entries(required)) {
    if (!valid(record[key])) throw new GauntletError(`${file}: missing or invalid "${key}"`);
  }
  for (const [key, valid] of Object.entries(optional)) {
    if (key in record && !valid(record[key])) throw new GauntletError(`${file}: invalid "${key}"`);
  }
  if (basename(file) !== `${record.id}.json`) {
    throw new GauntletError(`${file}: the file must be named ${record.id}.json`);
  }
  return record;
}

/** @param {string} dir */
function jsonFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => join(dir, f));
}

/**
 * Reads every manifest in a directory, sorted by order, then by id.
 * @param {string} dir
 * @returns {Manifest[]}
 */
export function loadManifests(dir) {
  return jsonFiles(dir)
    .map((f) => /** @type {Manifest} */ (parseFile(f, GATE_FIELDS, GATE_OPTIONAL)))
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}

/**
 * Reads every shared step in a directory, by id.
 * @param {string} dir
 * @returns {Map<string, SharedStep>}
 */
export function loadSharedSteps(dir) {
  const steps = jsonFiles(dir).map(
    (f) => /** @type {SharedStep} */ (parseFile(f, SHARED_FIELDS, SHARED_OPTIONAL)),
  );
  return new Map(steps.map((s) => [s.id, s]));
}

/**
 * Checks what the manifests say about each other: needs name shared steps, after names gates
 * that come earlier, and an exclusive gate waits for no other gate.
 * @param {Manifest[]} manifests sorted, as loadManifests returns them
 * @param {Map<string, SharedStep>} shared
 */
function checkRelations(manifests, shared) {
  const position = new Map(manifests.map((m, i) => [m.id, i]));
  manifests.forEach((m, i) => {
    const unknown = (m.needs ?? []).filter((need) => !shared.has(need));
    if (unknown.length > 0) {
      throw new GauntletError(`${m.id}: needs "${unknown[0]}", which is no shared step`);
    }
    const later = (m.after ?? []).filter((id) => (position.get(id) ?? i) >= i);
    if (later.length > 0) {
      throw new GauntletError(`${m.id}: "after" names ${later[0]}, which is not an earlier gate`);
    }
    if (m.exclusive && m.after) {
      throw new GauntletError(
        `${m.id}: an exclusive gate runs first, so it cannot wait for others`,
      );
    }
  });
}

/**
 * @param {Manifest[]} manifests
 * @param {string} profile
 * @param {string[] | undefined} only
 * @param {string[] | undefined} except
 */
function selectGates(manifests, profile, only, except) {
  if (only !== undefined && except !== undefined) {
    throw new GauntletError('--only and --except cannot be used together');
  }
  const known = new Set(manifests.map((m) => m.id));
  const unknown = [...(only ?? []), ...(except ?? [])].filter((id) => !known.has(id));
  if (unknown.length > 0) throw new GauntletError(`unknown gate(s): ${unknown.join(', ')}`);
  if (only !== undefined) return manifests.filter((m) => only.includes(m.id));
  const left = except ?? [];
  return manifests.filter((m) => m.profiles.includes(profile) && !left.includes(m.id));
}

/**
 * @param {string} command
 * @param {{ cwd: string, env: NodeJS.ProcessEnv, log: (s: string) => void }} options
 * @returns {Promise<StepResult>}
 */
function runStep(command, { cwd, env, log }) {
  log(`$ ${command}\n`);
  const started = Date.now();
  return new Promise((done) => {
    const child = spawn(command, { cwd, env, shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.setEncoding('utf8').on('data', log);
    child.stderr.setEncoding('utf8').on('data', log);
    child.on('error', (err) => log(`gauntlet: could not start the step: ${err.message}\n`));
    child.on('close', (code) => {
      done({ run: command, exitCode: code ?? 1, durationMs: Date.now() - started });
    });
  });
}

/**
 * Reads what a gate wrote to $GATE_RESULT, if anything.
 * @param {string} file
 * @returns {{ result: Record<string, unknown> | null, error: string | null }}
 */
function readResult(file) {
  if (!existsSync(file)) return { result: null, error: null };
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'));
    if (typeof data === 'object' && data !== null && !Array.isArray(data)) {
      return { result: data, error: null };
    }
  } catch {
    // Reported below.
  }
  return { result: null, error: 'the gate wrote a result file that is not a JSON object' };
}

/**
 * @param {StepResult[]} steps
 * @param {{ result: Record<string, unknown> | null, error: string | null }} read
 * @returns {{ status: Status, reason: string | null }}
 */
function judge(steps, { result, error }) {
  if (steps.some((s) => s.exitCode !== 0)) return { status: 'fail', reason: error };
  if (error !== null) return { status: 'fail', reason: error };
  const skipped = result?.skipped;
  if (typeof skipped === 'string') return { status: 'skip', reason: skipped };
  return { status: 'pass', reason: null };
}

/** @param {(string | null)[]} lines */
const text = (lines) => lines.filter((l) => l !== null).join('');

/**
 * A log that goes to a file as it is written and is kept for the console, which prints it later.
 * @param {string} file
 * @param {string[]} output
 */
function logTo(file, output) {
  writeFileSync(file, '');
  /** @param {string} s */
  return (s) => {
    output.push(s);
    appendFileSync(file, s);
  };
}

/**
 * Why something limited to `platforms` can't run here, or null when it can.
 * @param {string[] | undefined} platforms
 * @param {RunContext} ctx
 */
function platformMismatch(platforms, ctx) {
  if (!platforms || platforms.includes(ctx.platform)) return null;
  return `runs on ${platforms.join(', ')} only`;
}

/**
 * Runs a step, or passes over it when it is meant for another platform: skipped locally, a
 * failure in CI.
 * @param {Step} step
 * @param {RunContext} ctx
 * @param {NodeJS.ProcessEnv} env
 * @param {(s: string) => void} log
 * @returns {Promise<StepResult>}
 */
async function runOneStep(step, ctx, env, log) {
  const command = typeof step === 'string' ? step : step.cmd;
  const mismatch = platformMismatch(typeof step === 'string' ? undefined : step.platforms, ctx);
  if (mismatch === null) return runStep(command, { cwd: ctx.root, env, log });
  if (ctx.ci) {
    log(
      `$ ${command}\ngauntlet: ${mismatch}, and CI must run every step; this runner is ${ctx.platform}.\n`,
    );
    return { run: command, exitCode: 1, durationMs: 0 };
  }
  const skipped = `${mismatch}; this is ${ctx.platform}.`;
  log(`$ ${command}\ngauntlet: skipped, ${skipped}\n`);
  return { run: command, exitCode: 0, durationMs: 0, skipped };
}

/**
 * @param {Step[]} commands
 * @param {RunContext} ctx
 * @param {NodeJS.ProcessEnv} env
 * @param {(s: string) => void} log
 */
async function runSteps(commands, ctx, env, log) {
  /** @type {StepResult[]} */
  const steps = [];
  for (const step of commands) steps.push(await runOneStep(step, ctx, env, log));
  return steps;
}

/**
 * The verdict of a gate the runner does not start: a failed shared step, or another platform.
 * @param {Manifest} gate
 * @param {RunContext} ctx
 * @param {SharedReport[]} failed
 * @returns {{ status: Status, reason: string } | null}
 */
function notRun(gate, ctx, failed) {
  const mismatch = platformMismatch(gate.platforms, ctx);
  if (mismatch !== null && ctx.ci) {
    return {
      status: 'fail',
      reason: `${mismatch}, and CI must run every gate; this runner is ${ctx.platform}.`,
    };
  }
  if (mismatch !== null) return { status: 'skip', reason: `${mismatch}; this is ${ctx.platform}.` };
  if (failed.length > 0) return { status: 'fail', reason: failedNeeds(failed, ctx) };
  return null;
}

/**
 * Adds the steps skipped on this platform to a passing gate's reason, so a partial run shows.
 * @param {{ status: Status, reason: string | null }} verdict
 * @param {StepResult[]} steps
 */
function withSkippedSteps(verdict, steps) {
  const skipped = steps.filter((s) => s.skipped);
  if (verdict.status !== 'pass' || skipped.length === 0) return verdict;
  return {
    status: verdict.status,
    reason: skipped.map((s) => `skipped "${s.run}": ${s.skipped}`).join(' '),
  };
}

/**
 * @param {RunContext} ctx
 * @param {string} label
 */
const heading = (ctx, label) => (ctx.ci ? `::group::${label}\n` : `\n── ${label}\n`);
/** @param {RunContext} ctx */
const closing = (ctx) => (ctx.ci ? '::endgroup::\n' : null);

/**
 * @param {string} file
 * @param {unknown} data
 */
const writeJson = (file, data) => writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);

/**
 * Runs a shared step and writes reports/shared/<id>.json and <id>.log.
 * @param {SharedStep} step
 * @param {RunContext} ctx
 * @param {string[]} output
 * @returns {Promise<SharedReport>}
 */
async function runShared(step, ctx, output) {
  const log = logTo(join(ctx.sharedReportsDir, `${step.id}.log`), output);
  output.push(heading(ctx, `shared ${step.id}: ${step.title}`));
  const started = Date.now();
  const env = {
    ...ctx.env,
    GAUNTLET_PROFILE: ctx.profile,
    GAUNTLET_RUN: ctx.runId,
    SHARED_STEP: step.id,
  };
  const steps = await runSteps(step.run, ctx, env, log);
  output.push(text([closing(ctx)]));
  /** @type {SharedReport} */
  const report = {
    id: step.id,
    title: step.title,
    status: steps.every((s) => s.exitCode === 0) ? 'pass' : 'fail',
    durationMs: Date.now() - started,
    steps,
    log: `${step.id}.log`,
  };
  writeJson(join(ctx.sharedReportsDir, `${step.id}.json`), report);
  return report;
}

/**
 * Why a gate cannot run: the shared steps it needs that failed.
 * @param {SharedReport[]} failed
 * @param {RunContext} ctx
 */
function failedNeeds(failed, ctx) {
  const where = (/** @type {SharedReport} */ r) =>
    relative(ctx.root, join(ctx.sharedReportsDir, r.log)).split('\\').join('/');
  return failed
    .map((r) => `the shared step "${r.id}" (${r.title}) failed; see ${where(r)}`)
    .join('. ');
}

/**
 * Runs one gate, or fails it without running when a shared step it needs failed.
 * @param {Manifest} gate
 * @param {RunContext} ctx
 * @param {string[]} output
 * @param {SharedReport[]} failed the shared steps this gate needs that failed
 * @returns {Promise<GateReport>}
 */
async function runGate(gate, ctx, output, failed) {
  const resultFile = join(ctx.gateReportsDir, `${gate.id}.result.json`);
  const log = logTo(join(ctx.gateReportsDir, `${gate.id}.log`), output);
  rmSync(resultFile, { force: true });
  const env = {
    ...ctx.env,
    GAUNTLET_PROFILE: ctx.profile,
    GAUNTLET_RUN: ctx.runId,
    GAUNTLET_GATES: ctx.gates,
    GATE_ID: gate.id,
    GATE_RESULT: resultFile,
  };
  output.push(heading(ctx, `${gate.id} ${gate.title}`));
  const started = Date.now();
  const blocked = notRun(gate, ctx, failed);
  if (blocked) log(`gauntlet: not run (${blocked.status}): ${blocked.reason}\n`);
  const steps = blocked ? [] : await runSteps(gate.run, ctx, env, log);
  output.push(text([closing(ctx)]));
  const read = readResult(resultFile);
  rmSync(resultFile, { force: true });
  /** @type {GateReport} */
  const report = {
    id: gate.id,
    title: gate.title,
    blocking: gate.blocking,
    ...(blocked ?? withSkippedSteps(judge(steps, read), steps)),
    durationMs: Date.now() - started,
    steps,
    log: `${gate.id}.log`,
    result: read.result,
    run: ctx.runId,
  };
  writeJson(join(ctx.gateReportsDir, `${gate.id}.json`), report);
  return report;
}

/**
 * One shared step or gate to run. Its output waits in `output` until its turn to be printed.
 * @typedef {{ key: string, uses: string[], deps: string[], output: string[], started: boolean,
 *   done: boolean, start: () => Promise<unknown> }} Task
 */

/**
 * @typedef {{ held: Set<string>, running: number, errors: unknown[] }} SchedulerState
 */

/**
 * Whether a task may start: not started yet, its dependencies are done, and no running task holds
 * a resource it uses.
 * @param {Task} t
 * @param {Map<string, Task>} byKey
 * @param {Set<string>} held
 */
const isReady = (t, byKey, held) =>
  !t.started &&
  t.deps.every((d) => byKey.get(d)?.done === true) &&
  t.uses.every((r) => !held.has(r));

/**
 * Starts a task and calls `after` once it has finished, whether it succeeded or threw.
 * @param {Task} t
 * @param {SchedulerState} state
 * @param {() => void} after
 */
function launch(t, state, after) {
  t.started = true;
  state.running += 1;
  for (const r of t.uses) state.held.add(r);
  t.start()
    .catch((err) => state.errors.push(err))
    .finally(() => {
      t.done = true;
      state.running -= 1;
      for (const r of t.uses) state.held.delete(r);
      after();
    });
}

/**
 * Runs tasks, at most `jobs` at once. A task starts once the tasks it depends on are done and no
 * running task holds a resource it uses; earlier tasks in the list go first.
 * @param {Task[]} tasks
 * @param {Map<string, Task>} byKey every task of the run, for dependencies
 * @param {number} jobs
 * @param {() => void} onDone called after each task finishes
 * @returns {Promise<void>}
 */
function schedule(tasks, byKey, jobs, onDone) {
  /** @type {SchedulerState} */
  const state = { held: new Set(), running: 0, errors: [] };
  return new Promise((resolveAll, rejectAll) => {
    const pump = () => {
      if (!tasks.every((t) => t.done)) {
        startReady(tasks, byKey, jobs, state, () => {
          onDone();
          pump();
        });
      } else if (state.errors.length > 0) rejectAll(state.errors[0]);
      else resolveAll();
    };
    pump();
  });
}

/**
 * Starts every task that may start now, in list order, while fewer than `jobs` run.
 * @param {Task[]} tasks
 * @param {Map<string, Task>} byKey
 * @param {number} jobs
 * @param {SchedulerState} state
 * @param {() => void} after
 */
function startReady(tasks, byKey, jobs, state, after) {
  for (const t of tasks) {
    if (state.running < jobs && isReady(t, byKey, state.held)) launch(t, state, after);
  }
}

/**
 * The run's summary, reports/gauntlet.json. gates/scripts/merge-reports.ts builds CI's from the
 * summaries of its jobs.
 * @param {string} profile
 * @param {Pick<GateReport, 'id' | 'title' | 'blocking' | 'status' | 'reason' | 'durationMs'>[]} reports
 * @param {Pick<SharedReport, 'id' | 'title' | 'status' | 'durationMs'>[]} shared
 * @param {{ wallMs: number, jobs: number, run?: string | null }} timing `run` is the run id, which
 *   every gate report of the run also records
 */
export function summarize(profile, reports, shared, { wallMs, jobs, run = null }) {
  /** @param {Status} s */
  const count = (s) => reports.filter((r) => r.status === s).length;
  const blockingFailure = reports.some((r) => r.blocking && r.status === 'fail');
  return {
    profile,
    status: blockingFailure ? 'fail' : 'pass',
    run,
    counts: { pass: count('pass'), fail: count('fail'), skip: count('skip') },
    wallMs,
    jobs,
    gates: reports.map(({ id, title, blocking, status, reason, durationMs }) => ({
      id,
      title,
      blocking,
      status,
      reason,
      durationMs,
    })),
    shared: shared.map(({ id, title, status, durationMs }) => ({ id, title, status, durationMs })),
  };
}

/** @typedef {ReturnType<typeof summarize>} Summary */

/** @param {Summary['gates'][number]} g */
function label(g) {
  const note = g.status === 'fail' && !g.blocking ? ' (non-blocking)' : '';
  return `${g.status}${note}${g.reason ? `: ${g.reason}` : ''}`;
}

/** @param {number} ms */
const seconds = (ms) => (ms / 1000).toFixed(1);

/** @param {Summary} summary */
function timingLine(summary) {
  const all = [...summary.gates, ...summary.shared].reduce((n, t) => n + t.durationMs, 0);
  return `Wall time ${seconds(summary.wallMs)} s, up to ${summary.jobs} at a time. The gates and shared steps took ${seconds(all)} s in all.\n`;
}

/** @param {Summary} summary */
export function textSummary(summary) {
  const { profile, status, counts, gates, shared } = summary;
  if (gates.length === 0)
    return `\nGauntlet (${profile}): no gates in this profile, nothing ran.\n`;
  const head = `\nGauntlet (${profile}): ${status.toUpperCase()}. ${counts.pass} passed, ${counts.fail} failed, ${counts.skip} skipped.\n`;
  /** @param {string} name @param {number} ms @param {string} what */
  const row = (name, ms, what) => `  ${name.padEnd(12)} ${seconds(ms).padStart(6)} s  ${what}\n`;
  const rows = gates.map((g) => row(g.id, g.durationMs, label(g)));
  const steps = shared.map((s) => row(`shared ${s.id}`, s.durationMs, s.status));
  return head + rows.join('') + steps.join('') + timingLine(summary);
}

/** @param {Summary} summary */
export function markdownSummary(summary) {
  const { profile, status, counts, gates } = summary;
  const rows = gates.map((g) => `| ${g.id} | ${g.title} | ${label(g)} |`);
  return [
    `## Gauntlet (${profile}): ${status.toUpperCase()} (${counts.pass}/${gates.length} passed)`,
    '',
    '| Gate | Name | Result |',
    '|---|---|---|',
    ...rows,
    '',
    timingLine(summary),
  ].join('\n');
}

/** How many gates run at once unless --jobs says otherwise (ADR-0014). */
export function defaultJobs() {
  return Math.max(1, Math.min(4, availableParallelism()));
}

/**
 * @typedef {{ ctx: RunContext, steps: Map<string, SharedStep>, selected: Set<string>,
 *   byKey: Map<string, Task>, display: Task[], sharedReports: Map<string, SharedReport>,
 *   gateReports: Map<string, GateReport> }} Plan
 */

/**
 * @param {Plan} p
 * @param {string} key
 * @param {string[]} uses
 * @param {string[]} deps
 * @param {(output: string[]) => Promise<void>} work
 */
function addTask(p, key, uses, deps, work) {
  /** @type {Task} */
  const task = {
    key,
    uses,
    deps,
    output: [],
    started: false,
    done: false,
    start: () => work(task.output),
  };
  p.byKey.set(key, task);
  p.display.push(task);
}

/**
 * @param {Plan} p
 * @param {string} id
 */
function addShared(p, id) {
  if (p.byKey.has(`shared:${id}`)) return;
  const step = /** @type {SharedStep} */ (p.steps.get(id));
  addTask(p, `shared:${id}`, step.uses ?? [], [], async (out) => {
    p.sharedReports.set(id, await runShared(step, p.ctx, out));
  });
}

/**
 * @param {Plan} p
 * @param {Manifest} gate
 */
function addGate(p, gate) {
  const needs = needsOf(gate, p.ctx);
  const after = (gate.after ?? []).filter((id) => p.selected.has(id));
  const deps = [...needs.map((id) => `shared:${id}`), ...after];
  addTask(p, gate.id, gate.uses ?? [], deps, async (out) => {
    const failed = needs.flatMap((id) => {
      const r = p.sharedReports.get(id);
      return r?.status === 'fail' ? [r] : [];
    });
    p.gateReports.set(gate.id, await runGate(gate, p.ctx, out, failed));
  });
}

/**
 * The tasks of one run: each gate, and each shared step a gate needs. `display` is the order
 * their output is printed in: every gate in manifest order, each shared step just before the
 * first gate that needs it.
 * @param {Manifest[]} gates
 * @param {Map<string, SharedStep>} steps
 * @param {RunContext} ctx
 * @returns {Plan}
 */
function plan(gates, steps, ctx) {
  /** @type {Plan} */
  const p = {
    ctx,
    steps,
    selected: new Set(gates.map((g) => g.id)),
    byKey: new Map(),
    display: [],
    sharedReports: new Map(),
    gateReports: new Map(),
  };
  for (const gate of gates) {
    for (const id of needsOf(gate, ctx)) addShared(p, id);
    addGate(p, gate);
  }
  return p;
}

/**
 * The shared steps a gate needs in this run: none when it is meant for another platform, since
 * it will not run.
 * @param {Manifest} gate
 * @param {RunContext} ctx
 */
function needsOf(gate, ctx) {
  return platformMismatch(gate.platforms, ctx) === null ? (gate.needs ?? []) : [];
}

/**
 * Exclusive gates and the shared steps they need run first, one at a time; then everything else.
 * @param {Manifest[]} gates
 * @param {Map<string, Task>} byKey
 * @param {RunContext} ctx
 */
function phases(gates, byKey, ctx) {
  /** @type {Task[]} */
  const first = [];
  for (const gate of gates.filter((g) => g.exclusive)) {
    for (const id of needsOf(gate, ctx)) {
      const task = /** @type {Task} */ (byKey.get(`shared:${id}`));
      if (!first.includes(task)) first.push(task);
    }
    first.push(/** @type {Task} */ (byKey.get(gate.id)));
  }
  const all = [...byKey.values()];
  const shared = all.filter((t) => t.key.startsWith('shared:') && !first.includes(t));
  const rest = all.filter((t) => !(t.key.startsWith('shared:') || first.includes(t)));
  return { first, rest: [...shared, ...rest] };
}

/**
 * Makes the report directories. A full run clears them first; --only and --except replace what
 * they run.
 * @param {string} reportsDir
 * @param {boolean} full
 */
function reportDirs(reportsDir, full) {
  const gates = join(reportsDir, 'gates');
  const shared = join(reportsDir, 'shared');
  for (const dir of [gates, shared]) {
    if (full) rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
  }
  return { gateReportsDir: gates, sharedReportsDir: shared };
}

/**
 * Runs the plan: exclusive gates first, one at a time, then the rest side by side. Output is
 * printed in display order as soon as everything before it has finished.
 * @param {Manifest[]} gates
 * @param {Plan} p
 * @param {number} jobs
 * @param {(s: string) => void} write
 */
async function execute(gates, p, jobs, write) {
  let printed = 0;
  const flush = () => {
    for (let t = p.display[printed]; t?.done; t = p.display[printed]) {
      write(t.output.join(''));
      printed += 1;
    }
  };
  const { first, rest } = phases(gates, p.byKey, p.ctx);
  await schedule(first, p.byKey, 1, flush);
  await schedule(rest, p.byKey, jobs, flush);
  const reports = gates.map((g) => /** @type {GateReport} */ (p.gateReports.get(g.id)));
  const shared = p.display.flatMap((t) => {
    const r = p.sharedReports.get(t.key.replace(/^shared:/, ''));
    return t.key.startsWith('shared:') && r ? [r] : [];
  });
  return { reports, shared };
}

/**
 * Whether the run is the whole profile, so the reports of earlier runs are cleared first.
 * @param {{ only?: string[], except?: string[] }} options
 */
const isFullRun = ({ only, except }) => only === undefined && except === undefined;

/**
 * Runs the gauntlet and reports whether every blocking gate passed or skipped.
 * @param {{ root: string, gatesDir?: string, reportsDir?: string, profile?: string, only?: string[],
 *   except?: string[], jobs?: number, platform?: string, env?: NodeJS.ProcessEnv, write?: (s: string) => void }} options
 * @returns {Promise<{ ok: boolean, reports: GateReport[] }>}
 */
export async function runGauntlet(options) {
  const startedAt = Date.now();
  const root = resolve(options.root);
  const reportsDir = options.reportsDir ?? join(root, 'reports');
  const profile = options.profile ?? 'pr';
  const env = options.env ?? process.env;
  const write = options.write ?? ((s) => process.stdout.write(s));
  const jobs = options.jobs ?? defaultJobs();
  if (!Number.isInteger(jobs) || jobs < 1) throw new GauntletError('--jobs must be 1 or more');
  const gatesDir = options.gatesDir ?? join(root, 'gates', 'gauntlet');
  const manifests = loadManifests(gatesDir);
  const steps = loadSharedSteps(join(gatesDir, 'shared'));
  checkRelations(manifests, steps);
  const gates = selectGates(manifests, profile, options.only, options.except);
  const dirs = reportDirs(reportsDir, isFullRun(options));
  const ci = env.GITHUB_ACTIONS === 'true';
  const platform = options.platform ?? process.platform;
  const selected = gates.map((g) => g.id).join(',');
  const ctx = { root, ...dirs, profile, runId: randomUUID(), gates: selected, env, ci, platform };
  const { reports, shared } = await execute(gates, plan(gates, steps, ctx), jobs, write);
  const timing = { wallMs: Date.now() - startedAt, jobs, run: ctx.runId };
  const summary = summarize(profile, reports, shared, timing);
  writeJson(join(reportsDir, 'gauntlet.json'), summary);
  write(textSummary(summary));
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, markdownSummary(summary));
  return { ok: summary.status === 'pass', reports };
}

/**
 * A comma-separated list of gate ids from the command line.
 * @param {string | undefined} value
 * @param {string} flag
 */
function idList(value, flag) {
  const ids = value?.split(',').map((s) => s.trim());
  if (ids?.some((id) => id === '')) throw new GauntletError(`${flag} needs gate ids`);
  return ids;
}

function parseCli() {
  try {
    const { values } = parseArgs({
      options: {
        profile: { type: 'string', default: 'pr' },
        only: { type: 'string' },
        except: { type: 'string' },
        jobs: { type: 'string' },
      },
    });
    const only = idList(values.only, '--only');
    const except = idList(values.except, '--except');
    if (values.jobs !== undefined && !/^[1-9][0-9]*$/.test(values.jobs)) {
      throw new GauntletError('--jobs needs a whole number of at least 1');
    }
    return {
      profile: values.profile,
      ...(only ? { only } : {}),
      ...(except ? { except } : {}),
      ...(values.jobs ? { jobs: Number(values.jobs) } : {}),
    };
  } catch (err) {
    if (err instanceof GauntletError) throw err;
    throw new GauntletError(err instanceof Error ? err.message : String(err));
  }
}

async function main() {
  try {
    const root = fileURLToPath(new URL('..', import.meta.url));
    const { ok } = await runGauntlet({ root, ...parseCli() });
    process.exitCode = ok ? 0 : 1;
  } catch (err) {
    if (!(err instanceof GauntletError)) throw err;
    process.stderr.write(`gauntlet: ${err.message}\n`);
    process.exitCode = 2;
  }
}

// Not import.meta.main: Node versions without it would skip main() and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) await main();
