import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkTiers, tierOf } from '../scripts/tiers.ts';
import { type Files, gitRepo } from './git-repo.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const SCRIPT = join(ROOT, 'gates', 'scripts', 'tiers.ts');

const problemsOf = (files: Files) => checkTiers(gitRepo(files)).problems;

describe('tierOf', () => {
  it.each([
    ['src/components/Page.astro', 'light'],
    ['src/layouts/Base.astro', 'light'],
    ['src/islands/hero.ts', 'light'],
    ['src/styles/code.css', 'light'],
    ['src/pages/index.astro', 'light'],
    ['src/pages/verify/index.astro', 'strict'],
    ['src/pages/verifying.astro', 'light'],
    ['src/lib/chain/verify.ts', 'strict'],
    ['src/lib/ascii/grid.ts', 'strict'],
    ['src/content.config.ts', 'strict'],
    ['src/widgets/banner.ts', 'strict'],
    ['src/componentsX/a.ts', 'strict'],
    ['scripts/build.ts', 'strict'],
    ['signer/sign.ts', 'strict'],
  ])('%s is %s', (file, tier) => {
    expect(tierOf(file)).toBe(tier);
  });
});

describe('checkTiers', () => {
  const component = { 'src/components/Label.ts': 'export const label = 1;\n' };

  it('passes strict code that imports strict code, and light code that imports either', () => {
    expect(
      problemsOf({
        ...component,
        'src/lib/a.ts': "import { b } from './b.ts';\nexport const a = b;\n",
        'src/lib/b.ts': 'export const b = 1;\n',
        'src/components/Uses.astro':
          "---\nimport { a } from '../lib/a.ts';\nimport { label } from './Label.ts';\n---\n<p>{a}{label}</p>\n",
      }),
    ).toEqual([]);
  });

  it('fails strict code that imports light code, naming the file, the line and the target', () => {
    const problems = problemsOf({
      ...component,
      'src/lib/a.ts':
        "// one\nimport { label } from '../components/Label.ts';\nexport { label };\n",
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('src/lib/a.ts:2');
    expect(problems[0]).toContain('src/components/Label.ts');
  });

  it.each([
    ['a re-export', "export { label } from '../components/Label.ts';\n"],
    [
      'a type-only import',
      "import type { X } from '../components/Label.ts';\nexport type Y = X;\n",
    ],
    ['a side-effect import', "import '../styles/code.css';\n"],
    ['a dynamic import', "export const m = () => import('../islands/hero.ts');\n"],
    ['a require', "export const m = require('../layouts/Base.astro');\n"],
    [
      'a root-relative import',
      "import { label } from '/src/components/Label.ts';\nexport { label };\n",
    ],
  ])('catches %s', (_, code) => {
    expect(problemsOf({ ...component, 'src/lib/a.ts': code })).toHaveLength(1);
  });

  it('checks the frontmatter and scripts of a strict .astro page', () => {
    const problems = problemsOf({
      ...component,
      'src/pages/verify/index.astro':
        "---\nimport { label } from '../../components/Label.ts';\n---\n<p>{label}</p>\n<script>\nimport '../../islands/hero.ts';\n</script>\n",
    });
    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain('src/pages/verify/index.astro:2');
    expect(problems[1]).toContain('src/pages/verify/index.astro:6');
  });

  it('treats a folder the light tier does not name as strict', () => {
    expect(
      problemsOf({
        ...component,
        'src/widgets/banner.ts':
          "import { label } from '../components/Label.ts';\nexport { label };\n",
      }),
    ).toHaveLength(1);
  });

  it('passes an .astro file without frontmatter, and calls that name no module', () => {
    expect(
      problemsOf({
        ...component,
        'src/pages/verify/plain.astro': '<p>plain</p>\n',
        'src/lib/a.ts':
          "const name = '../components/Label.ts';\nexport const m = () => import(name);\nexport const n = String('../components/Label.ts');\n",
      }),
    ).toEqual([]);
  });

  it('leaves package imports and tests alone', () => {
    expect(
      problemsOf({
        ...component,
        'src/lib/a.ts': "import { sha256 } from '@noble/hashes/sha2.js';\nexport { sha256 };\n",
        'tests/unit/label.test.ts':
          "import { label } from '../../src/components/Label.ts';\nvoid label;\n",
      }),
    ).toEqual([]);
  });

  it('counts the strict files it read', () => {
    expect(checkTiers(gitRepo({ ...component, 'src/lib/a.ts': 'export {};\n' })).strictFiles).toBe(
      1,
    );
  });
});

describe('the tiers command', () => {
  it('exits 1 and names the import when strict code imports light code', () => {
    const root = gitRepo({
      'src/components/Label.ts': 'export const label = 1;\n',
      'src/lib/a.ts': "import { label } from '../components/Label.ts';\nexport { label };\n",
    });
    const run = spawnSync(process.execPath, [SCRIPT], { cwd: root, encoding: 'utf8' });
    expect(run.status).toBe(1);
    expect(run.stdout).toContain('src/lib/a.ts:1');
  });

  it('exits 0 on this repository, with and without $GATE_RESULT, and writes no result file', () => {
    const result = join(gitRepo({}), 'result.json');
    for (const env of [process.env, { ...process.env, GATE_RESULT: result }]) {
      const run = spawnSync(process.execPath, [SCRIPT], { cwd: ROOT, encoding: 'utf8', env });
      expect(run.stdout).toContain('PASS');
      expect(run.status).toBe(0);
    }
    expect(existsSync(result)).toBe(false);
  });
});
