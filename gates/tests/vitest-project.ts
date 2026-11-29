// Test helper for the Vitest gates: a throwaway git repository that runs the real gate settings.

import { copyFileSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { type Files, gitRepo } from './git-repo.ts';

export const ROOT = join(import.meta.dirname, '..', '..');

/** The gate settings a project needs to run Vitest the way the gates do. */
const SETTINGS = [
  'gates/vitest.config.ts',
  'gates/vitest/property-setup.ts',
  'gates/vitest/project-reporter.ts',
  'gates/scripts/thresholds.ts',
  'gates/scripts/coverage-scope.ts',
  'gates/thresholds.json',
];

/**
 * A git repository with `files`, a copy of the real Vitest gate settings, and a link to this
 * repository's node_modules, so the real gate scripts can run Vitest in it. `limits` changes
 * limit values in the project's copy of gates/thresholds.json.
 */
export function vitestProject(files: Files, limits: Record<string, number> = {}): string {
  const root = gitRepo({ 'package.json': '{ "type": "module" }\n', ...files });
  for (const file of SETTINGS) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    copyFileSync(join(ROOT, file), join(root, file));
  }
  const thresholds = JSON.parse(readFileSync(join(root, 'gates', 'thresholds.json'), 'utf8'));
  for (const [id, value] of Object.entries(limits)) thresholds.limits[id].value = value;
  writeFileSync(join(root, 'gates', 'thresholds.json'), JSON.stringify(thresholds, null, 2));
  symlinkSync(join(ROOT, 'node_modules'), join(root, 'node_modules'), 'dir');
  return root;
}
