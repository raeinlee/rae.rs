// Text containment (whitepaper §6.1, ADR-0152): what a candidate commits, a visitor can read.

import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { unshownText } from '../scripts/rendered.ts';
import { write } from './publication-store.ts';

const document = (path: string, text: string) => ({ path, bytes: new TextEncoder().encode(text) });
const site = (files: Record<string, string>) => {
  const dist = mkdtempSync(join(tmpdir(), 'rendered-'));
  for (const [path, text] of Object.entries(files)) write(join(dist, path), text);
  return dist;
};
const post = (fields: object, body = '') =>
  document('posts/a.md', `---\n${JSON.stringify(fields)}\n---\n${body && `\n${body}\n`}`);
const page = (html: string) => site({ 'posts/a/index.html': html });

describe('a post or work entry', () => {
  it('passes when every field and every line is on its page, however it is marked up', () => {
    const body = [
      'One **bold** word -- and "quotes" & `a < b`.',
      '',
      '![A harbour](https://x.example/a.png "At dawn")',
      '',
      '```js',
      'const a = 1;',
      'let b;',
      '```',
      '',
      '$x^2$',
    ].join('\n');
    const html = `<meta name="description" content="Its summary"><h1>A &amp; B</h1><time>2026-01-01</time>
      <p>One <strong>bold</strong> word – and “quotes” &amp; <code>a &lt; b</code>.</p>
      <img alt="A harbour" title="At dawn"><pre><span>const</span> a = <span>1</span>;
      <span>let</span> b;</pre><math><annotation>x^2</annotation></math>`;
    const fields = { title: 'A & B', summary: 'Its summary', date: '2026-01-01', lang: 'en' };
    expect(unshownText([post(fields, body)], page(html))).toEqual([]);
  });

  it('names each field and line the page does not show, never the text', () => {
    const fields = { title: 'Shown', summary: 'Secret one', tags: ['Secret two', 'Secret three'] };
    const found = unshownText([post(fields, 'Shown.\n\nSecret four.')], page('<h1>Shown.</h1>'));
    expect(found).toEqual([
      'posts/a.md: summary is published, but posts/a/index.html does not show it.',
      'posts/a.md: tags is published, but posts/a/index.html does not show it.',
      'posts/a.md: line 7 is published, but posts/a/index.html does not show it.',
    ]);
    expect(found.join()).not.toContain('Secret');
  });

  it('leaves out what the preview warned about and the owner may publish (ADR-0121)', () => {
    const body =
      'Text[^a].\n\n```js words after it\ncode\n```\n\n[^a]: Shown note.\n\n[^b]: Hidden note.';
    expect(unshownText([post({}, body)], page('<p>Text.</p>code<p>Shown note.</p>'))).toEqual([]);
    expect(unshownText([post({}, body)], page('<p>Text.</p>code'))).toEqual([
      'posts/a.md: line 11 is published, but posts/a/index.html does not show it.',
    ]);
  });

  it('wants the descriptor of a redacted organisation, not of a named one', () => {
    const work = (orgVisibility: string) =>
      document(
        'work/a.md',
        `---\n${JSON.stringify({ orgVisibility, orgDescriptor: 'A press' })}\n---\n`,
      );
    const dist = site({ 'work/a/index.html': '<h1>Work</h1>' });
    expect(unshownText([work('named')], dist)).toEqual([]);
    expect(unshownText([work('redacted')], dist)).toHaveLength(1);
  });

  it('fails a document without a page', () => {
    expect(unshownText([post({ title: 'A' })], site({ 'index.html': '' }))).toEqual([
      'posts/a.md is published, but has no page posts/a/index.html.',
    ]);
  });
});

describe('a log entry and site.json', () => {
  it('looks for a log entry on /about/', () => {
    const entry = document('log/a.json', '{"kind":"talk","note":"A note","title":"A talk"}');
    expect(unshownText([entry], site({ 'about/index.html': '<p>A talk</p>' }))).toEqual([
      'log/a.json: note is published, but about/index.html does not show it.',
    ]);
  });

  it('fails a private note under a key the site does not know, which /site.json would publish', () => {
    const copy = {
      name: 'Nowhere, but the site reads this key',
      home: { torus: { caption: 'On the home page' } },
      verify: { extra: 'In a script' },
      todo: { later: 'Ask about the contract' },
      homeSections: { contactLinks: [{ label: 'Mail', note: 'A private aside' }] },
    };
    const dist = site({
      'index.html': '<p>On the home page</p><a>Mail</a>',
      '_astro/v.js': 'x("In a script")',
      'site.json': JSON.stringify(copy),
    });
    expect(unshownText([document('site.json', JSON.stringify(copy))], dist)).toEqual([
      'site.json: todo.later is published, but the site does not show it.',
      'site.json: homeSections.contactLinks.note is published, but the site does not show it.',
    ]);
  });
});
