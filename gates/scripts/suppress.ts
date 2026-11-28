// G-SUPPRESS: no silent suppressions. Owner-controlled (whitepaper §2.4, §6.1; ADR-0005).
//
// A suppression comment tells a tool in the stack to skip a check: a type error, a lint rule,
// a line of coverage, a mutant, an HTML rule or a secret. Each one must cite an ADR on the same
// line, written ADR-NNNN and naming a file in docs/adr/. MARKERS below lists what each tool
// reads as a suppression; ADR-0005 explains the list.
//
// In JavaScript and TypeScript files only comments are read, found with the TypeScript parser,
// so a marker inside a string or a regular expression doesn't count. Every other file is read
// in full. Skipped: Markdown outside src/ (documentation, which quotes the markers), the owner's
// content and private notes, the self-test patches, and binary files.
//
//   node gates/scripts/suppress.ts     run by G-SUPPRESS from the repo root; writes $GATE_RESULT

import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { lineAt, lineStarts, repoFiles, scriptKindOf } from './source-files.ts';

const ADR_DIR = 'docs/adr';
/** An ADR reference: ADR- and four digits, in capitals, as whitepaper §2.4 writes it. */
const ADR_REF = /\bADR-(\d{4})\b/g;
const ADR_FILE = /^(\d{4})-.+\.md$/;

/** What each tool in the stack (whitepaper §4.1) reads as a suppression. Letter case is ignored. */
export const MARKERS: { tool: string; pattern: RegExp }[] = [
  { tool: 'TypeScript', pattern: /@ts-(?:ignore|expect-error|nocheck)/gi },
  { tool: 'Biome', pattern: /biome-ignore(?:-all|-start|-end)?/gi },
  { tool: 'Vitest coverage', pattern: /\b(?:v8|c8|istanbul)\s+ignore\b/gi },
  { tool: 'Stryker', pattern: /\bstryker\s+disable\b/gi },
  { tool: 'html-validate', pattern: /html-validate-disable(?:-block|-next)?/gi },
  { tool: 'gitleaks', pattern: /gitleaks:allow/gi },
];

export interface Suppression {
  file: string;
  /** 1-based line where the marker starts. */
  line: number;
  /** The marker as written, with runs of white space shown as one space. */
  marker: string;
  tool: string;
  /** Every ADR reference on the line. */
  adrs: string[];
  /** Whether one of those references names an ADR in docs/adr/. */
  allowed: boolean;
}

export interface SuppressResult {
  /** Empty when the gate passes. */
  problems: string[];
  /** Every suppression found, allowed or not, in file and line order. */
  suppressions: Suppression[];
  /** Files read. */
  files: number;
}

// ── Which files, and which parts of them ───────────────────────────────────────────────────

/** Files the gate doesn't read. */
function isSkipped(file: string): boolean {
  if (file.startsWith('.human/') || file.startsWith('gates/selftest/')) return true;
  if (file.startsWith('src/content/') && !file.startsWith('src/content/_mock/')) return true;
  if (file === 'ledger/genesis.txt') return true;
  return /\.md$/i.test(file) && !file.startsWith('src/');
}

/** A stretch of a file that is read, as its start position and its text. */
interface Region {
  start: number;
  text: string;
}

const isJsDoc = (node: ts.Node) =>
  node.kind >= ts.SyntaxKind.FirstJSDocNode && node.kind <= ts.SyntaxKind.LastJSDocNode;

/** Every comment in a JavaScript or TypeScript file. */
export function commentsIn(file: string, text: string, kind: ts.ScriptKind): Region[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  const ends = new Map<number, number>();
  const jsxTexts: ts.Node[] = [];
  const collect = (ranges: ts.CommentRange[] | undefined) => {
    for (const range of ranges ?? []) ends.set(range.pos, range.end);
  };
  // Every token's trivia is read: comments on a new line lead the next token, and comments
  // on the same line trail the previous one.
  const visit = (node: ts.Node): void => {
    if (ts.isJsxText(node)) jsxTexts.push(node);
    collect(ts.getLeadingCommentRanges(text, node.getFullStart()));
    collect(ts.getTrailingCommentRanges(text, node.getEnd()));
    for (const child of node.getChildren(source)) if (!isJsDoc(child)) visit(child);
  };
  visit(source);
  // Text between JSX tags is shown on the page, not a comment, though it may look like one.
  const inJsxText = (start: number) => jsxTexts.some((t) => start >= t.pos && start < t.end);
  return [...ends]
    .filter(([start]) => !inJsxText(start))
    .map(([start, end]) => ({ start, text: text.slice(start, end) }));
}

// ── Finding suppressions ───────────────────────────────────────────────────────────────────

/** The ADR numbers that have a file in docs/adr/. */
function knownAdrs(root: string): Set<string> {
  const dir = join(root, ADR_DIR);
  if (!existsSync(dir)) return new Set();
  const numbers = readdirSync(dir).map((name) => ADR_FILE.exec(name)?.[1]);
  return new Set(numbers.filter((n) => n !== undefined));
}

interface Found {
  position: number;
  marker: string;
  tool: string;
}

function markersIn(region: Region): Found[] {
  return MARKERS.flatMap(({ tool, pattern }) =>
    [...region.text.matchAll(pattern)].map((m) => ({
      position: region.start + m.index,
      marker: m[0].replace(/\s+/g, ' '),
      tool,
    })),
  );
}

function suppressionsIn(file: string, text: string, regions: Region[], known: Set<string>) {
  const starts = lineStarts(text);
  const found = new Map<number, Found>();
  for (const marker of regions.flatMap(markersIn)) found.set(marker.position, marker);
  return [...found.values()]
    .sort((a, b) => a.position - b.position)
    .map(({ position, marker, tool }): Suppression => {
      const line = lineAt(starts, position);
      const lineText = text.slice(starts[line - 1], starts[line] ?? text.length);
      const adrs = [...lineText.matchAll(ADR_REF)].map((m) => m[0]);
      const allowed = adrs.some((adr) => known.has(adr.slice('ADR-'.length)));
      return { file, line, marker, tool, adrs, allowed };
    });
}

function problemOf(s: Suppression): string {
  const at = `${s.file}:${s.line}: ${s.marker} (${s.tool})`;
  if (s.adrs.length === 0) {
    return `${at} has no ADR reference on its line. Cite the ADR that allows it there, as ADR-NNNN (whitepaper §2.4).`;
  }
  return `${at} cites ${s.adrs.join(', ')}, but ${ADR_DIR}/ has no such ADR.`;
}

/** Runs G-SUPPRESS's checks on the repository at root. */
export function checkSuppress(root: string): SuppressResult {
  const known = knownAdrs(root);
  const suppressions: Suppression[] = [];
  let files = 0;
  for (const file of repoFiles(root)) {
    if (isSkipped(file)) continue;
    const bytes = readFileSync(join(root, file));
    if (bytes.subarray(0, 8000).includes(0)) continue; // Binary, as git judges it.
    files++;
    const text = bytes.toString('utf8');
    const kind = scriptKindOf(file);
    const regions = kind === undefined ? [{ start: 0, text }] : commentsIn(file, text, kind);
    suppressions.push(...suppressionsIn(file, text, regions, known));
  }
  const problems = suppressions.filter((s) => !s.allowed).map(problemOf);
  return { problems, suppressions, files };
}

// ── The gate ───────────────────────────────────────────────────────────────────────────────

function gateValue(result: SuppressResult): string {
  const total = result.suppressions.length;
  if (total === 0) return 'no suppressions';
  const without = result.problems.length;
  const noun = total === 1 ? 'suppression' : 'suppressions';
  return `${total} ${noun}, ${without === 0 ? 'all with an ADR' : `${without} without an ADR`}`;
}

function report(result: SuppressResult, value: string): string {
  const lines = [`suppress: read ${result.files} files: ${value}.`];
  const allowed = result.suppressions.filter((s) => s.allowed);
  if (allowed.length > 0) {
    lines.push('Suppressions allowed by an ADR:');
    lines.push(
      ...allowed.map((s) => `  ${s.file}:${s.line} ${s.marker} (${s.tool}), ${s.adrs.join(', ')}`),
    );
  }
  if (result.problems.length === 0) {
    lines.push('suppress: PASS. Every suppression cites an ADR on its line.');
  } else {
    lines.push(`suppress: FAIL. ${result.problems.length} problem(s):`);
    lines.push(...result.problems.map((p) => `  - ${p}`));
  }
  return `${lines.join('\n')}\n`;
}

function main(): number {
  const result = checkSuppress(process.cwd());
  const value = gateValue(result);
  process.stdout.write(report(result, value));
  const resultFile = process.env.GATE_RESULT;
  if (resultFile) {
    const gateResult = {
      value,
      metrics: {
        suppressions: result.suppressions.length,
        withoutAdr: result.problems.length,
        files: result.files,
      },
      suppressions: result.suppressions,
      problems: result.problems,
    };
    writeFileSync(resultFile, `${JSON.stringify(gateResult, null, 2)}\n`);
  }
  return result.problems.length === 0 ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip main() and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = main();
}
