import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkCodesize } from '../scripts/codesize.ts';
import { type Files, gitRepo } from './git-repo.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const SCRIPT = join(ROOT, 'gates', 'scripts', 'codesize.ts');
const THRESHOLDS = readFileSync(join(ROOT, 'gates', 'thresholds.json'), 'utf8');

/** A copy of the real gates/thresholds.json, with some fields of some limits changed. */
function thresholdsWith(changes: Record<string, Record<string, unknown>>): string {
  const data = JSON.parse(THRESHOLDS);
  for (const [id, fields] of Object.entries(changes)) {
    data.limits[id] = { ...data.limits[id], ...fields };
  }
  return JSON.stringify(data, null, 2);
}

/** A repository with the real thresholds file, unless `thresholds` replaces it. */
function project(files: Files, options: { thresholds?: string; untracked?: Files } = {}): string {
  const { thresholds = THRESHOLDS, untracked = {} } = options;
  return gitRepo({ 'gates/thresholds.json': thresholds, ...files }, untracked);
}

const problemsOf = (files: Files) => checkCodesize(project(files)).problems;

/** `count` lines of statements, indented by `indent`. */
const statements = (count: number, indent = '  ') =>
  Array.from({ length: count }, (_, i) => `${indent}void ${i};`);

/** A function declaration spanning exactly `lines` lines, braces included. */
const functionOf = (lines: number, name = 'f') =>
  [`export function ${name}() {`, ...statements(lines - 2), '}', ''].join('\n');

/** A file of exactly `lines` lines. */
const fileOf = (lines: number) =>
  `${Array.from({ length: lines }, (_, i) => `export const v${i} = ${i};`).join('\n')}\n`;

describe('checkCodesize functions', () => {
  it('passes a 40-line function', () => {
    expect(problemsOf({ 'src/lib/a.ts': functionOf(40) })).toEqual([]);
  });

  it('fails a 41-line function, naming the file, the line and the function', () => {
    const problems = problemsOf({ 'src/lib/a.ts': `// one\n// two\n${functionOf(41, 'tooLong')}` });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('src/lib/a.ts:3');
    expect(problems[0]).toContain('tooLong');
    expect(problems[0]).toContain('41');
    expect(problems[0]).toContain('40');
  });

  // Each body spans 41 lines from the function's first line to its last.
  const body = statements(39, '    ').join('\n');
  it.each([
    ['a function declaration', `export function named() {\n${body}\n}`, 'named'],
    ['an async function', `export async function named() {\n${body}\n}`, 'named'],
    ['a generator', `export function* named() {\n${body}\n}`, 'named'],
    ['a function expression', `export const named = function () {\n${body}\n};`, 'named'],
    ['an arrow function', `export const named = () => {\n${body}\n};`, 'named'],
    ['a callback', `[1].map((n) => {\n${body}\n});`, 'arrow function'],
    ['an anonymous default export', `export default function () {\n${body}\n}`, 'anonymous'],
    ['a method', `export class C {\n  named() {\n${body}\n  }\n}`, 'named'],
    ['a static method', `export class C {\n  static named() {\n${body}\n  }\n}`, 'named'],
    ['a constructor', `export class C {\n  constructor() {\n${body}\n  }\n}`, 'constructor'],
    ['a getter', `export class C {\n  get named() {\n${body}\n  }\n}`, 'named'],
    ['a setter', `export class C {\n  set named(v: number) {\n${body}\n  }\n}`, 'named'],
    ['a class static block', `export class C {\n  static {\n${body}\n  }\n}`, 'static block'],
    ['an object method', `export const o = {\n  named() {\n${body}\n  },\n};`, 'named'],
    ['an object arrow', `export const o = {\n  named: () => {\n${body}\n  },\n};`, 'named'],
    ['a class field arrow', `export class C {\n  named = () => {\n${body}\n  };\n}`, 'named'],
  ])('measures %s', (_kind, code, name) => {
    const problems = problemsOf({ 'src/lib/a.ts': `${code}\n` });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(name);
    expect(problems[0]).toContain('41');
  });

  it('counts a nested function in its own length and in its parent', () => {
    const inner = `  const inner = () => {\n${statements(39, '    ').join('\n')}\n  };`;
    const code = `export function outer() {\n${inner}\n  return inner;\n}\n`;
    const problems = problemsOf({ 'src/lib/a.ts': code });
    expect(problems).toHaveLength(2);
    expect(problems.join('\n')).toContain('outer');
    expect(problems.join('\n')).toContain('inner');
  });

  it('counts blank lines and comments inside a function, but not comments above it', () => {
    const above = '/**\n * Documentation.\n * More documentation.\n */\n// A comment.\n';
    const fits = `${above}export function f() {\n  // inside\n\n${statements(36).join('\n')}\n}\n`;
    expect(problemsOf({ 'src/lib/a.ts': fits })).toEqual([]);
    const over = `${above}export function f() {\n  // inside\n\n${statements(37).join('\n')}\n}\n`;
    expect(problemsOf({ 'src/lib/a.ts': over })).toHaveLength(1);
  });

  it('does not measure signatures without a body', () => {
    const signatures = statements(45, '  ').map((_, i) => `  m${i}(): void;`);
    const code = [
      `export interface Big {\n${signatures.join('\n')}\n}`,
      `export abstract class A {\n${signatures.map((s) => `  abstract ${s.trim()}`).join('\n')}\n}`,
      `export type Fn = (\n${statements(45, '  ')
        .map((_, i) => `  a${i}: number,`)
        .join('\n')}\n) => void;`,
      'export function over(a: string): string;',
      'export function over(a: number): number;',
      'export function over(a: unknown) {\n  return a;\n}',
      'export declare function declared(): void;',
    ].join('\n');
    expect(problemsOf({ 'src/lib/a.ts': `${code}\n` })).toEqual([]);
  });

  it.each(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.d.ts'])(
    'measures functions in %s files',
    (extension) => {
      const problems = problemsOf({ [`src/lib/a${extension}`]: functionOf(41) });
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain(`src/lib/a${extension}`);
    },
  );

  it('measures a component that returns JSX', () => {
    const markup = Array.from({ length: 38 }, (_, i) => `      <p>${i}</p>`).join('\n');
    const code = `export function View() {\n  return (\n    <div>\n${markup}\n    </div>\n  );\n}\n`;
    expect(problemsOf({ 'src/lib/view.tsx': code })).toHaveLength(1);
  });
});

describe('checkCodesize files', () => {
  it('passes a 300-line file and fails a 301-line file, naming it', () => {
    expect(problemsOf({ 'src/lib/a.ts': fileOf(300) })).toEqual([]);
    const problems = problemsOf({ 'src/lib/a.ts': fileOf(301) });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('src/lib/a.ts');
    expect(problems[0]).toContain('301');
    expect(problems[0]).toContain('300');
  });

  it('counts the lines of a JSON file, which has no functions', () => {
    const json = (n: number) => `[\n${Array.from({ length: n - 2 }, () => '  0').join(',\n')}\n]\n`;
    expect(problemsOf({ 'src/lib/data.json': json(300) })).toEqual([]);
    expect(problemsOf({ 'src/lib/data.json': json(301) })).toEqual([
      expect.stringContaining('src/lib/data.json'),
    ]);
  });

  it.each([
    'src/lib/a.astro',
    'src/lib/notes.md',
    'src/lib/data.txt',
    'src/lib/.gitkeep',
    'src/lib/Makefile',
  ])('fails on %s, a file it cannot measure', (file) => {
    const problems = problemsOf({ [file]: 'x\n' });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(file);
  });

  it('measures every directory under src/lib/', () => {
    expect(problemsOf({ 'src/lib/a/b/c/d.ts': functionOf(41) })).toHaveLength(1);
  });

  it('measures only src/lib/', () => {
    const long = `${functionOf(41)}${fileOf(300)}`;
    const files = {
      'src/pages/a.ts': long,
      'src/components/a.ts': long,
      'src/library/a.ts': long,
      'src/a.ts': long,
      'tests/lib/a.ts': long,
      'gates/scripts/a.ts': long,
      'lib/a.ts': long,
    };
    expect(problemsOf(files)).toEqual([]);
  });

  it('measures new files git would add, and committed files that .gitignore matches', () => {
    const root = project(
      { '.gitignore': 'src/lib/ignored*\n', 'src/lib/ignored-but-committed.ts': functionOf(41) },
      { untracked: { 'src/lib/new.ts': functionOf(41), 'src/lib/ignored-new.ts': functionOf(41) } },
    );
    const problems = checkCodesize(root).problems.join('\n');
    expect(problems).toContain('src/lib/new.ts');
    expect(problems).toContain('src/lib/ignored-but-committed.ts');
    expect(problems).not.toContain('src/lib/ignored-new.ts');
  });

  it('passes when src/lib/ has no files, and says nothing was measured', () => {
    const result = checkCodesize(project({ 'src/pages/a.ts': functionOf(41) }));
    expect(result.problems).toEqual([]);
    expect(result.files).toBe(0);
    expect(result.functions).toBe(0);
  });

  it('reports the largest file and the longest function', () => {
    const result = checkCodesize(
      project({ 'src/lib/a.ts': fileOf(12), 'src/lib/b.ts': `${functionOf(7, 'g')}${fileOf(3)}` }),
    );
    expect(result.files).toBe(2);
    expect(result.functions).toBe(1);
    expect(result.largestFile).toEqual({ file: 'src/lib/a.ts', lines: 12 });
    expect(result.longestFunction).toEqual({ file: 'src/lib/b.ts', line: 1, name: 'g', lines: 7 });
  });
});

describe('checkCodesize limits', () => {
  const atTheLimits = { 'src/lib/a.ts': functionOf(40), 'src/lib/b.ts': fileOf(300) };

  it('reads its limits from thresholds.json: lowering one in a copy fails a passing fixture', () => {
    expect(checkCodesize(project(atTheLimits)).problems).toEqual([]);
    const lowerFunction = thresholdsWith({ 'codesize.functionLines': { value: 39 } });
    expect(checkCodesize(project(atTheLimits, { thresholds: lowerFunction })).problems).toEqual([
      expect.stringContaining('src/lib/a.ts'),
    ]);
    const lowerFile = thresholdsWith({ 'codesize.fileLines': { value: 299 } });
    expect(checkCodesize(project(atTheLimits, { thresholds: lowerFile })).problems).toEqual([
      expect.stringContaining('src/lib/b.ts'),
    ]);
  });

  it('uses the value in the file, not a built-in one', () => {
    const higher = thresholdsWith({
      'codesize.functionLines': { value: 41 },
      'codesize.fileLines': { value: 301 },
    });
    const files = { 'src/lib/a.ts': functionOf(41), 'src/lib/b.ts': fileOf(301) };
    expect(checkCodesize(project(files, { thresholds: higher })).problems).toEqual([]);
    expect(checkCodesize(project(files)).problems).toHaveLength(2);
  });

  it('only warns about a limit marked blocking: false', () => {
    const warnOnly = thresholdsWith({ 'codesize.functionLines': { blocking: false } });
    const result = checkCodesize(
      project({ 'src/lib/a.ts': functionOf(41) }, { thresholds: warnOnly }),
    );
    expect(result.problems).toEqual([]);
    expect(result.warnings).toEqual([expect.stringContaining('src/lib/a.ts')]);
  });

  it('fails when thresholds.json has no codesize limit', () => {
    const data = JSON.parse(THRESHOLDS);
    delete data.limits['codesize.functionLines'];
    const result = checkCodesize(project(atTheLimits, { thresholds: JSON.stringify(data) }));
    expect(result.problems).toEqual([expect.stringContaining('codesize.functionLines')]);
  });

  it('fails when thresholds.json is malformed', () => {
    const result = checkCodesize(project(atTheLimits, { thresholds: '{}' }));
    expect(result.problems).toEqual(
      expect.arrayContaining([expect.stringContaining('thresholds.json')]),
    );
  });
});

describe('codesize.ts as the G-CODESIZE gate', () => {
  const run = (root: string) => {
    const resultFile = join(root, 'result.json');
    const out = spawnSync(process.execPath, [SCRIPT], {
      cwd: root,
      env: { ...process.env, GATE_RESULT: resultFile },
      encoding: 'utf8',
    });
    return { ...out, result: JSON.parse(readFileSync(resultFile, 'utf8')) };
  };

  it('exits 0 and records the largest file and longest function for the gate report', () => {
    const { status, stdout, result } = run(project({ 'src/lib/a.ts': functionOf(25, 'g') }));
    expect(status).toBe(0);
    expect(stdout).toContain('PASS');
    expect(result).toMatchObject({
      value: 'largest file 25/300 lines, longest function 25/40 lines',
      metrics: { files: 1, functions: 1, largestFileLines: 25, longestFunctionLines: 25 },
      problems: [],
    });
  });

  it('exits 1 and lists the problems when the gate fails', () => {
    const { status, stdout, result } = run(project({ 'src/lib/a.ts': functionOf(41, 'tooLong') }));
    expect(status).toBe(1);
    expect(stdout).toContain('FAIL');
    expect(stdout).toContain('tooLong');
    expect(result.problems).toEqual([expect.stringContaining('tooLong')]);
  });

  it('says so when there is nothing to measure', () => {
    const { status, result } = run(project({}));
    expect(status).toBe(0);
    expect(result.value).toBe('no files in src/lib/');
  });
});
