// What the home page lists (R-CNT-02, Q3, ADR-0055): the latest 5 published posts, and the first
// 3 featured work entries in the work list's order. The orders are the posts list's and the work
// list's own (ADR-0040, ADR-0043); S2.8 turns the posts into the latest 5 blocks.

import { publishedNewestFirst } from './posts.ts';
import { sortWork, type WorkOrderFields } from './work.ts';

export const LATEST_POSTS = 5;
export const FEATURED_WORK = 3;

export function homeLists<
  P extends { id: string; data: { date: Date; draft: boolean } },
  W extends { id: string; data: WorkOrderFields },
>(posts: readonly P[], work: readonly W[]): { latest: P[]; featured: W[] } {
  return {
    latest: publishedNewestFirst(posts).slice(0, LATEST_POSTS),
    featured: sortWork(work)
      .filter((entry) => entry.data.featured)
      .slice(0, FEATURED_WORK),
  };
}
