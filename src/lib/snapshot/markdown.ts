// The Markdown checks of projection v1 (whitepaper §4.4.5): the body is read as the site renders
// it, CommonMark with GFM and math (ADR-0107), so code, math and footnotes are left alone.

import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import type { Fail } from './source.ts';

interface MarkdownNode {
  type: string;
  value?: string;
  identifier?: string;
  label?: string | null;
  position: { start: { line: number } };
  children?: MarkdownNode[];
}

const REFERENCES = new Set(['linkReference', 'imageReference']);

/** Raw HTML, a comment included, fails: protocol v1's raw HTML allowlist is empty. */
function refuseHtml(node: MarkdownNode, line: number, fail: Fail): never {
  const kind = String(node.value).startsWith('<!--') ? 'an HTML comment' : 'raw HTML';
  return fail(`has ${kind} on line ${line}, which protocol v1 refuses`);
}

const markdownParser = unified().use(remarkParse).use(remarkGfm).use(remarkMath);

/**
 * Outside code, no HTML comment, no raw HTML (v1's allowlist is empty) and no link reference
 * definition that no link uses: each would be invisible on the page but present in the bytes.
 */
export function checkMarkdown(body: string, firstLine: number, fail: Fail): void {
  const definitions: MarkdownNode[] = [];
  const used = new Set<string>();
  const lineOf = (node: MarkdownNode) => firstLine + node.position.start.line - 1;
  const walk = (node: MarkdownNode) => {
    if (node.type === 'html') refuseHtml(node, lineOf(node), fail);
    if (node.type === 'definition') definitions.push(node);
    if (REFERENCES.has(node.type)) used.add(node.identifier as string);
    for (const child of node.children ?? []) walk(child);
  };
  walk(markdownParser.parse(body) as MarkdownNode);
  const unused = definitions.find((definition) => !used.has(definition.identifier as string));
  if (unused) {
    fail(
      `has a link reference definition, [${unused.label}], on line ${lineOf(unused)}, that no link uses`,
    );
  }
}
