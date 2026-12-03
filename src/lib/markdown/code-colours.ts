// The colours of highlighted code (R-CNT-07, R-NFR-04, ADR-0039), read from src/styles/code.css.
// Each --astro-code-* variable Shiki emits must be a site colour token, so the contrast test of
// the tokens (tests/unit/design) covers code in both themes: text is --fg or --muted, the
// background is --bg. --accent is reserved for live cryptographic state (§5.2) and --rule draws
// lines, so neither colours code.

const TEXT = ['var(--fg)', 'var(--muted)'];
const BACKGROUND = 'var(--bg)';
const DECLARATION = /(--astro-code-[a-z-]+)\s*:\s*([^;]+);/g;

/** Every `--astro-code-*` declaration in a stylesheet, by name. */
export function readCodeColours(css: string): Record<string, string> {
  return Object.fromEntries(
    [...css.matchAll(DECLARATION)].map(([, name, value]) => [name, String(value).trim()]),
  );
}

/** One line for each code colour that isn't a site text token, or a background that isn't --bg. */
export function codeColourProblems(colours: Record<string, string>): string[] {
  return Object.entries(colours).flatMap(([name, value]) => {
    if (name === '--astro-code-background') {
      return value === BACKGROUND ? [] : [`${name} is ${value}, not ${BACKGROUND}`];
    }
    return TEXT.includes(value) ? [] : [`${name} is ${value}, not one of ${TEXT.join(', ')}`];
  });
}
