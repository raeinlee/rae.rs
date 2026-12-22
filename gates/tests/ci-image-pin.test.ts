// The CI image is named once, by digest, in ci-image-pin.yml, and the gauntlet and nightly
// workflows both run their browser jobs in it with the same container options (ADR-0086 §3,
// ADR-0087, ADR-0088).

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const WORKFLOWS = join(import.meta.dirname, '..', '..', '.github', 'workflows');
const read = (file: string) => readFileSync(join(WORKFLOWS, file), 'utf8');
/** A GitHub Actions expression, as the workflows write it. */
const expr = (e: string) => `\${{ ${e} }}`;

interface Job {
  uses?: string;
  needs?: string | string[];
  container?: { image?: string; options?: string };
  steps?: { id?: string; name?: string; if?: string; env?: Record<string, string>; run?: string }[];
}
const jobsOf = (file: string) => (parse(read(file)) as { jobs: Record<string, Job> }).jobs;

describe('the CI image pin', () => {
  const pin = jobsOf('ci-image-pin.yml').pin;
  const env = pin?.steps?.find((s) => s.id === 'pin')?.env ?? {};

  it('names the image by digest, never by tag, and checks that it does', () => {
    expect(env.IMAGE).toMatch(/^ghcr\.io\/raeinlee\/rae\.rs-ci@sha256:[0-9a-f]{64}$/);
    expect(pin?.steps?.find((s) => s.id === 'pin')?.run).toContain('@sha256:[0-9a-f]{64}$');
    expect(env.OPTIONS).toBe('--ipc=host --user 1001');
  });

  it('is the only workflow that names a digest of the image', () => {
    const naming = readdirSync(WORKFLOWS).filter((f) => read(f).includes('rae.rs-ci@sha256:'));
    expect(naming).toEqual(['ci-image-pin.yml']);
  });

  it.each([
    // The gauntlet's gate jobs also wait for its plan, which picks them (ADR-0116).
    ['gauntlet.yml', 'gates', ['image', 'plan']],
    ['nightly.yml', 'gates', 'image'],
  ])('%s runs its image jobs in the pinned image, with its options', (file, job, needs) => {
    const jobs = jobsOf(file);
    expect(jobs.image?.uses).toBe('./.github/workflows/ci-image-pin.yml');
    expect(jobs[job]?.needs).toEqual(needs);
    expect(jobs[job]?.container).toEqual({
      image: expr("matrix.in_image && needs.image.outputs.image || ''"),
      options: expr('needs.image.outputs.options'),
    });
  });
});

describe('the tool cache', () => {
  it.each(['gauntlet.yml', 'nightly.yml'])(
    '%s saves it only when the gates ran, so a job that failed before them saves no empty cache',
    (file) => {
      const steps = jobsOf(file).gates?.steps ?? [];
      const run = steps.find((s) => s.run === `node gates/run.mjs ${expr('matrix.select')}`);
      expect(run?.id).toBe('gates');
      const save = steps.find((s) => s.name === 'Save tool downloads');
      expect(save?.if).toBe(
        "always() && (steps.gates.outcome == 'success' || steps.gates.outcome == 'failure') && steps.tools.outputs.cache-hit != 'true'",
      );
    },
  );
});
