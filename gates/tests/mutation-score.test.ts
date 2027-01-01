import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AREA_FOLDERS,
  type Area,
  type AreaScore,
  areaOf,
  disableCommentsIn,
  fileProblems,
  type MutationReport,
  mutationGate,
  mutationMetrics,
  PRIVACY_FILES,
  parseEquivalentMutants,
  REPORT_FILE,
  reusedMutants,
  runStryker,
  STRYKER_CONFIG,
  scoreAreas,
  scoreProblems,
  survivors,
  unexplainedDisables,
} from '../scripts/mutation-score.ts';
import { parseThresholds } from '../scripts/thresholds.ts';
import { type Files, gitRepo } from './git-repo.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const THRESHOLDS = readFileSync(join(ROOT, 'gates', 'thresholds.json'), 'utf8');
const EQUIVALENT = readFileSync(join(ROOT, 'gates', 'equivalent-mutants.md'), 'utf8');
const thresholds = parseThresholds(THRESHOLDS);

/** Mutant statuses by file: [status, mutator] pairs, on lines 1, 2, 3 and so on. */
function report(files: Record<string, [string, string?][]>): MutationReport {
  return {
    files: Object.fromEntries(
      Object.entries(files).map(([file, mutants]) => [
        file,
        {
          mutants: mutants.map(([status, mutatorName = 'EqualityOperator'], i) => ({
            id: `${file}#${i}`,
            mutatorName,
            status,
            replacement: '<=',
            location: { start: { line: i + 1, column: 3 }, end: { line: i + 1, column: 9 } },
          })),
        },
      ]),
    ),
  };
}

const times = <T>(n: number, x: T): T[] => Array.from({ length: n }, () => x);

describe('areaOf', () => {
  it.each([
    ['src/lib/crypto/hash.ts', 'crypto'],
    ['src/lib/snapshot/merkle.ts', 'snapshot'],
    ['src/lib/chain/pow.ts', 'chain'],
    ['src/lib/ec/curve.ts', 'ec'],
    ['src/lib/content/redaction.ts', 'other'],
    ['src/lib/content/prepare.ts', 'other'],
    ['signer/src/history.ts', 'signer'],
    ['signer/vpw-sign.mjs', 'signer'],
  ])('puts %s in %s', (file, area) => {
    expect(areaOf(file)).toBe(area);
  });

  it.each([
    'src/lib/ascii/scenes/torus.ts',
    'src/lib/bloom/filter.ts',
    'src/lib/content/site.ts',
    'src/lib/content/redaction.ts.bak',
    'src/lib/util.ts',
    'src/lib/crypto.ts',
    'src/lib/cryptography/x.ts',
    'src/lib/snapshots/x.ts',
    'src/pages/x.ts',
    'src/library/crypto/x.ts',
    'signer/tests/history.test.ts',
    'signer/tests/helpers.ts',
    'signer/src/history.test.ts',
    'signers/x.ts',
    'ops/ledger-repo/check.ts',
  ])('puts %s, which is not mutated, in no area', (file) => {
    expect(areaOf(file)).toBeNull();
  });
});

describe('what Stryker mutates (ADR-0126)', () => {
  it('is exactly the four protocol folders, the signer without its tests, and the two privacy files', () => {
    const { mutate } = JSON.parse(readFileSync(join(ROOT, STRYKER_CONFIG), 'utf8'));
    expect(mutate).toEqual([
      ...Object.values(AREA_FOLDERS).map((f) => `${f}**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}`),
      ...PRIVACY_FILES,
      '!src/lib/**/*.d.{ts,mts,cts}',
      '!signer/**/*.d.{ts,mts,cts}',
      '!signer/tests/**',
      '!signer/**/*.test.{ts,tsx,mts,cts,js,jsx,mjs,cjs}',
    ]);
    expect(AREA_FOLDERS).toEqual({
      crypto: 'src/lib/crypto/',
      snapshot: 'src/lib/snapshot/',
      chain: 'src/lib/chain/',
      ec: 'src/lib/ec/',
      signer: 'signer/',
    });
    expect(PRIVACY_FILES).toEqual(['src/lib/content/redaction.ts', 'src/lib/content/prepare.ts']);
    // A renamed folder or file would silently leave mutation testing. signer/ comes with S5.10.
    const { signer: _, ...folders } = AREA_FOLDERS;
    for (const path of [...Object.values(folders), ...PRIVACY_FILES])
      expect(existsSync(join(ROOT, path)), path).toBe(true);
  });
});

describe('scoreAreas', () => {
  it('scores each area as detected over valid mutants', () => {
    const scores = scoreAreas(
      ROOT,
      report({
        'src/lib/crypto/a.ts': [
          ...times(8, ['Killed'] as [string]),
          ['Timeout'],
          ['Survived'],
          ['NoCoverage'],
          ['Ignored'],
          ['CompileError'],
          ['RuntimeError'],
        ],
        'src/lib/chain/pow.ts': times(4, ['Killed'] as [string]),
      }),
    );
    expect(scores).toEqual([
      {
        area: 'crypto',
        files: 1,
        killed: 8,
        timeout: 1,
        survived: 1,
        noCoverage: 1,
        ignored: 1,
        invalid: 2,
        score: (9 / 11) * 100,
      },
      {
        area: 'chain',
        files: 1,
        killed: 4,
        timeout: 0,
        survived: 0,
        noCoverage: 0,
        ignored: 0,
        invalid: 0,
        score: 100,
      },
    ]);
  });

  it('accepts absolute file names and pools the files of an area', () => {
    const scores = scoreAreas(
      '/repo',
      report({
        '/repo/src/lib/crypto/a.ts': [['Killed'], ['Survived']],
        'src/lib/crypto/b.ts': [['Killed'], ['Killed']],
      }),
    );
    expect(scores).toMatchObject([{ area: 'crypto', files: 2, killed: 3, survived: 1, score: 75 }]);
  });

  it('gives no score to an area whose mutants are all ignored or invalid', () => {
    const scores = scoreAreas(
      ROOT,
      report({ 'src/lib/content/prepare.ts': [['Ignored'], ['CompileError']] }),
    );
    expect(scores).toMatchObject([{ area: 'other', score: null }]);
  });

  it('counts a mutant with a status it does not know in no column', () => {
    const [score] = scoreAreas(ROOT, report({ 'src/lib/chain/pow.ts': [['Killed'], ['Pending']] }));
    expect(score).toMatchObject({ files: 1, killed: 1, score: 100 });
  });

  it('ignores files outside the mutated scope', () => {
    const outside = report({
      'src/pages/a.ts': [['Survived']],
      'src/lib/util.ts': [['Survived']],
    });
    expect(scoreAreas(ROOT, outside)).toEqual([]);
  });
});

describe('scoreProblems', () => {
  const score = (area: Area, value: number | null): AreaScore => ({
    area,
    files: 1,
    killed: 0,
    timeout: 0,
    survived: 0,
    noCoverage: 0,
    ignored: 0,
    invalid: 0,
    score: value,
  });

  it('passes areas at or above their limit, and areas with no score', () => {
    expect(
      scoreProblems(
        [score('crypto', 90), score('chain', 100), score('ec', null), score('other', 80)],
        thresholds,
      ),
    ).toEqual([]);
  });

  it('fails crypto, snapshot, chain, ec and the signer below 90, and the privacy files below 80', () => {
    expect(
      scoreProblems(
        [
          score('crypto', 89.99),
          score('snapshot', 89.5),
          score('chain', 50),
          score('ec', 89),
          score('signer', 89.9),
          score('other', 79),
        ],
        thresholds,
      ),
    ).toEqual([
      'src/lib/crypto/: mutation score 89.99 is below 90 (mutation.crypto).',
      'src/lib/snapshot/: mutation score 89.5 is below 90 (mutation.snapshot).',
      'src/lib/chain/: mutation score 50 is below 90 (mutation.chain).',
      'src/lib/ec/: mutation score 89 is below 90 (mutation.ec).',
      'signer/: mutation score 89.9 is below 90 (mutation.signer).',
      'src/lib/content/redaction.ts and src/lib/content/prepare.ts: mutation score 79 is below 80 (mutation.other).',
    ]);
  });

  it('reads its limits from thresholds.json', () => {
    const data = JSON.parse(THRESHOLDS);
    data.limits['mutation.crypto'].value = 95;
    expect(scoreProblems([score('crypto', 94)], parseThresholds(JSON.stringify(data)))).toEqual([
      'src/lib/crypto/: mutation score 94 is below 95 (mutation.crypto).',
    ]);
  });
});

describe('fileProblems', () => {
  const file = (killed: number, survived: number): [string, string?][] => [
    ...times(killed, ['Killed'] as [string]),
    ...times(survived, ['Survived'] as [string]),
  ];

  it('fails a file below its area limit, even when the area as a whole passes', () => {
    const r = report({
      'src/lib/chain/jcs.ts': file(100, 0),
      'src/lib/chain/pow.ts': file(8, 2),
    });
    expect(scoreProblems(scoreAreas(ROOT, r), thresholds)).toEqual([]);
    expect(fileProblems(ROOT, r, thresholds)).toEqual([
      'src/lib/chain/pow.ts: mutation score 80 is below 90 (mutation.chain, per file).',
    ]);
  });

  it('holds each file to the limit of its own area, and passes a file exactly at it', () => {
    const r = report({
      'src/lib/crypto/a.ts': file(9, 1),
      'src/lib/content/prepare.ts': file(8, 2),
      'src/lib/content/redaction.ts': file(79, 21),
    });
    expect(fileProblems(ROOT, r, thresholds)).toEqual([
      'src/lib/content/redaction.ts: mutation score 79 is below 80 (mutation.other, per file).',
    ]);
  });

  it('names absolute paths from the repo root and sorts by file', () => {
    const r = report({ '/repo/src/lib/ec/b.ts': file(0, 1), 'src/lib/ec/a.ts': file(0, 1) });
    expect(fileProblems('/repo', r, thresholds)).toEqual([
      'src/lib/ec/a.ts: mutation score 0 is below 90 (mutation.ec, per file).',
      'src/lib/ec/b.ts: mutation score 0 is below 90 (mutation.ec, per file).',
    ]);
  });

  it('passes a file with no valid mutant, and ignores files outside the scope', () => {
    const r = report({ 'src/lib/chain/types.ts': [['Ignored']], 'src/pages/a.ts': file(0, 1) });
    expect(fileProblems(ROOT, r, thresholds)).toEqual([]);
  });
});

describe('survivors', () => {
  it('lists surviving and uncovered mutants, by file and line', () => {
    const r = report({
      'src/lib/crypto/b.ts': [['Killed'], ['Survived', 'StringLiteral']],
      'src/lib/chain/a.ts': [['NoCoverage', 'BooleanLiteral']],
    });
    expect(survivors('/repo', r)).toEqual([
      {
        file: 'src/lib/chain/a.ts',
        line: 1,
        mutator: 'BooleanLiteral',
        replacement: '<=',
        status: 'NoCoverage',
      },
      {
        file: 'src/lib/crypto/b.ts',
        line: 2,
        mutator: 'StringLiteral',
        replacement: '<=',
        status: 'Survived',
      },
    ]);
  });
});

describe('disableCommentsIn', () => {
  it.each([
    ['// Stryker disable next-line StringLiteral', ['stringliteral']],
    ['// Stryker disable all', ['all']],
    [
      '/* Stryker disable EqualityOperator, BooleanLiteral: the reason ADR-0007 */',
      ['equalityoperator', 'booleanliteral'],
    ],
    ['// stryker DISABLE next-line Regex', ['regex']],
    ['  //  Stryker   disable   next-line   all  ', ['all']],
  ])('reads %j', (comment, mutators) => {
    expect(disableCommentsIn('src/lib/a.ts', `const a = 1;\n${comment}\nconst b = 2;\n`)).toEqual([
      { file: 'src/lib/a.ts', line: 2, mutators },
    ]);
  });

  it('reads a file of unknown kind as TypeScript', () => {
    expect(disableCommentsIn('src/lib/a.txt', '// Stryker disable all\n')).toEqual([
      { file: 'src/lib/a.txt', line: 1, mutators: ['all'] },
    ]);
  });

  it('ignores restore comments, strings and other comments', () => {
    const text = [
      '// Stryker restore all',
      "const s = '// Stryker disable all';",
      '// disable all Stryker',
      '// See the Stryker docs',
    ].join('\n');
    expect(disableCommentsIn('src/lib/a.ts', text)).toEqual([]);
  });
});

describe('parseEquivalentMutants', () => {
  it('reads no entries from the committed file', () => {
    expect(parseEquivalentMutants(EQUIVALENT)).toEqual({ entries: [], problems: [] });
  });

  it('reads entries: a file, its mutators, and the reason that follows', () => {
    const text = [
      '# Equivalent mutants',
      '',
      '```md',
      '### src/lib/example.ts: StringLiteral',
      'An example in a code block is not an entry.',
      '```',
      '',
      '### src/lib/crypto/hex.ts: StringLiteral, ArithmeticOperator',
      '',
      'The digit table is never read past index 15.',
      '',
      '### src/lib/chain/pow.ts: all',
      'Every mutant here is equivalent because …',
    ].join('\n');
    expect(parseEquivalentMutants(text)).toEqual({
      entries: [
        {
          file: 'src/lib/crypto/hex.ts',
          mutators: ['stringliteral', 'arithmeticoperator'],
          reason: 'The digit table is never read past index 15.',
        },
        {
          file: 'src/lib/chain/pow.ts',
          mutators: ['all'],
          reason: 'Every mutant here is equivalent because …',
        },
      ],
      problems: [],
    });
  });

  it('flags an entry without a reason', () => {
    const text = '### src/lib/a.ts: StringLiteral\n\n### src/lib/b.ts: Regex\nWhy.\n';
    expect(parseEquivalentMutants(text).problems).toEqual([
      'gates/equivalent-mutants.md: the entry for src/lib/a.ts (StringLiteral) gives no reason.',
    ]);
  });

  it('flags a heading that is not an entry', () => {
    expect(parseEquivalentMutants('### hex.ts StringLiteral\nWhy.\n').problems).toEqual([
      'gates/equivalent-mutants.md: "### hex.ts StringLiteral" is not an entry. Write "### <file>: <Mutator>, <Mutator>".',
    ]);
  });
});

describe('unexplainedDisables', () => {
  const entry = (file: string, mutators: string[]) => ({ file, mutators, reason: 'Why.' });

  it('accepts a comment whose mutators an entry for the same file names', () => {
    const comments = [{ file: 'src/lib/a.ts', line: 3, mutators: ['stringliteral'] }];
    expect(
      unexplainedDisables(comments, [entry('src/lib/a.ts', ['regex', 'stringliteral'])]),
    ).toEqual([]);
  });

  it('accepts any comment in a file whose entry covers all mutators', () => {
    const comments = [{ file: 'src/lib/a.ts', line: 3, mutators: ['all'] }];
    expect(unexplainedDisables(comments, [entry('src/lib/a.ts', ['all'])])).toEqual([]);
  });

  it('fails a comment with no entry, an entry for another file, or a mutator the entry lacks', () => {
    const comments = [
      { file: 'src/lib/a.ts', line: 3, mutators: ['stringliteral', 'regex'] },
      { file: 'src/lib/b.ts', line: 7, mutators: ['all'] },
      { file: 'src/lib/c.ts', line: 1, mutators: ['regex'] },
    ];
    const entries = [entry('src/lib/a.ts', ['stringliteral']), entry('src/lib/b.ts', ['regex'])];
    expect(unexplainedDisables(comments, entries)).toEqual([
      'src/lib/a.ts:3: "Stryker disable regex" has no entry in gates/equivalent-mutants.md (§2.4).',
      'src/lib/b.ts:7: "Stryker disable all" has no entry in gates/equivalent-mutants.md (§2.4).',
      'src/lib/c.ts:1: "Stryker disable regex" has no entry in gates/equivalent-mutants.md (§2.4).',
    ]);
  });
});

describe('reusedMutants', () => {
  it('reads how many results Stryker reused from its incremental file', () => {
    const log = [
      'INFO IncrementalDiffer Incremental report:',
      '\tMutants:\tadded: 0, removed: 0',
      '\tResult:\t\t\u001b[93m118\u001b[39m of 120 mutant result(s) are reused.',
    ].join('\n');
    expect(reusedMutants(log)).toBe(118);
  });

  it('reads 0 when Stryker reused nothing', () => {
    expect(
      reusedMutants('INFO Instrumenter Instrumented 1 source file(s) with 120 mutant(s)'),
    ).toBe(0);
  });
});

describe('mutationMetrics', () => {
  it('names each score like its limit, rounded down to two decimals, and skips areas with no score', () => {
    const scores = scoreAreas(
      ROOT,
      report({
        'src/lib/crypto/a.ts': [['Killed'], ['Killed'], ['Survived']],
        'src/lib/content/prepare.ts': [['Ignored']],
      }),
    );
    expect(mutationMetrics(scores)).toEqual({ 'mutation.crypto': 66.66 });
  });
});

describe('mutationGate', () => {
  const PASSING = report({ 'src/lib/chain/pow.ts': times(10, ['Killed'] as [string]) });

  function setup(
    options: {
      files?: Files;
      report?: MutationReport | null;
      log?: string;
      status?: number;
      profile?: string;
      resultFile?: boolean;
    } = {},
  ) {
    const root = gitRepo({
      'gates/thresholds.json': THRESHOLDS,
      'gates/equivalent-mutants.md': EQUIVALENT,
      'src/lib/chain/pow.ts': 'export {};\n',
      ...options.files,
    });
    const calls: string[][] = [];
    let output = '';
    const io = {
      root,
      profile: options.profile ?? 'pr',
      resultFile: options.resultFile === false ? undefined : join(root, 'result.json'),
      write: (text: string) => {
        output += text;
      },
      stryker: (_root: string, args: string[]) => {
        calls.push(args);
        const data = options.report === undefined ? PASSING : options.report;
        if (data) {
          mkdirSync(dirname(join(root, REPORT_FILE)), { recursive: true });
          writeFileSync(join(root, REPORT_FILE), JSON.stringify(data));
        }
        return { status: options.status ?? 0, output: options.log ?? '' };
      },
    };
    const result = () => JSON.parse(readFileSync(join(root, 'result.json'), 'utf8'));
    return { root, io, calls, output: () => output, result };
  }

  it('runs Stryker incrementally outside the nightly profile and passes', () => {
    const s = setup({ log: '10 of 10 mutant result(s) are reused.' });
    expect(mutationGate(s.io)).toBe(0);
    expect(s.calls).toEqual([['run', STRYKER_CONFIG]]);
    expect(s.output()).toContain('mutation: PASS. chain 100');
    expect(s.result()).toMatchObject({
      value: 'chain 100; 10 mutants, 10 reused',
      metrics: { 'mutation.chain': 100 },
      reused: 10,
      survivors: [],
      problems: [],
    });
  });

  it('runs every mutant again on the nightly profile', () => {
    const s = setup({ profile: 'nightly' });
    mutationGate(s.io);
    expect(s.calls).toEqual([['run', STRYKER_CONFIG, '--force']]);
  });

  it('fails an area below its limit and lists the surviving mutants', () => {
    const s = setup({
      report: report({ 'src/lib/chain/pow.ts': [['Killed'], ['Survived'], ['Survived']] }),
    });
    expect(mutationGate(s.io)).toBe(1);
    expect(s.output()).toContain(
      'src/lib/chain/: mutation score 33.33 is below 90 (mutation.chain).',
    );
    expect(s.output()).toContain('src/lib/chain/pow.ts:2 EqualityOperator → <= (Survived)');
    expect(s.result().survivors).toHaveLength(2);
  });

  it('fails one weak file in an area that passes as a whole', () => {
    const s = setup({
      report: report({
        'src/lib/chain/jcs.ts': times(100, ['Killed'] as [string]),
        'src/lib/chain/pow.ts': [['Killed'], ['Survived']],
      }),
    });
    expect(mutationGate(s.io)).toBe(1);
    expect(s.output()).toContain('mutation: FAIL. chain 99.01');
    expect(s.result().problems).toEqual([
      'src/lib/chain/pow.ts: mutation score 50 is below 90 (mutation.chain, per file).',
    ]);
  });

  it('fails on a Stryker disable comment without an entry', () => {
    const s = setup({
      files: {
        'src/lib/chain/pow.ts': '// Stryker disable next-line all: why ADR-0006\nexport {};\n',
      },
    });
    expect(mutationGate(s.io)).toBe(1);
    expect(s.output()).toContain(
      'src/lib/chain/pow.ts:1: "Stryker disable all" has no entry in gates/equivalent-mutants.md (§2.4).',
    );
  });

  it('fails on such a comment in signer/ too, and an entry covers it', () => {
    const files = {
      'signer/src/history.ts': '// Stryker disable next-line all: why ADR-0006\nexport {};\n',
    };
    const both = report({
      'src/lib/chain/pow.ts': [['Killed']],
      'signer/src/history.ts': [['Killed']],
    });
    const s = setup({ files, report: both });
    expect(mutationGate(s.io)).toBe(1);
    expect(s.result().problems).toEqual([
      'signer/src/history.ts:1: "Stryker disable all" has no entry in gates/equivalent-mutants.md (§2.4).',
    ]);
    const md = `${EQUIVALENT}\n### signer/src/history.ts: all\nWhy every mutant is equivalent.\n`;
    const covered = { ...files, 'gates/equivalent-mutants.md': md };
    expect(mutationGate(setup({ files: covered, report: both }).io)).toBe(0);
  });

  it('fails when signer/ holds code and Stryker scored none of it, and passes while it holds none', () => {
    const code = 'export const a = 1;\n';
    const unscored = 'signer/ holds code, but Stryker gave it no score.';
    const s = setup({ files: { 'signer/vpw-sign.mjs': code } });
    expect(mutationGate(s.io)).toBe(1);
    expect(s.result().problems).toEqual([unscored]);
    const ignored = setup({
      files: { 'signer/src/a.ts': code },
      report: report({ 'src/lib/chain/pow.ts': [['Killed']], 'signer/src/a.ts': [['Ignored']] }),
    });
    mutationGate(ignored.io);
    expect(ignored.result().problems).toEqual([unscored]);
    const none = {
      'signer/README.md': '# TEST\n',
      'signer/tests/a.test.ts': code,
      'signer/src/types.d.ts': 'export {};\n',
    };
    expect(mutationGate(setup({ files: none }).io)).toBe(0);
  });

  it('passes a Stryker disable comment with an entry', () => {
    const md = `${EQUIVALENT}\n### src/lib/chain/pow.ts: all\nWhy every mutant is equivalent.\n`;
    const s = setup({
      files: {
        'src/lib/chain/pow.ts': '// Stryker disable next-line all: why ADR-0006\nexport {};\n',
        'gates/equivalent-mutants.md': md,
      },
    });
    expect(mutationGate(s.io)).toBe(0);
  });

  it('fails on a malformed entry in equivalent-mutants.md', () => {
    const s = setup({ files: { 'gates/equivalent-mutants.md': '### not an entry\n' } });
    expect(mutationGate(s.io)).toBe(1);
  });

  it('fails when Stryker writes no report, and when it exits non-zero with no other problem', () => {
    const none = setup({ report: null, status: 1 });
    expect(mutationGate(none.io)).toBe(1);
    expect(none.output()).toContain(`Stryker wrote no ${REPORT_FILE} (exit code 1).`);
    const crashed = setup({ status: 2 });
    expect(mutationGate(crashed.io)).toBe(1);
    expect(crashed.output()).toContain('Stryker exited with code 2.');
  });

  it('fails when Stryker found nothing to mutate', () => {
    const s = setup({ report: report({}) });
    expect(mutationGate(s.io)).toBe(1);
    expect(s.output()).toContain('Stryker reported no mutants in the files it should mutate.');
  });

  it('writes no result file when the runner asks for none', () => {
    const s = setup({ resultFile: false });
    expect(mutationGate(s.io)).toBe(0);
    expect(() => s.result()).toThrow();
  });
});

describe('runStryker', () => {
  /** A root whose node_modules/@stryker-mutator/core/bin/stryker.js is `script`. */
  function fakeStryker(script: string): string {
    const root = gitRepo({});
    const bin = join(root, 'node_modules', '@stryker-mutator', 'core', 'bin');
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, 'stryker.js'), script);
    return root;
  }

  it('runs the repo’s Stryker with the arguments, without colours, and returns what it printed', () => {
    const root = fakeStryker(
      [
        'console.log(JSON.stringify({ argv: process.argv.slice(2), colour: process.env.FORCE_COLOR }));',
        "console.error('on stderr');",
        'process.exit(3);',
        '',
      ].join('\n'),
    );
    const { status, output } = runStryker(root, ['run', STRYKER_CONFIG]);
    expect(status).toBe(3);
    expect(JSON.parse(output.split('\n')[0] ?? '')).toEqual({
      argv: ['run', STRYKER_CONFIG],
      colour: '0',
    });
    expect(output).toContain('on stderr');
  });

  it('returns 1 when Stryker is killed by a signal', () => {
    const root = fakeStryker("process.kill(process.pid, 'SIGKILL');\n");
    expect(runStryker(root, []).status).toBe(1);
  });
});

describe('mutationGate, edge cases', () => {
  function run(files: Files, data: MutationReport) {
    const root = gitRepo({ 'gates/thresholds.json': THRESHOLDS, ...files });
    let output = '';
    const status = mutationGate({
      root,
      profile: 'pr',
      resultFile: undefined,
      write: (text) => {
        output += text;
      },
      stryker: () => {
        mkdirSync(dirname(join(root, REPORT_FILE)), { recursive: true });
        writeFileSync(join(root, REPORT_FILE), JSON.stringify(data));
        return { status: 0, output: '' };
      },
    });
    return { status, output };
  }

  it('fails when gates/equivalent-mutants.md is missing', () => {
    const { status, output } = run({}, report({ 'src/lib/chain/pow.ts': [['Killed']] }));
    expect(status).toBe(1);
    expect(output).toContain('gates/equivalent-mutants.md is missing.');
  });

  it('shows n/a for an area whose mutants were all ignored', () => {
    const files = { 'gates/equivalent-mutants.md': EQUIVALENT };
    const data = report({
      'src/lib/chain/pow.ts': [['Killed']],
      'src/lib/content/prepare.ts': [['Ignored']],
    });
    expect(run(files, data).output).toContain('chain 100, other n/a; 2 mutants, 0 reused');
  });
});

describe('survivors, without a replacement', () => {
  it('shows an empty replacement when Stryker gives none', () => {
    const data: MutationReport = {
      files: {
        'src/lib/a.ts': {
          mutants: [
            { mutatorName: 'BlockStatement', status: 'Survived', location: { start: { line: 4 } } },
          ],
        },
      },
    };
    expect(survivors('/repo', data)).toEqual([
      {
        file: 'src/lib/a.ts',
        line: 4,
        mutator: 'BlockStatement',
        replacement: '',
        status: 'Survived',
      },
    ]);
  });
});

describe('mutationGate, undetected results re-run fresh (ADR-0052)', () => {
  const KILLED = (n: number) => times(n, ['Killed'] as [string]);

  /** A gate whose fake Stryker writes `runs[i]` on its i-th call (null: no report). */
  function setup(
    runs: { report: MutationReport | null; status?: number; log?: string }[],
    profile = 'pr',
  ) {
    const root = gitRepo({
      'gates/thresholds.json': THRESHOLDS,
      'gates/equivalent-mutants.md': EQUIVALENT,
      'src/lib/chain/pow.ts': 'export {};\n',
    });
    const calls: string[][] = [];
    let output = '';
    const status = mutationGate({
      root,
      profile,
      resultFile: join(root, 'result.json'),
      write: (text) => {
        output += text;
      },
      stryker: (_root, args) => {
        const run = runs[calls.length] ?? { report: null };
        calls.push(args);
        if (run.report) {
          mkdirSync(dirname(join(root, REPORT_FILE)), { recursive: true });
          writeFileSync(join(root, REPORT_FILE), JSON.stringify(run.report));
        }
        return { status: run.status ?? 0, output: run.log ?? '' };
      },
    });
    const result = () => JSON.parse(readFileSync(join(root, 'result.json'), 'utf8'));
    return { root, status, calls, output, result };
  }

  it('ignores results Stryker carried over from files that are no longer mutated', () => {
    const carried: [string, [string][]][] = [
      ['src/lib/ascii/frame.ts', [['Survived']]],
      ['src/lib/util.ts', [['Killed']]],
    ];
    const s = setup([
      { report: report({ 'src/lib/chain/pow.ts': KILLED(2), ...Object.fromEntries(carried) }) },
    ]);
    expect(s.status).toBe(0);
    expect(s.calls).toEqual([['run', STRYKER_CONFIG]]);
    expect(s.result()).toMatchObject({
      value: 'chain 100; 2 mutants, 0 reused',
      metrics: { 'mutation.chain': 100 },
      survivors: [],
    });
    const only = setup([{ report: report(Object.fromEntries(carried)) }]);
    expect(only.status).toBe(1);
    expect(only.output).toContain('Stryker reported no mutants');
  });

  it('re-runs the files with undetected mutants fresh and scores the merged result', () => {
    const s = setup([
      {
        report: report({
          'src/lib/chain/pow.ts': [['Killed'], ['Survived'], ['NoCoverage']],
          'src/lib/content/prepare.ts': KILLED(4),
        }),
        log: '7 of 7 mutant result(s) are reused.',
      },
      {
        report: report({
          'src/lib/chain/pow.ts': KILLED(3),
          'src/lib/content/prepare.ts': KILLED(4),
        }),
        log: '0 of 3 mutant result(s) are reused.',
      },
    ]);
    expect(s.status).toBe(0);
    expect(s.calls).toEqual([
      ['run', STRYKER_CONFIG],
      ['run', STRYKER_CONFIG, '--force', '--mutate', 'src/lib/chain/pow.ts'],
    ]);
    expect(s.output).toContain(
      'mutation: PASS. chain 100, other 100; 7 mutants, 7 reused; 2 undetected results re-run fresh.',
    );
    expect(s.result()).toMatchObject({ rerun: 2, reused: 7, survivors: [], problems: [] });
  });

  it('names each file with an undetected mutant once, in order, and leaves the others alone', () => {
    const s = setup([
      {
        report: report({
          'src/lib/crypto/hex.ts': [['Survived'], ['NoCoverage']],
          'src/lib/chain/pow.ts': [['Killed']],
          'src/lib/content/redaction.ts': [['Survived']],
        }),
      },
      {
        report: report({
          'src/lib/crypto/hex.ts': KILLED(2),
          'src/lib/chain/pow.ts': [['Killed']],
          'src/lib/content/redaction.ts': [['Killed']],
        }),
      },
    ]);
    expect(s.calls[1]).toEqual([
      'run',
      STRYKER_CONFIG,
      '--force',
      '--mutate',
      'src/lib/content/redaction.ts,src/lib/crypto/hex.ts',
    ]);
    expect(s.result().rerun).toBe(3);
  });

  it('still fails on a mutant that survives the fresh run, and lists it', () => {
    const undetected = report({ 'src/lib/chain/pow.ts': [['Killed'], ['Survived']] });
    const s = setup([{ report: undetected }, { report: undetected }]);
    expect(s.status).toBe(1);
    expect(s.calls).toHaveLength(2);
    expect(s.output).toContain('src/lib/chain/: mutation score 50 is below 90 (mutation.chain).');
    expect(s.output).toContain('src/lib/chain/pow.ts:2 EqualityOperator → <= (Survived)');
    expect(s.result()).toMatchObject({ rerun: 1, survivors: [{ line: 2, status: 'Survived' }] });
  });

  it('fails when the fresh run writes no report, and when it exits non-zero', () => {
    const undetected = report({ 'src/lib/chain/pow.ts': [['Survived']] });
    const none = setup([{ report: undetected }, { report: null, status: 1 }]);
    expect(none.status).toBe(1);
    expect(none.output).toContain(`Stryker wrote no ${REPORT_FILE} (exit code 1).`);
    const crashed = setup([
      { report: undetected },
      { report: report({ 'src/lib/chain/pow.ts': [['Killed']] }), status: 2 },
    ]);
    expect(crashed.status).toBe(1);
    expect(crashed.output).toContain('Stryker exited with code 2.');
  });

  it('runs once when nothing is undetected, and once on the nightly profile, which reuses nothing', () => {
    const clean = setup([{ report: report({ 'src/lib/chain/pow.ts': KILLED(2) }) }]);
    expect(clean.calls).toHaveLength(1);
    expect(clean.result().rerun).toBe(0);
    expect(clean.output).not.toContain('re-run fresh');
    const nightly = setup(
      [{ report: report({ 'src/lib/chain/pow.ts': [['Survived']] }) }],
      'nightly',
    );
    expect(nightly.calls).toEqual([['run', STRYKER_CONFIG, '--force']]);
    expect(nightly.status).toBe(1);
  });
});

describe('mutation-score.ts, run as its manifest runs it', () => {
  // A fake Stryker: the first run leaves a reused survivor, the fresh (--force) run kills it.
  const FAKE_STRYKER = [
    "const { mkdirSync, writeFileSync } = require('node:fs');",
    "const fresh = process.argv.includes('--force');",
    "const status = fresh ? 'Killed' : 'Survived';",
    "const mutant = { mutatorName: 'ArrayDeclaration', status, location: { start: { line: 20 } } };",
    "mkdirSync('reports/mutation', { recursive: true });",
    `writeFileSync('${REPORT_FILE}', JSON.stringify({ files: { 'src/lib/chain/pow.ts': { mutants: [mutant] } } }));`,
    'const reused = fresh ? 0 : 1;',
    "console.log(process.argv.slice(2).join(' ') + ': ' + reused + ' of 1 mutant result(s) are reused.');",
    '',
  ].join('\n');

  function cli(withResult: boolean, profile?: string) {
    const root = gitRepo({
      'gates/thresholds.json': THRESHOLDS,
      'gates/equivalent-mutants.md': EQUIVALENT,
      'src/lib/chain/pow.ts': 'export {};\n',
      'node_modules/@stryker-mutator/core/bin/stryker.js': FAKE_STRYKER,
      'node_modules/@stryker-mutator/core/package.json': '{ "type": "commonjs" }\n',
    });
    const result = join(root, 'result.json');
    // Without GAUNTLET_PROFILE, as in a run outside the gauntlet, the gate takes the pr profile.
    const { GAUNTLET_PROFILE: _, ...rest } = process.env;
    const env = {
      ...rest,
      GATE_RESULT: withResult ? result : '',
      ...(profile === undefined ? {} : { GAUNTLET_PROFILE: profile }),
    };
    const out = spawnSync(process.execPath, [join(ROOT, 'gates/scripts/mutation-score.ts')], {
      cwd: root,
      env,
      encoding: 'utf8',
    });
    return { status: out.status, stdout: out.stdout, result, written: existsSync(result) };
  }

  it('re-runs the reused survivor fresh, passes, and writes its result', () => {
    const run = cli(true);
    expect(run.stdout).toContain(`run ${STRYKER_CONFIG}: 1 of 1 mutant result(s) are reused.`);
    expect(run.stdout).toContain(
      `run ${STRYKER_CONFIG} --force --mutate src/lib/chain/pow.ts: 0 of 1 mutant result(s) are reused.`,
    );
    expect(run.stdout).toContain(
      'mutation: PASS. chain 100; 1 mutants, 1 reused; 1 undetected results re-run fresh.',
    );
    expect(run.status).toBe(0);
    expect(JSON.parse(readFileSync(run.result, 'utf8'))).toMatchObject({ rerun: 1, problems: [] });
  });

  it('runs every mutant again, once, when the runner names the nightly profile (ADR-0126)', () => {
    const run = cli(true, 'nightly');
    expect(run.status).toBe(0);
    expect(run.stdout).toContain(`run ${STRYKER_CONFIG} --force: 0 of 1`);
    expect(run.stdout).toContain('mutation: PASS. chain 100; 1 mutants, 0 reused.');
    expect(run.stdout).not.toContain('re-run fresh');
  });

  it('runs without a result file', () => {
    const run = cli(false);
    expect(run.status).toBe(0);
    expect(run.written).toBe(false);
  });
});
