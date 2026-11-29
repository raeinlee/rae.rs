# ADR-0011: HTML validity, links and redaction

- Status: Proposed in the S0.5b PR. Accepted when the owner merges it.
- Date: 2026-11-29
- Slice: S0.5b (`m0/s0.5b-build-output`)

## Context

S0.5b adds three gates that read the built site (§6.1):

- G-HTML: 0 errors from `html-validate` in `dist/**/*.html`.
- G-LINK: 0 broken internal links (`linkinator`). External links get a weekly report that doesn't
  block, which S0.8 schedules.
- G-REDACT: 0 occurrences in `dist/` of an org name whose `orgVisibility` is `redacted`
  (R-CNT-08: HTML, JSON, feeds, OG images and source maps). Redacted is the default (D-10).

All three lock on merge. The spec leaves open which html-validate rules apply, what counts as an
internal link, where work entries are read from, and how "byte for byte" handles the many ways
text can be encoded in HTML, JSON and URLs.

## Decision

### 1. G-HTML

- **Rules:** html-validate 11.23.0's `html-validate:recommended` preset, set in
  `gates/htmlvalidate.json` with `root: true`. html-validate's config schema allows no comment
  field, so this ADR explains the file.
- **Only that file.** The gate validates through html-validate's API with a static config loader,
  so `.htmlvalidate.json` files anywhere else are never read.
- **Every message fails the gate,** warnings included. §6.1 asks for 0 errors; a warning the
  owner never sees is no better.
- **Directives in a page don't count.** A comment such as `<!-- [html-validate-disable-next] -->`
  switches rules off. G-SUPPRESS catches one in source files (ADR-0005), but not in the owner's
  content, which it doesn't read. The gate blanks every directive before validating and reports
  each one as a problem.
- **Files:** every `.html` file in `dist/`, found by the route finder (ADR-0008).

### 2. G-LINK

- **How:** linkinator 8.1.0 serves `dist/` the way Cloudflare does (a directory without its
  trailing slash redirects; `/name` serves `name.html`) and checks every page in `dist/` as a
  starting point. A page that nothing links to, such as the not-found page, is checked too.
- **What counts:** links, images, scripts, stylesheets and other resources, each address once,
  and fragments: a link to `#id` fails if the page has no element with that id.
- **Internal** means this site: `dist/` itself, and the site's own domain. The domain is read
  from the home page's canonical link (R-CNT-05), so canonical and Open Graph URLs, which are
  absolute, are checked against `dist/` before launch, when the domain doesn't serve the site
  yet. Until a canonical link exists, there is no such domain.
- **Two modes in one script,** because it locks now: `links.ts internal` blocks on every PR, and
  `links.ts external` checks only links to other sites, for S0.8's weekly report. In external
  mode fragments aren't checked, since another site's markup can change at any time.
- Feeds, sitemaps and `/posts/<slug>.md` aren't starting points: their links are the same pages'
  addresses, which the pages themselves link to.

### 3. G-REDACT: the names

- **Work entries** are read from `src/content/work/` (the owner's) and `src/content/_mock/work/`
  (mock, §2.3), at any depth, as R-CNT-01 defines them: Markdown, MDX or Markdoc with YAML
  frontmatter, or YAML and JSON data files holding one entry, a list of entries, or entries keyed
  by id. Other files, such as images, are skipped.
- **Redacted** means `orgVisibility` is anything but `"named"`. Missing is redacted (D-10), and
  so is a value the schema (S1.1) will reject, such as a typo.
- **The gate fails** on a work entry it can't read: no frontmatter, invalid YAML or JSON, a
  redacted entry without an `org`, or TOML, which Astro can read but the gate can't. An entry the
  gate can't read is an entry it can't check.
- **It never prints a redacted name.** Its output, its result in `reports/gates/`, and so the
  gate report and CI's artifacts, name the work entry's file and the file in `dist/`, never the
  org.

### 4. G-REDACT: the search

Every file in `dist/` is read, at any depth: HTML, JSON, XML, source maps, scripts, styles,
`_headers` and `_redirects`, and binary files. Each file is read three ways: as UTF-8, as
Latin-1 (so an ASCII name is found inside any binary file), and, for a PNG, the text of its
`tEXt`, `zTXt` and `iTXt` chunks, decompressed. OG images carry their input text there (S2.10,
`docs/plan.md` Assumptions).

A plain byte search would miss a name that the build wrote in another form. So the name and each
reading are both **normalized** before the comparison, and the search finds a superset of what a
byte search finds:

- JavaScript and JSON escapes decoded (`&`, `\u{…}`, `\x26`, `\/`);
- HTML character references decoded, twice for double escaping: numeric ones, and the named ones
  for Latin-1 (`&nbsp;` to `&yuml;`), `&amp;`, `&lt;`, `&gt;`, `&quot;`, `&apos;` and common
  punctuation;
- percent-encoding decoded;
- Unicode NFKC, then lower case;
- every run of white space, hyphens, underscores and plus signs made one space. So a name broken
  across lines by the HTML formatter, written as a slug (`example-studio`), or form-encoded
  (`Example+Studio`) is found.

This can report a name that isn't really there only where the normalized forms match, which for
an org name means the name is effectively there. A name written with no separator between its
words (`examplestudio`) is not found.

### 5. The mock work entry

`src/content/_mock/work/orbital-cartography-guild.md` (`mock: true`) has every R-CNT-01 field and
a fictional org, redacted. Nothing renders it until M1's work pages, so today it gives G-REDACT a
name to search for and the §6.4 patch a name to leak. Its text is placeholder, never the owner's.

### 6. Self-test patches

- **G-REDACT (§6.4):** a new page lists the org of every mock work entry, reading it from the
  entries at build time.
- **G-HTML (stand-in):** a new page where a heading and a paragraph share an id.
- **G-LINK (stand-in):** a new page links to an address with no page.

Each adds one page, so it keeps applying as the code grows. Each also fails G-VIS, which has no
baselines for a new page (ADR-0009); only the named gate is required to fail.

### 7. Dependencies

Both development only. Neither reaches the built site.

| Package | Version | License | Why |
|---|---|---|---|
| `html-validate` | 11.23.0 | MIT | ADR-0001. |
| `linkinator` | 8.1.0 | MIT | ADR-0001. |

G-REDACT reads YAML with `yaml` 2.9.1 (ADR-0004) and decompresses PNG chunks with Node's `zlib`.

## Consequences

- A page with invalid HTML, a broken link, or a missing fragment fails the gauntlet.
- An owner's work entry in a format the gate can't read fails G-REDACT until it is rewritten or
  the gate learns the format through a `gate-change` PR.
- `src/content/work/` holds the redacted names in plain text, as it must, so the repository
  itself is not redacted. Only the built site is.
