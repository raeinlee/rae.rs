// G-DEPS: dependencies. Owner-controlled (whitepaper §2.4, §6.1, P9; ADR-0012).
//
// Two of G-DEPS's three checks, as a library: no high or critical advisory from `pnpm audit`,
// and every package in package.json named in an ADR. The license check, the command line and
// the gate's manifest follow once the owner has decided how build tools and shipped code are
// told apart (S0.5c, docs/plan.md).

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';

type Data = Record<string, unknown>;
const isObject = (v: unknown): v is Data =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export interface Advisory {
  id: string;
  module: string;
  severity: string;
  title: string;
  paths: string[];
}

const BLOCKING = new Set(['high', 'critical']);

/** The high and critical advisories in `pnpm audit --json` output. */
export function highSeverity(report: { advisories?: Record<string, unknown> }): Advisory[] {
  return Object.values(report.advisories ?? {})
    .filter(isObject)
    .filter((a) => BLOCKING.has(String(a.severity)))
    .map((a) => ({
      id: String(a.github_advisory_id ?? a.id),
      module: String(a.module_name),
      severity: String(a.severity),
      title: String(a.title),
      paths: (Array.isArray(a.findings) ? a.findings : [])
        .filter(isObject)
        .flatMap((f) => (Array.isArray(f.paths) ? f.paths.map(String) : [])),
    }));
}

/** Problems from one `pnpm audit --json` run: each blocking advisory, or no report at all. */
export function auditProblems(run: { status: number | null; stdout: string }): string[] {
  let report: unknown;
  try {
    report = JSON.parse(run.stdout);
  } catch {
    report = null;
  }
  if (!isObject(report) || !isObject(report.advisories)) {
    const first = run.stdout.trim().split('\n')[0] ?? '';
    return [`pnpm audit gave no JSON report (exit code ${run.status}): ${first}`];
  }
  return highSeverity(report).map(
    (a) =>
      `${a.module} has a ${a.severity} vulnerability, ${a.id}: ${a.title} (${a.paths.join(', ')}).`,
  );
}

function readYaml(file: string): unknown {
  try {
    return parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * pnpm drops advisories listed in auditConfig (ignoreCves, ignoreGhsas) from its report, and
 * `pnpm config get` doesn't show them, so the gate refuses the setting wherever pnpm reads it.
 */
export function auditIgnoreProblems(root: string): string[] {
  const problems: string[] = [];
  const pkg = readYaml(join(root, 'package.json'));
  if (isObject(pkg) && isObject(pkg.pnpm) && 'auditConfig' in pkg.pnpm) {
    problems.push('package.json sets pnpm.auditConfig, which hides advisories from pnpm audit.');
  }
  const workspace = readYaml(join(root, 'pnpm-workspace.yaml'));
  if (isObject(workspace) && 'auditConfig' in workspace) {
    problems.push('pnpm-workspace.yaml sets auditConfig, which hides advisories from pnpm audit.');
  }
  const npmrc = join(root, '.npmrc');
  if (existsSync(npmrc) && /audit/i.test(readFileSync(npmrc, 'utf8'))) {
    problems.push('.npmrc sets audit options, which can hide advisories from pnpm audit.');
  }
  return problems;
}

/** The environment without variables that set npm or pnpm audit options. */
export function auditEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([k]) => !/^p?npm_config_.*audit/i.test(k)));
}

const DEPENDENCY_FIELDS = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
  'peerDependencies',
];

/** Packages in package.json that no ADR in docs/adr/ names, written in backticks (P9). */
export function unnamedPackages(root: string): string[] {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as Data;
  const names = DEPENDENCY_FIELDS.flatMap((field) =>
    isObject(pkg[field]) ? Object.keys(pkg[field]) : [],
  );
  const dir = join(root, 'docs', 'adr');
  const adrs = existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => /^\d{4}-.*\.md$/.test(f))
        .map((f) => readFileSync(join(dir, f), 'utf8'))
        .join('\n')
    : '';
  return [...new Set(names)].filter((name) => !adrs.includes(`\`${name}\``)).sort();
}
