// The build's own redaction check (R-CNT-08, D-10; ADR-0065): a redacted organisation's name in its
// own entry's fields or file name stops the build, naming the file and the fields, never the name.
// Organisations here are fictional.

import { describe, expect, it } from 'vitest';
import { checkRedaction, leakedFields, redactionKey } from '../../../src/lib/content/redaction.ts';

const ORG = 'Gullwing Kite Assembly';

const entry = (fields: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({
  id: 'scenario-entry',
  filePath: 'src/content/_mock/work/scenario-entry.md',
  body: 'A body that names nobody.',
  ...extra,
  data: {
    title: 'A title',
    role: 'A role',
    org: ORG,
    orgVisibility: 'redacted' as 'named' | 'redacted',
    orgDescriptor: 'Fictional kite makers',
    stack: ['TypeScript'],
    outcomes: ['An outcome'],
    links: [{ label: 'A link', url: 'https://example.org/' }],
    ...fields,
  },
});

describe('redactionKey', () => {
  it('folds letter case, compatibility forms and runs of separators into one space', () => {
    expect(redactionKey('  Gullwing--Kite__Assembly+\n\tNOW ')).toBe('gullwing kite assembly now');
    expect(redactionKey('ｇｕｌｌｗｉｎｇ')).toBe('gullwing');
    expect(redactionKey('a​b')).toBe('a b');
  });

  it('decodes numeric character references, decimal and hexadecimal, in either case', () => {
    expect(redactionKey('&#71;ull&#x77;ing&#X4B;')).toBe('gullwingk');
  });

  it('decodes the named references for markup and spaces', () => {
    expect(redactionKey('a&amp;b&lt;c&gt;d&quot;e&apos;f&nbsp;g')).toBe('a&b<c>d"e\'f g');
  });

  it('decodes references twice, so a doubly escaped name is found', () => {
    expect(redactionKey('Gullwing&amp;#32;Kite')).toBe('gullwing kite');
  });

  it('keeps references it does not know, and code points past Unicode, as written', () => {
    expect(redactionKey('&copy; &#x110000; &#1114112;')).toBe('&copy; &#x110000; &#1114112;');
    expect(redactionKey('&#x10FFFF;')).toBe('\u{10FFFF}');
  });

  it('decodes percent-encoding, and keeps a broken sequence as written', () => {
    expect(redactionKey('Gullwing%20Kite%2BAssembly')).toBe('gullwing kite assembly');
    expect(redactionKey('%E6%98%9F and %E6%98')).toBe('星 and %e6%98');
  });
});

describe('leakedFields', () => {
  it('finds nothing in an entry that does not repeat its name', () => {
    expect(leakedFields(entry())).toEqual([]);
  });

  it('never looks at a named entry', () => {
    expect(leakedFields(entry({ orgVisibility: 'named', title: ORG }))).toEqual([]);
  });

  it('names each field that contains the name, in any case or encoding', () => {
    const leaky = entry(
      {
        title: `${ORG.toUpperCase()}: a title`,
        role: `Pilot for ${ORG.replaceAll(' ', '&#32;')}`,
        orgDescriptor: `Also known as ${ORG.toLowerCase().replaceAll(' ', '-')}`,
        stack: ['Go', `${ORG.replaceAll(' ', '_')} CLI`],
        outcomes: ['First', `Flew for ${ORG}.`],
        links: [{ label: 'Site', url: `https://example.org/${encodeURIComponent(ORG)}` }],
      },
      { id: 'gullwing-kite-assembly', body: `Names ${ORG.split(' ').join('\n')} in the body.` },
    );
    expect(leakedFields(leaky)).toEqual([
      'address',
      'title',
      'role',
      'orgDescriptor',
      'stack',
      'outcomes',
      'links',
      'body',
    ]);
  });

  it("checks a link's label as well as its address", () => {
    const links = [{ label: `About ${ORG}`, url: 'https://example.org/' }];
    expect(leakedFields(entry({ links }))).toEqual(['links']);
  });

  it('accepts an entry with no descriptor, no body and no lists', () => {
    const bare = entry(
      { orgDescriptor: undefined, stack: [], outcomes: [], links: [] },
      { body: undefined },
    );
    expect(leakedFields(bare)).toEqual([]);
  });

  it('finds a CJK, right-to-left or emoji name', () => {
    for (const org of ['星図ギルド 🛰️', 'تعاونية أدوات المد والجزر']) {
      expect(leakedFields(entry({ org, outcomes: [`Worked for ${org}`] }))).toEqual(['outcomes']);
    }
  });
});

describe('checkRedaction', () => {
  it('passes when no entry repeats its redacted name', () => {
    expect(() =>
      checkRedaction([entry(), entry({ orgVisibility: 'named', title: ORG })]),
    ).not.toThrow();
  });

  it("names each leaking entry's file and fields on one line, and never the name", () => {
    const first = entry({ title: ORG, outcomes: [ORG] });
    const second = entry({ role: ORG }, { filePath: undefined, id: 'second' });
    let message = '';
    try {
      checkRedaction([first, entry(), second]);
    } catch (error) {
      message = String(error);
    }
    const lines = message.split('\n');
    expect(lines).toContain('  - src/content/_mock/work/scenario-entry.md: title, outcomes');
    expect(lines).toContain('  - second: role');
    expect(lines.filter((line) => line.startsWith('  - '))).toHaveLength(2);
    expect(message).toContain('R-CNT-08');
    expect(message).toContain('address is the file name');
    expect(redactionKey(message)).not.toContain(redactionKey(ORG));
  });
});
