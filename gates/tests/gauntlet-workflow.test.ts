// The gauntlet workflow (ADR-0059, ADR-0060, ADR-0061, ADR-0089, ADR-0090, ADR-0091, ADR-0116):
// jobs side by side run every pr gate exactly once, but G-SELF, whose patches seven jobs share
// (G-BDD's in one job per engine), and G-BDD, whose engines three jobs share; and one final job,
// named `gauntlet`, is the required check. The jobs are listed in impact.ts (JOBS), and a plan job
// starts them all, but G-SELF's only on a gate-change PR (ADR-0129).

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { loadManifests } from '../run.mjs';
import { decide, JOBS, jobsFor } from '../scripts/impact.ts';
import {
  BDD_ENGINES,
  BROWSERS_DIR,
  ENGINES,
  readEngines,
  STOP_AT_FIRST_FAILURE,
} from '../scripts/playwright-gate.ts';
import { PYTHON } from '../scripts/python-env.ts';
import { parsePatchName, readSelection, selectPatches } from '../scripts/selftest.ts';

const ROOT = join(import.meta.dirname, '..', '..');
/** A GitHub Actions expression, as the workflow writes it. */
const expr = (e: string) => `\${{ ${e} }}`;

interface Step {
  name?: string;
  id?: string;
  run?: string;
  if?: string;
  uses?: string;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
  'continue-on-error'?: boolean;
}
interface Group {
  group: string;
  select: string;
  in_image?: boolean;
  bdd_engines?: string;
  selftest_only?: string;
  selftest_except?: string;
  selftest_engines?: string;
}
interface Job {
  name?: string;
  needs?: string | string[];
  if?: string;
  outputs?: Record<string, string>;
  strategy?: { 'fail-fast'?: boolean; matrix?: { include?: Group[] | string } };
  steps: Step[];
}

const workflow = parse(readFileSync(join(ROOT, '.github/workflows/gauntlet.yml'), 'utf8')) as {
  name: string;
  on: Record<string, unknown>;
  jobs: Record<string, Job>;
};
const manifests = loadManifests(join(ROOT, 'gates', 'gauntlet'));
const prGates = manifests.filter((m) => m.profiles.includes('pr')).map((m) => m.id);

/** The gates one matrix entry runs: `--only a,b` or `--except a,b` over the pr profile. */
function gatesOf(select: string): string[] {
  const [flag, list = ''] = select.trim().split(/\s+/);
  const ids = list.split(',');
  for (const id of ids) expect(prGates, `${select} names ${id}`).toContain(id);
  if (flag === '--only') return ids;
  expect(flag).toBe('--except');
  return prGates.filter((id) => !ids.includes(id));
}

/** Every job the workflow can start; the plan job picks from these. */
const groups: Group[] = JOBS;
const SELFTEST_BDD_JOBS = ['selftest-bdd-chromium', 'selftest-bdd-firefox', 'selftest-bdd-webkit'];
const SELFTEST_JOBS = [
  ...SELFTEST_BDD_JOBS,
  'selftest-lh',
  'selftest-a11y',
  'selftest-pages',
  'selftest-rest',
];
const isSelftest = (g: Group) => SELFTEST_JOBS.includes(g.group);
const BDD_JOBS = ['bdd-chromium', 'bdd-firefox', 'bdd-webkit'];
const isBdd = (g: Group) => BDD_JOBS.includes(g.group);
/** The patches a selftest job proves, as G-SELF reads them from the job's environment. */
function selectionOf(g: Group) {
  const read = readSelection({
    SELFTEST_ONLY: g.selftest_only ?? '',
    SELFTEST_EXCEPT: g.selftest_except ?? '',
    SELFTEST_ENGINES: g.selftest_engines ?? '',
  });
  expect(read.problem).toBeNull();
  return read.selection;
}
const workflowText = readFileSync(join(ROOT, '.github/workflows/gauntlet.yml'), 'utf8');

describe('the gauntlet workflow', () => {
  it('keeps its name, which the gate report listens for', () => {
    expect(workflow.name).toBe('gauntlet');
  });

  it('runs G-LH alone, G-BDD in one job per engine, G-A11Y alone, the other page checks together, everything else in a further job, and G-SELF in seven', () => {
    const byGroup = Object.fromEntries(groups.map((g) => [g.group, gatesOf(g.select).sort()]));
    expect(byGroup.lighthouse).toEqual(['G-LH']);
    for (const name of BDD_JOBS) expect(byGroup[name]).toEqual(['G-BDD']);
    expect(byGroup.a11y).toEqual(['G-A11Y']);
    expect(byGroup.pages).toEqual(['G-FIT', 'G-NOJS', 'G-PUBLISH']);
    for (const name of ['a11y', 'pages'])
      expect(groups.find((g) => g.group === name)?.in_image, name).toBe(true);
    for (const name of SELFTEST_JOBS) expect(byGroup[name]).toEqual(['G-SELF']);
    expect(Object.keys(byGroup).sort()).toEqual(
      [...BDD_JOBS, 'lighthouse', 'a11y', 'pages', 'rest', ...SELFTEST_JOBS].sort(),
    );
  });

  it('runs every pr gate but G-SELF and G-BDD in exactly one job, and each of those only in its own jobs', () => {
    const others = groups.filter((g) => !isSelftest(g) && !isBdd(g));
    const all = others.flatMap((g) => gatesOf(g.select));
    expect([...all].sort()).toEqual(
      prGates.filter((id) => id !== 'G-SELF' && id !== 'G-BDD').sort(),
    );
    expect(prGates).toEqual(expect.arrayContaining(['G-SELF', 'G-BDD']));
    for (const g of groups) expect(g.select.startsWith('--only G-SELF')).toBe(isSelftest(g));
    for (const g of groups) expect(g.select === '--only G-BDD').toBe(isBdd(g));
  });

  it('splits G-BDD by engine: each engine in exactly one job, in the CI image, and no other job selects engines', () => {
    const chosen = groups.filter(isBdd).map((g) => {
      const read = readEngines({ [BDD_ENGINES]: g.bdd_engines ?? '' });
      expect(read).toMatchObject({ selected: true, problem: null });
      expect(g.in_image, g.group).toBe(true);
      return [g.group, read.engines];
    });
    expect(Object.fromEntries(chosen)).toEqual({
      'bdd-chromium': ['chromium'],
      'bdd-firefox': ['firefox'],
      'bdd-webkit': ['webkit'],
    });
    expect(chosen.flatMap(([, engines]) => engines).sort()).toEqual([...ENGINES].sort());
    for (const g of groups.filter((x) => !isBdd(x))) expect(g.bdd_engines, g.group).toBeUndefined();
    const env = (workflow.jobs.gates as Job).steps.find(
      (s) => s.name === "Run this job's gates",
    )?.env;
    expect(env).toMatchObject({ [BDD_ENGINES]: expr('matrix.bdd_engines') });
  });

  it("splits G-SELF by its patches: G-BDD's in one job per engine, G-LH and G-A11Y alone, G-NOJS with G-FIT and G-PUBLISH, and a catch-all", () => {
    const chosen = Object.fromEntries(
      groups.filter(isSelftest).map((g) => [g.group, selectionOf(g)]),
    );
    expect(chosen).toEqual({
      'selftest-bdd-chromium': { only: ['G-BDD'], engines: ['chromium'] },
      'selftest-bdd-firefox': { only: ['G-BDD'], engines: ['firefox'] },
      'selftest-bdd-webkit': { only: ['G-BDD'], engines: ['webkit'] },
      'selftest-lh': { only: ['G-LH'] },
      'selftest-a11y': { only: ['G-A11Y'] },
      'selftest-pages': { only: ['G-NOJS', 'G-FIT', 'G-PUBLISH'] },
      'selftest-rest': { except: ['G-BDD', 'G-LH', 'G-A11Y', 'G-NOJS', 'G-FIT', 'G-PUBLISH'] },
    });
  });

  it("proves every self-test patch in exactly one selftest job, G-BDD's once in each engine, so a new patch lands in the catch-all", () => {
    const patches = readdirSync(join(ROOT, 'gates', 'selftest')).flatMap((f) => {
      const p = parsePatchName(f);
      return p ? [p] : [];
    });
    expect(patches.length).toBeGreaterThan(0);
    // A proof of a G-BDD patch is a proof in each engine G-BDD is judged in.
    const proofs = (file: string, gates: string[], engines: readonly string[]) =>
      gates.includes('G-BDD') ? engines.map((e) => `${file} in ${e}`) : [file];
    const proven = groups.filter(isSelftest).flatMap((g) => {
      const selection = selectionOf(g);
      const engines = (selection && 'only' in selection && selection.engines) || ENGINES;
      return selectPatches(patches, selection).flatMap((p) => proofs(p.file, p.gates, engines));
    });
    const wanted = patches.flatMap((p) => proofs(p.file, p.gates, ENGINES));
    expect(wanted.some((w) => w.endsWith(' in webkit'))).toBe(true);
    expect([...proven].sort()).toEqual(wanted.sort());
    const newPatch = parsePatchName('G-HTML+G-UNIT--a-new-patch.patch');
    const takers = groups
      .filter(isSelftest)
      .filter((g) => newPatch && selectPatches([newPatch], selectionOf(g)).length === 1);
    expect(takers.map((g) => g.group)).toEqual(['selftest-rest']);
  });

  it('lets only the catch-all check the patch list: it is the one selftest job without SELFTEST_ONLY', () => {
    const catchAll = groups.filter(isSelftest).filter((g) => {
      const selection = selectionOf(g);
      return selection === null || !('only' in selection);
    });
    expect(catchAll.map((g) => g.group)).toEqual(['selftest-rest']);
    const env = (workflow.jobs.gates as Job).steps.find(
      (s) => s.name === "Run this job's gates",
    )?.env;
    expect(env).toMatchObject({
      SELFTEST_ONLY: expr('matrix.selftest_only'),
      SELFTEST_EXCEPT: expr('matrix.selftest_except'),
      SELFTEST_ENGINES: expr('matrix.selftest_engines'),
    });
  });

  it("runs G-BDD's selftest jobs in the CI image, with SELFTEST_ENGINES and never BDD_ENGINES, and stops early only through G-SELF", () => {
    for (const g of groups.filter((x) => SELFTEST_BDD_JOBS.includes(x.group))) {
      expect(g.in_image, g.group).toBe(true);
      expect(g.bdd_engines, g.group).toBeUndefined();
    }
    for (const g of groups.filter((x) => !SELFTEST_BDD_JOBS.includes(x.group)))
      expect(g.selftest_engines, g.group).toBeUndefined();
    expect(workflowText).not.toContain(STOP_AT_FIRST_FAILURE);
  });

  it('has a quick local profile, the same gates as the rest job, and G-MUT in neither (ADR-0126)', () => {
    const quick = manifests.filter((m) => m.profiles.includes('quick')).map((m) => m.id);
    const rest = groups.find((g) => g.group === 'rest');
    const restGates = gatesOf(rest?.select ?? '');
    expect(quick.sort()).toEqual(restGates.sort());
    expect(quick).not.toContain('G-MUT');
    expect(quick).not.toContain('G-SELF');
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
    expect(pkg.scripts['gauntlet:quick']).toBe('node gates/run.mjs --profile quick');
  });

  it('lets every job finish when another fails, and runs the runner with the job selection', () => {
    const gates = workflow.jobs.gates as Job;
    expect(gates.strategy?.['fail-fast']).toBe(false);
    expect(gates.name).not.toBe('gauntlet');
    expect(gates.steps.map((s) => s.run)).toContain(`node gates/run.mjs ${expr('matrix.select')}`);
  });

  it('runs G-MUT in no job of a pull request, a push or the daily run (ADR-0126)', () => {
    expect(prGates).not.toContain('G-MUT');
    expect(groups.flatMap((g) => gatesOf(g.select))).not.toContain('G-MUT');
  });

  it('gives only the selftest catch-all the incremental state its G-MUT patch needs, from master, and saves none', () => {
    const steps = (workflow.jobs.gates as Job).steps;
    const restore = steps.find((s) => s.name === 'Restore incremental state');
    expect(restore?.if).toBe("matrix.group == 'selftest-rest'");
    expect(restore?.with?.['restore-keys']).toBe(
      `gauntlet-state-${expr('runner.os')}-refs/heads/master-`,
    );
    expect(steps.some((s) => s.name === 'Save incremental state')).toBe(false);
  });

  it('warns, on the run and in the summary, when that state is missing, and never fails for it (ADR-0132)', () => {
    const steps = (workflow.jobs.gates as Job).steps;
    const restore = steps.findIndex((s) => s.name === 'Restore incremental state');
    const warn = steps.findIndex((s) => s.name === 'Warn that the mutation results are missing');
    expect(steps[restore]?.id).toBe('state');
    expect(warn).toBeGreaterThan(restore);
    const step = steps[warn];
    // The key names this run, so a restore is always by prefix: `cache-hit` is never 'true'.
    expect(step?.if).toBe(
      "matrix.group == 'selftest-rest' && steps.state.outputs.cache-matched-key == ''",
    );
    expect(step?.['continue-on-error']).toBe(true);
    expect(step?.run).toContain('::warning');
    expect(step?.run).toContain('G-MUT');
    expect(step?.run).toContain('>> "$GITHUB_STEP_SUMMARY"');
  });

  it('has Python 3.13 in every job that runs the reference verifier, all on the bare runner (ADR-0151)', () => {
    const needPython = manifests.filter((m) => m.needs?.includes('python')).map((m) => m.id);
    expect(needPython).toEqual(['G-KAT', 'G-CHAIN']);
    const files = readdirSync(join(ROOT, 'gates', 'selftest'));
    const patches = files.flatMap((f) => parsePatchName(f) ?? []);
    const provenIn = (g: Group) =>
      isSelftest(g) ? selectPatches(patches, selectionOf(g)).flatMap((p) => p.gates) : [];
    const runIn = groups.filter((g) =>
      [...gatesOf(g.select), ...provenIn(g)].some((id) => needPython.includes(id)),
    );
    expect(runIn.map((g) => [g.group, g.in_image])).toEqual([
      ['rest', undefined],
      ['selftest-rest', undefined],
    ]);
    const steps = (workflow.jobs.gates as Job).steps;
    const python = steps.findIndex((s) => s.uses?.startsWith('actions/setup-python@'));
    expect(steps[python]?.uses).toMatch(/@[0-9a-f]{40}$/);
    expect(steps[python]?.if).toBe(expr('!matrix.in_image'));
    expect(`python${steps[python]?.with?.['python-version']}`).toBe(PYTHON);
    expect(python).toBeLessThan(steps.findIndex((s) => s.id === 'gates'));
  });

  it('saves the browsers in one job, bdd-chromium, only once its gates passed and only on a miss (ADR-0132)', () => {
    const steps = (workflow.jobs.gates as Job).steps;
    const restore = steps.find((s) => s.name === 'Restore the browsers');
    const save = steps.findIndex((s) => s.name === 'Save the browsers');
    expect(restore?.id).toBe('browsers');
    expect(save).toBeGreaterThan(steps.findIndex((s) => s.id === 'gates'));
    expect(steps[save]?.uses).toMatch(/^actions\/cache\/save@[0-9a-f]{40}$/);
    // Passed, not only ran: the key outlives a change to the gates, so half a download must never
    // be saved under it.
    expect(steps[save]?.if).toBe(
      "matrix.group == 'bdd-chromium' && steps.gates.outcome == 'success' && steps.browsers.outputs.cache-hit != 'true'",
    );
    expect(steps[save]?.with).toEqual({
      path: BROWSERS_DIR,
      key: expr('steps.browsers.outputs.cache-primary-key'),
    });
    const saver = groups.filter((g) => g.group === 'bdd-chromium');
    expect(saver.map((g) => g.in_image)).toEqual([true]);
  });

  it('has one required check, gauntlet, that waits for the plan and every job and fails unless all succeeded', () => {
    const named = Object.values(workflow.jobs).filter((j) => j.name === 'gauntlet');
    expect(named).toHaveLength(1);
    const final = workflow.jobs.gauntlet as Job;
    expect(final.name).toBe('gauntlet');
    expect(final.needs).toEqual(['plan', 'gates']);
    expect(final.if).toBe('always()');
    const runs = final.steps.map((s) => s.run ?? '').join('\n');
    expect(runs).toContain(`"${expr('needs.plan.result')}"`);
    expect(runs).toContain(`"${expr('needs.gates.result')}"`);
    expect(runs).toContain('!= "success"');
  });

  it("holds the merged reports to the plan's decision, passed as data, never through the shell", () => {
    const final = workflow.jobs.gauntlet as Job;
    const merge = final.steps.find((s) => (s.run ?? '').includes('merge-reports.ts'));
    expect(merge?.run).toContain(
      'node gates/scripts/merge-reports.ts job-reports reports pr impact.json',
    );
    const write = final.steps.find((s) => (s.run ?? '').includes('impact.json'));
    expect(write?.env).toEqual({ DECISION: expr('needs.plan.outputs.decision') });
    expect(write?.run).toContain('printf \'%s\' "$DECISION" > impact.json');
    expect(workflowText).not.toMatch(/run: .*\$\{\{ needs\.plan\.outputs\.decision/);
  });
});

describe('the plan job (ADR-0116)', () => {
  const plan = workflow.jobs.plan as Job;

  it('decides with built-in Node only, and names the decision and the matrix', () => {
    const checkout = plan.steps.find((s) => s.uses?.startsWith('actions/checkout@'));
    expect(checkout?.with).toMatchObject({ 'persist-credentials': false });
    expect(plan.steps.some((s) => (s.run ?? '').includes('pnpm install'))).toBe(false);
    const decideStep = plan.steps.find((s) => s.id === 'plan');
    expect(decideStep?.run).toBe('node gates/scripts/impact.ts plan');
    expect(plan.outputs).toEqual({
      decision: expr('steps.plan.outputs.decision'),
      matrix: expr('steps.plan.outputs.matrix'),
    });
  });

  it('starts only the jobs the plan names', () => {
    const gates = workflow.jobs.gates as Job;
    expect(gates.needs).toEqual(['image', 'plan']);
    expect(gates.strategy?.matrix?.include).toBe(expr('fromJSON(needs.plan.outputs.matrix)'));
  });

  it('runs on pull requests, pushes to master and a daily schedule, all on master', () => {
    expect(Object.keys(workflow.on).sort()).toEqual(['pull_request', 'push', 'schedule']);
    expect(workflow.on.push).toEqual({ branches: ['master'] });
    expect(workflow.on.schedule).toEqual([{ cron: expect.stringMatching(/^\d+ \d+ \* \* \*$/) }]);
  });

  it('starts every job but G-SELF on an unlabelled PR, a push and a scheduled run: no change leaves a gate out', () => {
    for (const event of ['pull_request', 'push', 'schedule']) {
      const d = decide({ GITHUB_EVENT_NAME: event });
      const started = jobsFor(d);
      expect(started.map((j) => j.group)).toEqual(
        JOBS.filter((j) => !j.group.startsWith('selftest-')).map((j) => j.group),
      );
      const ran = started.flatMap((j) => gatesOf(j.select));
      expect([...new Set(ran)].sort()).toEqual(prGates.filter((id) => id !== 'G-SELF').sort());
      expect(d.deferred.map((x) => x.gate)).toEqual(['G-SELF']);
    }
  });
});
