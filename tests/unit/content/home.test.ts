// What the home page lists (R-CNT-02, Q3, ADR-0055): the latest 5 published posts, and the first
// 3 featured work entries in the work list's order. The orders themselves are tested with
// publishedNewestFirst and sortWork; this tests only how the home page combines them.

import { describe, expect, it } from 'vitest';
import { homeLists } from '../../../src/lib/content/home.ts';

const post = (id: string, day: number, draft = false) => ({
  id,
  data: { date: new Date(Date.UTC(2026, 0, day)), draft },
});

const work = (id: string, start: string, featured: boolean) => ({
  id,
  data: { featured, order: 1, period: { start } },
});

const ids = (entries: { id: string }[]) => entries.map((e) => e.id);

describe('homeLists', () => {
  it('lists the latest 5 published posts, newest first, without drafts', () => {
    const posts = [1, 2, 3, 4, 5, 6].map((day) => post(`p${day}`, day));
    const draft = post('draft', 9, true);
    expect(ids(homeLists([draft, ...posts], []).latest)).toEqual(['p6', 'p5', 'p4', 'p3', 'p2']);
  });

  it('lists every published post when there are fewer than 5', () => {
    expect(ids(homeLists([post('a', 1), post('b', 2)], []).latest)).toEqual(['b', 'a']);
    expect(homeLists([post('draft', 1, true)], []).latest).toEqual([]);
  });

  it('lists the first 3 featured work entries in the work order, and no other entries', () => {
    const entries = [
      work('plain-newest', '2026-01', false),
      work('f2019', '2019-01', true),
      work('f2023', '2023-01', true),
      work('f2021', '2021-01', true),
      work('f2025', '2025-01', true),
    ];
    expect(ids(homeLists([], entries).featured)).toEqual(['f2025', 'f2023', 'f2021']);
  });

  it('lists only the featured entries when there are fewer than 3', () => {
    const entries = [work('plain', '2026-01', false), work('featured', '2020-01', true)];
    expect(ids(homeLists([], entries).featured)).toEqual(['featured']);
    expect(homeLists([], [work('plain', '2026-01', false)]).featured).toEqual([]);
  });
});
