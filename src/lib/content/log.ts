// The log timeline on /about/ (R-CNT-02, ADR-0046): every log entry, newest first, each kind
// worded from site.yml. Entries of the same day go in title order, by English collation rather
// than the machine's locale, so the page never depends on the order the files were read in (P6).
// Days are written YYYY-MM-DD, in UTC, by the site's shared date helper (ADR-0040). In a private
// build, a draft entry keeps its mark, so the page can show site.yml's draft marker (R-PUB-04).

import type { LOG_KINDS } from './collections.ts';
import { isoDay } from './dates.ts';

export type LogKind = (typeof LOG_KINDS)[number];

export interface LogEntry {
  date: Date;
  kind: LogKind;
  title: string;
  url?: string | undefined;
  note?: string | undefined;
  /** A private build's draft (R-PUB-04). */
  draft?: boolean;
}

export interface TimelineEntry {
  date: string;
  kind: string;
  title: string;
  url: string | undefined;
  note: string | undefined;
  draft?: true;
}

/** The entries newest first, as the page shows them. */
export function timeline(
  entries: readonly LogEntry[],
  kinds: Record<LogKind, string>,
): TimelineEntry[] {
  return [...entries]
    .sort((a, b) => b.date.getTime() - a.date.getTime() || a.title.localeCompare(b.title, 'en'))
    .map((entry) => ({
      date: isoDay(entry.date),
      kind: kinds[entry.kind],
      title: entry.title,
      url: entry.url,
      note: entry.note,
      ...(entry.draft === true ? { draft: true as const } : {}),
    }));
}
