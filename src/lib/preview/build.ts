// The private build (R-PUB-04, §2.5, §4.7, ADR-0113): Astro's build, run under Node's permission
// model. It may read files and use worker threads and native addons, which Astro's bundler needs;
// it may write only inside the working copy; it may not use the network or start a process. It is
// told its mode and content folder only, never the base path.

import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';

type Env = Record<string, string | undefined>;

/**
 * Node's flags for a build that reads the owner's content, private or rehearsed: the permission
 * model, without --allow-net.
 */
export function privateBuildFlags(cwd: string): string[] {
  return [
    '--permission',
    '--allow-fs-read=*',
    `--allow-fs-write=${cwd}`,
    '--allow-worker',
    '--allow-addons',
  ];
}

/** The build's environment: the caller's, in private mode, with Astro's telemetry off. */
export function privateBuildEnv(env: Env, content: string): Env {
  return { ...env, SITE_ENV: 'private', CONTENT_ROOT: content, ASTRO_TELEMETRY_DISABLED: '1' };
}

type Run = (
  command: string,
  args: string[],
  options: { cwd: string; env: Env; stdio: 'inherit' },
) => { status: number | null };

/**
 * Builds `content` in private mode in `cwd`; returns the exit status (1 if it never finished).
 * Writes are allowed under `cwd`'s real path: the permission model matches resolved paths, so a
 * symbolic link in `cwd` would otherwise deny the build its own folder.
 */
export function buildPrivate(
  cwd: string,
  content: string,
  env: Env = process.env,
  run: Run = spawnSync,
): number {
  const astro = join(cwd, 'node_modules/astro/bin/astro.mjs');
  const flags = privateBuildFlags(realpathSync(cwd));
  const { status } = run(process.execPath, [...flags, astro, 'build'], {
    cwd,
    env: privateBuildEnv(env, content),
    stdio: 'inherit',
  });
  return status ?? 1;
}
