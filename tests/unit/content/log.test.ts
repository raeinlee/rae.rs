// The log timeline on /about/ (R-CNT-02, ADR-0046).

import { describe, expect, it } from 'vitest';
import { LOG_KINDS } from '../../../src/lib/content/collections.ts';
import { isoDay } from '../../../src/lib/content/dates.ts';
import { type LogKind, timeline } from '../../../src/lib/content/log.ts';

const kinds = Object.fromEntries(LOG_KINDS.map((kind) => [kind, `label for ${kind}`])) as Record<
  LogKind,
  string
>;

const entry = (date: string, title: string, extra: { url?: string; note?: string } = {}) => ({
  date: new Date(date),
  kind: 'talk' as const,
  title,
  ...extra,
});

describe('isoDay', () => {
  it('writes a day as YYYY-MM-DD in UTC, the way YAML reads it', () => {
    expect(isoDay(new Date('2025-03-09'))).toBe('2025-03-09');
    expect(isoDay(new Date('2025-12-31T23:30:00-02:00'))).toBe('2026-01-01');
  });
});

describe('timeline', () => {
  it('puts the newest entry first', () => {
    const days = timeline(
      [entry('2024-01-02', 'b'), entry('2026-05-01', 'c'), entry('2025-07-30', 'a')],
      kinds,
    ).map((e) => e.date);
    expect(days).toEqual(['2026-05-01', '2025-07-30', '2024-01-02']);
  });

  it('orders entries of the same day by title, whatever order they came in', () => {
    const titles = (list: ReturnType<typeof entry>[]) => timeline(list, kinds).map((e) => e.title);
    const same = [entry('2025-01-01', 'beta'), entry('2025-01-01', 'alpha')];
    expect(titles(same)).toEqual(['alpha', 'beta']);
    expect(titles([...same].reverse())).toEqual(['alpha', 'beta']);
    const many = ['delta', 'alpha', 'echo', 'charlie', 'bravo'].map((t) => entry('2025-01-01', t));
    expect(titles(many)).toEqual(['alpha', 'bravo', 'charlie', 'delta', 'echo']);
    const twins = [
      entry('2025-01-01', 'x', { note: 'first' }),
      entry('2025-01-01', 'x', { note: 'second' }),
    ];
    expect(timeline(twins, kinds).map((e) => e.note)).toEqual(['first', 'second']);
  });

  it('words each kind from the copy, and keeps title, address and note', () => {
    const list = LOG_KINDS.map((kind, i) => ({
      ...entry(`2025-01-0${i + 1}`, `title ${kind}`),
      kind,
    }));
    expect(timeline(list, kinds).map((e) => e.kind)).toEqual(
      [...LOG_KINDS].reverse().map((kind) => kinds[kind]),
    );
    expect(
      timeline([entry('2025-02-03', 't', { url: 'https://example.com/', note: 'n' })], kinds),
    ).toEqual([
      { date: '2025-02-03', kind: kinds.talk, title: 't', url: 'https://example.com/', note: 'n' },
    ]);
    expect(timeline([entry('2025-02-03', 't')], kinds)).toEqual([
      { date: '2025-02-03', kind: kinds.talk, title: 't', url: undefined, note: undefined },
    ]);
  });

  it('leaves the list it was given as it was', () => {
    const list = [entry('2024-01-01', 'old'), entry('2025-01-01', 'new')];
    timeline(list, kinds);
    expect(list.map((e) => e.title)).toEqual(['old', 'new']);
  });

  it("keeps a private build's draft mark on the entry, and adds none otherwise (R-PUB-04)", () => {
    const draft = { ...entry('2025-01-01', 'draft'), draft: true };
    const shown = timeline([entry('2024-01-01', 'published'), draft], kinds);
    expect(shown.map((e) => [e.title, e.draft])).toEqual([
      ['draft', true],
      ['published', undefined],
    ]);
    expect(Object.hasOwn(shown[1] as object, 'draft')).toBe(false);
    expect(Object.hasOwn(timeline([{ ...draft, draft: false }], kinds)[0] as object, 'draft')).toBe(
      false,
    );
  });
});
