// The drafts of a private build (R-PUB-04, §4.6.1, ADR-0113). Preparation lists them in the
// prepared root's preview.json, with the items marked mock; pages mark each draft with site.yml's
// words. Only a private build reads preview.json: every other build refuses it.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildMode, type Collection, EXTENSIONS, preparedRoot } from './collections.ts';
import { type Mode, PREVIEW_FILE } from './prepare.ts';

/** preview.json was missing, malformed, or found outside a private build. */
export class PreviewListError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PreviewListError';
  }
}

/** preview.json: the drafts' and the mock items' source paths. */
export interface PreviewList {
  drafts: string[];
  mock: string[];
}

const isPaths = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

/** The prepared root's preview.json. Empty outside private mode, where the file is refused. */
export function readPreviewList(mode: Mode, root: string): PreviewList {
  const file = join(root, PREVIEW_FILE);
  if (mode !== 'private') {
    if (existsSync(file)) {
      throw new PreviewListError(
        `${PREVIEW_FILE} is refused: only a private build reads it (R-PUB-04), not a ${mode} build`,
      );
    }
    return { drafts: [], mock: [] };
  }
  if (!existsSync(file)) {
    throw new PreviewListError(
      `${PREVIEW_FILE} is missing: a private build lists its drafts there`,
    );
  }
  let list: Partial<PreviewList> | null = null;
  try {
    list = JSON.parse(readFileSync(file).toString());
  } catch {
    // Reported below with every other malformed file.
  }
  if (!(list && isPaths(list.drafts) && isPaths(list.mock))) {
    throw new PreviewListError(`${PREVIEW_FILE} must hold {"drafts":[paths],"mock":[paths]}`);
  }
  return { drafts: list.drafts, mock: list.mock };
}

/** What the pages ask about drafts. */
export interface Drafts {
  /** Whether site.yml itself is a draft. */
  site: boolean;
  /** Whether a collection's entry is a draft. */
  has(collection: Collection, id: string): boolean;
}

/** The drafts of the build `env` describes, run from `cwd`: none outside a private build. */
export function loadDrafts(
  env: Record<string, string | undefined> = process.env,
  cwd: string = process.cwd(),
): Drafts {
  const list = readPreviewList(buildMode(env), fileURLToPath(preparedRoot(cwd)));
  const drafts = new Set(list.drafts);
  return {
    site: drafts.has('site.yml'),
    has: (collection, id) => drafts.has(`${collection}/${id}.${EXTENSIONS[collection][0]}`),
  };
}
