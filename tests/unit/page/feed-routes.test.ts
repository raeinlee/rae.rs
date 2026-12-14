// The /rss.xml and /robots.txt routes (R-CNT-02, R-CNT-05, R-NFR-05; ADR-0062). Astro's
// `astro:content` and `astro:container` modules exist only inside a build, so this test stands
// in for them and checks what each route answers, with Astro's site address and without one.
// The feed's channel copy comes from site.yml (§2.3), never from this test.

import type { APIContext } from 'astro';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadSite } from '../../../src/lib/content/site.ts';
import { SITE_ADDRESS } from '../../../src/lib/page/feeds.ts';

const posts = [
  { id: 'older', data: { title: 'Older', summary: 'S1', date: new Date('2025-01-01') } },
  { id: 'newer', data: { title: 'Newer', summary: 'S3', date: new Date('2026-01-01') } },
];

const renderToString = vi.fn(async (content: { id: string }) => `<p>Body of ${content.id}</p>`);

vi.mock('astro:content', () => ({
  getCollection: async () => posts,
  render: async (post: { id: string }) => ({ Content: { id: post.id } }),
}));
// A build reads its copy from the content root it prepared; outside a build, the copy is the mock
// tree's site.yml, read the same way (ADR-0109).
vi.mock('../../../src/lib/content/site.ts', async (original) => {
  const site = await original<typeof import('../../../src/lib/content/site.ts')>();
  const { readFileSync } = await import('node:fs');
  const name = 'src/content/_mock/site.yml';
  const data = site.parseYaml(name, readFileSync(name, 'utf8'));
  return { ...site, loadSite: () => ({ ...site.chooseCopy({ name, data }, false), mock: true }) };
});
vi.mock('astro/container', () => ({
  experimental_AstroContainer: { create: async () => ({ renderToString }) },
}));

const context = (site?: string) =>
  ({ site: site ? new URL(site) : undefined }) as unknown as APIContext;

beforeEach(() => {
  renderToString.mockClear();
});

describe('/rss.xml', () => {
  const feed = async (site?: string) => {
    const { GET } = await import('../../../src/pages/rss.xml.ts');
    return (await GET(context(site))).text();
  };

  it('names and describes the channel from the site copy, in its language', async () => {
    const xml = await feed('https://example.org/');
    const copy = loadSite();
    expect(xml).toContain(`<language>${copy.lang}</language>`);
    expect(xml).toContain('<link>https://example.org/</link>');
    for (const text of [copy.name, copy.description]) {
      const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      expect(xml).toContain(escaped);
    }
  });

  it('holds the published posts newest first, each with its rendered body', async () => {
    const xml = await feed('https://example.org/');
    const links = [...xml.matchAll(/<item>.*?<link>(.*?)<\/link>/gs)].map((m) => m[1]);
    expect(links).toEqual(['https://example.org/posts/newer/', 'https://example.org/posts/older/']);
    expect(xml).toContain('Body of newer');
  });

  it("uses the site's address when Astro gives none", async () => {
    expect(await feed()).toContain(`<link>${SITE_ADDRESS}</link>`);
  });
});

describe('/robots.txt', () => {
  const robots = async (site?: string) => {
    const { GET } = await import('../../../src/pages/robots.txt.ts');
    return (await GET(context(site))).text();
  };

  it("names the sitemap at Astro's site address", async () => {
    expect(await robots('https://example.org/')).toContain(
      'Sitemap: https://example.org/sitemap-index.xml',
    );
  });

  it("uses the site's address when Astro gives none", async () => {
    expect(await robots()).toContain(`Sitemap: ${SITE_ADDRESS}sitemap-index.xml`);
  });
});
