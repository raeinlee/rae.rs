# ADR-0096: The build refuses bad content: prices read as maths, days that don't exist, redacted names elsewhere

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-11
- Slice: S1.11 (`m1/s1.11-content-validation`), QA F2 to F4 (`docs/qa/M1.md`)
- Follows: ADR-0039 (math), ADR-0040 (dates), ADR-0065 (redaction). Amends: ADR-0065 decision 2
  (what the build's own check reads).

## Context

The M1 QA run built a copy of the sample site with hostile files added. Three of them built and
published something wrong:

- F2: `It costs $5 and then $10` built, and showed "5 and then" as maths. R-CNT-07 says the build
  fails, naming the file and line.
- F3: `date: 2026-02-30` built, and the post was published as 2 March. Astro reads an unquoted
  date as a YAML timestamp, and a timestamp rolls a day the month lacks over into the next month,
  before the schema sees it. The schema could not tell 2 March written as `2026-03-02` from one
  written as `2026-02-30`.
- F4: a post naming a redacted work entry's organisation built, and the name was in the post's
  page and the feed. The build's own check (ADR-0065) read only the redacted entry's own fields.
  G-REDACT passed it too, since it looks for the mock content's names.

## Decision

1. **Inline maths followed directly by a digit stops the build.** A remark plugin after
   `remark-math` looks at the character right after each inline maths node. When it is a digit,
   the build stops and lists every such line as `file:line`, and says to write a literal dollar
   as `\$`. Astro renders a Markdown entry's body without its frontmatter and trimmed, so the
   plugin moves each line down by the lines the file has before its body; MDX keeps the file's
   lines, and the same arithmetic gives 0. A file inside the build's folder is named by its path
   from there, any other by its full path.
2. **Strict dates for posts and log entries.** A date is text, `YYYY-MM-DD`, that is a day the
   calendar has (`z.iso.date()`: month lengths and leap years). The collections' loader is
   wrapped so that each entry's data reaches the schema with its `date` as the file writes it:
   the frontmatter, or the YAML file, is read again without timestamps (the `yaml` package
   `site.yml` already uses; no new dependency). A date with a time, or one YAML turns into
   anything but text, is refused. The error names the file and the field `date`. A property test
   checks that every date the schema accepts prints back, through the site's one date formatter,
   as the same text.
3. **A redacted name in any other document stops the build.** Besides the entry's own check, the
   build looks for every redacted organisation's name in every other published document: posts
   (drafts are never published, so they aren't read), log entries, `site.yml` (and, outside
   production, the mock one), and the other work entries, all their text fields, address and
   body. A redacted entry's own `org` field holds its name by design, so it is not read; a named
   entry's `org` is. Names match as in ADR-0065. The error lists each file with its fields, never
   the name. The check runs in the work pages' `getStaticPaths`; Astro collects every route's
   paths before it writes a page.
4. **A failed `pnpm build` leaves no `dist/`.** When a build fails while generating pages, Astro
   leaves its temporary server bundle in `dist/.prerender/`, which holds the content, redacted
   names included. A failed build is never deployed, but its files shouldn't hold what the build
   refused, and a stale `dist/` from an earlier build shouldn't pass for this one. The build
   script removes `dist/` when `astro build` fails, and exits 1.
5. **G-REDACT is unchanged.** Its part of F4 (reading the names from the content it scans) moves
   to the M5 publication gate, which checks the owner's real candidate (owner, 2026-12-10). Until
   then this build check is what stops a real post that names a redacted employer.

## Consequences

- The owner writes a literal dollar as `\$`, a date as `YYYY-MM-DD`, quoted or not, and never a
  date with a time. Every mock and sample date already is.
- An organisation's name that is also a common word, or part of another document by coincidence,
  now fails the build where it is written, not only in G-REDACT (ADR-0065 decision 5). The advice
  stands: write a redacted `org` as its full, distinctive name.
- A failed build exits 1 instead of Astro's own code, and takes any earlier `dist/` with it.
