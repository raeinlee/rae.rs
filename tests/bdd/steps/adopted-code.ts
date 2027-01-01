// A store that adopted this code (whitepaper §4.6.4, ADR-0154), for the scenarios that publish or
// preview: a local stand-in for the public repository, holding a clean copy of the working tree, and
// the store's clean extract of it, made by the real code. Only installing is a stand-in: the
// packages are links to the ones already here.

import { renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { cleanCopy } from '../../../gates/scripts/repro.ts';
import { makeExtract } from '../../../scripts/publish/extract.ts';
import { writeRelease } from '../../../scripts/publish/resolve.ts';
import { commitAll } from '../../fixtures/publication.ts';

/** Puts links to this repository's packages in `place`, in a node_modules folder of its own. */
export function linkPackages(place: string): void {
  const packages = cleanCopy(process.cwd(), 'packages', []);
  renameSync(join(packages, 'node_modules'), join(place, 'node_modules'));
  rmSync(packages, { recursive: true });
}

/** Makes the public repository in `remote` and adopts its one commit in `store`. */
export function adoptCode(store: string, remote: string): { code: string; home: string } {
  renameSync(cleanCopy(process.cwd(), 'public-code'), remote);
  const code = commitAll(remote);
  const home = makeExtract(store, code, { remote, install: linkPackages });
  writeRelease(store, code);
  return { code, home };
}
