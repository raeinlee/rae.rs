// The log timeline on /about/ (R-CNT-02, ADR-0046): every log entry, newest first, each kind
// worded from site.yml. Entries of the same day go in title order, so the page never depends on
// the order the files were read in (P6). Days are written YYYY-MM-DD, the way the log records
// them; this folds into the shared date helpers once they land (S1.3a).

import type { LOG_KINDS } from './collections.ts';

export type LogKind = (typeof LOG_KINDS)[number];

export interface LogEntry {
  date: Date;
  kind: LogKind;
  title: string;
  url?: string | undefined;
  note?: string | undefined;
}

export interface TimelineEntry {
  date: string;
  kind: string;
  title: string;
  url: string | undefined;
  note: string | undefined;
}

/** A day as YYYY-MM-DD, in UTC, which is how YAML reads a date. */
export const isoDay = (date: Date): string => date.toISOString().slice(0, 10);

const byTitle = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The entries newest first, as the page shows them. */
export function timeline(
  entries: readonly LogEntry[],
  kinds: Record<LogKind, string>,
): TimelineEntry[] {
  return [...entries]
    .sort((a, b) => b.date.getTime() - a.date.getTime() || byTitle(a.title, b.title))
    .map((entry) => ({
      date: isoDay(entry.date),
      kind: kinds[entry.kind],
      title: entry.title,
      url: entry.url,
      note: entry.note,
    }));
}
