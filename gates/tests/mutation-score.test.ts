import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  type Area,
  type AreaScore,
  areaOf,
  disableCommentsIn,
  type MutationReport,
  mutationGate,
  mutationMetrics,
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
    ['src/lib/chain/pow.ts', 'chain'],
    ['src/lib/ec/curve.ts', 'ec'],
    ['src/lib/ascii/scenes/torus.ts', 'ascii'],
    ['src/lib/bloom/filter.ts', 'bloom'],
    ['src/lib/content/site.ts', 'other'],
    ['src/lib/util.ts', 'other'],
    ['src/lib/cryptography/x.ts', 'other'],
  ])('puts %s in %s', (file, area) => {
    expect(areaOf(file)).toBe(area);
  });

  it('puts files outside src/lib/ in no area', () => {
    expect(areaOf('src/pages/x.ts')).toBeNull();
    expect(areaOf('src/library/crypto/x.ts')).toBeNull();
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
      report({ 'src/lib/content/a.ts': [['Ignored'], ['CompileError']] }),
    );
    expect(scores).toMatchObject([{ area: 'other', score: null }]);
  });

  it('ignores mutated files outside src/lib/', () => {
    expect(scoreAreas(ROOT, report({ 'src/pages/a.ts': [['Survived']] }))).toEqual([]);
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
        [score('crypto', 90), score('chain', 100), score('ascii', 80), score('other', null)],
        thresholds,
      ),
    ).toEqual([]);
  });

  it('fails crypto, chain and ec below 90, and ascii, bloom and other below 80', () => {
    expect(
      scoreProblems(
        [
          score('crypto', 89.99),
          score('chain', 50),
          score('ec', 89),
          score('ascii', 79.9),
          score('bloom', 0),
          score('other', 79),
        ],
        thresholds,
      ),
    ).toEqual([
      'src/lib/crypto/: mutation score 89.99 is below 90 (mutation.crypto).',
      'src/lib/chain/: mutation score 50 is below 90 (mutation.chain).',
      'src/lib/ec/: mutation score 89 is below 90 (mutation.ec).',
      'src/lib/ascii/: mutation score 79.9 is below 80 (mutation.ascii).',
      'src/lib/bloom/: mutation score 0 is below 80 (mutation.bloom).',
      'src/lib/ outside the five areas: mutation score 79 is below 80 (mutation.other).',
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
        'src/lib/content/a.ts': [['Ignored']],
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

  it('runs Stryker incrementally on pull requests and passes', () => {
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

  it('fails when Stryker found nothing to mutate in src/lib/', () => {
    const s = setup({ report: report({}) });
    expect(mutationGate(s.io)).toBe(1);
    expect(s.output()).toContain('Stryker reported no mutants in src/lib/.');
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
      'src/lib/content/a.ts': [['Ignored']],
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
