// The build's redaction check (R-CNT-08, D-10; ADR-0065). A redacted organisation's name written
// into its own work entry, in a field the site shows or in the file name that becomes the entry's
// address, stops the build. The error names the file and the fields, never the name, since build
// logs are read in CI. Text is compared the way G-REDACT compares it (ADR-0011 §4), and as a
// reader sees it: without formatting or invisible characters (ADR-0149). G-REDACT still searches
// all of dist/.

import { sourceName } from './collections.ts';
import { shownTexts } from './shown-text.ts';

/** The named references the owner's text may hold: markup characters and the no-break space. */
const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

const LAST_CODE_POINT = 0x10ffff;

function decodeReferences(text: string): string {
  return text.replace(/&(#[xX][0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (whole, ref: string) => {
    if (!ref.startsWith('#')) return NAMED[ref] ?? whole;
    const hex = ref[1] === 'x' || ref[1] === 'X';
    const code = hex ? Number.parseInt(ref.slice(2), 16) : Number(ref.slice(1));
    return code <= LAST_CODE_POINT ? String.fromCodePoint(code) : whole;
  });
}

function decodePercent(text: string): string {
  return text.replace(/(?:%[0-9a-fA-F]{2})+/g, (run) => {
    try {
      return decodeURIComponent(run);
    } catch {
      return run;
    }
  });
}

/**
 * Text as names are compared: character references (twice, for double escaping) and
 * percent-encoding decoded; NFKC; lower case; and every run of white space, zero-width spaces,
 * hyphens, underscores and plus signs made one space.
 */
export function redactionKey(text: string): string {
  return decodePercent(decodeReferences(decodeReferences(text)))
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s​\-_+]+/g, ' ')
    .trim();
}

/**
 * A redactionKey as a reader sees it (ADR-0149): no invisible characters, one kind of apostrophe
 * and quotation mark, and capitals, which write ß and SS alike.
 */
const asSeen = (key: string): string =>
  key
    .replace(/\p{Default_Ignorable_Code_Point}/gu, '')
    .replace(/ +/g, ' ')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .toUpperCase();

/**
 * Whether `text` holds `name`, a redactionKey. A zero-width space counts as a space between words
 * (ADR-0065) and as nothing inside one.
 */
function holdsName(text: string, name: string): boolean {
  const readings = [text, text.replaceAll('\u200B', '')];
  return readings.some((reading) => asSeen(redactionKey(reading)).includes(asSeen(name)));
}

/** A Markdown body as it is written, and as its page shows it. */
const bodyTexts = (body: string | undefined): string[] =>
  body === undefined ? [] : [body, ...shownTexts(body)];

export interface RedactableEntry {
  /** The entry's id, which is its address on the site. */
  id: string;
  filePath?: string | undefined;
  body?: string | undefined;
  data: {
    title: string;
    role: string;
    org: string;
    orgVisibility: 'named' | 'redacted';
    orgDescriptor?: string | undefined;
    stack: string[];
    outcomes: string[];
    links: { label: string; url: string }[];
  };
}

/** The fields of a redacted entry that contain its own organisation's name, in this order. */
export function leakedFields(entry: RedactableEntry): string[] {
  const { data } = entry;
  if (data.orgVisibility === 'named') return [];
  const name = redactionKey(data.org);
  const fields: [string, (string | undefined)[]][] = [
    ['address', [entry.id]],
    ['title', [data.title]],
    ['role', [data.role]],
    ['orgDescriptor', [data.orgDescriptor]],
    ['stack', data.stack],
    ['outcomes', data.outcomes],
    ['links', data.links.flatMap((link) => [link.label, link.url])],
    ['body', bodyTexts(entry.body)],
  ];
  return fields
    .filter(([, texts]) => texts.some((text) => text !== undefined && holdsName(text, name)))
    .map(([field]) => field);
}

/** Stops the build when any redacted entry names its own organisation (R-CNT-08). */
export function checkRedaction(entries: readonly RedactableEntry[]): void {
  const problems = entries.flatMap((entry) => {
    const fields = leakedFields(entry);
    return fields.length > 0 ? [`  - ${entry.filePath ?? entry.id}: ${fields.join(', ')}`] : [];
  });
  if (problems.length > 0) {
    throw new Error(
      [
        "A redacted organisation's name appears in its own work entry (R-CNT-08). The name is not",
        'printed here. Remove it from these files and fields (address is the file name):',
        ...problems,
      ].join('\n'),
    );
  }
}

// --- Every other document (QA F4, ADR-0096) ---

/** Any document the build reads: a post, a work or log entry, or site.yml. */
export interface RedactionDocument {
  /** The document's address, when it has one: its file name. */
  id?: string | undefined;
  filePath?: string | undefined;
  body?: string | undefined;
  data: object;
}

/** Every text in `value`, at any depth. Numbers, booleans, dates and null hold none. */
const textsIn = (value: unknown): string[] =>
  typeof value === 'string' ? [value] : Object.values(value ?? {}).flatMap(textsIn);

/** Each text in `value` with the field it sits in: nested objects by path, a list by its name. */
function fieldTexts(value: unknown, field: string): [string, string][] {
  if (typeof value === 'string' || Array.isArray(value)) {
    return textsIn(value).map((text): [string, string] => [field, text]);
  }
  return Object.entries(value ?? {}).flatMap(([key, inner]) =>
    fieldTexts(inner, field === '' ? key : `${field}.${key}`),
  );
}

/**
 * The fields of a document that contain one of `names` (each a redactionKey), in order: its
 * address, its data's fields but `skip`, then its body.
 */
export function namingFields(
  doc: RedactionDocument,
  names: readonly string[],
  skip?: string,
): string[] {
  const texts = fieldTexts(doc.data, '').filter(([field]) => field !== skip);
  if (doc.id !== undefined) texts.unshift(['address', doc.id]);
  texts.push(...bodyTexts(doc.body).map((text): [string, string] => ['body', text]));
  const fields = texts
    .filter(([, text]) => names.some((name) => holdsName(text, name)))
    .map(([field]) => field);
  return [...new Set(fields)];
}

/**
 * Stops the build when any document other than a redacted entry itself names a redacted
 * organisation (R-CNT-08): posts, log entries, site.yml, and the other work entries. A redacted
 * entry's own name and its `org` field are checkRedaction's. The error names files and fields,
 * never the name.
 */
export function checkNamesElsewhere(
  work: readonly RedactableEntry[],
  documents: readonly RedactionDocument[],
): void {
  const ownName = (e: RedactableEntry) =>
    e.data.orgVisibility === 'named' ? undefined : redactionKey(e.data.org);
  const names = [...new Set(work.map(ownName))].filter((name): name is string => !!name);
  const found: [RedactionDocument, string[]][] = [
    ...work.map((e): [RedactionDocument, string[]] => {
      const own = ownName(e);
      const others = names.filter((name) => name !== own);
      return [e, namingFields(e, others, own === undefined ? undefined : 'org')];
    }),
    ...documents.map((doc): [RedactionDocument, string[]] => [doc, namingFields(doc, names)]),
  ];
  const problems = found
    .filter(([, fields]) => fields.length > 0)
    .map(([doc, fields]) => `  - ${doc.filePath ?? doc.id}: ${fields.join(', ')}`);
  if (problems.length > 0) {
    throw new Error(
      [
        "A redacted organisation's name appears in another document (R-CNT-08). The name is not",
        'printed here. Remove it from these files and fields (address is the file name):',
        ...problems,
      ].join('\n'),
    );
  }
}

/**
 * The documents, each with its file named by the file it was copied from, as the checks name them
 * (ADR-0109).
 */
export function withSourceNames<T extends { filePath?: string | undefined }>(
  documents: readonly T[],
  env: Record<string, string | undefined>,
): T[] {
  return documents.map((doc) =>
    doc.filePath === undefined ? doc : { ...doc, filePath: sourceName(doc.filePath, env) },
  );
}
