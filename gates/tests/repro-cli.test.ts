// G-REPRO started the way its manifest starts it: directly by Node, in the repository root,
// reading $GATE_RESULT.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALLOWLIST_FILE } from '../scripts/repro.ts';
import { gitRepo } from './git-repo.ts';

const ROOT = join(import.meta.dirname, '..', '..');

function cli(cwd: string, withResult: boolean) {
  const result = join(mkdtempSync(join(tmpdir(), 'repro-cli-')), 'result.json');
  const out = spawnSync(process.execPath, [join(ROOT, 'gates/scripts/repro.ts')], {
    cwd,
    env: { ...process.env, GATE_RESULT: withResult ? result : '' },
    encoding: 'utf8',
  });
  return { status: out.status, stdout: out.stdout, result, written: existsSync(result) };
}

const good = () =>
  gitRepo({
    'package.json': JSON.stringify({ scripts: { build: 'node build.mjs' } }),
    'build.mjs': `import { mkdirSync, writeFileSync } from 'node:fs';
mkdirSync('dist'); writeFileSync('dist/index.html', '<p>same</p>');`,
    [ALLOWLIST_FILE]: '[]\n',
  });

describe('repro.ts on the command line', () => {
  it('fails outside a git repository, and writes its result', () => {
    const run = cli(mkdtempSync(join(tmpdir(), 'repro-empty-')), true);
    expect(run.status).toBe(1);
    expect(run.stdout).toContain('repro: FAIL.');
    expect(JSON.parse(readFileSync(run.result, 'utf8')).problems.length).toBeGreaterThan(0);
  });

  it('passes on a site that builds the same twice, and writes its result', () => {
    const run = cli(good(), true);
    expect(run.status).toBe(0);
    expect(run.stdout).toContain('repro: PASS. 2 clean builds: 1 file(s), 0 difference(s).');
    expect(JSON.parse(readFileSync(run.result, 'utf8')).metrics.files).toBe(1);
  });

  it('runs without a result file', () => {
    const run = cli(good(), false);
    expect(run.status).toBe(0);
    expect(run.written).toBe(false);
  });
});
