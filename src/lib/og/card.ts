// How a post's OG image sets its title (R-CNT-06, ADR-0134): the fonts, the size and the side it
// starts from. Only what the title itself uses is loaded, because the Chinese and Japanese fonts
// are most of the time an image takes. Fonts are always files of the repository, never the
// machine's own, so every machine draws the same image (P6).

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

export interface CardFont {
  /** The name the renderer knows the file by. */
  name: string;
  /** The file, from the repository's root. */
  file: string;
}

/** The site's own heading face, in the subsets the pages use (ADR-0036). */
const SITE_FONTS: readonly CardFont[] = ['Latin1', 'Latin2', 'Latin3', 'Greek', 'Pi'].map(
  (subset) => ({
    name: `IBM Plex Sans 600 ${subset}`,
    file: `public/fonts/IBMPlexSans-SemiBold-${subset}.woff2`,
  }),
);

const plex = (script: string): CardFont => ({
  name: `IBM Plex Sans ${script}`,
  file: `src/assets/og-fonts/IBMPlexSans${script}-SemiBold.woff2`,
});
const JAPANESE = plex('JP');
const CHINESE = plex('SC');

/** Kana, Chinese characters, their punctuation and full-width forms. */
const EAST_ASIAN = /[\p{scx=Han}\p{scx=Hiragana}\p{scx=Katakana}\uff00-\uffef]/u;
const HAN = /\p{Script=Han}/u;

/** The other scripts' fonts, each with the characters that call for it. */
const SCRIPT_FONTS: readonly [RegExp, CardFont][] = [
  [/\p{Script=Hangul}/u, plex('KR')],
  [/\p{Script=Arabic}/u, plex('Arabic')],
  [/\p{Script=Hebrew}/u, plex('Hebrew')],
  [
    /[\p{Emoji_Presentation}\p{Extended_Pictographic}]/u,
    { name: 'Noto Emoji', file: 'src/assets/og-fonts/NotoEmoji-SemiBold.woff2' },
  ],
];

/** Japanese letterforms for Chinese characters, unless the post is in Chinese. */
function eastAsianFonts(title: string, lang: string): CardFont[] {
  if (!HAN.test(title)) return EAST_ASIAN.test(title) ? [JAPANESE] : [];
  return /^zh\b/i.test(lang) ? [CHINESE, JAPANESE] : [JAPANESE, CHINESE];
}

/** The fonts a title needs, in the order each character looks for its glyph. */
export function fontsFor(title: string, lang: string): CardFont[] {
  return [
    ...SITE_FONTS,
    ...eastAsianFonts(title, lang),
    ...SCRIPT_FONTS.filter(([uses]) => uses.test(title)).map(([, font]) => font),
  ];
}

const WIDE = /[\p{scx=Han}\p{scx=Hiragana}\p{scx=Katakana}\p{scx=Hangul}\uff00-\uffef]/gu;
/** The widest title, in columns, that fits at the large size. */
const LARGE_COLUMNS = 100;

/** A title's size, and the lines that fit the image at it; the last one ends in an ellipsis. */
export function titleSize(title: string): { fontSize: number; lineClamp: number } {
  const columns = title.length + (title.match(WIDE)?.length ?? 0);
  return columns <= LARGE_COLUMNS ? { fontSize: 64, lineClamp: 5 } : { fontSize: 48, lineClamp: 7 };
}

/** Whether a title starts from the right: its first letter decides, as dir="auto" does. */
export function isRightToLeft(title: string): boolean {
  return /^\P{L}*[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(title);
}
