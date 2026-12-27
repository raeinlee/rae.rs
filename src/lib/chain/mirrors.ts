// The site's mirrors of the ledger (whitepaper §4.4.8, R-CRY-03): /chain/<h>.json, each record's
// exact bytes, and /chain.json, which lists every record with its timestamp status. No proof is
// timestamped before the ledger repository exists (M5), so every status is "none".

import { exactFields, FormatError, integer, jcsBytes, parseStrict } from './jcs.ts';
import { parseRecord } from './record.ts';

/**
 * The mirror files, by their path on the site. `records` run from genesis to the tip; `asOf` is
 * when the statuses were true, in Unix seconds.
 */
export function mirrorFiles(records: readonly Uint8Array[], asOf: number): Map<string, Uint8Array> {
  const files = new Map<string, Uint8Array>();
  const blocks = records.map((bytes, height) => {
    const record = parseRecord(bytes);
    if (record.header.height !== height) {
      throw new FormatError(`record ${height} says height ${record.header.height}`);
    }
    files.set(`chain/${height}.json`, bytes);
    return { record, ots: { status: 'none' } };
  });
  files.set('chain.json', jcsBytes({ v: 1, asOf, blocks }));
  return files;
}

/**
 * The bytes of every record /chain.json lists, in its order: `JCS(blocks[h].record)` equals the
 * bytes of /chain/<h>.json. Parses strictly, or throws a FormatError. Whether the records are valid
 * is for verification to check, and no verifier depends on a timestamp status, so none is read.
 */
export const listedRecords = (bytes: Uint8Array): Uint8Array[] =>
  parseStrict(bytes, (value) => {
    const { v, asOf, blocks } = exactFields(value, 'chain', ['v', 'asOf', 'blocks']);
    if (v !== 1) throw new FormatError('chain.v must be the integer 1');
    integer(asOf, 'chain.asOf');
    if (!Array.isArray(blocks)) throw new FormatError('chain.blocks must be a list');
    return blocks.map((block, i) =>
      jcsBytes(exactFields(block, `chain.blocks[${i}]`, ['record', 'ots']).record),
    );
  });
