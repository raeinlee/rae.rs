// A redacted name is found as a reader sees it (R-CNT-08, ADR-0149): formatting inside it,
// characters nobody sees and another letter case don't hide it. Organisations here are fictional.

import { describe, expect, it } from 'vitest';
import {
  checkNamesElsewhere,
  checkRedaction,
  namingFields,
} from '../../../src/lib/content/redaction.ts';
import { shownTexts } from '../../../src/lib/content/shown-text.ts';

const ORG = 'Gullwing Kite Assembly';

const work = (org: string, body: string, outcome = 'An outcome') => ({
  id: 'scenario-entry',
  filePath: 'work/scenario-entry.md',
  body,
  data: {
    title: 'A title',
    role: 'A role',
    org,
    orgVisibility: 'redacted' as const,
    orgDescriptor: 'Fictional kite makers',
    stack: [],
    outcomes: [outcome],
    links: [],
  },
});
const clean = (org = ORG) => work(org, 'A body that names nobody.');
const post = (body: string, title = 'A post') => ({
  id: 'a-post',
  filePath: 'posts/a-post.md',
  body,
  data: { title },
});
const inPost =
  (body: string, org = ORG) =>
  () =>
    checkNamesElsewhere([clean(org)], [post(body)]);

const WRITTEN: [string, string][] = [
  ['one word in bold', 'At Gullwing **Kite** Assembly.'],
  ['part of a word in bold', 'At Gull**wing** Kite Assembly.'],
  ['one word in italics', 'At Gullwing _Kite_ Assembly.'],
  ['one word struck out', 'At Gullwing ~~Kite~~ Assembly.'],
  ['one word linked', 'At Gullwing [Kite](https://example.org/) Assembly.'],
  ['one word linked by reference', 'At Gullwing [Kite][k] Assembly.\n\n[k]: https://example.org/'],
  ['one word as code', 'At Gullwing `Kite` Assembly.'],
  ['one word as maths', 'At Gullwing $Kite$ Assembly.'],
  ['a backslash line break', 'At Gullwing\\\nKite Assembly.'],
  ['a line break in a quotation', '> At Gullwing\n> Kite Assembly.'],
  ['a backslash escape', 'At Gullwing\\-Kite Assembly.'],
  ['a named reference the source check does not know', 'At Gullwing&ensp;Kite Assembly.'],
  ['a footnote mark inside it', 'At Gullwing Kite[^1] Assembly.\n\n[^1]: A note.'],
  ['formatting inside a footnote', 'A note.[^1]\n\n[^1]: At Gullwing **Kite** Assembly.'],
  ['formatting in a table', '| Where |\n| --- |\n| Gullwing **Kite** Assembly |'],
  ['formatting in an alt text', '![Gullwing **Kite** Assembly](https://i.ytimg.com/vi/a/b.jpg)'],
  ['an image for one word', 'At Gullwing ![Kite](https://i.ytimg.com/vi/a/b.jpg) Assembly.'],
  ['an escape in a link title', '[a](https://example.org/ "Gullwing\\-Kite Assembly")'],
  ['an escape in a link address', '[a](https://example.org/gullwing\\-kite-assembly)'],
  ['a soft hyphen', 'At Gull\u00ADwing Kite Assembly.'],
  ['a soft hyphen as a reference', 'At Gull&shy;wing Kite Assembly.'],
  ['a zero-width joiner', 'At Gull\u200Dwing Kite Assembly.'],
  ['a zero-width space inside a word', 'At Gull\u200Bwing Kite Assembly.'],
  ['an invisible character between two spaces', 'At Gullwing \u2060 Kite Assembly.'],
  ['a direction mark', 'At Gullwing \u200EKite Assembly.'],
];

describe('a redacted name in a post', () => {
  it.each(WRITTEN)('is found with %s', (_, body) => {
    expect(inPost(body)).toThrow('  - posts/a-post.md: body');
  });

  it('is found as it is written, where the page shows it otherwise', () => {
    expect(inPost('```text Gullwing Kite Assembly\nx\n```')).toThrow('posts/a-post.md: body');
  });

  it('is found in any letter case, where one letter becomes two', () => {
    expect(inPost('At GROSSE STRASSE.', 'Große Straße')).toThrow('posts/a-post.md: body');
    expect(inPost('At Große Straße.', 'GROSSE STRASSE')).toThrow('posts/a-post.md: body');
  });

  it('is found with the apostrophes and quotation marks typed or set', () => {
    for (const [name, text] of [
      ["Gull's Kites", 'At Gull’s Kites.'],
      ['Gull’s Kites', "At Gull's Kites."],
      ['The ‘Gull’ Kites', "At The 'Gull' Kites."],
      ['The “Gull” Kites', 'At The "Gull" Kites.'],
    ] as const) {
      expect(inPost(text, name)).toThrow('posts/a-post.md: body');
    }
  });

  it('is found when it holds a character reference itself', () => {
    expect(inPost('At Gull&amp;amp;amp;Kite.', 'Gull&amp;amp;amp;Kite')).toThrow('a-post.md: body');
  });

  it('is found in a field that is not Markdown', () => {
    const titled = post('A body.', 'Gull\u00ADwing Kite Assembly');
    expect(() => checkNamesElsewhere([clean()], [titled])).toThrow('posts/a-post.md: title');
  });

  it('is not seen in part of the name, or in words that only share its letters', () => {
    expect(inPost('A **kite** for Gullwing, without assembly.')).not.toThrow();
    expect(inPost('GullwingKiteAssembly')).not.toThrow();
    expect(inPost('A **kite**.\n\n- one\n- `two`\n\n$$\nx\n$$')).not.toThrow();
  });
});

describe("a redacted name in the entry's own body", () => {
  it('is found with one word in bold, and the error never prints it', () => {
    const own = () => checkRedaction([work(ORG, 'At Gullwing **Kite** Assembly.')]);
    expect(own).toThrow('  - work/scenario-entry.md: body');
    expect(own).not.toThrow(/gullwing/i);
  });

  it('is found in a field with an invisible character', () => {
    const own = work(ORG, 'A body.', 'Led Gull\u00ADwing Kite Assembly');
    expect(() => checkRedaction([own])).toThrow('work/scenario-entry.md: outcomes');
  });
});

describe('a document without a body', () => {
  it('has no body to look in, whatever is looked for', () => {
    expect(namingFields({ data: {} }, [''])).toEqual([]);
    expect(namingFields({ data: {}, body: '' }, [''])).toEqual(['body']);
  });
});

describe('shownTexts', () => {
  it('gives the text of the page, blocks apart, then what sits outside it', () => {
    expect(
      shownTexts('One **two**\\\nthree\n\n- ![four](https://a.example/5 "six")\n- [7](/8)'),
    ).toEqual(['One two\nthree\nfour\n7\n', 'https://a.example/5', 'six', '/8']);
  });
});
