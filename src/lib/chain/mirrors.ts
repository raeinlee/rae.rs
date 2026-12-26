// The site's mirrors of the ledger (whitepaper §4.4.8, R-CRY-03): /chain/<h>.json, each record's
// exact bytes, and /chain.json, which lists every record with its timestamp status. No proof is
// timestamped before the ledger repository exists (M5), so every status is "none".

import { FormatError, jcsBytes } from './jcs.ts';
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
