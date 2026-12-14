// Which posts the site lists, and in what order (R-CNT-02, ADR-0040): every post the build read,
// since a post is published by where it is, never by a field (R-PUB-05, ADR-0109), newest first; posts of the same day by their address in English collation, not the machine's
// locale, so every build lists them alike (P6), as the log does (ADR-0046).

interface Dated {
  id: string;
  data: { date: Date };
}

/** The published posts, newest first, as a new list. */
export function publishedNewestFirst<T extends Dated>(posts: readonly T[]): T[] {
  return [...posts].sort(
    (a, b) => b.data.date.getTime() - a.data.date.getTime() || a.id.localeCompare(b.id, 'en'),
  );
}
