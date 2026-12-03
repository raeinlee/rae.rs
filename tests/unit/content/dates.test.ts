// Dates as the site shows them (ADR-0040): the day, written YYYY-MM-DD, in UTC, whatever the
// build machine's time zone or clock (P6).

import { describe, expect, it } from 'vitest';
import { isoDay } from '../../../src/lib/content/dates.ts';

describe('isoDay', () => {
  it('writes the day as YYYY-MM-DD, with zero-padded month and day', () => {
    expect(isoDay(new Date('2026-03-04'))).toBe('2026-03-04');
    expect(isoDay(new Date('1999-12-31'))).toBe('1999-12-31');
  });

  it('reads the day in UTC, so a late hour never moves it', () => {
    expect(isoDay(new Date('2026-01-05T23:59:59.999Z'))).toBe('2026-01-05');
    expect(isoDay(new Date('2026-01-05T00:00:00.000Z'))).toBe('2026-01-05');
  });

  it('refuses a date that is not a date', () => {
    expect(() => isoDay(new Date('not a date'))).toThrow(RangeError);
  });
});
