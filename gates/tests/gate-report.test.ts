// The gate report (whitepaper §6.5; S0.7): one Markdown comment that the owner reads instead of
// code. Fixture runs live in gates/tests/fixtures/gate-report/: `head` is what a PR measured,
// `base` is master's latest successful run. `expected.md` is the golden output for the two.

import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadManifests } from '../run.mjs';
import {
  type GateResult,
  loadRun,
  MARKER,
  type Preview,
  type RenderInput,
  type RunReports,
  renderReport,
} from '../scripts/gate-report.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const FIXTURES = join(import.meta.dirname, 'fixtures', 'gate-report');
const RUN_URL = 'https://github.com/owner/repo/actions/runs/123';
const NOT_CONFIGURED: Preview = { kind: 'not-configured' };

const head = () => loadRun(join(FIXTURES, 'head'));
const base = () => loadRun(join(FIXTURES, 'base'));

function input(over: Partial<RenderInput> = {}): RenderInput {
  return { head: head(), base: base(), preview: NOT_CONFIGURED, runUrl: RUN_URL, ...over };
}

/** A copy of a run with one gate's verdict and result changed. */
function withGate(
  run: RunReports,
  id: string,
  gate: Partial<{ status: 'pass' | 'fail' | 'skip'; reason: string | null; blocking: boolean }>,
  result?: GateResult | null,
): RunReports {
  if (run.summary === null) throw new Error('fixture has no summary');
  const gates = run.summary.gates.map((g) => (g.id === id ? { ...g, ...gate } : g));
  const results = result === undefined ? run.results : { ...run.results, [id]: result };
  return { summary: { ...run.summary, gates }, results };
}

describe('renderReport', () => {
  it('matches the golden output for the fixture runs', () => {
    const expected = readFileSync(join(FIXTURES, 'expected.md'), 'utf8');
    expect(renderReport(input())).toBe(expected);
  });

  it('starts with the marker that finds the comment again', () => {
    expect(renderReport(input()).startsWith(`${MARKER}\n`)).toBe(true);
  });

  // ADR-0020: the sample run is a fixed snapshot, so adding a gate must not break this test.
  it('has a manifest in gates/gauntlet/ for every gate in the sample run', () => {
    const manifests = loadManifests(join(ROOT, 'gates', 'gauntlet'));
    const known = new Set(manifests.map((m: { id: string }) => m.id));
    const ids = head().summary?.gates.map((g) => g.id) ?? [];
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.filter((id) => !known.has(id))).toEqual([]);
  });

  it('shows FAIL, the failing gate by name and the run link when a gate fails', () => {
    const failing = withGate(head(), 'G-UNIT', {
      status: 'fail',
      reason: 'step "vitest" exited with 1',
    });
    const report = renderReport(input({ head: failing }));
    expect(report).toContain('## Gauntlet: FAIL (22/24 passed, 1 skipped)');
    expect(report).toContain('**Failed:** G-UNIT Unit and property tests');
    expect(report).toMatch(/\| G-UNIT Unit and property tests \| \*\*FAIL\*\* \|/);
    expect(report).toContain(`Run: ${RUN_URL}`);
  });

  it('passes with a non-blocking failure, and labels it', () => {
    const run = withGate(head(), 'G-LINK', { status: 'fail', blocking: false });
    const report = renderReport(input({ head: run }));
    expect(report).toContain('## Gauntlet: PASS');
    expect(report).toContain('| G-LINK Links | fail (non-blocking) |');
  });

  it("names the change's impact and what ran narrower, beside the deferred gates (ADR-0116)", () => {
    const run = head();
    const summary = run.summary && {
      ...run.summary,
      impact: {
        class: 'cosmetic',
        reasons: ['src/styles/posts.css: spacing only'],
        notes: ['G-BDD runs in chromium; firefox and webkit run on the push to master'],
      },
    };
    const report = renderReport(input({ head: { ...run, summary } }));
    expect(report).toContain(
      '**Impact:** cosmetic (src/styles/posts.css: spacing only). G-BDD runs in chromium; firefox and webkit run on the push to master.',
    );
    expect(renderReport(input())).not.toContain('**Impact:**');
  });

  it('lists a skipped gate with its reason', () => {
    const report = renderReport(input());
    expect(report).toContain('**Skipped:** G-SELF Gate self-test: G-SELF runs nightly');
    expect(report).toContain('| G-SELF Gate self-test | skipped |');
  });

  it('says so when master has no run to compare with', () => {
    const report = renderReport(input({ base: null }));
    expect(report).toContain('vs master: no successful gauntlet run on master to compare with.');
    expect(report).toMatch(/\| G-COV Coverage \| pass \| [^|]+ \| no master run \|/);
  });

  it('marks a gate that master has no report for as new', () => {
    const b = base();
    const results = { ...b.results, 'G-COV': null };
    const report = renderReport(input({ base: { ...b, results } }));
    expect(report).toMatch(/\| G-COV Coverage \| pass \| [^|]+ \| new \|/);
  });

  it('shows the first 10 surviving mutants and how many more there are', () => {
    const survivors = Array.from({ length: 13 }, (_, i) => ({
      file: 'src/lib/crypto/pow.ts',
      line: i + 1,
      mutator: 'EqualityOperator',
      replacement: '<=',
      status: 'Survived',
    }));
    const run = withGate(head(), 'G-MUT', {}, { value: 'v', metrics: {}, survivors });
    const report = renderReport(input({ head: run }));
    expect(report).toContain('`src/lib/crypto/pow.ts:10`');
    expect(report).not.toContain('`src/lib/crypto/pow.ts:11`');
    expect(report).toContain('…and 3 more in the run artifact.');
  });

  it('says none when every mutant was killed', () => {
    const run = withGate(head(), 'G-MUT', {}, { value: 'v', metrics: {}, survivors: [] });
    expect(renderReport(input({ head: run }))).toContain('**Surviving mutants (top 10):** none');
  });

  it('says not measured when a gate behind a line wrote no result', () => {
    const run = withGate(withGate(head(), 'G-MUT', {}, null), 'G-TRACE', {}, null);
    const report = renderReport(input({ head: run }));
    expect(report).toContain('**Surviving mutants (top 10):** not measured');
    expect(report).toContain('**Traceability:** not measured');
  });

  it('reports visual diffs: not checked when G-VIS was skipped', () => {
    const run = withGate(head(), 'G-VIS', {
      status: 'skip',
      reason: 'runs on linux only; this is darwin.',
    });
    expect(renderReport(input({ head: run }))).toContain(
      '**Visual diffs:** not checked (runs on linux only; this is darwin.)',
    );
  });

  it('reports visual diffs: each mismatch and changed baseline', () => {
    const result: GateResult = {
      value: 'v',
      metrics: {},
      problems: ['home light 375 px in webkit: 1.3% of pixels differ'],
      snapshots: { changed: ['tests/e2e/visual.spec.ts-snapshots/home-light-375.png'] },
    };
    const run = withGate(head(), 'G-VIS', { status: 'fail' }, result);
    const report = renderReport(input({ head: run }));
    expect(report).toContain('- home light 375 px in webkit: 1.3% of pixels differ');
    expect(report).toContain(
      '- baseline changed: `tests/e2e/visual.spec.ts-snapshots/home-light-375.png`',
    );
    expect(report).toContain("The diff images are in the run's `gauntlet-reports` artifact.");
  });

  it.each<[Preview, string]>([
    [
      { kind: 'url', url: 'https://abc123-site.owner.workers.dev' },
      'https://abc123-site.owner.workers.dev',
    ],
    [{ kind: 'pending' }, 'building'],
    [
      { kind: 'missing', detail: 'check run "Workers Builds" failure' },
      'no link found (check run "Workers Builds" failure)',
    ],
    [NOT_CONFIGURED, 'not configured'],
  ])('shows the preview line for %j', (preview, text) => {
    expect(renderReport(input({ preview }))).toContain(`**Preview:** ${text}`);
  });

  it('says the gauntlet did not finish when the run wrote no summary', () => {
    const report = renderReport(input({ head: { summary: null, results: {} } }));
    expect(report).toContain('## Gauntlet: did not finish');
    expect(report).toContain(`Run: ${RUN_URL}`);
  });

  it('keeps report text from breaking the table or adding HTML', () => {
    const result: GateResult = { value: 'a | b\nc <img src=x>', metrics: {} };
    const run = withGate(head(), 'G-HTML', {}, result);
    expect(renderReport(input({ head: run }))).toContain('| a \\| b c &lt;img src=x> |');
  });

  it('shortens a very long value', () => {
    const run = withGate(head(), 'G-HTML', {}, { value: 'x'.repeat(500), metrics: {} });
    const row = renderReport(input({ head: run }))
      .split('\n')
      .find((l) => l.startsWith('| G-HTML'));
    expect(row).toContain(`${'x'.repeat(199)}…`);
    expect(row).not.toContain('x'.repeat(201));
  });

  it('lists at most four changed metrics per gate', () => {
    const metrics = { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6 };
    const bigger = Object.fromEntries(Object.entries(metrics).map(([k, v]) => [k, v + 1]));
    const h = withGate(head(), 'G-HTML', {}, { value: 'v', metrics: bigger });
    const b = withGate(base(), 'G-HTML', {}, { value: 'v', metrics });
    const report = renderReport(input({ head: h, base: b }));
    expect(report).toContain('| a +1, b +1, c +1, d +1, 2 more |');
  });

  it('shows ±0 when no metric changed, and a dash when a gate has none', () => {
    const report = renderReport(input());
    expect(report).toMatch(/\| G-HTML HTML validity \| pass \| [^|]+ \| ±0 \|/);
    expect(report).toMatch(/\| G-TYPE Types \| pass \| — \| — \|/);
  });
});

describe('loadRun', () => {
  it('reads a run with no reports as unfinished', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gate-report-'));
    try {
      expect(loadRun(dir)).toEqual({ summary: null, results: {} });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('treats an unreadable gate report as no result', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gate-report-'));
    try {
      cpSync(join(FIXTURES, 'head'), dir, { recursive: true });
      writeFileSync(join(dir, 'gates', 'G-COV.json'), '{ not json');
      const run = loadRun(dir);
      expect(run.results['G-COV']).toBeNull();
      expect(run.results['G-UNIT']).not.toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('treats an unreadable summary as an unfinished run', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gate-report-'));
    try {
      writeFileSync(join(dir, 'gauntlet.json'), '[]');
      expect(loadRun(dir).summary).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('the scripts, run directly', () => {
  const script = (name: string) => join(ROOT, 'gates', 'scripts', name);

  it("gate-report.ts prints the report for a run and master's run", () => {
    const out = spawnSync(
      process.execPath,
      [script('gate-report.ts'), join(FIXTURES, 'head'), join(FIXTURES, 'base')],
      { encoding: 'utf8' },
    );
    expect(out.status).toBe(0);
    expect(out.stdout).toContain('## Gauntlet: PASS (23/24 passed, 1 skipped)');
    expect(out.stdout).toContain('| mutation.crypto +1.29 |');
  });

  it('gate-report.ts reads reports/ with no master run by default', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'gate-report-'));
    try {
      const out = spawnSync(process.execPath, [script('gate-report.ts')], {
        cwd,
        encoding: 'utf8',
      });
      expect(out.status).toBe(0);
      expect(out.stdout).toContain('## Gauntlet: did not finish');
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it('gate-comment.ts skips an event it has no report for, and exits 0', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'gate-comment-'));
    try {
      const event = join(cwd, 'event.json');
      writeFileSync(event, '{}');
      const env = { ...process.env, GITHUB_EVENT_NAME: 'push', GITHUB_EVENT_PATH: event };
      const out = spawnSync(process.execPath, [script('gate-comment.ts')], {
        cwd,
        env,
        encoding: 'utf8',
      });
      expect(out.status).toBe(0);
      expect(out.stdout).toContain('gate report: skipped, no gate report for "push" events.');
      const {
        GITHUB_EVENT_NAME: _n,
        GITHUB_EVENT_PATH: _p,
        GITHUB_REPOSITORY: _r,
        ...rest
      } = process.env;
      const bare = spawnSync(process.execPath, [script('gate-comment.ts')], {
        cwd,
        env: rest,
        encoding: 'utf8',
      });
      expect(bare.stdout).toContain('no gate report for "" events.');
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });
});

describe('renderReport, edge cases', () => {
  it('leaves out the skipped count when nothing was skipped', () => {
    const run = withGate(head(), 'G-SELF', { status: 'pass', reason: null });
    expect(renderReport(input({ head: run }))).toContain('## Gauntlet: PASS (24/24 passed)\n');
  });

  it('shows a drop against master with a minus sign', () => {
    const h = withGate(head(), 'G-HTML', {}, { value: 'v', metrics: { pages: 1 } });
    const b = withGate(base(), 'G-HTML', {}, { value: 'v', metrics: { pages: 3 } });
    expect(renderReport(input({ head: h, base: b }))).toContain('| v | pages -2 |');
  });

  it('says visual diffs were not checked when G-VIS wrote no result or gave no reason', () => {
    const noResult = withGate(head(), 'G-VIS', {}, null);
    expect(renderReport(input({ head: noResult }))).toContain('**Visual diffs:** not checked\n');
    const noReason = withGate(head(), 'G-VIS', { status: 'skip', reason: null });
    expect(renderReport(input({ head: noReason }))).toContain('**Visual diffs:** not checked ()');
  });

  it('says none when G-VIS lists neither problems nor changed baselines', () => {
    const run = withGate(head(), 'G-VIS', {}, { value: 'v' });
    expect(renderReport(input({ head: run }))).toContain('**Visual diffs:** none');
  });

  it('says the run is unknown when there is no link to it', () => {
    expect(renderReport(input({ runUrl: null }))).toContain('Run: unknown\n');
  });

  it('gives a reason for a failed or skipped gate that has none', () => {
    const run = withGate(head(), 'G-HTML', { status: 'fail', reason: null }, null);
    const report = renderReport(input({ head: run }));
    expect(report).toContain('**Failed:** G-HTML HTML validity: no reason given');
    expect(report).toMatch(/\| G-HTML HTML validity \| \*\*FAIL\*\* \| — \| — \|/);
  });
});

describe('loadRun, missing files', () => {
  it('treats a missing gate report as no result', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gate-report-'));
    try {
      cpSync(join(FIXTURES, 'head'), dir, { recursive: true });
      rmSync(join(dir, 'gates', 'G-COV.json'));
      expect(loadRun(dir).results['G-COV']).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
