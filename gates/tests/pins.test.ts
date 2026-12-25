import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkBiome, checkTypeScript } from '../scripts/pins.ts';

type Files = Record<string, string>;

/** A throwaway git repository. Files under `untracked` are written but never added. */
function repo(files: Files, untracked: Files = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'pins-'));
  const write = (all: Files) => {
    for (const [path, content] of Object.entries(all)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), content);
    }
  };
  write(files);
  execFileSync('git', ['init', '-q'], { cwd: root });
  execFileSync('git', ['add', '-A', '-f'], { cwd: root });
  write(untracked);
  return root;
}

const json = (value: unknown) => JSON.stringify(value);

describe('checkTypeScript', () => {
  const pinned = json({ compilerOptions: { strict: true, noUncheckedIndexedAccess: true } });
  const project = (tsconfig: unknown, extra: Files = {}, untracked: Files = {}) =>
    repo(
      {
        'gates/tsconfig.strict.json': pinned,
        'tsconfig.json': json(tsconfig),
        'src/lib/a.ts': 'export const a = 1;\n',
        'src/pages/index.astro': '<main></main>\n',
        ...extra,
      },
      untracked,
    );
  const extending = { extends: './gates/tsconfig.strict.json', include: ['**/*'] };

  it('passes when tsconfig.json keeps every pinned option and checks every source file', () => {
    expect(checkTypeScript(project(extending))).toEqual([]);
  });

  it('fails when tsconfig.json switches a pinned option off', () => {
    const root = project({ ...extending, compilerOptions: { noUncheckedIndexedAccess: false } });
    const problems = checkTypeScript(root);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('noUncheckedIndexedAccess');
  });

  it('fails when tsconfig.json leaves out a pinned option', () => {
    const root = project({ include: ['**/*'], compilerOptions: { strict: true } });
    const problems = checkTypeScript(root);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('noUncheckedIndexedAccess');
  });

  it('accepts the pinned options set directly instead of through extends', () => {
    const options = { strict: true, noUncheckedIndexedAccess: true };
    expect(checkTypeScript(project({ include: ['**/*'], compilerOptions: options }))).toEqual([]);
  });

  it('fails when a TypeScript file is left out of the type check', () => {
    const problems = checkTypeScript(project({ ...extending, exclude: ['src/lib'] }));
    expect(problems).toEqual([expect.stringContaining('src/lib/a.ts')]);
  });

  it('fails when an Astro file is left out of the type check', () => {
    const problems = checkTypeScript(project({ ...extending, exclude: ['src/pages'] }));
    expect(problems).toEqual([expect.stringContaining('src/pages/index.astro')]);
  });

  it('includes new files that are not committed yet', () => {
    const root = project({ ...extending, exclude: ['scratch'] }, {}, { 'scratch/b.ts': '' });
    expect(checkTypeScript(root)).toEqual([expect.stringContaining('scratch/b.ts')]);
  });

  it('ignores files that git ignores', () => {
    const root = project(
      { ...extending, exclude: ['dist'] },
      { '.gitignore': 'dist/\n' },
      { 'dist/built.ts': '' },
    );
    expect(checkTypeScript(root)).toEqual([]);
  });

  it('reports a tsconfig.json that TypeScript cannot read', () => {
    const root = project({ extends: './missing.json', include: ['**/*'] });
    expect(checkTypeScript(root).join('\n')).toContain('tsconfig.json');
  });

  it('reports a missing tsconfig.json', () => {
    const root = repo({ 'gates/tsconfig.strict.json': pinned, 'src/lib/a.ts': '' });
    expect(checkTypeScript(root)).toEqual([expect.stringMatching(/^tsconfig\.json: /)]);
  });

  it('refuses a pinned configuration that holds no compiler options', () => {
    const root = project(extending, { 'gates/tsconfig.strict.json': '{}' });
    expect(() => checkTypeScript(root)).toThrow(
      'gates/tsconfig.strict.json must hold a compilerOptions object',
    );
  });
});

describe('checkBiome', () => {
  const thin = { $schema: './x.json', extends: ['./gates/biome.base.json'] };
  const project = (biome: unknown, extra: Files = {}, untracked: Files = {}) =>
    repo(
      { 'gates/biome.base.json': '{}', 'biome.json': json(biome), 'src/a.ts': '', ...extra },
      untracked,
    );

  it('passes when biome.json only extends the pinned configuration', () => {
    expect(checkBiome(project(thin))).toEqual([]);
  });

  it('fails when biome.json sets anything besides $schema and extends', () => {
    const root = project({ ...thin, linter: { rules: { suspicious: { noSkippedTests: 'off' } } } });
    expect(checkBiome(root)).toEqual([expect.stringContaining('linter')]);
  });

  it('fails when biome.json extends anything besides the pinned configuration', () => {
    const root = project({ extends: ['./gates/biome.base.json', './weaker.json'] });
    expect(checkBiome(root)).toEqual([expect.stringContaining('gates/biome.base.json')]);
  });

  it('fails when biome.json does not extend the pinned configuration', () => {
    expect(checkBiome(project({ $schema: './x.json' }))).toHaveLength(1);
  });

  it('fails when biome.json is missing or is not plain JSON', () => {
    const root = repo({ 'gates/biome.base.json': '{}', 'biome.json': '{ // comment\n}' });
    expect(checkBiome(root)).toEqual([expect.stringContaining('biome.json')]);
    expect(checkBiome(repo({ 'gates/biome.base.json': '{}' }))).toHaveLength(1);
  });

  it('fails when another Biome configuration exists anywhere in the repository', () => {
    const root = project(thin, { 'biome.jsonc': '{}' }, { 'src/lib/biome.json': '{}' });
    const problems = checkBiome(root);
    expect(problems).toHaveLength(2);
    expect(problems.join('\n')).toContain('src/lib/biome.json');
    expect(problems.join('\n')).toContain('biome.jsonc');
  });

  it('fails when a committed file matches .gitignore, because Biome would skip it', () => {
    const root = project(thin, { '.gitignore': 'src/hidden.ts\n', 'src/hidden.ts': '' });
    expect(checkBiome(root)).toEqual([expect.stringContaining('src/hidden.ts')]);
  });
});

describe('the command line', () => {
  const cli = (args: string[]) =>
    spawnSync(process.execPath, ['gates/scripts/pins.ts', ...args], { encoding: 'utf8' });

  it('passes on this repository', () => {
    for (const target of ['typescript', 'biome']) {
      const { status, stdout, stderr } = cli([target]);
      expect(stderr).toBe('');
      expect(status).toBe(0);
      expect(stdout).toContain(target);
    }
  });

  it('exits with 2 when the target is missing or unknown', () => {
    expect(cli([]).status).toBe(2);
    expect(cli(['eslint']).status).toBe(2);
  });
});
