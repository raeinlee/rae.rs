// Canonical JSON and strict parsing (whitepaper §4.4.1, ADR-0078): JCS (RFC 8785), the protocol's
// JSON profile, and the field checks every grammar is built from. §4.4.1 is the spec; read it
// there, not here. Protocol v1 is frozen.

/** Bytes or a value break a format of protocol v1. The message says how. */
export class FormatError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = 'FormatError';
  }
}

export type Fields = Record<string, unknown>;

/**
 * The JCS serialization of a JSON value, as text. Strings must hold no unpaired surrogate:
 * strict parsing and the projection refuse them.
 */
export function jcs(value: unknown): string {
  if (typeof value !== 'object' || value === null) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(jcs).join(',')}]`;
  const object = value as Fields;
  // The default sort is by UTF-16 code units, which is JCS's order.
  const keys = Object.keys(object).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${jcs(object[key])}`).join(',')}}`;
}

/** `JCS(value)`: the canonical serialization as UTF-8 bytes. */
export function jcsBytes(value: unknown): Uint8Array {
  return new TextEncoder().encode(jcs(value));
}

/**
 * Parses protocol JSON strictly, in §4.4.1's order: UTF-8 and JSON, the profile, the grammar, then
 * bytes equal to `JCS(parsed)`. The last step is what refuses duplicate keys, `-0`, `1.0`,
 * whitespace and needless escapes. Returns what the grammar returns; throws a FormatError.
 */
export function parseStrict<T>(bytes: Uint8Array, grammar: (value: unknown) => T): T {
  const text = decode(bytes);
  const value = parseJson(text);
  checkProfile(value);
  const result = grammar(value);
  // Valid UTF-8 decodes to one text only, so equal texts are equal bytes.
  if (jcs(value) !== text) throw new FormatError('is not in canonical form (JCS)');
  return result;
}

function decode(bytes: Uint8Array): string {
  try {
    // ignoreBOM keeps a byte order mark in the text, where JSON doesn't allow it.
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new FormatError('is not valid UTF-8');
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new FormatError('is not valid JSON');
  }
}

/** Refuses a parsed JSON value outside the profile. */
function checkProfile(value: unknown): void {
  if (value === null) throw new FormatError('holds null');
  if (typeof value === 'number' && !(Number.isSafeInteger(value) && value >= 0)) {
    throw new FormatError('holds a number that is not an integer from 0 to 2^53 − 1');
  }
  if (typeof value === 'string' && !value.isWellFormed()) {
    throw new FormatError('holds an unpaired surrogate');
  }
  if (typeof value === 'object') checkEntries(value);
}

function checkEntries(value: object): void {
  for (const [key, item] of Object.entries(value)) {
    if (/\P{ASCII}/u.test(key)) throw new FormatError('holds a key that is not ASCII');
    checkProfile(item);
  }
}

/** The value, if it is an integer from `min` to 2^53 − 1. A boolean or a string never is. */
export function integer(value: unknown, name: string, min = 0): number {
  if (!Number.isSafeInteger(value) || (value as number) < min) {
    throw new FormatError(`${name} must be an integer from ${min} to 2^53 − 1`);
  }
  return value as number;
}

/** The value, if it is a string of exactly `length` lowercase hex characters. */
export function hexString(value: unknown, name: string, length: number): string {
  if (typeof value !== 'string' || value.length !== length || /[^0-9a-f]/.test(value)) {
    throw new FormatError(`${name} must be ${length} lowercase hex characters`);
  }
  return value;
}

/** The value, if it is an object with exactly these fields, none missing and none unknown. */
export function exactFields(value: unknown, name: string, fields: readonly string[]): Fields {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new FormatError(`${name} must be an object`);
  }
  if (jcs(Object.keys(value).sort()) !== jcs([...fields].sort())) {
    throw new FormatError(`${name} must have exactly the fields ${fields.join(', ')}`);
  }
  return value as Fields;
}
