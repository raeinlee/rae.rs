// Dates as the site shows them (ADR-0040): the day, written YYYY-MM-DD, read in UTC. It never
// depends on the build machine's time zone, locale or clock, so builds stay identical (P6).

/** The day of `date` as YYYY-MM-DD, in UTC. Throws a RangeError for an invalid date. */
export function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}
