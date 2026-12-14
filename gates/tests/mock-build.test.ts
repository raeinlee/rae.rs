import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mockOnlyBuild } from '../scripts/mock-build.ts';
import { type Files, gitRepo } from './git-repo.ts';

const SOURCE: Files = {
  'src/content/site.yml': 'owner: copy\n',
  'src/content/posts/real.md': 'real\n',
  'src/content/_mock/site.yml': 'mock: true\n',
  'src/content/_mock/posts/a.md': 'mock post\n',
};

describe('mockOnlyBuild', () => {
  it('makes a plain preview build of a clean copy, which reads only the mock tree (ADR-0109)', () => {
    const root = gitRepo(SOURCE);
    const seen: { dir: string; env: NodeJS.ProcessEnv }[] = [];
    const dir = mockOnlyBuild(root, (at, _timeout, env) => {
      seen.push({ dir: at, env });
      mkdirSync(join(at, 'dist'));
      writeFileSync(join(at, 'dist', 'index.html'), '');
      return null;
    });
    expect(seen).toEqual([{ dir, env: { SITE_ENV: 'preview' } }]);
    expect(readFileSync(join(dir, 'src/content/_mock/posts/a.md'), 'utf8')).toBe('mock post\n');
    expect(readdirSync(dir).sort()).toEqual(['dist', 'src']);
    expect(dir).not.toBe(root);
  });

  it('throws what went wrong, and removes the copy, when the build fails', () => {
    const root = gitRepo(SOURCE);
    let at = '';
    expect(() =>
      mockOnlyBuild(root, (dir) => {
        at = dir;
        return 'failed (exit code 1)';
      }),
    ).toThrow('The mock-only build failed (exit code 1)');
    expect(existsSync(at)).toBe(false);
  });
});
