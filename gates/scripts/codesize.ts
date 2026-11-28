// G-CODESIZE: code size. Owner-controlled (whitepaper §2.4, §6.1; ADR-0005).
//
// In src/lib/**, every file is at most codesize.fileLines lines long and every function at most
// codesize.functionLines lines (gates/thresholds.json). Functions are found with the TypeScript
// parser, however they are written: declarations, expressions, arrows, methods, accessors,
// constructors and class static blocks. A function's length runs from its first line to its
// last, so nested functions count toward their parent too. src/lib/ holds JavaScript, TypeScript
// and JSON only: any other file there fails, because its functions can't be measured.
//
//   node gates/scripts/codesize.ts     run by G-CODESIZE from the repo root; writes $GATE_RESULT

import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { countLines, repoFiles, scriptKindOf } from './source-files.ts';
import {
  type Limit,
  limit,
  meets,
  readThresholds,
  THRESHOLDS_FILE,
  ThresholdsError,
} from './thresholds.ts';

export const LIB_DIR = 'src/lib';
const FILE_LIMIT = 'codesize.fileLines';
const FUNCTION_LIMIT = 'codesize.functionLines';

/** Files that hold no functions, so only their length is measured. */
const DATA_EXTENSIONS = ['.json'];

/** Nodes that are functions when they have a body. Signatures and overloads have none. */
const FUNCTION_KINDS = new Set([
  ts.SyntaxKind.FunctionDeclaration,
  ts.SyntaxKind.FunctionExpression,
  ts.SyntaxKind.ArrowFunction,
  ts.SyntaxKind.MethodDeclaration,
  ts.SyntaxKind.Constructor,
  ts.SyntaxKind.GetAccessor,
  ts.SyntaxKind.SetAccessor,
  ts.SyntaxKind.ClassStaticBlockDeclaration,
]);

export interface MeasuredFile {
  file: string;
  lines: number;
}

export interface MeasuredFunction {
  file: string;
  /** 1-based line where the function starts. */
  line: number;
  name: string;
  lines: number;
}

export interface CodesizeResult {
  /** Empty when the gate passes. */
  problems: string[];
  /** Over a limit marked blocking: false, which only warns. */
  warnings: string[];
  /** Files measured in src/lib/. */
  files: number;
  /** Functions measured in them. */
  functions: number;
  largestFile: MeasuredFile | null;
  longestFunction: MeasuredFunction | null;
  limits: { fileLines: number; functionLines: number } | null;
}

// ── Measuring ──────────────────────────────────────────────────────────────────────────────

function nameOf(node: ts.Node, source: ts.SourceFile): string {
  if (ts.isConstructorDeclaration(node)) return 'constructor';
  if (ts.isClassStaticBlockDeclaration(node)) return 'static block';
  const own = (node as { name?: ts.Node }).name;
  if (own) return own.getText(source);
  // An unnamed function takes the name of what holds it: const f = () => {}, { f: () => {} }.
  const parent = node.parent;
  if (
    ts.isVariableDeclaration(parent) ||
    ts.isPropertyAssignment(parent) ||
    ts.isPropertyDeclaration(parent)
  ) {
    return parent.name.getText(source);
  }
  return ts.isArrowFunction(node) ? '(arrow function)' : '(anonymous function)';
}

function isFunction(node: ts.Node): boolean {
  return FUNCTION_KINDS.has(node.kind) && (node as { body?: ts.Node }).body !== undefined;
}

/** Every function in a JavaScript or TypeScript file, with the lines it spans. */
export function functionsIn(file: string, text: string, kind: ts.ScriptKind): MeasuredFunction[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  const found: MeasuredFunction[] = [];
  const visit = (node: ts.Node): void => {
    if (isFunction(node)) {
      const first = source.getLineAndCharacterOfPosition(node.getStart(source)).line;
      const last = source.getLineAndCharacterOfPosition(node.getEnd()).line;
      found.push({ file, line: first + 1, name: nameOf(node, source), lines: last - first + 1 });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

interface Measured {
  files: MeasuredFile[];
  functions: MeasuredFunction[];
  unmeasurable: string[];
}

function measure(root: string): Measured {
  const measured: Measured = { files: [], functions: [], unmeasurable: [] };
  for (const file of repoFiles(root, [LIB_DIR])) {
    const kind = scriptKindOf(file);
    if (kind === undefined && !DATA_EXTENSIONS.includes(extname(file).toLowerCase())) {
      measured.unmeasurable.push(file);
      continue;
    }
    const text = readFileSync(join(root, file), 'utf8');
    measured.files.push({ file, lines: countLines(text) });
    if (kind !== undefined) measured.functions.push(...functionsIn(file, text, kind));
  }
  return measured;
}

// ── Judging ────────────────────────────────────────────────────────────────────────────────

function readLimits(root: string): { fileLimit: Limit; functionLimit: Limit } {
  const thresholds = readThresholds(root);
  const problems: string[] = [];
  const read = (id: string) => {
    try {
      return limit(thresholds, id);
    } catch (err) {
      if (!(err instanceof ThresholdsError)) throw err;
      problems.push(...err.problems);
      return undefined;
    }
  };
  const fileLimit = read(FILE_LIMIT);
  const functionLimit = read(FUNCTION_LIMIT);
  if (!fileLimit || !functionLimit) throw new ThresholdsError(problems);
  return { fileLimit, functionLimit };
}

const longest = <T extends { lines: number }>(items: T[]): T | null =>
  items.reduce<T | null>(
    (best, item) => (best === null || item.lines > best.lines ? item : best),
    null,
  );

function emptyResult(problems: string[]): CodesizeResult {
  const none = { warnings: [], files: 0, functions: 0, largestFile: null, longestFunction: null };
  return { problems, ...none, limits: null };
}

/** Runs G-CODESIZE's checks on the repository at root. */
export function checkCodesize(root: string): CodesizeResult {
  let limits: { fileLimit: Limit; functionLimit: Limit };
  try {
    limits = readLimits(root);
  } catch (err) {
    if (!(err instanceof ThresholdsError)) throw err;
    return emptyResult(err.problems.map((p) => `${THRESHOLDS_FILE}: ${p}`));
  }
  const { fileLimit, functionLimit } = limits;
  const { files, functions, unmeasurable } = measure(root);
  const problems = unmeasurable.map(
    (file) =>
      `${file}: ${LIB_DIR}/ holds JavaScript, TypeScript and JSON only. G-CODESIZE can't measure the functions in this file, so it doesn't accept it (ADR-0005).`,
  );
  const warnings: string[] = [];
  const judge = (over: Limit, id: string, at: string, lines: number) => {
    if (meets(over, lines)) return;
    const message = `${at}: ${lines} lines, over the limit of ${over.value} (${id} in ${THRESHOLDS_FILE}).`;
    (over.blocking === false ? warnings : problems).push(message);
  };
  for (const f of files) judge(fileLimit, FILE_LIMIT, f.file, f.lines);
  for (const f of functions)
    judge(functionLimit, FUNCTION_LIMIT, `${f.file}:${f.line} ${f.name}`, f.lines);
  return {
    problems,
    warnings,
    files: files.length,
    functions: functions.length,
    largestFile: longest(files),
    longestFunction: longest(functions),
    limits: { fileLines: fileLimit.value, functionLines: functionLimit.value },
  };
}

// ── The gate ───────────────────────────────────────────────────────────────────────────────

function gateValue(result: CodesizeResult): string {
  if (result.limits === null) return `no limits: ${THRESHOLDS_FILE} can't be read`;
  if (result.files === 0) return `no files in ${LIB_DIR}/`;
  const file = result.largestFile?.lines ?? 0;
  const fn = result.longestFunction?.lines ?? 0;
  return `largest file ${file}/${result.limits.fileLines} lines, longest function ${fn}/${result.limits.functionLines} lines`;
}

function report(result: CodesizeResult, value: string): string {
  const lines = [
    `codesize: ${result.files} files and ${result.functions} functions in ${LIB_DIR}/.`,
  ];
  const { largestFile: file, longestFunction: fn, limits } = result;
  if (file && limits)
    lines.push(`  Largest file: ${file.file}, ${file.lines} lines (limit ${limits.fileLines}).`);
  if (fn && limits) {
    lines.push(
      `  Longest function: ${fn.file}:${fn.line} ${fn.name}, ${fn.lines} lines (limit ${limits.functionLines}).`,
    );
  }
  if (result.warnings.length > 0) {
    lines.push(`codesize: ${result.warnings.length} warning(s), from limits that only warn:`);
    lines.push(...result.warnings.map((w) => `  - ${w}`));
  }
  if (result.problems.length === 0) {
    lines.push(`codesize: PASS (${value}).`);
  } else {
    lines.push(`codesize: FAIL. ${result.problems.length} problem(s):`);
    lines.push(...result.problems.map((p) => `  - ${p}`));
  }
  return `${lines.join('\n')}\n`;
}

function main(): number {
  const result = checkCodesize(process.cwd());
  const value = gateValue(result);
  process.stdout.write(report(result, value));
  const resultFile = process.env.GATE_RESULT;
  if (resultFile) {
    const gateResult = {
      value,
      metrics: {
        files: result.files,
        functions: result.functions,
        largestFileLines: result.largestFile?.lines ?? 0,
        longestFunctionLines: result.longestFunction?.lines ?? 0,
      },
      limits: result.limits,
      largestFile: result.largestFile,
      longestFunction: result.longestFunction,
      warnings: result.warnings,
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
