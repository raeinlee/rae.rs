// Pinned tool settings. Owner-controlled (whitepaper §2.4; ADR-0002).
//
// tsconfig.json and biome.json are not owner-controlled, so a gate could be weakened there
// without touching a locked file. The settings that define G-TYPE and G-LINT live in gates/,
// and this script fails when the editable files drift from them:
//
//   node gates/scripts/pins.ts typescript   run by G-TYPE
//   node gates/scripts/pins.ts biome        run by G-LINT

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const PINNED_TSCONFIG = 'gates/tsconfig.strict.json';
const PINNED_BIOME = './gates/biome.base.json';
const SOURCE = /\.(ts|tsx|mts|cts|astro)$/;
const BIOME_CONFIG = /(^|\/)biome\.jsonc?$/;

/** Files git knows about or would add: tracked, plus untracked ones that are not ignored. */
function repoFiles(root: string, extra: string[] = []): string[] {
  const out = execFileSync('git', ['ls-files', '-z', '--cached', '--exclude-standard', ...extra], {
    cwd: root,
    encoding: 'utf8',
  });
  return out.split('\0').filter((f) => f !== '');
}

function message(diagnostic: ts.Diagnostic): string {
  return `tsconfig.json: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')}`;
}

function parseTsconfig(root: string): { parsed?: ts.ParsedCommandLine; problems: string[] } {
  const problems: string[] = [];
  const host: ts.ParseConfigFileHost = {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (d) => problems.push(message(d)),
  };
  const astro = { extension: '.astro', isMixedContent: true, scriptKind: ts.ScriptKind.Deferred };
  const configFile = join(root, 'tsconfig.json');
  const parsed = ts.getParsedCommandLineOfConfigFile(configFile, {}, host, undefined, undefined, [
    astro,
  ]);
  problems.push(...(parsed?.errors ?? []).map(message));
  return parsed && problems.length === 0 ? { parsed, problems } : { problems };
}

function pinnedOptions(root: string): Record<string, unknown> {
  const { config, error } = ts.readConfigFile(join(root, PINNED_TSCONFIG), ts.sys.readFile);
  if (error || typeof config?.compilerOptions !== 'object') {
    throw new Error(`${PINNED_TSCONFIG} must hold a compilerOptions object`);
  }
  return config.compilerOptions;
}

/** Problems with tsconfig.json: a pinned option changed, or a source file left unchecked. */
export function checkTypeScript(root: string): string[] {
  const { parsed, problems } = parseTsconfig(root);
  if (!parsed) return problems;
  const options: Record<string, unknown> = parsed.options;
  for (const [name, value] of Object.entries(pinnedOptions(root))) {
    if (options[name] !== value) {
      problems.push(
        `tsconfig.json: "${name}" is ${String(options[name])}, but ${PINNED_TSCONFIG} pins it to ${String(value)}.`,
      );
    }
  }
  const checked = new Set(parsed.fileNames.map((f) => realpathSync(f)));
  for (const file of repoFiles(root, ['--others'])) {
    const path = join(root, file);
    if (SOURCE.test(file) && existsSync(path) && !checked.has(realpathSync(path))) {
      problems.push(`${file} is not type-checked: tsconfig.json leaves it out.`);
    }
  }
  return problems;
}

function readBiomeJson(root: string): { config?: Record<string, unknown>; problem?: string } {
  const file = join(root, 'biome.json');
  if (!existsSync(file))
    return { problem: `biome.json is missing. It must extend ${PINNED_BIOME}.` };
  try {
    const config: unknown = JSON.parse(readFileSync(file, 'utf8'));
    if (typeof config === 'object' && config !== null && !Array.isArray(config)) {
      return { config: config as Record<string, unknown> };
    }
  } catch {
    // Reported below.
  }
  return { problem: 'biome.json must be a plain JSON object, without comments.' };
}

function biomeJsonProblems(config: Record<string, unknown>): string[] {
  const problems: string[] = [];
  const extra = Object.keys(config).filter((k) => k !== '$schema' && k !== 'extends');
  if (extra.length > 0) {
    problems.push(
      `biome.json may only set "$schema" and "extends", but it also sets ${extra.join(', ')}. Settings belong in ${PINNED_BIOME}, which changes through a gate-change PR.`,
    );
  }
  if (JSON.stringify(config.extends) !== JSON.stringify([PINNED_BIOME])) {
    problems.push(`biome.json must extend exactly ["${PINNED_BIOME}"].`);
  }
  return problems;
}

/** Problems with Biome's configuration: anything that could override the pinned rules. */
export function checkBiome(root: string): string[] {
  const { config, problem } = readBiomeJson(root);
  const problems = problem ? [problem] : biomeJsonProblems(config ?? {});
  for (const file of repoFiles(root, ['--others'])) {
    if (BIOME_CONFIG.test(file) && file !== 'biome.json') {
      problems.push(`${file}: only the root biome.json may configure Biome.`);
    }
  }
  for (const file of repoFiles(root, ['--ignored'])) {
    problems.push(`${file} is committed but matches .gitignore, so Biome never checks it.`);
  }
  return problems;
}

const CHECKS: Record<string, (root: string) => string[]> = {
  typescript: checkTypeScript,
  biome: checkBiome,
};

function main(target: string | undefined): number {
  const check = target === undefined ? undefined : CHECKS[target];
  if (!check) {
    process.stderr.write(`usage: node gates/scripts/pins.ts <${Object.keys(CHECKS).join('|')}>\n`);
    return 2;
  }
  const problems = check(process.cwd());
  if (problems.length === 0) {
    process.stdout.write(`pins: ${target} settings match gates/ (ADR-0002).\n`);
    return 0;
  }
  process.stdout.write(`pins: ${target} settings drift from gates/ (ADR-0002):\n`);
  for (const p of problems) process.stdout.write(`  - ${p}\n`);
  return 1;
}

// Not import.meta.main: Node versions without it would skip main() and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = main(process.argv[2]);
}
