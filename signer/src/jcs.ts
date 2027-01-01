// Canonical JSON and strict parsing (whitepaper §4.4.1): every record, history line and claim is
// read with them. §4.4.1 is the spec; read it there, not here. Protocol v1 is frozen.

export type Fields = Record<string, unknown>;

/** The JCS serialization of a value in the protocol's JSON profile, as text. */
export function jcs(value: unknown): string {
  if (typeof value !== 'object' || value === null) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(jcs).join(',')}]`;
  const object = value as Fields;
  const keys = Object.keys(object).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${jcs(object[key])}`).join(',')}}`;
}

/** What the grammar returns for canonical JSON text. Throws on any other text. */
export function parseStrict<T>(text: string, grammar: (value: unknown) => T): T {
  const value = parseJson(text);
  checkProfile(value);
  const result = grammar(value);
  // This is what refuses duplicate keys, `-0`, `1.0`, whitespace and needless escapes.
  if (jcs(value) !== text) throw new Error('is not in canonical form (JCS)');
  return result;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('is not valid JSON');
  }
}

function checkProfile(value: unknown): void {
  if (value === null) throw new Error('holds null');
  if (typeof value === 'number' && !(Number.isSafeInteger(value) && value >= 0)) {
    throw new Error('holds a number that is not an integer from 0 to 2^53 − 1');
  }
  if (typeof value === 'string' && !value.isWellFormed()) {
    throw new Error('holds an unpaired surrogate');
  }
  if (typeof value === 'object') checkEntries(value);
}

function checkEntries(value: object): void {
  for (const [key, item] of Object.entries(value)) {
    if (/\P{ASCII}/u.test(key)) throw new Error('holds a key that is not ASCII');
    checkProfile(item);
  }
}

/** The value, if it is an integer from `min` to 2^53 − 1. */
export function integer(value: unknown, name: string, min = 0): number {
  if (!Number.isSafeInteger(value) || (value as number) < min) {
    throw new Error(`${name} must be an integer from ${min} to 2^53 − 1`);
  }
  return value as number;
}

/** The value, if it is a string of exactly `length` lowercase hex characters. */
export function hexString(value: unknown, name: string, length: number): string {
  if (typeof value !== 'string' || value.length !== length || /[^0-9a-f]/.test(value)) {
    throw new Error(`${name} must be ${length} lowercase hex characters`);
  }
  return value;
}

/** The value, if it is an object with exactly these fields. */
export function exactFields(value: unknown, name: string, fields: readonly string[]): Fields {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${name} must be an object`);
  }
  if (jcs(Object.keys(value).sort()) !== jcs([...fields].sort())) {
    throw new Error(`${name} must have exactly the fields ${fields.join(', ')}`);
  }
  return value as Fields;
}
