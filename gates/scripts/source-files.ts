// Source files and their lines, as gates see them. Owner-controlled (whitepaper §2.4; ADR-0005).
//
// Gates read what the repository holds: the files git tracks, plus new files it would add.
// Files that .gitignore excludes and nobody committed (node_modules/, dist/, .DS_Store) are not
// part of it. A committed file that matches .gitignore still counts; G-LINT also fails on it.
// Lines are split the way TypeScript splits them, so file and function lengths agree.

import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { extname, join } from 'node:path';
import ts from 'typescript';

/**
 * Repo-relative paths of the regular files git tracks or would add, sorted. `paths` limits the
 * list to those files and directories (git pathspecs, matched by whole path segments). Throws
 * when root is not in a git repository, so a gate can't pass by finding nothing.
 */
export function repoFiles(root: string, paths: string[] = []): string[] {
  const out = execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...paths],
    {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  const listed = new Set(out.split('\0').filter((file) => file !== ''));
  return [...listed].filter((file) => isFile(join(root, file))).sort();
}

function isFile(path: string): boolean {
  return statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;
}

/** JavaScript and TypeScript files, by extension, with how TypeScript parses each. */
const SCRIPT_KINDS: Record<string, ts.ScriptKind> = {
  '.ts': ts.ScriptKind.TS,
  '.mts': ts.ScriptKind.TS,
  '.cts': ts.ScriptKind.TS,
  '.tsx': ts.ScriptKind.TSX,
  '.js': ts.ScriptKind.JS,
  '.mjs': ts.ScriptKind.JS,
  '.cjs': ts.ScriptKind.JS,
  '.jsx': ts.ScriptKind.JSX,
};

/** How TypeScript parses a JavaScript or TypeScript file (.d.ts included); undefined for any other file. */
export function scriptKindOf(file: string): ts.ScriptKind | undefined {
  return SCRIPT_KINDS[extname(file).toLowerCase()];
}

/** The line breaks TypeScript recognizes: CR LF, LF, CR, and the Unicode line and paragraph separators. */
const LINE_BREAK = /\r\n|[\n\r\u2028\u2029]/g;

/** The position where each line starts. The first line starts at 0. */
export function lineStarts(text: string): number[] {
  return [0, ...[...text.matchAll(LINE_BREAK)].map((m) => m.index + m[0].length)];
}

/** The 1-based line that holds a position. */
export function lineAt(starts: number[], position: number): number {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if ((starts[middle] ?? 0) <= position) low = middle;
    else high = middle - 1;
  }
  return low + 1;
}

/** The number of lines in a text. A final line break ends the last line; it doesn't start a new one. */
export function countLines(text: string): number {
  if (text === '') return 0;
  const starts = lineStarts(text);
  return starts.at(-1) === text.length ? starts.length - 1 : starts.length;
}
