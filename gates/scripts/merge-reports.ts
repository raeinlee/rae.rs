// Merges the reports of CI's gauntlet jobs into one (ADR-0059). Owner-controlled (§2.4).
//
//   node gates/scripts/merge-reports.ts <downloaded-dir> <reports-dir>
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

/** Each job's artifact name starts with this; the rest is the job's name. */
export const ARTIFACT_PREFIX = 'gauntlet-reports-';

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

const jobStatus = (summary: JobSummary | null): 'pass' | 'fail' =>
  summary !== null && !summary.gates.some((g) => g.blocking && g.status === 'fail')
    ? 'pass'
    : 'fail';

/** Merges the downloaded job reports. Returns the exit code: 0 pass, 1 fail. */
export function mergeReports(io: MergeIo, profile = 'pr'): number {
  const manifests = loadManifests(join(io.root, 'gates', 'gauntlet')).filter((m) =>
    m.profiles.includes(profile),
  );
  const jobs = readJobs(io.input);
  const unreadable = jobs.filter((j) => j.summary === null).map((j) => j.name);
  const missing = unreadable.map((n) => ` ${n} wrote no readable gauntlet.json.`).join('');
  const known = new Set(manifests.map((m) => m.id));
  const gates = [
    ...manifests.map((m) => mergeGate(m, jobs, missing)),
    ...strays(jobs, known, profile),
  ];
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
  const summary = { ...summarize(profile, gates, shared, { wallMs, jobs: parallel }), ciJobs };
  copyReports(jobs, io.out);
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
  const [input, out] = process.argv.slice(2);
  if (input === undefined || out === undefined) {
    process.stderr.write(
      'usage: node gates/scripts/merge-reports.ts <downloaded-dir> <reports-dir>\n',
    );
    process.exitCode = 2;
  } else {
    process.exitCode = mergeReports({
      root: process.cwd(),
      input,
      out,
      env: process.env,
      write: (text) => process.stdout.write(text),
    });
  }
}
