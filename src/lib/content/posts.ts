// Which posts the site lists, and in what order (R-CNT-02, ADR-0040): published posts only,
// newest first; posts of the same day by their address, so every build lists them alike (P6).

interface Dated {
  id: string;
  data: { date: Date; draft: boolean };
}

const byId = (a: Dated, b: Dated) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** The posts that aren't drafts, newest first, as a new list. */
export function publishedNewestFirst<T extends Dated>(posts: readonly T[]): T[] {
  return posts
    .filter((post) => !post.data.draft)
    .sort((a, b) => b.data.date.getTime() - a.data.date.getTime() || byId(a, b));
}
