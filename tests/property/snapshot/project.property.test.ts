// Properties of projection v1 (whitepaper §4.4.5, D-28, ADR-0079). For generated posts, work
// entries, log entries and site files: line endings, a byte order mark and Unicode normalization
// never change the bytes; control characters and edge whitespace always fail; U+2028 inside a
// body is kept; and projecting a document again gives the same bytes (idempotence). The number
// of cases comes from gates/thresholds.json (unit.propertyRuns).

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { stringify } from 'yaml';
import { LINK_LISTS, REQUIRED } from '../../../src/lib/content/site.ts';
import { ProjectionError, projectSource } from '../../../src/lib/snapshot/project.ts';

const encode = (text: string) => new TextEncoder().encode(text);
const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

/** The projected text, or 'fails' when the projection refuses the source. */
function outcome(path: string, text: string): string {
  try {
    return decode(projectSource(path, encode(text)).bytes);
  } catch (error) {
    if (error instanceof ProjectionError) return 'fails';
    throw error;
  }
}

/** The source path a document is read back from (§4.4.5: JSON is read as YAML). */
const sourcePathOf = (path: string) => path.replace(/\.json$/, '.yml');

/** A YAML double-quoted string that writes every character outside printable ASCII as an escape. */
const q = (value: string) =>
  `"${[...value]
    .map((c) =>
      /^[ -~]$/.test(c) && c !== '"' && c !== '\\'
        ? c
        : `\\u${(c.codePointAt(0) ?? 0).toString(16).padStart(4, '0')}`,
    )
    .join('')}"`;

/** Characters for field values and bodies: letters, accents to compose, CJK, emoji, spaces. */
const CHARS = [
  'a',
  'Z',
  '7',
  ' ',
  '.',
  '-',
  'é',
  'e\u0301',
  '한',
  '中',
  '😀',
  '\u00A0',
  '\u2028',
  '"',
  '#',
  ':',
];
/** Values the schemas accept: not empty and no edge whitespace (D-28). */
const value = fc
  .array(fc.constantFrom(...CHARS), { minLength: 1, maxLength: 30 })
  .map((parts) => parts.join(''))
  .filter((s) => s.trim() === s && s.length > 0);

/** Body lines without HTML or definitions: words, spaces, tabs, U+2028, lists and headings. */
const BODY_CHARS = [
  'a',
  'b',
  ' ',
  '\t',
  '\u2028',
  'é',
  'e\u0301',
  '中',
  '*',
  '#',
  '-',
  '.',
  '\u00A0',
];
const body = fc
  .array(
    fc.array(fc.constantFrom(...BODY_CHARS), { maxLength: 12 }).map((parts) => parts.join('')),
    { maxLength: 6 },
  )
  .map((lines) => lines.join('\n'));

const postSource = fc
  .record({ title: value, summary: value, tags: fc.array(value, { maxLength: 4 }), body })
  .map(
    ({ title, summary, tags, body }) =>
      `---\ntitle: ${q(title)}\nsummary: ${q(summary)}\ndate: 2026-01-20\ntags: [${tags.map(q).join(', ')}]\n---\n${body}`,
  );

const workSource = fc
  .record({
    title: value,
    org: value,
    named: fc.boolean(),
    outcomes: fc.array(value, { maxLength: 5 }),
  })
  .map(
    ({ title, org, named, outcomes }) =>
      `---\ntitle: ${q(title)}\nrole: R\norg: ${q(org)}\norgVisibility: ${named ? 'named' : 'redacted'}\norgDescriptor: ${q(title)}\nperiod:\n  start: 2025-01\noutcomes: [${outcomes.map(q).join(', ')}]\norder: 2\n---\n`,
  );

const logSource = fc
  .record({ title: value, note: fc.option(value, { nil: undefined }) })
  .map(
    ({ title, note }) =>
      `date: 2026-01-15\nkind: oss\ntitle: ${q(title)}\n${note === undefined ? '' : `note: ${q(note)}\n`}`,
  );

/** Every string a site file needs, one letter each: mutation coverage slows every
 * character, so 1,000 runs of the whole mock site.yml timed out (project.test.ts checks it once). */
const SHORT_SITE = stringify(
  REQUIRED.reduce<Record<string, unknown>>((site, path) => {
    const keys = path.split('.');
    const last = keys.pop() as string;
    let node = site;
    for (const key of keys) {
      node[key] ??= {};
      node = node[key] as Record<string, unknown>;
    }
    node[last] = LINK_LISTS.includes(path) ? [{ label: 'é', url: 'u' }] : 'é';
    return site;
  }, {}),
);
/** A comment, a blank line and a block of text, for the line endings to matter inside a value. */
const siteSource = fc
  .array(fc.string({ maxLength: 20 }), { maxLength: 3 })
  .map(
    (extra) =>
      `# 仮\nmock: true\n\n${SHORT_SITE}lines: |\n  é\n\n  한\nextra: [${extra.map(q).join(', ')}]\n`,
  );

const SOURCES = [
  { name: 'post', path: 'posts/p.md', source: postSource },
  { name: 'work entry', path: 'work/w.md', source: workSource },
  { name: 'log entry', path: 'log/l.yml', source: logSource },
  { name: 'site file', path: 'site.yml', source: siteSource },
];

describe('projection v1 properties', () => {
  for (const { name, path, source } of SOURCES) {
    // Each transformation gets the full property run.
    for (const [kind, transform] of [
      ['CRLF', (text: string) => text.replace(/\n/g, '\r\n')],
      ['lone CR', (text: string) => text.replace(/\n/g, '\r')],
      ['a byte order mark', (text: string) => `\uFEFF${text}`],
    ] as const) {
      it(`gives a ${name} the same bytes with ${kind}`, () => {
        fc.assert(
          fc.property(source, (text) => {
            expect(outcome(path, transform(text))).toBe(outcome(path, text));
          }),
        );
      });
    }

    it(`gives a ${name} the same bytes in NFD as in NFC, and writes NFC`, () => {
      fc.assert(
        fc.property(source, (text) => {
          const expected = outcome(path, text.normalize('NFC'));
          expect(outcome(path, text.normalize('NFD'))).toBe(expected);
          expect(expected.normalize('NFC')).toBe(expected);
        }),
      );
    });

    it(`projects a ${name}'s document to the same bytes again`, () => {
      fc.assert(
        fc.property(source, (text) => {
          // Keep the path and bytes together so we only project the original once.
          let document: ReturnType<typeof projectSource>;
          try {
            document = projectSource(path, encode(text));
          } catch (error) {
            if (error instanceof ProjectionError) fc.pre(false);
            throw error;
          }
          const again = projectSource(sourcePathOf(document.path), document.bytes);
          expect(again.path).toBe(document.path);
          expect(again.bytes).toEqual(document.bytes);
        }),
      );
    });

    it(`fails on a ${name} holding a control character other than LF`, () => {
      const control = fc
        .integer({ min: 0, max: 0x9f })
        .filter((c) => c <= 0x1f || c >= 0x7f)
        .filter((c) => c !== 0x0a && c !== 0x0d && c !== 0x09)
        .map((c) => String.fromCodePoint(c));
      fc.assert(
        fc.property(source, control, fc.nat(), (text, c, at) => {
          const i = at % (text.length + 1);
          expect(outcome(path, text.slice(0, i) + c + text.slice(i))).toBe('fails');
        }),
      );
    });
  }

  it('fails on a tab anywhere outside a Markdown body', () => {
    fc.assert(
      fc.property(logSource, fc.nat(), (text, at) => {
        const i = at % (text.length + 1);
        expect(outcome('log/l.yml', `${text.slice(0, i)}\t${text.slice(i)}`)).toBe('fails');
      }),
    );
  });

  it('fails on a post field that begins or ends with U+2028 or other edge whitespace', () => {
    const w = fc.constantFrom(' ', '\u00A0', '\u2028', '\u2029', '\u3000', '\uFEFF', '\u205F');
    fc.assert(
      fc.property(value, w, fc.boolean(), (title, space, atStart) => {
        const field = atStart ? space + title : title + space;
        const text = `---\ntitle: ${q(field)}\nsummary: S\ndate: 2026-01-20\n---\n`;
        expect(outcome('posts/p.md', text)).toBe('fails');
      }),
    );
  });

  it('keeps U+2028 inside a body byte for byte', () => {
    fc.assert(
      fc.property(value, value, (a, b) => {
        const text = `---\ntitle: T\nsummary: S\ndate: 2026-01-20\n---\n${a}\u2028${b}\n`;
        expect(outcome('posts/p.md', text).endsWith(`\n${a}\u2028${b}\n`.normalize('NFC'))).toBe(
          true,
        );
      }),
    );
  });
});
