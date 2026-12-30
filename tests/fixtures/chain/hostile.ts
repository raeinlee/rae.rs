// Hostile and borderline chains and manifests that both verifiers must judge alike (R-CRY-18, S5.12b):
// the TypeScript one here (hostile.kat.test.ts), the Python one in tests/cross-check. All TEST material.
//
//   node tests/fixtures/chain/hostile.ts          writes hostile.json.expected
//
// Bytes are hex, since some cases aren't UTF-8. A record given as a number is that record of the
// base chain, which is the protocol fixtures' chain up to height 5. A genesis with an empty message
// is left out: G-SECRETS decodes the hex and takes its public TEST key for a secret (generate.ts).

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Header } from '../../../src/lib/chain/header.ts';
import { blockHash, mine } from '../../../src/lib/chain/mine.ts';
import { recordBytes } from '../../../src/lib/chain/record.ts';
import { signBlockHash } from '../../../src/lib/chain/signature.ts';
import { type Step, verifyChain, verifyWebsite } from '../../../src/lib/chain/verify.ts';
import { hexToBytes } from '../../../src/lib/crypto/hex.ts';
import { cases, generate, TEST_KEY } from './generate.ts';

export const HOSTILE_FILE = join(import.meta.dirname, 'hostile.json.expected');
/** The base chain's tip. Its state holds five documents. */
const TIP = 5;

export interface Case {
  name: string;
  records: (number | string)[];
  /** The manifest, when the case is about the website. */
  manifest?: string;
  /** The failed step and, for a record, its height. Null when everything is valid. */
  fails: { step: Step; height?: number } | null;
}
export interface Hostile {
  label: string;
  base: string[];
  documents: Record<string, string>;
  cases: Case[];
}

const hex = (bytes: Uint8Array | string) => Buffer.from(bytes as Uint8Array).toString('hex');

/** Judges a case with the TypeScript verifier. */
export function judge({ base, documents }: Omit<Hostile, 'cases'>, one: Case): Case['fails'] {
  const records = one.records.map((record) =>
    hexToBytes(typeof record === 'number' ? (base[record] as string) : record),
  );
  const chain = verifyChain(records);
  if (!chain.valid) return { step: chain.step, height: chain.height as number };
  if (one.manifest === undefined) return null;
  const served = new Map(
    Object.entries(documents).map(([path, bytes]) => [path, hexToBytes(bytes)]),
  );
  const website = verifyWebsite(chain.value, hexToBytes(one.manifest), served);
  return website.valid ? null : { step: website.step };
}

type Edit = [name: string, from: string | RegExp, to: string];

/** Edits of a record's text. No edit finds a new nonce or signature. */
const RECORD_EDITS: Edit[] = [
  ['a space after a comma', ',"v"', ', "v"'],
  ['a leading space', /^/, ' '],
  ['a trailing line feed', /$/, '\n'],
  ['a trailing NUL', /$/, '\0'],
  ['a second value after it', /$/, '{}'],
  ['a byte order mark', /^/, '\ufeff'],
  ['members out of order', /^\{"header":(.*),("sig":"\w+")\}$/, '{$2,"header":$1}'],
  ['the header out of order', /("code":"\w+"),("height":\d+)/, '$2,$1'],
  ['a member given twice', '"v":1', '"v":1,"v":1'],
  ['a member given twice, the first one wrong', '"v":1', '"v":2,"v":1'],
  ['the record member given twice', ',"sig"', ',"sig":"","sig"'],
  ['an unknown member', '"v":1', '"v":1,"w":1'],
  ['a member named __proto__', '{"code"', '{"__proto__":null,"code"'],
  ['no version', ',"v":1', ''],
  ['version 2', '"v":1', '"v":2'],
  ['version true', '"v":1', '"v":true'],
  ['version as text', '"v":1', '"v":"1"'],
  ['version null', '"v":1', '"v":null'],
  ['version 1.0', '"v":1', '"v":1.0'],
  ['version 1e0', '"v":1', '"v":1e0'],
  ['version 01', '"v":1', '"v":01'],
  ['version +1', '"v":1', '"v":+1'],
  ['an escaped member name', '"code"', '"\\u0063ode"'],
  ['an escaped digit', /"root":"(\w)/, '"root":"\\u003$1'],
  ['capital hex in the root', /"root":"\w+/, `"root":"${'A'.repeat(64)}`],
  ['a root one digit short', /"root":"\w/, '"root":"'],
  ['a root one digit long', '"root":"', '"root":"0'],
  ['a root with a line feed after it', /("root":"\w+)"/, '$1\\n"'],
  ['full-width digits in the root', /"root":"\w/, '"root":"\uff10'],
  ['a code of 64 digits', '"code":"', `"code":"${'0'.repeat(24)}`],
  ['a negative nonce', /"nonce":/, '"nonce":-'],
  ['nonce -0', /"nonce":\d+/, '"nonce":-0'],
  ['nonce 2^53', /"nonce":\d+/, '"nonce":9007199254740992'],
  ['nonce 2^53 - 1', /"nonce":\d+/, '"nonce":9007199254740991'],
  ['nonce of 400 digits', /"nonce":\d+/, `"nonce":${'9'.repeat(400)}`],
  ['nonce 1e400', /"nonce":\d+/, '"nonce":1e400'],
  ['nonce NaN', /"nonce":\d+/, '"nonce":NaN'],
  ['nonce Infinity', /"nonce":\d+/, '"nonce":Infinity'],
  ['a fraction of a second', /("time":\d+)/, '$1.5'],
  ['a signature in capitals', /"sig":"\w+/, `"sig":"${'AB'.repeat(64)}`],
  ['a short signature', /"sig":"\w\w/, '"sig":"'],
  ['a signature of zeros', /"sig":"\w+/, `"sig":"${'0'.repeat(128)}`],
  ['no signature', /,"sig":"\w+"/, ''],
  ['a header that is a list', /"header":\{.*\},/, '"header":[],'],
  ['a comment', /$/, '//'],
  ['a trailing comma', /\}$/, ',}'],
  ['single quotes', /"/g, "'"],
  ['a genesis message in an ordinary block', '"nonce"', '"msg":"x","nonce"'],
];

/** Edits of the manifest's text. The tip and the documents stay as they were. */
const MANIFEST_EDITS: Edit[] = [
  ['a manifest with a trailing line feed', /$/, '\n'],
  ['a manifest member given twice', '"v":1', '"v":1,"v":1'],
  ['a manifest version of true', '"v":1', '"v":true'],
  ['a manifest for another height', `"height":${TIP}`, '"height":2'],
  ['a manifest for height 5.0', `"height":${TIP}`, `"height":${TIP}.0`],
  ['a manifest with another root', /"root":"\w/, '"root":"g'],
  ['no documents', /"documents":\[.*\],"height"/, '"documents":[],"height"'],
  ['a document entry given twice', /"documents":\[(\{.*?\})/, '"documents":[$1,$1'],
  ['the first entry left out', /"documents":\[\{.*?\},/, '"documents":['],
  ['another index', '"index":1', '"index":0'],
  ['an index of true', '"index":1', '"index":true'],
  ['a path that climbs', '"path":"site.json"', '"path":"../site.json"'],
  ['a path in capitals', '"path":"site.json"', '"path":"SITE.json"'],
  ['a path with a line feed after it', '"path":"site.json"', '"path":"site.json\\n"'],
  ['an empty path', '"path":"site.json"', '"path":""'],
  ['another content hash', /"hash":"\w{8}/, '"hash":"00000000'],
  ['a capital content hash', /"hash":"\w+/, `"hash":"${'A'.repeat(64)}`],
  ['an empty proof', /"proof":\[[^\]]+\]/, '"proof":[]'],
  ['a proof with one hash more', /"proof":\[/, `"proof":["${'0'.repeat(64)}",`],
  ['a proof with one hash left out', /"proof":\["\w+",/, '"proof":['],
  ['a proof that is text', /"proof":\[[^\]]+\]/, '"proof":"x"'],
];

const edited = (text: string, [name, from, to]: Edit): string => {
  const changed = text.replace(from, to);
  if (changed === text) throw new Error(`${name}: the edit changes nothing`);
  return changed;
};

/** Every case, with the TypeScript verifier's verdict. */
export function hostile(): Hostile {
  const files = generate();
  const text = (name: string) => new TextDecoder().decode(files.get(name));
  const seed = hexToBytes(TEST_KEY.seed);
  const seal = (header: Header, by = seed) =>
    recordBytes(header, signBlockHash(blockHash(header), by));
  const remade = (record: string, fields: object, by = seed) => {
    const { nonce: _, ...header } = { ...JSON.parse(record).header, ...fields };
    return hex(seal(mine(header), by));
  };
  const all = Array.from({ length: TIP + 1 }, (_, h) => h);
  const under = all.slice(0, -1);
  const texts = all.map((h) => text(`blocks/${h}.json`));
  const [zero, one] = texts as [string, string];
  const [previous, tip] = texts.slice(-2) as [string, string];
  const manifest = text(`manifests/${TIP}.json`);
  const bytes = files.get(`blocks/${TIP}.json`) as Uint8Array;
  const { sig } = JSON.parse(tip) as { sig: string };
  const { time } = JSON.parse(previous).header as { time: number };
  const last = JSON.parse(tip).header as Header;

  const list: Omit<Case, 'fails'>[] = [
    { name: 'the chain as it is', records: all },
    { name: 'the website as it is', records: all, manifest: hex(manifest) },
    { name: 'genesis alone', records: [0] },
    { name: 'genesis alone, with a manifest', records: [0], manifest: hex(manifest) },
    { name: 'an older tip, with the newer manifest', records: under, manifest: hex(manifest) },
    ...RECORD_EDITS.map((edit) => ({
      name: `${edit[0]}, in the tip`,
      records: [...under, hex(edited(tip, edit))],
    })),
    ...MANIFEST_EDITS.map((edit) => ({
      name: edit[0],
      records: all,
      manifest: hex(edited(manifest, edit)),
    })),
    { name: 'an empty record', records: [...under, ''] },
    { name: 'a record that is not UTF-8', records: [...under, hex(bytes.with(3, 0xff))] },
    { name: 'a record nested 10,000 deep', records: [...under, hex('['.repeat(10_000))] },
    { name: 'a missing block', records: [0, 1, 3] },
    { name: 'a block given twice', records: [0, 1, 1] },
    { name: 'blocks in another order', records: [0, 2, 1] },
    { name: 'no genesis', records: [1, 2, 3] },
    {
      name: "another block's signature",
      records: [...under, hex(tip.replace(sig, JSON.parse(previous).sig))],
    },
    {
      name: 'the same time as the block before',
      records: [...under, remade(tip, { time })],
    },
    { name: 'a time before the last block', records: [...under, remade(tip, { time: time - 1 })] },
    {
      name: 'a link to an older block',
      records: [...under, remade(tip, { prev: JSON.parse(previous).header.prev })],
    },
    {
      name: 'a block signed by another key',
      records: [...under, hex(seal(last, seed.with(0, 1)))],
    },
    { name: 'a genesis signed by another key', records: [remade(zero, {}, seed.with(0, 1)), 1] },
    { name: 'a genesis with an accent in two characters', records: [remadeText(zero, 'e\u0301')] },
    {
      name: 'a genesis with an escaped lone surrogate',
      records: [hex(zero.replace('"msg":"', '"msg":"\\ud800'))],
    },
    {
      name: 'a genesis with an escaped slash',
      records: [hex(zero.replace('"msg":"', '"msg":"\\/'))],
    },
    {
      name: 'a genesis with a tab, escaped',
      records: [hex(zero.replace('"msg":"', '"msg":"\\t'))],
    },
    { name: 'a genesis with a raw line feed', records: [hex(zero.replace('\\n', '\n'))] },
    {
      name: 'a genesis that links to something',
      records: [hex(zero.replace('"prev":"0', '"prev":"1'))],
    },
    {
      name: 'a genesis whose key is the identity',
      records: [hex(zero.replace(/"key":"\w+/, `"key":"01${'0'.repeat(62)}`))],
    },
    {
      name: 'a genesis whose key is no point',
      records: [hex(zero.replace(/"key":"\w+/, `"key":"02${'0'.repeat(62)}`))],
    },
    {
      name: 'a first block with genesis fields',
      records: [0, hex(zero.replace('"height":0', '"height":1'))],
    },
    {
      name: 'a first block that is not re-mined',
      records: [0, hex(one.replace(/"nonce":\d+/, '"nonce":0'))],
    },
  ];

  /** A genesis whose message is outside the grammar, made without this code's own checks. */
  function remadeText(record: string, extra: string): string {
    return hex(record.replace('"msg":"', `"msg":"${extra}`));
  }

  const state = cases.states[TIP - 1] as (typeof cases.states)[number];
  const documents = Object.fromEntries(state.documents.map((d) => [d.path, hex(d.text)]));
  const base = texts.map(hex);
  const label =
    'TEST MATERIAL. Chains and manifests both verifiers must judge alike (R-CRY-18). Made by hostile.ts.';
  const inputs = { label, base, documents };
  return {
    ...inputs,
    cases: list.map((entry) => ({
      ...entry,
      fails: judge(inputs, { ...entry, fails: null }),
    })),
  };
}

export const storedHostile = (): Hostile => JSON.parse(readFileSync(HOSTILE_FILE, 'utf8'));
/** One case a line, so that a change shows as the cases it touches. */
export const hostileText = ({ cases: list, ...inputs }: Hostile): string => {
  const head = JSON.stringify(inputs).slice(0, -1);
  return `${head},"cases":[\n${list.map((one) => JSON.stringify(one)).join(',\n')}\n]}\n`;
};

if (import.meta.main) writeFileSync(HOSTILE_FILE, hostileText(hostile()));
