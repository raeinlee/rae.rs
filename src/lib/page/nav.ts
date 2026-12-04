// The navigation on every page (R-CNT-11, ADR-0055): posts, work and about, in that order. A
// section with no content has no link: posts when no post is published, work when there are no
// entries. The about page always has its bio, a required string, so its link always shows.

import { publishedNewestFirst } from '../content/posts.ts';

export type Section = 'posts' | 'work' | 'about';

export function navSections(
  posts: readonly { id: string; data: { date: Date; draft: boolean } }[],
  work: readonly unknown[],
): Section[] {
  return [
    ...(publishedNewestFirst(posts).length > 0 ? (['posts'] as const) : []),
    ...(work.length > 0 ? (['work'] as const) : []),
    'about',
  ];
}
