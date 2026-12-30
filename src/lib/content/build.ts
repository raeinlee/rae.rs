// The content step every build runs before Astro (whitepaper §4.3, §4.6.1, R-PUB-05, R-CNT-10,
// ADR-0109). Preparation (prepare.ts) fills the build's one content root for its mode: the
// content folder CONTENT_ROOT names in production, which never opens its drafts/; that folder
// with its drafts/ in private, whose process must have no network access (ADR-0113); and the mock
// tree in preview. The projection (§4.4.5) then turns each file into its document, so a build
// stops on any source the projection refuses. Then the redaction check looks for every redacted
// organisation's name in those documents (R-CNT-08). Astro, and everything after this step, reads
// the documents, never the sources (§4.3, ADR-0142).
//
// Errors name the file in the folder it came from, as the owner knows it.

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ProjectedDocument } from '../snapshot/document.ts';
import { ProjectionError, projectSource } from '../snapshot/project.ts';
import {
  buildMode,
  contentRoot,
  DOCUMENTS_ROOT,
  MOCK_TREE,
  PREPARED_ROOT,
  sourceRootName,
} from './collections.ts';
import { type Permission, requireNetworkDenied } from './network.ts';
import { PREVIEW_FILE, PreparationError, prepare } from './prepare.ts';
import { checkPublishedNames } from './published-names.ts';
import { missingSite, SITE_FILE } from './site.ts';

/**
 * Fills the build's content root under `cwd` for the mode `env` describes, and writes its
 * documents. Returns the root's paths, sorted (a private build's preview.json last). Whatever an
 * earlier build left is removed first. A private build needs `permission` to deny the network.
 */
export function buildContent(
  env: Record<string, string | undefined>,
  cwd: string,
  permission: Permission | undefined = process.permission,
): string[] {
  const mode = buildMode(env);
  if (mode === 'private') requireNetworkDenied(permission);
  const source = sourceRootName(env);
  const target = join(cwd, PREPARED_ROOT);
  const documents = join(cwd, DOCUMENTS_ROOT);
  rmSync(target, { recursive: true, force: true });
  rmSync(documents, { recursive: true, force: true });
  try {
    const tree = fileURLToPath(contentRoot(env, cwd));
    const paths = prepare({ mode, tree, mock: join(cwd, MOCK_TREE), target });
    if (!paths.includes(SITE_FILE)) throw missingSite(`${source}/${SITE_FILE}`);
    writeDocuments(target, paths, documents, env);
    return paths;
  } catch (error) {
    if (error instanceof PreparationError || error instanceof ProjectionError) {
      throw new Error(`${source}/${error.message}`);
    }
    throw error;
  }
}

/**
 * Projects the prepared root `target` and writes its documents under `documents`, unless one of
 * them names a redacted organisation. Returns them. Publication prepares its candidate with this
 * too (scripts/publish/candidate.ts), so both refuse the same content.
 */
export function writeDocuments(
  target: string,
  paths: readonly string[],
  documents: string,
  env: Record<string, string | undefined>,
): ProjectedDocument[] {
  const projected = paths
    .filter((path) => path !== PREVIEW_FILE)
    .map((path) => {
      const bytes = readFileSync(join(target, path));
      return { path, source: bytes, document: projectSource(path, bytes) };
    });
  checkPublishedNames(projected, env);
  for (const { document } of projected) {
    mkdirSync(dirname(join(documents, document.path)), { recursive: true });
    writeFileSync(join(documents, document.path), document.bytes);
  }
  return projected.map(({ document }) => document);
}
