// What the collections scenarios compare (R-CNT-01): the mock entries on disk, and the entries
// Astro's content layer stored when it built a copy. Astro keeps them in
// node_modules/.astro/data-store.json, encoded with devalue, the library Astro itself reads it
// with; it is taken from Astro's own dependencies so the two can't disagree.

import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import {
  COLLECTIONS,
  type Collection,
  EXTENSIONS,
  entryId,
} from '../../../src/lib/content/collections.ts';

type Ids = Record<Collection, string[]>;

const DATA_STORE = 'node_modules/.astro/data-store.json';
const MOCK_ROOT = 'src/content';

const devalue = createRequire(createRequire(import.meta.url).resolve('astro/package.json'))(
  'devalue',
) as { parse: (text: string) => unknown };

/** Every file under `dir`, relative to `root`, with forward slashes. */
function filesUnder(root: string, dir: string): string[] {
  const entries = readdirSync(join(root, dir), { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => `${join(entry.parentPath, entry.name).slice(root.length + 1)}`);
}

/** The ids of the mock entries in the repository at `root`, per collection, sorted. */
export function mockEntryIds(root: string): Ids {
  const base = join(root, MOCK_ROOT);
  const ids = (collection: Collection) => {
    const extensions = EXTENSIONS[collection];
    return filesUnder(base, `_mock/${collection}`)
      .filter((file) => extensions.some((ext) => file.endsWith(`.${ext}`)))
      .map(entryId)
      .sort();
  };
  return Object.fromEntries(COLLECTIONS.map((c) => [c, ids(c)])) as Ids;
}

/** The ids of the entries the build at `dir` stored, per collection, sorted. */
export function builtEntryIds(dir: string): Ids {
  const store = devalue.parse(readFileSync(join(dir, DATA_STORE), 'utf8'));
  if (!(store instanceof Map)) throw new Error(`${DATA_STORE} does not hold a map.`);
  const ids = (collection: Collection) => {
    const entries: unknown = store.get(collection);
    return entries instanceof Map ? [...entries.keys()].map(String).sort() : [];
  };
  return Object.fromEntries(COLLECTIONS.map((c) => [c, ids(c)])) as Ids;
}
