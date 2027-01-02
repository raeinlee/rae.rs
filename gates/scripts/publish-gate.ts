// The publication gate: may this candidate go to the owner for signing? Owner-controlled (whitepaper
// §4.6.2, stage 2, and §6.1; R-PUB-01, R-CNT-08, R-CNT-10; ADR-0152).
//
//   node gates/scripts/publish-gate.ts <journal folder> [--sample]
//
// `vpw publish` runs this from the code's folder, once it has rehearsed the candidate in
// <store>/journal/<height>/. It fetches the tools the checks use (Chromium, gitleaks) unless they are
// there, and then runs every check of the publish profile (gates/run.mjs) where no process can reach
// another machine: the browser checks need this one's own addresses. Reports are in reports/, as for
// any gauntlet run. Exit codes: 0 every check passed, 1 one failed or could not run, 2 wrong command.
//
// --sample is for G-PUBLISH alone (publish-sample.ts), which checks fictional content: it lets the
// checks run on a system where this script can't deny the network. Never use it on the store.

import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  type CliRunner,
  playwrightGate,
  runCli,
  STOP_AT_FIRST_FAILURE,
} from './playwright-gate.ts';
import { PUBLICATION, PUBLISH_PROFILE, readPublication } from './publication.ts';
import { installGitleaks } from './secrets.ts';

/** The rehearsal's runtime budget on the owner's Mac (D-29, docs/plan.md). */
const BUDGET_MS = 5 * 60 * 1000;
/** The checks that take most of the time. */
export const BROWSER_GATES = 'G-A11Y,G-FIT,G-LH';
/** Variables of an outer run, such as CI's, that the checks must not see. */
const OUTER = /^(?:GITHUB_|GATE_|GAUNTLET_|SELFTEST_)/;

/**
 * The command that runs another where only this machine can be reached. Listening and connecting
 * have their own rules: a rule for both by the local address also lets a process connect anywhere,
 * since a socket has no local address yet when it connects. Chromium's processes talk through
 * sockets in the temporary folder. No other socket is allowed, the name server's included.
 */
export function localOnly(platform: string, temp: string): string[] {
  if (platform !== 'darwin')
    throw new Error(`The publication gate has no way to deny the network on ${platform}.`);
  const sockets = `unix-socket (subpath ${JSON.stringify(temp)})`;
  const rules = [
    '(version 1)(allow default)(deny network*)',
    '(allow network-bind network-inbound (local ip "localhost:*"))',
    '(allow network-outbound (remote ip "localhost:*"))',
    `(allow network* (local ${sockets}) (remote ${sockets}))`,
  ];
  return ['sandbox-exec', '-p', rules.join('')];
}

export interface PublishIo {
  /** The code's folder. */
  root: string;
  env: NodeJS.ProcessEnv;
  platform: string;
  /** The temporary folder's real path. */
  temp: string;
  sample: boolean;
  write: (text: string) => void;
  /** Fetches the checks' tools. It may use the network, and is told nothing of the candidate. */
  install: (root: string, write: (text: string) => void) => Promise<void>;
  run: (command: string[], root: string, env: NodeJS.ProcessEnv) => number;
  now: () => number;
}

/** Chromium and gitleaks, unless this folder has them. */
export async function installTools(
  root: string,
  write: (text: string) => void,
  run: CliRunner = runCli,
  gitleaks: typeof installGitleaks = installGitleaks,
): Promise<void> {
  const env = { ...process.env, GAUNTLET_PROFILE: PUBLISH_PROFILE };
  if (playwrightGate('install', { root, env, resultFile: undefined, write, run }) !== 0) {
    throw new Error('Chromium could not be installed.');
  }
  (await gitleaks(root)).remove();
}

/** Runs a command and returns its exit status; 1 if it never ended by itself. */
export const runCommand: PublishIo['run'] = ([command, ...args], root, env) =>
  spawnSync(command as string, args, { cwd: root, env, stdio: 'inherit' }).status ?? 1;

/** The parts of the profile to run in turn: all of it, or in a patch run the quick checks first. */
const partsOf = (env: NodeJS.ProcessEnv): string[][] =>
  env[STOP_AT_FIRST_FAILURE] === '1'
    ? [
        ['--except', BROWSER_GATES],
        ['--only', BROWSER_GATES],
      ]
    : [[]];

/** Runs the profile on the candidate. Returns whether every check passed. */
async function check(io: PublishIo, place: string): Promise<boolean> {
  const alone = io.sample && io.platform !== 'darwin' ? [] : localOnly(io.platform, io.temp);
  await io.install(io.root, io.write);
  const inner = Object.entries(io.env).filter(([name]) => !OUTER.test(name));
  const env = { ...Object.fromEntries(inner), [PUBLICATION]: place };
  const profile = [process.execPath, 'gates/run.mjs', '--profile', PUBLISH_PROFILE];
  return partsOf(io.env).every(
    (part) => io.run([...alone, ...profile, ...part], io.root, env) === 0,
  );
}

/** Runs the publication gate on a journal folder. Returns the exit code: 0 pass, 1 fail. */
export async function publishGate(folder: string, io: PublishIo): Promise<number> {
  const started = io.now();
  try {
    const { place, candidate } = readPublication(folder);
    const passed = await check(io, place);
    const ms = io.now() - started;
    const over = ms > BUDGET_MS ? `, over its budget of ${BUDGET_MS / 1000} s (D-29)` : '';
    const verdict = passed ? 'PASS' : 'FAIL';
    const next = passed ? 'may go to the owner for signing' : 'goes no further';
    const took = `It took ${Math.round(ms / 1000)} s${over}.`;
    io.write(`\npublication gate: ${verdict}. Block ${candidate.height} ${next}. ${took}\n`);
    return passed ? 0 : 1;
  } catch (error) {
    io.write(`\npublication gate: FAIL. ${(error as Error).message}\n`);
    return 1;
  }
}

/** The command line: one folder, and perhaps --sample; undefined for anything else. */
function parse(args: string[]): { folder: string; sample: boolean } | undefined {
  try {
    const options = { sample: { type: 'boolean', default: false } } as const;
    const { values, positionals } = parseArgs({ args, options, allowPositionals: true });
    if (positionals.length !== 1) return undefined;
    return { folder: positionals[0] as string, sample: values.sample };
  } catch {
    return undefined;
  }
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  const write = (text: string) => void process.stdout.write(text);
  const asked = parse(process.argv.slice(2));
  if (!asked) {
    write('usage: node gates/scripts/publish-gate.ts <journal folder> [--sample]\n');
    process.exitCode = 2;
  } else {
    process.exitCode = await publishGate(asked.folder, {
      root: process.cwd(),
      env: process.env,
      platform: process.platform,
      temp: realpathSync(tmpdir()),
      sample: asked.sample,
      write,
      install: installTools,
      run: runCommand,
      now: Date.now,
    });
  }
}
