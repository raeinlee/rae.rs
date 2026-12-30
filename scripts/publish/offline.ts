// The two steps that open the store's content (whitepaper §2.5, §4.7, ADR-0145), each in a process
// Node denies the network and other programs. Preparing may write only the journal. The rehearsal
// builds the site in the working copy `cwd`, as a private build does (ADR-0113).

import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, realpathSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Block } from '../../src/lib/chain/verify.ts';
import { LEDGER_ROOT_VARIABLE } from '../../src/lib/content/chain.ts';
import { CONTENT_ROOT_VARIABLE, SITE_ENV_VARIABLE } from '../../src/lib/content/collections.ts';
import { privateBuildFlags } from '../../src/lib/preview/build.ts';
import type { Candidate } from './candidate.ts';
import { PIN_FILE } from './resolve.ts';

const PREPARE_STEP = fileURLToPath(new URL('prepare-step.ts', import.meta.url));

type Ask = (
  command: string,
  args: string[],
  options: { input: string; encoding: 'utf8' },
) => { status: number | null; stdout: string; stderr: string };

/** Prepares the store's next block, or returns undefined when nothing changed since the tip. */
export function prepareOffline(
  store: string,
  code: string,
  tip: Block,
  run: Ask = spawnSync,
): Candidate | undefined {
  const journal = join(store, 'journal');
  mkdirSync(journal, { recursive: true, mode: 0o700 });
  const flags = ['--permission', '--allow-fs-read=*', `--allow-fs-write=${realpathSync(journal)}`];
  // Permissions apply to real paths, so a store reached through a link is named by its real one.
  const input = JSON.stringify({ store: realpathSync(store), code, tip });
  const out = run(process.execPath, [...flags, PREPARE_STEP], { input, encoding: 'utf8' });
  if (out.status !== 0) throw new Error(out.stderr.trim());
  return JSON.parse(out.stdout) ?? undefined;
}

type Build = (
  command: string,
  args: string[],
  options: { cwd: string; env: Record<string, string | undefined>; stdio: 'inherit' },
) => { status: number | null };

/**
 * Builds the candidate in `place` with the code in `cwd`, and keeps the site in `<place>` as
 * `name`. Returns the exit status (1 if the build never finished).
 */
export function rehearseOffline(
  cwd: string,
  place: string,
  run: Build = spawnSync,
  name = 'rehearsal',
): number {
  const dist = join(cwd, 'dist');
  const kept = join(place, name);
  for (const folder of [dist, kept]) rmSync(folder, { recursive: true, force: true });
  const env = {
    ...process.env,
    ASTRO_TELEMETRY_DISABLED: '1',
    [SITE_ENV_VARIABLE]: 'production',
    [CONTENT_ROOT_VARIABLE]: join(place, 'content'),
    [LEDGER_ROOT_VARIABLE]: join(place, 'ledger'),
  };
  const astro = join(cwd, 'node_modules/astro/bin/astro.mjs');
  const args = [...privateBuildFlags(realpathSync(cwd)), astro, 'build'];
  const status = run(process.execPath, args, { cwd, env, stdio: 'inherit' }).status ?? 1;
  if (status === 0) cpSync(dist, kept, { recursive: true });
  return status;
}

/** The same build with the signed record in place, kept as `<place>/site/`. */
export const assembleOffline = (cwd: string, place: string, run?: Build): number =>
  rehearseOffline(cwd, place, run, 'site');

const VERIFIER = 'tools/reference-verifier';

/**
 * Has the Python reference verifier in `cwd` judge the site in `site`, with the pin once there is
 * one. Throws unless it accepts the site: a verifier that can't run has accepted nothing.
 */
export function referenceVerify(cwd: string, site: string, run: Ask = spawnSync): void {
  const folder = join(cwd, VERIFIER);
  const pin = join(cwd, PIN_FILE);
  const args = ['-I', join(folder, 'verify.py'), 'website', site];
  if (existsSync(pin)) args.push('--pin', pin);
  const options = { input: '', encoding: 'utf8' } as const;
  const out = run(join(folder, '.venv/bin/python'), args, options);
  if (out.status === null) {
    throw new Error(`The reference verifier could not start: see ${VERIFIER}/README.md`);
  }
  if (out.status !== 0) {
    throw new Error(`The reference verifier did not accept the site.\n${out.stdout}${out.stderr}`);
  }
}
