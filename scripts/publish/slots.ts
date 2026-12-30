// What may differ between the rehearsed site and the assembled one (whitepaper §4.6.2 stage 4,
// ADR-0147). Only the next block's own values change when its placeholder becomes the real record:
//
//   /chain/<h>.json and /chain.json   the mirrors, which must hold exactly the records
//   /chain/                           in that block's list item: its hash, whole and short, its
//                                     fingerprint's drawing, and its time
//
// Everything else must be the same bytes.

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { OrdinaryHeader } from '../../src/lib/chain/header.ts';
import { blockHash } from '../../src/lib/chain/mine.ts';
import { mirrorFiles } from '../../src/lib/chain/mirrors.ts';
import { parseRecord } from '../../src/lib/chain/record.ts';
import { sha256Hex } from '../../src/lib/crypto/hash.ts';
import { bytesToHex } from '../../src/lib/crypto/hex.ts';

const CHAIN_PAGE = 'chain/index.html';

/** A built site's files, by path. */
export type Site = ReadonlyMap<string, Uint8Array>;

/** Reads a built site. Anything in it that is neither a file nor a folder is refused. */
export function readSite(root: string): Site {
  const files = new Map<string, Uint8Array>();
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    const file = join(entry.parentPath, entry.name);
    if (entry.isDirectory()) continue;
    if (!entry.isFile()) throw new Error(`${relative(root, file)} is not a regular file`);
    files.set(relative(root, file), new Uint8Array(readFileSync(file)));
  }
  return files;
}

/** One hash for a whole site: of its files' hashes and paths, in the paths' order. */
export function treeHash(site: Site): string {
  const lines = [...site].map(([path, bytes]) => `${path}\0${sha256Hex(bytes)}\n`);
  return sha256Hex(new TextEncoder().encode(lines.sort().join('')));
}

/** The chain page with the tip's own values taken out of the tip's list item. */
function withoutSlots(page: string, tip: Uint8Array): string {
  const header = parseRecord(tip).header as OrdinaryHeader;
  const hash = bytesToHex(blockHash(header));
  const time = new Date(header.time * 1000).toISOString().replace('.000Z', 'Z');
  const start = page.indexOf(`<li id="block-${header.height}"`);
  const end = page.indexOf('</li>', start);
  if (start < 0) return page;
  const slot = page
    .slice(start, end)
    .replaceAll(hash, '(hash)')
    .replaceAll(hash.slice(0, 16), '(short hash)')
    .replaceAll(time, '(time)')
    .replace(/<path d="[^"]*"/, '<path d="(fingerprint)"');
  return page.slice(0, start) + slot + page.slice(end);
}

/** `site`, less what its tip record may change. */
function comparable(site: Site, records: readonly Uint8Array[]): Map<string, string> {
  const tip = records.at(-1) as Uint8Array;
  const { time } = parseRecord(tip).header;
  const files = new Map([...site].map(([path, bytes]) => [path, sha256Hex(bytes)]));
  for (const [path, bytes] of mirrorFiles(records, time)) {
    // A mirror that holds exactly the records has nothing left to compare.
    if (files.get(path) === sha256Hex(bytes)) files.set(path, 'the records');
  }
  const page = site.get(CHAIN_PAGE);
  if (page) files.set(CHAIN_PAGE, withoutSlots(new TextDecoder().decode(page), tip));
  return files;
}

/** The paths where two sites differ outside the slots of their tips. Each lists its records. */
export function differences(
  rehearsed: { site: Site; records: readonly Uint8Array[] },
  assembled: { site: Site; records: readonly Uint8Array[] },
): string[] {
  const before = comparable(rehearsed.site, rehearsed.records);
  const after = comparable(assembled.site, assembled.records);
  const paths = new Set([...before.keys(), ...after.keys()]);
  return [...paths].filter((path) => before.get(path) !== after.get(path)).sort();
}
