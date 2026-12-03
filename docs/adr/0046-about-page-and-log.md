# ADR-0046: The about page's copy and how the log is shown

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-04
- Slice: S1.3c (`m1/s1.3c-about`)
- Touches: `src/lib/content/site.ts`, `src/lib/content/log.ts`, `src/pages/about.astro`.

## Context

R-CNT-02 gives `/about/` a bio and a log timeline, and the plan asks for each entry's kind to be
worded from `site.yml`. The spec doesn't say which strings the page needs, how a log date is
written, what order entries of the same day take, or what the page shows with an empty log.

## Decision

1. **A new group of strings, `about`**, required like every other (ADR-0033): `about.title` (the
   browser tab), `about.heading` (the page's heading), `about.bio`, `about.logHeading` (the log
   section's heading, which also names it for screen readers), and one word per log kind,
   `about.kinds.talk`, `.release`, `.publication`, `.award`, `.oss` and `.milestone`. Dev and
   preview builds fall back to the mock twin for the whole group; a production build without
   them fails, naming each.
2. **The bio is one paragraph** of plain text. A bio in several paragraphs, or with links, is a
   later change if the owner wants one.
3. **Dates are written `YYYY-MM-DD`**, the way the log records them, in a `<time>` element. It
   needs no words, so no copy, and reads the same in every language. When S1.3a's shared date
   helpers land, the log uses them and this choice is revisited there.
4. **Newest first; entries of the same day in title order**, by English collation rather than
   the machine's locale, so the page never depends on the order the files were read in (P6).
5. **An empty log hides the log section** (R-CNT-11). Its scenario arrives with the other empty
   states in S1.3e.

## Consequences

- The owner's `site.yml` needs the `about` group before a production build (S7.2).
- The page adds 12 new G-VIS baselines and no existing one changes.
