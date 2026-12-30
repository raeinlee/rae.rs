// The work list's order and the organisation a work page names (R-CNT-02, ADR-0043).

import { describe, expect, it } from 'vitest';
import { shownOrg, sortWork } from '../../../src/lib/content/work.ts';

const entry = (id: string, start: string, end?: string, featured = false, order = 1) => ({
  id,
  data: { featured, order, period: end === undefined ? { start } : { start, end } },
});

const ids = (entries: { id: string }[]) => entries.map((e) => e.id);

describe('sortWork', () => {
  it('puts featured entries first, even when they are older', () => {
    const old = entry('old-featured', '2010-01', '2011-01', true);
    const recent = entry('recent', '2024-01', '2025-01');
    expect(ids(sortWork([recent, old]))).toEqual(['old-featured', 'recent']);
    expect(ids(sortWork([old, recent]))).toEqual(['old-featured', 'recent']);
  });

  it('orders by the latest end, and an entry with no end is the newest', () => {
    const ended = entry('ended', '2020-01', '2023-06');
    const running = entry('running', '2015-01');
    const earlier = entry('earlier', '2021-01', '2022-12');
    expect(ids(sortWork([earlier, ended, running]))).toEqual(['running', 'ended', 'earlier']);
    expect(ids(sortWork([running, ended, earlier]))).toEqual(['running', 'ended', 'earlier']);
  });

  it('breaks a tie on the end with the latest start', () => {
    const long = entry('long', '2018-01', '2023-06');
    const short = entry('short', '2022-01', '2023-06');
    expect(ids(sortWork([long, short]))).toEqual(['short', 'long']);
    expect(ids(sortWork([short, long]))).toEqual(['short', 'long']);
    const a = entry('a', '2018-01');
    const b = entry('b', '2019-01');
    expect(ids(sortWork([a, b]))).toEqual(['b', 'a']);
    expect(ids(sortWork([b, a]))).toEqual(['b', 'a']);
  });

  it('breaks a tie on the whole period with the lowest order, then the id', () => {
    const second = entry('a-second', '2020-01', '2021-01', false, 2);
    const first = entry('z-first', '2020-01', '2021-01', false, 1);
    expect(ids(sortWork([second, first]))).toEqual(['z-first', 'a-second']);
    const b = entry('b', '2020-01', '2021-01');
    const a = entry('a', '2020-01', '2021-01');
    expect(ids(sortWork([b, a]))).toEqual(['a', 'b']);
    expect(ids(sortWork([a, b]))).toEqual(['a', 'b']);
  });

  it('returns a new array and leaves the input as it was', () => {
    const input = [entry('old', '2010-01', '2011-01'), entry('new', '2020-01', '2021-01')];
    const sorted = sortWork(input);
    expect(sorted).not.toBe(input);
    expect(ids(input)).toEqual(['old', 'new']);
  });
});

describe('shownOrg', () => {
  it('names a named organisation', () => {
    expect(shownOrg({ org: 'Org', orgVisibility: 'named', orgDescriptor: 'Desc' })).toBe('Org');
  });

  it('gives only the descriptor of a redacted organisation (R-CNT-08)', () => {
    expect(shownOrg({ org: 'Org', orgVisibility: 'redacted', orgDescriptor: 'Desc' })).toBe('Desc');
  });

  it('refuses a named organisation without a name', () => {
    expect(() => shownOrg({ orgVisibility: 'named', orgDescriptor: 'Desc' })).toThrow(
      'A named organisation needs its name',
    );
  });

  it('refuses a redacted organisation without a descriptor rather than name it', () => {
    expect(() => shownOrg({ org: 'Org', orgVisibility: 'redacted' })).toThrow(
      'A redacted organisation needs a descriptor',
    );
  });
});
