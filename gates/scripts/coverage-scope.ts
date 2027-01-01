// The files G-COV measures. Owner-controlled (whitepaper §2.4, §6.1; ADR-0006).
//
// "Whole repo" (§6.1) is every script file under src/, scripts/, gates/scripts/, signer/ and
// ops/ledger-repo/, except type declarations, generated files and the tests the last two folders
// hold themselves (docs/plan.md, Assumptions; ADR-0151). Fixed in S0.3a, because coverage
// excludes may never widen (§2.4). gates/vitest.config.ts builds Vitest's include and exclude
// from these lists, and G-COV checks that every file in scope has coverage data.

/**
 * The signer and the ledger repository's code (D-24). Each keeps its tests inside the folder, in
 * tests/ or named *.test.*, and meets coverage.repo.* on its own as well (ADR-0151).
 */
export const OWN_FOLDERS = ['signer/', 'ops/ledger-repo/'];

export const COVERAGE_DIRS = ['src', 'scripts', 'gates/scripts', 'signer', 'ops/ledger-repo'];

const EXTENSIONS = ['ts', 'tsx', 'mts', 'cts', 'js', 'jsx', 'mjs', 'cjs'];
const DECLARATION = /\.d\.[mc]?ts$/;
const GENERATED = 'src/generated/';
const TEST_NAME = /\.test\.[cm]?[jt]sx?$/;

/** Vitest's coverage.include. */
export const COVERAGE_INCLUDE = COVERAGE_DIRS.map((dir) => `${dir}/**/*.{${EXTENSIONS.join(',')}}`);

/** Whether a file is one of the tests signer/ and ops/ledger-repo/ hold, or a helper of theirs. */
export function isOwnTest(file: string): boolean {
  const folder = OWN_FOLDERS.find((own) => file.startsWith(own));
  return folder !== undefined && (file.startsWith(`${folder}tests/`) || TEST_NAME.test(file));
}

/** Vitest's coverage.exclude. */
export const COVERAGE_EXCLUDE = [
  '**/*.d.ts',
  '**/*.d.mts',
  '**/*.d.cts',
  `${GENERATED}**`,
  ...OWN_FOLDERS.flatMap((own) => [`${own}tests/**`, `${own}**/*.test.{${EXTENSIONS.join(',')}}`]),
];

/** The library: src/lib/**, held to the higher coverage limits. */
export const LIB_PREFIX = 'src/lib/';

/** Whether a repo-relative path (forward slashes) is in G-COV's scope. */
export function inCoverageScope(file: string): boolean {
  if (!COVERAGE_DIRS.some((dir) => file.startsWith(`${dir}/`))) return false;
  if (file.startsWith(GENERATED) || DECLARATION.test(file) || isOwnTest(file)) return false;
  const dot = file.lastIndexOf('.');
  return dot > file.lastIndexOf('/') && EXTENSIONS.includes(file.slice(dot + 1));
}
