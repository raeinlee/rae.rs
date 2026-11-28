import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkSuppress } from '../scripts/suppress.ts';
import { type Files, gitRepo } from './git-repo.ts';

// Markers appear only inside strings in this file: in JS and TS files the gate reads comments.

const SCRIPT = join(import.meta.dirname, '..', 'scripts', 'suppress.ts');
const ADRS: Files = { 'docs/adr/0007-allowed.md': '# ADR-0007: An allowed suppression\n' };

const project = (files: Files, untracked: Files = {}) => gitRepo({ ...ADRS, ...files }, untracked);
const problemsOf = (files: Files) => checkSuppress(project(files)).problems;

/** Where each kind of file puts a comment line, around `line`, so the file is well formed. */
function fileWith(path: string, line: string): string {
  if (/\.(astro)$/.test(path)) return `---\nconst a = 1;\n---\n${line}\n<p>{a}</p>\n`;
  if (/\.(md|mdx)$/.test(path)) return `---\nmock: true\n---\n\n${line}\n\nText.\n`;
  if (/\.(css)$/.test(path)) return `${line}\na {\n  color: red;\n}\n`;
  if (/\.(html|svg|ya?ml|json|jsonc|sh|txt)$/.test(path)) return `${line}\n`;
  return `${line}\nexport const a = 1;\n`;
}

// Each line holds "%" where a reason goes: "ADR-0007" to pass, ordinary words to fail.
const FORMS: [marker: string, path: string, line: string][] = [
  ['@ts-ignore', 'src/a.ts', '// @ts-ignore %'],
  ['@ts-ignore', 'src/a.ts', '/* @ts-ignore % */'],
  ['@ts-expect-error', 'src/a.ts', '// @ts-expect-error %'],
  ['@ts-nocheck', 'src/a.ts', '// @ts-nocheck %'],
  ['@ts-nocheck', 'scripts/a.mjs', '// @ts-nocheck %'],
  ['@ts-ignore', 'src/pages/a.astro', '<!-- @ts-ignore % -->'],
  ['biome-ignore', 'src/a.ts', '// biome-ignore lint/suspicious/noExplicitAny: %'],
  ['biome-ignore', 'src/a.ts', '// biome-ignore format: %'],
  ['biome-ignore', 'src/a.ts', '// biome-ignore lint/plugin/no-disabled-tests: %'],
  ['biome-ignore-all', 'src/a.ts', '// biome-ignore-all lint: %'],
  ['biome-ignore-start', 'src/a.ts', '// biome-ignore-start lint/style: %'],
  ['biome-ignore-end', 'src/a.ts', '// biome-ignore-end lint/style: %'],
  ['biome-ignore', 'src/a.tsx', 'export const A = () => <div>{/* biome-ignore lint: % */}</div>;'],
  ['biome-ignore', 'src/styles/a.css', '/* biome-ignore lint/style: % */'],
  ['biome-ignore', 'src/data.jsonc', '// biome-ignore lint: %'],
  ['v8 ignore', 'src/a.ts', '/* v8 ignore next -- % */'],
  ['v8 ignore', 'src/a.ts', '/* v8 ignore next 3 -- @preserve % */'],
  ['v8 ignore', 'src/a.ts', '/* v8 ignore start -- % */'],
  ['v8 ignore', 'src/a.ts', '/* v8 ignore stop -- % */'],
  ['v8 ignore', 'src/a.ts', '/* v8 ignore if -- % */'],
  ['v8 ignore', 'src/a.ts', '/* v8 ignore else -- % */'],
  ['v8 ignore', 'src/a.ts', '/* v8 ignore file -- % */'],
  ['c8 ignore', 'src/a.ts', '/* c8 ignore next -- % */'],
  ['istanbul ignore', 'src/a.ts', '/* istanbul ignore next -- % */'],
  ['istanbul ignore', 'src/a.ts', '/* istanbul ignore else -- % */'],
  ['Stryker disable', 'src/a.ts', '// Stryker disable next-line all: %'],
  ['Stryker disable', 'src/a.ts', '// Stryker disable all: %'],
  ['Stryker disable', 'src/a.ts', '// Stryker disable EqualityOperator,ObjectLiteral: %'],
  ['stryker disable', 'src/a.ts', '// stryker disable next-line all: %'],
  [
    'html-validate-disable-next',
    'src/pages/a.astro',
    '<!-- html-validate-disable-next deprecated -- % -->',
  ],
  [
    'html-validate-disable-block',
    'src/pages/a.astro',
    '<!-- [html-validate-disable-block attribute-allowed-values -- %] -->',
  ],
  ['html-validate-disable', 'src/pages/a.astro', '<!-- html-validate-disable deprecated: % -->'],
  [
    'html-validate-disable',
    'src/content/_mock/posts/a.md',
    '<!-- html-validate-disable deprecated -- % -->',
  ],
  [
    'html-validate-disable',
    'src/content/_mock/posts/a.mdx',
    '<!-- html-validate-disable deprecated -- % -->',
  ],
  ['html-validate-disable', 'public/a.html', '<!-- html-validate-disable-next deprecated -- % -->'],
  ['gitleaks:allow', 'src/a.ts', "export const token = 'abc'; // gitleaks:allow %"],
  ['gitleaks:allow', 'config/a.yml', 'token: abc #gitleaks:allow %'],
  ['gitleaks:allow', 'scripts/a.sh', 'TOKEN=abc # gitleaks:allow %'],
];

describe('checkSuppress, one test per suppression form', () => {
  it.each(FORMS)('fails on %s in %s without an ADR reference: %s', (marker, path, line) => {
    const problems = problemsOf({ [path]: fileWith(path, line.replace('%', 'a reason')) });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(`${path}:`);
    expect(problems[0]?.toLowerCase()).toContain(marker.toLowerCase());
  });

  it.each(FORMS)('passes %s in %s with an ADR reference on the line: %s', (_marker, path, line) => {
    const result = checkSuppress(
      project({ [path]: fileWith(path, line.replace('%', 'ADR-0007')) }),
    );
    expect(result.problems).toEqual([]);
    expect(result.suppressions).toEqual([
      expect.objectContaining({ file: path, adrs: ['ADR-0007'] }),
    ]);
  });
});

describe('checkSuppress, the ADR reference', () => {
  it('names the line of the suppression', () => {
    const problems = problemsOf({
      'src/a.ts': 'export const a = 1;\n\n// @ts-ignore\nexport const b = 2;\n',
    });
    expect(problems).toEqual([expect.stringContaining('src/a.ts:3')]);
  });

  it('fails when the reference is on the line above or below', () => {
    expect(
      problemsOf({ 'src/a.ts': '// ADR-0007\n// @ts-ignore\nexport const a = 1;\n' }),
    ).toHaveLength(1);
    expect(
      problemsOf({ 'src/a.ts': '// @ts-ignore\n// ADR-0007\nexport const a = 1;\n' }),
    ).toHaveLength(1);
  });

  it('accepts a reference anywhere on the same line', () => {
    expect(problemsOf({ 'src/a.ts': "const a = 'ADR-0007'; // @ts-ignore\n" })).toEqual([]);
  });

  it('fails when the reference names an ADR that docs/adr/ does not have', () => {
    const problems = problemsOf({ 'src/a.ts': '// @ts-ignore ADR-0099\nexport const a = 1;\n' });
    expect(problems).toEqual([expect.stringContaining('ADR-0099')]);
  });

  it('passes when one of several references names an ADR that exists', () => {
    expect(
      problemsOf({ 'src/a.ts': '// @ts-ignore ADR-0099, ADR-0007\nexport const a = 1;\n' }),
    ).toEqual([]);
  });

  it.each(['ADR-7', 'ADR 0007', 'adr-0007', 'ADR-00007', 'ADR0007', 'xADR-0007'])(
    'does not accept %s as a reference',
    (reference) => {
      const problems = problemsOf({
        'src/a.ts': `// @ts-ignore ${reference}\nexport const a = 1;\n`,
      });
      expect(problems).toHaveLength(1);
    },
  );

  it('fails every suppression when docs/adr/ is missing', () => {
    const root = gitRepo({ 'src/a.ts': '// @ts-ignore ADR-0007\nexport const a = 1;\n' });
    expect(checkSuppress(root).problems).toHaveLength(1);
  });
});

describe('checkSuppress, what counts as a suppression', () => {
  it('reports every marker on a line', () => {
    const problems = problemsOf({
      'src/a.ts': 'export const a = 1; /* v8 ignore next */ // @ts-ignore\n',
    });
    expect(problems).toHaveLength(2);
  });

  it('matches markers in any letter case', () => {
    expect(
      problemsOf({ 'src/a.ts': '// @TS-IGNORE\n/* V8 Ignore Next */\n// BIOME-IGNORE lint: x\n' }),
    ).toHaveLength(3);
  });

  it('finds a marker split across the lines of a block comment, on its first line', () => {
    const problems = problemsOf({
      'src/a.ts': 'export const a = 1;\n/* v8\n   ignore next */\nexport const b = 2;\n',
    });
    expect(problems).toEqual([expect.stringContaining('src/a.ts:2')]);
  });

  it('does not count a restore or enable comment, which ends a suppression', () => {
    const files = {
      'src/a.ts': '// Stryker restore all\nexport const a = 1;\n',
      'src/pages/a.astro': fileWith('a.astro', '<!-- html-validate-enable deprecated -->'),
    };
    expect(problemsOf(files)).toEqual([]);
  });

  it('does not count a type-check switch that turns checking on', () => {
    expect(problemsOf({ 'scripts/a.mjs': '// @ts-check\nexport const a = 1;\n' })).toEqual([]);
  });
});

describe('checkSuppress, in JS and TS files only comments count', () => {
  it.each([
    ['a string', "export const s = '// @ts-ignore';\n"],
    ['a double-quoted string', 'export const s = "/* v8 ignore next */";\n'],
    ['a template literal', 'export const s = `\n// biome-ignore lint: x\n`;\n'],
    [
      'a template literal with a substitution',
      `const x = 1;\nexport const s = \`\${x} // gitleaks:allow\`;\n`,
    ],
    ['a regular expression', 'export const r = /\\/\\/ @ts-ignore/;\n'],
    ['JSX text', 'export const A = () => <p>// Stryker disable all</p>;\n'],
  ])('ignores a marker in %s', (_where, code) => {
    const path = code.includes('<p>') ? 'src/a.tsx' : 'src/a.ts';
    expect(problemsOf({ [path]: code })).toEqual([]);
  });

  it('still finds a comment after a regular expression that contains slashes', () => {
    expect(problemsOf({ 'src/a.ts': 'export const r = /\\/\\//; // @ts-ignore\n' })).toHaveLength(
      1,
    );
  });

  it('finds a comment at the end of a file with no final line break', () => {
    expect(problemsOf({ 'src/a.ts': 'export const a = 1;\n// @ts-nocheck' })).toHaveLength(1);
  });

  it('finds a comment after a shebang', () => {
    expect(problemsOf({ 'scripts/a.mjs': '#!/usr/bin/env node\n// @ts-nocheck\n' })).toHaveLength(
      1,
    );
  });

  it.each(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.d.ts'])(
    'reads comments in %s files',
    (extension) => {
      const file = `src/a${extension}`;
      expect(problemsOf({ [file]: '// @ts-ignore\nexport const a = 1;\n' })).toEqual([
        expect.stringContaining(file),
      ]);
    },
  );

  it('reads every text in other files, strings included', () => {
    const files = { 'src/pages/a.astro': "---\nconst s = '// @ts-ignore';\n---\n<p>{s}</p>\n" };
    expect(problemsOf(files)).toHaveLength(1);
  });
});

describe('checkSuppress, which files it reads', () => {
  const marked = '<!-- @ts-ignore -->\n';

  it('skips Markdown outside src/, which quotes the markers in prose', () => {
    const files = {
      'docs/plan.md': marked,
      'docs/adr/0008-x.md': marked,
      'CLAUDE.md': marked,
      '.claude/rules/testing.md': marked,
      'gates/equivalent-mutants.md': marked,
    };
    expect(problemsOf(files)).toEqual([]);
  });

  it('reads Markdown under src/', () => {
    expect(
      problemsOf({ 'src/content/_mock/posts/a.md': marked, 'src/pages/b.md': marked }),
    ).toHaveLength(2);
  });

  it("skips the owner's content, but reads mock content", () => {
    const files = {
      'src/content/posts/a.md': marked,
      'src/content/site.yml': '# @ts-ignore\n',
      'ledger/genesis.txt': '@ts-ignore\n',
      'src/content/_mock/site.yml': '# @ts-ignore\n',
    };
    expect(problemsOf(files)).toEqual([expect.stringContaining('src/content/_mock/site.yml')]);
  });

  it('skips the self-test patches, which hold known-bad changes', () => {
    expect(problemsOf({ 'gates/selftest/G-SUPPRESS--x.patch': '+// @ts-ignore\n' })).toEqual([]);
  });

  it(`skips the owner's private notes in .human/`, () => {
    expect(problemsOf({ '.human/notes.txt': '@ts-ignore\n' })).toEqual([]);
  });

  it('reads files that are not Markdown anywhere else, owner-controlled ones included', () => {
    const files = {
      'gates/scripts/a.ts': '// @ts-ignore\n',
      '.github/workflows/a.yml': '# biome-ignore lint: x\n',
      '.claude/hooks/a.sh': '# gitleaks:allow\n',
      'tsconfig.json': '// @ts-nocheck\n{}\n',
    };
    expect(problemsOf(files)).toHaveLength(4);
  });

  it('reads new files git would add, and committed files that .gitignore matches', () => {
    const root = project(
      { '.gitignore': 'ignored*\n', 'ignored-but-committed.ts': '// @ts-ignore\n' },
      { 'new.ts': '// @ts-ignore\n', 'ignored-new.ts': '// @ts-ignore\n' },
    );
    const problems = checkSuppress(root).problems.join('\n');
    expect(problems).toContain('new.ts');
    expect(problems).toContain('ignored-but-committed.ts');
    expect(problems).not.toContain('ignored-new.ts');
  });

  it('skips binary files', () => {
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, ...Buffer.from(' @ts-ignore ')]);
    expect(problemsOf({ 'public/a.png': bytes })).toEqual([]);
  });

  it('counts the files it read', () => {
    const result = checkSuppress(project({ 'src/a.ts': 'export const a = 1;\n', 'docs/x.md': '' }));
    expect(result.files).toBe(1);
  });
});

describe('suppress.ts as the G-SUPPRESS gate', () => {
  const run = (root: string) => {
    const resultFile = join(root, 'result.json');
    const out = spawnSync(process.execPath, [SCRIPT], {
      cwd: root,
      env: { ...process.env, GATE_RESULT: resultFile },
      encoding: 'utf8',
    });
    return { ...out, result: JSON.parse(readFileSync(resultFile, 'utf8')) };
  };

  it('exits 0 and lists every allowed suppression with its ADR for the gate report', () => {
    const { status, stdout, result } = run(
      project({ 'src/a.ts': '// @ts-expect-error ADR-0007\nexport const a: number = "x";\n' }),
    );
    expect(status).toBe(0);
    expect(stdout).toContain('PASS');
    expect(stdout).toContain('src/a.ts:1');
    expect(result).toMatchObject({
      value: '1 suppression, all with an ADR',
      metrics: { suppressions: 1, withoutAdr: 0 },
      suppressions: [{ file: 'src/a.ts', line: 1, marker: '@ts-expect-error', adrs: ['ADR-0007'] }],
      problems: [],
    });
  });

  it('exits 1 and lists the problems when the gate fails', () => {
    const { status, stdout, result } = run(
      project({ 'src/a.ts': '// @ts-ignore\n// @ts-ignore\n' }),
    );
    expect(status).toBe(1);
    expect(stdout).toContain('FAIL');
    expect(result.value).toBe('2 suppressions, 2 without an ADR');
    expect(result.metrics).toMatchObject({ suppressions: 2, withoutAdr: 2 });
    expect(result.problems).toHaveLength(2);
  });

  it('says so when there are no suppressions', () => {
    const { status, result } = run(project({ 'src/a.ts': 'export const a = 1;\n' }));
    expect(status).toBe(0);
    expect(result.value).toBe('no suppressions');
  });
});
