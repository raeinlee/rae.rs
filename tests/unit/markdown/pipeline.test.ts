// Math and code render at build time (R-CNT-07, ADR-0039): the Markdown pipeline the site builds
// with turns TeX into MathML and code into highlighted HTML, and neither adds a script, a
// stylesheet or a font, so pages stay within the two font families of R-NFR-03 and ship no JS.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { markdownConfigDefaults } from '@astrojs/markdown-remark';
import { describe, expect, it } from 'vitest';
import { codeColourProblems, readCodeColours } from '../../../src/lib/markdown/code-colours.ts';
import { markdown } from '../../../src/lib/markdown/pipeline.ts';

const MOCK_POSTS = 'src/content/_mock/posts';
const CODE_CSS = 'src/styles/code.css';

const render = async (source: string) => {
  const renderer = await markdown.processor.createRenderer({
    ...markdownConfigDefaults,
    shikiConfig: markdown.shikiConfig,
  });
  return (await renderer.render(source)).code;
};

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
    for (const post of posts) {
      const html = await render(readFileSync(join(MOCK_POSTS, post), 'utf8'));
      expect(html, post).not.toContain('katex-error');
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

  it('renders a fenced block as highlighted HTML, coloured by CSS variables only', async () => {
    const html = await render(SOURCE);
    expect(html).toMatch(/<pre class="astro-code[^"]*"[^>]*data-language="ts"/);
    expect(html).toContain('var(--astro-code-token-keyword)');
    expect(html).toContain('var(--astro-code-token-comment)');
    // No fixed colour: every colour follows the site's theme through a variable (R-NFR-10).
    expect(html).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expectNothingLoaded(html);
  });

  it('defines every colour variable a code block uses with a site text token', async () => {
    const html = await render(SOURCE);
    const used = new Set([...html.matchAll(/var\((--astro-code-[a-z-]+)\)/g)].map((m) => m[1]));
    const defined = readCodeColours(readFileSync(CODE_CSS, 'utf8'));
    for (const name of used) expect(defined, name).toHaveProperty(name ?? '');
    expect(codeColourProblems(defined)).toEqual([]);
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

  it('accepts the text tokens and the page background', () => {
    expect(
      codeColourProblems({
        '--astro-code-foreground': 'var(--fg)',
        '--astro-code-token-comment': 'var(--muted)',
        '--astro-code-background': 'var(--bg)',
      }),
    ).toEqual([]);
  });

  it('rejects fixed colours, the accent, the rule colour and text on anything but the page', () => {
    expect(
      codeColourProblems({
        '--astro-code-foreground': '#123456',
        '--astro-code-token-keyword': 'var(--accent)',
        '--astro-code-token-string': 'var(--rule)',
        '--astro-code-background': 'var(--muted)',
      }),
    ).toEqual([
      '--astro-code-foreground is #123456, not one of var(--fg), var(--muted)',
      '--astro-code-token-keyword is var(--accent), not one of var(--fg), var(--muted)',
      '--astro-code-token-string is var(--rule), not one of var(--fg), var(--muted)',
      '--astro-code-background is var(--muted), not var(--bg)',
    ]);
  });
});
