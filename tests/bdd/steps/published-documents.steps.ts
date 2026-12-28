// Steps for features/verification/raw-documents.feature and manifest.feature (R-CRY-03, R-CRY-09,
// R-CRY-17, R-CNT-02), on the served site. They download over HTTP, as curl would, and open no
// page. Hashes and the tree are worked out here with node:crypto from §4.4.3, not with the site's
// own code; only the last step uses the site's verifier.

import { createHash } from 'node:crypto';
import { type APIRequestContext, expect } from '@playwright/test';
import { verifyChain, verifyWebsite } from '../../../src/lib/chain/verify.ts';
import type { Manifest } from '../../../src/lib/snapshot/manifest.ts';
import { Given, Then, When } from './fixtures.ts';

interface Download {
  bytes: Buffer;
  type: string | undefined;
}

let manifest: Download;
let records: Buffer[] = [];
let documents = new Map<string, Download>();

/** The record files "the chain the site serves" downloaded, from genesis to the tip. */
export const servedRecords = (): readonly Buffer[] => records;

async function download(request: APIRequestContext, path: string): Promise<Download> {
  const response = await request.get(path, { maxRedirects: 0 });
  expect(response.status(), path).toBe(200);
  return { bytes: await response.body(), type: response.headers()['content-type'] };
}

const sha256 = (...parts: (string | Buffer)[]) =>
  parts.reduce((hash, part) => hash.update(part), createHash('sha256')).digest();
const listed = () => (JSON.parse(manifest.bytes.toString()) as Manifest).documents;

Given('the manifest the site serves', async ({ request }) => {
  manifest = await download(request, '/manifest.json');
  expect(listed().length).toBeGreaterThan(1);
});

Given('the chain the site serves', async ({ request }) => {
  const { bytes } = await download(request, '/chain.json');
  const { blocks } = JSON.parse(bytes.toString()) as { blocks: { record: unknown }[] };
  expect(blocks.length).toBeGreaterThan(1);
  records = [];
  for (const [height, { record }] of blocks.entries()) {
    const file = await download(request, `/chain/${height}.json`);
    expect(JSON.parse(file.bytes.toString())).toEqual(record);
    records.push(file.bytes);
  }
});

When('I download every document it lists', async ({ request }) => {
  documents = new Map();
  for (const { path } of listed()) documents.set(path, await download(request, `/${path}`));
});

Then('the SHA-256 of each download is the hash the manifest lists for it', () => {
  const hashes = [...documents].map(([path, { bytes }]) => [path, sha256(bytes).toString('hex')]);
  expect(hashes).toEqual(listed().map(({ path, hash }) => [path, hash]));
});

Then('the Markdown documents arrive as plain UTF-8 text', () => {
  const types = [...documents].filter(([path]) => path.endsWith('.md')).map(([, { type }]) => type);
  expect(new Set(types)).toEqual(new Set(['text/plain; charset=utf-8']));
});

/** The root over some leaves (§4.4.3): split at the largest power of two below their number. */
function rootOf(leaves: Buffer[]): Buffer {
  if (leaves.length === 1) return leaves[0] as Buffer;
  let split = 1;
  while (split * 2 < leaves.length) split *= 2;
  return sha256('\u0001', rootOf(leaves.slice(0, split)), rootOf(leaves.slice(split)));
}

Then("the leaves computed from the downloads rebuild the tip's root", () => {
  const leaves = [...documents]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([path, { bytes }]) => sha256('\0', sha256(bytes), path));
  const tip = JSON.parse(String(records.at(-1))) as { header: { root: string } };
  expect(rootOf(leaves).toString('hex')).toBe(tip.header.root);
});

Then('the TypeScript verifier accepts the chain and the whole website', () => {
  const chain = verifyChain(records.map((bytes) => new Uint8Array(bytes)));
  if (!chain.valid) throw new Error(`${chain.step}: ${chain.reason}`);
  const served = new Map([...documents].map(([path, { bytes }]) => [path, new Uint8Array(bytes)]));
  const website = verifyWebsite(chain.value, new Uint8Array(manifest.bytes), served);
  expect(website).toMatchObject({ valid: true });
});
