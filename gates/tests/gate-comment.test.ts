// Posting the gate report on the PR (S0.7): .github/workflows/gate-report.yml runs
// gates/scripts/gate-comment.ts when the gauntlet finishes and when Cloudflare's build check
// completes. These tests stand in for GitHub with a fake `gh` that keeps the PR's comments.

import { cpSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import {
  type CommentIo,
  findPreview,
  type Gh,
  publishReport,
  targetOf,
} from '../scripts/gate-comment.ts';
import { MARKER } from '../scripts/gate-report.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const FIXTURES = join(import.meta.dirname, 'fixtures', 'gate-report');
const REPO = 'owner/site';
const BOT = 'github-actions[bot]';
const CF = 'cloudflare-workers-and-pages';

interface Comment {
  id: number;
  user: { login: string };
  body: string;
}

interface CheckRun {
  name: string;
  app: { slug: string };
  status: string;
  conclusion: string | null;
  output: { summary: string | null; text: string | null };
}

interface Run {
  id: number;
  status: string;
  conclusion: string | null;
  html_url: string;
}

/** A pretend GitHub: one PR, its comments, check runs and gauntlet runs, through `gh`. */
class FakeGitHub {
  headSha = 'sha2';
  comments: Comment[] = [];
  checkRuns: CheckRun[] = [];
  runsBySha: Record<string, Run[]> = {};
  masterRuns: Run[] = [{ id: 900, status: 'completed', conclusion: 'success', html_url: 'm' }];
  artifacts: Record<number, string> = { 900: 'base' };
  calls: string[][] = [];
  private nextId = 1;

  gh: Gh = (args) => {
    this.calls.push(args);
    if (args[0] === 'run' && args[1] === 'download') return this.download(args);
    const method = args.includes('-X') ? args[args.indexOf('-X') + 1] : 'GET';
    const path = args.find((a) => a.startsWith('repos/')) ?? '';
    if (method === 'POST' || method === 'PATCH') return this.write(method, path, args);
    return JSON.stringify(this.read(path));
  };

  private download(args: string[]): string {
    const fixture = this.artifacts[Number(args[2])];
    if (fixture === undefined) throw new Error('no artifact');
    cpSync(join(FIXTURES, fixture), args[args.indexOf('--dir') + 1] ?? '', { recursive: true });
    return '';
  }

  private read(path: string): unknown {
    const p = path.replace(`repos/${REPO}/`, '');
    if (p === 'pulls/7') return { head: { sha: this.headSha } };
    if (p.startsWith('issues/7/comments')) return [this.comments];
    if (p.startsWith(`commits/`) && p.includes('/check-runs')) {
      return { check_runs: this.checkRuns };
    }
    if (p.includes('/pulls')) return [{ number: 7, state: 'open' }];
    if (p.includes('branch=master')) return { workflow_runs: this.masterRuns };
    const sha = /head_sha=([^&]+)/.exec(p)?.[1] ?? '';
    return { workflow_runs: this.runsBySha[sha] ?? [] };
  }

  private write(method: string, path: string, args: string[]): string {
    const input = args[args.indexOf('--input') + 1] ?? '';
    const { body } = JSON.parse(readFileSync(input, 'utf8')) as { body: string };
    if (method === 'POST') {
      this.comments.push({ id: this.nextId++, user: { login: BOT }, body });
    } else {
      const id = Number(path.split('/').pop());
      const c = this.comments.find((x) => x.id === id);
      if (c) c.body = body;
    }
    return '{}';
  }
}

function gauntletEvent(sha: string, runId: number, over: Record<string, unknown> = {}) {
  return {
    workflow_run: {
      id: runId,
      head_sha: sha,
      event: 'pull_request',
      conclusion: 'success',
      html_url: `https://github.com/${REPO}/actions/runs/${runId}`,
      pull_requests: [{ number: 7 }],
      ...over,
    },
  };
}

function io(fake: FakeGitHub, eventName: string, event: unknown) {
  const out: string[] = [];
  const value: CommentIo = {
    repo: REPO,
    eventName,
    event,
    gh: fake.gh,
    write: (t) => {
      out.push(t);
    },
  };
  return { io: value, out };
}

describe('targetOf', () => {
  it('reads the PR, commit and run from a finished gauntlet run', () => {
    expect(targetOf('workflow_run', gauntletEvent('abc', 5))).toEqual({
      pr: 7,
      sha: 'abc',
      run: { id: 5, url: `https://github.com/${REPO}/actions/runs/5` },
    });
  });

  it.each([
    [{ event: 'push', pull_requests: [] }, 'not a pull request run'],
    [{ conclusion: 'cancelled' }, 'cancelled'],
    [{ pull_requests: [] }, 'no pull request'],
  ])('skips a gauntlet run with %j', (over, why) => {
    expect(targetOf('workflow_run', gauntletEvent('abc', 5, over))).toContain(why);
  });

  it("reads the PR and commit from Cloudflare's check run, leaving the run to look up", () => {
    const event = {
      check_run: { app: { slug: CF }, head_sha: 'abc', pull_requests: [{ number: 7 }] },
    };
    expect(targetOf('check_run', event)).toEqual({ pr: 7, sha: 'abc', run: null });
  });

  it('leaves the PR to look up when the check run names none', () => {
    const event = { check_run: { app: { slug: CF }, head_sha: 'abc', pull_requests: [] } };
    expect(targetOf('check_run', event)).toEqual({ pr: null, sha: 'abc', run: null });
  });

  it("skips other apps' check runs and other events", () => {
    const event = { check_run: { app: { slug: 'codecov' }, head_sha: 'a', pull_requests: [] } };
    expect(targetOf('check_run', event)).toContain('not a Cloudflare check run');
    expect(targetOf('push', {})).toContain('no gate report for "push" events');
  });

  it('skips an event without the fields it needs', () => {
    expect(targetOf('workflow_run', {})).toContain('no workflow_run');
    expect(targetOf('workflow_run', null)).toContain('no workflow_run');
    const bare = { workflow_run: { event: 'pull_request', head_sha: 'a' } };
    expect(targetOf('workflow_run', bare)).toContain('no pull request');
    expect(targetOf('check_run', { check_run: {} })).toContain('not a Cloudflare check run');
    expect(targetOf('check_run', { check_run: null })).toContain('no check_run');
  });
});

describe('publishReport', () => {
  it('after two pushes the PR has one comment, showing the second push', () => {
    const fake = new FakeGitHub();
    fake.artifacts[101] = 'head';
    fake.artifacts[102] = 'head';
    fake.headSha = 'sha1';
    expect(publishReport(io(fake, 'workflow_run', gauntletEvent('sha1', 101)).io)).toBe(0);
    fake.headSha = 'sha2';
    expect(publishReport(io(fake, 'workflow_run', gauntletEvent('sha2', 102)).io)).toBe(0);
    expect(fake.comments).toHaveLength(1);
    expect(fake.comments[0]?.body).toContain(`${REPO}/actions/runs/102`);
    expect(fake.comments[0]?.body).not.toContain(`${REPO}/actions/runs/101`);
  });

  it("leaves other people's comments alone, even ones that quote the marker", () => {
    const fake = new FakeGitHub();
    fake.artifacts[102] = 'head';
    fake.comments.push({ id: 50, user: { login: 'someone' }, body: `${MARKER}\nquoted` });
    publishReport(io(fake, 'workflow_run', gauntletEvent('sha2', 102)).io);
    expect(fake.comments).toHaveLength(2);
    expect(fake.comments[0]?.body).toBe(`${MARKER}\nquoted`);
  });

  it('shows FAIL and the gate when a gate failed', () => {
    const fake = new FakeGitHub();
    fake.artifacts[102] = 'failing';
    publishReport(io(fake, 'workflow_run', gauntletEvent('sha2', 102)).io);
    expect(fake.comments[0]?.body).toContain('## Gauntlet: FAIL');
    expect(fake.comments[0]?.body).toContain('**Failed:** G-UNIT Unit and property tests');
  });

  it("doesn't overwrite a newer push's report with an older one", () => {
    const fake = new FakeGitHub();
    fake.artifacts[101] = 'head';
    const { io: run, out } = io(fake, 'workflow_run', gauntletEvent('sha1', 101));
    expect(publishReport(run)).toBe(0);
    expect(fake.comments).toHaveLength(0);
    expect(out.join('')).toContain('sha1 is no longer the head of PR #7');
  });

  it('says the gauntlet did not finish when its run has no reports', () => {
    const fake = new FakeGitHub();
    publishReport(io(fake, 'workflow_run', gauntletEvent('sha2', 103)).io);
    expect(fake.comments[0]?.body).toContain('## Gauntlet: did not finish');
  });

  it('compares with nothing when master has no successful run', () => {
    const fake = new FakeGitHub();
    fake.artifacts[102] = 'head';
    fake.masterRuns = [];
    publishReport(io(fake, 'workflow_run', gauntletEvent('sha2', 102)).io);
    expect(fake.comments[0]?.body).toContain('vs master: no successful gauntlet run on master');
  });

  it("compares with nothing when master's reports can't be downloaded", () => {
    const fake = new FakeGitHub();
    fake.artifacts[102] = 'head';
    delete fake.artifacts[900];
    publishReport(io(fake, 'workflow_run', gauntletEvent('sha2', 102)).io);
    expect(fake.comments[0]?.body).toContain('vs master: no successful gauntlet run on master');
  });

  it("adds the preview when Cloudflare's check completes after the gauntlet", () => {
    const fake = new FakeGitHub();
    fake.artifacts[102] = 'head';
    fake.runsBySha.sha2 = [{ id: 102, status: 'completed', conclusion: 'success', html_url: 'u' }];
    publishReport(io(fake, 'workflow_run', gauntletEvent('sha2', 102)).io);
    expect(fake.comments[0]?.body).toContain('**Preview:** not configured');
    fake.checkRuns = [cfCheck('completed', 'success', 'Preview: https://a1b2-site.o.workers.dev')];
    const event = { check_run: { app: { slug: CF }, head_sha: 'sha2', pull_requests: [] } };
    expect(publishReport(io(fake, 'check_run', event).io)).toBe(0);
    expect(fake.comments).toHaveLength(1);
    expect(fake.comments[0]?.body).toContain('**Preview:** https://a1b2-site.o.workers.dev');
  });

  it("waits for the gauntlet's own event when Cloudflare finishes first", () => {
    const fake = new FakeGitHub();
    fake.runsBySha.sha2 = [{ id: 102, status: 'in_progress', conclusion: null, html_url: 'u' }];
    const event = { check_run: { app: { slug: CF }, head_sha: 'sha2', pull_requests: [] } };
    const { io: run, out } = io(fake, 'check_run', event);
    expect(publishReport(run)).toBe(0);
    expect(fake.comments).toHaveLength(0);
    expect(out.join('')).toContain("the gauntlet hasn't finished on sha2");
  });

  it('skips when no PR has the commit', () => {
    const fake = new FakeGitHub();
    const gh: Gh = (args) =>
      args.some((a) => a.endsWith('/pulls')) ? '[{"number":7,"state":"closed"}]' : fake.gh(args);
    const event = { check_run: { app: { slug: CF }, head_sha: 'sha2', pull_requests: [] } };
    const { io: run, out } = io(fake, 'check_run', event);
    expect(publishReport({ ...run, gh })).toBe(0);
    expect(out.join('')).toContain('no open pull request has sha2');
  });

  it('treats odd replies from GitHub as nothing found', () => {
    const fake = new FakeGitHub();
    const gh: Gh = (args) => {
      const path = args.find((a) => a.startsWith('repos/')) ?? '';
      if (path.endsWith('/pulls')) return '{}';
      if (path.includes('/runs?')) return '{}';
      if (path.endsWith('pulls/7')) return '{}';
      return fake.gh(args);
    };
    const event = { check_run: { app: { slug: CF }, head_sha: 'sha2', pull_requests: [] } };
    const { io: run, out } = io(fake, 'check_run', event);
    publishReport({ ...run, gh });
    expect(out.join('')).toContain('no open pull request has sha2');
    const withPr = { check_run: { ...event.check_run, pull_requests: [{ number: 7 }] } };
    const second = io(fake, 'check_run', withPr);
    publishReport({ ...second.io, gh });
    expect(second.out.join('')).toContain("the gauntlet hasn't finished on sha2");
    const third = io(fake, 'workflow_run', gauntletEvent('sha2', 102));
    publishReport({ ...third.io, gh });
    expect(third.out.join('')).toContain('sha2 is no longer the head of PR #7');
  });

  it('writes why it skipped an event and changes nothing', () => {
    const fake = new FakeGitHub();
    const { io: run, out } = io(fake, 'workflow_run', gauntletEvent('m', 1, { event: 'push' }));
    expect(publishReport(run)).toBe(0);
    expect(fake.calls).toEqual([]);
    expect(out.join('')).toContain('gate report: skipped');
  });
});

function cfCheck(status: string, conclusion: string | null, summary: string | null): CheckRun {
  return {
    name: 'Workers Builds: site',
    app: { slug: CF },
    status,
    conclusion,
    output: { summary, text: null },
  };
}

describe('findPreview', () => {
  const comments = (body: string, login = 'cloudflare-workers-and-pages[bot]') => [
    { id: 1, user: { login }, body },
  ];

  it("reads the link from Cloudflare's check run", () => {
    const fake = new FakeGitHub();
    fake.checkRuns = [
      cfCheck('completed', 'success', '| Preview URL | https://f00d-site.o.workers.dev |'),
    ];
    expect(findPreview(fake.gh, REPO, 'sha2', [])).toEqual({
      kind: 'url',
      url: 'https://f00d-site.o.workers.dev',
    });
  });

  it("falls back to the link in Cloudflare's PR comment", () => {
    const fake = new FakeGitHub();
    fake.checkRuns = [cfCheck('completed', 'success', null)];
    const found = comments('Branch Preview URL: <https://pr-7-site.o.workers.dev/>');
    expect(findPreview(fake.gh, REPO, 'sha2', found)).toEqual({
      kind: 'url',
      url: 'https://pr-7-site.o.workers.dev/',
    });
  });

  it("says no link when Cloudflare's comment has none", () => {
    const fake = new FakeGitHub();
    expect(findPreview(fake.gh, REPO, 'sha2', comments('Deploying…'))).toEqual({
      kind: 'missing',
      detail: "Cloudflare's comment has no link",
    });
  });

  it('ignores check runs without an app and comments without an author', () => {
    const fake = new FakeGitHub();
    const { app: _, ...noApp } = cfCheck('completed', 'success', 'https://x.workers.dev');
    fake.checkRuns = [noApp as CheckRun];
    const ghost = [{ id: 2, user: null, body: 'https://y.workers.dev' }];
    expect(findPreview(fake.gh, REPO, 'sha2', ghost)).toEqual({ kind: 'not-configured' });
  });

  it("ignores links in other people's comments", () => {
    const fake = new FakeGitHub();
    const found = comments('see https://evil.workers.dev', 'someone');
    expect(findPreview(fake.gh, REPO, 'sha2', found)).toEqual({ kind: 'not-configured' });
  });

  it('says building while the check runs, and why when it ended without a link', () => {
    const fake = new FakeGitHub();
    fake.checkRuns = [cfCheck('in_progress', null, null)];
    expect(findPreview(fake.gh, REPO, 'sha2', [])).toEqual({ kind: 'pending' });
    fake.checkRuns = [cfCheck('completed', 'failure', 'Build failed')];
    expect(findPreview(fake.gh, REPO, 'sha2', [])).toEqual({
      kind: 'missing',
      detail: 'check run "Workers Builds: site" failure',
    });
  });

  it('says not configured when Cloudflare has neither a check nor a comment', () => {
    const fake = new FakeGitHub();
    fake.checkRuns = [{ ...cfCheck('completed', 'success', 'x'), app: { slug: 'other' } }];
    expect(findPreview(fake.gh, REPO, 'sha2', [])).toEqual({ kind: 'not-configured' });
  });
});

describe('.github/workflows/gate-report.yml', () => {
  const dir = join(ROOT, '.github', 'workflows');
  const workflow = (name: string) => parse(readFileSync(join(dir, name), 'utf8'));

  it('runs when the gauntlet finishes and when a check run completes', () => {
    const on = workflow('gate-report.yml').on;
    expect(on.workflow_run).toEqual({ workflows: ['gauntlet'], types: ['completed'] });
    expect(on.check_run).toEqual({ types: ['completed'] });
  });

  it('is the only workflow allowed to write to PRs', () => {
    const writers = readdirSync(dir).filter((name) => {
      const w = workflow(name);
      const jobs = Object.values(w.jobs ?? {}) as { permissions?: Record<string, string> }[];
      const all = [w.permissions ?? {}, ...jobs.map((j) => j.permissions ?? {})];
      return all.some((p) => p['pull-requests'] === 'write' || p.issues === 'write');
    });
    expect(writers).toEqual(['gate-report.yml']);
  });

  it('never checks out or runs code from the PR', () => {
    const steps = workflow('gate-report.yml').jobs.comment.steps as {
      uses?: string;
      run?: string;
      with?: Record<string, unknown>;
    }[];
    const checkouts = steps.filter((s) => s.uses?.startsWith('actions/checkout@'));
    expect(checkouts).toHaveLength(1);
    expect(Object.keys(checkouts[0]?.with ?? {})).toEqual(['persist-credentials']);
    const runs = steps.flatMap((s) => (s.run === undefined ? [] : [s.run]));
    expect(runs).toEqual(['node gates/scripts/gate-comment.ts']);
  });
});
