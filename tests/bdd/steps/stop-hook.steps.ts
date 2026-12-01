// Steps for features/harness/stop-hook.feature and locked-renames.feature (whitepaper §6.7). Each scenario copies the
// repository to a temporary folder, makes it a git repository with master and a branch, makes the
// change the scenario names, and runs that copy's .claude/hooks/stop-gate.sh there, the way
// Claude Code runs it before a turn ends. The real working tree is never touched.

import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { expect } from '@playwright/test';
import { cleanCopy, removeCopies } from '../../../gates/scripts/repro.ts';
import { After, Given, Then, test, When } from './fixtures.ts';

/** The hook runs fix, lint, typecheck and the fast tests: give it time on a busy machine. */
const HOOK_TIMEOUT_MS = 240_000;

/** A file the owner has locked: it is on master and owner-controlled (§2.4). */
const LOCKED_FILE = 'CLAUDE.md';

/** The new source file each scenario adds. */
const PROBE = 'src/lib/harness-probe.ts';

/** Settings that could switch the hook's checks off or point it elsewhere. */
const HARNESS_ENV = ['CLAUDE_HARNESS_UNLOCK', 'HARNESS_BASE_BRANCH', 'CLAUDE_PROJECT_DIR'];

let copy = '';
let hook: { status: number | null; stderr: string } = { status: null, stderr: '' };

function git(args: string[]): void {
  const identity = ['-c', 'user.name=Harness test', '-c', 'user.email=harness@example.invalid'];
  execFileSync('git', [...identity, '-c', 'commit.gpgsign=false', ...args], {
    cwd: copy,
    stdio: 'ignore',
  });
}

/** Runs the copy's Stop hook with the input Claude Code gives it. `path` goes first on PATH. */
function runHook(path?: string) {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const name of HARNESS_ENV) delete env[name];
  if (path !== undefined) env.PATH = `${path}${delimiter}${env.PATH ?? ''}`;
  const out = spawnSync('bash', [join(copy, '.claude/hooks/stop-gate.sh')], {
    cwd: copy,
    env,
    input: JSON.stringify({ hook_event_name: 'Stop', stop_hook_active: false, cwd: copy }),
    encoding: 'utf8',
    timeout: HOOK_TIMEOUT_MS,
  });
  return { status: out.status, stderr: out.stderr };
}

After({ tags: '@harness' }, () => {
  if (copy !== '') removeCopies([copy]);
  copy = '';
});

Given('a temporary copy of the repository, on a branch off master', () => {
  test.setTimeout(HOOK_TIMEOUT_MS * 2);
  copy = cleanCopy(process.cwd(), 'g-harness');
  git(['init', '-q', '-b', 'master']);
  git(['add', '-A']);
  git(['commit', '-q', '--no-verify', '-m', 'master']);
  git(['checkout', '-q', '-b', 'agent/work']);
});

Given('a new source file with a type error', () => {
  writeFileSync(join(copy, PROBE), "export const answer: number = 'forty-two';\n");
});

Given('a new source file with a lint warning that the safe fixes cannot remove', () => {
  // An unused variable is a warning, and renaming it is an unsafe fix, which `fix` doesn't apply.
  writeFileSync(
    join(copy, PROBE),
    'export function answer() {\n  const unused = 1;\n  return 42;\n}\n',
  );
});

Given('a change on the branch to a file the owner has locked on master', () => {
  appendFileSync(join(copy, LOCKED_FILE), '\nA line an agent added.\n');
  git(['commit', '-q', '--no-verify', '-am', 'agent change']);
});

/** `git mv`, after making sure the file really is on master, so the scenario tests a locked file. */
function renameLocked(locked: string, renamed: string): void {
  execFileSync('git', ['cat-file', '-e', `master:${locked}`], { cwd: copy, stdio: 'ignore' });
  git(['mv', locked, renamed]);
}

Given(
  'the branch renames the locked file {string} to {string}, committed',
  ({ $testInfo: _info }, locked: string, renamed: string) => {
    renameLocked(locked, renamed);
    git(['commit', '-q', '--no-verify', '-m', 'agent rename']);
  },
);

Given(
  'the branch renames the locked file {string} to {string}, staged but not committed',
  ({ $testInfo: _info }, locked: string, renamed: string) => {
    renameLocked(locked, renamed);
  },
);

Given('a new source file with no problems', () => {
  writeFileSync(join(copy, PROBE), 'export const answer = 42;\n');
});

Given('the hook has already let a turn end on this tree', () => {
  const first = runHook();
  expect(first.stderr).toBe('');
  expect(first.status).toBe(0);
});

When('the agent tries to end its turn', () => {
  hook = runHook();
});

When('the agent tries to end its turn again, with every check made to fail', () => {
  // pnpm and npm, the only ways the hook runs a check, now fail whatever they are asked to do.
  const broken = mkdtempSync(join(tmpdir(), 'g-harness-bin-'));
  for (const tool of ['pnpm', 'npm']) {
    writeFileSync(join(broken, tool), '#!/bin/sh\necho "a check ran" >&2\nexit 1\n');
    chmodSync(join(broken, tool), 0o755);
  }
  try {
    hook = runHook(broken);
  } finally {
    removeCopies([broken]);
  }
});

Then('the turn does not end', () => {
  // Exit code 2 tells Claude Code to keep the agent working, with stderr as its next instruction.
  expect(hook.status).toBe(2);
});

Then('the turn ends', () => {
  expect(hook.stderr).toBe('');
  expect(hook.status).toBe(0);
});

Then('the hook says the type check failed', () => {
  expect(hook.stderr).toContain('run typecheck` (type check) failed');
  expect(hook.stderr).toContain(PROBE);
});

Then('the hook says the lint check failed', () => {
  expect(hook.stderr).toContain('run lint` (lint and format check) failed');
  expect(hook.stderr).toContain('noUnusedVariables');
});

Then('the hook names the locked file {string}', ({ $testInfo: _info }, locked: string) => {
  expect(hook.stderr).toContain('locked on master');
  expect(hook.stderr).toContain(`  - ${locked}`);
});

Then('the hook names the locked file', () => {
  expect(hook.stderr).toContain('locked on master');
  expect(hook.stderr).toContain(`  - ${LOCKED_FILE}`);
});
