# E9: copy-coverage prototype (findings for S2.2 and S2.3)

**Ran:** 2026-12-07, by an agent, on a scratch copy of `master` (`9402e73`). No tracked file changed.
**Decided:** D-17 stands (G-COPY with a small owner-approved structural allowlist, ADR-0075).
**Used by:** S2.2 (G-COPY), which builds the gate and its allowlist, and S2.3 (the scenarios).

## What was done

1. The mock tree (9 posts, 4 work entries, 6 log entries, the mock `site.yml`) was pseudo-localized:
   every editorial letter became a look-alike letter.
2. The site was built in preview mode.
3. Every visitor-readable text node and attribute was scanned, in the pages, the feeds and the
   JSON-LD.
4. Every word that was not pseudo-localized was classified.
5. Extra runs:
   - the same scan on a normal, un-localized build, to show the scanner reaches the text;
   - a build with empty collections, so the empty states are scanned too;
   - two hard-coded words, as a self-test;
   - G-REDACT on the pseudo build.

## Result

| Run | Words scanned | Not pseudo-localized | Hard-coded copy |
|---|---|---|---|
| Un-localized build | 25,193 | 24,345 (97%) | n/a |
| Pseudo-localized, full mock tree | 25,204 | 229, all structural | **0** |
| Pseudo-localized, empty collections | 918 | 52, all structural | **0** |
| Pseudo-localized, with two hard-coded words | n/a | +4 per page, on 17 pages | **4, all caught** |

- G-REDACT passed on the pseudo build: 2 redacted orgs and no leak. The pseudo-localization
  preserves redaction.
- Every pseudo-localized entry still validated, the 160-character summary limit included.
- Build time was 2.7 s for 17 pages; the scan took 0.13 s. The empty build adds about 3 s.

## The allowlist the gate starts with

The 229 structural words reduce to **6 positional rules and 10 allowlist entries**. The owner
approves the list in the S2.2 PR (D-17).

**Positional rules** (one sentence each in the gate, no word list):

| # | Rule | Why |
|---|---|---|
| R1 | JSON-LD keys, `@type`, `@context` and `@id` aren't scanned; every other string value is | JSON keys and `@type` are structural (§2.3) |
| R2 | Language codes (JSON-LD `inLanguage`, RSS `<language>`) must parse as BCP 47 and aren't scanned as words | They come from the content's `lang` field |
| R3 | RSS `<pubDate>` and `<lastBuildDate>` must match the RFC 822 date grammar and aren't scanned as words | RSS 2.0 requires English day and month abbreviations, derived from the ISO date |
| R4 | In `<annotation encoding="application/x-tex">`, TeX control sequences (`\name`, `\begin{…}`, `\end{…}`) are removed, then the rest is scanned | The annotation is the committed TeX source; its variables are still checked |
| R5 | In `<meta>`, readable keys are scanned (`description`, `og:title`, `og:description`, `og:site_name`, `og:image:alt`, `twitter:title`, `twitter:description`, `twitter:image:alt`); structural keys must match an allowlist value exactly (A1–A4); **an unknown key fails** | Skipping `<meta>` would open a hole, for example `<meta name="keywords">` |
| R6 | Served files other than HTML, feeds and `robots.txt` aren't scanned when listed by path (A11); an unlisted text file fails | `_headers` and `_redirects` aren't served; licences are third-party text |

**Allowlist entries** (kept in `gates/`, each with its reason):

| # | Position | Allowed | Why |
|---|---|---|---|
| A1 | `meta[name=viewport]` | `width=device-width, initial-scale=1`, exactly | Viewport protocol value |
| A2 | `meta[name=color-scheme]` | `light dark`, exactly | CSS colour-scheme keywords |
| A3 | `meta[property=og:type]` | `website`, `article` | Open Graph vocabulary |
| A4 | `meta[name=twitter:card]` | `summary` | Card-type vocabulary |
| A5–A8 | `robots.txt` | `User-agent`, `Allow`, `Disallow`, `Sitemap` | RFC 9309 and Sitemaps directives. `Disallow` isn't emitted today; listing it keeps a robots rule change from being a gate change |
| A9 | `<math>` `<mi mathvariant="normal">` letter run | `mod` | KaTeX's rendering of `\pmod`, an operator name from a committed command |
| A10 | the same position | further KaTeX operator names (`log`, `sin`, `lim`, …), one entry each, **only as the mock tree uses them** | Same reason. Empty today |
| A11 | path | `fonts/OFL.txt` (and `_headers`, `_redirects` if R6 needs them) | The font licence the OFL requires; Cloudflare configuration, never served |

**Expected growth:** M4's verification pages add command lines and protocol names, an estimated
10 to 20 entries (`sha256sum`, `python3`, `curl`, `SHA-256`, `Ed25519`, `OpenTimestamps`, `JCS`,
…). Their prose stays in `site.yml`. The total should stay under 40.

## Design rules the gate must follow

ADR-0075 already states three of the prototype's lessons: the look-alike alphabet, non-Latin
words, and the full plus empty builds. These are the others.

1. **The look-alike alphabet is checked by a unit test.** It needs 52 distinct single code points,
   with `NFKD(x) = x` for each, and `upper(lower[i]) = upper[i]` and `lower(upper[i]) = lower[i]`.
   - The first alphabet failed both checks: KaTeX split precomposed letters such as `ȧ` into `a`
     plus a combining mark, and `Đ` isn't the uppercase of `ɗ`.
2. **Non-Latin words** pass only where they occur verbatim in the prepared mock text: a set lookup.
   The mock tree keeps its CJK, Arabic, Hebrew and Korean text as written, so without this rule a
   hard-coded non-Latin word would pass.
3. **Feeds embed HTML.** `content:encoded` is parsed as HTML and walked like a page, with entities
   decoded. Otherwise `&quot;` and `&#x26;` show up as the words `quot` and `x26`.
4. **KaTeX warns in pseudo mode, and the gate ignores it.** Look-alike letters inside math produce
   `unicodeTextInMathMode` warnings (KaTeX's default `strict: 'warn'`, 11 of them on the mock tree)
   and render as upright `<mtext>`. The build pipeline stays the same in every mode, and G-COPY
   doesn't fail on these warnings.
5. **URLs, `mailto:` links, e-mail addresses and paths are removed before splitting into words.**
   A hard-coded word inside a path-like string (`/ledger`) therefore escapes, so the self-test patch
   must use a plain word.
6. **CSS.** No CSS `content:` string exists today. If one ever does (or `attr(…)`), the gate fails
   on any `content:` string with an ASCII letter, unless it is allowlisted.
7. **`aria-hidden` text is scanned too.** This is conservative and costs nothing today.
8. **The readable attributes form a closed list:** `alt`, `title`, `aria-label`, `aria-description`
   and `placeholder`, plus the `<meta>` keys in R5. Today's `dist/` uses only `title` and
   `aria-label`.
9. **The pseudo projection goes through mdast** (remark), not regular expressions.
10. **Branch coverage depends on the mock tree.** G-COPY sees only the branches the full and empty
    mock trees reach. The mock tree grows with each new branch, as it already does for layout.
11. **G-VIS never uses the pseudo build.** `src/lib/content/log.ts` sorts same-day log entries by
    title with `localeCompare(…, 'en')`, so pseudo-localization can reorder them. G-COPY never
    compares the two builds, so this is harmless to it.

## Not words, so not G-COPY's job: an owner question for S2.2

Two pieces of punctuation are written by code, not by `site.yml`:
- `src/lib/page/meta.ts` joins role and org with `", "`;
- `src/lib/page/title.ts` adds an ellipsis to shortened titles.

A word scan can't see punctuation, so G-COPY doesn't require moving them. Whether they become
`site.yml` templates (for example `"{role}, {org}"`) is the owner's decision. S2.2's PR asks it.

`robots.txt`, written by `src/lib/page/feeds.ts`, is protocol text and is covered by A5–A8.
