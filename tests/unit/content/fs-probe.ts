// A file-access probe for the content tests (R-PUB-05, ADR-0108): it records every call a piece of
// code makes to node:fs's path functions, so a test can show that a production build never lists
// or reads anything under drafts/.

import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';

/** A filesystem call: its function's name and the path it was given. */
export interface Access {
  call: string;
  path: string;
}

const PROBED = [
  'accessSync',
  'existsSync',
  'lstatSync',
  'openSync',
  'opendirSync',
  'readFileSync',
  'readdirSync',
  'readlinkSync',
  'realpathSync',
  'statSync',
] as const;

/**
 * A file-access probe: records every call `run` makes to node:fs's path functions, through the
 * module object and its named exports alike (syncBuiltinESMExports), then restores them.
 */
export function probe(run: () => unknown): Access[] {
  const touched: Access[] = [];
  const target = fs as unknown as Record<string, (...args: unknown[]) => unknown>;
  const originals = PROBED.map((name) => [name, target[name]] as const);
  for (const [name, original] of originals) {
    target[name] = (...args: unknown[]) => {
      touched.push({ call: name, path: String(args[0]) });
      return (original as (...a: unknown[]) => unknown)(...args);
    };
  }
  syncBuiltinESMExports();
  try {
    run();
  } finally {
    for (const [name, original] of originals) target[name] = original as never;
    syncBuiltinESMExports();
  }
  return touched;
}
