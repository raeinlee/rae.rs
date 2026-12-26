// Steps for features/site/og-images.feature (R-CNT-06, ADR-0134), on the served build. A link
// preview runs no page, so the steps read each post's HTML and fetch the image at the address it
// names, asked of the server under test instead of the site's published address. The browser then
// decodes each image. Expected titles come from the post files (§2.3).

import { expect } from '@playwright/test';
import { pngTexts } from '../../../gates/scripts/redact.ts';
import { SITE_ADDRESS } from '../../../src/lib/page/feeds.ts';
import { Then, When } from './fixtures.ts';
import { publishedPosts } from './posts.steps.ts';

interface Preview {
  title: string;
  address: string;
  bytes: Buffer;
  size: number[];
}
let previews: Preview[] = [];

When(
  "a link preview reads every post's page and fetches the image it names",
  async ({ request, visitor }) => {
    previews = [];
    const page = await visitor.open('/posts/');
    for (const { id, title } of publishedPosts()) {
      const html = await (await request.get(`/posts/${encodeURIComponent(id)}/`)).text();
      const address = /<meta property="og:image" content="([^"]+)"/.exec(html)?.[1] ?? '';
      expect(address.startsWith(SITE_ADDRESS), `${id}: ${address}`).toBe(true);
      const path = new URL(address).pathname;
      const response = await request.get(path);
      expect(response.headers()['content-type'], path).toBe('image/png');
      const size = await page.evaluate(async (src) => {
        const image = new Image();
        image.src = src;
        await image.decode();
        return [image.naturalWidth, image.naturalHeight];
      }, path);
      previews.push({ title, address, bytes: await response.body(), size });
    }
    expect(previews.length).toBeGreaterThan(1);
  },
);

Then('each post has an image of its own, 1200 pixels wide and 630 high', () => {
  expect(new Set(previews.map((p) => p.address)).size).toBe(previews.length);
  for (const { address, size } of previews) expect(size, address).toEqual([1200, 630]);
});

Then("each image carries its post's title, whole, and no other text", () => {
  for (const { address, bytes, title } of previews) {
    expect(pngTexts(bytes), address).toEqual([title]);
  }
});
