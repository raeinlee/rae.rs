// What /verify/ checks in each of its modes (R-CRY-12, R-CRY-17): one document, the whole website,
// or a checkpoint the visitor kept. Every judgement is the verifier's (src/lib/chain/verify.ts,
// §4.4.7). This fetches what the verifier needs, picks a document's entry in the manifest, and
// records each step's input and output for the visitor to see.

import type { GenesisHeader, OrdinaryHeader } from '../chain/header.ts';
import { listedRecords } from '../chain/mirrors.ts';
import {
  type Block,
  type Chain,
  type Checkpoint,
  type Failure,
  type Step,
  verifyChain,
  verifyCheckpoint,
  verifyDocument,
  verifyWebsite,
} from '../chain/verify.ts';
import { sha256Hex } from '../crypto/hash.ts';
import {
  isDocumentPath,
  type Manifest,
  type ManifestEntry,
  parseManifest,
} from '../snapshot/manifest.ts';

export type Mode = 'document' | 'website' | 'checkpoint';
export type StepName = 'document' | 'chain' | 'proof' | 'manifest' | 'documents' | 'checkpoint';
/**
 * Why there is no acceptance: a step of the verifier, a document the tip doesn't list, a file that
 * couldn't be fetched, or a typed checkpoint that isn't one.
 */
export type Reason = Step | 'unlisted' | 'load' | 'input';
/** A value and the protocol's name for it. */
export type Line = readonly [name: string, value: string];

export interface StepShown {
  name: StepName;
  passed: boolean;
  input: readonly Line[];
  output: readonly Line[];
}
export interface Report {
  mode: Mode;
  /** `unchecked` is no verdict: something needed for one was missing. */
  verdict: 'accepted' | 'rejected' | 'unchecked';
  reason?: Reason;
  steps: readonly StepShown[];
  /** The tip, for the visitor to keep as a checkpoint. */
  keep?: Checkpoint;
}

/** Fetches a file of the site: its bytes, or undefined when the site has none there. */
export type Get = (path: string) => Promise<Uint8Array | undefined>;
/** A document's bytes, and its file's name when it came as a file. */
export interface Given {
  name: string | undefined;
  bytes: Uint8Array;
}

/** Ends a check without acceptance. */
class Stopped extends Error {
  readonly verdict: 'rejected' | 'unchecked';
  readonly reason: Reason;
  constructor(verdict: 'rejected' | 'unchecked', reason: Reason) {
    super(reason);
    this.verdict = verdict;
    this.reason = reason;
  }
}

/** Records a step that failed, and ends the check. */
function reject(steps: StepShown[], reason: Reason, step: Omit<StepShown, 'passed'>): never {
  steps.push({ ...step, passed: false });
  throw new Stopped('rejected', reason);
}

/** Runs a mode's own steps after the chain's, which every mode starts from. */
async function check(
  mode: Mode,
  get: Get,
  steps: StepShown[],
  rest: (chain: Chain) => Promise<void> | void,
): Promise<Report> {
  try {
    const chain = await readChain(get, steps);
    await rest(chain);
    return { mode, verdict: 'accepted', steps, keep: tipOf(chain) };
  } catch (error) {
    if (!(error instanceof Stopped)) throw error;
    const { verdict, reason } = error;
    return { mode, verdict, reason, steps };
  }
}

const tipOf = ({ blocks }: Chain): Checkpoint => {
  const { header, hash } = blocks.at(-1) as Block;
  return { height: header.height, hash };
};

/** A file no verdict can do without. */
async function need(get: Get, path: string): Promise<Uint8Array> {
  const bytes = await fetched(get, path);
  if (bytes === undefined) throw new Stopped('unchecked', 'load');
  return bytes;
}

const fetched = (get: Get, path: string) =>
  get(path).catch(() => {
    throw new Stopped('unchecked', 'load');
  });

/** What `parse` returns, or undefined when the bytes don't follow the format, however they break it. */
function parsed<T>(parse: (bytes: Uint8Array) => T, bytes: Uint8Array): T | undefined {
  try {
    return parse(bytes);
  } catch {
    return undefined;
  }
}

async function readChain(get: Get, steps: StepShown[]): Promise<Chain> {
  const records = parsed(listedRecords, await need(get, 'chain.json'));
  if (!records) return reject(steps, 'format', { name: 'chain', input: [], output: [] });
  const input: Line[] = [['records', String(records.length)]];
  const result = verifyChain(records);
  if (!result.valid) {
    return reject(steps, result.step, { name: 'chain', input, output: whereOf(result) });
  }
  const { blocks, key } = result.value;
  const { header } = blocks[0] as Block;
  const output: Line[] = [
    ...blocks.map(({ hash }, height): Line => [`block ${height}`, hash]),
    ['key', key],
    ['msg', (header as GenesisHeader).msg],
  ];
  steps.push({ name: 'chain', passed: true, input, output });
  return result.value;
}

/** The height of the record that failed. verifyChain names one in every failure. */
const whereOf = ({ height }: Failure): Line[] => [['height', String(height)]];

/** Checks one document against the tip's root. */
export function checkDocument(get: Get, { name, bytes }: Given): Promise<Report> {
  const hash = sha256Hex(bytes);
  const file: Line[] = name === undefined ? [] : [['file', name]];
  const input: Line[] = [...file, ['bytes', String(bytes.length)]];
  const steps: StepShown[] = [{ name: 'document', passed: true, input, output: [['hash', hash]] }];
  return check('document', get, steps, async (chain) => {
    const manifest = await readManifest(get, steps, 'proof');
    const size = manifest.documents.length;
    const entry = entryOf(manifest, hash, name);
    if (!entry) {
      const sought: Line[] = [
        ['hash', hash],
        ['size', String(size)],
      ];
      return reject(steps, 'unlisted', { name: 'proof', input: sought, output: [] });
    }
    checkProof(chain, { ...entry, bytes, size }, hash, steps);
  });
}

/** The entry with these bytes, by name when several have them; else the one with this name. */
function entryOf({ documents }: Manifest, hash: string, name: string | undefined) {
  const named = ({ path }: ManifestEntry) => path.split('/').at(-1) === name;
  const same = documents.filter((entry) => entry.hash === hash);
  return same.find(named) ?? same[0] ?? documents.find(named);
}

function checkProof(
  chain: Chain,
  entry: ManifestEntry & { bytes: Uint8Array; size: number },
  hash: string,
  steps: StepShown[],
): void {
  const input: Line[] = [
    ['path', entry.path],
    ['hash', hash],
    ['index', String(entry.index)],
    ['size', String(entry.size)],
    ...entry.proof.map((step, i): Line => [`proof[${i}]`, step]),
  ];
  // The tip's height, not the manifest's: an older state's proof must not pass for the tip's.
  const { height } = tipOf(chain);
  const result = verifyDocument(chain, { ...entry, height });
  if (!result.valid) {
    const output: Line[] = [['manifest hash', entry.hash]];
    reject(steps, result.step, { name: 'proof', input, output });
  }
  const root = rootOf(result.value);
  steps.push({ name: 'proof', passed: true, input, output: [['height', String(height)], root] });
}

/** The root a verified ordinary block commits to. */
const rootOf = ({ header }: Block): Line => ['root', (header as OrdinaryHeader).root];

async function readManifest(get: Get, steps: StepShown[], name: StepName): Promise<Manifest> {
  const manifest = parsed(parseManifest, await need(get, 'manifest.json'));
  return manifest ?? reject(steps, 'format', { name, input: [], output: [] });
}

/** Checks every document the site serves against the tip. */
export function checkWebsite(get: Get): Promise<Report> {
  const steps: StepShown[] = [];
  return check('website', get, steps, async (chain) => {
    const bytes = await need(get, 'manifest.json');
    const documents = parsed(parseManifest, bytes)?.documents ?? [];
    const served = await fetchAll(get, documents);
    const result = verifyWebsite(chain, bytes, served);
    const input: Line[] = documents.length === 0 ? [] : [['documents', String(documents.length)]];
    if (!result.valid && result.step !== 'document') {
      return reject(steps, result.step, { name: 'manifest', input, output: [] });
    }
    const tip = chain.blocks.at(-1) as Block;
    const output: Line[] = [['height', String(tip.header.height)], rootOf(tip)];
    steps.push({ name: 'manifest', passed: true, input, output });
    if (!result.valid) {
      const wrong = differing(documents, served);
      return reject(steps, result.step, { name: 'documents', input, output: wrong });
    }
    const hashes = documents.map(({ path, hash }): Line => [path, hash]);
    steps.push({ name: 'documents', passed: true, input, output: hashes });
  });
}

/**
 * The listed documents the site serves. The manifest isn't verified yet, so a path that isn't a
 * document's is never asked for: it could name another site.
 */
async function fetchAll(get: Get, documents: readonly ManifestEntry[]) {
  const served = new Map<string, Uint8Array>();
  await Promise.all(
    documents.map(async ({ path }) => {
      const bytes = isDocumentPath(path) ? await fetched(get, path) : undefined;
      if (bytes) served.set(path, bytes);
    }),
  );
  return served;
}

/** The first document that isn't the one listed: the verifier has already refused it. */
function differing(documents: readonly ManifestEntry[], served: Map<string, Uint8Array>): Line[] {
  const all = documents.map(({ path, hash }) => {
    const bytes = served.get(path);
    return { path, hash, found: bytes && sha256Hex(bytes) };
  });
  return all
    .filter(({ hash, found }) => found !== hash)
    .slice(0, 1)
    .flatMap(({ path, hash, found }): Line[] => [
      ['path', path],
      ...(found === undefined ? [] : [['hash', found] as const]),
      ['manifest hash', hash],
    ]);
}

/** Checks that the site's chain still holds the block the visitor kept. */
export function checkCheckpoint(get: Get, kept: Checkpoint): Promise<Report> {
  const steps: StepShown[] = [];
  return check('checkpoint', get, steps, (chain) => {
    const input: Line[] = [
      ['height', String(kept.height)],
      ['hash', kept.hash],
    ];
    const held = chain.blocks[kept.height];
    const output: Line[] = held ? [[`block ${kept.height}`, held.hash]] : [];
    const result = verifyCheckpoint(chain, kept);
    if (!result.valid) reject(steps, result.step, { name: 'checkpoint', input, output });
    steps.push({ name: 'checkpoint', passed: true, input, output });
  });
}
