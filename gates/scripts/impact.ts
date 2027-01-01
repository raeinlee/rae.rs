// The plan: which CI jobs a gauntlet run starts (ADR-0116, narrowed by ADR-0129). Owner-controlled
// (whitepaper §2.4, §6.1).
//
//   node gates/scripts/impact.ts plan   from the repo root; writes `decision` and `matrix` to
//                                       $GITHUB_OUTPUT
//
// Every pull request, push to master and scheduled run starts every gate of the pr profile, whatever
// it changes. The one gate a run may leave out is G-SELF: it runs on pull requests labelled
// gate-change and in the nightly run (OD-8). The gauntlet workflow's plan job starts the jobs this
// lists, and the final `gauntlet` check (merge-reports.ts) holds every job's reports to the same
// decision. No diff, flag or PR text is read, so nothing else can leave a gate out.
// Use only Node's built-in modules: the plan job runs this before anything is installed.

import { appendFileSync, readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** G-BDD's engines: playwright-gate.ts's ENGINES, which a test keeps equal. */
export const ALL_ENGINES = ['chromium', 'firefox', 'webkit'] as const;

export interface Deferral {
  gate: string;
  why: string;
  when: string;
}

export interface Decision {
  event: string;
  /** Gates no job runs on this change, why, and where they run instead. */
  deferred: Deferral[];
  /** Whether G-SELF's jobs run. */
  selftest: boolean;
}

const SELFTEST_LABEL = 'gate-change';
const SELF: Deferral = {
  gate: 'G-SELF',
  why: 'G-SELF runs nightly and on PRs labelled gate-change (OD-8)',
  when: 'in the nightly run',
};

/** The labels of the pull request in a GitHub event file; none when it holds none. */
function readLabels(path: string | undefined): string[] {
  if (!path) return [];
  try {
    const labels = JSON.parse(readFileSync(path, 'utf8')).pull_request?.labels ?? [];
    return labels.map((l: { name: string }) => l.name);
  } catch {
    return [];
  }
}

/** The decision for a GitHub event: every gate, and G-SELF on a labelled pull request. */
export function decide(env: NodeJS.ProcessEnv): Decision {
  const event = env.GITHUB_EVENT_NAME || 'local';
  const selftest =
    event === 'pull_request' && readLabels(env.GITHUB_EVENT_PATH).includes(SELFTEST_LABEL);
  return { event, deferred: selftest ? [] : [SELF], selftest };
}

/** One job of the gauntlet workflow's matrix. */
export interface Job {
  group: string;
  select: string;
  in_image?: boolean;
  bdd_engines?: string;
  selftest_only?: string;
  selftest_except?: string;
  selftest_engines?: string;
}

/**
 * Every job the gauntlet workflow can start (ADR-0059, ADR-0060, ADR-0061, ADR-0089, ADR-0090,
 * ADR-0091): G-LH alone; G-BDD one job per engine; G-A11Y alone; G-NOJS, G-FIT and G-PUBLISH
 * (ADR-0152) together; every other pr gate in rest, so a new gate lands there; and G-SELF's
 * patches in seven jobs. Jobs with `in_image` run in the CI image.
 */
export const JOBS: Job[] = [
  { group: 'lighthouse', in_image: true, select: '--only G-LH' },
  ...ALL_ENGINES.map((e) => ({
    group: `bdd-${e}`,
    in_image: true,
    select: '--only G-BDD',
    bdd_engines: e,
  })),
  { group: 'a11y', in_image: true, select: '--only G-A11Y' },
  { group: 'pages', in_image: true, select: '--only G-NOJS,G-FIT,G-PUBLISH' },
  { group: 'rest', select: '--except G-LH,G-BDD,G-A11Y,G-NOJS,G-FIT,G-PUBLISH,G-SELF' },
  ...ALL_ENGINES.map((e) => ({
    group: `selftest-bdd-${e}`,
    in_image: true,
    select: '--only G-SELF',
    selftest_only: 'G-BDD',
    selftest_engines: e,
  })),
  { group: 'selftest-lh', in_image: true, select: '--only G-SELF', selftest_only: 'G-LH' },
  { group: 'selftest-a11y', in_image: true, select: '--only G-SELF', selftest_only: 'G-A11Y' },
  {
    group: 'selftest-pages',
    in_image: true,
    select: '--only G-SELF',
    selftest_only: 'G-NOJS,G-FIT,G-PUBLISH',
  },
  {
    group: 'selftest-rest',
    select: '--only G-SELF',
    selftest_except: 'G-BDD,G-LH,G-A11Y,G-NOJS,G-FIT,G-PUBLISH',
  },
];

/** The jobs to start for a decision: every one, but G-SELF's only when G-SELF runs. */
export function jobsFor(d: Decision): Job[] {
  return JOBS.filter((j) => d.selftest || !j.group.startsWith('selftest-'));
}

/** A few lines for the log and the job summary. */
export function explain(d: Decision): string {
  const lines = [
    `plan (${d.event}): every gate of the pr profile${d.selftest ? ', G-SELF included' : ''}.`,
    ...d.deferred.map((x) => `  deferred ${x.gate}: ${x.why}; runs ${x.when}.`),
  ];
  return `${lines.join('\n')}\n`;
}

/** The plan job: prints the decision and writes it, with the job matrix, to $GITHUB_OUTPUT. */
export function plan(env: NodeJS.ProcessEnv, write: (text: string) => void): void {
  const d = decide(env);
  write(explain(d));
  const out = `decision=${JSON.stringify(d)}\nmatrix=${JSON.stringify(jobsFor(d))}\n`;
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, out);
  else write(out);
  if (env.GITHUB_STEP_SUMMARY)
    appendFileSync(env.GITHUB_STEP_SUMMARY, `## Plan\n\n\`\`\`\n${explain(d)}\`\`\`\n`);
}

// Not import.meta.main: Node versions without it would skip this and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  if (process.argv[2] !== 'plan' || process.argv.length !== 3) {
    process.stdout.write('usage: node gates/scripts/impact.ts plan\n');
    process.exitCode = 2;
  } else plan(process.env, (t) => process.stdout.write(t));
}
