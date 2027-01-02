// Text containment: every word a candidate commits is somewhere a visitor can read it. Owner-controlled
// (whitepaper §6.1, "The publication gate"; ADR-0152).
//
// A block commits to documents, and anyone can download them. Text that reaches a document but no
// page is published without the owner seeing it: a page that stopped showing a field, or a private
// note under a key of site.yml that the site doesn't know. For each text of each document:
// - a post's or work entry's fields, and each piece of its body, are on its own page;
// - a log entry's are on /about/;
// - a string of site.json is on some page or in a script, or sits under a key the site reads, which
//   may have nothing to show yet (the line for an empty list, say).
//
// Text counts as shown in a page's text or in an attribute, compared as G-REDACT compares a name:
// typography and markup don't matter. What the owner was warned about and may publish anyway
// (ADR-0121) is left out: a footnote nothing refers to, and the words after a code block's language.
// Addresses inside a body are left out too: they are links, not text. A problem names the document
// and the field or line, never the text.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REQUIRED } from '../../src/lib/content/site.ts';
import { hiddenText } from '../../src/lib/preview/hidden-text.ts';
import type { ProjectedDocument } from '../../src/lib/snapshot/document.ts';
import { markdownParser } from '../../src/lib/snapshot/markdown.ts';
import { asSeen, normalize, pageText } from './redact.ts';
import { filesIn } from './routes.ts';

/** A text of a document, and the field or line that holds it. */
interface Piece {
  where: string;
  text: string;
}

interface MarkdownNode {
  type: string;
  /** The text of a text, code or maths node. */
  value?: string;
  alt?: string | null;
  title?: string | null;
  position: { start: { line: number } };
  children?: MarkdownNode[];
}

/** Text as it is compared: as a reader sees it, and with any dash as a space, as a hyphen is. */
const comparable = (text: string): string =>
  asSeen(normalize(text).replace(/[\u2010-\u2015\u2212]/g, ' ')).trim();

/** What a visitor can read in a file: a page's text, then its source, for attributes and maths. */
const shownBy = (text: string): string => `${comparable(pageText(text))}\n${comparable(text)}`;

/** Every string in a value, each with its dotted path; a list's items share the list's. */
function stringsIn(value: unknown, where: string): Piece[] {
  if (typeof value === 'string') return [{ where, text: value }];
  if (Array.isArray(value)) return value.flatMap((item) => stringsIn(item, where));
  return Object.entries(value as object).flatMap(([key, inner]) =>
    stringsIn(inner, where === '' ? key : `${where}.${key}`),
  );
}

/** Each line of text in a Markdown body but what the preview warned about, by its line. */
function bodyPieces(text: string, bodyStart: number): Piece[] {
  const hidden = new Set(hiddenText(text).map(({ line, what }) => `${what} ${line}`));
  const walk = (node: MarkdownNode): Piece[] => {
    const line = bodyStart + node.position.start.line;
    if (node.type === 'footnoteDefinition' && hidden.has(`footnote ${line}`)) return [];
    const own = [node.value, node.alt, node.title].flatMap((t) => (t ? t.split('\n') : []));
    return [
      ...own.map((t) => ({ where: `line ${line}`, text: t })),
      ...(node.children ?? []).flatMap(walk),
    ];
  };
  const body = text.split('\n').slice(bodyStart).join('\n');
  return walk(markdownParser.parse(body) as MarkdownNode);
}

/** Fields a page uses without showing them as text. */
const SETTINGS = new Set(['lang', 'orgVisibility', 'kind']);

/** A post's or work entry's texts: a line ---, its fields as JSON, a line ---, its body (§4.4.5). */
function markdownPieces(text: string): Piece[] {
  const fields = JSON.parse(text.split('\n')[1] as string) as Record<string, unknown>;
  // A named organisation's descriptor has nothing to stand in for (R-CNT-08).
  if (fields.orgVisibility === 'named') delete fields.orgDescriptor;
  return [...fieldPieces(fields), ...bodyPieces(text, 3)];
}

const fieldPieces = (fields: unknown): Piece[] =>
  stringsIn(fields, '').filter(({ where }) => !SETTINGS.has(where));

/** The page a document's text is on, in dist/. */
const pageOf = (path: string): string =>
  path.startsWith('log/') ? 'about/index.html' : `${path.replace(/\.md$/, '')}/index.html`;

/** Keys of site.json the site reads, whether or not it has anything to show for them now. */
const READ = new Set([...REQUIRED, 'image_hosts']);

const sitePieces = (text: string): Piece[] =>
  stringsIn(JSON.parse(text), '').filter(({ where }) => !READ.has(where));

/** Where a document's text is missing, each place once. */
const missing = (path: string, pieces: Piece[], shown: string, page: string): string[] => [
  ...new Set(
    pieces
      .filter(({ text }) => !shown.includes(comparable(text)))
      .map(({ where }) => `${path}: ${where} is published, but ${page} does not show it.`),
  ),
];

/** Every text in the documents that the site in `dist` shows nowhere. */
export function unshownText(documents: readonly ProjectedDocument[], dist: string): string[] {
  const read = (file: string) => shownBy(readFileSync(join(dist, file), 'utf8'));
  const everywhere = () =>
    filesIn(dist)
      .filter((file) => /\.(?:html|js)$/.test(file))
      .map(read)
      .join('\n');
  return documents.flatMap(({ path, bytes }) => {
    const text = new TextDecoder().decode(bytes);
    if (path === 'site.json') return missing(path, sitePieces(text), everywhere(), 'the site');
    const page = pageOf(path);
    if (!existsSync(join(dist, page))) return [`${path} is published, but has no page ${page}.`];
    const pieces = path.endsWith('.md') ? markdownPieces(text) : fieldPieces(JSON.parse(text));
    return missing(path, pieces, read(page), page);
  });
}
