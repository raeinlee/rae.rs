// G-PUBLISH: the publication gate passes on the sample site. Owner-controlled (whitepaper §6.1, §6.4;
// ADR-0152).
//
//   node gates/scripts/publish-sample.ts      writes $GATE_RESULT
//
// The publication gate itself runs on the owner's Mac, where CI never looks. So that CI proves it
// works, and G-SELF that it can fail, this gate runs it on the sample site (tests/fixtures/sample-site/):
// in a clean copy of the repository, it prepares and rehearses a first publication of a fictional
// store with the publication's own steps, then runs publish-gate.ts there, as `vpw publish` does.
// The checks' own reports are kept in reports/publish/.
//
// The fictional ledger holds a genesis nobody signed, under a key nobody has. A TEST chain would
// fail the gate, as it must: no candidate of the owner's may carry the TEST key (R-CRY-03).

import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Candidate, placeOf } from '../../scripts/publish/candidate.ts';
import { prepareOffline, rehearseOffline } from '../../scripts/publish/offline.ts';
import { rehearse } from '../../scripts/publish/rehearse.ts';
import type { Ledger } from '../../scripts/publish/resolve.ts';
import { blockHash, genesisFields, mine } from '../../src/lib/chain/mine.ts';
import { recordBytes } from '../../src/lib/chain/record.ts';
import { bytesToHex } from '../../src/lib/crypto/hex.ts';
import { runCommand } from './publish-gate.ts';
import { SAMPLE_SITE } from './redact.ts';
import { cleanCopy, removeCopies } from './repro.ts';

/** The code version the fictional store adopted. No such commit exists. */
const CODE = 'c'.repeat(40);
const GENESIS = { time: 1767225764, msg: 'A genesis nobody signed.', key: 'ab'.repeat(32) };

/** Rehearses a first publication of the sample site in `store`. Returns its journal folder. */
function rehearseSample(io: SampleIo, copy: string, store: string): string {
  cpSync(join(io.root, SAMPLE_SITE), join(store, 'content'), { recursive: true });
  const header = mine(genesisFields(GENESIS));
  const tip = { header, hash: bytesToHex(blockHash(header)) };
  const records = [recordBytes(header, new Uint8Array(64))];
  const ledger = { chain: { blocks: [tip] }, records } as unknown as Ledger;
  const candidate = prepareOffline(store, CODE, tip) as Candidate;
  rehearse(store, candidate, ledger, (place) => io.build(copy, place));
  return placeOf(store, candidate.height);
}

/** Runs the publication gate in the copy, as `vpw publish` runs it in the code's folder. */
export function gateIn(copy: string, place: string, env: NodeJS.ProcessEnv): number {
  const command = [process.execPath, 'gates/scripts/publish-gate.ts', place, '--sample'];
  return runCommand(command, copy, env);
}

/** A clean copy of the repository that shares its downloaded tools. */
function copyWithTools(root: string): string {
  const copy = cleanCopy(root, 'g-publish');
  mkdirSync(join(root, '.cache/tools'), { recursive: true });
  mkdirSync(join(copy, '.cache'));
  symlinkSync(join(root, '.cache/tools'), join(copy, '.cache/tools'));
  return copy;
}

function check(io: SampleIo): { value: string; problems: string[] } {
  const copy = copyWithTools(io.root);
  const store = mkdtempSync(join(tmpdir(), 'g-publish-store-'));
  try {
    const status = io.gate(copy, rehearseSample(io, copy, store), io.env);
    rmSync(io.reports, { recursive: true, force: true });
    cpSync(join(copy, 'reports'), io.reports, { recursive: true });
    const { counts } = JSON.parse(readFileSync(join(io.reports, 'gauntlet.json'), 'utf8'));
    const total = counts.pass + counts.fail + counts.skip;
    return {
      value: `${counts.pass} of ${total} checks passed on the sample site`,
      problems: status === 0 ? [] : ['The publication gate failed: see reports/publish/.'],
    };
  } finally {
    removeCopies([copy, store]);
  }
}

export interface SampleIo {
  root: string;
  env: NodeJS.ProcessEnv;
  resultFile: string | undefined;
  /** Where the checks' reports are kept. */
  reports: string;
  write: (text: string) => void;
  /** Builds the candidate in a journal folder with the code in `copy`; returns the exit status. */
  build: (copy: string, place: string) => number;
  gate: typeof gateIn;
}

/** Runs G-PUBLISH. Returns the exit code: 0 pass, 1 fail. */
export function sampleGate(io: SampleIo): number {
  let outcome: ReturnType<typeof check>;
  try {
    outcome = check(io);
  } catch (error) {
    outcome = { value: 'could not run', problems: [(error as Error).message.trim()] };
  }
  const { value, problems } = outcome;
  const status = problems.length === 0 ? 'PASS' : 'FAIL';
  io.write(`\npublish: ${status}. ${value}.\n${problems.map((p) => `  - ${p}\n`).join('')}`);
  if (io.resultFile) writeFileSync(io.resultFile, JSON.stringify(outcome, null, 2));
  return problems.length === 0 ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = sampleGate({
    root: process.cwd(),
    env: process.env,
    resultFile: process.env.GATE_RESULT,
    reports: 'reports/publish',
    write: (text) => process.stdout.write(text),
    build: rehearseOffline,
    gate: gateIn,
  });
}
