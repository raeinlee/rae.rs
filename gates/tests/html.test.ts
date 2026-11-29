import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { directiveFindings, HTML_CONFIG, htmlGate } from '../scripts/html.ts';

const ROOT = join(import.meta.dirname, '..', '..');

const VALID = (body = '<main><h1>Title</h1><p>Text</p></main>') =>
  `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>Page</title>\n</head>\n<body>\n${body}\n</body>\n</html>\n`;

/** A repository root with the real G-HTML config and these files. */
function project(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'g-html-'));
  const all = { [HTML_CONFIG]: readFileSync(join(ROOT, HTML_CONFIG), 'utf8'), ...files };
  for (const [path, content] of Object.entries(all)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

async function run(root: string) {
  const out: string[] = [];
  const resultFile = join(root, 'result.json');
  const code = await htmlGate({ root, resultFile, write: (t) => out.push(t) });
  return { code, out: out.join(''), result: JSON.parse(readFileSync(resultFile, 'utf8')) };
}

describe('gates/htmlvalidate.json', () => {
  it("is html-validate's recommended rules, and nothing above it is read", () => {
    expect(JSON.parse(readFileSync(join(ROOT, HTML_CONFIG), 'utf8'))).toMatchObject({
      root: true,
      extends: ['html-validate:recommended'],
    });
  });
});

describe('directiveFindings', () => {
  it('finds html-validate directives, which would switch rules off', () => {
    const html =
      'a\n<!-- [html-validate-disable-next no-dup-id] -->\n<!--html-validate-disable-block-->';
    expect(directiveFindings('x.html', html)).toEqual([
      expect.objectContaining({ file: 'x.html', line: 2, rule: 'G-HTML' }),
      expect.objectContaining({ file: 'x.html', line: 3, rule: 'G-HTML' }),
    ]);
  });

  it('ignores ordinary comments and text that only mentions the tool', () => {
    expect(
      directiveFindings('x.html', '<!-- built by Astro --><p>html-validate-disable</p>'),
    ).toEqual([]);
  });
});

describe('htmlGate', () => {
  it('passes valid pages', async () => {
    const root = project({ 'dist/index.html': VALID(), 'dist/404.html': VALID() });
    const { code, out, result } = await run(root);
    expect(code).toBe(0);
    expect(out).toContain('html: PASS. 2 page(s), 0 problems.');
    expect(result.metrics).toEqual({ pages: 2, problems: 0 });
  });

  it('fails a duplicate id, naming the file, line and rule', async () => {
    const root = project({
      'dist/index.html': VALID('<main><h1 id="a">T</h1><p id="a">x</p></main>'),
    });
    const { code, result } = await run(root);
    expect(code).toBe(1);
    expect(result.findings).toEqual([
      expect.objectContaining({ file: 'dist/index.html', line: 8, rule: 'no-dup-id' }),
    ]);
    expect(result.problems[0]).toMatch(/^dist\/index\.html:8:\d+ no-dup-id: /);
  });

  it('checks every HTML file in dist/, at any depth', async () => {
    const root = project({
      'dist/index.html': VALID(),
      'dist/posts/a/index.html': VALID('<main><h1>T</h1><p>unclosed <b>bold</p></main>'),
    });
    const { code, result } = await run(root);
    expect(code).toBe(1);
    expect(result.findings.map((f: { file: string }) => f.file)).toContain(
      'dist/posts/a/index.html',
    );
  });

  it('ignores html-validate config files anywhere else, and fails on directives in a page', async () => {
    const off = JSON.stringify({ root: true, rules: { 'no-dup-id': 'off' } });
    const root = project({
      '.htmlvalidate.json': off,
      'dist/.htmlvalidate.json': off,
      'dist/index.html': VALID(
        '<!-- [html-validate-disable-next no-dup-id] --><main><h1 id="a">T</h1><p id="a">x</p></main>',
      ),
    });
    const { code, result } = await run(root);
    expect(code).toBe(1);
    const rules = result.findings.map((f: { rule: string }) => f.rule);
    expect(rules).toContain('no-dup-id');
    expect(rules).toContain('G-HTML');
  });

  it('fails when dist/ is missing', async () => {
    const { code, result } = await run(project({}));
    expect(code).toBe(1);
    expect(result.problems[0]).toMatch(/dist\/ is missing/);
  });
});
