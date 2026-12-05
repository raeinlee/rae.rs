// The feed (R-CNT-02, R-CNT-05, ADR-0062): every published post, newest first, with its full
// body as the post page shows it, maths and code included. The channel is named and described
// from site.yml (§2.3). No build date is written, so every build writes the same feed (P6).

import { loadRenderers } from 'astro:container';
import { getCollection, render } from 'astro:content';
import { getContainerRenderer } from '@astrojs/mdx/container-renderer';
import rss from '@astrojs/rss';
import type { APIRoute } from 'astro';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadSite } from '../lib/content/site.ts';
import { feedItems, SITE_ADDRESS } from '../lib/page/feeds.ts';

export const GET: APIRoute = async ({ site }) => {
  const copy = loadSite();
  // MDX posts need MDX's renderer; Markdown posts render without one.
  const renderers = await loadRenderers([getContainerRenderer()]);
  const container = await AstroContainer.create({ renderers });
  const items = await feedItems(await getCollection('posts'), async (post) => {
    const { Content } = await render(post);
    return container.renderToString(Content);
  });
  return rss({
    title: copy.name,
    description: copy.description,
    site: site ?? SITE_ADDRESS,
    items,
    customData: `<language>${copy.lang}</language>`,
  });
};
