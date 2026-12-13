import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { boundaryGate, CONTENT_DIR, MOCK_DIR } from '../scripts/boundary.ts';
import { type Files, gitRepo } from './git-repo.ts';

const ROOT = join(import.meta.dirname, '..', '..');

const post = (fields: string[]) => `---\n${fields.join('\n')}\n---\n\nBody.\n`;
const MARKED = post(['title: "A mock title"', 'mock: true']);

/** A repository whose src/content/ holds only marked mock files, plus `extra`. */
function repo(extra: Files = {}, untracked: Files = {}): string {
  return gitRepo(
    {
      'README.md': 'not content\n',
      [`${MOCK_DIR}/site.yml`]: 'mock: true\nlang: en\n',
      [`${MOCK_DIR}/posts/a.md`]: MARKED,
      [`${MOCK_DIR}/work/b.mdx`]: MARKED,
      [`${MOCK_DIR}/log/c.yaml`]: 'mock: true\ntitle: Mock log entry\n',
      [`${MOCK_DIR}/drafts/posts/d.md`]: MARKED,
      ...extra,
    },
    untracked,
  );
}

function run(root: string) {
  const out: string[] = [];
  const resultFile = join(mkdtempSync(join(tmpdir(), 'g-boundary-')), 'result.json');
  const code = boundaryGate({ root, env: {}, resultFile, write: (t) => out.push(t) });
  return { code, out: out.join(''), result: JSON.parse(readFileSync(resultFile, 'utf8')) };
}

describe('boundaryGate', () => {
  it('passes a tree whose src/content/ holds only marked mock files', () => {
    const { code, out, result } = run(repo());
    expect(code).toBe(0);
    expect(out).toContain('boundary: PASS.');
    expect(result.value).toBe('5 files under src/content/, 5 mock content files checked');
    expect(result.problems).toEqual([]);
  });

  it('names its folders as §2.3 does', () => {
    expect(CONTENT_DIR).toBe('src/content');
    expect(MOCK_DIR).toBe('src/content/_mock');
  });

  it.each([
    ['a post outside _mock/, even marked mock', 'src/content/posts/a.md', MARKED],
    ['the real site copy', 'src/content/site.yml', 'lang: en\n'],
    ['a folder that only starts like _mock', 'src/content/_mockery/a.md', MARKED],
    ['a file that is not content', 'src/content/notes.txt', 'hello\n'],
    ['a real draft', 'src/content/drafts/posts/a.md', post(['title: "T"'])],
  ])('fails %s, naming the file', (_name, path, text) => {
    const { code, out, result } = run(repo({ [path]: text }));
    expect(code).toBe(1);
    expect(out).toContain('boundary: FAIL.');
    expect(result.problems).toEqual([
      `${path} is under ${CONTENT_DIR}/ but outside ${MOCK_DIR}/: the repository holds no real content (§2.3, ADR-0074).`,
    ]);
  });

  it.each([
    ['a post without the key', 'posts/x.md', post(['title: "T"'])],
    ['a post marked false', 'posts/x.md', post(['title: "T"', 'mock: false'])],
    ['a post marked with the string "true"', 'posts/x.md', post(['mock: "true"'])],
    ['a post without frontmatter', 'posts/x.md', 'mock: true\n'],
    ['an upper-case extension', 'posts/x.MD', post(['title: "T"'])],
    ['site copy without the key', 'site.yml', 'lang: en\n'],
    ['a YAML list', 'log/x.yml', '- mock: true\n'],
    ['an empty YAML file', 'log/x.yaml', ''],
    ['a mock draft without the key', 'drafts/posts/x.md', post(['title: "T"'])],
  ])('fails %s under _mock/', (_name, path, text) => {
    const file = `${MOCK_DIR}/${path}`;
    const { code, result } = run(repo({ [file]: text }));
    expect(code).toBe(1);
    expect(result.problems).toEqual([`${file} is not marked "mock: true" (§2.3, ADR-0074).`]);
  });

  it('fails a mock file that is not valid YAML', () => {
    const file = `${MOCK_DIR}/log/x.yml`;
    const { code, result } = run(repo({ [file]: 'mock: [true\n' }));
    expect(code).toBe(1);
    expect(result.problems).toEqual([`${file} is not valid YAML.`]);
  });

  it('leaves files under _mock/ that are not content alone', () => {
    const { code, result } = run(repo({ [`${MOCK_DIR}/images/a.png`]: 'not yaml: [' }));
    expect(code).toBe(0);
    expect(result.value).toBe('6 files under src/content/, 5 mock content files checked');
  });

  it('ignores paths that only look like src/content/', () => {
    const files = { 'src/contents/a.md': '', 'src/lib/content/a.ts': '', 'docs/content/a.md': '' };
    expect(run(repo(files)).code).toBe(0);
  });

  it('judges the tracked tree, not untracked files', () => {
    const { code } = run(repo({}, { 'src/content/site.yml': 'lang: en\n' }));
    expect(code).toBe(0);
  });

  it('fails a link under src/content/ without following it', () => {
    const root = repo();
    symlinkSync(join(tmpdir(), 'anywhere.md'), join(root, MOCK_DIR, 'posts', 'link.md'));
    spawnSync('git', ['add', '-A'], { cwd: root });
    const { code, result } = run(root);
    expect(code).toBe(1);
    expect(result.problems).toEqual([
      `${MOCK_DIR}/posts/link.md is not a regular file. Content files must be regular files (ADR-0103).`,
    ]);
  });

  it('fails a tracked file that is missing from the working tree', () => {
    const root = repo();
    rmSync(join(root, MOCK_DIR, 'posts', 'a.md'));
    const { code, result } = run(root);
    expect(code).toBe(1);
    expect(result.problems).toEqual([
      `${MOCK_DIR}/posts/a.md is not a regular file. Content files must be regular files (ADR-0103).`,
    ]);
  });

  it('fails when git cannot list the tree', () => {
    const root = mkdtempSync(join(tmpdir(), 'not-a-repo-'));
    const { code, result } = run(root);
    expect(code).toBe(1);
    expect(result.value).toBe('no files checked');
    expect(result.problems).toEqual([`cannot list the files git tracks under ${CONTENT_DIR}/.`]);
  });

  it('writes no result file when none is given', () => {
    const out: string[] = [];
    const code = boundaryGate({
      root: repo(),
      env: {},
      resultFile: undefined,
      write: (t) => out.push(t),
    });
    expect(code).toBe(0);
    expect(out.join('')).toContain('boundary: PASS.');
  });
});

describe('boundary.ts, run directly', () => {
  const script = join(ROOT, 'gates', 'scripts', 'boundary.ts');
  const direct = (root: string, resultFile: string) =>
    spawnSync(process.execPath, [script], {
      cwd: root,
      env: { ...process.env, GATE_RESULT: resultFile },
      encoding: 'utf8',
    });

  it('fails, as its manifest starts it, and writes $GATE_RESULT', () => {
    const root = repo({ 'src/content/posts/a.md': MARKED });
    const resultFile = join(root, '.git', 'result.json');
    const out = direct(root, resultFile);
    expect(out.status).toBe(1);
    expect(out.stdout).toContain('boundary: FAIL.');
    expect(JSON.parse(readFileSync(resultFile, 'utf8')).problems).toHaveLength(1);
  });

  it('passes without $GATE_RESULT', () => {
    const out = direct(repo(), '');
    expect(out.status).toBe(0);
    expect(out.stdout).toContain('boundary: PASS.');
  });
});
