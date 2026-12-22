// The header grammar (whitepaper §4.4.2). A header at height 0 is the genesis header, which names
// the chain's message and key; any other is an ordinary header, which commits to a website state.
// Whether `key` is a usable public key is for verification to check (the point predicate).

import { exactFields, type Fields, FormatError, hexString, integer } from './jcs.ts';

interface CommonFields {
  v: 1;
  height: number;
  /** The previous block's hash; 64 zeros in genesis. */
  prev: string;
  /** Seconds since 1970-01-01T00:00:00Z. */
  time: number;
  nonce: number;
}

export interface OrdinaryHeader extends CommonFields {
  /** The root of the state's snapshot tree. */
  root: string;
  /** The commit of the adopted code. */
  code: string;
}

export interface GenesisHeader extends CommonFields {
  height: 0;
  msg: string;
  key: string;
}

export type Header = OrdinaryHeader | GenesisHeader;

/** Genesis's `prev`. */
export const ZERO_HASH = '0'.repeat(64);

export const isGenesis = (header: Header): header is GenesisHeader => header.height === 0;

/** The value as a header, or a FormatError that names the field. */
export function checkHeader(value: unknown): Header {
  const { height } = (value ?? {}) as Fields;
  const genesis = height === 0;
  const own = genesis ? ['msg', 'key'] : ['root', 'code'];
  const fields = exactFields(value, 'header', ['v', 'height', 'prev', 'time', ...own, 'nonce']);
  if (fields.v !== 1) throw new FormatError('header.v must be the integer 1');
  integer(height, 'header.height');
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
  if (prev !== ZERO_HASH) throw new FormatError('header.prev must be 64 zeros in genesis');
  hexString(key, 'header.key', 64);
  if (typeof msg !== 'string' || msg === '') {
    throw new FormatError('header.msg must be a non-empty string');
  }
  if (msg !== msg.normalize('NFC')) throw new FormatError('header.msg must be in NFC');
  if (/[^\P{Cc}\n]/u.test(msg)) {
    throw new FormatError('header.msg may hold no control character but LF');
  }
}
