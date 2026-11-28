// @ts-check
// Gauntlet runner. Owner-controlled (whitepaper §2.4, §6.1; ADR-0002).
//
// Runs every gate manifest in gates/gauntlet/ for one profile, in manifest order. It never
// stops at the first failure: each gate gets reports/gates/<id>.json and <id>.log, the run gets
// reports/gauntlet.json, and the exit code is 1 only if a blocking gate failed.
//
//   node gates/run.mjs [--profile <name>] [--only <id,id,...>]
//
// Exit codes: 0 pass, 1 a blocking gate failed, 2 bad manifest or bad arguments.

import { spawn } from 'node:child_process';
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
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

/**
 * @typedef {{ id: string, title: string, order: number, blocking: boolean, profiles: string[], run: string[] }} Manifest
 * @typedef {'pass' | 'fail' | 'skip'} Status
 * @typedef {{ run: string, exitCode: number, durationMs: number }} StepResult
 * @typedef {{ id: string, title: string, blocking: boolean, status: Status, reason: string | null,
 *   durationMs: number, steps: StepResult[], log: string, result: Record<string, unknown> | null }} GateReport
 * @typedef {{ root: string, gateReportsDir: string, profile: string,
 *   env: NodeJS.ProcessEnv, write: (s: string) => void }} RunContext
 */

/** A problem with the manifests or the arguments, as opposed to a failing gate. */
export class GauntletError extends Error {}

const ID = /^G-[A-Z0-9]+$/;
const PROFILE = /^[a-z][a-z0-9-]*$/;

/** @type {Record<keyof Manifest, (v: unknown) => boolean>} */
const FIELDS = {
  id: (v) => typeof v === 'string' && ID.test(v),
  title: (v) => typeof v === 'string' && v.trim() !== '',
  order: (v) => Number.isInteger(v) && Number(v) >= 0,
  blocking: (v) => typeof v === 'boolean',
  profiles: (v) => nonEmptyStrings(v, PROFILE),
  run: (v) => nonEmptyStrings(v, /\S/),
};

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
function parseManifest(file) {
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
  const record = /** @type {Record<string, unknown>} */ (data);
  const unknown = Object.keys(record).filter((k) => !(k in FIELDS));
  if (unknown.length > 0)
    throw new GauntletError(`${file}: unknown field(s) ${unknown.join(', ')}`);
  for (const [key, valid] of Object.entries(FIELDS)) {
    if (!valid(record[key])) throw new GauntletError(`${file}: missing or invalid "${key}"`);
  }
  const manifest = /** @type {Manifest} */ (record);
  if (basename(file) !== `${manifest.id}.json`) {
    throw new GauntletError(`${file}: the file must be named ${manifest.id}.json`);
  }
  return manifest;
}

/**
 * Reads every manifest in a directory, sorted by order, then by id.
 * @param {string} dir
 * @returns {Manifest[]}
 */
export function loadManifests(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => parseManifest(join(dir, f)))
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}

/**
 * @param {Manifest[]} manifests
 * @param {string} profile
 * @param {string[] | undefined} only
 */
function selectGates(manifests, profile, only) {
  if (only === undefined) return manifests.filter((m) => m.profiles.includes(profile));
  const known = new Set(manifests.map((m) => m.id));
  const unknown = only.filter((id) => !known.has(id));
  if (unknown.length > 0) throw new GauntletError(`unknown gate(s): ${unknown.join(', ')}`);
  return manifests.filter((m) => only.includes(m.id));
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

/**
 * @param {Manifest} gate
 * @param {RunContext} ctx
 * @returns {Promise<GateReport>}
 */
async function runGate(gate, ctx) {
  const logFile = join(ctx.gateReportsDir, `${gate.id}.log`);
  const resultFile = join(ctx.gateReportsDir, `${gate.id}.result.json`);
  writeFileSync(logFile, '');
  rmSync(resultFile, { force: true });
  const env = {
    ...ctx.env,
    GAUNTLET_PROFILE: ctx.profile,
    GATE_ID: gate.id,
    GATE_RESULT: resultFile,
  };
  /** @param {string} s */
  const log = (s) => {
    ctx.write(s);
    appendFileSync(logFile, s);
  };
  const ci = ctx.env.GITHUB_ACTIONS === 'true';
  ctx.write(ci ? `::group::${gate.id} ${gate.title}\n` : `\n── ${gate.id} ${gate.title}\n`);
  const started = Date.now();
  /** @type {StepResult[]} */
  const steps = [];
  for (const command of gate.run) steps.push(await runStep(command, { cwd: ctx.root, env, log }));
  if (ci) ctx.write('::endgroup::\n');
  const read = readResult(resultFile);
  rmSync(resultFile, { force: true });
  /** @type {GateReport} */
  const report = {
    id: gate.id,
    title: gate.title,
    blocking: gate.blocking,
    ...judge(steps, read),
    durationMs: Date.now() - started,
    steps,
    log: `${gate.id}.log`,
    result: read.result,
  };
  writeFileSync(
    join(ctx.gateReportsDir, `${gate.id}.json`),
    `${JSON.stringify(report, null, 2)}\n`,
  );
  return report;
}

/**
 * @param {string} profile
 * @param {GateReport[]} reports
 */
function summarize(profile, reports) {
  /** @param {Status} s */
  const count = (s) => reports.filter((r) => r.status === s).length;
  const blockingFailure = reports.some((r) => r.blocking && r.status === 'fail');
  return {
    profile,
    status: blockingFailure ? 'fail' : 'pass',
    counts: { pass: count('pass'), fail: count('fail'), skip: count('skip') },
    gates: reports.map(({ id, title, blocking, status, reason, durationMs }) => ({
      id,
      title,
      blocking,
      status,
      reason,
      durationMs,
    })),
  };
}

/** @typedef {ReturnType<typeof summarize>} Summary */

/** @param {Summary['gates'][number]} g */
function label(g) {
  const note = g.status === 'fail' && !g.blocking ? ' (non-blocking)' : '';
  return `${g.status}${note}${g.reason ? `: ${g.reason}` : ''}`;
}

/** @param {Summary} summary */
function textSummary(summary) {
  const { profile, status, counts, gates } = summary;
  if (gates.length === 0)
    return `\nGauntlet (${profile}): no gates in this profile, nothing ran.\n`;
  const head = `\nGauntlet (${profile}): ${status.toUpperCase()}. ${counts.pass} passed, ${counts.fail} failed, ${counts.skip} skipped.\n`;
  const rows = gates.map(
    (g) => `  ${g.id.padEnd(12)} ${(g.durationMs / 1000).toFixed(1).padStart(6)} s  ${label(g)}\n`,
  );
  return head + rows.join('');
}

/** @param {Summary} summary */
function markdownSummary(summary) {
  const { profile, status, counts, gates } = summary;
  const rows = gates.map((g) => `| ${g.id} | ${g.title} | ${label(g)} |`);
  return [
    `## Gauntlet (${profile}): ${status.toUpperCase()} (${counts.pass}/${gates.length} passed)`,
    '',
    '| Gate | Name | Result |',
    '|---|---|---|',
    ...rows,
    '',
  ].join('\n');
}

/**
 * Runs the gauntlet and reports whether every blocking gate passed or skipped.
 * @param {{ root: string, gatesDir?: string, reportsDir?: string, profile?: string, only?: string[],
 *   env?: NodeJS.ProcessEnv, write?: (s: string) => void }} options
 * @returns {Promise<{ ok: boolean, reports: GateReport[] }>}
 */
export async function runGauntlet(options) {
  const root = resolve(options.root);
  const reportsDir = options.reportsDir ?? join(root, 'reports');
  const profile = options.profile ?? 'pr';
  const env = options.env ?? process.env;
  const write = options.write ?? ((s) => process.stdout.write(s));
  const gates = selectGates(
    loadManifests(options.gatesDir ?? join(root, 'gates', 'gauntlet')),
    profile,
    options.only,
  );
  const gateReportsDir = join(reportsDir, 'gates');
  if (options.only === undefined) rmSync(gateReportsDir, { recursive: true, force: true });
  mkdirSync(gateReportsDir, { recursive: true });
  /** @type {GateReport[]} */
  const reports = [];
  for (const gate of gates) {
    reports.push(await runGate(gate, { root, gateReportsDir, profile, env, write }));
  }
  const summary = summarize(profile, reports);
  writeFileSync(join(reportsDir, 'gauntlet.json'), `${JSON.stringify(summary, null, 2)}\n`);
  write(textSummary(summary));
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, markdownSummary(summary));
  return { ok: summary.status === 'pass', reports };
}

function parseCli() {
  try {
    const { values } = parseArgs({
      options: { profile: { type: 'string', default: 'pr' }, only: { type: 'string' } },
    });
    const only = values.only?.split(',').map((s) => s.trim());
    if (only?.some((id) => id === '')) throw new GauntletError('--only needs gate ids');
    return { profile: values.profile, ...(only ? { only } : {}) };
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
