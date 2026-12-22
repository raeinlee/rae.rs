// Merges the reports of CI's gauntlet jobs into one (ADR-0059). Owner-controlled (§2.4).
//
//   node gates/scripts/merge-reports.ts <downloaded-dir> <reports-dir> [profile [decision.json]]
//
// The profile defaults to pr, the gauntlet's; the nightly workflow merges its jobs with nightly
// (ADR-0088). The gauntlet passes the impact decision its plan job made (impact.ts, ADR-0116), and
// the merge holds the jobs to it: a gate it defers is reported skipped, with why and when it runs,
// and fails if a job ran it anyway; G-BDD must have run in exactly its engines, G-VIS compared
// exactly its views, and G-RATCHET held scores to its basis. Without a decision every gate runs.
// A job whose gauntlet.json records its run must hold a report of that run for every gate it
// lists: a missing or stale report fails the gate.
//
// CI runs the pr profile in jobs side by side, each with `gates/run.mjs --only` or `--except`,
// and uploads each job's reports/ as the artifact gauntlet-reports-<job>. The final `gauntlet`
// job downloads them all into <downloaded-dir>, one folder per artifact, and this script writes
// <reports-dir> as one run would have: gauntlet.json, which lists every gate of the profile in
// manifest order, and gates/<id>.json. Each job's whole report folder is kept under
// jobs/<job>/. The gate report and G-RATCHET read the result as the gauntlet-reports artifact.
//
// It checks what no single job can: every gate of the profile was reported by exactly one job.
// A gate no job reported, a gate two jobs reported, and a gate outside the profile each fail.
//
// G-SELF is the exception (ADR-0061): several jobs each prove some of its patches, chosen with
// SELFTEST_ONLY, and one catch-all, chosen with SELFTEST_EXCEPT, proves the rest. Their reports
// become one G-SELF result, written to gates/G-SELF.json. It passes only if every job reported and
// passed, and is skipped only if every job skipped. It fails when no job, or more than one, proved
// a gate's patches; when no catch-all, or more than one, reported; and when a job reported no
// selection beside the others. One G-SELF report with no selection, a run of every patch, is kept
// as it is.
//
// G-SELF's G-BDD patches split further, by engine (ADR-0091): jobs with SELFTEST_ONLY=G-BDD and
// SELFTEST_ENGINES record the engines in their selection. Then each engine must be proved in
// exactly one job, no job may prove G-BDD in every engine beside them, and a job with engines must
// select G-BDD's patches and nothing else.
//
// G-BDD splits the same way, by engine (ADR-0089): each job runs it with BDD_ENGINES naming its
// engines, and records them. The merged G-BDD passes only if every job reported and passed. It
// fails when no job, or more than one, ran an engine, and when a job reported no selection beside
// the others. One G-BDD report with no selection, a run of every engine, is kept as it is.
// Exit codes: 0 every blocking gate passed or skipped, 1 otherwise, 2 bad arguments.

import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadManifests, markdownSummary, summarize, textSummary } from '../run.mjs';

/**
 * The parts of impact.ts's Decision the merge reads. Declared here, not imported: the final job
 * runs this script with nothing installed, and a test keeps its imports to Node and the runner.
 */
export interface Decision {
  class: string;
  deferred: { gate: string; why: string; when: string }[];
  bddEngines: string[];
  visualViews: string | null;
  scores: 'floors' | 'master';
}

/** Each job's artifact name starts with this; the rest is the job's name. */
export const ARTIFACT_PREFIX = 'gauntlet-reports-';
/** The gate whose patches CI splits across jobs, and merges here (ADR-0061). */
const SPLIT_GATE = 'G-SELF';
/** The gate whose engines CI splits across jobs, and merges here (ADR-0089, ADR-0091). */
const ENGINE_GATE = 'G-BDD';
/**
 * The engines G-BDD runs in: playwright-gate.ts's ENGINES, which a test keeps equal. Not imported,
 * because the final `gauntlet` job runs this script without installing the packages that file uses.
 */
export const MERGED_ENGINES = ['chromium', 'firefox', 'webkit'] as const;

type Status = 'pass' | 'fail' | 'skip';

interface GateEntry {
  id: string;
  title: string;
  blocking: boolean;
  status: Status;
  reason: string | null;
  durationMs: number;
}

interface SharedEntry {
  id: string;
  title: string;
  status: 'pass' | 'fail';
  durationMs: number;
}

interface JobSummary {
  run?: string | null;
  gates: GateEntry[];
  shared: SharedEntry[];
  wallMs: number;
  jobs: number;
}

interface Job {
  name: string;
  dir: string;
  summary: JobSummary | null;
}

export interface MergeIo {
  root: string;
  /** One folder per downloaded artifact, named gauntlet-reports-<job>. */
  input: string;
  out: string;
  env: NodeJS.ProcessEnv;
  write: (text: string) => void;
}

function readSummary(dir: string): JobSummary | null {
  try {
    const data = JSON.parse(readFileSync(join(dir, 'gauntlet.json'), 'utf8'));
    return Array.isArray(data.gates) && Array.isArray(data.shared) ? data : null;
  } catch {
    return null;
  }
}

function readJobs(input: string): Job[] {
  const names = existsSync(input)
    ? readdirSync(input)
        .filter((n) => n.startsWith(ARTIFACT_PREFIX))
        .sort()
    : [];
  return names.map((n) => {
    const dir = join(input, n);
    return { name: n.slice(ARTIFACT_PREFIX.length), dir, summary: readSummary(dir) };
  });
}

/** The merged entry for one gate of the profile, from the jobs that reported it. */
function mergeGate(
  gate: { id: string; title: string; blocking: boolean },
  jobs: Job[],
  missing: string,
): GateEntry {
  const found = jobs.flatMap((j) =>
    (j.summary?.gates ?? []).filter((g) => g.id === gate.id).map((g) => ({ job: j.name, g })),
  );
  const [first] = found;
  if (found.length === 1 && first) return first.g;
  const base = { id: gate.id, title: gate.title, blocking: gate.blocking, status: 'fail' as const };
  if (found.length === 0) {
    return {
      ...base,
      durationMs: 0,
      reason: `no CI job reported this gate, so it did not run.${missing}`,
    };
  }
  return {
    ...base,
    durationMs: Math.max(...found.map((f) => f.g.durationMs)),
    reason: `reported by more than one CI job (${found.map((f) => f.job).join(', ')}): each gate runs in exactly one.`,
  };
}

interface SelftestResult {
  value?: string;
  problems?: string[];
  patches?: { status: string }[];
  selection?: { only?: string[]; except?: string[]; engines?: string[] };
  skipped?: string;
}

interface Shard {
  job: string;
  g: GateEntry;
  result: SelftestResult | null;
}

/** A merged gate entry, and the gate report to write for it when it is not one job's own. */
interface Merged {
  entry: GateEntry;
  report: object | null;
}

function readGateResult(dir: string, id: string): SelftestResult | null {
  try {
    const report = JSON.parse(readFileSync(join(dir, 'gates', `${id}.json`), 'utf8'));
    return typeof report.result === 'object' && report.result !== null ? report.result : null;
  } catch {
    return null;
  }
}

/** What is wrong with how the selftest jobs split the patches: a gap, an overlap, a stray job. */
function splitProblems(shards: Shard[]): string[] {
  const problems: string[] = [];
  const unselected = shards.filter((s) => !s.result?.selection).map((s) => s.job);
  if (unselected.length > 0)
    problems.push(
      `${unselected.join(', ')} reported ${SPLIT_GATE} without a patch selection, beside other ${SPLIT_GATE} jobs`,
    );
  const catchAlls = shards.filter((s) => s.result?.selection?.except);
  if (catchAlls.length === 0)
    problems.push('no catch-all job (SELFTEST_EXCEPT) reported, so every other patch did not run');
  if (catchAlls.length > 1)
    problems.push(
      `more than one catch-all job reported (${catchAlls.map((s) => s.job).join(', ')}): each patch runs in exactly one job`,
    );
  return [...problems, ...strayEngineProblems(shards), ...ownerProblems(shards, catchAlls[0])];
}

/** Jobs that proved patches by engine beside any selection but SELFTEST_ONLY=G-BDD (ADR-0091). */
function strayEngineProblems(shards: Shard[]): string[] {
  return shards
    .filter((s) => {
      const sel = s.result?.selection;
      return sel?.engines && (sel.only?.length !== 1 || sel.only[0] !== ENGINE_GATE);
    })
    .map(
      (s) =>
        `${s.job} proved patches by engine beside a selection other than SELFTEST_ONLY=${ENGINE_GATE}: SELFTEST_ENGINES splits only ${ENGINE_GATE}'s patches`,
    );
}

/** The jobs that proved each gate's patches with SELFTEST_ONLY. */
function ownersOf(shards: Shard[]): Map<string, Shard[]> {
  const owners = new Map<string, Shard[]>();
  for (const s of shards)
    for (const id of s.result?.selection?.only ?? [])
      owners.set(id, [...(owners.get(id) ?? []), s]);
  return owners;
}

const jobNames = (shards: Shard[]) => shards.map((s) => s.job).join(', ');

/** G-BDD's patches proved by engine: each engine in exactly one job, and no job for every engine. */
function engineOwnerProblems(id: string, owners: Shard[]): string[] {
  const whole = owners.filter((s) => !s.result?.selection?.engines);
  const split = owners.filter((s) => s.result?.selection?.engines);
  const mixed =
    whole.length > 0
      ? [
          `${jobNames(whole)} proved the patches for ${id} in every engine, beside ${jobNames(split)}, which proved them by engine: each patch runs in exactly one job`,
        ]
      : [];
  const each = MERGED_ENGINES.flatMap((engine) => {
    const ran = split.filter((s) => s.result?.selection?.engines?.includes(engine));
    if (ran.length === 0)
      return [`no job proved the patches for ${id} in ${engine}, so they did not run`];
    if (ran.length === 1) return [];
    return [
      `more than one job proved the patches for ${id} in ${engine} (${jobNames(ran)}): each patch runs in exactly one job`,
    ];
  });
  return [...mixed, ...each];
}

/** Whether a gate's patches were proved by engine (ADR-0091), rather than once in every engine. */
const byEngine = (id: string, owners: Shard[]) =>
  id === ENGINE_GATE && owners.some((s) => s.result?.selection?.engines);

/** More than one job proved a gate's patches: by engine, each engine once; otherwise, never. */
function overlapProblems(id: string, owners: Shard[]): string[] {
  if (byEngine(id, owners)) return engineOwnerProblems(id, owners);
  return owners.length > 1
    ? [
        `more than one job proved the patches for ${id} (${jobNames(owners)}): each patch runs in exactly one job`,
      ]
    : [];
}

/** Each gate SELFTEST_ONLY names belongs to one job, and every gate the catch-all leaves out to one. */
function ownerProblems(shards: Shard[], catchAll: Shard | undefined): string[] {
  const owners = ownersOf(shards);
  const excepted = catchAll?.result?.selection?.except ?? [];
  const gaps = excepted.filter((id) => !owners.has(id));
  const gap =
    gaps.length === 0
      ? []
      : [`no job proved the patches for ${gaps.join(', ')}, so they did not run`];
  const each = [...owners].flatMap(([id, jobs]) => [
    ...overlapProblems(id, jobs),
    ...(catchAll && !excepted.includes(id)
      ? [`${jobNames(jobs)} proved the patches for ${id}, which ${catchAll.job} proved too`]
      : []),
  ]);
  return [...gap, ...each];
}

/** "n of m patches caught (job a of b, ...)" over every job. */
function caughtLine(shards: Shard[]): string {
  const counts = shards.map((s) => {
    const patches = s.result?.patches ?? [];
    return {
      job: s.job,
      caught: patches.filter((p) => p.status === 'caught').length,
      total: patches.length,
    };
  });
  const sum = (key: 'caught' | 'total') => counts.reduce((n, c) => n + c[key], 0);
  const each = counts.map((c) => `${c.job} ${c.caught} of ${c.total}`).join(', ');
  return `${sum('caught')} of ${sum('total')} patches caught (${each})`;
}

/** Why the jobs' own verdicts fail the merged result: a failed job, or a skip in only some. */
function verdictProblems(shards: Shard[]): string[] {
  const named = (status: Status) => shards.filter((s) => s.g.status === status).map((s) => s.job);
  const failed = named('fail');
  const skipped = named('skip');
  const some = skipped.length > 0 && skipped.length < shards.length;
  return [
    ...(failed.length > 0 ? [`failed: ${failed.join(', ')}`] : []),
    ...(some ? [`skipped in only some jobs: ${skipped.join(', ')}`] : []),
  ];
}

/** One G-SELF result from the reports of the jobs that split its patches. */
function mergeSplit(
  gate: { id: string; title: string; blocking: boolean },
  shards: Shard[],
): Merged {
  const problems = [...splitProblems(shards), ...verdictProblems(shards)];
  const detail = [caughtLine(shards), ...problems].join('; ');
  const allSkipped = problems.length === 0 && shards.every((s) => s.g.status === 'skip');
  const skipReason = allSkipped ? (shards[0]?.g.reason ?? null) : null;
  const status: Status = problems.length > 0 ? 'fail' : allSkipped ? 'skip' : 'pass';
  const entry: GateEntry = {
    id: gate.id,
    title: gate.title,
    blocking: gate.blocking,
    status,
    reason: status === 'fail' ? detail : skipReason,
    durationMs: Math.max(...shards.map((s) => s.g.durationMs)),
  };
  const result = {
    value: allSkipped ? 'skipped' : detail,
    problems: shards.flatMap((s) => (s.result?.problems ?? []).map((p) => `${s.job}: ${p}`)),
    patches: shards.flatMap((s) => s.result?.patches ?? []),
    jobs: shards.map((s) => {
      const engines = s.result?.selection?.engines;
      return {
        job: s.job,
        status: s.g.status,
        ...(engines ? { engines } : {}),
        value: s.result?.value ?? null,
      };
    }),
    ...(skipReason !== null ? { skipped: skipReason } : {}),
  };
  return { entry, report: { ...entry, steps: [], log: null, result } };
}

/** Every job's report of one gate, with the result its gate report holds. */
const shardsOf = (gate: { id: string }, jobs: Job[]): Shard[] =>
  jobs.flatMap((j) =>
    (j.summary?.gates ?? [])
      .filter((g) => g.id === gate.id)
      .map((g) => ({ job: j.name, g, result: readGateResult(j.dir, gate.id) })),
  );

/** Whether a gate was reported once with no selection, or not at all: then it merges as any. */
const unsplit = (shards: Shard[]) =>
  shards.length === 0 || (shards.length === 1 && !shards[0]?.result?.selection);

/** Merges G-SELF: one job's report as it is, or the reports of the jobs that split its patches. */
function mergeSelftest(
  gate: { id: string; title: string; blocking: boolean },
  jobs: Job[],
  missing: string,
): Merged {
  const shards = shardsOf(gate, jobs);
  if (unsplit(shards)) return { entry: mergeGate(gate, jobs, missing), report: null };
  return mergeSplit(gate, shards);
}

/** What is wrong with how the G-BDD jobs split the engines: a gap, an overlap, a stray job. */
function engineSplitProblems(shards: Shard[], engines: readonly string[]): string[] {
  const unselected = shards.filter((s) => !s.result?.selection?.engines).map((s) => s.job);
  const stray =
    unselected.length > 0
      ? [
          `${unselected.join(', ')} reported ${ENGINE_GATE} without an engine selection, beside other ${ENGINE_GATE} jobs`,
        ]
      : [];
  const each = engines.flatMap((engine) => {
    const ran = shards.filter((s) => s.result?.selection?.engines?.includes(engine));
    if (ran.length === 0)
      return [`no job ran ${ENGINE_GATE} in ${engine}, so its scenarios did not run`];
    if (ran.length > 1)
      return [
        `more than one job ran ${ENGINE_GATE} in ${engine} (${ran.map((s) => s.job).join(', ')}): each engine runs in exactly one job`,
      ];
    return [];
  });
  return [...stray, ...each];
}

/** Parts that ran G-BDD in an engine the decision doesn't select (ADR-0116). */
function unselectedEngines(shards: Shard[], engines: readonly string[]): string[] {
  return shards.flatMap((s) => {
    const extra = (s.result?.selection?.engines ?? []).filter((e) => !engines.includes(e));
    return extra.length === 0
      ? []
      : [`${s.job} ran ${ENGINE_GATE} in ${extra.join(', ')}, which this change does not select`];
  });
}

/** Merges G-BDD: one job's report as it is, or the reports of the jobs that split its engines. */
function mergeEngines(
  gate: { id: string; title: string; blocking: boolean },
  jobs: Job[],
  missing: string,
  engines: readonly string[] = MERGED_ENGINES,
): Merged {
  const shards = shardsOf(gate, jobs);
  if (unsplit(shards)) {
    const entry = mergeGate(gate, jobs, missing);
    const all = MERGED_ENGINES.every((e) => engines.includes(e));
    if (shards.length === 0 || all) return { entry, report: null };
    return {
      entry: failWith(entry, [
        `one job ran every engine, but this change selects ${engines.join(', ')}`,
      ]),
      report: null,
    };
  }
  const problems = [
    ...engineSplitProblems(shards, engines),
    ...unselectedEngines(shards, engines),
    ...verdictProblems(shards),
  ];
  const allSkipped = problems.length === 0 && shards.every((s) => s.g.status === 'skip');
  const status: Status = problems.length > 0 ? 'fail' : allSkipped ? 'skip' : 'pass';
  const reasons = { fail: problems.join('; '), skip: shards[0]?.g.reason ?? null, pass: null };
  const entry: GateEntry = {
    id: gate.id,
    title: gate.title,
    blocking: gate.blocking,
    status,
    reason: reasons[status],
    durationMs: Math.max(...shards.map((s) => s.g.durationMs)),
  };
  const result = {
    value: shards.map((s) => `${s.job}: ${s.result?.value ?? s.g.status}`).join('; '),
    problems: shards.flatMap((s) => (s.result?.problems ?? []).map((p) => `${s.job}: ${p}`)),
    jobs: shards.map((s) => ({
      job: s.job,
      status: s.g.status,
      engines: s.result?.selection?.engines ?? null,
      value: s.result?.value ?? null,
    })),
  };
  return { entry, report: { ...entry, steps: [], log: null, result } };
}

/** Gates a job ran that are not in the profile. */
function strays(jobs: Job[], known: Set<string>, profile: string): GateEntry[] {
  return jobs.flatMap((j) =>
    (j.summary?.gates ?? [])
      .filter((g) => !known.has(g.id))
      .map((g) => ({
        ...g,
        status: 'fail' as const,
        reason: `${j.name} ran it, but it is not a gate of the ${profile} profile.`,
      })),
  );
}

/** Copies each job's reports: the gate reports to gates/, everything under jobs/<job>/. */
function copyReports(jobs: Job[], out: string) {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, 'gates'), { recursive: true });
  for (const job of jobs) {
    cpSync(job.dir, join(out, 'jobs', job.name), { recursive: true });
    const gates = join(job.dir, 'gates');
    if (existsSync(gates)) cpSync(gates, join(out, 'gates'), { recursive: true });
  }
}

/** An entry failed for these problems, after any failure of its own. */
function failWith(entry: GateEntry, problems: string[]): GateEntry {
  if (problems.length === 0) return entry;
  const own = entry.status === 'fail' && entry.reason ? [entry.reason] : [];
  return { ...entry, status: 'fail', reason: [...own, ...problems].join('; ') };
}

/** A gate the decision defers: skipped with why and when it runs, or failed if a job ran it. */
function mergeDeferred(
  gate: { id: string; title: string; blocking: boolean },
  jobs: Job[],
  decision: Decision,
): GateEntry | null {
  const deferral = decision.deferred.find((d) => d.gate === gate.id);
  if (!deferral) return null;
  const base = { id: gate.id, title: gate.title, blocking: gate.blocking, durationMs: 0 };
  const ran = jobs.filter((j) => j.summary?.gates.some((g) => g.id === gate.id)).map((j) => j.name);
  if (ran.length > 0) {
    const reason = `${ran.join(', ')} ran it, but this change defers it (${decision.class}): each job runs only what the plan selects.`;
    return { ...base, status: 'fail', reason };
  }
  return { ...base, status: 'skip', reason: `deferred: ${deferral.why}; runs ${deferral.when}.` };
}

/** The result one job's report of a gate holds, when exactly one job reported it. */
function onlyResult(gate: string, jobs: Job[]): Record<string, unknown> | null | undefined {
  const found = jobs.filter((j) => j.summary?.gates.some((g) => g.id === gate));
  const [only] = found;
  if (found.length !== 1 || !only) return undefined;
  return readGateResult(only.dir, gate) as Record<string, unknown> | null;
}

/** What G-VIS and G-RATCHET recorded that differs from the decision. */
function decisionProblems(id: string, jobs: Job[], decision: Decision): string[] {
  const result = onlyResult(id, jobs);
  if (result === undefined) return [];
  if (id === 'G-VIS') {
    const selection = result?.selection as { views?: string | null } | undefined;
    const got = selection?.views ?? null;
    const want = decision.visualViews;
    const name = (v: string | null) => (v === null ? 'every view' : `the views matching ${v}`);
    return got === want ? [] : [`compared ${name(got)}, but this change selects ${name(want)}`];
  }
  if (id === 'G-RATCHET') {
    const basis = result?.basis ?? 'no recorded basis';
    return basis === decision.scores
      ? []
      : [`held scores to ${String(basis)}, but this change's are held to ${decision.scores}`];
  }
  return [];
}

/**
 * Why a job's report of a gate can't be trusted: listed by a summary without its run's id
 * (the runner always writes one), missing, unreadable, or from another run.
 */
function staleReport(job: Job, id: string): string | null {
  const run = job.summary?.run;
  if (!run) return `${job.name}'s summary has no run id`;
  const file = join(job.dir, 'gates', `${id}.json`);
  if (!existsSync(file)) return `${job.name} listed it but wrote no report`;
  try {
    const written = JSON.parse(readFileSync(file, 'utf8')).run;
    return written === run
      ? null
      : `${job.name}'s report is from another run (${written ?? 'none'}, not ${run})`;
  } catch {
    return `${job.name}'s report is not readable`;
  }
}

/** The stale or missing reports of each gate, across the jobs that list it. */
function staleProblems(id: string, jobs: Job[]): string[] {
  return jobs.flatMap((j) =>
    (j.summary?.gates ?? []).some((g) => g.id === id) ? (staleReport(j, id) ?? []) : [],
  );
}

/** A blocking gate the decision selects must run: its skip fails, unlike a deferral (ADR-0116). */
function selectedSkip(entry: GateEntry, decision: Decision | null): string[] {
  if (!decision || !entry.blocking || entry.status !== 'skip') return [];
  if (decision.deferred.some((d) => d.gate === entry.id)) return [];
  return [`this change selects it, but it skipped (${entry.reason ?? 'no reason given'})`];
}

/** One gate's merged entry, and its report when it is not one job's own. */
function mergeOne(
  m: { id: string; title: string; blocking: boolean },
  jobs: Job[],
  missing: string,
  decision: Decision | null,
): Merged {
  const deferred = decision ? mergeDeferred(m, jobs, decision) : null;
  if (deferred) return { entry: deferred, report: null };
  if (m.id === SPLIT_GATE) return mergeSelftest(m, jobs, missing);
  if (m.id === ENGINE_GATE) return mergeEngines(m, jobs, missing, decision?.bddEngines);
  const entry = mergeGate(m, jobs, missing);
  const problems = decision ? decisionProblems(m.id, jobs, decision) : [];
  return { entry: failWith(entry, problems), report: null };
}

const jobStatus = (summary: JobSummary | null): 'pass' | 'fail' =>
  summary !== null && !summary.gates.some((g) => g.blocking && g.status === 'fail')
    ? 'pass'
    : 'fail';

/** Merges the downloaded job reports. Returns the exit code: 0 pass, 1 fail. */
export function mergeReports(
  io: MergeIo,
  profile = 'pr',
  decision: Decision | null = null,
): number {
  const manifests = loadManifests(join(io.root, 'gates', 'gauntlet')).filter((m) =>
    m.profiles.includes(profile),
  );
  const jobs = readJobs(io.input);
  const unreadable = jobs.filter((j) => j.summary === null).map((j) => j.name);
  const missing = unreadable.map((n) => ` ${n} wrote no readable gauntlet.json.`).join('');
  const known = new Set(manifests.map((m) => m.id));
  const merged = manifests.map((m) => {
    const one = mergeOne(m, jobs, missing, decision);
    const problems = [...selectedSkip(one.entry, decision), ...staleProblems(m.id, jobs)];
    return { id: m.id, entry: failWith(one.entry, problems), report: one.report };
  });
  const gates = [...merged.map((m) => m.entry), ...strays(jobs, known, profile)];
  const shared = jobs.flatMap((j) =>
    (j.summary?.shared ?? []).map((s) => ({ ...s, id: `${j.name}/${s.id}` })),
  );
  const wallMs = Math.max(0, ...jobs.map((j) => j.summary?.wallMs ?? 0));
  const parallel = Math.max(1, ...jobs.map((j) => j.summary?.jobs ?? 1));
  const ciJobs = jobs.map((j) => ({
    name: j.name,
    status: jobStatus(j.summary),
    wallMs: j.summary?.wallMs ?? 0,
  }));
  const summary = {
    ...summarize(profile, gates, shared, { wallMs, jobs: parallel }),
    ciJobs,
    ...(decision ? { impact: decision } : {}),
  };
  copyReports(jobs, io.out);
  for (const m of merged)
    if (m.report !== null)
      writeFileSync(
        join(io.out, 'gates', `${m.id}.json`),
        `${JSON.stringify(m.report, null, 2)}\n`,
      );
  writeFileSync(join(io.out, 'gauntlet.json'), `${JSON.stringify(summary, null, 2)}\n`);
  const seconds = (ms: number) => (ms / 1000).toFixed(1);
  const jobLines = ciJobs.map(
    (j) => `  job ${j.name.padEnd(12)} ${seconds(j.wallMs).padStart(6)} s  ${j.status}\n`,
  );
  io.write(textSummary(summary) + jobLines.join(''));
  if (io.env.GITHUB_STEP_SUMMARY) {
    const rows = ciJobs.map((j) => `| ${j.name} | ${j.status} | ${seconds(j.wallMs)} s |`);
    const table = ['', '| Job | Result | Wall time |', '|---|---|---|', ...rows, ''].join('\n');
    appendFileSync(io.env.GITHUB_STEP_SUMMARY, markdownSummary(summary) + table);
  }
  return summary.status === 'pass' ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip this and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  const [input, out, profile, decisionFile] = process.argv.slice(2);
  let decision: Decision | null = null;
  try {
    decision = decisionFile ? JSON.parse(readFileSync(decisionFile, 'utf8')) : null;
  } catch (err) {
    process.stderr.write(`merge-reports: could not read the impact decision: ${String(err)}\n`);
    process.exitCode = 1;
  }
  if (input === undefined || out === undefined) {
    process.stderr.write(
      'usage: node gates/scripts/merge-reports.ts <downloaded-dir> <reports-dir> [profile [decision.json]]\n',
    );
    process.exitCode = 2;
  } else if (process.exitCode !== 1) {
    process.exitCode = mergeReports(
      {
        root: process.cwd(),
        input,
        out,
        env: process.env,
        write: (text) => process.stdout.write(text),
      },
      profile,
      decision,
    );
  }
}
