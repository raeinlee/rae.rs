import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  type Direction,
  limit,
  meets,
  parseThresholds,
  readThresholds,
  ThresholdsError,
} from '../scripts/thresholds.ts';

const ROOT = join(import.meta.dirname, '..', '..');

const valid = () => ({
  limits: {
    'coverage.lib.lines': { value: 98, direction: 'min', unit: '%', source: '§6.1 G-COV' },
    'codesize.fileLines': { value: 300, direction: 'max', unit: 'lines', source: '§6.1' },
  },
  trace: { enforcedMilestones: ['M0'] },
});

function problemsOf(data: unknown): string[] {
  try {
    parseThresholds(typeof data === 'string' ? data : JSON.stringify(data));
    return [];
  } catch (err) {
    if (err instanceof ThresholdsError) return err.problems;
    throw err;
  }
}

function withLimit(entry: unknown, id = 'coverage.lib.lines') {
  const data = valid();
  return { ...data, limits: { ...data.limits, [id]: entry } };
}

const entry = { value: 98, direction: 'min', unit: '%', source: '§6.1 G-COV' };

describe('parseThresholds', () => {
  it('accepts a well-formed file', () => {
    const t = parseThresholds(JSON.stringify(valid()));
    expect(t.limits['coverage.lib.lines']?.direction).toBe('min');
    expect(t.trace.enforcedMilestones).toEqual(['M0']);
  });

  it('accepts a $comment for readers', () => {
    expect(problemsOf({ $comment: 'What this file is.', ...valid() })).toEqual([]);
  });

  it('rejects text that is not JSON', () => {
    expect(problemsOf('{ limits: ')).toEqual([expect.stringContaining('JSON')]);
  });

  it('rejects a file that is not a JSON object', () => {
    expect(problemsOf([])).toEqual([expect.stringContaining('object')]);
  });

  it('rejects a top-level key it does not know, so no number escapes the ratchet', () => {
    expect(problemsOf({ ...valid(), budgets: { home: 12 } })).toEqual([
      expect.stringContaining('budgets'),
    ]);
  });

  it('rejects the retired "mock" switch (ADR-0077)', () => {
    expect(problemsOf({ ...valid(), mock: { enforceOnRepo: false } })).toEqual([
      expect.stringContaining('"mock"'),
    ]);
  });

  it.each(['limits', 'trace'])('rejects a file without "%s"', (key) => {
    const data: Record<string, unknown> = valid();
    delete data[key];
    expect(problemsOf(data)).toEqual([expect.stringContaining(key)]);
  });

  it('rejects a limit without a direction', () => {
    const { direction: _, ...rest } = entry;
    const problems = problemsOf(withLimit(rest));
    expect(problems).toEqual([expect.stringContaining('coverage.lib.lines')]);
    expect(problems[0]).toContain('direction');
  });

  it('rejects a direction other than min or max', () => {
    expect(problemsOf(withLimit({ ...entry, direction: 'up' }))).toEqual([
      expect.stringContaining('direction'),
    ]);
  });

  it.each([
    ['a string', '98'],
    ['a negative number', -1],
    ['missing', undefined],
  ])('rejects a value that is %s', (_, value) => {
    expect(problemsOf(withLimit({ ...entry, value }))).toEqual([expect.stringContaining('value')]);
  });

  it.each(['unit', 'source'])('rejects a limit without a %s', (field) => {
    const data: Record<string, unknown> = { ...entry };
    delete data[field];
    expect(problemsOf(withLimit(data))).toEqual([expect.stringContaining(field)]);
  });

  it('rejects a limit field it does not know', () => {
    expect(problemsOf(withLimit({ ...entry, tolerance: 2 }))).toEqual([
      expect.stringContaining('tolerance'),
    ]);
  });

  it('accepts blocking: false, and rejects a blocking that is not a boolean', () => {
    expect(problemsOf(withLimit({ ...entry, blocking: false }))).toEqual([]);
    expect(problemsOf(withLimit({ ...entry, blocking: 'no' }))).toEqual([
      expect.stringContaining('blocking'),
    ]);
  });

  it('rejects a limit id that is not a dotted camelCase name', () => {
    expect(problemsOf(withLimit(entry, 'Coverage lib'))).toEqual([
      expect.stringContaining('Coverage lib'),
    ]);
  });

  it.each([
    ['not a list', 'M0'],
    ['a name that is not a milestone', ['M0', 'Q1']],
    ['a duplicate', ['M0', 'M0']],
  ])('rejects trace.enforcedMilestones that is %s', (_, enforcedMilestones) => {
    expect(problemsOf({ ...valid(), trace: { enforcedMilestones } })).toEqual([
      expect.stringContaining('enforcedMilestones'),
    ]);
  });

  it('rejects a limit that is not an object', () => {
    expect(problemsOf(withLimit(98))).toEqual([expect.stringContaining('must be an object')]);
  });

  it('rejects unknown keys in trace', () => {
    const trace = { enforcedMilestones: [], extra: 1 };
    expect(problemsOf({ ...valid(), trace })).toEqual([expect.stringContaining('extra')]);
  });

  it('reports every problem at once', () => {
    const data = withLimit({ value: -1 });
    expect(problemsOf(data).length).toBeGreaterThanOrEqual(4);
  });
});

describe('limit', () => {
  const t = parseThresholds(JSON.stringify(valid()));

  it('returns the named limit', () => {
    expect(limit(t, 'codesize.fileLines').value).toBe(300);
  });

  it('throws, naming the limit, when it is missing', () => {
    expect(() => limit(t, 'codesize.functionLines')).toThrow(ThresholdsError);
    expect(() => limit(t, 'codesize.functionLines')).toThrow(/codesize\.functionLines/);
  });
});

describe('meets', () => {
  const at = (value: number, direction: Direction) => ({ value, direction, unit: '', source: '' });

  it('passes a min limit at or above its value', () => {
    expect(meets(at(98, 'min'), 98)).toBe(true);
    expect(meets(at(98, 'min'), 99.5)).toBe(true);
    expect(meets(at(98, 'min'), 97.9)).toBe(false);
  });

  it('passes a max limit at or below its value', () => {
    expect(meets(at(300, 'max'), 300)).toBe(true);
    expect(meets(at(300, 'max'), 1)).toBe(true);
    expect(meets(at(300, 'max'), 301)).toBe(false);
  });

  it('fails a measurement that is not a number', () => {
    expect(meets(at(0, 'max'), Number.NaN)).toBe(false);
  });
});

describe('readThresholds', () => {
  it('reads gates/thresholds.json under the given root', () => {
    const root = mkdtempSync(join(tmpdir(), 'thresholds-'));
    mkdirSync(join(root, 'gates'));
    writeFileSync(join(root, 'gates', 'thresholds.json'), JSON.stringify(valid()));
    expect(readThresholds(root).trace.enforcedMilestones).toEqual(['M0']);
  });

  it('names the file when it is missing', () => {
    const root = mkdtempSync(join(tmpdir(), 'thresholds-'));
    expect(() => readThresholds(root)).toThrow(/gates\/thresholds\.json/);
  });
});

// Every numeric pass/fail limit in whitepaper §3 and §6, at the value the spec sets (ADR-0004).
// The repo's file may be stricter than these, never looser, and may hold no other limit.
type SpecLimit = { value: number; direction: Direction; blocking?: false };
const SPEC: Record<string, SpecLimit> = {
  // §6.1 G-CODESIZE, G-LINT, G-UNIT
  'codesize.fileLines': { value: 300, direction: 'max' },
  'codesize.functionLines': { value: 40, direction: 'max' },
  'lint.cognitiveComplexity': { value: 10, direction: 'max' },
  'unit.propertyRuns': { value: 1000, direction: 'min' },
  // §6.1 G-COV
  'coverage.lib.lines': { value: 98, direction: 'min' },
  'coverage.lib.branches': { value: 98, direction: 'min' },
  'coverage.lib.functions': { value: 98, direction: 'min' },
  'coverage.repo.lines': { value: 90, direction: 'min' },
  'coverage.repo.branches': { value: 90, direction: 'min' },
  'coverage.repo.functions': { value: 90, direction: 'min' },
  // §6.1 G-MUT; "other" is the two privacy files; ascii and bloom are no longer measured (ADR-0126)
  'mutation.crypto': { value: 90, direction: 'min' },
  'mutation.snapshot': { value: 90, direction: 'min' },
  'mutation.chain': { value: 90, direction: 'min' },
  'mutation.ec': { value: 90, direction: 'min' },
  'mutation.signer': { value: 90, direction: 'min' },
  'mutation.ascii': { value: 80, direction: 'min' },
  'mutation.bloom': { value: 80, direction: 'min' },
  'mutation.other': { value: 80, direction: 'min' },
  // G-VIS, removed: no longer measured, kept because G-RATCHET rejects a removed limit (ADR-0129)
  'visual.pixelDiff': { value: 0.1, direction: 'max' },
  // R-NFR-01, R-NFR-05 (G-LH)
  'lighthouse.performance': { value: 95, direction: 'min' },
  'lighthouse.lcp': { value: 1500, direction: 'max' },
  'lighthouse.tbt': { value: 50, direction: 'max' },
  'lighthouse.cls': { value: 0.01, direction: 'max' },
  'lighthouse.seo': { value: 100, direction: 'min' },
  // R-NFR-02, R-ASC-09 (G-JS)
  'js.static': { value: 0, direction: 'max' },
  'js.home': { value: 12, direction: 'max' },
  'js.about': { value: 14, direction: 'max' },
  'js.notFound': { value: 10, direction: 'max' },
  'js.verify': { value: 35, direction: 'max' },
  'js.search': { value: 20, direction: 'max' },
  'js.heroIsland': { value: 12, direction: 'max' },
  // R-ASC-09 (G-BENCH): the failure limit, and the target that only warns
  'bench.torus': { value: 8, direction: 'max' },
  'bench.torusTarget': { value: 4, direction: 'max', blocking: false },
  // R-ASC-04, R-ASC-06, R-NFR-04
  'ascii.fps': { value: 20, direction: 'max' },
  'ascii.flashesPerSecond': { value: 3, direction: 'max' },
  'a11y.textContrast': { value: 4.5, direction: 'min' },
  // R-EXP-01, E4
  'experiment.overlay': { value: 600, direction: 'max' },
  'experiment.cls': { value: 0, direction: 'max' },
  'experiment.lcpVsControl': { value: 5, direction: 'max' },
  'experiment.tbt': { value: 50, direction: 'max' },
};

describe('the repository’s gates/thresholds.json', () => {
  const thresholds = readThresholds(ROOT);

  it.each(Object.entries(SPEC))(
    'has %s, with its direction, at least as strict as the spec',
    (id, spec) => {
      const actual = limit(thresholds, id);
      expect(actual.direction).toBe(spec.direction);
      if (spec.direction === 'min') expect(actual.value).toBeGreaterThanOrEqual(spec.value);
      else expect(actual.value).toBeLessThanOrEqual(spec.value);
      expect(actual.blocking ?? true).toBe(spec.blocking ?? true);
    },
  );

  it('holds no limit that the spec list above does not name', () => {
    expect(Object.keys(thresholds.limits).sort()).toEqual(Object.keys(SPEC).sort());
  });

  it('enforces M0 traceability (ADR-0003)', () => {
    expect(thresholds.trace.enforcedMilestones).toContain('M0');
  });

  it('agrees with the cognitive complexity limit pinned in gates/biome.base.json', () => {
    const biome = JSON.parse(readFileSync(join(ROOT, 'gates', 'biome.base.json'), 'utf8'));
    const rule = biome.linter.rules.complexity.noExcessiveCognitiveComplexity;
    expect(rule.options.maxAllowedComplexity).toBe(
      limit(thresholds, 'lint.cognitiveComplexity').value,
    );
  });
});
