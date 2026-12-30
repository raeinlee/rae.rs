// The work pages' rules (R-CNT-02, ADR-0043): the order of the work list, which the home page's
// featured entries reuse, and the organisation a page may name (R-CNT-08).

export interface WorkOrderFields {
  featured: boolean;
  /** Months written YYYY-MM, so comparing them as text compares them as dates. */
  period: { start: string; end?: string | undefined };
  order: number;
}

/** A period with no end is still running, so it ends after every month that has been written. */
const endOf = ({ period }: WorkOrderFields) => period.end ?? '9999-12';

const later = (a: string, b: string) => (a < b ? 1 : a > b ? -1 : 0);

/**
 * Featured entries first, then the newest period first: the latest end, an entry with no end
 * counting as the newest, then the latest start. Entries with the same period go by `order`,
 * lowest first, then by id, so the order never depends on how the files were read.
 */
export function sortWork<T extends { id: string; data: WorkOrderFields }>(
  entries: readonly T[],
): T[] {
  return [...entries].sort(
    (a, b) =>
      Number(b.data.featured) - Number(a.data.featured) ||
      later(endOf(a.data), endOf(b.data)) ||
      later(a.data.period.start, b.data.period.start) ||
      a.data.order - b.data.order ||
      a.id.localeCompare(b.id),
  );
}

/** The organisation a page names: the org itself, or only its descriptor when it is redacted. */
export function shownOrg(data: {
  org?: string | undefined;
  orgVisibility: 'named' | 'redacted';
  orgDescriptor?: string | undefined;
}): string {
  if (data.orgVisibility === 'named') {
    if (data.org === undefined) throw new Error('A named organisation needs its name');
    return data.org;
  }
  if (data.orgDescriptor === undefined) {
    throw new Error('A redacted organisation needs a descriptor');
  }
  return data.orgDescriptor;
}
