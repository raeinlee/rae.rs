// The feed, the sitemap's address and robots.txt (R-CNT-02, R-CNT-05, R-NFR-05; ADR-0062). The
// site's address is set in one place (Q4); the feed lists published posts, newest first, each
// with its full body; robots.txt lets every crawler in and names the sitemap.

import { describe, expect, it } from 'vitest';
import { feedItems, robotsTxt, SITE_ADDRESS, SITEMAP } from '../../../src/lib/page/feeds.ts';

const post = (id: string, date: string, draft = false) => ({
  id,
  data: { title: `Title ${id}`, summary: `Summary ${id}`, date: new Date(date), draft },
});

describe('SITE_ADDRESS', () => {
  it('is an https origin with no path', () => {
    const url = new URL(SITE_ADDRESS);
    expect(url.protocol).toBe('https:');
    expect(url.href).toBe(`${url.origin}/`);
    expect(SITE_ADDRESS).toBe(url.href);
  });
});

describe('feedItems', () => {
  it('lists published posts only, newest first', async () => {
    const posts = [post('a', '2025-01-01'), post('d', '2026-02-01', true), post('c', '2026-01-01')];
    const items = await feedItems(posts, async (p) => `<p>${p.id}</p>`);
    expect(items.map((item) => item.link)).toEqual(['/posts/c/', '/posts/a/']);
  });

  it("gives each item the post's title, date, summary and full body", async () => {
    const items = await feedItems([post('a', '2025-01-01')], async () => '<p>Whole body</p>');
    expect(items).toEqual([
      {
        title: 'Title a',
        link: '/posts/a/',
        pubDate: new Date('2025-01-01'),
        description: 'Summary a',
        content: '<p>Whole body</p>',
      },
    ]);
  });

  it('gives no items when no post is published', async () => {
    expect(await feedItems([post('a', '2025-01-01', true)], async () => '')).toEqual([]);
  });
});

describe('robotsTxt', () => {
  it('allows every crawler and names the sitemap at the site address', () => {
    expect(robotsTxt(new URL('https://example.org/'))).toBe(
      'User-agent: *\nAllow: /\n\nSitemap: https://example.org/sitemap-index.xml\n',
    );
  });

  it('names the sitemap index @astrojs/sitemap writes (ADR-0062)', () => {
    expect(SITEMAP).toBe('sitemap-index.xml');
  });
});
