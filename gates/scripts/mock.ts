// G-MOCK: no mock content in a production build. Owner-controlled (whitepaper §2.3, §6.1,
// R-CNT-10; ADR-0033, ADR-0034).
//
//   node gates/scripts/mock.ts      run from the repo root; writes $GATE_RESULT
//
// Builds the sample site (tests/fixtures/sample-site/) with SITE_ENV=production in a clean copy
// of the repository. The repository never holds real content; the owner's real build is checked
// by the publication gate (whitepaper §4.6; ADR-0077). It fails when:
// - the production build fails, which is how the site rejects a mock item or missing copy;
// - the build did not go through preparation (§4.6.1, ADR-0110): its content root,
//   src/generated/content/, must hold exactly the sample site's files outside drafts/, byte for
//   byte, so the build read nothing else;
// - a file in the content folder is marked `mock: true`, checked here too, so the gate doesn't
//   rely only on the loader it guards;
// - any file in dist/ contains mock text: a string of copy from src/content/_mock/site.yml, or
//   the title of a mock entry (a string counts when it has at least two words);
// - any file in dist/ shows the hash of a block in the fixtures ledger (ledger/fixtures/chain.json,
//   from S2.3). Without that file there is nothing to compare, and the gate says so.

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { normalize } from './redact.ts';
import { cleanCopy, removeCopies } from './repro.ts';

export const SAMPLE_SITE = 'tests/fixtures/sample-site';
export const MOCK_DIR = 'src/content/_mock';
export const FIXTURES_LEDGER = 'ledger/fixtures/chain.json';
/** The content root a build prepares and reads (§4.6.1, ADR-0109). */
export const PREPARED_ROOT = 'src/generated/content';
const MOCK_SITE = 'site.yml';
const BUILD_TIMEOUT_MS = 5 * 60 * 1000;
const OUTPUT_LINES = 20;

const FRONTMATTER = new Set(['.md', '.mdx']);
const DATA = new Set(['.yml', '.yaml']);

/** Every regular file under dir, relative to it, sorted. Links are skipped. */
function filesUnder(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name).slice(dir.length + 1))
    .sort();
}

/** A content file's data: its frontmatter, or the whole YAML file. Undefined for other files. */
export function readData(root: string, file: string): unknown {
  const ext = extname(file).toLowerCase();
  let text = readFileSync(join(root, file), 'utf8');
  if (FRONTMATTER.has(ext)) {
    const m = /^﻿?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
    if (m === null) return undefined;
    text = String(m[1]);
  } else if (!DATA.has(ext)) {
    return undefined;
  }
  try {
    return parse(text);
  } catch {
    throw new Error(`${file} is not valid YAML.`);
  }
}

export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Copy worth searching for: text with at least two words, so "en" never matches. */
const isSentence = (v: unknown): v is string => typeof v === 'string' && /\S\s+\S/.test(v);

/** Every sentence in a value, with its dotted path. */
function sentences(value: unknown, path: string): [string, string][] {
  if (isSentence(value)) return [[path, value]];
  if (!isRecord(value) && !Array.isArray(value)) return [];
  return Object.entries(value).flatMap(([key, v]) => sentences(v, path ? `${path}.${key}` : key));
}

export interface Needle {
  /** The mock file and field the text comes from. */
  source: string;
  text: string;
}

/** The mock text to look for: the mock site copy and every mock entry's title. */
export function mockStrings(root: string): { needles: Needle[]; problems: string[] } {
  const needles: Needle[] = [];
  const problems: string[] = [];
  for (const name of filesUnder(join(root, MOCK_DIR))) {
    const file = `${MOCK_DIR}/${name}`;
    let data: unknown;
    try {
      data = readData(root, file);
    } catch (err) {
      problems.push((err as Error).message);
      continue;
    }
    const found =
      name === MOCK_SITE
        ? sentences(data, '')
        : isRecord(data) && isSentence(data.title)
          ? [['title', data.title] as [string, string]]
          : [];
    needles.push(...found.map(([path, text]) => ({ source: `${file} ${path}`, text })));
  }
  needles.sort((a, b) => (a.source < b.source ? -1 : 1));
  return { needles, problems };
}

/** The files in a content folder, outside its _mock/, that are marked `mock: true`. */
export function mockMarked(root: string, content: string): { files: string[]; problems: string[] } {
  const files: string[] = [];
  const problems: string[] = [];
  for (const name of filesUnder(join(root, content))) {
    if (name.startsWith('_mock/')) continue;
    const file = `${content}/${name}`;
    try {
      const data = readData(root, file);
      if (isRecord(data) && data.mock === true) files.push(file);
    } catch (err) {
      problems.push((err as Error).message);
    }
  }
  return { files, problems };
}

/**
 * The hash of every block in the fixtures ledger, null when there is none yet (before S2.3), or
 * why it can't be read.
 */
export function fixtureHashes(root: string): string[] | null | string {
  const path = join(root, FIXTURES_LEDGER);
  if (!existsSync(path)) return null;
  const unreadable = `${FIXTURES_LEDGER} is not a list of ledger entries with a "hash" (§4.4.2).`;
  try {
    const data: unknown = JSON.parse(readFileSync(path, 'utf8'));
    if (!Array.isArray(data)) return unreadable;
    const hashes = data.map((e) => (isRecord(e) ? e.hash : undefined));
    return hashes.every((h) => typeof h === 'string') ? (hashes as string[]) : unreadable;
  } catch {
    return unreadable;
  }
}

/**
 * Why the build at `copy` did not read exactly the content folder through preparation: its
 * prepared root is missing, holds a file the folder lacks, lacks one, or holds other bytes.
 */
export function preparedProblems(root: string, copy: string, content: string): string[] {
  const prepared = join(copy, PREPARED_ROOT);
  if (!existsSync(prepared)) {
    return [
      `The production build of ${content} did not go through preparation: no ${PREPARED_ROOT}/.`,
    ];
  }
  const source = join(root, content);
  const wanted = filesUnder(source).filter((f) => !f.startsWith('drafts/'));
  const got = filesUnder(prepared);
  return [
    ...got
      .filter((f) => !wanted.includes(f))
      .map((f) => `${PREPARED_ROOT}/${f} is not in ${content}.`),
    ...wanted
      .filter((f) => !got.includes(f))
      .map((f) => `${content}/${f} did not reach the build.`),
    ...got
      .filter((f) => wanted.includes(f))
      .filter((f) => !readFileSync(join(prepared, f)).equals(readFileSync(join(source, f))))
      .map((f) => `${PREPARED_ROOT}/${f} differs from ${content}/${f}.`),
  ];
}

// ---------------------------------------------------------------------------------------------
// The gate.

/** Runs a production build of one content folder in `dir`. Returns what went wrong, or null. */
function productionBuild(dir: string, content: string): string | null {
  const out = spawnSync('pnpm', ['build'], {
    cwd: dir,
    env: { ...process.env, CONTENT_ROOT: content, SITE_ENV: 'production' },
    encoding: 'utf8',
    timeout: BUILD_TIMEOUT_MS,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (out.status === 0) return null;
  const tail = `${out.stdout}${out.stderr}`.trimEnd().split('\n').slice(-OUTPUT_LINES).join('\n');
  // A build that times out ends with exit code null and the signal that stopped it.
  return `The production build of ${content} failed (exit code ${out.status}, signal ${out.signal}):\n${tail}`;
}

interface Tally {
  builds: number;
  files: number;
  mockItems: number;
  mockStrings: number;
  fixtureBlocks: number;
}

interface Search {
  needles: Needle[];
  hashes: string[];
}

/** Builds one content folder in a clean copy and searches its dist/. */
function checkBuild(root: string, content: string, search: Search, tally: Tally): string[] {
  const marked = mockMarked(root, content);
  tally.mockItems += marked.files.length;
  const problems = [...marked.problems, ...marked.files.map((f) => `${f} is marked "mock: true".`)];
  const copy = cleanCopy(root, 'g-mock');
  try {
    tally.builds += 1;
    const failed = productionBuild(copy, content);
    if (failed !== null) return [...problems, failed];
    problems.push(...preparedProblems(root, copy, content));
    const dist = join(copy, 'dist');
    for (const file of filesUnder(dist)) {
      tally.files += 1;
      const text = normalize(readFileSync(join(dist, file), 'utf8'));
      const where = `dist/${file} (from ${content})`;
      for (const n of search.needles.filter((n) => text.includes(normalize(n.text)))) {
        tally.mockStrings += 1;
        problems.push(`${where} contains mock text: ${n.source}.`);
      }
      for (const h of search.hashes.filter((h) => text.includes(normalize(h)))) {
        tally.fixtureBlocks += 1;
        problems.push(`${where} shows block ${h} of the fixtures ledger.`);
      }
    }
  } finally {
    removeCopies([copy]);
  }
  return problems;
}

function check(root: string, tally: Tally): { problems: string[]; notes: string[] } {
  const { needles, problems } = mockStrings(root);
  const notes: string[] = [];
  const ledger = fixtureHashes(root);
  if (typeof ledger === 'string') problems.push(ledger);
  const hashes = Array.isArray(ledger) ? ledger : [];
  if (ledger === null) notes.push('No fixtures ledger yet (S2.3): no blocks to look for.');
  problems.push(...checkBuild(root, SAMPLE_SITE, { needles, hashes }, tally));
  if (Array.isArray(ledger) && tally.fixtureBlocks === 0) {
    notes.push(`${hashes.length} block(s) in the fixtures ledger, none of them in dist/.`);
  }
  notes.push("The owner's real build is checked by the publication gate (§4.6).");
  return { problems, notes };
}

export interface MockIo {
  root: string;
  resultFile: string | undefined;
  write: (text: string) => void;
}

/** Runs G-MOCK. Returns the exit code: 0 pass, 1 fail. */
export function mockGate(io: MockIo): number {
  const tally: Tally = { builds: 0, files: 0, mockItems: 0, mockStrings: 0, fixtureBlocks: 0 };
  let outcome: { problems: string[]; notes: string[] };
  try {
    outcome = check(io.root, tally);
  } catch (err) {
    outcome = { problems: [String(err)], notes: [] };
  }
  const { problems, notes } = outcome;
  const value =
    `${tally.builds} production build(s), ${tally.files} file(s) in dist/, ` +
    `${tally.mockItems} mock item(s), ${tally.mockStrings} mock string(s), ` +
    `${tally.fixtureBlocks} fixtures-ledger block(s)`;
  const status = problems.length === 0 ? 'PASS' : 'FAIL';
  const lines = [...problems.map((p) => `  - ${p}`), ...notes.map((n) => `  ${n}`)];
  io.write(`\nmock: ${status}. ${value}.\n${lines.map((l) => `${l}\n`).join('')}`);
  if (io.resultFile) {
    writeFileSync(
      io.resultFile,
      JSON.stringify({ value, metrics: tally, problems, notes }, null, 2),
    );
  }
  return problems.length === 0 ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = mockGate({
    root: process.cwd(),
    resultFile: process.env.GATE_RESULT,
    write: (text) => process.stdout.write(text),
  });
}
