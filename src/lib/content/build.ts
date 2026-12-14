// The content step every build runs before Astro (whitepaper §4.3, §4.6.1, R-PUB-05, R-CNT-10,
// ADR-0109). Preparation (prepare.ts) fills the build's one content root for its mode: the
// content folder CONTENT_ROOT names in production, which never opens its drafts/, and the mock
// tree in preview. The projection (§4.4.5) then turns each file into its document, so a build
// stops on any source the projection refuses. Astro reads the content root; the documents are
// written beside it for the steps that follow the projection (§4.3).
//
// Errors name the file in the folder it came from, as the owner knows it.

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ProjectionError, projectSource } from '../snapshot/project.ts';
import {
  contentRoot,
  DOCUMENTS_ROOT,
  isProduction,
  MOCK_TREE,
  PREPARED_ROOT,
  sourceRootName,
} from './collections.ts';
import { PreparationError, prepare } from './prepare.ts';
import { missingSite, SITE_FILE } from './site.ts';

/**
 * Fills the build's content root under `cwd` for the mode `env` describes, and writes its
 * documents. Returns the root's paths, sorted. Whatever an earlier build left is removed first.
 */
export function buildContent(env: Record<string, string | undefined>, cwd: string): string[] {
  const mode = isProduction(env) ? 'production' : 'preview';
  const source = sourceRootName(env);
  const target = join(cwd, PREPARED_ROOT);
  const documents = join(cwd, DOCUMENTS_ROOT);
  rmSync(target, { recursive: true, force: true });
  rmSync(documents, { recursive: true, force: true });
  try {
    const tree = fileURLToPath(contentRoot(env, cwd));
    const paths = prepare({ mode, tree, mock: join(cwd, MOCK_TREE), target });
    if (!paths.includes(SITE_FILE)) throw missingSite(`${source}/${SITE_FILE}`);
    for (const path of paths) {
      const document = projectSource(path, readFileSync(join(target, path)));
      mkdirSync(dirname(join(documents, document.path)), { recursive: true });
      writeFileSync(join(documents, document.path), document.bytes);
    }
    return paths;
  } catch (error) {
    if (error instanceof PreparationError || error instanceof ProjectionError) {
      throw new Error(`${source}/${error.message}`);
    }
    throw error;
  }
}
