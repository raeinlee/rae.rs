// The private preview's warnings about text that would be published but not shown (R-PUB-04,
// ADR-0121). They name the owner's file and line, and never repeat the text. Every file here is a
// TEST fixture.

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PREPARED_ROOT } from '../../../src/lib/content/collections.ts';
import { PREVIEW_FILE } from '../../../src/lib/content/prepare.ts';
import { hiddenText, previewWarnings } from '../../../src/lib/preview/hidden-text.ts';

const HEAD = '---\ntitle: TEST\n---\n';
/** The warnings for a body whose first line is line 4 of its file. */
const found = (body: string) =>
  hiddenText(`${HEAD}${body}`).map(({ line, what }) => `${line} ${what}`);

describe('a footnote nothing on the page refers to', () => {
  it.each([
    ['alone', 'Text.\n\n[^a]: Hidden.\n', ['6 footnote']],
    ['used', 'Text.[^a]\n\n[^a]: Shown.\n', []],
    ['used by a label in another letter case', 'Text.[^A]\n\n[^a]: Shown.\n', []],
    ['defined twice', 'Text.[^a]\n\n[^a]: Shown.\n\n[^a]: Hidden.\n', ['8 footnote']],
    ['used by a shown footnote', 'T.[^a]\n\n[^a]: See.[^b]\n\n[^b]: Shown.\n', []],
    [
      'used only by a hidden footnote',
      'Text.\n\n[^a]: See.[^b]\n\n[^b]: Hidden too.\n',
      ['6 footnote', '8 footnote'],
    ],
    ['used twice, and by itself', 'T.[^a] U.[^a]\n\n[^a]: See.[^a]\n', []],
    ['a reference to no footnote', 'Text.[^a]\n', []],
    ['used only by itself', 'Text.\n\n[^a]: See.[^a]\n', ['6 footnote']],
    ['shown inside a code block', '```\n[^a]: Shown.\n```\n', []],
  ])('%s', (_, body, expected) => {
    expect(found(body)).toEqual(expected);
  });
});

describe("words after a code block's language", () => {
  it.each([
    ['words', 'Text.\n\n```js note to self\ncode\n```\n', ['6 code']],
    ['a language only', '```js\ncode\n```\n', []],
    ['no language', '```\ncode\n```\n', []],
    ['in a list', '- one\n\n  ```js hidden\n  code\n  ```\n', ['6 code']],
  ])('%s', (_, body, expected) => {
    expect(found(body)).toEqual(expected);
  });
});

describe('a link with no text', () => {
  it.each([
    ['empty', '[](https://example.com/hidden)\n', ['4 link']],
    ['a reference', '[ ][a]\n\n[a]: https://example.com/hidden\n', ['4 link']],
    ['only emphasis around nothing', '[<https://example.com>](/x)\n', []],
    ['text', '[text](https://example.com)\n', []],
    ['code', '[`code`](https://example.com)\n', []],
    ['an image', '[![alt](https://example.com/a.png)](https://example.com)\n', []],
    ['maths', '[$x$](https://example.com)\n', []],
    ['a bare address', 'https://example.com\n', []],
  ])('%s', (_, body, expected) => {
    expect(found(body)).toEqual(expected);
  });
});

it('counts lines as the owner sees them, with Windows line ends and blank lines first', () => {
  const file = `${HEAD}\n\n[](https://example.com)\n`;
  expect(hiddenText(file).map(({ line }) => line)).toEqual([6]);
  expect(hiddenText(file.replaceAll('\n', '\r\n')).map(({ line }) => line)).toEqual([6]);
});

describe('the warnings of a private preview', () => {
  const HIDDEN = `${HEAD}[](https://example.com/hidden)\n`;

  function prepared(files: Record<string, string>): string {
    const cwd = mkdtempSync(join(tmpdir(), 'hidden-text-'));
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(cwd, PREPARED_ROOT, path)), { recursive: true });
      writeFileSync(join(cwd, PREPARED_ROOT, path), text);
    }
    return cwd;
  }

  it("name the owner's file, a draft in drafts/, and never the text", () => {
    const cwd = prepared({
      'posts/draft.md': HIDDEN,
      'posts/published.md': HIDDEN,
      'work/entry.md': `${HEAD}Text.\n`,
      'log/item.yml': 'title: "[](x)"\n',
      [PREVIEW_FILE]: JSON.stringify({ drafts: ['posts/draft.md'], mock: [] }),
    });
    const warnings = previewWarnings(cwd, '/TEST/store/content');
    expect(warnings).toEqual([
      expect.stringMatching(/^Warning: \/TEST\/store\/content\/drafts\/posts\/draft\.md, line 4: /),
      expect.stringMatching(/^Warning: \/TEST\/store\/content\/posts\/published\.md, line 4: /),
    ]);
    expect(warnings.join()).not.toContain('example.com');
  });

  it('leave out mock content, which is never published', () => {
    const list = JSON.stringify({ drafts: [], mock: ['posts/mock.md'] });
    const cwd = prepared({ 'posts/mock.md': HIDDEN, [PREVIEW_FILE]: list });
    expect(previewWarnings(cwd, '/c')).toEqual([]);
  });
});
