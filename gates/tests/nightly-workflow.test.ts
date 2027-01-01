// The nightly workflow (ADR-0088, ADR-0091): the nightly profile in jobs side by side. G-SELF's
// patches for the browser gates run in the CI image, split as the gauntlet splits them, G-BDD's in
// one job per engine; every other patch and
// the full G-MUT run on the bare runner; one final job, `nightly`, merges the reports.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { loadManifests } from '../run.mjs';
import { ENGINES, STOP_AT_FIRST_FAILURE } from '../scripts/playwright-gate.ts';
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
  env?: Record<string, string>;
  with?: Record<string, unknown>;
}
interface Group {
  group: string;
  select: string;
  in_image?: boolean;
  selftest_only?: string;
  selftest_except?: string;
  selftest_engines?: string;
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
    SELFTEST_ENGINES: g.selftest_engines ?? '',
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
      rest: { except: ['G-BDD', 'G-LH', 'G-A11Y', 'G-NOJS', 'G-FIT', 'G-PUBLISH'] },
      'selftest-bdd-chromium': { only: ['G-BDD'], engines: ['chromium'] },
      'selftest-bdd-firefox': { only: ['G-BDD'], engines: ['firefox'] },
      'selftest-bdd-webkit': { only: ['G-BDD'], engines: ['webkit'] },
      'selftest-lh': { only: ['G-LH'] },
      'selftest-a11y': { only: ['G-A11Y'] },
      'selftest-pages': { only: ['G-NOJS', 'G-FIT', 'G-PUBLISH'] },
    });
    const inImage = groups.filter((g) => g.in_image === true).map((g) => g.group);
    expect(inImage.sort()).toEqual(
      [
        'selftest-a11y',
        'selftest-bdd-chromium',
        'selftest-bdd-firefox',
        'selftest-bdd-webkit',
        'selftest-lh',
        'selftest-pages',
      ].sort(),
    );
    expect(step("Run this job's gates")?.env).toMatchObject({
      SELFTEST_ONLY: expr('matrix.selftest_only'),
      SELFTEST_EXCEPT: expr('matrix.selftest_except'),
      SELFTEST_ENGINES: expr('matrix.selftest_engines'),
    });
    expect(step("Run this job's gates")?.env).not.toHaveProperty('BDD_ENGINES');
    expect(step("Run this job's gates")?.run).toBe(`node gates/run.mjs ${expr('matrix.select')}`);
  });

  it('runs the full G-MUT run only in rest, on the bare runner', () => {
    const rest = byName.rest as Group;
    expect(rest.in_image).toBeUndefined();
    expect(rest.select).toBe('--profile nightly');
    for (const g of groups.filter((x) => x.group !== 'rest'))
      expect(g.select).toBe('--profile nightly --only G-SELF');
  });

  it("proves every self-test patch in exactly one job, G-BDD's once in each engine, so a new patch lands in rest", () => {
    const patches = readdirSync(join(ROOT, 'gates', 'selftest')).flatMap((f) => {
      const p = parsePatchName(f);
      return p ? [p] : [];
    });
    const proofs = (file: string, gates: string[], engines: readonly string[]) =>
      gates.includes('G-BDD') ? engines.map((e) => `${file} in ${e}`) : [file];
    const proven = groups.flatMap((g) => {
      const selection = selectionOf(g);
      const engines = (selection && 'only' in selection && selection.engines) || ENGINES;
      return selectPatches(patches, selection).flatMap((p) => proofs(p.file, p.gates, engines));
    });
    const wanted = patches.flatMap((p) => proofs(p.file, p.gates, ENGINES));
    expect(wanted.some((w) => w.endsWith(' in webkit'))).toBe(true);
    expect([...proven].sort()).toEqual(wanted.sort());
    expect(readFileSync(join(ROOT, '.github/workflows/nightly.yml'), 'utf8')).not.toContain(
      STOP_AT_FIRST_FAILURE,
    );
    const newPatch = parsePatchName('G-HTML+G-UNIT--a-new-patch.patch');
    const takers = groups.filter(
      (g) => newPatch && selectPatches([newPatch], selectionOf(g)).length === 1,
    );
    expect(takers.map((g) => g.group)).toEqual(['rest']);
  });

  it('starts G-MUT from no saved state, and saves its own for the G-MUT patch of gate-change PRs', () => {
    expect(step('Restore incremental state')).toBeUndefined();
    const save = step('Save incremental state');
    expect(save?.if).toBe(
      "always() && matrix.group == 'rest' && (steps.gates.outcome == 'success' || steps.gates.outcome == 'failure')",
    );
    expect(save?.with?.key).toBe(
      `gauntlet-state-${expr('runner.os')}-${expr('github.ref')}-${expr('github.run_id')}-${expr('github.run_attempt')}`,
    );
  });

  it("has Python 3.13 in rest, for the reference verifier's patches, as the gauntlet does (ADR-0151)", () => {
    const gauntlet = parse(readFileSync(join(ROOT, '.github/workflows/gauntlet.yml'), 'utf8'));
    const isPython = (s: Step) => s.uses?.startsWith('actions/setup-python@');
    const python = gates.steps.findIndex(isPython);
    expect(python).toBeGreaterThan(-1);
    expect(python).toBeLessThan(gates.steps.findIndex((s) => s.name === "Run this job's gates"));
    expect(gates.steps[python]).toEqual(gauntlet.jobs.gates.steps.find(isPython));
  });

  it('restores the shared browsers and never saves them: the gauntlet does (ADR-0132)', () => {
    expect(step('Restore the browsers')?.if).toBe('matrix.in_image');
    const saves = gates.steps.filter((s) => s.uses?.startsWith('actions/cache/save@'));
    expect(saves.map((s) => s.name)).toEqual(['Save tool downloads', 'Save incremental state']);
    expect(step('Save tool downloads')?.if).toContain('!matrix.in_image');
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
