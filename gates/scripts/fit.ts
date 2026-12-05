// G-FIT: content fits its layout. Owner-controlled (whitepaper §6.1; ADR-0066).
//
//   node gates/scripts/fit.ts      run from the repo root; writes $GATE_RESULT
//
// On every page of the real dist/, at 375 and 1280 px, in Chromium, Firefox and WebKit, the page
// never scrolls sideways, and no text spills out of its box. gates/e2e/fit.spec.ts measures each
// page and attaches what it found; this script judges those results, not the spec's settings
// (ADR-0008 §5). It needs no baselines and no copy, so the owner's words can change freely: only
// words that no longer fit fail it. The exact rule is in ADR-0066 and the spec.

import { realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  type BrowserIo,
  type CaseResult,
  caseResults,
  NOT_FOUND_ADDRESS,
  runProblems,
  runSpec,
  WIDTHS,
} from './browser-gate.ts';
import { ENGINES, runCli } from './playwright-gate.ts';
import { pageRoutes } from './routes.ts';

export const FIT_SPEC = 'gates/e2e/fit.spec.ts';
export const FIT_CONFIG = 'gates/e2e/playwright.config.ts';
export const ATTACHMENT = 'fit-results';

export interface FitCase {
  title: string;
  address: string;
  width: number;
}

/** What the spec measured on one page. */
export interface Measurement {
  /** The document's width and the window's, without its scrollbar. */
  scrollWidth: number;
  clientWidth: number;
  /** How many pieces of visible text were checked. */
  texts: number;
  /** Text outside a box it belongs to: the text's start, the box, and by how many px. */
  spills: { text: string; box: string; by: number }[];
}

/** Every page in dist/ at each width. */
export function fitCases(dist: string): FitCase[] {
  return pageRoutes(dist).flatMap((route) =>
    WIDTHS.map((width) => ({
      title: `${route.url} ${width}px`,
      address: route.kind === 'not-found' ? NOT_FOUND_ADDRESS : route.url,
      width,
    })),
  );
}

function read(result: CaseResult): Measurement | string {
  const attachment = result.attachments.find((a) => a.name === ATTACHMENT);
  if (!attachment) return 'no fit results were attached.';
  try {
    const m = JSON.parse(Buffer.from(attachment.body ?? '', 'base64').toString('utf8'));
    if (typeof m.texts === 'number' && Array.isArray(m.spills)) return m as Measurement;
  } catch {
    // Not JSON: reported below.
  }
  return 'the fit results are not readable.';
}

function problemsOf(result: CaseResult): string[] {
  const at = `${result.project}: "${result.title}"`;
  const m = read(result);
  if (typeof m === 'string') return [`${at}: ${m}`];
  const problems: string[] = [];
  if (m.texts === 0) problems.push(`${at}: no text was measured.`);
  if (m.scrollWidth > m.clientWidth) {
    problems.push(
      `${at}: the page is ${m.scrollWidth} px wide in a ${m.clientWidth} px window, so it scrolls sideways.`,
    );
  }
  for (const s of m.spills)
    problems.push(`${at}: text "${s.text}" spills ${s.by} px out of ${s.box}.`);
  return problems;
}

/** Every overflow, and every test that measured nothing, across the results. */
export function fitProblems(results: CaseResult[]): string[] {
  return results.flatMap(problemsOf);
}

type Outcome = { value: string; problems: string[]; metrics: object };

function check(io: FitIo): Outcome {
  const cases = fitCases(join(io.root, 'dist'));
  const pages = cases.length / WIDTHS.length;
  const where = `on ${pages} page(s), 375 and 1280 px, in ${ENGINES.join(', ')}`;
  const extra = [`--config=${FIT_CONFIG}`];
  const { status, report } = runSpec(io, 'fit', FIT_SPEC, extra);
  if (!report) {
    const problems = [`Playwright wrote no JSON report (exit code ${status}).`];
    return { value: `nothing was measured ${where}`, problems, metrics: {} };
  }
  const overflows = fitProblems(caseResults(report));
  const titles = cases.map((c) => c.title);
  const problems = [...overflows, ...runProblems(status, report, titles)];
  const metrics = { pages, checks: cases.length * ENGINES.length, overflows: overflows.length };
  return { value: `${overflows.length} overflow(s) ${where}`, problems, metrics };
}

export type FitIo = Pick<BrowserIo, 'root' | 'run' | 'resultFile' | 'write'>;

/** Runs G-FIT. Returns the exit code: 0 pass, 1 fail. */
export function fitGate(io: FitIo): number {
  let outcome: Outcome;
  try {
    outcome = check(io);
  } catch (err) {
    outcome = { value: 'could not run', problems: [(err as Error).message], metrics: {} };
  }
  const { value, problems } = outcome;
  const lines = [`\nfit: ${problems.length === 0 ? 'PASS' : 'FAIL'}. ${value}.`];
  io.write(`${[...lines, ...problems.map((p) => `  - ${p}`)].join('\n')}\n`);
  if (io.resultFile) writeFileSync(io.resultFile, JSON.stringify(outcome, null, 2));
  return problems.length === 0 ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = fitGate({
    root: process.cwd(),
    resultFile: process.env.GATE_RESULT,
    write: (text) => process.stdout.write(text),
    run: runCli,
  });
}
