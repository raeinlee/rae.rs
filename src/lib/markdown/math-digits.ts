// Inline math followed directly by a digit stops the build (R-CNT-07). Math is on in every
// Markdown file, so "$5 and then $10" is read as the formula "5 and then " followed by "10":
// almost always two prices. The error names the file and each line, so the owner can write the
// dollar signs as \$.
//
// Astro renders a Markdown entry's body without its frontmatter, trimmed, so a line in the text
// rendered is not the line in the file. When the file is known, the lines are moved down by the
// lines the file has before its body (ADR-0096). Astro reads published documents, so the file is
// the source a document was made of: the one the owner can open (ADR-0142).

import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { preparedPath, sourceName } from '../content/collections.ts';

interface Point {
  line: number;
  offset?: number | undefined;
}

interface Node {
  type: string;
  position?: { start: Point; end: Point } | undefined;
  children?: Node[];
}

interface File {
  path?: string | undefined;
  value: unknown;
}

/** The lines, counted from 1 in `text`, where inline math is followed directly by a digit. */
export function mathDigitLines(tree: Node, text: string): number[] {
  const lines: number[] = [];
  const walk = (node: Node) => {
    const { position } = node;
    // charAt(-1) is '': maths whose end is unknown is never followed by a digit.
    if (
      node.type === 'inlineMath' &&
      position &&
      /\d/.test(text.charAt(position.end.offset ?? -1))
    ) {
      lines.push(position.start.line);
    }
    for (const child of node.children ?? []) walk(child);
  };
  walk(tree);
  return lines;
}

const lineCount = (text: string) => text.trimEnd().split('\n').length;

/**
 * How many lines of the file at `path` come before `text`, which it ends with once trimmed. A
 * published document's lines are counted in the file it was made of.
 */
export function linesBefore(path: string, text: string): number {
  const file = resolve(process.cwd(), preparedPath(relative(process.cwd(), path)));
  if (!existsSync(file)) return 0;
  const source = readFileSync(file, 'utf8');
  return Math.max(0, lineCount(source) - lineCount(text));
}

/**
 * A file's path relative to the build's folder, or as it is when it lies outside it. A file of the
 * build's content root is named by the file it was copied from (ADR-0109).
 */
export function shownPath(path: string, env: Record<string, string | undefined> = process.env) {
  const inside = relative(process.cwd(), path);
  return inside.startsWith('..') || isAbsolute(inside) ? path : sourceName(inside, env);
}

/** The remark plugin: stops the build when inline math is followed directly by a digit. */
export function remarkMathDigits() {
  return (tree: Node, file: File) => {
    const text = String(file.value);
    const lines = mathDigitLines(tree, text);
    if (lines.length === 0) return;
    const [name, shift] =
      file.path === undefined
        ? ['(text)', 0]
        : [shownPath(file.path), linesBefore(file.path, text)];
    throw new Error(
      [
        'Inline math is followed directly by a digit, which is almost always two prices read as',
        'one formula (R-CNT-07). Write a literal dollar sign as \\$:',
        ...lines.map((line) => `  - ${name}:${line + shift}: inline math followed by a digit`),
      ].join('\n'),
    );
  };
}
