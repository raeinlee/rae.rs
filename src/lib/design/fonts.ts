// The font files the page shell preloads (R-NFR-01, R-NFR-03, ADR-0051): the Latin1 file of each
// upright face the site sets text in. Sans Regular for prose, Sans SemiBold for headings and Mono
// Regular for structure. Without the SemiBold preload, a heading first painted in the fallback
// moved the page when SemiBold arrived (CLS 0.03 on /work/). Italic loads when a page uses it.

export const PRELOAD_FONTS: readonly string[] = [
  '/fonts/IBMPlexSans-Regular-Latin1.woff2',
  '/fonts/IBMPlexSans-SemiBold-Latin1.woff2',
  '/fonts/IBMPlexMono-Regular-Latin1.woff2',
];
