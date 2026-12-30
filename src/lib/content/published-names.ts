// The content step's redaction check (R-CNT-08, ADR-0142). A redacted entry's document never holds
// its organisation's name (§4.4.5), so nothing after the projection knows what to look for. This
// step takes each name from the entry's source and looks for it in every document the build is
// about to publish. redaction.ts holds the matching and the errors, which name the files as the
// owner knows them.

import type { ProjectedDocument } from '../snapshot/document.ts';
import { parseYaml, sourceText } from '../snapshot/source.ts';
import { entryId, PREPARED_ROOT } from './collections.ts';
import { PreparationError } from './prepare.ts';
import {
  checkNamesElsewhere,
  checkRedaction,
  type RedactableEntry,
  type RedactionDocument,
  withSourceNames,
} from './redaction.ts';

/** A prepared source that the projection accepted, and its document. */
export interface Projected {
  /** The source's path in the content root. */
  path: string;
  source: Uint8Array;
  document: ProjectedDocument;
}

/** A document as the checks read it: its address, fields and body. */
function readDocument({ path, document }: Projected): RedactionDocument {
  const text = new TextDecoder().decode(document.bytes);
  const filePath = `${PREPARED_ROOT}/${path}`;
  if (document.path === 'site.json') return { filePath, data: JSON.parse(text) };
  const id = entryId(path);
  if (!document.path.endsWith('.md')) return { id, filePath, data: JSON.parse(text) };
  // A line ---, the fields as one line of JSON, a line ---, then the body (§4.4.5).
  const [, fields = '', , ...body] = text.split('\n');
  return { id, filePath, data: JSON.parse(fields), body: body.join('\n') };
}

/** A work entry's fields with the org its source gives, which the build can't do without. */
function withOrg(entry: Projected): RedactableEntry {
  const refuse = (reason: string): never => {
    throw new PreparationError(`${entry.path} ${reason}`);
  };
  const lines = sourceText(entry.source, refuse).split('\n');
  const head = lines.slice(1, lines.indexOf('---', 1)).join('\n');
  const { org } = parseYaml(head, 'the front matter', refuse);
  if (typeof org !== 'string') {
    return refuse("has no org: the build looks for a redacted organisation's name everywhere");
  }
  const document = readDocument(entry);
  return { ...document, data: { ...document.data, org } } as RedactableEntry;
}

/** Stops the build when any document it would publish names a redacted organisation. */
export function checkPublishedNames(
  projected: readonly Projected[],
  env: Record<string, string | undefined>,
): void {
  const isWork = ({ path }: Projected) => path.startsWith('work/');
  const work = withSourceNames(projected.filter(isWork).map(withOrg), env);
  checkRedaction(work);
  const others = projected.filter((entry) => !isWork(entry)).map(readDocument);
  checkNamesElsewhere(work, withSourceNames(others, env));
}
