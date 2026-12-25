import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkTrace } from '../scripts/trace.ts';

type Files = Record<string, string>;
type Requirement = Partial<Record<'id' | 'title' | 'summary' | 'milestone', unknown>>;

const SCRIPT = join(import.meta.dirname, '..', 'scripts', 'trace.ts');

const req = (id: string, milestone: string): Requirement => ({
  id,
  title: `Title of ${id}`,
  summary: `Summary of ${id}.`,
  milestone,
});

/** JSON is YAML 1.2, so fixtures can be written as objects. `top` overrides top-level keys;
 *  a key set to undefined is left out of the file. */
const requirementsYml = (requirements: Requirement[], top: Record<string, unknown> = {}) =>
  JSON.stringify({ version: 1, total: requirements.length, requirements, ...top }, null, 2);

const thresholdsJson = (enforcedMilestones: string[]) =>
  JSON.stringify({ limits: {}, trace: { enforcedMilestones } });

function project(options: {
  requirements?: Requirement[] | string;
  enforced?: string[];
  features?: Files;
  files?: Files;
}): string {
  const { requirements = [], enforced = ['M0'], features = {}, files = {} } = options;
  const root = mkdtempSync(join(tmpdir(), 'trace-'));
  const all: Files = {
    'docs/requirements.yml':
      typeof requirements === 'string' ? requirements : requirementsYml(requirements),
    'gates/thresholds.json': thresholdsJson(enforced),
    ...Object.fromEntries(Object.entries(features).map(([p, c]) => [`features/${p}`, c])),
    ...files,
  };
  for (const [path, content] of Object.entries(all)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

const scenario = (tags: string, name = 'A scenario') =>
  `${tags}\n  Scenario: ${name}\n    Given a step\n`;
const feature = (body: string, tags = '') => `${tags}\nFeature: A feature\n\n${body}`;

describe('checkTrace coverage', () => {
  it('passes when every requirement of an enforced milestone has a tagged scenario', () => {
    const root = project({
      requirements: [req('R-CNT-01', 'M1'), req('R-CNT-02', 'M1')],
      enforced: ['M0', 'M1'],
      features: { 'a.feature': feature(scenario('  @R-CNT-01 @R-CNT-02')) },
    });
    const result = checkTrace(root);
    expect(result.problems).toEqual([]);
    expect(result.covered).toEqual(['R-CNT-01', 'R-CNT-02']);
    expect(result.total).toBe(2);
  });

  it('fails when a requirement of an enforced milestone has no scenario, naming it', () => {
    const root = project({
      requirements: [req('R-CNT-01', 'M1'), req('R-CNT-02', 'M1')],
      enforced: ['M0', 'M1'],
      features: { 'a.feature': feature(scenario('  @R-CNT-01')) },
    });
    const problems = checkTrace(root).problems;
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('R-CNT-02');
    expect(problems[0]).toContain('M1');
  });

  it('reports total coverage, including milestones that are not enforced yet', () => {
    const root = project({
      requirements: [req('R-CNT-01', 'M1'), req('R-CRY-01', 'M2'), req('R-CRY-02', 'M2')],
      features: { 'a.feature': feature(scenario('  @R-CRY-01')) },
    });
    const result = checkTrace(root);
    expect(result.problems).toEqual([]);
    expect(result.covered).toEqual(['R-CRY-01']);
    expect(result.total).toBe(3);
    expect(result.byMilestone).toEqual({
      M1: { covered: 0, total: 1, enforced: false },
      M2: { covered: 1, total: 2, enforced: false },
    });
  });

  it('passes with no features directory when nothing enforced is due', () => {
    const result = checkTrace(project({ requirements: [req('R-CNT-01', 'M1')] }));
    expect(result.problems).toEqual([]);
    expect(result.covered).toEqual([]);
  });

  it('reads feature files in nested folders', () => {
    const root = project({
      requirements: [req('R-CNT-01', 'M1')],
      enforced: ['M1'],
      features: { 'site/deep/a.feature': feature(scenario('  @R-CNT-01')) },
    });
    expect(checkTrace(root).problems).toEqual([]);
  });

  it('ignores feature files outside features/', () => {
    const root = project({
      requirements: [req('R-CNT-01', 'M1')],
      enforced: ['M1'],
      files: { 'tests/a.feature': feature(scenario('  @R-CNT-01')) },
    });
    expect(checkTrace(root).problems).toEqual([expect.stringContaining('R-CNT-01')]);
  });

  it('ignores files in features/ that are not .feature files', () => {
    const root = project({
      requirements: [req('R-CNT-01', 'M1')],
      features: { 'notes.md': '@R-NOPE-01\n' },
    });
    expect(checkTrace(root).problems).toEqual([]);
  });
});

describe('checkTrace tags (Gherkin rules)', () => {
  const covered = (features: Files) =>
    checkTrace(project({ requirements: [req('R-CNT-01', 'M1')], features })).covered;

  it('counts a feature-level tag for each scenario in the feature', () => {
    expect(covered({ 'a.feature': feature(scenario(''), '@R-CNT-01') })).toEqual(['R-CNT-01']);
  });

  it('does not count a feature-level tag on a feature with no scenarios', () => {
    expect(covered({ 'a.feature': feature('', '@R-CNT-01') })).toEqual([]);
  });

  it('counts a tag on a Rule for the scenarios inside it', () => {
    const body = `  @R-CNT-01\n  Rule: A rule\n\n${scenario('  ')}`;
    expect(covered({ 'a.feature': feature(body) })).toEqual(['R-CNT-01']);
  });

  it('counts tags on a Scenario Outline and on its Examples', () => {
    const outline = (outlineTags: string, examplesTags: string) =>
      feature(
        `${outlineTags}\n  Scenario Outline: An outline\n    Given <n>\n\n` +
          `    ${examplesTags}\n    Examples:\n      | n |\n      | 1 |\n`,
      );
    expect(covered({ 'a.feature': outline('  @R-CNT-01', '') })).toEqual(['R-CNT-01']);
    expect(covered({ 'a.feature': outline('', '@R-CNT-01') })).toEqual(['R-CNT-01']);
  });

  it('does not count an outline whose Examples have no rows, because it runs nothing', () => {
    const body =
      '  @R-CNT-01\n  Scenario Outline: Empty\n    Given <n>\n\n    Examples:\n      | n |\n';
    expect(covered({ 'a.feature': feature(body) })).toEqual([]);
  });

  it('does not count text that only looks like a tag: comments, step text, doc strings', () => {
    const body =
      '  # @R-CNT-01 in a comment\n  Scenario: Text\n    Given the tag @R-CNT-01 in a step\n' +
      '    And a doc string:\n      """\n      @R-CNT-01\n      """\n';
    expect(covered({ 'a.feature': feature(body) })).toEqual([]);
  });

  it('allows tags that are not shaped like requirement IDs', () => {
    const root = project({
      features: { 'a.feature': feature(scenario('  @harness @Release @R2 @smoke')) },
    });
    expect(checkTrace(root).problems).toEqual([]);
  });

  it('fails on an @R- tag that is not in requirements.yml, naming the tag and where it is', () => {
    const root = project({
      requirements: [req('R-CNT-01', 'M1')],
      features: { 'site/a.feature': feature(scenario('  @R-CNT-99')) },
    });
    const problems = checkTrace(root).problems;
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('@R-CNT-99');
    expect(problems[0]).toContain('features/site/a.feature:4');
  });

  it('treats a lowercase @r- tag as requirement-shaped, so a typo cannot pass unnoticed', () => {
    const root = project({
      requirements: [req('R-CNT-01', 'M1')],
      features: { 'a.feature': feature(scenario('  @r-cnt-01')) },
    });
    expect(checkTrace(root).problems).toEqual([expect.stringContaining('@r-cnt-01')]);
  });

  it('checks unknown tags on features, rules and examples too', () => {
    const body = `  @R-X-02\n  Rule: A rule\n\n${scenario('  ')}`;
    const root = project({ features: { 'a.feature': feature(body, '@R-X-01') } });
    expect(checkTrace(root).problems).toEqual([
      expect.stringContaining('@R-X-01'),
      expect.stringContaining('@R-X-02'),
    ]);
  });

  it('counts nothing in a feature file that holds only a comment', () => {
    const root = project({ features: { 'empty.feature': '# nothing yet\n' } });
    expect(checkTrace(root).problems).toEqual([]);
  });

  it('fails on a feature file that does not parse, naming the file', () => {
    const root = project({ features: { 'broken.feature': 'Scenario: no feature line\n' } });
    expect(checkTrace(root).problems).toEqual([expect.stringContaining('features/broken.feature')]);
  });
});

describe('checkTrace requirements.yml', () => {
  const problemsFor = (requirements: Requirement[] | string, enforced = ['M0']) =>
    checkTrace(project({ requirements, enforced })).problems;

  it.each(['id', 'title', 'summary', 'milestone'] as const)(
    'fails when a requirement has no %s',
    (field) => {
      const broken: Requirement = { ...req('R-CNT-02', 'M1') };
      delete broken[field];
      const problems = problemsFor([req('R-CNT-01', 'M1'), broken]);
      expect(problems).toEqual([expect.stringContaining(field)]);
    },
  );

  it('fails when a field is empty or not a string', () => {
    const problems = problemsFor([
      { ...req('R-CNT-01', 'M1'), title: '  ' },
      { ...req('R-CNT-02', 'M1'), summary: 7 },
    ]);
    expect(problems).toEqual([
      expect.stringContaining('title'),
      expect.stringContaining('summary'),
    ]);
  });

  it('fails on an entry that is not a mapping, naming its place in the list', () => {
    const text = requirementsYml([req('R-CNT-01', 'M1'), 'R-CNT-02' as unknown as Requirement]);
    expect(problemsFor(text)).toEqual([
      expect.stringMatching(/requirement 2 must be a mapping with id, /),
    ]);
  });

  it('fails on an id that is not shaped like a requirement ID', () => {
    expect(problemsFor([req('CNT-01', 'M1')])).toEqual([expect.stringContaining('CNT-01')]);
  });

  it('fails on a duplicate id, naming it', () => {
    const problems = problemsFor([req('R-CNT-01', 'M1'), req('R-CNT-01', 'M2')]);
    expect(problems).toEqual([expect.stringContaining('R-CNT-01')]);
    expect(problems[0]).toMatch(/duplicate/i);
  });

  it('fails on a milestone that is not in §8', () => {
    expect(problemsFor([req('R-CNT-01', 'M9')])).toEqual([expect.stringContaining('M9')]);
  });

  it('accepts every milestone in §8', () => {
    const all = ['M0', 'M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'MX'];
    const requirements = all.map((m, i) => req(`R-T-0${i}`, m));
    expect(problemsFor(requirements, [])).toEqual([]);
  });

  it.each([
    ['too high', 3],
    ['too low', 1],
    ['missing', undefined],
    ['not a number', '2'],
  ])('fails when total is %s', (_, total) => {
    const text = requirementsYml([req('R-CNT-01', 'M1'), req('R-CNT-02', 'M1')], { total });
    expect(text.includes('"total"')).toBe(total !== undefined);
    expect(problemsFor(text)).toEqual([expect.stringContaining('total')]);
  });

  it('fails when requirements is not a list', () => {
    expect(problemsFor('version: 1\ntotal: 0\nrequirements: none\n')).toEqual([
      expect.stringContaining('requirements'),
    ]);
  });

  it('fails on a YAML syntax error', () => {
    expect(problemsFor('total: 1\nrequirements:\n  - id: [R-CNT-01\n')).toEqual([
      expect.stringContaining('docs/requirements.yml'),
    ]);
  });

  it('fails on a duplicate key, which YAML parsers otherwise resolve silently', () => {
    const text =
      'total: 1\nrequirements:\n  - id: R-CNT-01\n    title: T\n    summary: S\n' +
      '    milestone: M1\n    milestone: M2\n';
    expect(problemsFor(text)).toEqual([expect.stringContaining('milestone')]);
  });

  it('fails when requirements.yml is missing', () => {
    const root = project({});
    const problems = checkTrace(join(root, 'nowhere')).problems;
    expect(problems).toEqual(
      expect.arrayContaining([expect.stringContaining('docs/requirements.yml')]),
    );
  });
});

describe('checkTrace thresholds', () => {
  it('fails on an enforced milestone that is not in §8', () => {
    const root = project({ requirements: [req('R-CNT-01', 'M1')], enforced: ['M0', 'M8'] });
    expect(checkTrace(root).problems).toEqual([expect.stringContaining('M8')]);
  });

  it('fails when gates/thresholds.json is malformed', () => {
    const root = project({ files: { 'gates/thresholds.json': '{}' } });
    expect(checkTrace(root).problems).toEqual(
      expect.arrayContaining([expect.stringContaining('thresholds.json')]),
    );
  });
});

describe('trace.ts as the G-TRACE gate', () => {
  const run = (root: string) => {
    const resultFile = join(root, 'result.json');
    const out = spawnSync(process.execPath, [SCRIPT], {
      cwd: root,
      env: { ...process.env, GATE_RESULT: resultFile },
      encoding: 'utf8',
    });
    return { ...out, result: JSON.parse(readFileSync(resultFile, 'utf8')) };
  };

  it('exits 0 and records coverage as x/total for the gate report', () => {
    const root = project({
      requirements: [req('R-CNT-01', 'M1'), req('R-CNT-02', 'M1')],
      features: { 'a.feature': feature(scenario('  @R-CNT-01')) },
    });
    const { status, stdout, result } = run(root);
    expect(status).toBe(0);
    expect(stdout).toContain('1/2');
    expect(result).toMatchObject({
      value: '1/2',
      metrics: { covered: 1, total: 2 },
      enforcedMilestones: ['M0'],
      problems: [],
    });
  });

  it('exits 1 and lists the problems when the gate fails', () => {
    const root = project({ requirements: [req('R-SELF-01', 'M0')] });
    const { status, stdout, result } = run(root);
    expect(status).toBe(1);
    expect(stdout).toContain('R-SELF-01');
    expect(result.value).toBe('0/1');
    expect(result.problems).toEqual([expect.stringContaining('R-SELF-01')]);
  });
});
