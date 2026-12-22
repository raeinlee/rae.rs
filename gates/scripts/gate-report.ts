// The gate report (whitepaper §6.5; S0.7; ADR-0018). Owner-controlled (§2.4).
//
//   node gates/scripts/gate-report.ts [reports-dir] [base-reports-dir]   prints the Markdown
//
// Renders a gauntlet run's reports (reports/gauntlet.json and reports/gates/<id>.json) as the
// one Markdown comment the owner reads instead of code: the overall result and gate count; each
// gate's value and how its measurements changed against master's latest successful run; skipped
// gates with the reason; the surviving mutants; traceability; visual diffs; the preview link.
// gates/scripts/gate-comment.ts posts it on the PR. The reports come from the PR's run, so every
// string in them is shown as text, never as Markdown or HTML structure.

import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** First line of every gate report comment; gate-comment.ts finds its comment by it. */
export const MARKER = '<!-- gauntlet-gate-report -->';

const TOP_MUTANTS = 10;
const MAX_CHANGES = 4;
const MAX_CELL = 200;

export type Status = 'pass' | 'fail' | 'skip';

export interface GateSummary {
  id: string;
  title: string;
  blocking: boolean;
  status: Status;
  reason: string | null;
}

export interface RunSummary {
  gates: GateSummary[];
  /** The impact decision the merge held the run to (impact.ts, ADR-0116); absent before it. */
  impact?: { class: string; reasons: string[]; notes: string[] };
}

interface Survivor {
  file: string;
  line: number;
  mutator: string;
  replacement: string;
  status: string;
}

/** What a gate wrote to $GATE_RESULT: the parts the report reads. */
export interface GateResult {
  value?: string;
  metrics?: Record<string, unknown>;
  problems?: string[];
  survivors?: Survivor[];
  snapshots?: { changed?: string[] };
}

/** One gauntlet run's reports. A run that wrote no reports/gauntlet.json has a null summary. */
export interface RunReports {
  summary: RunSummary | null;
  results: Record<string, GateResult | null>;
}

export type Preview =
  | { kind: 'url'; url: string }
  | { kind: 'pending' }
  | { kind: 'missing'; detail: string }
  | { kind: 'not-configured' };

export interface RenderInput {
  head: RunReports;
  /** Master's latest successful run, or null when there is none to compare with. */
  base: RunReports | null;
  preview: Preview;
  runUrl: string | null;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/** Reads a reports directory as the gauntlet wrote it. Unreadable files count as missing. */
export function loadRun(dir: string): RunReports {
  const summary = readJson(join(dir, 'gauntlet.json'));
  if (!isObject(summary) || !Array.isArray(summary.gates)) return { summary: null, results: {} };
  const run = summary as unknown as RunSummary;
  const results: RunReports['results'] = {};
  for (const { id } of run.gates) {
    const file = join(dir, 'gates', `${id}.json`);
    const report = existsSync(file) ? readJson(file) : null;
    results[id] = isObject(report) && isObject(report.result) ? report.result : null;
  }
  return { summary: run, results };
}

/** Report text as one line of Markdown text: no line breaks or HTML, and not too long. */
export function text(value: string): string {
  const flat = value.replace(/\s+/g, ' ').trim().replaceAll('<', '&lt;');
  return flat.length > MAX_CELL ? `${flat.slice(0, MAX_CELL - 1)}…` : flat;
}

/** Report text as one table cell: also no pipes. */
export const cell = (value: string) => text(value).replaceAll('|', '\\|');

/** Report text as inline code, which shows everything literally except backticks. */
const code = (value: string) => `\`${value.replace(/\s+/g, ' ').replaceAll('`', "'")}\``;

const name = (g: GateSummary) => `${g.id} ${g.title}`;

function header(run: RunSummary): string {
  const { gates } = run;
  const passed = gates.filter((g) => g.status === 'pass').length;
  const skipped = gates.filter((g) => g.status === 'skip').length;
  const note = skipped > 0 ? `, ${skipped} skipped` : '';
  // Worked out from the gates, as the runner does: FAIL when a blocking gate failed.
  const failed = gates.some((g) => g.blocking && g.status === 'fail');
  return `## Gauntlet: ${failed ? 'FAIL' : 'PASS'} (${passed}/${gates.length} passed${note})`;
}

function verdict(g: GateSummary): string {
  if (g.status === 'skip') return 'skipped';
  if (g.status === 'pass') return 'pass';
  return g.blocking ? '**FAIL**' : 'fail (non-blocking)';
}

/** The change's class and what ran narrower than usual; deferred gates are listed as skipped. */
function impactLine(run: RunSummary): string[] {
  const impact = run.impact;
  if (!impact) return [];
  const notes = impact.notes.map((n) => ` ${n}.`).join('');
  return [`**Impact:** ${text(`${impact.class} (${impact.reasons.join('; ')}).${notes}`)}`];
}

/** The failed and skipped gates, each with its reason, above the table. */
function callouts(run: RunSummary): string[] {
  const line = (label: string, gates: GateSummary[]) =>
    gates.length === 0
      ? []
      : [
          `**${label}:** ${gates.map((g) => text(`${name(g)}: ${g.reason ?? 'no reason given'}`)).join('; ')}`,
        ];
  return [
    ...line(
      'Failed',
      run.gates.filter((g) => g.status === 'fail'),
    ),
    ...line(
      'Skipped',
      run.gates.filter((g) => g.status === 'skip'),
    ),
  ];
}

function numbers(result: GateResult | null | undefined): Record<string, number> {
  const metrics = result?.metrics ?? {};
  return Object.fromEntries(
    Object.entries(metrics).filter((e): e is [string, number] => typeof e[1] === 'number'),
  );
}

const signed = (n: number) => {
  const rounded = Math.round(n * 100) / 100;
  return rounded > 0 ? `+${rounded}` : String(rounded);
};

/** How a gate's numeric measurements changed against master's. */
function change(id: string, head: GateResult | null | undefined, base: RunReports | null): string {
  if (base === null) return 'no master run';
  const now = numbers(head);
  if (Object.keys(now).length === 0) return '—';
  const was = base.results[id];
  if (was === null || was === undefined) return 'new';
  const before = numbers(was);
  const changes = Object.entries(now).flatMap(([k, v]) => {
    const old = before[k];
    return old === undefined || Math.round((v - old) * 100) === 0
      ? []
      : [`${k} ${signed(v - old)}`];
  });
  if (changes.length === 0) return '±0';
  const more = changes.length - MAX_CHANGES;
  return [...changes.slice(0, MAX_CHANGES), ...(more > 0 ? [`${more} more`] : [])].join(', ');
}

function table(input: RenderInput, run: RunSummary): string[] {
  const rows = run.gates.map((g) => {
    const result = input.head.results[g.id];
    // A skipped gate's value is why; a failed gate with no result shows why it failed.
    const why = g.status === 'pass' ? '' : (g.reason ?? '');
    const value = g.status === 'skip' ? why : (result?.value ?? why);
    const delta = change(g.id, result, input.base);
    return `| ${name(g)} | ${verdict(g)} | ${cell(value) || '—'} | ${cell(delta)} |`;
  });
  return ['| Gate | Result | Value | vs master |', '|---|---|---|---|', ...rows];
}

function mutants(results: RunReports['results']): string[] {
  const survivors = results['G-MUT']?.survivors;
  const label = `**Surviving mutants (top ${TOP_MUTANTS}):**`;
  if (survivors === undefined) return [`${label} not measured`];
  if (survivors.length === 0) return [`${label} none`];
  const more = survivors.length - TOP_MUTANTS;
  return [
    label,
    ...survivors
      .slice(0, TOP_MUTANTS)
      .map(
        (s) =>
          `- ${code(`${s.file}:${s.line}`)} ${text(s.mutator)}: ${code(s.replacement)} (${text(s.status)})`,
      ),
    ...(more > 0 ? [`- …and ${more} more in the run artifact.`] : []),
  ];
}

function traceability(results: RunReports['results']): string {
  const { covered, total } = numbers(results['G-TRACE']);
  if (covered === undefined || total === undefined) return '**Traceability:** not measured';
  return `**Traceability:** ${covered}/${total} requirements covered`;
}

function visualDiffs(run: RunSummary, results: RunReports['results']): string[] {
  const gate = run.gates.find((g) => g.id === 'G-VIS');
  const result = results['G-VIS'];
  if (gate?.status === 'skip')
    return [`**Visual diffs:** not checked (${text(gate.reason ?? '')})`];
  if (!gate || !result) return ['**Visual diffs:** not checked'];
  const lines = [
    ...(result.problems ?? []).map((p) => `- ${text(p)}`),
    ...(result.snapshots?.changed ?? []).map((f) => `- baseline changed: ${code(f)}`),
  ];
  if (lines.length === 0) return ['**Visual diffs:** none'];
  return [
    '**Visual diffs:**',
    ...lines,
    "The diff images are in the run's `gauntlet-reports` artifact.",
  ];
}

function previewLine(preview: Preview): string {
  switch (preview.kind) {
    case 'url':
      return `**Preview:** ${preview.url}`;
    case 'pending':
      return '**Preview:** building';
    case 'missing':
      return `**Preview:** no link found (${text(preview.detail)})`;
    default:
      return '**Preview:** not configured';
  }
}

const runLine = (url: string | null) => `Run: ${url ?? 'unknown'}`;

/** The whole comment, as Markdown. Sections are separated by blank lines. */
export function renderReport(input: RenderInput): string {
  const run = input.head.summary;
  if (run === null) {
    const why = 'The run wrote no `reports/gauntlet.json`, so no gate result is known.';
    return [
      MARKER,
      '## Gauntlet: did not finish',
      why,
      previewLine(input.preview),
      runLine(input.runUrl),
    ]
      .join('\n\n')
      .concat('\n');
  }
  const compare =
    input.base === null ? ['vs master: no successful gauntlet run on master to compare with.'] : [];
  const sections = [
    [MARKER, header(run)].join('\n'),
    ...impactLine(run),
    ...callouts(run),
    table(input, run).join('\n'),
    ...compare,
    mutants(input.head.results).join('\n'),
    traceability(input.head.results),
    visualDiffs(run, input.head.results).join('\n'),
    previewLine(input.preview),
    runLine(input.runUrl),
  ];
  return `${sections.join('\n\n')}\n`;
}

// Not import.meta.main: Node versions without it would skip this and exit 0 silently.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  const [headDir = 'reports', baseDir] = process.argv.slice(2);
  const base = baseDir === undefined ? null : loadRun(baseDir);
  const markdown = renderReport({
    head: loadRun(headDir),
    base,
    preview: { kind: 'not-configured' },
    runUrl: null,
  });
  process.stdout.write(markdown);
}
