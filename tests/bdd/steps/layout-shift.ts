// Where a page's boxes are, and how they moved between two moments of its loading (R-NFR-01,
// ADR-0084). Only block-level boxes are compared. Inline content (words, links, inline maths)
// travels with its line, so a line that re-wraps moves it without any block moving.

import type { Page } from '@playwright/test';

/** A move or size change smaller than this, in CSS pixels, is rounding (ADR-0084). */
export const TOLERANCE_PX = 1;

export interface Box {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** The used line height in px, for a box that holds text. */
  lineHeight: number;
  /** No block-level box inside it: a paragraph, heading, list item and the like. */
  leaf: boolean;
  inHeader: boolean;
}

/** The page at one instant: its boxes, and how many of its web fonts it can draw with. */
export interface Look {
  /** Every block-level box of the page, the body first, in document order. */
  boxes: Box[];
  fontsLoaded: number;
}

/**
 * Measures the page's boxes and counts its loaded web fonts in one call into the browser, so no
 * font can finish loading between the two readings (S1.8b).
 */
export function look(page: Page): Promise<Look> {
  return page.evaluate(() => {
    const fontsLoaded = [...document.fonts].filter((face) => face.status === 'loaded').length;
    const inline = (display: string) => /^(inline|math|ruby|contents|none)/.test(display);
    const list = [document.body, ...document.body.querySelectorAll('*')].filter(
      (el) => !inline(getComputedStyle(el).display) && el.closest('math') === null,
    );
    const nameOf = (el: Element) =>
      [el.localName, el.id && `#${el.id}`, el.classList[0] && `.${el.classList[0]}`].join('');

    const boxes = list.map((el) => {
      const box = el.getBoundingClientRect();
      const lineHeight = Number.parseFloat(getComputedStyle(el).lineHeight);
      return {
        name: nameOf(el),
        x: box.left + scrollX,
        y: box.top + scrollY,
        width: box.width,
        height: box.height,
        lineHeight: Number.isFinite(lineHeight) ? lineHeight : 0,
        leaf: !list.some((other) => other !== el && el.contains(other)),
        inHeader: el.closest('header') !== null,
      };
    });
    return { boxes, fontsLoaded };
  });
}

const off = (a: number, b: number) => Math.abs(a - b) > TOLERANCE_PX;
const px = (n: number) => `${n.toFixed(1)} px`;

/** The structure must be the same before and after, or nothing else can be compared. */
export function sameStructure(before: Box[], after: Box[]): string[] {
  if (before.length !== after.length) return [`${before.length} boxes became ${after.length}`];
  return before.flatMap((box, i) =>
    after[i]?.name === box.name ? [] : [`${box.name} became ${after[i]?.name}`],
  );
}

/**
 * Every box whose start (its top left corner) moved. A box that only grows or shrinks moves
 * nothing by itself; what it pushes moves, and is found here (ADR-0084).
 */
export function anyMove(before: Box[], after: Box[]): string[] {
  return pairs(before, after).flatMap(([b, a]) =>
    off(a.x, b.x) || off(a.y, b.y)
      ? [`${b.name}: moved ${px(a.x - b.x)} across and ${px(a.y - b.y)} down`]
      : [],
  );
}

/** The header and everything in it keep their place, and the header keeps its height. */
export function headerMoves(before: Box[], after: Box[]): string[] {
  const header = (boxes: Box[]) => boxes.filter((box) => box.inHeader);
  const taller = pairs(header(before), header(after)).flatMap(([b, a]) =>
    off(a.height, b.height) ? [`${b.name}: ${px(a.height - b.height)} taller`] : [],
  );
  return [...anyMove(header(before), header(after)), ...taller];
}

/** No block moves sideways: the column stays where it is. */
export function sidewaysMoves(before: Box[], after: Box[]): string[] {
  return pairs(before, after).flatMap(([b, a]) =>
    off(a.x, b.x) ? [`${b.name}: moved ${px(a.x - b.x)} across`] : [],
  );
}

/** A text block may gain or lose whole lines (re-wrapping), never part of one. */
export function partLines(before: Box[], after: Box[]): string[] {
  return pairs(before, after).flatMap(([b, a]) => {
    const grew = a.height - b.height;
    if (!b.leaf || !off(grew, 0)) return [];
    const lines = b.lineHeight > 0 ? Math.round(grew / b.lineHeight) : 0;
    return off(grew, lines * b.lineHeight)
      ? [`${b.name}: ${px(grew)} taller, not a whole number of ${px(b.lineHeight)} lines`]
      : [];
  });
}

/** Everything a late font may not do: the late-font rules together (ADR-0084 §4). */
export function onlyRewrapped(before: Box[], after: Box[]): string[] {
  return [
    ...headerMoves(before, after),
    ...sidewaysMoves(before, after),
    ...partLines(before, after),
  ];
}

function pairs(before: Box[], after: Box[]): [Box, Box][] {
  return before.flatMap((box, i) => {
    const now = after[i];
    return now ? [[box, now] as [Box, Box]] : [];
  });
}
