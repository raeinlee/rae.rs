// Highlighted code with classes instead of inline styles (R-CNT-07, ADR-0049). Shiki colours each
// token with `style="color:var(--astro-code-…)"`, and Astro adds styles to <pre>; G-HTML forbids
// inline styles. A Shiki transformer that runs after Astro's swaps every style declaration for
// one class, and src/styles/code.css has a rule per class with that same declaration, so code
// looks as it did. A declaration with no class fails the build rather than reaching a page.

/** A node of the HTML tree Shiki builds (hast), as far as this file reads it. */
export interface CodeNode {
  type: string;
  properties?: Record<string, unknown>;
  children?: CodeNode[];
}

const COLOURS = [
  'foreground',
  ...['comment', 'punctuation', 'keyword', 'constant', 'string', 'string-expression'],
  ...['function', 'parameter', 'link', 'inserted', 'deleted', 'changed'],
].map((name) => (name === 'foreground' ? name : `token-${name}`));

const ANSI = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];
const ANSI_COLOURS = [...ANSI, ...ANSI.map((name) => `bright-${name}`)].map((n) => `ansi-${n}`);

/** Each declaration highlighted code may carry, normalised, and the class that replaces it. */
export const CODE_CLASSES: Readonly<Record<string, string>> = {
  ...Object.fromEntries(
    [...COLOURS, ...ANSI_COLOURS].map((name) => [`color:var(--astro-code-${name})`, `c-${name}`]),
  ),
  'background-color:var(--astro-code-background)': 'bg-background',
  'font-style:italic': 'i',
  'font-weight:bold': 'b',
  'text-decoration:underline': 'u',
  'text-decoration:line-through': 's',
  'overflow-x:auto': 'scroll-x',
  'user-select:none': 'no-select',
};

/** The declarations of a style or a rule body, each without spaces around its parts. */
const declarations = (text: string) =>
  text
    .split(';')
    .map((declaration) =>
      declaration
        .split(':')
        .map((part) => part.trim())
        .join(':'),
    )
    .filter((declaration) => declaration !== '');

/** The classes for an inline style, in its order. Throws on a declaration with no class. */
export function styleToClasses(style: string): string[] {
  return declarations(style).map((declaration) => {
    const name = CODE_CLASSES[declaration];
    if (name === undefined) {
      throw new Error(`highlighted code has a style with no class: ${declaration}`);
    }
    return name;
  });
}

const classList = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.map(String);
  return typeof value === 'string' ? [value] : [];
};

function replaceStyles(node: CodeNode): void {
  const properties = node.properties;
  if (properties && typeof properties.style === 'string') {
    const added = styleToClasses(properties.style);
    delete properties.style;
    if (added.length > 0) properties.class = [...classList(properties.class), ...added];
  }
  for (const child of node.children ?? []) replaceStyles(child);
}

/** The Shiki transformer: after every other hook, each style in the tree becomes classes. */
export const classesNotStyles = {
  root(tree: CodeNode): void {
    replaceStyles(tree);
  },
};

const RULE = /\.astro-code\.([a-z][a-z-]*),\s*\.astro-code \.\1\s*\{([^}]*)\}/g;

/**
 * Each `.astro-code.name, .astro-code .name { declaration }` rule of a stylesheet (the <pre> and
 * the tokens in it), by name, with its declarations normalised and joined by `;`.
 */
export function readClassRules(css: string): Record<string, string> {
  return Object.fromEntries(
    [...css.matchAll(RULE)].map(([, name, body]) => [name, declarations(String(body)).join(';')]),
  );
}
