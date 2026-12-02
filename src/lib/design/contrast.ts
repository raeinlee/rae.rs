// WCAG 2.2 contrast (R-NFR-04): relative luminance of an sRGB colour and the contrast ratio of two.
// https://www.w3.org/TR/WCAG22/#dfn-relative-luminance

const HEX = /^#[0-9a-f]{6}$/i;
/** The weights of red, green and blue in relative luminance. */
const WEIGHTS = [0.2126, 0.7152, 0.0722];

/**
 * One sRGB channel, 0 to 255, in linear light. WCAG's knee is 0.04045, which is 10.3 out of 255,
 * so channels up to 10 take the linear segment.
 */
const linear = (channel: number) => {
  const c = channel / 255;
  return channel <= 10 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** The relative luminance of a `#rrggbb` colour: 0 for black, 1 for white. */
export function relativeLuminance(hex: string): number {
  if (!HEX.test(hex)) throw new Error(`"${hex}" is not a #rrggbb colour`);
  return WEIGHTS.reduce(
    (sum, weight, i) => sum + weight * linear(Number.parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16)),
    0,
  );
}

/** The contrast ratio of two `#rrggbb` colours, from 1 to 21, in either order. */
export function contrastRatio(a: string, b: string): number {
  const [la, lb] = [relativeLuminance(a), relativeLuminance(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
