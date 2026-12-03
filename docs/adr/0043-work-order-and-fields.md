# ADR-0043: The work list's order, and how a work page shows its fields

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-04
- Slice: S1.3b (`m1/s1.3b-work`)
- Touches: `src/lib/content/work.ts`, `src/pages/work/`, `src/components/Period.astro`, the
  `work` group of `site.yml`.

## Context

R-CNT-02 says `/work/` lists entries "featured first, then newest period first". It doesn't say:

- what "newest period" compares: the start or the end, and where a running period (no `end`)
  goes;
- what the `order` field (R-CNT-01, an integer with no default) does;
- how a period is written on the page;
- whether a field with nothing in it (no stack, no outcomes, no links) is shown empty.

## Decision

1. **Order.** Featured entries first. Within each group, the latest end first, a running period
   counting as the newest; then the latest start; then `order`, lowest first; then the entry's
   id, so the order never depends on how the files were read. `order` is a tie-breaker the owner
   can use when two entries share a period. One pure function, `sortWork`, holds the rule; the
   home page's featured entries (S1.3d) reuse it.
2. **Periods** show the months as the entry writes them, `YYYY-MM`, in `<time>` elements, with
   an en dash between start and end. A running period ends in the word `work.ongoing` from
   `site.yml`. No month names, so no locale formatting and no date library. When S1.3a's
   `src/lib/content/dates.ts` lands, a later slice may move this into it.
3. **Organisation.** A page names the org only when `orgVisibility` is `"named"`; otherwise it
   shows only `orgDescriptor` under the same label (R-CNT-08). Without a descriptor, the build
   stops rather than name the org (the schema already requires one).
4. **Empty fields.** The stack, outcomes and links are left out when the entry has none, along
   with their labels. Role, organisation and period are always present.
5. **Labels.** Every label, the list's title and heading, and the running-period word are a new
   `work` group in `site.yml`. A dev or preview build fills the group from the mock copy until
   the owner writes it; a production build needs it (R-CNT-10).

## Consequences

- The owner must add the `work` group to `src/content/site.yml` before a production build.
- Changing the rule later changes the order of `/work/` and the home page's featured entries;
  the unit tests and `features/site/work.feature` pin it.
