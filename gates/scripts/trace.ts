// G-TRACE: traceability. Owner-controlled (whitepaper §2.4, §6.1; ADR-0003, ADR-0004).
//
// Every requirement in docs/requirements.yml whose milestone is in trace.enforcedMilestones
// (gates/thresholds.json) must have at least one Gherkin scenario in features/ tagged with its
// ID. Every tag shaped like a requirement ID must name one in requirements.yml. Coverage of all
// requirements is reported whatever is enforced.
//
//   node gates/scripts/trace.ts     run by G-TRACE from the repo root; writes $GATE_RESULT

import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AstBuilder, compile, GherkinClassicTokenMatcher, Parser } from '@cucumber/gherkin';
import { parseDocument } from 'yaml';
import { readThresholds, THRESHOLDS_FILE, ThresholdsError } from './thresholds.ts';

const REQUIREMENTS_FILE = 'docs/requirements.yml';
const FEATURES_DIR = 'features';

/** The milestones in whitepaper §8. */
export const MILESTONES = ['M0', 'M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'MX'];
const FIELDS = ['id', 'title', 'summary', 'milestone'];
const REQUIREMENT_ID = /^R-[A-Z]+-[0-9]+$/;
/** Tags G-TRACE checks. Case-insensitive, so a typo such as @r-cnt-01 is caught (ADR-0004). */
const REQUIREMENT_TAG = /^@R-/i;

interface Requirement {
  id: string;
  milestone: string;
}

export interface MilestoneCoverage {
  covered: number;
  total: number;
  enforced: boolean;
}

export interface TraceResult {
  /** Empty when the gate passes. */
  problems: string[];
  /** Requirements in requirements.yml. */
  total: number;
  /** Requirements with at least one scenario, in file order. */
  covered: string[];
  enforcedMilestones: string[];
  /** Milestones that have requirements, in §8 order. */
  byMilestone: Record<string, MilestoneCoverage>;
}

type Data = Record<string, unknown>;
const isObject = (v: unknown): v is Data =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

// ── docs/requirements.yml ──────────────────────────────────────────────────────────────────

function entryProblems(entry: unknown, index: number): string[] {
  const id = isObject(entry) && isText(entry.id) ? ` (${entry.id})` : '';
  const at = `${REQUIREMENTS_FILE}: requirement ${index + 1}${id}`;
  if (!isObject(entry)) return [`${at} must be a mapping with ${FIELDS.join(', ')}.`];
  const problems = FIELDS.filter((f) => !isText(entry[f])).map(
    (f) => `${at}: "${f}" must be non-empty text.`,
  );
  if (isText(entry.id) && !REQUIREMENT_ID.test(entry.id)) {
    problems.push(`${at}: "${entry.id}" is not shaped like a requirement ID, such as R-CNT-01.`);
  }
  if (isText(entry.milestone) && !MILESTONES.includes(entry.milestone)) {
    problems.push(
      `${at}: milestone "${entry.milestone}" is not one of §8's milestones (${MILESTONES.join(', ')}).`,
    );
  }
  return problems;
}

function duplicateProblems(entries: unknown[]): string[] {
  const seen = new Map<string, number[]>();
  entries.forEach((entry, i) => {
    if (isObject(entry) && isText(entry.id))
      seen.set(entry.id, [...(seen.get(entry.id) ?? []), i + 1]);
  });
  return [...seen]
    .filter(([, at]) => at.length > 1)
    .map(([id, at]) => `${REQUIREMENTS_FILE}: duplicate id ${id} (requirements ${at.join(', ')}).`);
}

function totalProblems(total: unknown, count: number): string[] {
  if (!Number.isInteger(total)) return [`${REQUIREMENTS_FILE}: "total" must be a whole number.`];
  if (total === count) return [];
  return [`${REQUIREMENTS_FILE}: "total" is ${total}, but the file lists ${count} requirements.`];
}

function isValid(entry: unknown): entry is Requirement {
  return isObject(entry) && entryProblems(entry, 0).length === 0;
}

/** Parses requirements.yml. Requirements with problems are reported and left out. */
export function parseRequirements(text: string): {
  requirements: Requirement[];
  problems: string[];
} {
  const doc = parseDocument(text, { uniqueKeys: true, prettyErrors: true });
  if (doc.errors.length > 0) {
    const errors = doc.errors.map((e) => e.message.trim()).join('\n');
    return { requirements: [], problems: [`${REQUIREMENTS_FILE} is not valid YAML:\n${errors}`] };
  }
  const data: unknown = doc.toJS();
  if (!isObject(data) || !Array.isArray(data.requirements)) {
    const problem = `${REQUIREMENTS_FILE}: "requirements" must be a list of requirements.`;
    return { requirements: [], problems: [problem] };
  }
  const entries: unknown[] = data.requirements;
  const problems = [
    ...entries.flatMap(entryProblems),
    ...duplicateProblems(entries),
    ...totalProblems(data.total, entries.length),
  ];
  const requirements = entries
    .filter(isValid)
    .map(({ id, milestone }) => ({ id, milestone }))
    .filter((r, i, all) => all.findIndex((other) => other.id === r.id) === i);
  return { requirements, problems };
}

// ── features/**/*.feature ──────────────────────────────────────────────────────────────────

type GherkinDocument = ReturnType<InstanceType<typeof Parser>['parse']>;
type Feature = NonNullable<GherkinDocument['feature']>;
type Scenario = NonNullable<Feature['children'][number]['scenario']>;
type Tag = Feature['tags'][number];

interface FeatureScan {
  /** The tags of each scenario that runs, inherited ones included (Gherkin pickles). */
  scenarios: string[][];
  /** Every tag written in the file, with where it is. */
  tags: { name: string; where: string; line: number }[];
  problems: string[];
}

function scenarioTags(scenario: Scenario): Tag[] {
  return [...scenario.tags, ...scenario.examples.flatMap((examples) => examples.tags)];
}

function writtenTags(feature: Feature): Tag[] {
  return [
    ...feature.tags,
    ...feature.children.flatMap((child) => [
      ...(child.scenario ? scenarioTags(child.scenario) : []),
      ...(child.rule?.tags ?? []),
      ...(child.rule?.children ?? []).flatMap((c) => (c.scenario ? scenarioTags(c.scenario) : [])),
    ]),
  ];
}

function scanFeature(root: string, file: string): FeatureScan {
  let next = 0;
  const newId = () => String(next++);
  try {
    const parser = new Parser(new AstBuilder(newId), new GherkinClassicTokenMatcher());
    const doc = parser.parse(readFileSync(join(root, file), 'utf8'));
    const scenarios = compile(doc, file, newId).map((pickle) => pickle.tags.map((t) => t.name));
    const tags = (doc.feature ? writtenTags(doc.feature) : [])
      .map((t) => ({ name: t.name, where: `${file}:${t.location.line}`, line: t.location.line }))
      .sort((a, b) => a.line - b.line);
    return { scenarios, tags, problems: [] };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    return { scenarios: [], tags: [], problems: [`${file} is not valid Gherkin: ${reason}`] };
  }
}

/** Every .feature file under features/, as repo-relative paths, sorted. */
function featureFiles(root: string): string[] {
  const dir = join(root, FEATURES_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((path) => path.endsWith('.feature'))
    .map((path) => `${FEATURES_DIR}/${path.split('\\').join('/')}`)
    .sort();
}

// ── The check ──────────────────────────────────────────────────────────────────────────────

function readRequirements(root: string) {
  const file = join(root, REQUIREMENTS_FILE);
  if (!existsSync(file))
    return { requirements: [], problems: [`${REQUIREMENTS_FILE} is missing.`] };
  return parseRequirements(readFileSync(file, 'utf8'));
}

function readEnforced(root: string): { enforced: string[]; problems: string[] } {
  try {
    const enforced = readThresholds(root).trace.enforcedMilestones;
    const unknown = enforced.filter((m) => !MILESTONES.includes(m));
    const problems = unknown.map(
      (m) =>
        `${THRESHOLDS_FILE}: trace.enforcedMilestones names "${m}", which is not one of §8's milestones (${MILESTONES.join(', ')}).`,
    );
    return { enforced, problems };
  } catch (err) {
    if (!(err instanceof ThresholdsError)) throw err;
    return { enforced: [], problems: err.problems.map((p) => `${THRESHOLDS_FILE}: ${p}`) };
  }
}

function coverageByMilestone(
  requirements: Requirement[],
  covered: Set<string>,
  enforced: string[],
): Record<string, MilestoneCoverage> {
  const result: Record<string, MilestoneCoverage> = {};
  for (const milestone of MILESTONES) {
    const due = requirements.filter((r) => r.milestone === milestone);
    if (due.length === 0) continue;
    const done = due.filter((r) => covered.has(r.id)).length;
    result[milestone] = {
      covered: done,
      total: due.length,
      enforced: enforced.includes(milestone),
    };
  }
  return result;
}

/** Runs G-TRACE's checks on the repository at root. */
export function checkTrace(root: string): TraceResult {
  const { requirements, problems } = readRequirements(root);
  const { enforced, problems: thresholdProblems } = readEnforced(root);
  const scans = featureFiles(root).map((file) => scanFeature(root, file));
  const ids = new Set(requirements.map((r) => r.id));
  const tagged = new Set(scans.flatMap((s) => s.scenarios.flat()));
  const covered = requirements.filter((r) => tagged.has(`@${r.id}`)).map((r) => r.id);
  const unknownTags = scans
    .flatMap((s) => s.tags)
    .filter((t) => REQUIREMENT_TAG.test(t.name) && !ids.has(t.name.slice(1)))
    .map((t) => `${t.where}: tag ${t.name} names no requirement in ${REQUIREMENTS_FILE}.`);
  const missing = requirements
    .filter((r) => enforced.includes(r.milestone) && !covered.includes(r.id))
    .map(
      (r) =>
        `${r.id} is due by ${r.milestone}, which is enforced, but no scenario in ${FEATURES_DIR}/ is tagged @${r.id}.`,
    );
  return {
    problems: [
      ...problems,
      ...thresholdProblems,
      ...scans.flatMap((s) => s.problems),
      ...unknownTags,
      ...missing,
    ],
    total: requirements.length,
    covered,
    enforcedMilestones: enforced,
    byMilestone: coverageByMilestone(requirements, new Set(covered), enforced),
  };
}

// ── The gate ───────────────────────────────────────────────────────────────────────────────

function report(result: TraceResult, value: string): string {
  const lines = [`trace: ${value} requirements have at least one tagged scenario.`];
  for (const [milestone, c] of Object.entries(result.byMilestone)) {
    lines.push(
      `  ${milestone.padEnd(3)} ${`${c.covered}/${c.total}`.padStart(5)}${c.enforced ? '  enforced' : ''}`,
    );
  }
  const enforced = result.enforcedMilestones.join(', ') || 'none';
  lines.push(`Enforced milestones (gates/thresholds.json): ${enforced}.`);
  if (result.problems.length === 0) {
    lines.push('trace: PASS. Every requirement due by an enforced milestone has a scenario.');
  } else {
    lines.push(`trace: FAIL. ${result.problems.length} problem(s):`);
    lines.push(...result.problems.map((p) => `  - ${p.replaceAll('\n', '\n    ')}`));
  }
  return `${lines.join('\n')}\n`;
}

function main(): number {
  const result = checkTrace(process.cwd());
  const value = `${result.covered.length}/${result.total}`;
  process.stdout.write(report(result, value));
  const resultFile = process.env.GATE_RESULT;
  if (resultFile) {
    const { covered, total, enforcedMilestones, byMilestone, problems } = result;
    const gateResult = {
      value,
      metrics: { covered: covered.length, total },
      enforcedMilestones,
      byMilestone,
      covered,
      problems,
    };
    writeFileSync(resultFile, `${JSON.stringify(gateResult, null, 2)}\n`);
  }
  return result.problems.length === 0 ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip main() and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = main();
}
