// Steps for features/harness/stop-hook.feature, locked-renames.feature and pre-commit-hook.feature
// (whitepaper §6.7). Each scenario copies the repository to a temporary folder, makes it a git
// repository with master and a branch, and makes the change the scenario names. It then runs that
// copy's .claude/hooks/stop-gate.sh, the way Claude Code runs it before a turn ends, or commits in
// the copy with its pre-commit hook installed (lefthook.yml). The real working tree is never touched.

import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { cleanCopy, removeCopies } from '../../../gates/scripts/repro.ts';
import { After, Given, Then, test, When } from './fixtures.ts';

/** The pre-commit hook runs fix, lint, typecheck and the fast tests: give it time on a busy machine. */
const HOOK_TIMEOUT_MS = 240_000;

/** A file the owner has locked: it is on master and owner-controlled (§2.4). */
const LOCKED_FILE = 'CLAUDE.md';

/** The new source file each scenario adds. */
const PROBE = 'src/lib/harness-probe.ts';

/** Settings that could switch the hooks' checks off or point them elsewhere. */
const HARNESS_ENV = [
  'CLAUDE_HARNESS_UNLOCK',
  'HARNESS_BASE_BRANCH',
  'CLAUDE_PROJECT_DIR',
  'LEFTHOOK',
  'LEFTHOOK_CONFIG',
  'LEFTHOOK_EXCLUDE',
  'LEFTHOOK_SKIP',
];

let copy = '';
let hook: { status: number | null; stderr: string } = { status: null, stderr: '' };
let commit: { status: number | null; output: string } = { status: null, output: '' };

const GIT_IDENTITY = [
  '-c',
  'user.name=Harness test',
  '-c',
  'user.email=harness@example.invalid',
  '-c',
  'commit.gpgsign=false',
];

function git(args: string[]): void {
  execFileSync('git', [...GIT_IDENTITY, ...args], { cwd: copy, stdio: 'ignore' });
}

/** The environment the hooks run in, without anything that could switch their checks off. */
function hookEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, NO_COLOR: '1' };
  for (const name of HARNESS_ENV) delete env[name];
  return env;
}

/** Runs the copy's Stop hook with the input Claude Code gives it. */
function runHook() {
  const out = spawnSync('bash', [join(copy, '.claude/hooks/stop-gate.sh')], {
    cwd: copy,
    env: hookEnv(),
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

Given('a new source file with a formatting problem that the safe fixes remove', () => {
  writeFileSync(join(copy, PROBE), 'export const answer   =   42\n');
});

Given('the pre-commit hook is installed', () => {
  // What `pnpm install` does through the "prepare" script.
  execFileSync('pnpm', ['exec', 'lefthook', 'install'], {
    cwd: copy,
    env: hookEnv(),
    stdio: 'ignore',
  });
});

When('the agent tries to end its turn', () => {
  hook = runHook();
});

When('the agent commits the new file', () => {
  git(['add', PROBE]);
  const out = spawnSync('git', [...GIT_IDENTITY, 'commit', '-m', 'agent change'], {
    cwd: copy,
    env: hookEnv(),
    encoding: 'utf8',
    timeout: HOOK_TIMEOUT_MS,
  });
  commit = { status: out.status, output: `${out.stdout}${out.stderr}` };
});

Then('the turn does not end', () => {
  // Exit code 2 tells Claude Code to keep the agent working, with stderr as its next instruction.
  expect(hook.status).toBe(2);
});

Then('the turn ends', () => {
  expect(hook.stderr).toBe('');
  expect(hook.status).toBe(0);
});

Then('the commit is rejected', () => {
  expect(commit.status).not.toBe(0);
  // Nothing was committed: the branch is still where master left it.
  execFileSync('git', ['diff', '--quiet', 'master', 'HEAD'], { cwd: copy, stdio: 'ignore' });
});

Then('the commit is made', () => {
  expect(commit.output).not.toContain('failed');
  expect(commit.status).toBe(0);
});

Then('the hook says the type check failed', () => {
  expect(commit.output).toContain('typecheck');
  expect(commit.output).toContain("Type 'string' is not assignable to type 'number'");
  expect(commit.output).toContain('harness-probe.ts');
});

Then('the hook says the lint check failed', () => {
  expect(commit.output).toContain('noUnusedVariables');
});

Then('the committed file is the fixed one', () => {
  const committed = execFileSync('git', ['show', `HEAD:${PROBE}`], { cwd: copy, encoding: 'utf8' });
  expect(committed).toBe(readFileSync(join(copy, PROBE), 'utf8'));
  expect(committed).toBe('export const answer = 42;\n');
  // Nothing the fix wrote was left unstaged.
  execFileSync('git', ['diff', '--quiet', '--', PROBE], { cwd: copy, stdio: 'ignore' });
});

Then('the hook names the locked file {string}', ({ $testInfo: _info }, locked: string) => {
  expect(hook.stderr).toContain('locked on master');
  expect(hook.stderr).toContain(`  - ${locked}`);
});

Then('the hook names the locked file', () => {
  expect(hook.stderr).toContain('locked on master');
  expect(hook.stderr).toContain(`  - ${LOCKED_FILE}`);
});
