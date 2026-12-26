// The /og/<slug>.png route (R-CNT-06, ADR-0134). `astro:content` exists only inside a build, so
// this test stands in for it.

import type { APIContext } from 'astro';
import { expect, it, vi } from 'vitest';
import { pngTexts } from '../../../gates/scripts/redact.ts';

const post = { id: 'block-zero', data: { title: 'Mock block zero', lang: 'en' } };
vi.mock('astro:content', () => ({ getCollection: async () => [post] }));

it('answers one image per post, at the post’s own name', async () => {
  const { GET, getStaticPaths } = await import('../../../src/pages/og/[slug].png.ts');
  const paths = await getStaticPaths();
  expect(paths).toEqual([{ params: { slug: 'block-zero' }, props: { post } }]);
  const response = await GET({ props: { post } } as unknown as APIContext<{ post: never }>);
  expect(response.headers.get('content-type')).toBe('image/png');
  expect(pngTexts(new Uint8Array(await response.arrayBuffer()))).toEqual(['Mock block zero']);
});
