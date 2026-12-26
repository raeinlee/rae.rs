// The CI image is named once, by digest, in ci-image-pin.yml, and the gauntlet and nightly
// workflows both run their browser jobs in it with the same container options (ADR-0086 §3,
// ADR-0087, ADR-0088). Those jobs share one saved copy of the browsers (ADR-0132).

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { BROWSERS_DIR, IMAGE_PLAYWRIGHT } from '../scripts/playwright-gate.ts';

const WORKFLOWS = join(import.meta.dirname, '..', '..', '.github', 'workflows');
const read = (file: string) => readFileSync(join(WORKFLOWS, file), 'utf8');
/** A GitHub Actions expression, as the workflows write it. */
const expr = (e: string) => `\${{ ${e} }}`;

interface Job {
  uses?: string;
  needs?: string | string[];
  container?: { image?: string; options?: string };
  steps?: Step[];
}
interface Step {
  id?: string;
  name?: string;
  if?: string;
  uses?: string;
  env?: Record<string, string>;
  with?: Record<string, string>;
  run?: string;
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
        "always() && (steps.gates.outcome == 'success' || steps.gates.outcome == 'failure') && !matrix.in_image && steps.tools.outputs.cache-hit != 'true'",
      );
    },
  );

  it.each(['gauntlet.yml', 'nightly.yml'])(
    '%s keeps it for the jobs on the bare runner: an image job would save another copy of the browsers',
    (file) => {
      const steps = jobsOf(file).gates?.steps ?? [];
      const restore = steps.find((s) => s.name === 'Restore tool downloads');
      expect(restore?.if).toBe(expr('!matrix.in_image'));
      expect(restore?.with?.path).toBe('.cache/tools');
    },
  );
});

describe('the shared browser cache (ADR-0132)', () => {
  const stepsOf = (file: string) => jobsOf(file).gates?.steps ?? [];
  const restoreOf = (file: string) => stepsOf(file).find((s) => s.name === 'Restore the browsers');

  it.each(['gauntlet.yml', 'nightly.yml'])(
    '%s restores it in every image job, by the OS and the exact Playwright version alone',
    (file) => {
      const restore = restoreOf(file);
      expect(restore?.uses).toMatch(/^actions\/cache\/restore@[0-9a-f]{40}$/);
      expect(restore?.if).toBe('matrix.in_image');
      expect(restore?.with).toEqual({
        path: BROWSERS_DIR,
        key: `playwright-browsers-${expr('runner.os')}-${expr('steps.playwright.outputs.version')}`,
      });
      expect(restore?.with?.key).not.toMatch(/matrix\.|hashFiles|gates\//);
    },
  );

  it.each(['gauntlet.yml', 'nightly.yml'])(
    "%s reads that version from the image's variable, before the restore, and stops without one",
    (file) => {
      const steps = stepsOf(file);
      const version = steps.find((s) => s.id === 'playwright');
      expect(version?.if).toBe('matrix.in_image');
      expect(version?.run).toBe(
        `echo "version=\${${IMAGE_PLAYWRIGHT}:?is not set in the CI image}" >> "$GITHUB_OUTPUT"`,
      );
      const restore = steps.findIndex((s) => s.name === 'Restore the browsers');
      expect(steps.indexOf(version as Step)).toBeLessThan(restore);
    },
  );

  it('uses the same key and path in both workflows', () => {
    expect(restoreOf('gauntlet.yml')?.with).toBeDefined();
    expect(restoreOf('nightly.yml')?.with).toEqual(restoreOf('gauntlet.yml')?.with);
  });

  it('is saved by one step in all the workflows, and no other step can save the browsers', () => {
    const saves = readdirSync(WORKFLOWS).flatMap((file) =>
      Object.values(jobsOf(file)).flatMap((job) =>
        (job.steps ?? [])
          // `actions/cache` itself saves too, when its job ends.
          .filter((s) => /^actions\/cache(\/save)?@/.test(s.uses ?? ''))
          .filter((s) => /\.cache(\/tools|\/?$)/m.test(s.with?.path ?? ''))
          .filter((s) => !s.if?.includes('!matrix.in_image'))
          .map((s) => `${file}: ${s.name}`),
      ),
    );
    expect(saves).toEqual(['gauntlet.yml: Save the browsers']);
  });
});
