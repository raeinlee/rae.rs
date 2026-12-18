// Building the site in a scenario (design rule 5 in docs/plan.md). Each build happens in a clean
// copy of the repository in a temporary folder. A scenario that needs content of its own writes it
// into a content folder inside the copy and points the build at it with CONTENT_ROOT, so the
// repository's content is never touched. Only a production build reads that folder; a preview
// build reads the mock tree whatever CONTENT_ROOT says (§4.6.1, ADR-0109). The collections,
// drafts and mock-content steps share this state.

import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { expect } from '@playwright/test';
import { cleanCopy, removeCopies } from '../../../gates/scripts/repro.ts';
import { CONTENT_ROOT_VARIABLE, SITE_ENV_VARIABLE } from '../../../src/lib/content/collections.ts';
import { After, test } from './fixtures.ts';

/** A build in a fresh copy can take a while on a busy machine. */
const BUILD_TIMEOUT_MS = 120_000;
/** The content folder scenarios write, relative to the copy. */
export const SCENARIO_CONTENT = 'scenario-content';
/** Fictional content that is not mock-marked, for production builds (R-CNT-10). */
export const SAMPLE_SITE = 'tests/fixtures/sample-site';

export interface Build {
  status: number | null;
  output: string;
}

interface State {
  copy: string | undefined;
  contentRoot: string | undefined;
  /** The file a scenario wrote, relative to the copy, which an error should name. */
  writtenFile: string;
  build: Build | undefined;
  /** Folders a scenario made unreadable, given back their mode before the copy is removed. */
  locked: string[];
}

export const state: State = {
  copy: undefined,
  contentRoot: undefined,
  writtenFile: '',
  build: undefined,
  locked: [],
};

After(() => {
  for (const dir of state.locked) chmodSync(dir, 0o755);
  state.locked = [];
  if (state.copy) removeCopies([state.copy]);
  state.copy = undefined;
  state.contentRoot = undefined;
  state.writtenFile = '';
  state.build = undefined;
});

export function copyDir(): string {
  state.copy ??= cleanCopy(process.cwd(), 'site-build');
  return state.copy;
}

/** Copies the sample site into the scenario's content folder and builds from it. */
export function useSampleSite(): string {
  const dir = join(copyDir(), SCENARIO_CONTENT);
  cpSync(join(copyDir(), SAMPLE_SITE), dir, { recursive: true });
  state.contentRoot = SCENARIO_CONTENT;
  return dir;
}

/** Takes every permission away from a folder, so nothing can list it or read a file in it. */
export function lockFolder(dir: string): void {
  chmodSync(dir, 0o000);
  state.locked.push(dir);
}

/** Writes one entry into the scenario's content folder. */
export function writeEntry(collection: string, name: string, text: string): void {
  const dir = join(copyDir(), SCENARIO_CONTENT, collection);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name), text);
  state.contentRoot = SCENARIO_CONTENT;
  state.writtenFile = `${SCENARIO_CONTENT}/${collection}/${name}`;
}

export const frontmatter = (fields: string[]) =>
  `---\n${fields.join('\n')}\n---\n\nScenario body.\n`;

/** Runs `pnpm build` in the copy, as a production build or not, with any `extra` variables. */
export function runBuild(production: boolean, extra: Record<string, string> = {}): void {
  test.setTimeout(BUILD_TIMEOUT_MS + 30_000);
  const env = { ...process.env };
  delete env[CONTENT_ROOT_VARIABLE];
  delete env[SITE_ENV_VARIABLE];
  if (state.contentRoot !== undefined) env[CONTENT_ROOT_VARIABLE] = state.contentRoot;
  if (production) env[SITE_ENV_VARIABLE] = 'production';
  Object.assign(env, extra);
  const out = spawnSync('pnpm', ['build'], {
    cwd: copyDir(),
    env,
    encoding: 'utf8',
    timeout: BUILD_TIMEOUT_MS,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  // Without colour codes, which would split the words the error names.
  state.build = {
    status: out.status,
    output: stripVTControlCharacters(`${out.stdout}${out.stderr}`),
  };
}

export function finishedBuild(): Build {
  if (!state.build) throw new Error('The site was not built.');
  expect(state.build.status, `The build did not finish:\n${state.build.output}`).not.toBeNull();
  return state.build;
}
