// Which posts the site lists, and in what order (R-CNT-02, ADR-0040): published posts only,
// newest first, and posts of the same day by their address, so every build lists them alike (P6).

import { describe, expect, it } from 'vitest';
import { publishedNewestFirst } from '../../../src/lib/content/posts.ts';

const post = (id: string, date: string, draft = false) => ({
  id,
  data: { date: new Date(date), draft },
});

describe('publishedNewestFirst', () => {
  it('puts the newest post first', () => {
    const posts = [post('a', '2025-01-01'), post('c', '2026-03-14'), post('b', '2025-06-30')];
    expect(publishedNewestFirst(posts).map((p) => p.id)).toEqual(['c', 'b', 'a']);
  });

  it('orders posts of the same day by their address', () => {
    const posts = [post('b', '2026-01-01'), post('c', '2026-01-01'), post('a', '2026-01-01')];
    expect(publishedNewestFirst(posts).map((p) => p.id)).toEqual(['a', 'b', 'c']);
    const reversed = [post('c', '2026-01-01'), post('a', '2026-01-01'), post('b', '2026-01-01')];
    expect(publishedNewestFirst(reversed).map((p) => p.id)).toEqual(['a', 'b', 'c']);
  });

  it('treats two entries of the same day and address as equal, keeping their given order', () => {
    const first = post('same', '2026-01-01');
    const second = post('same', '2026-01-01');
    expect(publishedNewestFirst([first, second])).toEqual([first, second]);
    expect(publishedNewestFirst([first, second])[0]).toBe(first);
    expect(publishedNewestFirst([second, first])[0]).toBe(second);
    const others = [post('b', '2026-01-01'), second, post('a', '2026-01-01'), first];
    expect(publishedNewestFirst(others).map((p) => p.id)).toEqual(['a', 'b', 'same', 'same']);
    expect(publishedNewestFirst(others).filter((p) => p.id === 'same')[0]).toBe(second);
  });

  it('leaves drafts out', () => {
    const posts = [post('a', '2025-01-01'), post('draft', '2026-01-01', true)];
    expect(publishedNewestFirst(posts).map((p) => p.id)).toEqual(['a']);
  });

  it('keeps the entries it is given, and leaves their list as it was', () => {
    const posts = [post('a', '2025-01-01'), post('b', '2026-01-01')];
    const [first, second] = posts;
    expect(publishedNewestFirst(posts)).toEqual([second, first]);
    expect(posts).toEqual([first, second]);
    expect(publishedNewestFirst([])).toEqual([]);
  });
});
