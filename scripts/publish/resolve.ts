// Stage 1 of a publication, its first half (whitepaper §4.6.2, R-PUB-01, R-PUB-06, ADR-0144): the
// code version the owner adopted, and the ledger's chain, read from a git repository and verified.
// This half may use the network, and never opens the store's content.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exactFields, hexString } from '../../src/lib/chain/jcs.ts';
import { type Chain, type Pin, verifyChain } from '../../src/lib/chain/verify.ts';

/** Where the store records the adopted version (§2.5). */
const RELEASE_FILE = 'release.json';
/** The pin, at the root of the code (§4.4.6). */
export const PIN_FILE = 'chain.pin.json';

/** Reads a small JSON file with `check`. Any fault names the file. */
function readJson<T>(file: string, check: (value: unknown) => T): T {
  try {
    return check(JSON.parse(readFileSync(file, 'utf8')));
  } catch (error) {
    throw new Error(`${file} could not be read: ${(error as Error).message}`);
  }
}

/** The commit the owner adopted. */
export const readRelease = (store: string): string =>
  readJson(join(store, RELEASE_FILE), (value) =>
    hexString(exactFields(value, 'release', ['code']).code, 'release.code', 40),
  );

/** Records `code` as the adopted version, whole or not at all. Only adopting calls it (adopt.ts). */
export function writeRelease(store: string, code: string): void {
  const file = join(store, RELEASE_FILE);
  writeFileSync(`${file}.new`, JSON.stringify({ code }), { mode: 0o600 });
  renameSync(`${file}.new`, file);
}

/** The chain's pin in the code at `root`, or undefined before the owner adds it (S7.3). */
export function readPin(root: string): Pin | undefined {
  const file = join(root, PIN_FILE);
  if (!existsSync(file)) return undefined;
  return readJson(file, (value) => {
    const { genesis, key } = exactFields(value, 'pin', ['genesis', 'key']);
    return { genesis: hexString(genesis, 'pin.genesis', 64), key: hexString(key, 'pin.key', 64) };
  });
}

/** Runs git without the variables a git hook sets, which would name another repository. */
function git(args: string[]): Buffer {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')),
  );
  return execFileSync('git', args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
}

export interface Ledger {
  chain: Chain;
  /** The records' bytes, from height 0. */
  records: Uint8Array[];
}

/** The verified chain in the ledger repository at `url`, a path or an address. */
export function readLedger(url: string, pin: Pin | undefined): Ledger {
  const copy = mkdtempSync(join(tmpdir(), 'vpw-ledger-'));
  let records: Uint8Array[];
  try {
    git(['clone', '--quiet', '--bare', '--', url, copy]);
    records = readRecords(copy);
  } catch (error) {
    throw new Error(`The ledger could not be read: ${(error as Error).message.trim()}`);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
  const result = verifyChain(records, pin);
  if (!result.valid) {
    const { height, step, reason } = result;
    throw new Error(`The ledger does not verify: block ${height}, ${step}: ${reason}`);
  }
  return { chain: result.value, records };
}

/** Every record under blocks/, from height 0. Nothing else may be there, and no height missing. */
export function readRecords(repository: string): Uint8Array[] {
  const inside = ['--git-dir', repository];
  const names = git([...inside, 'ls-tree', '-z', '--name-only', 'HEAD', 'blocks/'])
    .toString('utf8')
    .split('\0')
    .slice(0, -1);
  const expected = names.map((_, height) => `blocks/${height}.json`);
  const stray = names.find((name) => !expected.includes(name));
  if (stray !== undefined) {
    const missing = expected.find((name) => !names.includes(name));
    throw new Error(`blocks/ holds ${stray}, and ${missing} is missing`);
  }
  return expected.map(
    (name) => new Uint8Array(git([...inside, 'cat-file', 'blob', `HEAD:${name}`])),
  );
}
