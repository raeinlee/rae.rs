import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  auditEnv,
  auditIgnoreProblems,
  auditProblems,
  highSeverity,
  unnamedPackages,
} from '../scripts/deps.ts';

const ROOT = join(import.meta.dirname, '..', '..');

function project(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'g-deps-'));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

const advisory = (id: number, module: string, severity: string, ghsa = `GHSA-${id}`) => ({
  id,
  module_name: module,
  severity,
  github_advisory_id: ghsa,
  title: `Problem in ${module}`,
  findings: [{ version: '1.0.0', paths: [`.>${module}`], dev: true }],
});

describe('highSeverity', () => {
  it('keeps the high and critical advisories in pnpm audit --json output', () => {
    const report = {
      advisories: {
        1: advisory(1, 'qs', 'moderate'),
        2: advisory(2, 'tar', 'high'),
        3: advisory(3, 'ws', 'critical'),
        4: advisory(4, 'x', 'low'),
      },
      metadata: { vulnerabilities: { high: 1, critical: 1 } },
    };
    expect(highSeverity(report)).toEqual([
      { id: 'GHSA-2', module: 'tar', severity: 'high', title: 'Problem in tar', paths: ['.>tar'] },
      { id: 'GHSA-3', module: 'ws', severity: 'critical', title: 'Problem in ws', paths: ['.>ws'] },
    ]);
  });

  it('finds none in a report without advisories', () => {
    expect(highSeverity({ advisories: {} })).toEqual([]);
    expect(highSeverity({})).toEqual([]);
  });

  it('reads advisories with no GitHub id, findings or paths', () => {
    const bare = { id: 9, module_name: 'm', severity: 'high', title: 't' };
    const noPaths = { ...bare, id: 10, findings: [{ version: '1' }] };
    expect(highSeverity({ advisories: { 9: bare, 10: noPaths } })).toEqual([
      { id: '9', module: 'm', severity: 'high', title: 't', paths: [] },
      { id: '10', module: 'm', severity: 'high', title: 't', paths: [] },
    ]);
  });
});

describe('auditProblems', () => {
  it('turns audit output into problems', () => {
    const report = JSON.stringify({ advisories: { 2: advisory(2, 'tar', 'high') } });
    expect(auditProblems({ status: 1, stdout: report })).toEqual([
      'tar has a high vulnerability, GHSA-2: Problem in tar (.>tar).',
    ]);
    expect(auditProblems({ status: 1, stdout: JSON.stringify({ advisories: {} }) })).toEqual([]);
  });

  it('fails when pnpm audit gives no report, for example without the registry', () => {
    expect(auditProblems({ status: 1, stdout: 'ERR_PNPM_AUDIT_BAD_RESPONSE' })).toEqual([
      'pnpm audit gave no JSON report (exit code 1): ERR_PNPM_AUDIT_BAD_RESPONSE',
    ]);
    expect(auditProblems({ status: 1, stdout: '{"error":{"code":"ENOTFOUND"}}' })).toEqual([
      'pnpm audit gave no JSON report (exit code 1): {"error":{"code":"ENOTFOUND"}}',
    ]);
  });
});

describe('auditIgnoreProblems', () => {
  it('passes a project that ignores no advisory', () => {
    expect(auditIgnoreProblems(project({ 'package.json': '{"name":"x"}' }))).toEqual([]);
  });

  it('rejects every place pnpm reads audit exceptions from', () => {
    const root = project({
      'package.json': JSON.stringify({
        name: 'x',
        pnpm: { auditConfig: { ignoreCves: ['CVE-1'] } },
      }),
      'pnpm-workspace.yaml': 'auditConfig:\n  ignoreGhsas:\n    - GHSA-1\n',
      '.npmrc': 'audit-level=critical\n',
    });
    expect(auditIgnoreProblems(root)).toEqual([
      'package.json sets pnpm.auditConfig, which hides advisories from pnpm audit.',
      'pnpm-workspace.yaml sets auditConfig, which hides advisories from pnpm audit.',
      '.npmrc sets audit options, which can hide advisories from pnpm audit.',
    ]);
  });
});

describe('auditEnv', () => {
  it('removes environment variables that set audit options', () => {
    expect(
      auditEnv({
        PATH: '/bin',
        npm_config_audit_level: 'critical',
        PNPM_CONFIG_AUDIT_CONFIG: '{}',
        pnpm_config_auditConfig: '{}',
      }),
    ).toEqual({ PATH: '/bin' });
  });
});

describe('unnamedPackages', () => {
  it('lists the packages in package.json that no ADR names in backticks', () => {
    const root = project({
      'package.json': JSON.stringify({
        dependencies: { astro: '1', '@noble/hashes': '2' },
        devDependencies: { vitest: '5', 'left-pad': '1' },
        optionalDependencies: { fsevents: '2' },
      }),
      'docs/adr/0001-stack.md':
        '| `astro` | `@noble/hashes` |\nleft-pad is mentioned without backticks.\n',
      'docs/adr/0002-x.md': 'Uses `vitest`.\n',
      'docs/notes.md': '`fsevents`\n',
    });
    expect(unnamedPackages(root)).toEqual(['fsevents', 'left-pad']);
  });

  it('finds every package in this repository named in an ADR', () => {
    expect(unnamedPackages(ROOT)).toEqual([]);
  });
});
