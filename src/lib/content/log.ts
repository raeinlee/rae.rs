// The log timeline on /about/ (R-CNT-02, ADR-0046). Not written yet (red).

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

export function isoDay(_date: Date): string {
  throw new Error('not written yet');
}

export function timeline(
  _entries: readonly LogEntry[],
  _kinds: Record<LogKind, string>,
): TimelineEntry[] {
  throw new Error('not written yet');
}
