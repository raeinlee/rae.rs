// Each post's image for link previews (R-CNT-06, ADR-0134), drawn when the site is built.

import { type CollectionEntry, getCollection } from 'astro:content';
import type { APIRoute } from 'astro';
import { ogImage } from '../../lib/og/image.ts';

interface Props {
  post: CollectionEntry<'posts'>;
}

export async function getStaticPaths() {
  return (await getCollection('posts')).map((post) => ({
    params: { slug: post.id },
    props: { post },
  }));
}

export const GET: APIRoute<Props> = async ({ props }) => {
  const { title, lang } = props.post.data;
  const png = await ogImage(title, lang);
  return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } });
};
