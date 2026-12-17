// Reading a source file of the publishable tree (whitepaper §4.4.5, D-28, ADR-0107): the text
// rules, YAML, and the checks every value passes. Part of projection v1 (project.ts).

import { parseDocument } from 'yaml';

/** Ends a projection with the reason; the caller names the file (ProjectionError). */
export type Fail = (reason: string) => never;
export type Fields = Record<string, unknown>;

/** W, the code points ECMAScript's String.prototype.trim removes, listed in §4.4.5. */
const W = '\\t-\\r \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF';
const EDGE_WHITESPACE = new RegExp(`^[${W}]|[${W}]$`);
export const STARTS_WITH_W = new RegExp(`^[${W}]`);
export const ENDS_WITH_W = new RegExp(`[${W}]$`);

/**
 * Whether the text rules refuse a UTF-16 unit (§4.4.5 rule 4): U+FFFE, U+FFFF and every control
 * character but LF, and but TAB where `tab` allows it (a Markdown body).
 */
const refused = (unit: number, tab: boolean) =>
  (unit < 0x20 && unit !== 0x0a && !(tab && unit === 0x09)) ||
  (unit >= 0x7f && unit <= 0x9f) ||
  unit === 0xfffe ||
  unit === 0xffff;

/** The index of the first unit the text rules refuse, or -1. */
function firstRefused(text: string, tab: boolean): number {
  // split('') gives UTF-16 units, so the index matches charCodeAt's; no loop bound to get wrong.
  return text.split('').findIndex((unit) => refused(unit.charCodeAt(0), tab));
}

/** A refused character's name, U+XXXX. Every refused character is one UTF-16 unit. */
const codePoint = (c: string) => `U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`;

const lineAt = (text: string, index: number) => text.slice(0, index).split('\n').length;

/** Text rules 1 to 3: UTF-8, no byte order mark, LF line endings, NFC. */
export function sourceText(bytes: Uint8Array, fail: Fail): string {
  let text: string;
  try {
    // The decoder removes a leading byte order mark.
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return fail('is not valid UTF-8');
  }
  return text.replace(/\r\n?/g, '\n').normalize('NFC');
}

/** Text rule 4 over `part`, which starts on line `firstLine` of the source. */
export function refuseCharacters(part: string, tab: boolean, firstLine: number, fail: Fail): void {
  const index = firstRefused(part, tab);
  if (index !== -1) {
    const line = firstLine + lineAt(part, index) - 1;
    fail(
      `has ${codePoint(part.charAt(index))} on line ${line}: only LF, and TAB in a Markdown body, may appear among control characters, and never U+FFFE or U+FFFF`,
    );
  }
}

/**
 * Parses YAML, refusing errors, warnings and duplicate keys. The yaml package's defaults are
 * YAML 1.2, the core schema, no merge keys and unique keys.
 */
export function parseYaml(text: string, what: string, fail: Fail): Fields {
  const document = parseDocument(text);
  const [problem] = [...document.errors, ...document.warnings];
  if (problem) fail(`${what} is not valid YAML: ${problem.message}`);
  // A YAML escape can write what the text rules would have changed or refused: its value is
  // normalized to NFC like the text, and checked by checkValues (ADR-0107).
  const data: unknown = nfc(document.toJS());
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    fail(`${what} must be a YAML mapping (an object)`);
  }
  if (Object.hasOwn(data as object, 'draft')) {
    fail('has a draft key: a document is a draft by being in drafts/, never by a field (R-PUB-05)');
  }
  return data as Fields;
}

/** Every string in the value, keys included, in NFC. */
function nfc(value: unknown): unknown {
  if (typeof value === 'string') return value.normalize('NFC');
  if (Array.isArray(value)) return value.map(nfc);
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k.normalize('NFC'), nfc(v)]));
  }
  return value;
}

/**
 * Every value within the JSON profile (§4.4.1), every string by the text rules outside a body
 * (ADR-0107) and, unless `edges` is false, without edge whitespace (D-28).
 */
export function checkValues(value: unknown, field: string, edges: boolean, fail: Fail): void {
  if (value === null) {
    fail(`${field} must be a string, an integer, a boolean, a list or a mapping, not null`);
  }
  if (typeof value === 'string') checkString(value, field, edges, fail);
  // Safe integers are those below 2^53.
  if (typeof value === 'number' && !(Number.isSafeInteger(value) && value >= 0)) {
    fail(`${field} must be an integer from 0 to 2^53 − 1`);
  }
  if (typeof value === 'object') checkEntries(value as object, field, edges, fail);
}

/** A list's or a mapping's entries. A list's keys are its indexes: field.0, field.1 and so on. */
function checkEntries(value: object, field: string, edges: boolean, fail: Fail): void {
  for (const [key, item] of Object.entries(value)) {
    const name = field === '' ? key : `${field}.${key}`;
    if (!/^[\x20-\x7E]+$/.test(key)) fail(`${name} is a key that isn't printable ASCII`);
    checkValues(item, name, edges, fail);
  }
}

/** A string value: well formed, by the text rules outside a body, and maybe without edge whitespace. */
function checkString(value: string, field: string, edges: boolean, fail: Fail): void {
  if (!value.isWellFormed()) fail(`${field} holds an unpaired surrogate`);
  const index = firstRefused(value, false);
  if (index !== -1) {
    fail(`${field} holds ${codePoint(value.charAt(index))}, which the text rules refuse`);
  }
  if (edges && EDGE_WHITESPACE.test(value)) {
    fail(`${field} begins or ends with whitespace, which is refused, not trimmed (D-28)`);
  }
}
