// G-CHAIN: the built site's chain, manifest and documents verify. Owner-controlled (whitepaper
// §4.4.7, §6.1, R-CRY-06, R-CRY-17; ADR-0136).
//
//   node gates/scripts/chain.ts      writes $GATE_RESULT
//
// Runs the TypeScript verifier (src/lib/chain/verify.ts) over dist/, on the bytes a visitor gets.
// It fails when:
// - the records in dist/chain/ aren't numbered from 0 without a gap, or are not a valid chain;
// - dist/manifest.json or a document it lists doesn't match the tip;
// - dist/ serves a document the manifest doesn't list, so that no block commits to it;
// - dist/chain.json doesn't list exactly the records in dist/chain/ (§4.4.8).
// The Python reference verifier joins it in M5 (R-CRY-18, ADR-0099).

import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exactFields, FormatError, jcs, parseStrict } from '../../src/lib/chain/jcs.ts';
import { type Failure, verifyChain, verifyWebsite } from '../../src/lib/chain/verify.ts';
import { isDocumentPath } from '../../src/lib/snapshot/manifest.ts';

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

function check(root: string): Outcome {
  const dist = join(root, 'dist');
  const none = { blocks: 0, documents: 0 };
  if (!existsSync(dist)) {
    return { ...none, problems: ['dist/ is missing: run pnpm build first.'] };
  }
  const site = readSite(dist);
  const { records, problems } = readRecords(site);
  problems.push(...listProblems(site.get('chain.json'), records));
  const manifestBytes = site.get('manifest.json');
  if (manifestBytes === undefined) problems.push('dist/manifest.json is missing.');
  const chain = verifyChain(records);
  if (!chain.valid) return { ...none, problems: [...problems, failed('The chain', chain)] };
  const blocks = chain.value.blocks.length;
  if (manifestBytes === undefined) return { blocks, documents: 0, problems };

  const documents = new Map([...site].filter(([path]) => isDocumentPath(path)));
  const website = verifyWebsite(chain.value, manifestBytes, documents);
  if (!website.valid) {
    return { blocks, documents: 0, problems: [...problems, failed('The website', website)] };
  }
  const committed = new Set(website.value.documents.map(({ path }) => path));
  const extra = [...documents.keys()].filter((path) => !committed.has(path)).sort();
  problems.push(...extra.map((p) => `dist/${p} is served, but the tip does not commit it.`));
  return { blocks, documents: committed.size, problems };
}

export interface ChainIo {
  root: string;
  resultFile: string | undefined;
  write: (text: string) => void;
}

/** Runs G-CHAIN. Returns the exit code: 0 pass, 1 fail. */
export function chainGate(io: ChainIo): number {
  const { blocks, documents, problems } = check(io.root);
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
  process.exitCode = chainGate({
    root: process.cwd(),
    resultFile: process.env.GATE_RESULT,
    write: (text) => process.stdout.write(text),
  });
}
