// The nightly workflow (ADR-0088): the nightly profile in jobs side by side. G-SELF's patches for
// the browser gates run in the CI image, split as the gauntlet splits them; every other patch and
// the full G-MUT run on the bare runner; one final job, `nightly`, merges the reports.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { loadManifests } from '../run.mjs';
import { parsePatchName, readSelection, selectPatches } from '../scripts/selftest.ts';

const ROOT = join(import.meta.dirname, '..', '..');
/** A GitHub Actions expression, as the workflow writes it. */
const expr = (e: string) => `\${{ ${e} }}`;

interface Step {
  name?: string;
  id?: string;
  run?: string;
  if?: string;
  env?: Record<string, string>;
  with?: Record<string, unknown>;
}
interface Group {
  group: string;
  select: string;
  in_image?: boolean;
  selftest_only?: string;
  selftest_except?: string;
}
interface Job {
  name?: string;
  needs?: string | string[];
  if?: string;
  uses?: string;
  container?: unknown;
  strategy?: { 'fail-fast'?: boolean; matrix?: { include?: Group[] } };
  steps: Step[];
}

const workflow = parse(readFileSync(join(ROOT, '.github/workflows/nightly.yml'), 'utf8')) as {
  jobs: Record<string, Job>;
};
const gates = workflow.jobs.gates as Job;
const groups = gates.strategy?.matrix?.include ?? [];
const byName = Object.fromEntries(groups.map((g) => [g.group, g]));
const step = (name: string) => gates.steps.find((s) => s.name === name);
const nightlyGates = loadManifests(join(ROOT, 'gates', 'gauntlet'))
  .filter((m) => m.profiles.includes('nightly'))
  .map((m) => m.id);

function selectionOf(g: Group) {
  const read = readSelection({
    SELFTEST_ONLY: g.selftest_only ?? '',
    SELFTEST_EXCEPT: g.selftest_except ?? '',
  });
  expect(read.problem).toBeNull();
  return read.selection;
}

describe('the nightly workflow', () => {
  it('runs the nightly profile: G-MUT and G-SELF', () => {
    expect(nightlyGates.sort()).toEqual(['G-MUT', 'G-SELF']);
    for (const g of groups) expect(g.select.startsWith('--profile nightly')).toBe(true);
  });

  it("splits G-SELF's patches as the gauntlet does, with the browser gates' patches in the image", () => {
    expect(Object.fromEntries(groups.map((g) => [g.group, selectionOf(g)]))).toEqual({
      rest: { except: ['G-BDD', 'G-LH', 'G-A11Y', 'G-VIS', 'G-NOJS', 'G-FIT'] },
      'selftest-bdd': { only: ['G-BDD'] },
      'selftest-lh': { only: ['G-LH'] },
      'selftest-a11y': { only: ['G-A11Y'] },
      'selftest-pages': { only: ['G-VIS', 'G-NOJS', 'G-FIT'] },
    });
    const inImage = groups.filter((g) => g.in_image === true).map((g) => g.group);
    expect(inImage.sort()).toEqual(
      ['selftest-a11y', 'selftest-bdd', 'selftest-lh', 'selftest-pages'].sort(),
    );
    expect(step("Run this job's gates")?.env).toMatchObject({
      SELFTEST_ONLY: expr('matrix.selftest_only'),
      SELFTEST_EXCEPT: expr('matrix.selftest_except'),
    });
    expect(step("Run this job's gates")?.run).toBe(`node gates/run.mjs ${expr('matrix.select')}`);
  });

  it('runs the full G-MUT run only in rest, on the bare runner', () => {
    const rest = byName.rest as Group;
    expect(rest.in_image).toBeUndefined();
    expect(rest.select).toBe('--profile nightly');
    for (const g of groups.filter((x) => x.group !== 'rest'))
      expect(g.select).toBe('--profile nightly --only G-SELF');
  });

  it('proves every self-test patch in exactly one job, so a new patch lands in rest', () => {
    const patches = readdirSync(join(ROOT, 'gates', 'selftest')).flatMap((f) => {
      const p = parsePatchName(f);
      return p ? [p] : [];
    });
    const proven = groups.flatMap((g) => selectPatches(patches, selectionOf(g)).map((p) => p.file));
    expect([...proven].sort()).toEqual(patches.map((p) => p.file).sort());
    const newPatch = parsePatchName('G-HTML+G-UNIT--a-new-patch.patch');
    const takers = groups.filter(
      (g) => newPatch && selectPatches([newPatch], selectionOf(g)).length === 1,
    );
    expect(takers.map((g) => g.group)).toEqual(['rest']);
  });

  it('keeps the incremental state in rest, which runs G-MUT and its patch', () => {
    expect(step('Restore incremental state')?.if).toBe("matrix.group == 'rest'");
    expect(step('Save incremental state')?.if).toBe("always() && matrix.group == 'rest'");
  });

  it('lets every job finish, and merges their reports into one nightly result', () => {
    expect(gates.strategy?.['fail-fast']).toBe(false);
    const final = workflow.jobs.nightly as Job;
    expect(final.name).toBe('nightly');
    expect(final.needs).toBe('gates');
    expect(final.if).toContain('always()');
    const runs = final.steps.map((s) => s.run ?? '').join('\n');
    expect(runs).toContain('node gates/scripts/merge-reports.ts job-reports reports nightly');
    expect(runs).toContain(`result="${expr('needs.gates.result')}"`);
    const upload = final.steps.find((s) => s.name === 'Upload the merged reports');
    expect(upload?.with?.name).toBe('nightly-reports');
  });

  it('keeps the weekly links job on its own, outside the image', () => {
    const links = workflow.jobs.links as Job;
    expect(links.if).toBe("github.event.schedule == '41 4 * * 1' || inputs.run == 'links'");
    expect(links.needs).toBeUndefined();
    expect(links.container).toBeUndefined();
  });
});
