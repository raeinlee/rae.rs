// Records (whitepaper §4.4.2): the bytes of a block file, `JCS({header, sig})` and nothing else.

import { bytesToHex } from '../crypto/hex.ts';
import { checkHeader, type Header } from './header.ts';
import { exactFields, hexString, jcsBytes, parseStrict } from './jcs.ts';

export interface BlockRecord {
  header: Header;
  /** The signature, as 128 lowercase hex characters. */
  sig: string;
}

/** The bytes of a block's record. Whether the signature is valid is for verification to check. */
export const recordBytes = (header: Header, sig: Uint8Array): Uint8Array =>
  jcsBytes(checkRecord({ header, sig: bytesToHex(sig) }));

/** Parses a record strictly (§4.4.1), or throws a FormatError. */
export const parseRecord = (bytes: Uint8Array): BlockRecord => parseStrict(bytes, checkRecord);

function checkRecord(value: unknown): BlockRecord {
  const { header, sig } = exactFields(value, 'record', ['header', 'sig']);
  return { header: checkHeader(header), sig: hexString(sig, 'record.sig', 128) };
}
