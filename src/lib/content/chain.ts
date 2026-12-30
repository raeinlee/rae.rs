// The chain a build serves, and the published documents (whitepaper §4.3, §4.4.8, R-CRY-03,
// R-CRY-09, R-CRY-17, ADR-0135).
//
// A preview build carries the fixture chain: a TEST genesis, and block 1, which commits the mock
// documents and is mined and signed with the TEST key while the site is built. Its code and time
// are the commit's, never the clock's; a copy without git history has no commit to name, so there
// both are fixed.
//
// A production build carries the records in the folder LEDGER_ROOT names, 0.json to the tip, which
// the publication fills from the ledger repository (§4.6.2, ADR-0145). The tip must commit to the
// documents being built. Without that folder, and in private builds, a build serves its documents
// with no manifest and no chain. Neither mode ever opens the TEST key.

import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';
import type { GenesisHeader, Header, OrdinaryHeader } from '../chain/header.ts';
import { blockHash, genesisFields, mine } from '../chain/mine.ts';
import { mirrorFiles } from '../chain/mirrors.ts';
import { parseRecord, recordBytes } from '../chain/record.ts';
import { signBlockHash } from '../chain/signature.ts';
import { bytesToHex, hexToBytes } from '../crypto/hex.ts';
import type { ProjectedDocument } from '../snapshot/document.ts';
import { buildManifest, manifestBytes } from '../snapshot/manifest.ts';
import { buildMode, DOCUMENTS_ROOT } from './collections.ts';

/** The manifest and the chain's files, by their path on the site, written for the build. */
export const CHAIN_ROOT = 'src/generated/chain';
/** The TEST key and the fixture chain's genesis, the only TEST material a build reads. */
const TEST_CHAIN = 'tests/fixtures/chain';

/** The environment variable naming the folder with the ledger's records, for production builds. */
export const LEDGER_ROOT_VARIABLE = 'LEDGER_ROOT';
/** The TEST key's public half (§4.4.11). A chain under it is a TEST chain, whatever built it. */
export const TEST_PUBLIC_KEY = '3fb130ce3e1d2807bcbe9aa3dd4e9108115bfef5089e0896d0f30bd7b4e26147';

type Env = Record<string, string | undefined>;
type Genesis = Pick<GenesisHeader, 'time' | 'msg'>;

/** What block 1 says about the code that built the site. */
interface Version {
  /** The commit, 40 hex characters. */
  code: string;
  /** Unix seconds. */
  time: number;
}

/**
 * The commit checked out in `cwd` and when it was committed, or undefined in a copy without git
 * history. Naming the repository outright keeps git from finding another one: a parent folder's,
 * or the one a git hook's environment names.
 */
function checkedOut(cwd: string): Version | undefined {
  const repository = join(cwd, '.git');
  if (!existsSync(repository)) return undefined;
  const args = ['log', '-1', '--no-show-signature', '--format=%H %ct'];
  let out: string;
  try {
    out = execFileSync('git', ['--git-dir', repository, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    throw new Error(
      `The commit being built could not be read from git: ${(error as Error).message}`,
    );
  }
  const [code, time] = out.trim().split(' ') as [string, string];
  return { code, time: Number(time) };
}

/** Every document the projection wrote. */
function readDocuments(cwd: string): ProjectedDocument[] {
  const root = join(cwd, DOCUMENTS_ROOT);
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .map((file) => ({ path: relative(root, file), bytes: new Uint8Array(readFileSync(file)) }));
}

/** The fixture chain over `documents`: its manifest, its records and /chain.json. */
function fixtureChain(cwd: string, documents: ProjectedDocument[]): Map<string, Uint8Array> {
  const read = (name: string): unknown =>
    JSON.parse(readFileSync(join(cwd, TEST_CHAIN, name), 'utf8'));
  const key = read('test-key.json') as { seed: string; publicKey: string };
  const { genesis } = read('preview.json') as { genesis: Genesis };
  const { code, time } = checkedOut(cwd) ?? { code: '0'.repeat(40), time: genesis.time };
  const seal = (header: Header) =>
    recordBytes(header, signBlockHash(blockHash(header), hexToBytes(key.seed)));

  const manifest = buildManifest(1, documents);
  const first = mine(genesisFields({ ...genesis, key: key.publicKey }));
  const prev = bytesToHex(blockHash(first));
  const tip = mine({ v: 1, height: 1, prev, time, root: manifest.root, code });
  return mirrorFiles([first, tip].map(seal), time).set('manifest.json', manifestBytes(manifest));
}

/** The folder with the ledger's records, for a production build that was given one. */
const ledgerRoot = (env: Env): string | undefined =>
  buildMode(env) === 'production' ? env[LEDGER_ROOT_VARIABLE] : undefined;

/** Whether the build `env` describes has a chain to show. */
export const hasChain = (env: Env): boolean =>
  buildMode(env) === 'preview' || Boolean(ledgerRoot(env));

/** Whether the chain the build in `cwd` wrote is a TEST chain, which every page must say. */
export function isTestChain(cwd: string): boolean {
  const { blocks } = JSON.parse(readFileSync(join(cwd, CHAIN_ROOT, 'chain.json'), 'utf8'));
  return blocks[0].record.header.key === TEST_PUBLIC_KEY;
}

/** The ledger's chain over `documents`, which its tip must commit to. */
function ledgerChain(folder: string, documents: ProjectedDocument[]): Map<string, Uint8Array> {
  const height = readdirSync(folder).length - 1;
  if (height < 1) throw new Error(`${folder} commits no content: a site needs block 1 or later`);
  const records = Array.from(
    { length: height + 1 },
    (_, h) => new Uint8Array(readFileSync(join(folder, `${h}.json`))),
  );
  const { root, time } = parseRecord(records[height] as Uint8Array).header as OrdinaryHeader;
  const manifest = buildManifest(height, documents);
  if (manifest.root !== root) {
    throw new Error(`block ${height} in ${folder} commits to other documents than this build's`);
  }
  return mirrorFiles(records, time).set('manifest.json', manifestBytes(manifest));
}

/** Writes the chain the build has, after the content step wrote the documents. */
export function buildChain(env: Env, cwd: string): void {
  const target = join(cwd, CHAIN_ROOT);
  rmSync(target, { recursive: true, force: true });
  if (!hasChain(env)) return;
  const documents = readDocuments(cwd);
  const folder = ledgerRoot(env);
  const files = folder ? ledgerChain(folder, documents) : fixtureChain(cwd, documents);
  for (const [path, bytes] of files) {
    mkdirSync(dirname(join(target, path)), { recursive: true });
    writeFileSync(join(target, path), bytes);
  }
}

/** Copies the documents, and the chain when there is one, into the built site, byte for byte. */
export function publish(dist: string, cwd: string): void {
  for (const root of [DOCUMENTS_ROOT, CHAIN_ROOT].map((root) => join(cwd, root))) {
    if (existsSync(root)) cpSync(root, dist, { recursive: true });
  }
}
