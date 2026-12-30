// Math and code render at build time (R-CNT-07, ADR-0039): the Markdown pipeline the site builds
// with turns TeX into MathML and code into highlighted HTML, and neither adds a script, a
// stylesheet or a font, so pages stay within the two font families of R-NFR-03 and ship no JS.
// Code has a few colours of its own, each readable on the page in both themes (R-NFR-04, R-NFR-10).

import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { markdownConfigDefaults } from '@astrojs/markdown-remark';
import { describe, expect, it, vi } from 'vitest';
import { limit, readThresholds } from '../../../gates/scripts/thresholds.ts';
import { DOCUMENTS_ROOT, MOCK_TREE, PREPARED_ROOT } from '../../../src/lib/content/collections.ts';
import { contrastRatio } from '../../../src/lib/design/contrast.ts';
import { readThemes, THEMES } from '../../../src/lib/design/tokens.ts';
import { CODE_CLASSES, readClassRules } from '../../../src/lib/markdown/code-classes.ts';
import {
  codeColourProblems,
  readCodeColours,
  readCodePalette,
} from '../../../src/lib/markdown/code-colours.ts';
import { mathDigitLines, shownPath } from '../../../src/lib/markdown/math-digits.ts';
import { markdown } from '../../../src/lib/markdown/pipeline.ts';

const MOCK_POSTS = 'src/content/_mock/posts';
const CODE_CSS = 'src/styles/code.css';
const TOKENS_CSS = 'src/styles/tokens.css';

const render = async (source: string, fileURL?: URL) => {
  const renderer = await markdown.processor.createRenderer({
    ...markdownConfigDefaults,
    shikiConfig: markdown.shikiConfig,
  });
  return (await renderer.render(source, fileURL ? { fileURL } : {})).code;
};

/** QA F2's text (docs/qa/M1.md, B1): two prices that remark-math reads as one formula. */
const TWO_PRICES = 'It costs $5 and then $10 at the fictional harbour.';

/** Nothing a page would load besides itself: scripts, stylesheets, fonts or KaTeX's HTML layer. */
const expectNothingLoaded = (html: string) => {
  expect(html).not.toMatch(/<script/i);
  expect(html).not.toMatch(/<link/i);
  expect(html).not.toMatch(/<style/i);
  expect(html).not.toMatch(/@font-face|\.woff2?\b|font-family/i);
  expect(html).not.toContain('katex-html');
};

describe('math', () => {
  it('renders inline TeX as MathML only', async () => {
    const html = await render('Energy: $E = mc^2$.');
    expect(html).toMatch(/<math[\s>]/);
    expect(html).toContain('<mi>E</mi>');
    expect(html).not.toContain('$');
    expectNothingLoaded(html);
  });

  it('renders display TeX as block MathML', async () => {
    const html = await render('$$\n\\frac{a}{b}\n$$');
    expect(html).toMatch(/<math[^>]*display="block"/);
    expect(html).toContain('<mfrac>');
    expectNothingLoaded(html);
  });

  it('renders every mock post without a TeX error', async () => {
    const posts = readdirSync(MOCK_POSTS).filter((file) => file.endsWith('.md'));
    expect(posts.length).toBeGreaterThan(0);
    const sources = posts.map((post) => readFileSync(join(MOCK_POSTS, post), 'utf8'));
    // A post with an image reads its hosts from the build's site.yml, so the test prepares the mock
    // one itself and needs no earlier build.
    const cwd = mkdtempSync(join(tmpdir(), 'mock-posts-'));
    mkdirSync(join(cwd, DOCUMENTS_ROOT), { recursive: true });
    cpSync(join(MOCK_TREE, 'site.yml'), join(cwd, DOCUMENTS_ROOT, 'site.json'));
    const at = vi.spyOn(process, 'cwd').mockReturnValue(cwd);
    try {
      for (const [i, post] of posts.entries()) {
        const html = await render(sources[i] ?? '');
        expect(html, post).not.toContain('katex-error');
        // No inline style anywhere: G-HTML's no-inline-style (ADR-0049).
        expect(html, post).not.toMatch(/\sstyle=/);
      }
    } finally {
      at.mockRestore();
      rmSync(cwd, { recursive: true, force: true });
    }
  });
});

describe('inline math followed directly by a digit (R-CNT-07)', () => {
  it("stops with QA F2's text, naming the line", async () => {
    const error = await render(TWO_PRICES).catch((e: unknown) => e);
    expect(String(error)).toContain('(text):1: inline math followed by a digit');
    expect(String(error)).toContain('two prices read as\none formula (R-CNT-07)');
    expect(String(error)).toContain('Write a literal dollar sign as \\$:');
  });

  it('names the line of the text, and every line that has one', async () => {
    const source = ['A first paragraph.', '', TWO_PRICES, '', 'Then $x$2 and $y$.'].join('\n');
    const error = await render(source).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    const lines = (error as Error).message.split('\n').filter((line) => /:\d+:/.test(line));
    expect(lines.map((line) => /:(\d+):/.exec(line)?.[1])).toEqual(['3', '5']);
  });

  it("names the file, and the file's line when its frontmatter comes first", async () => {
    const dir = mkdtempSync(join(tmpdir(), 'math-digit-'));
    try {
      const file = join(dir, 'two-prices.md');
      const body = ['A first paragraph.', '', TWO_PRICES].join('\n');
      writeFileSync(file, `---\ntitle: "T"\ndate: 2026-01-01\n---\n\n${body}\n`);
      // Astro renders the body without its frontmatter, trimmed (content-entry-type.js).
      // Outside the build's folder, so named by its full path.
      await expect(render(body, pathToFileURL(file))).rejects.toThrow(`${file}:8:`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("names a published document's line as the owner's file has it (ADR-0142)", async () => {
    const cwd = mkdtempSync(join(tmpdir(), 'math-document-'));
    const body = ['A first paragraph.', '', TWO_PRICES].join('\n');
    const files = {
      [`${PREPARED_ROOT}/posts/a.md`]: `---\ntitle: "T"\ndate: 2026-01-01\n---\n\n\n${body}\n\n`,
      [`${DOCUMENTS_ROOT}/posts/a.md`]: `---\n{"title":"T"}\n---\n\n${body}\n`,
    };
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(join(cwd, path, '..'), { recursive: true });
      writeFileSync(join(cwd, path), text);
    }
    vi.stubEnv('SITE_ENV', '');
    const at = vi.spyOn(process, 'cwd').mockReturnValue(cwd);
    try {
      const document = pathToFileURL(join(cwd, DOCUMENTS_ROOT, 'posts', 'a.md'));
      await expect(render(body, document)).rejects.toThrow('src/content/_mock/posts/a.md:9:');
    } finally {
      at.mockRestore();
      vi.unstubAllEnvs();
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it('skips maths whose place in the text is unknown', () => {
    const at = (offset?: number) => ({ start: { line: 4 }, end: { line: 4, offset } });
    const tree = {
      type: 'root',
      children: [
        { type: 'inlineMath' },
        { type: 'inlineMath', position: at() },
        { type: 'inlineMath', position: at(1) },
        { type: 'text', position: { start: { line: 9 }, end: { line: 9, offset: 1 } } },
      ],
    };
    expect(mathDigitLines(tree, '11')).toEqual([4]);
  });

  it('names the line of the text when the file named is not there', async () => {
    const missing = pathToFileURL(join(tmpdir(), 'no-such-folder', 'gone.md'));
    await expect(render(`First.\n\n${TWO_PRICES}`, missing)).rejects.toThrow('gone.md:3:');
  });

  it("names a file inside the build's folder by its path from there", () => {
    expect(shownPath(join(process.cwd(), 'posts', 'a.md'))).toBe(join('posts', 'a.md'));
    expect(shownPath('/elsewhere/posts/a.md')).toBe('/elsewhere/posts/a.md');
  });

  it("names a file of the build's content root by the file it was copied from (ADR-0109)", () => {
    const prepared = join(process.cwd(), 'src', 'generated', 'content', 'posts', 'a.md');
    expect(shownPath(prepared, { SITE_ENV: 'production', CONTENT_ROOT: 'store' })).toBe(
      'store/posts/a.md',
    );
    expect(shownPath(prepared, {})).toBe('src/content/_mock/posts/a.md');
  });

  it('accepts escaped dollars, and maths followed by a space, punctuation or nothing', async () => {
    for (const source of [
      'It costs \\$5 and then \\$10.',
      'Energy $E = mc^2$ 2 times.',
      'Energy $E = mc^2$.',
      'Energy $E = mc^2$',
      '$$\n1 + 1\n$$\n2',
    ]) {
      await expect(render(source), source).resolves.toMatch(/\S/);
    }
  });
});

describe('code', () => {
  const SOURCE = [
    '```ts',
    '// a comment',
    'const answer: number = 42;',
    'export function greet(name: string) {',
    "  return 'hi ' + name;",
    '}',
    '```',
  ].join('\n');

  /** The classes of every element in rendered code, and the colour variable each class sets. */
  const classesOf = (html: string) =>
    new Set([...html.matchAll(/class="([^"]*)"/g)].flatMap((m) => (m[1] ?? '').split(' ')));
  const rules = readClassRules(readFileSync(CODE_CSS, 'utf8'));
  const colourVariables = (html: string) =>
    [...classesOf(html)]
      .map((name) => /^color:var\((--astro-code-[a-z-]+)\)$/.exec(rules[name] ?? '')?.[1])
      .filter((name): name is string => name !== undefined);

  it('renders a fenced block as highlighted HTML, coloured by classes only', async () => {
    const html = await render(SOURCE);
    expect(html).toMatch(/<pre class="astro-code[^"]*"[^>]*data-language="ts"/);
    // No inline style: each colour is a class whose rule in code.css sets a variable (ADR-0049).
    expect(html).not.toMatch(/\sstyle=/);
    expect(colourVariables(html)).toContain('--astro-code-token-keyword');
    expect(colourVariables(html)).toContain('--astro-code-token-comment');
    expect(classesOf(html)).toContain('scroll-x');
    // No fixed colour: every colour follows the site's theme through a variable (R-NFR-10).
    expect(html).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expectNothingLoaded(html);
  });

  const css = readFileSync(CODE_CSS, 'utf8');
  const palette = readCodePalette(css);
  const codeTokens = Object.keys(palette.light);

  it('gives every class a code block uses a rule in code.css', async () => {
    const html = await render(`${SOURCE}\n\n\`\`\`diff\n+ added\n- removed\n\`\`\``);
    const known = new Set(['astro-code', 'css-variables', 'line', ...Object.values(CODE_CLASSES)]);
    for (const name of classesOf(html)) expect(known, name).toContain(name);
    expect(classesOf(html)).toContain('no-select');
    expect(html).not.toMatch(/\sstyle=/);
  });

  it('defines every colour variable a code block uses with a site or code colour', async () => {
    const html = await render(SOURCE);
    const used = new Set(colourVariables(html));
    expect(used.size).toBeGreaterThan(0);
    const defined = readCodeColours(css);
    for (const name of used) expect(defined, name).toHaveProperty(name ?? '');
    expect(codeColourProblems(defined, codeTokens)).toEqual([]);
  });

  it('shows code in more colours than body text and comments', async () => {
    const html = await render(SOURCE);
    const defined = readCodeColours(css);
    const colours = new Set(colourVariables(html).map((name) => defined[name]));
    expect(colours).toContain('var(--fg)');
    expect(colours).toContain('var(--muted)');
    expect([...colours].filter((c) => c?.startsWith('var(--code-')).length).toBeGreaterThanOrEqual(
      2,
    );
  });

  describe(CODE_CSS, () => {
    const minimum = limit(readThresholds('.'), 'a11y.textContrast').value;
    const site = readThemes(readFileSync(TOKENS_CSS, 'utf8'));

    it('has code colours', () => expect(codeTokens.length).toBeGreaterThan(0));

    for (const theme of THEMES) {
      for (const token of codeTokens) {
        it(`--code-${token} on --bg meets ${minimum}:1 in the ${theme} theme`, () => {
          const colour = palette[theme][token] ?? '';
          expect(contrastRatio(colour, site[theme].bg)).toBeGreaterThanOrEqual(minimum);
        });

        it(`--code-${token} is not the accent in the ${theme} theme (§5.2)`, () => {
          expect(palette[theme][token]?.toLowerCase()).not.toBe(site[theme].accent.toLowerCase());
        });
      }
    }
  });
});

describe('readCodePalette', () => {
  const both = (light: string, dark: string) =>
    `:root {\n${light}\n}\n@media (prefers-color-scheme: dark) {\n  :root {\n${dark}\n  }\n}\n`;

  it('reads the --code-* colours of each theme', () => {
    const css = both(
      '  --code-keyword: #112233;\n  --code-string:#445566 ;\n  --astro-code-x: var(--fg);',
      '    --code-keyword: #aabbcc;\n    --code-string: #DDEEFF;',
    );
    expect(readCodePalette(css)).toEqual({
      light: { keyword: '#112233', string: '#445566' },
      dark: { keyword: '#aabbcc', string: '#DDEEFF' },
    });
  });

  it('refuses a colour that only one theme defines', () => {
    const css = both(
      '  --code-keyword: #112233;\n  --code-string: #445566;',
      '    --code-keyword: #aabbcc;',
    );
    expect(() => readCodePalette(css)).toThrow(
      '--code-string is in the light theme but not the dark one',
    );
    const reverse = both(
      '  --code-keyword: #112233;',
      '    --code-keyword: #aabbcc;\n    --code-string: #ddeeff;',
    );
    expect(() => readCodePalette(reverse)).toThrow(
      '--code-string is in the dark theme but not the light one',
    );
  });

  it('reads minified CSS and a space before the colon', () => {
    const css =
      ':root{--code-keyword :#112233;}@media(prefers-color-scheme:dark){:root{--code-keyword:#aabbcc;}}';
    expect(readCodePalette(css)).toEqual({
      light: { keyword: '#112233' },
      dark: { keyword: '#aabbcc' },
    });
  });

  it('names every colour missing from a theme, in one message', () => {
    const css = both('  --code-string: #445566;', '    --code-constant: #ddeeff;');
    expect(() => readCodePalette(css)).toThrow(
      '--code-string is in the light theme but not the dark one; ' +
        '--code-constant is in the dark theme but not the light one',
    );
  });

  it('refuses a stylesheet without a dark theme', () => {
    expect(() => readCodePalette(':root { --code-keyword: #112233; }')).toThrow(
      'has no dark theme',
    );
  });
});

describe('readCodeColours and codeColourProblems', () => {
  it('reads the --astro-code-* declarations of a stylesheet', () => {
    const css = ':root {\n  --astro-code-foreground: var(--fg);\n  --other: red;\n}\n';
    expect(readCodeColours(css)).toEqual({ '--astro-code-foreground': 'var(--fg)' });
  });

  it('reads declarations however they are spaced, without the spaces', () => {
    const css = '--astro-code-a:var(--fg);\n--astro-code-b :  var(--muted) ;';
    expect(readCodeColours(css)).toEqual({
      '--astro-code-a': 'var(--fg)',
      '--astro-code-b': 'var(--muted)',
    });
  });

  it('accepts the text tokens, the code colours and the page background', () => {
    expect(
      codeColourProblems(
        {
          '--astro-code-foreground': 'var(--fg)',
          '--astro-code-token-comment': 'var(--muted)',
          '--astro-code-token-keyword': 'var(--code-keyword)',
          '--astro-code-background': 'var(--bg)',
        },
        ['keyword'],
      ),
    ).toEqual([]);
  });

  it('rejects fixed colours, the accent, the rule colour, unknown code colours and text on anything but the page', () => {
    expect(
      codeColourProblems(
        {
          '--astro-code-foreground': '#123456',
          '--astro-code-token-keyword': 'var(--accent)',
          '--astro-code-token-string': 'var(--rule)',
          '--astro-code-token-constant': 'var(--code-unknown)',
          '--astro-code-background': 'var(--muted)',
        },
        ['keyword'],
      ),
    ).toEqual([
      '--astro-code-foreground is #123456, not one of var(--fg), var(--muted), var(--code-keyword)',
      '--astro-code-token-keyword is var(--accent), not one of var(--fg), var(--muted), var(--code-keyword)',
      '--astro-code-token-string is var(--rule), not one of var(--fg), var(--muted), var(--code-keyword)',
      '--astro-code-token-constant is var(--code-unknown), not one of var(--fg), var(--muted), var(--code-keyword)',
      '--astro-code-background is var(--muted), not var(--bg)',
    ]);
  });
});
