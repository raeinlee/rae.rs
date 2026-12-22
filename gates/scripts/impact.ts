// The impact decision: which gates a change needs before merge (ADR-0116). Owner-controlled
// (whitepaper §2.4, §6.1).
//
//   node gates/scripts/impact.ts plan   from the repo root; writes `decision` and `matrix` to
//                                       $GITHUB_OUTPUT
//
// One decision drives CI: the gauntlet workflow's plan job starts the jobs it lists, G-VIS
// compares the views it names, G-RATCHET compares scores the way it says, and the final
// `gauntlet` check (merge-reports.ts) holds every job's reports to it. Each reads it the same
// way, from git and the event file, never from a flag, the PR's text or a label (but G-SELF's,
// which only ever adds work).
//
// Only a pull request can earn a shortcut, and only from its trusted base-to-merge diff: HEAD is
// GitHub's merge commit, its second parent the PR's head, its first the base, and the tree is
// clean. Pushes, scheduled runs and local runs run every gate. Three classes:
// - cosmetic: spacing declarations in a style file named in STYLE_VIEWS, with existing baselines
//   of the views that file styles and, optionally, docs/plan.md. G-MUT and G-REPRO wait for the
//   push to master and the scheduled runs; G-BDD runs in Chromium; G-VIS compares those views in
//   every engine, theme and width; coverage is held to its floors.
// - behavior: other changes to light-tier code (whitepaper §6.1), its baselines and the plan.
//   Every gate runs, G-VIS on every view: no import graph proves which views it reaches.
// - full: anything else, and any doubt: strict code, owner-controlled files, tests, dependencies,
//   content, a rename, deletion, copy, new path or mode change, an empty or untrusted diff.
// Use only Node's built-in modules: the plan job runs this before anything is installed.

import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** G-BDD's engines: playwright-gate.ts's ENGINES, which a test keeps equal. */
export const ALL_ENGINES = ['chromium', 'firefox', 'webkit'] as const;

/** The light tier (whitepaper §6.1): tiers.ts names it, and a test keeps these equal. */
export const LIGHT_CODE = {
  folders: ['src/components/', 'src/layouts/', 'src/islands/', 'src/styles/', 'src/pages/'],
  strictInside: ['src/pages/verify/'],
};

/** G-VIS's committed baselines. */
export const BASELINE_DIR = 'tests/e2e/visual.spec.ts-snapshots/';
const PLAN = 'docs/plan.md';

/**
 * The style files a cosmetic change may touch, each with the views it styles: a pattern over
 * page names as Playwright names their baselines (pageKey). A test proves each map complete
 * against the current imports and the committed baselines. posts.css: the home page, the posts
 * index and every post.
 */
export const STYLE_VIEWS: Record<string, string> = {
  'src/styles/posts.css': '^(?:index|posts|posts-.+)$',
};

/** Spacing only: nothing that can hide, cover, recolour or reorder content. No line height. */
const SPACING =
  /^(?:(?:margin|padding)(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?|gap|row-gap|column-gap|letter-spacing|word-spacing)$/;

/**
 * Custom properties a spacing value may use: a test proves every definition of each in src/ is a
 * non-negative length, so a value built from them can't turn negative (ADR-0116).
 */
export const TRUSTED_LENGTHS = ['--space'] as const;

/** How many values each spacing property takes; every other one takes one. */
const MOST_VALUES: Record<string, number> = { margin: 4, padding: 4, gap: 2 };

/** A length that can't be negative: zero, or a plain number of px, rem or em. */
const LENGTH = String.raw`(?:0|\d+(?:\.\d+)?(?:px|rem|em))`;
const TRUSTED = `(?:${TRUSTED_LENGTHS.map((n) => `var\\(${n}\\)`).join('|')})`;
/** One value: a length, a trusted length, or a trusted length scaled by a positive number. */
const TERM = new RegExp(
  String.raw`^(?:${LENGTH}|${TRUSTED}|calc\(\s*${TRUSTED}\s*[*/]\s*(\d+(?:\.\d+)?)\s*\))$`,
);

/** Whether a spacing value is one to four terms whose sign and size can be read off the line. */
function safeValue(property: string, value: string): boolean {
  const terms = value.trim().match(/calc\((?:[^()]|\([^()]*\))*\)|\S+/g) ?? [];
  if (terms.length === 0 || terms.length > (MOST_VALUES[property] ?? 1)) return false;
  return terms.every((term) => {
    const m = TERM.exec(term);
    return m !== null && (m[1] === undefined || Number(m[1]) > 0);
  });
}

export type ImpactClass = 'cosmetic' | 'behavior' | 'full';

export interface Deferral {
  gate: string;
  why: string;
  when: string;
}

export interface Decision {
  event: string;
  class: ImpactClass;
  /** Why the change has this class. */
  reasons: string[];
  /** Gates no job runs on this change, why, and where they run instead. */
  deferred: Deferral[];
  /** What runs narrower than usual. */
  notes: string[];
  /** The engines G-BDD runs in. */
  bddEngines: string[];
  /** The pattern of the views G-VIS compares; null for every view. */
  visualViews: string | null;
  /** Whether G-SELF's jobs run. */
  selftest: boolean;
  /** What G-RATCHET holds measured scores to. */
  scores: 'floors' | 'master';
}

/** One line of `git diff --raw`. */
export interface Change {
  status: string;
  path: string;
  /** The old path of a rename, or the source of a copy. */
  from?: string;
  oldMode: string;
  newMode: string;
}

/** The record of `git diff --raw -z` that starts at parts[i], and how many parts it takes. */
function rawRecord(parts: string[], i: number): { change: Change; size: number } {
  const [oldMode = '', newMode = '', , , code = ''] = String(parts[i]).slice(1).split(' ');
  const status = code.charAt(0);
  const twoPaths = status === 'R' || status === 'C';
  const change: Change = { status, path: parts[i + (twoPaths ? 2 : 1)] ?? '', oldMode, newMode };
  if (twoPaths) change.from = String(parts[i + 1]);
  return { change, size: twoPaths ? 3 : 2 };
}

/** Parses `git diff --raw -z`. */
export function parseRaw(output: string): Change[] {
  const parts = output.split('\0');
  const changes: Change[] = [];
  for (let i = 0; i + 1 < parts.length; ) {
    const { change, size } = rawRecord(parts, i);
    changes.push(change);
    i += size;
  }
  return changes;
}

/** A page's name as Playwright names its baselines: screenshotName's base, sanitized. */
export function pageKey(url: string): string {
  const path = url.replace(/^\/|\/$/g, '');
  const base = path === '' ? 'index' : path.replace(/[^a-zA-Z0-9.-]+/g, '_');
  // Playwright's sanitizeForFilePath: every run of ASCII but letters, digits and "-" becomes "-".
  return base.replace(/[^-0-9A-Za-z\u0080-\uffff]+/g, '-');
}

const BASELINE =
  /^(.+)-(?:light|dark)-\d+(?:-part\d+)?-e2e-(?:chromium|firefox|webkit)-linux\.png$/;

/** The page a G-VIS baseline belongs to; null for any other path. */
export function baselinePage(path: string): string | null {
  if (!path.startsWith(BASELINE_DIR)) return null;
  return BASELINE.exec(path.slice(BASELINE_DIR.length))?.[1] ?? null;
}

/** Whether a page belongs to a views pattern. */
export const viewMatches = (views: string, page: string) => new RegExp(views).test(page);

const isLight = (path: string) =>
  LIGHT_CODE.folders.some((f) => path.startsWith(f)) &&
  !LIGHT_CODE.strictInside.some((f) => path.startsWith(f));

/**
 * A changed line of CSS that only adjusts spacing, or a blank line or a one-line comment, in
 * printable ASCII. Anything else, or anything the rules can't read, is not spacing.
 */
function spacingOnly(line: string): boolean {
  if (!/^[+-][ -~]*$/.test(line)) return false;
  const text = line.slice(1).trim();
  if (text === '') return true;
  if (text.startsWith('/*') && text.endsWith('*/')) return !text.slice(2, -2).includes('*/');
  const decl = /^([a-z-]+)\s*:\s*([^;{}:!]+);$/.exec(text);
  if (!decl?.[1] || !decl[2] || !SPACING.test(decl[1])) return false;
  return safeValue(decl[1], decl[2]);
}

export interface Classified {
  class: ImpactClass;
  reasons: string[];
  views: string | null;
}

/** Why a change is not a plain modification of a file, or null when it is. */
function shapeProblem(c: Change): string | null {
  if (c.status !== 'M') return `${c.from ? `${c.from} -> ` : ''}${c.path}: status ${c.status}`;
  if (c.oldMode !== c.newMode) return `${c.path}: mode ${c.oldMode} -> ${c.newMode}`;
  return null;
}

/** Why a style change is not cosmetic, or null when it is. */
function styleProblem(path: string, cssLines: (path: string) => string[] | null): string | null {
  if (STYLE_VIEWS[path] === undefined) return `${path}: not a style file with proven views`;
  const changed = cssLines(path);
  if (changed === null) return `${path}: its diff could not be read as text`;
  if (changed.length === 0) return `${path}: no changed line could be read`;
  const bad = changed.find((l) => !spacingOnly(l));
  return bad === undefined ? null : `${path}: changes more than spacing (${bad.trim()})`;
}

/** One pattern for the views of several style files. */
export function unionOf(views: string[]): string | null {
  if (views.length < 2) return views[0] ?? null;
  return views.map((v) => `(?:${v})`).join('|');
}

/** The class of a whole diff. `cssLines` gives a file's changed lines, with their +/- marks. */
export function classify(
  changes: Change[],
  cssLines: (path: string) => string[] | null,
): Classified {
  if (changes.length === 0) return { class: 'full', reasons: ['the diff is empty'], views: null };
  const shapes = changes.flatMap((c) => shapeProblem(c) ?? []);
  if (shapes.length > 0) return { class: 'full', reasons: shapes, views: null };
  const paths = changes.map((c) => c.path);
  const other = paths.filter((p) => !(isLight(p) || p === PLAN || baselinePage(p) !== null));
  const light = paths.filter(isLight);
  if (other.length > 0 || light.length === 0) {
    const why = other.length > 0 ? other : ['no light-tier code changed'];
    return { class: 'full', reasons: why.map((p) => `${p}: needs every gate`), views: null };
  }
  const styles = light.map((p) => styleProblem(p, cssLines));
  const views = unionOf(light.flatMap((p) => STYLE_VIEWS[p] ?? []));
  const pages = paths.flatMap((p) => baselinePage(p) ?? []);
  const stray = views === null ? [] : pages.filter((p) => !viewMatches(views, p));
  const problems = [
    ...styles.flatMap((s) => s ?? []),
    ...stray.map((p) => `the baselines of ${p}: a view the changed styles don't reach`),
  ];
  if (problems.length > 0) return { class: 'behavior', reasons: problems, views: null };
  return { class: 'cosmetic', reasons: light.map((p) => `${p}: spacing only`), views };
}

const SELFTEST_LABEL = 'gate-change';
const SELF: Deferral = {
  gate: 'G-SELF',
  why: 'G-SELF runs nightly and on PRs labelled gate-change (OD-8)',
  when: 'in the nightly run',
};
const AFTER_MERGE = 'on the push to master after merge, and in the daily scheduled gauntlet run';

/** Every gate, every engine, every view, scores against master's. */
function everything(event: string, cls: ImpactClass, reasons: string[], selftest: boolean) {
  return {
    event,
    class: cls,
    reasons,
    deferred: selftest ? [] : [SELF],
    notes: [],
    bddEngines: [...ALL_ENGINES],
    visualViews: null,
    selftest,
    scores: 'master' as const,
  };
}

function cosmetic(event: string, c: Classified, selftest: boolean): Decision {
  const why = 'the change only adjusts spacing in style files, which no strict code reads';
  return {
    event,
    class: 'cosmetic',
    reasons: c.reasons,
    deferred: [
      { gate: 'G-MUT', why, when: `${AFTER_MERGE}; the full run nightly` },
      { gate: 'G-REPRO', why, when: AFTER_MERGE },
      ...(selftest ? [] : [SELF]),
    ],
    notes: [
      `G-BDD runs in chromium; firefox and webkit run ${AFTER_MERGE}`,
      `G-VIS compares the views matching ${c.views} in every engine, theme and width`,
      'G-RATCHET holds coverage to its floors; master pushes compare with master',
    ],
    bddEngines: ['chromium'],
    visualViews: c.views,
    selftest,
    scores: 'floors',
  };
}

interface PrEvent {
  labels: string[];
  headSha: string | null;
}

function readEvent(path: string | undefined): PrEvent | null {
  if (!path) return null;
  try {
    const pr = JSON.parse(readFileSync(path, 'utf8')).pull_request;
    if (!pr) return null;
    return {
      labels: (pr.labels ?? []).map((l: { name: string }) => l.name),
      headSha: pr.head?.sha ?? null,
    };
  } catch {
    return null;
  }
}

function git(root: string, args: string[]): string | null {
  try {
    return execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch {
    return null;
  }
}

/** What git printed, or nothing when it failed: an empty diff runs every gate. */
const gitText = (root: string, args: string[]) => git(root, args) ?? '';

/** The merge commit's diff against its base, or why it can't be trusted. */
function trustedDiff(
  root: string,
  headSha: string | null,
): { base: string; changes: Change[] } | string {
  const status = git(root, ['status', '--porcelain']);
  if (status === null) return 'git could not read the working tree';
  if (status.trim() !== '') return 'the working tree has uncommitted changes';
  const [, base, head, ...more] = gitText(root, ['rev-list', '--parents', '-n', '1', 'HEAD'])
    .trim()
    .split(' ');
  if (!base || !head || more.length > 0) return 'HEAD is not the merge commit of a pull request';
  if (head !== headSha) return "the merge commit's second parent is not the PR's head";
  const raw = gitText(root, ['diff', '--raw', '-z', '-M', '--no-abbrev', base, 'HEAD']);
  return { base, changes: parseRaw(raw) };
}

/** A style file's changed lines between `base` and HEAD, marks kept; null if git can't tell. */
export function cssLinesOf(root: string, base: string) {
  return (path: string): string[] | null => {
    const out = git(root, ['diff', '-U0', '--no-color', '--no-ext-diff', base, 'HEAD', '--', path]);
    if (out === null || /^Binary files /m.test(out)) return null;
    return out.split('\n').filter((l) => /^[+-]/.test(l) && !/^(?:\+\+\+|---)(?: |$)/.test(l));
  };
}

/** The decision for this checkout and its GitHub event. */
export function decide(root: string, env: NodeJS.ProcessEnv): Decision {
  const event = env.GITHUB_EVENT_NAME || 'local';
  if (event !== 'pull_request') {
    return everything(event, 'full', [`a ${event} run: every gate runs`], false);
  }
  const pr = readEvent(env.GITHUB_EVENT_PATH);
  const selftest = pr?.labels.includes(SELFTEST_LABEL) ?? false;
  const diff = pr ? trustedDiff(root, pr.headSha) : 'the event file holds no pull request';
  if (typeof diff === 'string') return everything(event, 'full', [diff], selftest);
  const c = classify(diff.changes, cssLinesOf(root, diff.base));
  if (c.class === 'cosmetic') return cosmetic(event, c, selftest);
  return everything(event, c.class, c.reasons, selftest);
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
 * ADR-0091): G-LH alone; G-BDD one job per engine; G-A11Y alone; G-VIS, G-NOJS and G-FIT together;
 * every other pr gate in rest, so a new gate lands there; and G-SELF's patches in seven jobs.
 * Jobs with `in_image` run in the CI image.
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
  { group: 'pages', in_image: true, select: '--only G-VIS,G-NOJS,G-FIT' },
  { group: 'rest', select: '--except G-LH,G-BDD,G-A11Y,G-VIS,G-NOJS,G-FIT,G-SELF' },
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
    selftest_only: 'G-VIS,G-NOJS,G-FIT',
  },
  {
    group: 'selftest-rest',
    select: '--only G-SELF',
    selftest_except: 'G-BDD,G-LH,G-A11Y,G-VIS,G-NOJS,G-FIT',
  },
];

/** `--except a,b` with the deferred gates added. */
function exceptAlso(select: string, gates: string[]): string {
  const listed = select.replace(/^--except /, '').split(',');
  return `--except ${[...listed, ...gates.filter((g) => !listed.includes(g))].join(',')}`;
}

/** The jobs to start for a decision: none for work it defers or leaves out. */
export function jobsFor(d: Decision): Job[] {
  const deferred = d.deferred.map((x) => x.gate);
  return JOBS.filter((j) => starts(j, d)).map((j) =>
    j.group === 'rest' ? { ...j, select: exceptAlso(j.select, deferred) } : j,
  );
}

/** Whether a decision needs a job: G-SELF's only when G-SELF runs, G-BDD's for its engines. */
function starts(j: Job, d: Decision): boolean {
  if (j.group.startsWith('selftest-')) return d.selftest;
  return j.bdd_engines === undefined || d.bddEngines.includes(j.bdd_engines);
}

/** A few lines for the log and the job summary. */
export function explain(d: Decision): string {
  const lines = [
    `impact: ${d.class} (${d.event}). ${d.reasons.join('; ')}.`,
    ...d.deferred.map((x) => `  deferred ${x.gate}: ${x.why}; runs ${x.when}.`),
    ...d.notes.map((n) => `  ${n}.`),
  ];
  return `${lines.join('\n')}\n`;
}

/** The plan job: prints the decision and writes it, with the job matrix, to $GITHUB_OUTPUT. */
export function plan(root: string, env: NodeJS.ProcessEnv, write: (text: string) => void): void {
  const d = decide(root, env);
  write(explain(d));
  const out = `decision=${JSON.stringify(d)}\nmatrix=${JSON.stringify(jobsFor(d))}\n`;
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, out);
  else write(out);
  if (env.GITHUB_STEP_SUMMARY)
    appendFileSync(env.GITHUB_STEP_SUMMARY, `## Impact\n\n\`\`\`\n${explain(d)}\`\`\`\n`);
}

// Not import.meta.main: Node versions without it would skip this and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  if (process.argv[2] !== 'plan' || process.argv.length !== 3) {
    process.stdout.write('usage: node gates/scripts/impact.ts plan\n');
    process.exitCode = 2;
  } else plan(process.cwd(), process.env, (t) => process.stdout.write(t));
}
