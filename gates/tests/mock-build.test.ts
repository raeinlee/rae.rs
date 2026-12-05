import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MOCK_ONLY_ROOT, mockOnlyBuild } from '../scripts/mock-build.ts';
import { type Files, gitRepo } from './git-repo.ts';

const SOURCE: Files = {
  'src/content/site.yml': 'owner: copy\n',
  'src/content/posts/real.md': 'real\n',
  'src/content/_mock/site.yml': 'mock: true\n',
  'src/content/_mock/posts/a.md': 'mock post\n',
};

describe('mockOnlyBuild', () => {
  it('builds a clean copy whose content folder holds only the mock content, as a preview build', () => {
    const root = gitRepo(SOURCE);
    const seen: { dir: string; env: NodeJS.ProcessEnv }[] = [];
    const dir = mockOnlyBuild(root, (at, _timeout, env) => {
      seen.push({ dir: at, env });
      mkdirSync(join(at, 'dist'));
      writeFileSync(join(at, 'dist', 'index.html'), '');
      return null;
    });
    expect(seen).toEqual([{ dir, env: { CONTENT_ROOT: MOCK_ONLY_ROOT, SITE_ENV: 'preview' } }]);
    expect(readdirSync(join(dir, MOCK_ONLY_ROOT))).toEqual(['_mock']);
    expect(readFileSync(join(dir, MOCK_ONLY_ROOT, '_mock/posts/a.md'), 'utf8')).toBe('mock post\n');
    expect(existsSync(join(dir, 'src/content/site.yml'))).toBe(true);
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
