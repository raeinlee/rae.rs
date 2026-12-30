// The private preview's warnings (R-PUB-04, ADR-0121): text that would be published in a document
// but that its page never shows. A footnote nothing refers to, words after a code block's
// language, and the address of a link with no text. They warn and never refuse: protocol v1
// accepts all three. A warning names the file and line, and never repeats the text.

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { PREVIEW_FILE } from '../content/prepare.ts';
import { PREPARED_ROOT } from '../content/prepared-root.ts';

interface MarkdownNode {
  type: string;
  value?: string;
  identifier?: string;
  /** What follows a code block's language. */
  meta?: string | null;
  position: { start: { line: number } };
  children?: MarkdownNode[];
}

const REASONS = {
  footnote: 'nothing on the page refers to this footnote',
  code: "the words after this code block's language are not on the page",
  link: 'this link has no text, so its address is not on the page',
};
export interface Hidden {
  line: number;
  what: keyof typeof REASONS;
}

/** Read as the projection and the site read it (ADR-0107). */
const markdown = unified().use(remarkParse).use(remarkGfm).use(remarkMath);

const LINKS = new Set(['link', 'linkReference']);
/** Nodes that show something without holding text. */
const SHOWN = new Set(['image', 'imageReference', 'footnoteReference']);

const nodesIn = (node: MarkdownNode): MarkdownNode[] => [
  node,
  ...(node.children ?? []).flatMap(nodesIn),
];
/** The nodes under `node`, leaving out footnotes, which show only where something refers to them. */
const outsideFootnotes = (node: MarkdownNode): MarkdownNode[] =>
  node.type === 'footnoteDefinition'
    ? []
    : [node, ...(node.children ?? []).flatMap(outsideFootnotes)];

const showsSomething = (node: MarkdownNode) =>
  nodesIn(node).some(({ type, value }) => SHOWN.has(type) || (value ?? '').trim() !== '');

/** The footnotes the page never shows: unused, used only by hidden ones, or defined again. */
function hiddenFootnotes(root: MarkdownNode, all: readonly MarkdownNode[]): MarkdownNode[] {
  const definitions = all.filter(({ type }) => type === 'footnoteDefinition');
  const shown = new Set<MarkdownNode>();
  const show = (nodes: readonly MarkdownNode[]) => {
    for (const { type, identifier } of nodes) {
      if (type !== 'footnoteReference') continue;
      // A reference shows the first definition of its label. Markdown reads one without a
      // definition as plain text, so there always is one.
      const note = definitions.find((d) => d.identifier === identifier) as MarkdownNode;
      if (shown.has(note)) continue;
      shown.add(note);
      show((note.children as MarkdownNode[]).flatMap(outsideFootnotes));
    }
  };
  show(outsideFootnotes(root));
  return definitions.filter((definition) => !shown.has(definition));
}

/** What a Markdown source's page would not show, by line of the file. */
export function hiddenText(source: string): Hidden[] {
  const lines = source.split(/\r?\n/);
  const bodyStart = lines.indexOf('---', 1) + 1;
  const root = markdown.parse(lines.slice(bodyStart).join('\n')) as MarkdownNode;
  const all = nodesIn(root);
  const at = (what: Hidden['what'], nodes: MarkdownNode[]) =>
    nodes.map(({ position }) => ({ line: bodyStart + position.start.line, what }));
  return [
    ...at('footnote', hiddenFootnotes(root, all)),
    ...at(
      'code',
      all.filter(({ meta }) => Boolean(meta)),
    ),
    ...at(
      'link',
      all.filter((node) => LINKS.has(node.type) && !showsSomething(node)),
    ),
  ].sort((a, b) => a.line - b.line);
}

/**
 * The warnings for the private build in `cwd`, which was filled from `content`. Mock content is
 * never published, so it gets none.
 */
export function previewWarnings(cwd: string, content: string): string[] {
  const root = join(cwd, PREPARED_ROOT);
  const listed = JSON.parse(readFileSync(join(root, PREVIEW_FILE), 'utf8')) as {
    drafts: string[];
    mock: string[];
  };
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
    .map((entry) => relative(root, join(entry.parentPath, entry.name)))
    .filter((path) => !listed.mock.includes(path))
    .sort()
    .flatMap((path) => {
      const file = join(content, listed.drafts.includes(path) ? 'drafts' : '', path);
      return hiddenText(readFileSync(join(root, path), 'utf8')).map(
        ({ line, what }) =>
          `Warning: ${file}, line ${line}: published but not shown: ${REASONS[what]}.`,
      );
    });
}
