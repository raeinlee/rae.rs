// Headers, block hashes and records (whitepaper §4.4.2, §4.4.6). §4.4 is the spec; read it there.

import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { exactFields, type Fields, hexString, integer, jcs, parseStrict } from './jcs.ts';

interface CommonFields {
  v: 1;
  height: number;
  prev: string;
  time: number;
  nonce: number;
}

/** Commits to a state of the website. */
export interface OrdinaryHeader extends CommonFields {
  root: string;
  code: string;
}

/** Block 0, which names the chain's message and key. */
export interface GenesisHeader extends CommonFields {
  height: 0;
  msg: string;
  key: string;
}

export type Header = OrdinaryHeader | GenesisHeader;

/** A parsed record. Whether its work and signature are valid is for `signature.ts` to say. */
export interface Block {
  header: Header;
  /** The block's hash, in hex. */
  H: string;
  /** The signature, in hex. */
  sig: string;
  /** The record itself, as text. */
  record: string;
}

/** Genesis's `prev`. */
export const ZERO_HASH = '0'.repeat(64);

export const isGenesis = (header: Header): header is GenesisHeader => header.height === 0;

/** The value as a header. Throws an Error that names the field. */
export function checkHeader(value: unknown): Header {
  const genesis = (value as Fields | undefined | null)?.height === 0;
  const own = genesis ? ['msg', 'key'] : ['root', 'code'];
  const fields = exactFields(value, 'header', ['v', 'height', 'prev', 'time', ...own, 'nonce']);
  if (fields.v !== 1) throw new Error('header.v must be the integer 1');
  integer(fields.height, 'header.height');
  hexString(fields.prev, 'header.prev', 64);
  integer(fields.time, 'header.time');
  integer(fields.nonce, 'header.nonce');
  if (genesis) checkGenesis(fields);
  else {
    hexString(fields.root, 'header.root', 64);
    hexString(fields.code, 'header.code', 40);
  }
  return fields as unknown as Header;
}

function checkGenesis({ prev, msg, key }: Fields): void {
  if (prev !== ZERO_HASH) throw new Error('header.prev must be 64 zeros in genesis');
  hexString(key, 'header.key', 64);
  if (typeof msg !== 'string' || msg === '') {
    throw new Error('header.msg must be a non-empty string');
  }
  if (msg !== msg.normalize('NFC')) throw new Error('header.msg must be in NFC');
  if (/[^\P{Cc}\n]/u.test(msg)) {
    throw new Error('header.msg may hold no control character but a line feed');
  }
}

/** The block's hash: SHA-256 over its canonical header. */
export const hashOf = (header: Header): string => bytesToHex(sha256(utf8ToBytes(jcs(header))));

/** Whether a hash meets the proof of work: its first two bytes are zero. */
export const meetsWork = (H: string): boolean => H.startsWith('0000');

/** Parses a record strictly. */
export function parseRecord(record: string): Block {
  const { header, sig } = parseStrict(record, (value) => {
    const fields = exactFields(value, 'record', ['header', 'sig']);
    return {
      header: checkHeader(fields.header),
      sig: hexString(fields.sig, 'record.sig', 128),
    };
  });
  return { header, H: hashOf(header), sig, record };
}
