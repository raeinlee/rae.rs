// G-FIT (ADR-0066): every page of dist/ at 375 and 1280 px, in each engine. Each test measures the
// page and attaches what it found; gates/scripts/fit.ts judges it. The rule, run in the page:
// - The document is no wider than the window: scrollWidth <= clientWidth on <html>.
// - Every visible piece of text lies, side to side, within each box that holds it: every HTML
//   ancestor up to <body> whose display isn't `inline` or `contents`, allowing 1 px for rounding.
// - Text inside a box that scrolls sideways on purpose (overflow-x `auto` or `scroll`: code
//   blocks, wide math, wide tables) is exempt from the second check, not the first.
//
// Each check opens its address in the worker's page for its width (page-reuse.ts, ADR-0092).

import { expect } from '@playwright/test';
import { ATTACHMENT, fitCases, type Measurement } from '../scripts/fit.ts';
import { test } from './page-reuse.ts';

/** Runs in the page, so it must use nothing from outside itself. */
function measure(): Measurement {
  const html = 'http://www.w3.org/1999/xhtml';
  const styles = new Map<Element, CSSStyleDeclaration>();
  const style = (el: Element) => {
    if (!styles.has(el)) styles.set(el, getComputedStyle(el));
    return styles.get(el) as CSSStyleDeclaration;
  };
  const isBox = (el: Element) =>
    el.namespaceURI === html && !['inline', 'contents'].includes(style(el).display);
  const scrolls = (el: Element) => ['auto', 'scroll'].includes(style(el).overflowX);
  const name = (el: Element) =>
    [el.localName, el.id && `#${el.id}`, ...[...el.classList].map((c) => `.${c}`)].join('');
  /** The element and its ancestors, up to <body>. */
  const ancestorsOf = (el: Element) => {
    const found: Element[] = [];
    for (let at: Element | null = el; at && at !== document.documentElement; at = at.parentElement)
      found.push(at);
    return found;
  };
  /** The text's left and right edges, or null for text that isn't shown or isn't checked. */
  const edgesOf = (node: Node, text: string, parent: Element | null) => {
    if (!text || !parent || parent.closest('script, style, template')) return null;
    const range = document.createRange();
    range.selectNodeContents(node);
    const rects = [...range.getClientRects()].filter((r) => r.width > 0);
    if (rects.length === 0) return null;
    const left = Math.min(...rects.map((r) => r.left));
    return { left, right: Math.max(...rects.map((r) => r.right)) };
  };
  /** The first box the text spills out of, and by how many px. */
  const spillOf = (edges: { left: number; right: number }, boxes: Element[]) => {
    for (const box of boxes) {
      const b = box.getBoundingClientRect();
      const by = Math.ceil(Math.max(b.left - edges.left, edges.right - b.right));
      if (by > 1) return { box: name(box), by };
    }
    return null;
  };
  const result: Measurement = {
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    texts: 0,
    spills: [],
  };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent?.trim() ?? '';
    const edges = edgesOf(node, text, node.parentElement);
    const ancestors = node.parentElement ? ancestorsOf(node.parentElement) : [];
    if (edges === null || ancestors.some(scrolls)) continue;
    result.texts += 1;
    const spill = spillOf(edges, ancestors.filter(isBox));
    if (spill) result.spills.push({ text: text.slice(0, 40), ...spill });
  }
  return result;
}

test.describe('fit', () => {
  for (const check of fitCases('dist')) {
    test(check.title, async ({ checkPages }, testInfo) => {
      const page = await checkPages.open({
        viewport: { width: check.width, height: 800 },
        ...(check.theme ? { colorScheme: check.theme } : {}),
      });
      await page.setViewportSize({ width: check.width, height: 800 });
      await page.goto(check.address);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      const result = await page.evaluate(measure);
      await testInfo.attach(ATTACHMENT, {
        body: JSON.stringify(result),
        contentType: 'application/json',
      });
      expect(result.spills).toEqual([]);
      expect(result.scrollWidth).toBeLessThanOrEqual(result.clientWidth);
    });
  }
});
