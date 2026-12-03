// Highlighted code carries classes, not inline styles (G-HTML's no-inline-style, R-CNT-07,
// ADR-0049). Each style Shiki or Astro would write maps to one class, and code.css has a rule
// for each class with exactly that declaration, so code looks the same as with inline styles.
// A style with no class fails the build instead of slipping through.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CODE_CLASSES,
  type CodeNode,
  classesNotStyles,
  readClassRules,
  styleToClasses,
} from '../../../src/lib/markdown/code-classes.ts';

describe('styleToClasses', () => {
  it('maps a colour variable to its class', () => {
    expect(styleToClasses('color:var(--astro-code-token-keyword)')).toEqual(['c-token-keyword']);
  });

  it("maps every declaration of Astro's <pre>, however it is spaced", () => {
    expect(
      styleToClasses(
        'background-color:var(--astro-code-background);color:var(--astro-code-foreground); overflow-x: auto;',
      ),
    ).toEqual(['bg-background', 'c-foreground', 'scroll-x']);
  });

  it("maps Shiki's font styles and the diff marker's", () => {
    expect(styleToClasses('font-style:italic;font-weight:bold;text-decoration:underline')).toEqual([
      'i',
      'b',
      'u',
    ]);
    expect(styleToClasses('user-select: none;')).toEqual(['no-select']);
  });

  it("maps the terminal colours of Shiki's ansi language", () => {
    expect(
      styleToClasses('color:var(--astro-code-ansi-red);color:var(--astro-code-ansi-bright-white)'),
    ).toEqual(['c-ansi-red', 'c-ansi-bright-white']);
  });

  it('gives no class for an empty style', () => {
    expect(styleToClasses('')).toEqual([]);
    expect(styleToClasses(' ; ;')).toEqual([]);
  });

  it('refuses a style it has no class for, naming it', () => {
    expect(() => styleToClasses('color:#ff0000')).toThrow(
      'highlighted code has a style with no class: color:#ff0000',
    );
    expect(() => styleToClasses('color:var(--astro-code-unknown)')).toThrow(
      'color:var(--astro-code-unknown)',
    );
  });
});

const element = (
  tagName: string,
  properties: Record<string, unknown>,
  children: CodeNode[] = [],
): CodeNode & { tagName: string } => ({
  type: 'element',
  tagName,
  properties,
  children,
});

describe('classesNotStyles', () => {
  const run = (tree: CodeNode) => {
    const root = classesNotStyles.root;
    if (!root) throw new Error('the transformer has no root hook');
    root.call({} as never, tree);
    return tree;
  };

  it('replaces every style in the tree with classes, keeping the classes already there', () => {
    const token = element('span', { style: 'color:var(--astro-code-token-string)' });
    const line = element('span', { class: 'line' }, [token]);
    const pre = element(
      'pre',
      { class: ['astro-code', 'css-variables'], style: 'overflow-x: auto;', tabindex: '0' },
      [element('code', {}, [line])],
    );
    run({ type: 'root', children: [pre] });

    expect(pre.properties).toEqual({
      class: ['astro-code', 'css-variables', 'scroll-x'],
      tabindex: '0',
    });
    expect(token.properties).toEqual({ class: ['c-token-string'] });
    expect(line.properties).toEqual({ class: 'line' });
  });

  it('adds a class to an element whose class is a string', () => {
    const span = element('span', { class: 'line', style: 'font-style:italic' });
    run({ type: 'root', children: [span] });
    expect(span.properties).toEqual({ class: ['line', 'i'] });
  });

  it('drops an empty style and leaves the class as it was', () => {
    const span = element('span', { class: 'line', style: '' });
    run({ type: 'root', children: [span] });
    expect(span.properties).toEqual({ class: 'line' });
  });
});

describe('readClassRules', () => {
  it('reads each rule for the <pre> and its tokens, with its one declaration', () => {
    const css = [
      '.astro-code.c-fg,\n.astro-code .c-fg { color: var(--fg); }',
      '.astro-code.i, .astro-code .i{font-style:italic}',
      '.astro-code.u,.astro-code .u { text-decoration : underline ; color: red }',
      '.astro-code .only-tokens { color: red; }',
      '.astro-code.a, .astro-code .b { color: red; }',
      '.other .x { color: red; }',
    ].join('\n');
    expect(readClassRules(css)).toEqual({
      'c-fg': 'color:var(--fg)',
      i: 'font-style:italic',
      u: 'text-decoration:underline;color:red',
    });
  });
});

describe('src/styles/code.css', () => {
  const rules = readClassRules(readFileSync('src/styles/code.css', 'utf8'));

  for (const [declaration, name] of Object.entries(CODE_CLASSES)) {
    it(`has .${name} { ${declaration} }`, () => expect(rules[name]).toBe(declaration));
  }
});
