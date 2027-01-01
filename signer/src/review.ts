// What the owner reads before approving a block (whitepaper §4.4.9 steps 5 to 7, R-PUB-02,
// R-CRY-19): a summary, then every difference from the last accepted state. All of it is derived
// here, from the signer's history, its clock and its copy of the candidate.

import { type Block, isGenesis } from './block.ts';
import { unifiedDiff } from './diff.ts';
import { decodeText } from './text.ts';
import { type Documents, pathsOf, rootOf } from './tree.ts';

export interface Review {
  /** The chain's public key. */
  key: string;
  /** The genesis block's hash, or undefined when the history starts after it. */
  genesis: string | undefined;
  /** The last accepted block. */
  tip: Block;
  /** The new block's time, in seconds. */
  time: number;
  code: string;
  documents: Documents;
  /** The last accepted state's documents, or undefined when the signer has no copy. */
  before: Documents | undefined;
}

export const isoTime = (seconds: number): string =>
  new Date(seconds * 1000).toISOString().replace('.000', '');

interface Change {
  kind: 'added' | 'changed' | 'removed';
  path: string;
  before: string | undefined;
  after: string | undefined;
}

/** The documents that differ, in path order. */
function changesOf(before: Documents, after: Documents): Change[] {
  const text = (documents: Documents, path: string) => {
    const bytes = documents.get(path);
    return bytes && decodeText(bytes);
  };
  return pathsOf(new Map([...before, ...after])).flatMap((path) => {
    const old = text(before, path);
    const now = text(after, path);
    if (old === now) return [];
    const kind = old === undefined ? 'added' : now === undefined ? 'removed' : 'changed';
    return [{ kind, path, before: old, after: now }];
  });
}

function codeLines({ header }: Block, code: string): string[] {
  const old = isGenesis(header) ? 'none' : header.code;
  if (old === code) return [`Code       unchanged, ${code}`];
  return ['!!! THE CODE CHANGES', `!!! ${old} → ${code} (adopted)`];
}

/** The summary and the differences, line by line. */
export function reviewLines(review: Review): string[] {
  const { key, genesis, tip, time, code, documents, before } = review;
  const changes = changesOf(before ?? new Map(), documents);
  const count = (kind: Change['kind']) => changes.filter((change) => change.kind === kind).length;
  const codes = codeLines(tip, code);
  const changed = codes.length > 1;
  return [
    `Chain      key ${key}`,
    `           genesis ${genesis ?? 'not in this signer’s history, which was recovered'}`,
    `Block      ${tip.header.height + 1}`,
    `Previous   block ${tip.header.height}, ${tip.H}`,
    `Time       ${isoTime(time)}`,
    ...codes,
    `Root       ${rootOf(documents)}`,
    `Documents  ${documents.size}: ${count('added')} added, ${count('changed')} changed, ${count('removed')} removed`,
    ...(before
      ? []
      : [
          `!!! This signer has no copy of block ${tip.header.height}’s documents: every document is shown as added`,
        ]),
    ...changes.map(({ kind, path }) => `  ${kind.padEnd(9)}${path}`),
    '',
    ...changes.flatMap(({ path, before: old, after }) => [...unifiedDiff(path, old, after), '']),
    ...(changed ? [...codes, ''] : []),
  ];
}

/** Whether the owner typed the height, and nothing else. */
export const approves = (answer: string, height: number): boolean => answer === String(height);
