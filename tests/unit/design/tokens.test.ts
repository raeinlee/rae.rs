// The design system's colours (§5.2): every text token meets the contrast limit against the page
// background in both themes (R-NFR-04, R-NFR-10). The limit comes from gates/thresholds.json.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { limit, readThresholds } from '../../../gates/scripts/thresholds.ts';
import { contrastRatio, relativeLuminance } from '../../../src/lib/design/contrast.ts';
import { readThemes, TEXT_TOKENS, THEMES, TOKENS } from '../../../src/lib/design/tokens.ts';

const TOKENS_CSS = 'src/styles/tokens.css';

const declarations = (values: Record<string, string>) =>
  Object.entries(values)
    .map(([name, value]) => `  --${name}: ${value};`)
    .join('\n');

const LIGHT = {
  bg: '#ffffff',
  fg: '#000000',
  muted: '#595959',
  rule: '#dddddd',
  accent: '#00661a',
};
const DARK = { bg: '#000000', fg: '#ffffff', muted: '#aaaaaa', rule: '#333333', accent: '#33cc66' };

const css = (light: Record<string, string>, dark: Record<string, string>) => `
:root {
  --size-body: 1rem;
${declarations(light)}
}

@media (prefers-color-scheme: dark) {
  :root {
${declarations(dark)}
  }
}
`;

describe('relativeLuminance', () => {
  it('follows WCAG 2.2: black is 0, white is 1, and channels are linearised', () => {
    expect(relativeLuminance('#000000')).toBe(0);
    expect(relativeLuminance('#ffffff')).toBe(1);
    expect(relativeLuminance('#FF0000')).toBeCloseTo(0.2126, 4);
    expect(relativeLuminance('#00ff00')).toBeCloseTo(0.7152, 4);
    expect(relativeLuminance('#0000ff')).toBeCloseTo(0.0722, 4);
    // 0x0a / 255 = 0.0392 is below the 0.04045 knee, so it is divided by 12.92.
    expect(relativeLuminance('#0a0a0a')).toBeCloseTo(0.003035, 6);
    expect(relativeLuminance('#808080')).toBeCloseTo(0.2158605, 6);
    // Channel 10 is the last on the linear segment, channel 11 the first on the curve.
    expect(relativeLuminance('#0a0000')).toBe(0.2126 * (10 / 255 / 12.92));
    expect(relativeLuminance('#0b0000')).toBe(0.2126 * ((11 / 255 + 0.055) / 1.055) ** 2.4);
  });

  it('accepts only six-digit hex colours', () => {
    for (const bad of ['#fff', 'ffffff', 'x#ffffff', '#gggggg', '#ffffff00', 'red', '']) {
      expect(() => relativeLuminance(bad)).toThrow(`"${bad}" is not a #rrggbb colour`);
    }
  });
});

describe('contrastRatio', () => {
  it('is 21 for black on white and 1 for a colour on itself, in either order', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBe(21);
    expect(contrastRatio('#ffffff', '#000000')).toBe(21);
    expect(contrastRatio('#3a7bd5', '#3a7bd5')).toBe(1);
  });

  it('puts the usual grey thresholds on the right side of 4.5', () => {
    expect(contrastRatio('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
    expect(contrastRatio('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
  });
});

describe('readThemes', () => {
  it('reads every colour token in the light :root and the dark media query', () => {
    expect(THEMES).toEqual(['light', 'dark']);
    expect(TOKENS).toEqual(['bg', 'fg', 'muted', 'rule', 'accent']);
    expect(TEXT_TOKENS).toEqual(['fg', 'muted', 'accent']);
    expect(readThemes(css(LIGHT, DARK))).toEqual({ light: LIGHT, dark: DARK });
  });

  it('reads minified CSS and upper-case hex, as a minifier may write them', () => {
    const minified = (values: Record<string, string>) =>
      Object.entries(values)
        .map(([name, value]) => `--${name}:${value.toUpperCase()};`)
        .join('');
    const upper = (values: Record<string, string>) =>
      Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v.toUpperCase()]));
    const text = `:root{${minified(LIGHT)}}@media(prefers-color-scheme:dark){:root{${minified(DARK)}}}`;
    expect(readThemes(text)).toEqual({ light: upper(LIGHT), dark: upper(DARK) });
  });

  it('names a token missing from a theme', () => {
    const { muted: _, ...lightWithoutMuted } = LIGHT;
    expect(() => readThemes(css(lightWithoutMuted, DARK))).toThrow(
      'the light theme has no --muted colour',
    );
    const { accent: __, ...darkWithoutAccent } = DARK;
    expect(() => readThemes(css(LIGHT, darkWithoutAccent))).toThrow(
      'the dark theme has no --accent colour',
    );
  });

  it('names a missing theme block', () => {
    const lightOnly = `:root {\n${declarations(LIGHT)}\n}\n`;
    expect(() => readThemes(lightOnly)).toThrow('the dark theme has no --bg colour');
    const darkOnly = css(LIGHT, DARK).replace(/:root \{[^}]*\}/, '');
    expect(() => readThemes(darkOnly)).toThrow('the light theme has no --bg colour');
  });
});

describe(TOKENS_CSS, () => {
  const minimum = limit(readThresholds('.'), 'a11y.textContrast').value;
  const themes = readThemes(readFileSync(TOKENS_CSS, 'utf8'));

  for (const theme of THEMES) {
    for (const token of TEXT_TOKENS) {
      it(`--${token} on --bg meets ${minimum}:1 in the ${theme} theme`, () => {
        const colours = themes[theme];
        expect(contrastRatio(colours[token], colours.bg)).toBeGreaterThanOrEqual(minimum);
      });
    }
  }
});
