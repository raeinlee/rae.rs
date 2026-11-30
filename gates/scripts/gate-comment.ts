// Posts the gate report on the PR (whitepaper §6.5; S0.7; ADR-0018). Owner-controlled (§2.4).
//
//   node gates/scripts/gate-comment.ts   run by .github/workflows/gate-report.yml
//
// Reads the GitHub event ($GITHUB_EVENT_NAME, $GITHUB_EVENT_PATH) and works through the gh CLI
// ($GITHUB_REPOSITORY, $GH_TOKEN):
// - workflow_run: the gauntlet finished on a PR. Its reports are that run's gauntlet-reports
//   artifact.
// - check_run: Cloudflare's build check finished. The report is posted again, for the same
//   commit's finished gauntlet run, now with the preview link.
// The comparison is master's latest successful gauntlet run on a push. The PR gets one comment,
// found by its marker and author and updated in place. A report for a commit that is no longer
// the PR's head is not posted, so an older run can't overwrite a newer one. The reports are
// data from the PR's run; nothing from the PR is executed.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRun, MARKER, type Preview, type RunReports, renderReport } from './gate-report.ts';

/** Runs the gh CLI and returns what it printed. */
export type Gh = (args: string[]) => string;

export interface CommentIo {
  /** owner/name */
  repo: string;
  eventName: string;
  event: unknown;
  gh: Gh;
  write: (text: string) => void;
}

export interface Target {
  /** Null when the event didn't say; looked up from the commit. */
  pr: number | null;
  sha: string;
  /** The gauntlet run; null when the event is Cloudflare's, and the run is looked up. */
  run: { id: number; url: string } | null;
}

/** A target with its PR and gauntlet run known. */
interface Ready {
  pr: number;
  sha: string;
  run: { id: number; url: string };
}

interface Comment {
  id: number;
  user: { login: string } | null;
  body: string;
}

const WORKFLOW = 'gauntlet.yml';
const ARTIFACT = 'gauntlet-reports';
const AUTHOR = 'github-actions[bot]';
const PREVIEW_URL = /https:\/\/[A-Za-z0-9.-]+\.(?:workers|pages)\.dev(?:\/[^\s"'<>|)\]]*)?/;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function firstPr(list: unknown): number | null {
  const first: unknown = Array.isArray(list) ? list[0] : undefined;
  return isObject(first) && typeof first.number === 'number' ? first.number : null;
}

function fromGauntlet(run: Record<string, unknown>): Target | string {
  if (run.event !== 'pull_request') return 'not a pull request run.';
  if (run.conclusion === 'cancelled') return 'the run was cancelled: a newer push replaced it.';
  const pr = firstPr(run.pull_requests);
  if (pr === null) return 'the run names no pull request.';
  return {
    pr,
    sha: String(run.head_sha),
    run: { id: Number(run.id), url: String(run.html_url) },
  };
}

function fromCheck(check: Record<string, unknown>): Target | string {
  const slug = isObject(check.app) ? String(check.app.slug) : '';
  if (!slug.includes('cloudflare')) return `not a Cloudflare check run (${slug}).`;
  return { pr: firstPr(check.pull_requests), sha: String(check.head_sha), run: null };
}

/** What the event is about, or why it needs no report. */
export function targetOf(eventName: string, event: unknown): Target | string {
  const payload = isObject(event) ? event : {};
  if (eventName === 'workflow_run') {
    return isObject(payload.workflow_run)
      ? fromGauntlet(payload.workflow_run)
      : 'the event has no workflow_run.';
  }
  if (eventName === 'check_run') {
    return isObject(payload.check_run)
      ? fromCheck(payload.check_run)
      : 'the event has no check_run.';
  }
  return `no gate report for "${eventName}" events.`;
}

const api = (io: CommentIo, path: string): unknown =>
  JSON.parse(io.gh(['api', `repos/${io.repo}/${path}`]));

function openPrFor(io: CommentIo, sha: string): number | null {
  const pulls = api(io, `commits/${sha}/pulls`);
  const open = Array.isArray(pulls) ? pulls.filter((p) => isObject(p) && p.state === 'open') : [];
  return firstPr(open);
}

function latestRun(io: CommentIo, query: string): Record<string, unknown> | null {
  const found = api(io, `actions/workflows/${WORKFLOW}/runs?${query}&per_page=1`);
  const runs = isObject(found) && Array.isArray(found.workflow_runs) ? found.workflow_runs : [];
  return isObject(runs[0]) ? runs[0] : null;
}

/** Fills in the PR and the gauntlet run for Cloudflare's event. */
function complete(io: CommentIo, target: Target): Ready | string {
  const pr = target.pr ?? openPrFor(io, target.sha);
  if (pr === null) return `no open pull request has ${target.sha}.`;
  if (target.run !== null) return { ...target, pr, run: target.run };
  const run = latestRun(io, `head_sha=${target.sha}&event=pull_request`);
  if (run === null || run.status !== 'completed' || run.conclusion === 'cancelled') {
    return `the gauntlet hasn't finished on ${target.sha}; its own event posts the report.`;
  }
  return { pr, sha: target.sha, run: { id: Number(run.id), url: String(run.html_url) } };
}

/** Downloads a run's gauntlet-reports artifact and reads it; null if there is none. */
function download(io: CommentIo, runId: number): RunReports | null {
  const dir = mkdtempSync(join(tmpdir(), 'gate-report-'));
  try {
    io.gh(['run', 'download', String(runId), '--repo', io.repo, '--name', ARTIFACT, '--dir', dir]);
    return loadRun(dir);
  } catch {
    return null;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function masterReports(io: CommentIo): RunReports | null {
  const run = latestRun(io, 'branch=master&event=push&status=success');
  return run === null ? null : download(io, Number(run.id));
}

function comments(io: CommentIo, pr: number): Comment[] {
  const pages = JSON.parse(
    io.gh(['api', '--paginate', '--slurp', `repos/${io.repo}/issues/${pr}/comments?per_page=100`]),
  ) as Comment[][];
  return pages.flat();
}

interface CheckRun {
  name?: string;
  app?: { slug?: string };
  status?: string;
  conclusion?: string | null;
  output?: { summary?: string | null; text?: string | null };
}

const isCloudflare = (login: string | undefined) => (login ?? '').includes('cloudflare');

/** The preview link from Cloudflare's check run on the commit, or from its PR comment. */
export function findPreview(gh: Gh, repo: string, sha: string, onPr: Comment[]): Preview {
  const found = JSON.parse(gh(['api', `repos/${repo}/commits/${sha}/check-runs?per_page=100`]));
  const checks = ((found.check_runs ?? []) as CheckRun[]).filter((c) => isCloudflare(c.app?.slug));
  const theirs = onPr.filter((c) => isCloudflare(c.user?.login));
  const texts = [
    ...checks.flatMap((c) => [c.output?.summary ?? '', c.output?.text ?? '']),
    ...theirs.map((c) => c.body),
  ];
  const url = texts.map((t) => PREVIEW_URL.exec(t)?.[0]).find((u) => u !== undefined);
  if (url !== undefined) return { kind: 'url', url };
  if (checks.some((c) => c.status !== 'completed')) return { kind: 'pending' };
  const [check] = checks;
  if (check) return { kind: 'missing', detail: `check run "${check.name}" ${check.conclusion}` };
  return theirs.length > 0
    ? { kind: 'missing', detail: "Cloudflare's comment has no link" }
    : { kind: 'not-configured' };
}

/** Creates the PR's gate report comment, or updates the one already there. */
function upsert(io: CommentIo, pr: number, existing: Comment[], body: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'gate-comment-'));
  try {
    const input = join(dir, 'body.json');
    writeFileSync(input, JSON.stringify({ body }));
    const mine = existing.find((c) => c.user?.login === AUTHOR && c.body.startsWith(MARKER));
    const [method, path] = mine
      ? ['PATCH', `repos/${io.repo}/issues/comments/${mine.id}`]
      : ['POST', `repos/${io.repo}/issues/${pr}/comments`];
    io.gh(['api', '-X', method, path, '--input', input]);
    return mine ? `updated comment ${mine.id}` : 'created the comment';
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function headOf(io: CommentIo, pr: number): string {
  const pull = api(io, `pulls/${pr}`);
  return isObject(pull) && isObject(pull.head) ? String(pull.head.sha) : '';
}

/** Posts or updates the gate report for the event. Returns the exit code: 0 done or skipped. */
export function publishReport(io: CommentIo): number {
  const target = targetOf(io.eventName, io.event);
  const ready = typeof target === 'string' ? target : complete(io, target);
  if (typeof ready === 'string') {
    io.write(`gate report: skipped, ${ready}\n`);
    return 0;
  }
  const { pr, sha, run } = ready;
  if (headOf(io, pr) !== sha) {
    io.write(`gate report: skipped, ${sha} is no longer the head of PR #${pr}.\n`);
    return 0;
  }
  const onPr = comments(io, pr);
  const body = renderReport({
    head: download(io, run.id) ?? { summary: null, results: {} },
    base: masterReports(io),
    preview: findPreview(io.gh, io.repo, sha, onPr),
    runUrl: run.url,
  });
  io.write(`gate report: ${upsert(io, pr, onPr, body)} on PR #${pr}.\n${body}`);
  return 0;
}

// Not import.meta.main: Node versions without it would skip this and exit 0 silently.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  const eventPath = process.env.GITHUB_EVENT_PATH;
  process.exitCode = publishReport({
    repo: process.env.GITHUB_REPOSITORY ?? '',
    eventName: process.env.GITHUB_EVENT_NAME ?? '',
    event: eventPath ? JSON.parse(readFileSync(eventPath, 'utf8')) : {},
    gh: (args) => execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }),
    write: (text) => process.stdout.write(text),
  });
}
