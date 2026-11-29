// The files G-COV measures. Owner-controlled (whitepaper §2.4, §6.1; ADR-0006).
//
// "Whole repo" (§6.1) is every script file under src/, scripts/ and gates/scripts/, except type
// declarations and generated files (docs/plan.md, Assumptions). Fixed in S0.3a, because coverage
// excludes may never widen (§2.4). gates/vitest.config.ts builds Vitest's include and exclude
// from these lists, and G-COV checks that every file in scope has coverage data.

export const COVERAGE_DIRS = ['src', 'scripts', 'gates/scripts'];

const EXTENSIONS = ['ts', 'tsx', 'mts', 'cts', 'js', 'jsx', 'mjs', 'cjs'];
const DECLARATION = /\.d\.[mc]?ts$/;
const GENERATED = 'src/generated/';

/** Vitest's coverage.include. */
export const COVERAGE_INCLUDE = COVERAGE_DIRS.map((dir) => `${dir}/**/*.{${EXTENSIONS.join(',')}}`);

/** Vitest's coverage.exclude. */
export const COVERAGE_EXCLUDE = ['**/*.d.ts', '**/*.d.mts', '**/*.d.cts', `${GENERATED}**`];

/** The library: src/lib/**, held to the higher coverage limits. */
export const LIB_PREFIX = 'src/lib/';

/** Whether a repo-relative path (forward slashes) is in G-COV's scope. */
export function inCoverageScope(file: string): boolean {
  if (!COVERAGE_DIRS.some((dir) => file.startsWith(`${dir}/`))) return false;
  if (file.startsWith(GENERATED) || DECLARATION.test(file)) return false;
  const dot = file.lastIndexOf('.');
  return dot > file.lastIndexOf('/') && EXTENSIONS.includes(file.slice(dot + 1));
}
