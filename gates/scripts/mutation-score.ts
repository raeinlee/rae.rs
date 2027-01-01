// G-MUT: mutation testing. Owner-controlled (whitepaper §2.4, §6.1; ADR-0007).
//
//   node gates/scripts/mutation-score.ts   run from the repo root; writes $GATE_RESULT
//
// Runs Stryker with gates/stryker.config.json on the four protocol folders, the signer (ADR-0151)
// and the two files that keep private data out of the site (ADR-0126). CI runs it nightly, every mutant again; a local
// `--only G-MUT` and G-SELF run it incrementally. Then it fails when:
// - an area's mutation score is below its limit in gates/thresholds.json: crypto, snapshot, chain,
//   ec and signer at 90; the two privacy files ("other") at 80;
// - a mutated folder holds code and no score, so one can't drop out of the run unseen (ADR-0151);
// - a single file's score is below its area's limit, so a well-tested area can't hide a weak file
//   (ADR-0119);
// - a comment under src/ or signer/ that switches Stryker mutants off has no entry in gates/equivalent-mutants.md (§2.4),
//   or that file holds a malformed entry.
// It lists every surviving mutant, and how many results Stryker reused from its incremental file.
//
// An undetected result is never reused (ADR-0052). Stryker's incremental mode can keep a mutant
// "Survived" after new tests kill it. So when the incremental run leaves any mutant Survived or
// NoCoverage, the gate runs Stryker again with --force on just the files that hold one, and
// judges that run's report: Stryker carries the other files' results into it. Killed results may
// still be reused. The nightly profile already runs every mutant with --force, so it never re-runs.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { isOwnTest } from './coverage-scope.ts';
import { lineAt, lineStarts, repoFiles, scriptKindOf } from './source-files.ts';
import { commentsIn } from './suppress.ts';
import { limit, meets, readThresholds, type Thresholds } from './thresholds.ts';

export const STRYKER_CONFIG = 'gates/stryker.config.json';
export const REPORT_FILE = 'reports/mutation/mutation.json';
export const EQUIVALENT_FILE = 'gates/equivalent-mutants.md';

/** The folders that are mutated (§6.1, ADR-0126, ADR-0151); a test keeps Stryker's list equal. */
export const AREA_FOLDERS = {
  crypto: 'src/lib/crypto/',
  snapshot: 'src/lib/snapshot/',
  chain: 'src/lib/chain/',
  ec: 'src/lib/ec/',
  signer: 'signer/',
} as const;
const AREAS = Object.keys(AREA_FOLDERS) as (keyof typeof AREA_FOLDERS)[];
/** The files mutated outside them, area "other": a privacy leak can't be undone. */
export const PRIVACY_FILES = ['src/lib/content/redaction.ts', 'src/lib/content/prepare.ts'];
export type Area = keyof typeof AREA_FOLDERS | 'other';

/** The area a repo-relative file belongs to, or null for a file that isn't mutated. */
export function areaOf(file: string): Area | null {
  if (PRIVACY_FILES.includes(file)) return 'other';
  if (isOwnTest(file)) return null;
  return AREAS.find((area) => file.startsWith(AREA_FOLDERS[area])) ?? null;
}

/** The parts of Stryker's JSON report (mutation-testing-report-schema) the gate reads. */
export interface MutationReport {
  files: Record<
    string,
    {
      mutants: {
        mutatorName: string;
        status: string;
        replacement?: string;
        location: { start: { line: number } };
      }[];
    }
  >;
}

export interface AreaScore {
  area: Area;
  files: number;
  killed: number;
  timeout: number;
  survived: number;
  noCoverage: number;
  ignored: number;
  /** Mutants that didn't compile or crashed at load: not counted in the score. */
  invalid: number;
  /** Detected over valid mutants, in percent; null when the area has no valid mutant. */
  score: number | null;
}

type Counter = Exclude<keyof AreaScore, 'area' | 'files' | 'score'>;

const STATUS: Record<string, Counter> = {
  Killed: 'killed',
  Timeout: 'timeout',
  Survived: 'survived',
  NoCoverage: 'noCoverage',
  Ignored: 'ignored',
  CompileError: 'invalid',
  RuntimeError: 'invalid',
};

const fileOf = (root: string, name: string) =>
  isAbsolute(name) ? relative(root, name).split('\\').join('/') : name;

const emptyScore = (area: Area): AreaScore => ({
  area,
  files: 0,
  killed: 0,
  timeout: 0,
  survived: 0,
  noCoverage: 0,
  ignored: 0,
  invalid: 0,
  score: null,
});

function withScore(s: AreaScore): AreaScore {
  const detected = s.killed + s.timeout;
  const valid = detected + s.survived + s.noCoverage;
  return { ...s, score: valid === 0 ? null : (detected / valid) * 100 };
}

/** Each area's counts and score, in the order of AREAS, then "other". */
export function scoreAreas(root: string, report: MutationReport): AreaScore[] {
  const byArea = new Map<Area, AreaScore>();
  for (const [name, { mutants }] of Object.entries(report.files)) {
    const area = areaOf(fileOf(root, name));
    if (area === null) continue;
    const score = byArea.get(area) ?? emptyScore(area);
    score.files += 1;
    for (const { status } of mutants) {
      const counter = STATUS[status];
      if (counter) score[counter] += 1;
    }
    byArea.set(area, score);
  }
  return [...AREAS, 'other' as const].flatMap((area) => {
    const score = byArea.get(area);
    return score ? [withScore(score)] : [];
  });
}

// Down to two decimals; the nudge undoes floating-point error (18.4 is not shown as 18.39).
const round = (n: number) => Math.floor(n * 100 + 1e-9) / 100;

const areaLabel = (area: Area) =>
  area === 'other' ? PRIVACY_FILES.join(' and ') : AREA_FOLDERS[area];

/** Folders that hold code Stryker scored none of: a lost pattern or test run, never a pass (ADR-0151). */
function unscoredProblems(root: string, scores: AreaScore[]): string[] {
  const scored = new Set(scores.filter(({ score }) => score !== null).map(({ area }) => area));
  const code = repoFiles(root, Object.values(AREA_FOLDERS)).filter(
    (file) => scriptKindOf(file) !== undefined && !/\.d\.[cm]?ts$/.test(file),
  );
  return AREAS.filter(
    (area) => !scored.has(area) && code.some((file) => areaOf(file) === area),
  ).map((area) => `${areaLabel(area)} holds code, but Stryker gave it no score.`);
}

/** Areas whose score is below their limit. An area with no score passes. */
export function scoreProblems(scores: AreaScore[], thresholds: Thresholds): string[] {
  return scores.flatMap(({ area, score }) => {
    const id = `mutation.${area}`;
    const needed = limit(thresholds, id);
    if (score === null || meets(needed, score)) return [];
    return [`${areaLabel(area)}: mutation score ${round(score)} is below ${needed.value} (${id}).`];
  });
}

/** Files whose own score is below their area's limit, by file (ADR-0119). No valid mutant passes. */
export function fileProblems(
  root: string,
  report: MutationReport,
  thresholds: Thresholds,
): string[] {
  return Object.entries(report.files)
    .map(([name, file]) => ({ name: fileOf(root, name), file }))
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap(({ name, file }) =>
      scoreAreas(root, { files: { [name]: file } }).flatMap(({ area, score }) => {
        const id = `mutation.${area}`;
        const needed = limit(thresholds, id);
        if (score === null || meets(needed, score)) return [];
        return [
          `${name}: mutation score ${round(score)} is below ${needed.value} (${id}, per file).`,
        ];
      }),
    );
}

export interface Survivor {
  file: string;
  line: number;
  mutator: string;
  replacement: string;
  status: string;
}

/** Mutants no test caught: survived, or not covered by any test. By file, then line. */
export function survivors(root: string, report: MutationReport): Survivor[] {
  return Object.entries(report.files)
    .flatMap(([name, { mutants }]) =>
      mutants
        .filter(({ status }) => status === 'Survived' || status === 'NoCoverage')
        .map((m) => ({
          file: fileOf(root, name),
          line: m.location.start.line,
          mutator: m.mutatorName,
          replacement: m.replacement ?? '',
          status: m.status,
        })),
    )
    .sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
}

/** The measured scores, named like their limits, for the ratchet. Areas with no score are left out. */
export function mutationMetrics(scores: AreaScore[]): Record<string, number> {
  return Object.fromEntries(
    scores.flatMap(({ area, score }) =>
      score === null ? [] : [[`mutation.${area}`, round(score)]],
    ),
  );
}

export interface DisableComment {
  file: string;
  line: number;
  /** Lower case, as Stryker compares them; "all" for every mutator. */
  mutators: string[];
}

/** Stryker's directive, matched anywhere in a comment and in any letter case (stricter than Stryker). */
const DISABLE = /\bStryker\s+disable(?:\s+next-line)?\s+([a-z][a-z, ]*)/i;

/** The comments in a JavaScript or TypeScript file that switch Stryker mutants off. */
export function disableCommentsIn(file: string, text: string): DisableComment[] {
  const starts = lineStarts(text);
  return commentsIn(file, text, scriptKindOf(file) ?? ts.ScriptKind.TS).flatMap((comment) => {
    const match = DISABLE.exec(comment.text);
    if (!match) return [];
    const mutators = String(match[1])
      .split(',')
      .map((m) => m.trim().toLowerCase())
      .filter((m) => m !== '');
    return [{ file, line: lineAt(starts, comment.start + match.index), mutators }];
  });
}

export interface EquivalentEntry {
  file: string;
  /** Lower case; "all" for every mutator. */
  mutators: string[];
  reason: string;
}

const ENTRY = /^###\s+(\S+):\s+(.+?)\s*$/;
const HEADING = /^#{1,6}\s/;
const FENCE = /^\s*```/;

/** The lines outside fenced code blocks, so an example entry in a block is not an entry. */
function outsideCodeBlocks(lines: string[]): string[] {
  let fenced = false;
  return lines.filter((line) => {
    const fence = FENCE.test(line);
    if (fence) fenced = !fenced;
    return !fence && !fenced;
  });
}

function entryFrom(heading: string, body: string[], problems: string[]): EquivalentEntry[] {
  const match = ENTRY.exec(heading);
  if (!match) {
    problems.push(
      `${EQUIVALENT_FILE}: "${heading.trim()}" is not an entry. Write "### <file>: <Mutator>, <Mutator>".`,
    );
    return [];
  }
  const [, file = '', raw = ''] = match;
  const reason = body
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .join(' ');
  if (reason === '') {
    problems.push(`${EQUIVALENT_FILE}: the entry for ${file} (${raw}) gives no reason.`);
  }
  return [{ file, mutators: raw.split(',').map((m) => m.trim().toLowerCase()), reason }];
}

/** Reads gates/equivalent-mutants.md: each level-3 heading outside a code block is an entry. */
export function parseEquivalentMutants(text: string): {
  entries: EquivalentEntry[];
  problems: string[];
} {
  const lines = outsideCodeBlocks(text.split(/\r?\n/));
  const headings = lines.flatMap((line, i) => (HEADING.test(line) ? [i] : []));
  const problems: string[] = [];
  const entries = headings.flatMap((start, k) => {
    const heading = String(lines[start]);
    if (!heading.startsWith('### ')) return [];
    return entryFrom(heading, lines.slice(start + 1, headings[k + 1] ?? lines.length), problems);
  });
  return { entries, problems };
}

/** Disable comments that no entry for the same file covers. */
export function unexplainedDisables(
  comments: DisableComment[],
  entries: EquivalentEntry[],
): string[] {
  return comments.flatMap(({ file, line, mutators }) => {
    const allowed = new Set(entries.filter((e) => e.file === file).flatMap((e) => e.mutators));
    const missing = allowed.has('all') ? [] : mutators.filter((m) => !allowed.has(m));
    if (missing.length === 0) return [];
    return [
      `${file}:${line}: "Stryker disable ${missing.join(', ')}" has no entry in ${EQUIVALENT_FILE} (§2.4).`,
    ];
  });
}

/** Terminal colour codes: ESC, "[", digits and semicolons, "m". */
const COLOUR = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

/** How many mutant results Stryker reused from its incremental file, read from its log. */
export function reusedMutants(log: string): number {
  const plain = log.replace(COLOUR, '');
  const match = /(\d+) of \d+ mutant result\(s\) are reused/.exec(plain);
  return match ? Number(match[1]) : 0;
}

/** How a gate runs Stryker: from the repo root, returning its exit code and everything it printed. */
export type StrykerRunner = (root: string, args: string[]) => { status: number; output: string };

/** Runs the repo's Stryker. */
export const runStryker: StrykerRunner = (root, args) => {
  const cli = join(root, 'node_modules', '@stryker-mutator', 'core', 'bin', 'stryker.js');
  const out = spawnSync(process.execPath, [cli, ...args], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, FORCE_COLOR: '0' },
    maxBuffer: 256 * 1024 * 1024,
  });
  // A null status means Stryker was killed by a signal.
  return { status: out.status ?? 1, output: `${out.stdout}${out.stderr}` };
};

export interface MutationIo {
  root: string;
  /** The gauntlet profile: "nightly" runs every mutant again; any other runs incrementally. */
  profile: string;
  resultFile: string | undefined;
  write: (text: string) => void;
  stryker: StrykerRunner;
}

function disableProblems(root: string): string[] {
  const file = join(root, EQUIVALENT_FILE);
  if (!existsSync(file)) return [`${EQUIVALENT_FILE} is missing.`];
  const { entries, problems } = parseEquivalentMutants(readFileSync(file, 'utf8'));
  const comments = repoFiles(root, ['src', 'signer'])
    .filter((f) => scriptKindOf(f) !== undefined)
    .flatMap((f) => disableCommentsIn(f, readFileSync(join(root, f), 'utf8')));
  return [...problems, ...unexplainedDisables(comments, entries)];
}

function gateValue(scores: AreaScore[], mutants: number, reused: number, rerun: number): string {
  const areas = scores.map(({ area, score }) => `${area} ${score === null ? 'n/a' : round(score)}`);
  const fresh = rerun === 0 ? '' : `; ${rerun} undetected results re-run fresh`;
  return `${areas.join(', ')}; ${mutants} mutants, ${reused} reused${fresh}`;
}

interface StrykerPass {
  status: number;
  output: string;
  report: MutationReport | null;
}

/** Stryker carries old results of files it no longer mutates into its report: leaves them out. */
function inScope(root: string, { files }: MutationReport): MutationReport {
  const kept = Object.entries(files).filter(([name]) => areaOf(fileOf(root, name)) !== null);
  return { files: Object.fromEntries(kept) };
}

/** One Stryker run, with the report it wrote, or null when it wrote none. */
function strykerPass(io: MutationIo, args: string[]): StrykerPass {
  rmSync(join(io.root, 'reports', 'mutation'), { recursive: true, force: true });
  const { status, output } = io.stryker(io.root, ['run', STRYKER_CONFIG, ...args]);
  io.write(output);
  const reportFile = join(io.root, REPORT_FILE);
  const report = existsSync(reportFile)
    ? inScope(io.root, JSON.parse(readFileSync(reportFile, 'utf8')))
    : null;
  return { status, output, report };
}

/** Runs the files that hold an undetected mutant again, every mutant fresh (ADR-0052). */
function rerunFresh(io: MutationIo, undetected: Survivor[]): StrykerPass {
  const files = [...new Set(undetected.map((s) => s.file))];
  io.write(
    `\nmutation: ${undetected.length} undetected results re-run fresh in ${files.join(', ')}.\n`,
  );
  return strykerPass(io, ['--force', '--mutate', files.join(',')]);
}

interface Verdict {
  report: MutationReport;
  status: number;
  reused: number;
  rerun: number;
}

/** Judges the final report and writes the verdict. Returns the exit code: 0 pass, 1 fail. */
function judge(io: MutationIo, { report, status, reused, rerun }: Verdict): number {
  const scores = scoreAreas(io.root, report);
  const mutants = scores.reduce(
    (n, s) => n + s.killed + s.timeout + s.survived + s.noCoverage + s.ignored + s.invalid,
    0,
  );
  const thresholds = readThresholds(io.root);
  const problems = [
    ...(mutants === 0 ? ['Stryker reported no mutants in the files it should mutate.'] : []),
    ...unscoredProblems(io.root, scores),
    ...scoreProblems(scores, thresholds),
    ...fileProblems(io.root, report, thresholds),
    ...disableProblems(io.root),
  ];
  if (status !== 0 && problems.length === 0) problems.push(`Stryker exited with code ${status}.`);
  const value = gateValue(scores, mutants, reused, rerun);
  const left = survivors(io.root, report);
  const lines = [`\nmutation: ${problems.length === 0 ? 'PASS' : 'FAIL'}. ${value}.`];
  lines.push(...problems.map((p) => `  - ${p}`));
  lines.push(
    ...left.map((s) => `    ${s.file}:${s.line} ${s.mutator} → ${s.replacement} (${s.status})`),
  );
  io.write(`${lines.join('\n')}\n`);
  if (io.resultFile) {
    const metrics = mutationMetrics(scores);
    const result = { value, metrics, scores, mutants, reused, rerun, survivors: left, problems };
    writeFileSync(io.resultFile, JSON.stringify(result, null, 2));
  }
  return problems.length === 0 ? 0 : 1;
}

/** Runs Stryker and judges its report. Returns the exit code: 0 pass, 1 fail. */
export function mutationGate(io: MutationIo): number {
  mkdirSync(join(io.root, '.cache', 'state'), { recursive: true });
  const nightly = io.profile === 'nightly';
  const first = strykerPass(io, nightly ? ['--force'] : []);
  const undetected = first.report && !nightly ? survivors(io.root, first.report) : [];
  const final = undetected.length === 0 ? first : rerunFresh(io, undetected);
  const status = first.status || final.status;
  if (!final.report) {
    io.write(`\nmutation: FAIL. Stryker wrote no ${REPORT_FILE} (exit code ${status}).\n`);
    return 1;
  }
  const reused = reusedMutants(first.output);
  return judge(io, { report: final.report, status, reused, rerun: undetected.length });
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = mutationGate({
    root: process.cwd(),
    profile: process.env.GAUNTLET_PROFILE ?? 'pr',
    resultFile: process.env.GATE_RESULT,
    write: (text) => process.stdout.write(text),
    stryker: runStryker,
  });
}
