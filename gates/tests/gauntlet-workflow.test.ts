// The gauntlet workflow (ADR-0059, ADR-0060): jobs side by side run every pr gate exactly once,
// and one final job, named `gauntlet`, is the required check.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { loadManifests } from '../run.mjs';

const ROOT = join(import.meta.dirname, '..', '..');
/** A GitHub Actions expression, as the workflow writes it. */
const expr = (e: string) => `\${{ ${e} }}`;

interface Step {
  name?: string;
  run?: string;
  if?: string;
  uses?: string;
  with?: Record<string, unknown>;
}
interface Job {
  name?: string;
  needs?: string | string[];
  if?: string;
  strategy?: { 'fail-fast'?: boolean; matrix?: { include?: { group: string; select: string }[] } };
  steps: Step[];
}

const workflow = parse(readFileSync(join(ROOT, '.github/workflows/gauntlet.yml'), 'utf8')) as {
  name: string;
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

const groups = workflow.jobs.gates?.strategy?.matrix?.include ?? [];

describe('the gauntlet workflow', () => {
  it('keeps its name, which the gate report listens for', () => {
    expect(workflow.name).toBe('gauntlet');
  });

  it('runs G-LH, G-BDD and G-SELF each alone, the page checks together, and everything else in a fifth job', () => {
    const byGroup = Object.fromEntries(groups.map((g) => [g.group, gatesOf(g.select).sort()]));
    expect(byGroup.lighthouse).toEqual(['G-LH']);
    expect(byGroup.bdd).toEqual(['G-BDD']);
    expect(byGroup.pages).toEqual(['G-A11Y', 'G-NOJS', 'G-VIS']);
    expect(byGroup.selftest).toEqual(['G-SELF']);
    expect(Object.keys(byGroup).sort()).toEqual(['bdd', 'lighthouse', 'pages', 'rest', 'selftest']);
  });

  it('runs every pr gate in exactly one job, G-SELF included', () => {
    const all = groups.flatMap((g) => gatesOf(g.select));
    expect([...all].sort()).toEqual([...prGates].sort());
    expect(prGates).toContain('G-SELF');
  });

  it('has a quick local profile: every pr gate but G-LH, the browser gates and G-SELF, the rest job', () => {
    const quick = manifests.filter((m) => m.profiles.includes('quick')).map((m) => m.id);
    const rest = groups.find((g) => g.group === 'rest');
    expect(quick.sort()).toEqual(gatesOf(rest?.select ?? '').sort());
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

  it('gives G-SELF the incremental state its G-MUT patches need, which only the rest job saves', () => {
    const steps = (workflow.jobs.gates as Job).steps;
    const restore = steps.find((s) => s.name === 'Restore incremental state');
    const save = steps.find((s) => s.name === 'Save incremental state');
    expect(restore?.if).toBe("matrix.group == 'rest' || matrix.group == 'selftest'");
    expect(save?.if).toBe("always() && matrix.group == 'rest'");
  });

  it('has one required check, gauntlet, that waits for every job and fails unless all succeeded', () => {
    const named = Object.values(workflow.jobs).filter((j) => j.name === 'gauntlet');
    expect(named).toHaveLength(1);
    const final = workflow.jobs.gauntlet as Job;
    expect(final.name).toBe('gauntlet');
    expect(final.needs).toBe('gates');
    expect(final.if).toBe('always()');
    const runs = final.steps.map((s) => s.run ?? '').join('\n');
    expect(runs).toContain(`result="${expr('needs.gates.result')}"`);
    expect(runs).toContain('[ "$result" != "success" ]');
    expect(runs).toContain('node gates/scripts/merge-reports.ts');
  });
});
