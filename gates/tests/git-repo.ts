// Test helper for gate tests: a throwaway git repository.

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

/** Repo-relative path to file content. */
export type Files = Record<string, string | Uint8Array>;

function write(root: string, files: Files): void {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
}

/**
 * A new git repository in a temporary directory. `files` are added to the index, even ones that
 * match .gitignore (as `git add -f` would). `untracked` files are written but never added.
 */
export function gitRepo(files: Files, untracked: Files = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'gate-'));
  write(root, files);
  execFileSync('git', ['init', '-q'], { cwd: root });
  execFileSync('git', ['add', '-A', '-f'], { cwd: root });
  write(root, untracked);
  return root;
}
