// What the private preview sends (R-PUB-04, ADR-0113): the build's files as production would
// publish them, except that every address a page or stylesheet gives from the site's root gains
// the base path, so styles, fonts and links stay under it. Only real tags and stylesheets change:
// text, code samples and absolute addresses never do.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { rebaseCss, rebaseHtml, servedBody } from '../../../src/lib/preview/rebase.ts';

const BASE = `/${'r'.repeat(43)}/`;

describe('rebaseHtml', () => {
  it('adds the base path to root addresses in href, src, srcset, action and poster', () => {
    expect(rebaseHtml('<a href="/posts/">x</a>', BASE)).toBe(`<a href="${BASE}posts/">x</a>`);
    expect(rebaseHtml('<a href="/">x</a>', BASE)).toBe(`<a href="${BASE}">x</a>`);
    expect(rebaseHtml('<img alt="" src="/i.svg">', BASE)).toBe(`<img alt="" src="${BASE}i.svg">`);
    expect(rebaseHtml("<link rel='preload' href='/fonts/a.woff2'>", BASE)).toBe(
      `<link rel='preload' href='${BASE}fonts/a.woff2'>`,
    );
    expect(rebaseHtml('<link href=/_astro/a.css>', BASE)).toBe(`<link href=${BASE}_astro/a.css>`);
    expect(rebaseHtml('<form action="/f"></form>', BASE)).toBe(`<form action="${BASE}f"></form>`);
    expect(rebaseHtml('<video poster="/p.png"></video>', BASE)).toBe(
      `<video poster="${BASE}p.png"></video>`,
    );
    expect(rebaseHtml('<img srcset="/a.png 1x">', BASE)).toBe(`<img srcset="${BASE}a.png 1x">`);
    expect(rebaseHtml('<A\nHREF="/x">', BASE)).toBe(`<A\nHREF="${BASE}x">`);
    expect(rebaseHtml('<a href = "/x">', BASE)).toBe(`<a href = "${BASE}x">`);
    expect(rebaseHtml('<a href\n=\n"/x">', BASE)).toBe(`<a href\n=\n"${BASE}x">`);
  });

  it('rewrites every tag on the page', () => {
    const page = '<head><link href="/a.css"></head><body><a href="/b/">b</a><a href="/c/">c</a>';
    expect(rebaseHtml(page, BASE)).toBe(
      `<head><link href="${BASE}a.css"></head><body><a href="${BASE}b/">b</a><a href="${BASE}c/">c</a>`,
    );
  });

  it('leaves absolute, protocol-relative, relative and fragment addresses alone', () => {
    for (const tag of [
      '<a href="https://example.com/">',
      '<a href="//example.com/">',
      '<a href="mailto:x@example.com">',
      '<a href="posts/">',
      '<a href="#top">',
      '<a href="">',
      '<meta property="og:url" content="/posts/">',
      '<a data-href="/x">',
      '<a title="/x">',
    ]) {
      expect(rebaseHtml(tag, BASE)).toBe(tag);
    }
  });

  it('never changes text, escaped markup or code samples', () => {
    for (const text of [
      '<p>write href="/x" in prose</p>',
      '<pre><code>&lt;a href="/x"&gt;</code></pre>',
      '<p>src="/y" and url(/z)</p>',
      '<script type="application/ld+json">{"url":"https://example.com/","p":"/q"}</script>',
    ]) {
      expect(rebaseHtml(text, BASE)).toBe(text);
    }
  });

  it('rewrites root addresses in style elements and style attributes', () => {
    expect(rebaseHtml('<style>a{background:url(/a.png)}</style><p>url(/b)</p>', BASE)).toBe(
      `<style>a{background:url(${BASE}a.png)}</style><p>url(/b)</p>`,
    );
    expect(rebaseHtml('<div style="background:url(\'/a.png\')">', BASE)).toBe(
      `<div style="background:url('${BASE}a.png')">`,
    );
    expect(rebaseHtml('<div style=\'a:url("/a.png");b:url(/b.png)\'>', BASE)).toBe(
      `<div style='a:url("${BASE}a.png");b:url(${BASE}b.png)'>`,
    );
    expect(rebaseHtml('<div style = "a:url(/a.png)">', BASE)).toBe(
      `<div style = "a:url(${BASE}a.png)">`,
    );
    expect(rebaseHtml('<div title="url(/a.png)" style="">', BASE)).toBe(
      '<div title="url(/a.png)" style="">',
    );
  });

  it('rewrites a style element with attributes, over several lines, however it is closed', () => {
    const css = 'a {\n  background: url(/a.png);\n}\nb { x: url(/b.png) }';
    const rebased = `a {\n  background: url(${BASE}a.png);\n}\nb { x: url(${BASE}b.png) }`;
    expect(rebaseHtml(`<style media="print">${css}</style >`, BASE)).toBe(
      `<style media="print">${rebased}</style >`,
    );
    expect(rebaseHtml(`<style>${css}</style><p>url(/c)</p><style>${css}</style>`, BASE)).toBe(
      `<style>${rebased}</style><p>url(/c)</p><style>${rebased}</style>`,
    );
  });

  it("rewrites a script element's own address, never what the script holds", () => {
    expect(rebaseHtml('<script src="/a.js"></script>', BASE)).toBe(
      `<script src="${BASE}a.js"></script>`,
    );
    const script =
      '<script type="module">\n  document.body.innerHTML = \'<a href="/x">x</a>\';\n</script >';
    expect(rebaseHtml(`${script}<a href="/y">y</a>${script}`, BASE)).toBe(
      `${script}<a href="${BASE}y">y</a>${script}`,
    );
    for (const close of ['</script>', '</script  >']) {
      const held = `<script>x = '<a href="/x">';${close}`;
      expect(rebaseHtml(held, BASE), close).toBe(held);
    }
  });
});

describe('rebaseCss', () => {
  it('adds the base path to root addresses in url(), quoted or not', () => {
    const css = '@font-face{src:url("/fonts/a.woff2")}b{x:url(/b.png)}c{x:url( \'/c.png\')}';
    expect(rebaseCss(css, BASE)).toBe(
      `@font-face{src:url("${BASE}fonts/a.woff2")}b{x:url(${BASE}b.png)}c{x:url( '${BASE}c.png')}`,
    );
  });

  it('leaves other addresses and text alone', () => {
    const css = 'a{x:url(data:image/png;base64,AA==);y:url(//cdn.example/a);z:url(b.png)}/* /c */';
    expect(rebaseCss(css, BASE)).toBe(css);
  });
});

describe('servedBody', () => {
  const bytes = (text: string) => Buffer.from(text);

  it('rewrites pages and stylesheets, and nothing else', () => {
    expect(servedBody('posts/a/index.html', bytes('<a href="/">x</a>'), BASE).toString()).toBe(
      `<a href="${BASE}">x</a>`,
    );
    expect(servedBody('404.html', bytes('<a href="/">x</a>'), BASE).toString()).toBe(
      `<a href="${BASE}">x</a>`,
    );
    expect(servedBody('_astro/a.css', bytes('a{x:url(/a)}'), BASE).toString()).toBe(
      `a{x:url(${BASE}a)}`,
    );
    for (const file of ['rss.xml', 'robots.txt', 'fonts/a.woff2', 'mock-image.svg', 'x.json']) {
      const raw = bytes('<a href="/">x</a> url(/a)');
      expect(servedBody(file, raw, BASE)).toBe(raw);
    }
  });

  it('keeps every other byte of a page, in any text', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'grapheme' }), (text) => {
        fc.pre(!/[<>]/.test(text) && !text.includes('url('));
        const page = `<p>${text}</p>`;
        expect(servedBody('a.html', Buffer.from(page), BASE).toString()).toBe(page);
      }),
    );
  });
});
