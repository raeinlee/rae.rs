// The browser title (ADR-0050). Search engines and G-HTML's long-title rule allow 70 characters,
// counted as JavaScript counts string length. A longer page title is cut after the last whole
// character (grapheme) that fits beside an ellipsis, without trailing space. The page's visible
// heading is not affected: only the <title> is cut.

export const TITLE_MAX = 70;

const ELLIPSIS = '…';
// Intl.Segmenter splits text into graphemes unless told otherwise.
const graphemes = new Intl.Segmenter('en');

/** The title as the browser shows it: unchanged up to TITLE_MAX characters, else cut with "…". */
export function browserTitle(title: string): string {
  if (title.length <= TITLE_MAX) return title;
  let kept = '';
  for (const { segment } of graphemes.segment(title)) {
    if (kept.length + segment.length + ELLIPSIS.length > TITLE_MAX) break;
    kept += segment;
  }
  return `${kept.trimEnd()}${ELLIPSIS}`;
}
