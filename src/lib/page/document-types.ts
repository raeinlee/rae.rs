// The type of the published Markdown documents (R-CRY-09, R-CNT-02, ADR-0141). A browser shows a
// document's exact bytes only when it arrives as plain text, and the host would send Markdown as
// another type. The host picks header rules by the address asked for, whatever the answer is, so
// a rule for every address ending in .md would also turn the not-found page into plain text. The
// build knows the documents, so it writes one rule for each of them.

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The most rules Cloudflare reads from _headers. It skips the rest without failing the deploy. */
const MAX_RULES = 100;

/** A _headers file that also serves each of these documents, by path in the site, as text. */
export function withDocumentTypes(headers: string, documents: string[]): string {
  const rules = documents
    .toSorted()
    .map((path) => `\n/${path}\n  Content-Type: text/plain; charset=utf-8\n`);
  const count = headers.split('\n').filter((line) => line.startsWith('/')).length + rules.length;
  if (count > MAX_RULES) {
    throw new Error(
      `_headers would have ${count} rules, and Cloudflare reads ${MAX_RULES}: ` +
        'the Markdown documents need another way to be served as plain text (ADR-0141)',
    );
  }
  return headers + rules.join('');
}

/** The step every build runs after Astro, once the documents are in `dist`. */
export function finishDocuments(dist: string): void {
  const documents = readdirSync(dist, { recursive: true, encoding: 'utf8' }).filter((path) =>
    path.endsWith('.md'),
  );
  const file = join(dist, '_headers');
  writeFileSync(file, withDocumentTypes(readFileSync(file, 'utf8'), documents));
}
