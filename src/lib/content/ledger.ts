// What /chain/ and /key/ show (whitepaper §4.4.4, §4.4.6, R-CRY-03, R-CRY-10, ADR-0139): the chain
// the build wrote, read back from its /chain.json, newest block first, with genesis apart. The
// build verifies nothing (R-CRY-06); G-CHAIN does. Only a preview build has a chain before the
// ledger exists (M5, ADR-0135), and that one is always the TEST chain.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fingerprintSvg } from '../chain/fingerprint.ts';
import type { GenesisHeader, Header, OrdinaryHeader } from '../chain/header.ts';
import { blockHash } from '../chain/mine.ts';
import { sha256Hex } from '../crypto/hash.ts';
import { bytesToHex, hexToBytes } from '../crypto/hex.ts';
import { CHAIN_ROOT } from './chain.ts';
import { buildMode } from './collections.ts';
import { isoSecond } from './dates.ts';

interface Shown {
  height: number;
  /** H, as lowercase hex. */
  hash: string;
  /** When it was made, in UTC, to the second. */
  time: string;
  /** Its fingerprint, as inline SVG. */
  fingerprint: string;
}
export interface ShownBlock extends Shown {
  /** The commit of the code that built the state. */
  code: string;
}
export interface ShownGenesis extends Shown {
  message: string;
  key: string;
  /** The SHA-256 of the key's 32 bytes. */
  keyHash: string;
}
export interface ShownChain {
  /** Newest first, without genesis. */
  blocks: ShownBlock[];
  genesis: ShownGenesis;
}

/** The text with each `{name}` replaced by its value (§2.3). Other braces stay. */
export function fillIn(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (found, name: string) => String(values[name] ?? found));
}

function shown(header: Header, label: string): Shown {
  const { height, time } = header;
  const bytes = blockHash(header);
  const hash = bytesToHex(bytes);
  const filled = fillIn(label, { height, hash: hash.slice(0, 16) });
  return { height, hash, time: isoSecond(time), fingerprint: fingerprintSvg(bytes, filled) };
}

/** The chain in a /chain.json. `label` is the fingerprints' label, with {height} and {hash}. */
export function shownChain(chainFile: Uint8Array, label: string): ShownChain {
  const { blocks } = JSON.parse(new TextDecoder().decode(chainFile)) as {
    blocks: { record: { header: Header } }[];
  };
  const [first, ...rest] = blocks.map(({ record }) => record.header) as [
    GenesisHeader,
    ...OrdinaryHeader[],
  ];
  const { msg: message, key } = first;
  return {
    blocks: rest.map((header) => ({ ...shown(header, label), code: header.code })).reverse(),
    genesis: { ...shown(first, label), message, key, keyHash: sha256Hex(hexToBytes(key)) },
  };
}

/** The build's chain and whether it is a TEST chain, or undefined when the build has none. */
export function loadLedger(
  label: string,
  env: Record<string, string | undefined> = process.env,
  cwd: string = process.cwd(),
): (ShownChain & { test: boolean }) | undefined {
  if (buildMode(env) !== 'preview') return undefined;
  const file = readFileSync(join(cwd, CHAIN_ROOT, 'chain.json'));
  return { test: true, ...shownChain(file, label) };
}
