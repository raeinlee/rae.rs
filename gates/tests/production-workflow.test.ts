// The production check (.github/workflows/production.yml; ADR-0026, ADR-0095): it targets the
// address the repository publishes (SITE_ADDRESS), starts after any of Cloudflare's successful
// "Workers Builds: …" checks, and runs the same scenarios as `pnpm test:deployed`.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { SITE_ADDRESS } from '../../src/lib/page/feeds.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const text = readFileSync(join(ROOT, '.github/workflows/production.yml'), 'utf8');

interface Step {
  name?: string;
  run?: string;
}
const workflow = parse(text) as {
  env?: Record<string, string>;
  jobs: { production: { if: string; env?: Record<string, string>; steps: Step[] } };
};
const job = workflow.jobs.production;
const featuresIn = (command: string) => command.match(/features\/\S+\.feature/g) ?? [];

describe('the production workflow', () => {
  it('names no host: it takes the address from SITE_ADDRESS', () => {
    expect(text).not.toMatch(/workers\.dev/);
    expect(workflow.env?.SITE_URL).toBeUndefined();
    expect(job.env?.SITE_URL).toBeUndefined();

    const read = job.steps.find((s) => s.run?.includes('SITE_ADDRESS'));
    expect(read?.run).toBeDefined();
    const dir = mkdtempSync(join(tmpdir(), 'production-env-'));
    try {
      const env = join(dir, 'env');
      writeFileSync(env, '');
      execFileSync('bash', ['-e', '-c', read?.run ?? ''], {
        cwd: ROOT,
        env: { ...process.env, GITHUB_ENV: env },
      });
      expect(readFileSync(env, 'utf8')).toBe(`SITE_URL=${new URL(SITE_ADDRESS).origin}\n`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('starts after any successful "Workers Builds: …" check, not one Worker\'s', () => {
    expect(job.if.replace(/\s+/g, ' ').trim()).toBe(
      "github.event_name != 'check_run' || " +
        "(startsWith(github.event.check_run.name, 'Workers Builds: ') && " +
        "github.event.check_run.conclusion == 'success')",
    );
  });

  it('runs the scenarios `pnpm test:deployed` runs, the deployed links among them', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };
    const deployed = featuresIn(pkg.scripts['test:deployed'] ?? '');
    const run = job.steps.find((s) => s.name === 'Run the scenarios against production')?.run;
    expect(deployed).toContain('features/site/deployed-links.feature');
    expect(featuresIn(run ?? '')).toEqual(deployed);
  });
});
