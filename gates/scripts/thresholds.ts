// Thresholds. Owner-controlled (whitepaper §2.4, §6.2; ADR-0004).
//
// Reads and checks gates/thresholds.json, the one home of every numeric pass/fail limit. Gates
// read their limits through this module, so a malformed file fails every gate that reads it.
// G-RATCHET (S0.6a) compares the file with master's.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const THRESHOLDS_FILE = 'gates/thresholds.json';

/** "min": a measurement passes at or above the value. "max": at or below it. */
export type Direction = 'min' | 'max';

export interface Limit {
  value: number;
  direction: Direction;
  unit: string;
  source: string;
  /** false: the limit only warns (for example G-BENCH's target). Absent means it blocks. */
  blocking?: boolean;
}

export interface Thresholds {
  limits: Record<string, Limit>;
  trace: { enforcedMilestones: string[] };
  mock: { enforceOnRepo: boolean };
}

/** The file is missing or malformed, or a gate asked for a limit it doesn't have. */
export class ThresholdsError extends Error {
  readonly problems: string[];

  constructor(problems: string[]) {
    super(`${THRESHOLDS_FILE}:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'ThresholdsError';
    this.problems = problems;
  }
}

type Data = Record<string, unknown>;

const LIMIT_ID = /^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)*$/;
const MILESTONE = /^M([0-9]+|X)$/;
const TOP_LEVEL = ['$comment', 'limits', 'trace', 'mock'];

const isObject = (v: unknown): v is Data =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown) => typeof v === 'string' && v.trim() !== '';

const LIMIT_FIELDS: [field: string, valid: (v: unknown) => boolean, expected: string][] = [
  ['value', (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0, 'a number, 0 or more'],
  ['direction', (v) => v === 'min' || v === 'max', '"min" or "max"'],
  ['unit', isText, 'non-empty text'],
  ['source', isText, 'non-empty text'],
  ['blocking', (v) => v === undefined || typeof v === 'boolean', 'true or false, when present'],
];

function unknownKeys(where: string, data: Data, allowed: string[]): string[] {
  return Object.keys(data)
    .filter((key) => !allowed.includes(key))
    .map((key) => `${where} has an unknown key "${key}".`);
}

function limitProblems(id: string, entry: unknown): string[] {
  const at = `limit "${id}"`;
  if (!LIMIT_ID.test(id)) {
    return [`${at}: a limit's name is dotted camelCase words, for example "coverage.lib.lines".`];
  }
  if (!isObject(entry)) return [`${at} must be an object.`];
  const fields = LIMIT_FIELDS.map(([field]) => field);
  const problems = unknownKeys(at, entry, fields);
  for (const [field, valid, expected] of LIMIT_FIELDS) {
    if (!valid(entry[field])) problems.push(`${at}: "${field}" must be ${expected}.`);
  }
  return problems;
}

function limitsProblems(limits: unknown): string[] {
  if (!isObject(limits)) return ['"limits" must be an object of named limits.'];
  return Object.entries(limits).flatMap(([id, entry]) => limitProblems(id, entry));
}

function milestonesProblems(milestones: unknown): string[] {
  const at = '"trace.enforcedMilestones"';
  if (!Array.isArray(milestones)) return [`${at} must be a list of milestones, such as ["M0"].`];
  const problems = milestones
    .filter((m) => typeof m !== 'string' || !MILESTONE.test(m))
    .map((m) => `${at} holds ${JSON.stringify(m)}, which is not a milestone name like "M1".`);
  const duplicates = new Set(milestones.filter((m, i) => milestones.indexOf(m) !== i));
  for (const m of duplicates) problems.push(`${at} lists ${JSON.stringify(m)} more than once.`);
  return problems;
}

function traceProblems(trace: unknown): string[] {
  if (!isObject(trace)) return ['"trace" must be an object with "enforcedMilestones".'];
  return [
    ...unknownKeys('"trace"', trace, ['enforcedMilestones']),
    ...milestonesProblems(trace.enforcedMilestones),
  ];
}

function mockProblems(mock: unknown): string[] {
  if (!isObject(mock)) return ['"mock" must be an object with "enforceOnRepo".'];
  const problems = unknownKeys('"mock"', mock, ['enforceOnRepo']);
  if (typeof mock.enforceOnRepo !== 'boolean') {
    problems.push('"mock.enforceOnRepo" must be true or false.');
  }
  return problems;
}

/** Parses the text of gates/thresholds.json, or throws a ThresholdsError listing every problem. */
export function parseThresholds(text: string): Thresholds {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (err) {
    throw new ThresholdsError([`the file is not valid JSON (${String(err)}).`]);
  }
  if (!isObject(data)) throw new ThresholdsError(['the file must hold a JSON object.']);
  const problems = [
    ...unknownKeys('the file', data, TOP_LEVEL).map(
      (p) => `${p} Every number belongs under "limits", where the ratchet compares it.`,
    ),
    ...limitsProblems(data.limits),
    ...traceProblems(data.trace),
    ...mockProblems(data.mock),
  ];
  if (problems.length > 0) throw new ThresholdsError(problems);
  return data as unknown as Thresholds;
}

/** Reads <root>/gates/thresholds.json. */
export function readThresholds(root: string): Thresholds {
  const file = join(root, THRESHOLDS_FILE);
  if (!existsSync(file)) throw new ThresholdsError(['the file is missing.']);
  return parseThresholds(readFileSync(file, 'utf8'));
}

/** The named limit. A gate that asks for a limit the file doesn't have fails. */
export function limit(thresholds: Thresholds, id: string): Limit {
  const found = Object.hasOwn(thresholds.limits, id) ? thresholds.limits[id] : undefined;
  if (!found) throw new ThresholdsError([`there is no limit named "${id}".`]);
  return found;
}

/** Whether a measurement passes the limit. A measurement that is not a number never passes. */
export function meets(limit: Limit, measured: number): boolean {
  if (!Number.isFinite(measured)) return false;
  return limit.direction === 'min' ? measured >= limit.value : measured <= limit.value;
}
