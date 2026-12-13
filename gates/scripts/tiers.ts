// The two tiers of rigor: strict code imports no light code. Run by G-LINT. Owner-controlled
// (whitepaper §2.4, §6.1; ADR-0099, ADR-0101).
//
// The light tier is presentation code, in the folders LIGHT_FOLDERS names, except those
// STRICT_INSIDE_LIGHT takes back. Every other code folder in SOURCE_ROOTS is strict, so code put
// in an unnamed folder meets the strict rules. A strict file fails if it imports, re-exports,
// dynamically imports or requires a file in a light folder; `import type` and side-effect imports
// count too. In .astro files the frontmatter and every <script> are read. Package imports, tests
// and gate scripts are not tier code and are not read.
//
//   node gates/scripts/tiers.ts     run by G-LINT from the repo root

import { readFileSync, realpathSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { lineAt, lineStarts, repoFiles, scriptKindOf } from './source-files.ts';

/** The light tier's folders (whitepaper §6.1). This is the one place that names them. */
export const LIGHT_FOLDERS = [
  'src/components/',
  'src/layouts/',
  'src/islands/',
  'src/styles/',
  'src/pages/',
];

/** Folders inside a light folder that are strict: `/verify/`'s page (whitepaper §6.1). */
export const STRICT_INSIDE_LIGHT = ['src/pages/verify/'];

/** The folders that hold tier code. Tests and gates are checked by their own gates. */
export const SOURCE_ROOTS = ['src', 'scripts', 'signer', 'ops', 'tools'];

export type Tier = 'light' | 'strict';

/** The tier of a repo-relative path. */
export function tierOf(file: string): Tier {
  const under = (folders: string[]) => folders.some((folder) => file.startsWith(folder));
  return under(LIGHT_FOLDERS) && !under(STRICT_INSIDE_LIGHT) ? 'light' : 'strict';
}

export interface TiersResult {
  /** Empty when the check passes. */
  problems: string[];
  /** Strict code files read. */
  strictFiles: number;
}

interface Import {
  specifier: string;
  /** Offset in the file's text. */
  position: number;
}

/** The code blocks of a file, each with its offset in the file: all of it, or an .astro file's parts. */
function codeBlocks(file: string, text: string): { code: string; offset: number }[] {
  if (extname(file) !== '.astro') return [{ code: text, offset: 0 }];
  // Each match is cut to the code between its opening and closing lines or tags.
  const block = (start: number, end: number) => ({ code: text.slice(start, end), offset: start });
  const blocks: { code: string; offset: number }[] = [];
  const front = /^---\r?\n[\s\S]*?\n---/.exec(text);
  if (front) blocks.push(block(front[0].indexOf('\n') + 1, front[0].length - '---'.length));
  for (const script of text.matchAll(/<script\b[^>]*>[\s\S]*?<\/script>/g)) {
    const start = script.index + script[0].indexOf('>') + 1;
    blocks.push(block(start, script.index + script[0].length - '</script>'.length));
  }
  return blocks;
}

/** The string literal a node holds, if it is one. */
function literal(node: ts.Node | undefined): ts.StringLiteralLike | undefined {
  return node !== undefined && ts.isStringLiteralLike(node) ? node : undefined;
}

/** The module a node names: an import, a re-export, `import()` or `require()`. */
function specifierOf(node: ts.Node): ts.StringLiteralLike | undefined {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
    return literal(node.moduleSpecifier);
  }
  if (!ts.isCallExpression(node)) return undefined;
  const callee = node.expression;
  const dynamic = callee.kind === ts.SyntaxKind.ImportKeyword;
  const required = ts.isIdentifier(callee) && callee.text === 'require';
  return dynamic || required ? literal(node.arguments[0]) : undefined;
}

/** Every module a block of code imports. */
function importsIn(code: string, offset: number): Import[] {
  const source = ts.createSourceFile('x.ts', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const found: Import[] = [];
  const visit = (node: ts.Node): void => {
    const specifier = specifierOf(node);
    if (specifier) {
      found.push({ specifier: specifier.text, position: offset + specifier.getStart(source) });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** The repo-relative file an import names, or undefined for a package. */
function resolve(file: string, specifier: string): string | undefined {
  if (specifier.startsWith('/')) return normalize(specifier.slice(1));
  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    return normalize(join(dirname(file), specifier));
  }
  return undefined;
}

const isCode = (file: string) => scriptKindOf(file) !== undefined || extname(file) === '.astro';

/** What is wrong with one strict file: each import of light-tier code. */
function problemsIn(file: string, text: string): string[] {
  const starts = lineStarts(text);
  const imports = codeBlocks(file, text).flatMap(({ code, offset }) => importsIn(code, offset));
  return imports.flatMap(({ specifier, position }) => {
    const target = resolve(file, specifier);
    if (target === undefined || tierOf(target) !== 'light') return [];
    return [
      `${file}:${lineAt(starts, position)} imports ${target}, which is light-tier code. Strict code must not depend on light code (whitepaper §6.1, ADR-0101).`,
    ];
  });
}

/** Runs the tier check on the repository at root. */
export function checkTiers(root: string): TiersResult {
  const strict = repoFiles(root, SOURCE_ROOTS).filter(
    (file) => isCode(file) && tierOf(file) === 'strict',
  );
  const problems = strict.flatMap((file) =>
    problemsIn(file, readFileSync(join(root, file), 'utf8')),
  );
  return { problems, strictFiles: strict.length };
}

function main(): number {
  const { problems, strictFiles } = checkTiers(process.cwd());
  if (problems.length === 0) {
    process.stdout.write(`tiers: PASS. ${strictFiles} strict file(s) import no light-tier code.\n`);
    return 0;
  }
  process.stdout.write(`tiers: FAIL. ${problems.length} problem(s):\n`);
  for (const p of problems) process.stdout.write(`  - ${p}\n`);
  return 1;
}

// Not import.meta.main: Node versions without it would skip main() and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = main();
}
