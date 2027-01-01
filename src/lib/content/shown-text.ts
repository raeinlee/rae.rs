// The texts a reader gets from a Markdown body (R-CNT-08, ADR-0149), for the redaction check: the
// page's text with its formatting gone, and the addresses and titles its links and images hold.

import { markdownParser } from '../snapshot/markdown.ts';

interface MarkdownNode {
  type: string;
  /** The text of a text, code or maths node. */
  value?: string;
  /** An image's text, for readers who don't see it. */
  alt?: string | null;
  url?: string;
  title?: string | null;
  children?: MarkdownNode[];
}

/** What ends a line on the page. Anything else joins the text around it. */
const ENDS_LINE = new Set(['break', 'paragraph', 'heading', 'tableCell', 'code', 'math']);

function pageText(node: MarkdownNode): string {
  const own = node.value ?? node.alt ?? '';
  const text = own + (node.children ?? []).map(pageText).join('');
  return ENDS_LINE.has(node.type) ? `${text}\n` : text;
}

const attributes = (node: MarkdownNode): string[] => [
  ...[node.url, node.title].filter((text) => typeof text === 'string'),
  ...(node.children ?? []).flatMap(attributes),
];

/** The body's text as the page shows it, then each address and title in it. */
export function shownTexts(body: string): string[] {
  const root = markdownParser.parse(body) as MarkdownNode;
  return [pageText(root), ...attributes(root)];
}
