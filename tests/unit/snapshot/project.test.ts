// Projection v1 (whitepaper §4.4.5, D-28, ADR-0079): each source file of the publishable tree
// becomes one published document, or the projection fails, naming the file. The sources here are
// TEST data, never the owner's words.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ProjectionError, projectSource } from '../../../src/lib/snapshot/project.ts';

const encode = (text: string) => new TextEncoder().encode(text);
const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

/** The projected document's path and text. */
const project = (path: string, text: string | Uint8Array) => {
  const document = projectSource(path, typeof text === 'string' ? encode(text) : text);
  return { path: document.path, text: decode(document.bytes) };
};

/** Expects the projection to fail with a ProjectionError that names the file and the cause. */
const fails = (path: string, text: string | Uint8Array, cause: RegExp) => {
  let error: unknown;
  try {
    projectSource(path, typeof text === 'string' ? encode(text) : text);
  } catch (caught) {
    error = caught;
  }
  expect(error).toBeInstanceOf(ProjectionError);
  expect((error as Error).name).toBe('ProjectionError');
  expect((error as Error).message.startsWith(`${path}: `)).toBe(true);
  expect((error as Error).message).toMatch(cause);
};

const POST_FIELDS = 'title: A TEST post\nsummary: A TEST summary.\ndate: 2026-01-20\n';
const post = (body = 'Body.\n', fields = POST_FIELDS) => `---\n${fields}---\n${body}`;
/** The front matter a projected post with POST_FIELDS and `extra` JSON fields gets. */
const postHeader = (extra = '') =>
  `---\n{"date":"2026-01-20","lang":"en","summary":"A TEST summary.","tags":[]${extra},"title":"A TEST post"}\n---\n`;

const WORK_FIELDS =
  'title: TEST entry\nrole: TEST role\norg: TEST Org\norgDescriptor: A TEST studio\nperiod:\n  start: 2025-01\norder: 0\n';
const work = (fields = WORK_FIELDS, body = '') => `---\n${fields}---\n${body}`;

const LOG = 'date: 2026-01-15\nkind: talk\ntitle: A TEST talk\n';

const MOCK_SITE = readFileSync('src/content/_mock/site.yml');

describe('paths (§4.4.3, §4.4.5)', () => {
  it('maps each source to its document', () => {
    expect(project('posts/a.md', post()).path).toBe('posts/a.md');
    expect(project('work/a-1.md', work()).path).toBe('work/a-1.md');
    expect(project('log/2026-01-talk.yml', LOG).path).toBe('log/2026-01-talk.json');
    expect(project('site.yml', MOCK_SITE).path).toBe('site.json');
  });

  it('fails on a path outside the publishable tree or an id outside the grammar', () => {
    for (const path of [
      'posts/A.md',
      'posts/a_b.md',
      'posts/-a.md',
      'posts/a-.md',
      'posts/a--b.md',
      'posts/.md',
      'posts/a.mdx',
      'posts/sub/a.md',
      'log/a.yaml',
      'log/a.json',
      'work/a.yml',
      'drafts/posts/a.md',
      'site.yaml',
      'notes.txt',
    ]) {
      fails(path, post(), /not a path of the publishable tree/);
    }
  });
});

describe('text rules', () => {
  it('fails on bytes that are not UTF-8', () => {
    fails('log/a.yml', new Uint8Array([0x74, 0xff, 0x0a]), /not valid UTF-8/);
  });

  it('removes a leading byte order mark', () => {
    expect(project('posts/a.md', `\uFEFF${post()}`).text).toBe(project('posts/a.md', post()).text);
  });

  it('turns CRLF and lone CR into LF', () => {
    const lf = project('posts/a.md', post('Line one\nline two\n\nPara.\n')).text;
    expect(project('posts/a.md', post('Line one\r\nline two\r\n\r\nPara.\r\n')).text).toBe(lf);
    expect(project('posts/a.md', post('Line one\rline two\r\rPara.\r')).text).toBe(lf);
    expect(
      project('posts/a.md', post('Line one\nline two\n\nPara.\n').replace(/\n/g, '\r\n')).text,
    ).toBe(lf);
  });

  it('normalizes to NFC', () => {
    const nfd = post('Cafe\u0301.\n', `${POST_FIELDS}tags: [cafe\u0301]\n`);
    const { text } = project('posts/a.md', nfd);
    expect(text).toBe(`${postHeader().replace('"tags":[]', '"tags":["café"]')}\nCafé.\n`);
    expect(text).toBe(text.normalize('NFC'));
  });

  it('fails on noncharacters U+FFFE and U+FFFF', () => {
    fails('posts/a.md', post('A \uFFFE.\n'), /U\+FFFE/);
    fails('log/a.yml', `${LOG}note: A \uFFFF\n`, /U\+FFFF/);
  });

  it('fails on control characters, naming them', () => {
    fails('posts/a.md', post('A \u0000.\n'), /U\+0000/);
    fails('posts/a.md', post('A \u007F.\n'), /U\+007F/);
    fails('posts/a.md', post('A \u0085.\n'), /U\+0085/);
    fails('posts/a.md', post('A \u009F.\n'), /U\+009F/);
    fails('posts/a.md', post('A \u001B.\n'), /U\+001B/);
    fails('log/a.yml', `${LOG}note: "A \u000B"\n`, /U\+000B/);
  });

  it('allows a tab in a Markdown body only', () => {
    expect(project('posts/a.md', post('A\tb.\n')).text).toContain('\nA\tb.\n');
    fails('posts/a.md', post('Body.\n', `${POST_FIELDS}lang:\ten\n`), /U\+0009/);
    fails('log/a.yml', `${LOG}note:\tx\n`, /U\+0009/);
    fails('site.yml', `${decode(MOCK_SITE)}\nextra:\tx\n`, /U\+0009/);
  });

  it('applies the same rules to characters a YAML escape writes into a value (ADR-0107)', () => {
    fails('log/a.yml', `${LOG}note: "a\\u0085b"\n`, /: note holds U\+0085/);
    fails(
      'posts/a.md',
      post('', POST_FIELDS.replace('A TEST post', '"A\\u007Fb"')),
      /title.*U\+007F/,
    );
    fails('posts/a.md', post('', `${POST_FIELDS}tags: ["a\\tb"]\n`), /tags.*U\+0009/);
    fails('site.yml', `${decode(MOCK_SITE)}\nextra: "\\uFFFF"\n`, /extra.*U\+FFFF/);
    fails('site.yml', `${decode(MOCK_SITE)}\nextra: ["\\uD800"]\n`, /extra.*surrogate/);
    expect(project('log/a.yml', `${LOG}note: "a\\nb"\n`).text).toContain('"note":"a\\nb"');
  });

  it('names the line of a control character', () => {
    fails('posts/a.md', post('One.\n\nA \u0007.\n'), /line 8/);
    fails('posts/a.md', post('Body.\n', `${POST_FIELDS}lang:\ten\n`), /U\+0009 on line 5/);
  });

  it.each([
    ['CRLF', (text: string) => text.replace(/\n/g, '\r\n')],
    ['lone CR', (text: string) => text.replace(/\n/g, '\r')],
    ['a byte order mark', (text: string) => `\uFEFF${text}`],
    ['NFD', (text: string) => text.normalize('NFD')],
  ])('gives the whole mock site.yml the same document with %s', (_kind, transform) => {
    const text = decode(MOCK_SITE).normalize('NFC');
    expect(transform(text)).not.toBe(text);
    expect(project('site.yml', transform(text))).toEqual(project('site.yml', text));
  });
});

describe('source format', () => {
  it('fails without front matter between two --- lines', () => {
    fails('posts/a.md', POST_FIELDS, /front matter/);
    fails('posts/a.md', `--- \n${POST_FIELDS}---\nBody.\n`, /front matter/);
    fails('posts/a.md', `---\n${POST_FIELDS}`, /front matter/);
    fails('posts/a.md', `---\n${POST_FIELDS}----\nBody.\n`, /front matter/);
  });

  it('reads a closing --- at the end of the file without a line feed', () => {
    expect(project('posts/a.md', `---\n${POST_FIELDS}---`).text).toBe(postHeader());
  });

  it('fails on YAML that does not parse, or a duplicate key', () => {
    fails('log/a.yml', `${LOG}title: [\n`, /YAML/);
    fails('log/a.yml', `${LOG}title: Again\n`, /YAML/);
    fails(
      'posts/a.md',
      post('Body.\n', `${POST_FIELDS}title: Again\n`),
      /: the front matter is not valid YAML/,
    );
    fails('site.yml', 'a: [\n', /: the site file is not valid YAML/);
    fails('log/a.yml', 'just text\n', /: the log entry must be a YAML mapping/);
  });

  it('reads YAML 1.2: yes is a string, 1 is a number, and an unquoted date stays text', () => {
    expect(project('posts/a.md', post('', `${POST_FIELDS}tags: [yes]\n`)).text).toContain(
      '["yes"]',
    );
    fails('posts/a.md', post('Body.\n', `${POST_FIELDS}tags: [1]\n`), /tags/);
    expect(project('log/a.yml', LOG).text).toContain('"date":"2026-01-15"');
  });

  it('fails when a value breaks the schema, naming the field', () => {
    fails(
      'posts/a.md',
      post('Body.\n', `${POST_FIELDS}summary2: x\n`),
      /: breaks the schema: \(fields\) .*summary2/,
    );
    fails(
      'work/a.md',
      work(
        `${WORK_FIELDS.replace('order: 0', 'order: x')}links:\n  - label: L\n    url: ftp://x\n`,
      ),
      /links\.0\.url [^;]+; order /,
    );
    fails('posts/a.md', post('Body.\n', 'title: A\ndate: 2026-01-20\n'), /summary/);
    fails('log/a.yml', 'date: 2026-02-30\nkind: talk\ntitle: A\n', /date/);
    fails('log/a.yml', 'date: 2026-01-15\nkind: party\ntitle: A\n', /kind/);
    fails(
      'work/a.md',
      work(WORK_FIELDS.replace('orgDescriptor: A TEST studio\n', '')),
      /orgDescriptor/,
    );
    fails('posts/a.md', '---\n---\nBody.\n', /schema|object/);
  });

  it('fails on a date with a time of day', () => {
    fails(
      'posts/a.md',
      post('Body.\n', POST_FIELDS.replace('2026-01-20', '2026-01-20T10:00:00Z')),
      /date/,
    );
    fails('log/a.yml', LOG.replace('2026-01-15', '"2026-01-15 10:00"'), /date/);
  });

  it('fails on a draft key, whatever its value (R-PUB-05)', () => {
    fails('posts/a.md', post('Body.\n', `${POST_FIELDS}draft: false\n`), /draft/);
    fails('work/a.md', work(`${WORK_FIELDS}draft: true\n`), /draft/);
    fails('log/a.yml', `${LOG}draft: false\n`, /draft/);
    // The site file allows other keys, so only the draft-key check refuses this one.
    fails('site.yml', `${decode(MOCK_SITE)}\ndraft: false\n`, /draft/);
  });
});

/** A YAML double-quoted string that writes every character outside printable ASCII as an escape. */
const q = (value: string) =>
  `"${[...value]
    .map((c) =>
      /^[ -~]$/.test(c) && c !== '"' && c !== '\\'
        ? c
        : `\\u${(c.codePointAt(0) ?? 0).toString(16).padStart(4, '0')}`,
    )
    .join('')}"`;

describe('edge whitespace in field values (D-28)', () => {
  const W = [
    '\u0020',
    '\u00A0',
    '\u1680',
    '\u2000',
    '\u200A',
    '\u2028',
    '\u2029',
    '\u202F',
    '\u205F',
    '\u3000',
    '\uFEFF',
  ];

  it('fails on a value that begins or ends with whitespace, at any depth', () => {
    for (const w of W) {
      fails(
        'posts/a.md',
        post('Body.\n', POST_FIELDS.replace('A TEST post', q(`${w}x`))),
        /: title begins or ends with whitespace/,
      );
      fails('posts/a.md', post('Body.\n', `${POST_FIELDS}tags: [ok, ${q(`x${w}`)}]\n`), /tags/);
      fails('log/a.yml', `${LOG}note: ${q(`${w}x`)}\n`, /note/);
      fails(
        'work/a.md',
        work(`${WORK_FIELDS}links:\n  - label: ${q(`x${w}`)}\n    url: https://example.org/\n`),
        /links/,
      );
      fails(
        'work/a.md',
        work(`${WORK_FIELDS}links:\n  - label: x\n    url: ${q(`https://example.org/${w}`)}\n`),
        /links/,
      );
    }
  });

  it('keeps whitespace inside a value', () => {
    expect(project('log/a.yml', `${LOG}note: "a\u00A0 \u2028b"\n`).text).toContain(
      '"note":"a\u00A0 \u2028b"',
    );
  });

  it('commits site.json strings as written, edge whitespace included', () => {
    const site = `${decode(MOCK_SITE)}\nextra: " kept "\n`;
    expect(project('site.yml', site).text).toContain('"extra":" kept "');
  });
});

describe('the body (D-28)', () => {
  it('removes leading blank lines, and trailing blank lines and line feeds', () => {
    expect(project('posts/a.md', post(' \t\n\n  \nBody.\n\n \t\n\n')).text).toBe(
      `${postHeader()}\nBody.\n`,
    );
    expect(project('posts/a.md', post('Body.')).text).toBe(`${postHeader()}\nBody.\n`);
  });

  it('gives an empty body no body at all', () => {
    expect(project('posts/a.md', post('')).text).toBe(postHeader());
    expect(project('posts/a.md', post('\n \n\t\n')).text).toBe(postHeader());
  });

  it('fails on a body that begins with whitespace once blank lines are gone', () => {
    fails('posts/a.md', post('\n    indented code?\n'), /body begins/);
    fails('posts/a.md', post('\tTabbed.\n'), /body begins/);
    fails('posts/a.md', post('\u00A0Body.\n'), /body begins/);
    fails('posts/a.md', post('\u2028Body.\n'), /body begins/);
  });

  it('fails on a body that ends with whitespace once trailing blank lines are gone', () => {
    fails('posts/a.md', post('Body.  \n'), /body ends/);
    fails('posts/a.md', post('Body.\t\n\n'), /body ends/);
    fails('posts/a.md', post('Body.\u3000\n'), /body ends/);
    fails('posts/a.md', post('Body.\u2029'), /body ends/);
  });

  it('keeps every other whitespace byte for byte', () => {
    const body = 'Hard  \nbreak.\n\n\n- item\n    - nested\n\n\tcode\n\nCJK\u3000space.\n';
    expect(project('posts/a.md', post(body)).text).toBe(`${postHeader()}\n${body}`);
  });
});

describe('Markdown checks', () => {
  it('fails on an HTML comment', () => {
    fails('posts/a.md', post('Text <!-- a private note --> more.\n'), /HTML comment/);
    fails('posts/a.md', post('<!--\nnote\n-->\n\nText.\n'), /HTML comment/);
  });

  it('fails on raw HTML, inline or as a block', () => {
    fails('posts/a.md', post('Text <span>x</span>.\n'), /raw HTML/);
    fails('posts/a.md', post('<div>\nx\n</div>\n'), /raw HTML/);
    fails('work/a.md', work(WORK_FIELDS, 'A <br> break.\n'), /raw HTML/);
  });

  it('names the line of raw HTML', () => {
    fails('posts/a.md', post('One.\n\nTwo <b>x</b>.\n'), /line 8/);
    fails('posts/a.md', post('\n \n\nOne.\n\nTwo <b>x</b>.\n'), /line 11/);
  });

  it('accepts HTML-like text inside code and math', () => {
    const body =
      'Use `<span>` and `<!-- x -->`.\n\n```html\n<div><!-- note --></div>\n```\n\n    <p>indented</p>\n\nMath $a<b>c$ here.\n';
    expect(project('posts/a.md', post(body)).text).toContain('<div><!-- note --></div>');
  });

  it('accepts autolinks and escaped angle brackets', () => {
    expect(project('posts/a.md', post('See <https://example.org/> and \\<b>.\n')).text).toContain(
      '<https://example.org/>',
    );
  });

  it('fails on a link reference definition no link uses', () => {
    fails('posts/a.md', post('Text.\n\n[secret]: https://example.org/private\n'), /secret/);
    fails(
      'posts/a.md',
      post('A [used] link.\n\n[used]: https://example.org/\n[spare]: https://example.org/\n'),
      /spare/,
    );
  });

  it('fails on a second definition of a label, which no link uses, naming its line', () => {
    const body = (second: string) =>
      post(
        `A [ref] link.\n\n[ref]: https://example.org/\n${second}: https://example.org/b "note"\n`,
      );
    for (const second of ['[ref]', '[REF]', '[ ref ]']) {
      expect(() => project('posts/a.md', body(second))).toThrow(
        /has a second link reference definition of \[ ?ref ?\] on line 9, which no link uses/i,
      );
    }
    // The page uses the first definition wherever it stands, so the later one is refused.
    fails(
      'posts/a.md',
      post('[ref]: https://example.org/\n\nA [ref] link.\n\n> [ref]: https://example.org/b\n'),
      /second/,
    );
  });

  it('accepts a definition that a link or an image uses, however the label is written', () => {
    for (const use of ['[x][Ref]', '[Ref][]', '[ref]', '![alt][REF]', '[x][ ref ]']) {
      expect(() =>
        project('posts/a.md', post(`A ${use}.\n\n[ref]: https://example.org/\n`)),
      ).not.toThrow();
    }
  });

  it('treats a footnote as a footnote, not a definition', () => {
    expect(() => project('posts/a.md', post('A note.[^1]\n\n[^1]: The note.\n'))).not.toThrow();
  });
});

describe('posts and work entries', () => {
  it('fills defaults, sorts keys and drops mock', () => {
    const { text } = project('posts/a.md', post('Body.\n', `mock: true\n${POST_FIELDS}`));
    expect(text).toBe(`${postHeader()}\nBody.\n`);
  });

  it('keeps tags in the owner order, without exact duplicates', () => {
    const { text } = project('posts/a.md', post('', `${POST_FIELDS}tags: [b, a, b, A, a]\n`));
    expect(text).toContain('"tags":["b","a","A"]');
  });

  it('keeps lang when given', () => {
    expect(project('posts/a.md', post('', `${POST_FIELDS}lang: ko\n`)).text).toContain(
      '"lang":"ko"',
    );
  });

  it('never writes org for a redacted entry (R-CNT-08)', () => {
    const redacted = project('work/a.md', work()).text;
    expect(redacted).not.toContain('org"');
    expect(redacted).not.toContain('TEST Org');
    expect(redacted).toBe(
      '---\n{"featured":false,"links":[],"order":0,"orgDescriptor":"A TEST studio","orgVisibility":"redacted","outcomes":[],"period":{"start":"2025-01"},"role":"TEST role","stack":[],"title":"TEST entry"}\n---\n',
    );
    expect(project('work/a.md', work(`${WORK_FIELDS}orgVisibility: redacted\n`)).text).toBe(
      redacted,
    );
  });

  it('reads a redacted entry without org, so its document projects again (ADR-0107)', () => {
    const redacted = project('work/a.md', work()).text;
    expect(project('work/a.md', work(WORK_FIELDS.replace('org: TEST Org\n', ''))).text).toBe(
      redacted,
    );
    expect(project('work/a.md', redacted).text).toBe(redacted);
    fails('work/a.md', work(WORK_FIELDS.replace('org: TEST Org', 'org: [1]')), /org/);
    fails(
      'work/a.md',
      work(`${WORK_FIELDS.replace('org: TEST Org\n', '')}orgVisibility: named\n`),
      /org/,
    );
  });

  it('writes org for a named entry, and optional fields only when present', () => {
    const fields =
      'title: T\nrole: R\norg: Named Org\norgVisibility: named\nperiod:\n  start: 2024-02\n  end: 2025-03\nstack: [ts, ts]\noutcomes: [o]\nlinks:\n  - label: L\n    url: https://example.org/\nfeatured: true\norder: 3\nmock: true\n';
    expect(project('work/a.md', work(fields, 'Body.\n')).text).toBe(
      '---\n{"featured":true,"links":[{"label":"L","url":"https://example.org/"}],"order":3,"org":"Named Org","orgVisibility":"named","outcomes":["o"],"period":{"end":"2025-03","start":"2024-02"},"role":"R","stack":["ts","ts"],"title":"T"}\n---\n\nBody.\n',
    );
  });

  it('fails on an order outside the JSON profile', () => {
    fails('work/a.md', work(WORK_FIELDS.replace('order: 0', 'order: -1')), /order/);
    fails('work/a.md', work(WORK_FIELDS.replace('order: 0', 'order: 9007199254740992')), /order/);
    fails('work/a.md', work(WORK_FIELDS.replace('order: 0', 'order: 1.5')), /order/);
  });
});

describe('data documents', () => {
  it('writes a log entry as JCS, with no trailing line feed and no mock', () => {
    expect(
      project('log/a.yml', `mock: true\n${LOG}url: https://example.org/talk\nnote: A note.\n`).text,
    ).toBe(
      '{"date":"2026-01-15","kind":"talk","note":"A note.","title":"A TEST talk","url":"https://example.org/talk"}',
    );
    expect(project('log/a.yml', LOG).text).toBe(
      '{"date":"2026-01-15","kind":"talk","title":"A TEST talk"}',
    );
  });

  it('writes site.json as JCS of the site object, without mock', () => {
    const { text } = project('site.yml', MOCK_SITE);
    expect(text.endsWith('}')).toBe(true);
    const site = JSON.parse(text) as Record<string, unknown>;
    expect(site.mock).toBeUndefined();
    expect(Object.keys(site)).toEqual(Object.keys(site).sort());
    expect(text).toBe(JSON.stringify(site));
  });

  it('fails on a site.yml missing a string the site needs', () => {
    fails('site.yml', 'mock: true\nname: Only a name\n', /missing these strings/);
  });

  it('fails on site values outside the JSON profile', () => {
    const base = decode(MOCK_SITE);
    fails('site.yml', `${base}\nextra: ~\n`, /extra/);
    fails('site.yml', `${base}\nextra: 1.5\n`, /extra/);
    fails('site.yml', `${base}\nextra: -1\n`, /extra/);
    fails('site.yml', `${base}\nextra: [9007199254740992]\n`, /extra/);
    fails('site.yml', `${base}\nextrá: x\n`, /: extrá is a key/);
    fails('site.yml', `${base}\náxtra: x\n`, /: áxtra is a key/);
    fails('site.yml', `${base}\nextra: { a: { b: null } }\n`, /: extra\.a\.b must be/);
    fails('site.yml', base.replace('mock: true', 'mock: "yes"'), /mock/);
    fails('site.yml', '- a list\n', /object/);
  });

  it('keeps site integers within the profile', () => {
    expect(
      project('site.yml', `${decode(MOCK_SITE)}\nextra: [0, 9007199254740991, true]\n`).text,
    ).toContain('"extra":[0,9007199254740991,true]');
  });
});
