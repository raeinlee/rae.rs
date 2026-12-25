// The plan (ADR-0116, ADR-0129): every pull request, push and scheduled run starts every gate of the
// pr profile, whatever it changes. Only G-SELF waits, unless the PR is labelled gate-change.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadManifests } from '../run.mjs';
import { ALL_ENGINES, decide, explain, JOBS, jobsFor, plan } from '../scripts/impact.ts';
import { ENGINES } from '../scripts/playwright-gate.ts';
import { skipReason } from '../scripts/selftest.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const tmp = (name: string) => join(mkdtempSync(join(tmpdir(), 'plan-')), name);

/** The environment of a pull request's run, whose event file holds this text or object. */
function pr(event: object | string, name = 'pull_request') {
  const path = tmp('event.json');
  writeFileSync(path, typeof event === 'string' ? event : JSON.stringify(event));
  return { GITHUB_EVENT_NAME: name, GITHUB_EVENT_PATH: path };
}
const labelled = (...labels: string[]) => ({
  pull_request: { labels: labels.map((name) => ({ name })) },
});
const EVERY_JOB = JOBS.map((j) => j.group);
const ORDINARY = EVERY_JOB.filter((g) => !g.startsWith('selftest-'));
const groups = (env: NodeJS.ProcessEnv) => jobsFor(decide(env)).map((j) => j.group);

describe('decide', () => {
  it('starts every job but G-SELF on an unlabelled pull request, and defers G-SELF by name', () => {
    const env = pr(labelled());
    expect(groups(env)).toEqual(ORDINARY);
    expect(decide(env)).toEqual({
      event: 'pull_request',
      selftest: false,
      deferred: [
        {
          gate: 'G-SELF',
          why: 'G-SELF runs nightly and on PRs labelled gate-change (OD-8)',
          when: 'in the nightly run',
        },
      ],
    });
  });

  it('starts every job, G-SELF included, on a gate-change pull request', () => {
    const env = pr(labelled('gate-change'));
    expect(groups(env)).toEqual(EVERY_JOB);
    expect(decide(env)).toEqual({ event: 'pull_request', selftest: true, deferred: [] });
  });

  it('decides G-SELF the way G-SELF decides to skip itself', () => {
    for (const labels of [[], ['gate-change'], ['snapshot-update'], ['x', 'gate-change']])
      expect(decide(pr(labelled(...labels))).selftest).toBe(skipReason('pr', labels) === null);
  });

  it('starts every job but G-SELF on pushes, scheduled runs and local runs, whatever the event holds', () => {
    for (const event of ['push', 'schedule', 'workflow_dispatch']) {
      const env = pr(labelled('gate-change'), event);
      expect(decide(env)).toMatchObject({ event, selftest: false });
      expect(groups(env)).toEqual(ORDINARY);
    }
    expect(decide({})).toMatchObject({ event: 'local', selftest: false });
  });

  it('leaves out no ordinary job when the event file is missing, unreadable or holds no labels', () => {
    for (const env of [
      { GITHUB_EVENT_NAME: 'pull_request' },
      { GITHUB_EVENT_NAME: 'pull_request', GITHUB_EVENT_PATH: '/nowhere/event.json' },
      pr('{'),
      pr({ push: {} }),
      pr({ pull_request: {} }),
    ])
      expect(groups(env)).toEqual(ORDINARY);
  });

  it('keeps the engines in step with playwright-gate.ts', () => {
    expect([...ALL_ENGINES]).toEqual([...ENGINES]);
  });
});

describe('impact.ts plan, run as the workflow runs it', () => {
  const run = (args: string[], env: NodeJS.ProcessEnv = {}) =>
    spawnSync(process.execPath, [join(ROOT, 'gates/scripts/impact.ts'), ...args], {
      env: { ...process.env, ...env },
      encoding: 'utf8',
    });

  it('writes the decision and the job matrix to $GITHUB_OUTPUT', () => {
    const out = tmp('output');
    writeFileSync(out, '');
    const env = pr(labelled());
    const ran = run(['plan'], { ...env, GITHUB_OUTPUT: out });
    expect(ran.status).toBe(0);
    expect(ran.stdout).toContain('plan (pull_request): every gate of the pr profile.');
    const written = Object.fromEntries(
      readFileSync(out, 'utf8')
        .trim()
        .split('\n')
        .map((l) => [l.slice(0, l.indexOf('=')), JSON.parse(l.slice(l.indexOf('=') + 1))]),
    );
    expect(written).toEqual({ decision: decide(env), matrix: jobsFor(decide(env)) });
  });

  it('prints the outputs without $GITHUB_OUTPUT, and writes the job summary', () => {
    const summary = tmp('summary.md');
    let out = '';
    const env = pr(labelled('gate-change'));
    plan({ ...env, GITHUB_STEP_SUMMARY: summary }, (t) => {
      out += t;
    });
    expect(out).toContain('every gate of the pr profile, G-SELF included.');
    expect(out).toMatch(/^matrix=\[/m);
    expect(readFileSync(summary, 'utf8')).toBe(
      `## Plan\n\n\`\`\`\n${explain(decide(env))}\`\`\`\n`,
    );
  });

  it('exits 2 on an unknown command', () => {
    expect(run(['go']).status).toBe(2);
    expect(run([]).status).toBe(2);
  });
});

describe('the gauntlet profiles', () => {
  it('runs G-MUT on the nightly profile only (ADR-0126)', () => {
    const mut = loadManifests(join(ROOT, 'gates', 'gauntlet')).find((m) => m.id === 'G-MUT');
    expect(mut?.profiles).toEqual(['nightly']);
  });
});
