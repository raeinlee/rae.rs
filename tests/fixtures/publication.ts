// A fictional store and a local bare ledger for the publication tests (design rule 7 in
// docs/plan.md). The store's content is a copy of the sample site, every record is signed with the
// public TEST key, and all of it lives in a temporary folder. Nothing here is the owner's.

import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { type Candidate, prepareCandidate } from '../../scripts/publish/candidate.ts';
import type { Header, OrdinaryHeader } from '../../src/lib/chain/header.ts';
import { blockHash, genesisFields, mine } from '../../src/lib/chain/mine.ts';
import { recordBytes } from '../../src/lib/chain/record.ts';
import { signBlockHash } from '../../src/lib/chain/signature.ts';
import { bytesToHex, hexToBytes } from '../../src/lib/crypto/hex.ts';

/** The code version a test store adopted. No such commit exists. */
export const ADOPTED = 'a'.repeat(40);
const ZERO_ROOT = '0'.repeat(64);
const GENESIS_TIME = 1767225764;

const key = JSON.parse(readFileSync('tests/fixtures/chain/test-key.json', 'utf8')) as {
  seed: string;
  publicKey: string;
};

/** Git without the variables a hook sets, which would point it at this repository. */
export function git(cwd: string, ...args: string[]): string {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')),
  );
  const identity = ['-c', 'user.name=TEST', '-c', 'user.email=test@example.invalid'];
  const quiet = ['-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null'];
  // Maintenance runs in the background after a commit, and moves objects while a clone copies them.
  const still = ['-c', 'maintenance.auto=false'];
  return execFileSync('git', [...identity, ...quiet, ...still, ...args], {
    cwd,
    env,
    encoding: 'utf8',
  });
}

const seal = (header: Header) =>
  recordBytes(header, signBlockHash(blockHash(header), hexToBytes(key.seed)));

const genesis = mine(
  genesisFields({
    time: GENESIS_TIME,
    msg: 'TEST genesis for publication tests.',
    key: key.publicKey,
  }),
);

/** Records signed with the TEST key: genesis, then a block for each state given. */
export function testRecords(states: Pick<OrdinaryHeader, 'root' | 'code'>[]): Uint8Array[] {
  const headers: Header[] = [genesis];
  for (const { root, code } of states) {
    const previous = headers.at(-1) as Header;
    const prev = bytesToHex(blockHash(previous));
    const height = headers.length;
    headers.push(mine({ v: 1, height, prev, time: GENESIS_TIME + height, root, code }));
  }
  return headers.map(seal);
}

/** The TEST signer: the record of a candidate, mined and signed with the TEST key. Tests only. */
export function testSign({
  height,
  prev,
  root,
  code,
}: Pick<Candidate, 'height' | 'prev' | 'root' | 'code'>): Uint8Array {
  return seal(mine({ v: 1, height, prev, time: GENESIS_TIME + height, root, code }));
}

/** The root of a store's publishable content, by preparing it after genesis. */
export function contentRootOf(store: string): string {
  const copy = mkdtempSync(join(tmpdir(), 'publication-root-'));
  cpSync(join(store, 'content'), join(copy, 'content'), { recursive: true });
  const tip = { header: genesis, hash: bytesToHex(blockHash(genesis)) };
  const { root } = prepareCandidate(copy, ADOPTED, tip) as Candidate;
  rmSync(copy, { recursive: true });
  return root;
}

export const someState = (code = ADOPTED) => ({ root: ZERO_ROOT, code });

/** Makes `<dir>/ledger.git`, a bare repository holding `files`, and returns its path. */
export function bareLedger(dir: string, files: Record<string, Uint8Array | string>): string {
  const work = mkdtempSync(join(dir, 'ledger-work-'));
  git(work, 'init', '--quiet', '--initial-branch=main');
  writeFileSync(join(work, 'README.md'), 'TEST ledger.\n');
  mkdirSync(join(work, 'blocks'));
  for (const [path, bytes] of Object.entries(files)) writeFileSync(join(work, path), bytes);
  git(work, 'add', '--all');
  git(work, 'commit', '--quiet', '--message', 'TEST ledger');
  const bare = `${work}.git`;
  git(dir, 'clone', '--quiet', '--bare', work, bare);
  return bare;
}

/** The ledger repository's files for these records. */
export const blockFiles = (records: Uint8Array[]): Record<string, Uint8Array> =>
  Object.fromEntries(records.map((record, height) => [`blocks/${height}.json`, record]));

/** A store in a temporary folder: a copy of the sample site, and the adopted version. */
export function testStore(): { dir: string; store: string } {
  const dir = mkdtempSync(join(tmpdir(), 'publication-'));
  const store = join(dir, 'store');
  cpSync('tests/fixtures/sample-site', join(store, 'content'), { recursive: true });
  writeFileSync(join(store, 'release.json'), JSON.stringify({ code: ADOPTED }));
  return { dir, store };
}

/** Commits everything in `repository`, a folder, on its branch `master`. Returns the commit. */
export function commitAll(repository: string, message = 'TEST code'): string {
  if (!existsSync(join(repository, '.git'))) {
    git(repository, 'init', '--quiet', '--initial-branch=master');
  }
  git(repository, 'add', '--all');
  git(repository, 'commit', '--quiet', '--allow-empty', '--message', message);
  return git(repository, 'rev-parse', 'HEAD').trim();
}

/** A stand-in for the public code repository: one commit holding `files`. */
export function codeRepository(files: Record<string, string>): { remote: string; code: string } {
  const remote = mkdtempSync(join(tmpdir(), 'code-'));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(remote, path)), { recursive: true });
    writeFileSync(join(remote, path), text);
  }
  return { remote, code: commitAll(remote) };
}
