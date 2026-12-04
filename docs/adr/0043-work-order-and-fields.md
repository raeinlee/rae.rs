# ADR-0043: The work list's order, and how a work page shows its fields

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-04
- Slice: S1.3b (`m1/s1.3b-work`)

## Context

R-CNT-02 lists `/work/` "featured first, then newest period first". It doesn't say what "newest
period" compares, where a running period (no `end`) goes, what the `order` field (R-CNT-01)
does, how a period is written, or whether empty fields are shown.

## Decision

1. **Order.** Featured entries first. Within each group: the latest end first, a running period
   counting as the newest; then the latest start; then `order`, lowest first; then the entry's
   id, so the order never depends on how files were read. `order` only breaks ties between equal
   periods. One pure function, `sortWork` in `src/lib/content/work.ts`, holds the rule, and the
   home page's featured entries (S1.3d) reuse it.
2. **Periods** show the months as written, `YYYY-MM`, in `<time>` elements, start – end. A
   running period ends in `work.ongoing` from `site.yml`. No month names, so no locale formatting.
   The schema already checks the `YYYY-MM` form, so a month is shown as written and needs no
   formatter; days elsewhere use the site's one date helper, `dates.ts` (ADR-0040).
3. **Organisation.** A page names the org only when `orgVisibility` is `"named"`; otherwise only
   `orgDescriptor`, under the same label (R-CNT-08). Without a descriptor the build stops rather
   than name the org.
4. **Empty fields.** Stack, outcomes and links are left out, with their labels, when the entry
   has none. Role, organisation and period always show.
5. **Labels**, the list's title and heading, and the running-period word are a new `work` group
   in `site.yml`. Dev and preview builds take it from the mock copy until the owner writes it; a
   production build needs it (R-CNT-10).

## Consequences

The owner must write the `work` group in `src/content/site.yml` before a production build.
