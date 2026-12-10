// Every date the build accepts prints back as the day the file wrote (R-CNT-01, ADR-0096; QA F3).
// A post's frontmatter or a log entry's file is read the way Astro reads it, with YAML timestamps
// (so `2026-02-30` would become 2 March), then given back its date as written, and checked by the
// collection's schema. Whatever the schema accepts, the site's date formatter (ADR-0040) prints as
// exactly the text the owner wrote; anything else stops the build. The number of cases comes
// from gates/thresholds.json.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseDocument } from 'yaml';
import { logSchema, postSchema, writtenDate } from '../../../src/lib/content/collections.ts';
import { isoDay } from '../../../src/lib/content/dates.ts';

/** YAML as Astro's content layer parses it (@astrojs/internal-helpers/yaml). */
const astroYaml = (text: string) =>
  parseDocument(text, { customTags: ['timestamp'], merge: true, schema: 'core' }).toJS() as Record<
    string,
    unknown
  >;

const pad = (n: number, width: number) => String(n).padStart(width, '0');

/** Text shaped like a day, YYYY-MM-DD, whether or not the calendar has that day. */
const dayShaped = fc
  .tuple(
    fc.integer({ min: 0, max: 9999 }),
    fc.integer({ min: 0, max: 99 }),
    fc.integer({ min: 0, max: 99 }),
  )
  .map(([y, m, d]) => `${pad(y, 4)}-${pad(m, 2)}-${pad(d, 2)}`);

/** A day the calendar has, written YYYY-MM-DD. */
const realDay = fc
  .date({
    min: new Date('0000-01-01T00:00:00Z'),
    max: new Date('9999-12-31T00:00:00Z'),
    noInvalidDate: true,
  })
  .map(isoDay);

const files = {
  post: (date: string) => `---\ntitle: "T"\nsummary: "S"\ndate: ${date}\n---\n\nBody.\n`,
  log: (date: string) => `date: ${date}\nkind: talk\ntitle: "T"\n`,
};

/** The date the schema makes of a file's date line, or undefined when it rejects it. */
function accepted(kind: keyof typeof files, written: string): Date | undefined {
  const text = files[kind](written);
  const yaml = kind === 'post' ? (/^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? '') : text;
  const data = writtenDate(astroYaml(yaml), text);
  const schema = kind === 'post' ? postSchema.shape.date : logSchema.shape.date;
  const result = schema.safeParse(data.date);
  return result.success ? result.data : undefined;
}

describe('dates as written', () => {
  for (const kind of ['post', 'log'] as const) {
    it(`a ${kind} date the schema accepts prints back as the same YYYY-MM-DD`, () => {
      fc.assert(
        fc.property(dayShaped, (written) => {
          const date = accepted(kind, written);
          if (date !== undefined) expect(isoDay(date)).toBe(written);
        }),
      );
    });

    it(`every day the calendar has is accepted as a ${kind} date`, () => {
      fc.assert(
        fc.property(realDay, (written) => {
          expect(accepted(kind, written)).toBeDefined();
        }),
      );
    });
  }
});
