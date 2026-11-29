// The S0.5 gate scripts, started the way their manifests start them: directly by Node, reading
// $GATE_RESULT. Each test runs in an empty directory, where the gate must fail, not pass silently.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..', '..');

function cli(script: string, args: string[], withResult: boolean) {
  const cwd = mkdtempSync(join(tmpdir(), 'gate-cli-'));
  const result = join(cwd, 'result.json');
  const env = { ...process.env, GATE_RESULT: withResult ? result : '' };
  const out = spawnSync(process.execPath, [join(ROOT, 'gates/scripts', script), ...args], {
    cwd,
    env,
    encoding: 'utf8',
  });
  return { status: out.status, stdout: out.stdout, result, written: existsSync(result) };
}

const GATES: [script: string, args: string[], label: string][] = [
  ['html.ts', [], 'html: FAIL.'],
  ['links.ts', ['internal'], 'links (internal): FAIL.'],
  ['redact.ts', [], 'redact: FAIL.'],
  ['js-budget.ts', [], 'js: FAIL.'],
  ['lighthouse.ts', [], 'lighthouse: FAIL.'],
];

describe('the gate scripts, run directly', () => {
  for (const [script, args, label] of GATES) {
    it(`${script} fails with nothing to check, and writes its result`, () => {
      const run = cli(script, args, true);
      expect(run.status).toBe(1);
      expect(run.stdout).toContain(label);
      expect(JSON.parse(readFileSync(run.result, 'utf8')).problems.length).toBeGreaterThan(0);
    });

    it(`${script} runs without a result file`, () => {
      const run = cli(script, args, false);
      expect(run.status).toBe(1);
      expect(run.written).toBe(false);
    });
  }

  it('links.ts needs a mode', () => {
    expect(cli('links.ts', [], true).status).toBe(2);
  });
});
