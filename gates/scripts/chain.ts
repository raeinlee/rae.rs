// G-CHAIN: the built site's chain, manifest and documents verify. Owner-controlled (whitepaper
// §4.4.7, §6.1, R-CRY-06, R-CRY-17; ADR-0136).
//
//   node gates/scripts/chain.ts      writes $GATE_RESULT
//
// Runs two verifiers over dist/, on the bytes a visitor gets: the site's own (src/lib/chain/verify.ts)
// and the Python reference verifier (tools/reference-verifier/, R-CRY-18, ADR-0151).
// It fails when:
// - the records in dist/chain/ aren't numbered from 0 without a gap, or are not a valid chain;
// - dist/manifest.json or a document it lists doesn't match the tip;
// - dist/ serves a document the manifest doesn't list, so that no block commits to it;
// - dist/chain.json doesn't list exactly the records in dist/chain/ (§4.4.8);
// - the two verifiers disagree: on whether the site is valid, or on what they read in it;
// - the reference verifier gives no verdict, for example because it can't start;
// - chain.pin.json exists and the chain is not the pinned one. A chain under the TEST key, which
//   every engineering build carries, is never the pinned one and is checked without the pin;
// - the TEST key's file is missing or doesn't hold a public key, so that no chain can be told apart.
// The reference verifier runs in the environment the "python" shared step installs.

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PIN_FILE, readPin } from '../../scripts/publish/resolve.ts';
import { exactFields, FormatError, hexString, jcs, parseStrict } from '../../src/lib/chain/jcs.ts';
import {
  type Chain,
  type Failure,
  verifyChain,
  verifyWebsite,
} from '../../src/lib/chain/verify.ts';
import { isDocumentPath } from '../../src/lib/snapshot/manifest.ts';
import { pythonIn, VERIFIER } from './python-env.ts';

/** The TEST key. Read from its file: loading the site's own copy would load the site's content code. */
const TEST_KEY = 'tests/fixtures/chain/test-key.json';

interface Outcome {
  blocks: number;
  documents: number;
  problems: string[];
}

/** The built files the chain is about, by their path on the site. */
function readSite(dist: string): Map<string, Uint8Array> {
  return new Map(
    readdirSync(dist, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .map((file): [string, Uint8Array] => [relative(dist, file), readFileSync(file)]),
  );
}

/** The records served at /chain/<h>.json in height order, and whether a height is missing. */
function readRecords(site: Map<string, Uint8Array>): { records: Uint8Array[]; problems: string[] } {
  const names = [...site.keys()]
    .filter((path) => /^chain\/[^/]+\.json$/.test(path))
    .map((path) => path.slice('chain/'.length))
    .sort((a, b) => Number.parseInt(a, 10) - Number.parseInt(b, 10));
  const records = names.map((name) => site.get(`chain/${name}`) as Uint8Array);
  if (names.every((name, height) => name === `${height}.json`)) return { records, problems: [] };
  const wanted = `0.json to ${names.length - 1}.json`;
  return {
    records,
    problems: [`dist/chain/ must hold the records ${wanted}, not ${names.join(', ')}.`],
  };
}

const failed = (what: string, { step, height, reason }: Failure) =>
  `${what} fails at ${height === undefined ? '' : `block ${height}, `}step ${step}: ${reason}.`;

/** What is wrong with /chain.json: its records must be the ones served one by one. */
function listProblems(bytes: Uint8Array | undefined, records: Uint8Array[]): string[] {
  if (bytes === undefined) return ['dist/chain.json is missing.'];
  let listed: string[];
  try {
    listed = parseStrict(bytes, (value) => {
      const { blocks } = exactFields(value, 'chain.json', ['v', 'asOf', 'blocks']);
      if (!Array.isArray(blocks)) throw new FormatError('blocks must be a list');
      return blocks.map((block) => jcs(exactFields(block, 'a block', ['record', 'ots']).record));
    });
  } catch (err) {
    // parseStrict throws only Errors.
    const reason = (err as Error).message;
    return [`dist/chain.json is not the list of blocks §4.4.8 describes: ${reason}.`];
  }
  const served = records.map((record) => new TextDecoder().decode(record));
  return jcs(listed) === jcs(served)
    ? []
    : ['dist/chain.json does not list exactly the records in dist/chain/.'];
}

/** What a verifier that accepts a site read in it. Both must read the same. */
interface Facts {
  genesis: string;
  key: string;
  tip: { height: number; hash: string };
  documents: number;
}

const factsOf = ({ genesis, key, blocks }: Chain, documents: number): Facts => ({
  genesis,
  key,
  tip: { height: blocks.length - 1, hash: blocks.at(-1)?.hash as string },
  documents,
});

/** The TypeScript verifier's outcome, with what it read when it accepts the site. */
interface Judgement extends Outcome {
  facts?: Facts;
  /** Whether the chain was checked against the pin. */
  pinned: boolean;
  /** Documents the site serves and the tip doesn't commit. §4.4.7 leaves these to the caller. */
  extra: string[];
}

/** The public key every TEST chain names. Throws when its file is missing or doesn't hold one. */
function testPublicKey(root: string): string {
  try {
    const { publicKey } = JSON.parse(readFileSync(join(root, TEST_KEY), 'utf8'));
    return hexString(publicKey, 'publicKey', 64);
  } catch (err) {
    const why = (err as Error).message;
    throw new Error(`${TEST_KEY} does not hold the TEST key's "publicKey" (§4.4.11): ${why}`);
  }
}

function judge(io: ChainIo, site: Map<string, Uint8Array>): Judgement {
  const { records, problems } = readRecords(site);
  problems.push(...listProblems(site.get('chain.json'), records));
  const manifestBytes = site.get('manifest.json');
  if (manifestBytes === undefined) problems.push('dist/manifest.json is missing.');
  let chain = verifyChain(records);
  const testKey = io.testKey ?? testPublicKey(io.root);
  const test = chain.valid && chain.value.key === testKey;
  const pin = test ? undefined : readPin(io.root);
  if (pin) chain = verifyChain(records, pin);
  const none = { blocks: 0, documents: 0, pinned: pin !== undefined, extra: [] };
  if (!chain.valid) return { ...none, problems: [...problems, failed('The chain', chain)] };
  const blocks = chain.value.blocks.length;
  if (manifestBytes === undefined) return { ...none, blocks, problems };

  const served = new Map([...site].filter(([path]) => isDocumentPath(path)));
  const website = verifyWebsite(chain.value, manifestBytes, served);
  if (!website.valid) {
    return { ...none, blocks, problems: [...problems, failed('The website', website)] };
  }
  const committed = new Set(website.value.documents.map(({ path }) => path));
  const extra = [...served.keys()].filter((path) => !committed.has(path)).sort();
  const documents = committed.size;
  const facts = factsOf(chain.value, documents);
  return { ...none, blocks, documents, problems, extra, facts };
}

/** What the reference verifier said, as a sentence's end, and the facts of a site it accepts. */
interface Answer {
  says: string;
  verdict: 'accepts' | 'refuses' | 'none';
  facts?: Facts;
}

const noVerdict = (why: string): Answer => ({ says: `gave no verdict: ${why}`, verdict: 'none' });

/** Where and why the reference verifier refuses a site, from the result it printed. */
function refusal({ step, height, reason, detail }: Record<string, unknown>): string {
  const at = height === undefined ? '' : `block ${height}, `;
  return `at ${at}step ${step}: ${reason}${detail ? ` (${detail})` : ''}`;
}

/** Reads the reference verifier's exit code (its README) together with the result it printed. */
function readAnswer({ status, stdout, stderr }: ReturnType<ReferenceRunner>): Answer {
  if (status === null) return noVerdict('it could not start');
  let printed: Record<string, unknown>;
  try {
    printed = JSON.parse(stdout);
  } catch {
    return noVerdict(stderr.trim().split('\n').at(-1) || `exit code ${status}`);
  }
  if (status === 0 && printed.result === 'valid') {
    const { genesis, key, tip, documents } = printed as unknown as Facts;
    const facts = { genesis, key, tip, documents };
    return { says: 'accepts the site', verdict: 'accepts', facts };
  }
  if (status === 3 && printed.result === 'invalid') {
    return { says: `refuses the site ${refusal(printed)}`, verdict: 'refuses' };
  }
  return noVerdict(
    printed.detail ? String(printed.detail) : `exit code ${status} without a verdict`,
  );
}

/** What is wrong with the two verdicts, side by side. Two that don't accept the site agree. */
function disagreement(ours: Facts | undefined, { says, verdict, facts }: Answer): string[] {
  const disagree = (typescript: string) => [
    `The two verifiers disagree. The TypeScript verifier ${typescript} the site. The reference verifier ${says}.`,
  ];
  if (!ours) return facts ? disagree('refuses') : [];
  if (verdict === 'none') return [`The reference verifier ${says}.`];
  if (!facts) return disagree('accepts');
  const [read, other] = [jcs(ours), jcs(facts)];
  if (read === other) return [];
  return [`The two verifiers accept the site but read it differently: ${read}, and ${other}.`];
}

function check(io: ChainIo): Outcome {
  const dist = join(io.root, 'dist');
  if (!existsSync(dist)) {
    return { blocks: 0, documents: 0, problems: ['dist/ is missing: run pnpm build first.'] };
  }
  const { blocks, documents, problems, extra, pinned, facts } = judge(io, readSite(dist));
  const pin = pinned ? ['--pin', PIN_FILE] : [];
  const answer = readAnswer(io.reference(['website', 'dist', '--json', ...pin]));
  io.write(`The reference verifier ${answer.says}.\n`);
  problems.push(...disagreement(problems.length === 0 ? facts : undefined, answer));
  problems.push(...extra.map((p) => `dist/${p} is served, but the tip does not commit it.`));
  return { blocks, documents, problems };
}

/** Runs the reference verifier from the repo root. A null status means that it could not start. */
export type ReferenceRunner = (args: string[]) => {
  status: number | null;
  stdout: string;
  stderr: string;
};

export interface ChainIo {
  root: string;
  resultFile: string | undefined;
  write: (text: string) => void;
  reference: ReferenceRunner;
  /** The public key of TEST chains, for the gate's own tests; the TEST key's when left out. */
  testKey?: string;
}

/** Runs G-CHAIN. Returns the exit code: 0 pass, 1 fail. */
export function chainGate(io: ChainIo): number {
  let outcome: Outcome;
  try {
    outcome = check(io);
  } catch (err) {
    // A pin or a TEST key that can't be read.
    outcome = { blocks: 0, documents: 0, problems: [(err as Error).message] };
  }
  const { blocks, documents, problems } = outcome;
  const value = `${blocks} blocks, ${documents} documents under the tip, ${problems.length} problems`;
  const status = problems.length === 0 ? 'PASS' : 'FAIL';
  io.write(`\nchain: ${status}. ${value}.\n${problems.map((p) => `  - ${p}\n`).join('')}`);
  if (io.resultFile) {
    const metrics = { blocks, documents, problems: problems.length };
    writeFileSync(io.resultFile, JSON.stringify({ value, metrics, problems }, null, 2));
  }
  return problems.length === 0 ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  const root = process.cwd();
  process.exitCode = chainGate({
    root,
    resultFile: process.env.GATE_RESULT,
    write: (text) => process.stdout.write(text),
    reference: (args) => {
      const command = ['-I', '-B', `${VERIFIER}/verify.py`, ...args];
      return spawnSync(pythonIn(root), command, { cwd: root, encoding: 'utf8' });
    },
  });
}
