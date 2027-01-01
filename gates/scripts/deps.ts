// G-DEPS: dependencies. Owner-controlled (whitepaper §2.4, §6.1, P9; ADR-0012).
//
//   node gates/scripts/deps.ts      writes $GATE_RESULT
//
// Three checks:
// - no high or critical advisory from `pnpm audit`, in any package, and no audit exceptions;
// - every package in package.json named in an ADR (P9);
// - every package whose code reaches visitors has a license gates/licenses.json allows
//   (gates/scripts/licenses.ts). Licenses of build and test tools are reported, never gated.
// signer/ and ops/ledger-repo/ have a package.json and lockfile of their own, which pnpm's run at
// the root doesn't read. The first two checks run on each of them too (ADR-0151).

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import {
  allowedFor,
  clientImports,
  LICENSE_POLICY,
  type LicensePolicy,
  parseLicensePolicy,
  readLockfile,
  shippedPackages,
  spdxAllows,
} from './licenses.ts';

export {
  clientImports,
  LICENSE_POLICY,
  parseLicensePolicy,
  readLockfile,
  shippedPackages,
  spdxAllows,
};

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
    const first = run.stdout.trim().split('\n', 1).join('');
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

/** Packages in `folder`'s package.json that no ADR in docs/adr/ names, written in backticks (P9). */
export function unnamedPackages(root: string, folder = '.'): string[] {
  const pkg = JSON.parse(readFileSync(join(root, folder, 'package.json'), 'utf8')) as Data;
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

// ---------------------------------------------------------------------------------------------
// The gate.

/** Runs pnpm with these arguments in the repository, returning its exit code and output. */
export type CommandRunner = (args: string[]) => { status: number | null; stdout: string };

/** Each package's license, by name@version, from `pnpm licenses list --json`. */
function licenseMap(stdout: string): Map<string, string> {
  let report: unknown;
  try {
    report = JSON.parse(stdout);
  } catch {
    report = null;
  }
  if (!isObject(report)) {
    throw new Error(`pnpm licenses list gave no JSON report: ${stdout.trim().split('\n')[0]}`);
  }
  const pairs = Object.entries(report).flatMap(([license, entries]) =>
    (Array.isArray(entries) ? entries.filter(isObject) : []).flatMap((e) =>
      (Array.isArray(e.versions) ? e.versions : []).map((v): [string, string] => [
        `${String(e.name)}@${String(v)}`,
        String(e.license ?? license),
      ]),
    ),
  );
  return new Map(pairs);
}

const nameOf = (id: string) => id.slice(0, id.lastIndexOf('@'));

/** A problem for each shipped package whose license is missing or not allowed. */
function shippedProblems(
  ids: string[],
  licenses: Map<string, string>,
  policy: LicensePolicy,
): string[] {
  return ids.flatMap((id) => {
    const license = licenses.get(id);
    if (license === undefined)
      return [`${id} ships to visitors, and pnpm reports no license for it.`];
    if (spdxAllows(license, allowedFor(nameOf(id), policy))) return [];
    return [
      `${id} ships to visitors under ${license}, which ${LICENSE_POLICY} does not allow for shipped code.`,
    ];
  });
}

/** How many tool packages (those that don't ship) carry each license. */
function countTools(licenses: Map<string, string>, shipped: Set<string>): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const [id, license] of licenses) {
    if (!shipped.has(id)) counts[license] = (counts[license] ?? 0) + 1;
  }
  return counts;
}

/** Shipped packages and their licenses, the problems with them, and tool licenses by count. */
function licenseCheck(root: string, run: CommandRunner) {
  const policy = parseLicensePolicy(readFileSync(join(root, LICENSE_POLICY), 'utf8'));
  const client = clientImports(root);
  const shipped = shippedPackages(readLockfile(root), client.packages);
  const licenses = licenseMap(run(['licenses', 'list', '--json']).stdout);
  const problems = [
    ...client.problems,
    ...shipped.problems,
    ...shippedProblems(shipped.packages, licenses, policy),
  ];
  const toolLicenses = countTools(licenses, new Set(shipped.packages));
  const list = shipped.packages.map((id) => ({ id, license: licenses.get(id) ?? null }));
  return { shipped: list, toolLicenses, problems };
}

/** Folders that may install from a package.json and lockfile of their own. */
const OWN_PROJECTS = ['signer', 'ops/ledger-repo'];

/** What the audit and the ADRs say about the packages `folder` installs. */
function packageProblems(root: string, run: CommandRunner, folder = '.'): string[] {
  const own = folder === '.' ? [] : ['--dir', folder, '--ignore-workspace'];
  return [
    ...auditProblems(run([...own, 'audit', '--json'])),
    ...auditIgnoreProblems(join(root, folder)),
    ...unnamedPackages(root, folder).map(
      (n) => `${n} is in package.json, but no ADR names it in backticks (P9).`,
    ),
  ];
}

function check(root: string, run: CommandRunner) {
  const own = OWN_PROJECTS.filter((folder) => existsSync(join(root, folder, 'package.json')));
  const problems = [
    ...packageProblems(root, run),
    ...own.flatMap((f) => packageProblems(root, run, f).map((p) => `${f}/: ${p}`)),
  ];
  const advisories = problems.filter((p) => p.includes(' vulnerability, ')).length;
  const licenses = licenseCheck(root, run);
  return { ...licenses, advisories, problems: [...problems, ...licenses.problems] };
}

export interface DepsIo {
  root: string;
  env: NodeJS.ProcessEnv;
  resultFile: string | undefined;
  write: (text: string) => void;
  run: CommandRunner;
}

/** Runs G-DEPS. Returns the exit code: 0 pass, 1 fail. */
export async function depsGate(io: DepsIo): Promise<number> {
  let outcome: ReturnType<typeof check>;
  try {
    outcome = check(io.root, io.run);
  } catch (err) {
    const problems = [String(err).replace(/^Error: /, '')];
    outcome = { shipped: [], toolLicenses: {}, advisories: 0, problems };
  }
  const { shipped, toolLicenses, advisories, problems } = outcome;
  const tools = Object.values(toolLicenses).reduce((a, n) => a + n, 0);
  const value = `${shipped.length} shipped package(s), ${advisories} high or critical advisories, ${tools} tool package(s) reported`;
  const lines = [`\ndeps: ${problems.length === 0 ? 'PASS' : 'FAIL'}. ${value}.`];
  lines.push(...problems.map((p) => `  - ${p}`));
  const byLicense = Object.entries(toolLicenses).sort(([a], [b]) => a.localeCompare(b));
  lines.push(
    `  Tool licenses (reported, not gated): ${byLicense.map(([l, n]) => `${l} ${n}`).join(', ')}.`,
  );
  io.write(`${lines.join('\n')}\n`);
  if (io.resultFile) {
    const metrics = { shipped: shipped.length, tools, advisories };
    const result = { value, metrics, shipped, toolLicenses, problems };
    writeFileSync(io.resultFile, JSON.stringify(result, null, 2));
  }
  return problems.length === 0 ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  const root = process.cwd();
  process.exitCode = await depsGate({
    root,
    env: process.env,
    resultFile: process.env.GATE_RESULT,
    write: (text) => process.stdout.write(text),
    run: (args) => {
      const out = spawnSync('pnpm', args, {
        cwd: root,
        env: auditEnv(process.env),
        encoding: 'utf8',
        maxBuffer: 256 * 1024 * 1024,
      });
      return { status: out.status, stdout: out.stdout ?? '' };
    },
  });
}
