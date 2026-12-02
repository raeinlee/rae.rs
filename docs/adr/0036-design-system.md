# ADR-0036: Design system: tokens, fonts and the page shell

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-03
- Slice: S1.2a (`m1/s1.2a-design-system`)
- Records: `docs/plan.md` Q5 (font source), default accepted by the owner on 2026-12-02.
- Replaces: the interim colours of ADR-0009 §2 (`src/styles/base.css`).

## Context

§5 sets the design system: two families (D-3: IBM Plex Sans and IBM Plex Mono), four sizes (13,
16, 20 and 28 px), prose at most 68 characters wide at 1.6 line height, five colour tokens with
light and dark values, a single column with 1 px rules, and no motion. R-NFR-03 asks for
self-hosted, subset WOFF2 with metric-matched fallbacks; R-NFR-04 for 4.5:1 text contrast in
both themes and visible focus; R-NFR-10 for themes that follow `prefers-color-scheme`. The plan
asks for an ADR naming the fonts' source, subset and license.

## Decision

### 1. Fonts

- **Source.** IBM's own GitHub releases: `@ibm/plex-sans@1.3.6` (`ibm-plex-sans.zip`, SHA-256
  `a52bd405930040a6bfdb5c8aff67f1b7205538999986e2186d8f8895ca6a5de1`) and `@ibm/plex-mono@2.5.0`
  (`ibm-plex-mono.zip`, SHA-256
  `6d23f01257663d8cc49a0d64c22ced630b79e0e2a0ac08a0da86e9a38bbc481c`).
- **Subset.** The release's own split WOFF2 files (`fonts/split/woff2/`), committed unmodified
  under `public/fonts/`. IBM splits each style by script. The site takes Latin1, Latin2, Latin3,
  Greek and Pi (punctuation, arrows, maths) for Sans Regular, Italic and SemiBold, and Latin1,
  Latin2, Latin3 and Pi for Mono Regular. Cyrillic is left out (English site, D-12). 19 files,
  288 KB in all. The browser downloads a file only when the page uses a character in its range,
  so an English page loads about 21 KB per style.
- **Why IBM's subsets rather than our own.** Plex is under the SIL Open Font License 1.1 with the
  Reserved Font Name "Plex". The OFL counts subsetting as modification, and a modified version
  can't carry a reserved name. Using IBM's own subsets unchanged keeps the name, needs no
  subsetting tool in the repo, and adds no dependency.
- **License.** `public/fonts/OFL.txt`, the release's `LICENSE.txt` (identical for both families),
  served beside the fonts.
- **`src/styles/fonts.css`** is generated from IBM's CSS for the same files: its unicode ranges
  are kept, and `local()` sources are dropped, so every visitor gets the same files from this site
  and nothing else (R-NFR-03, R-NFR-07). `font-display: swap`. Sans Regular Latin1 and Mono
  Regular Latin1 are preloaded.
- **Metric-matched fallbacks.** `Plex Sans Fallback` (Arial, or Liberation Sans, which has
  Arial's metrics) and `Plex Mono Fallback` (Courier New, or Liberation Mono). `size-adjust` is
  the ratio of the fonts' average advance widths, weighted by English letter frequency, and the
  ascent, descent and line-gap overrides are Plex's `hhea` metrics divided by it: Sans 101.17%,
  101.31%, 27.18%, 0%; Mono 99.98%, 102.52%, 27.5%, 0%. Measured with fontTools 4.69.1 against
  macOS's Arial and Courier New. G-LH measured CLS 0 on `/` and 404.

### 2. Colour tokens

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#fbfbf9` | `#131312` | Page background |
| `--fg` | `#1c1c1a` | `#e6e6e1` | Text, links, focus ring |
| `--muted` | `#5e5e5a` | `#9d9d97` | Secondary text (footer, later metadata) |
| `--rule` | `#dcdcd6` | `#34342f` | 1 px separators |
| `--accent` | `#17803a` | `#4cc76f` | Live cryptographic state only (§5.2); unused until M3 |

- They live in `src/styles/tokens.css`. `tests/unit/design/tokens.test.ts` reads that file and
  checks every **text** token (`--fg`, `--muted`, `--accent`) against `--bg` in both themes,
  with the limit taken from `a11y.textContrast` in `gates/thresholds.json` (4.5). Lowest today:
  light `--accent`, 4.84:1.
- **`--rule` is not checked.** The plan's S1.2a line says "every token pair", but `--rule` never
  colours text, and WCAG's text contrast (1.4.3) doesn't apply to it. Rules separate sections that
  headings and landmarks already separate, so they are decorative, and non-text contrast (1.4.11)
  doesn't apply either. Holding them to 4.5:1 would make them as dark as body text, against
  §5.3's quiet page. The simplest reading consistent with §1.2 and §5: the check covers text.

### 3. Sizes, measure and the page shell

- Sizes in rem (0.8125, 1, 1.25, 1.75 rem: 13, 16, 20 and 28 px at the default size), so text zoom
  scales them. The body column is 68ch wide at 1.6 line height.
- The shell: a header with the site's name, linking to `/`, in mono; main; and the footer, in mono
  at 13 px in `--muted`, separated by 1 px rules in `--rule`. The footer still appears only when it
  has something to say (the mock marker); later slices add to it.
- **A new string, `name`** (the site's name), is required in `site.yml` like every other string
  (ADR-0033): dev and preview builds fall back to the mock twin, and a production build without
  it fails, naming it. The mock twin and the sample site have one; the owner's `site.yml` will
  need one.
- Focus: a 2 px outline in `--fg`, 3 px from the element, on `:focus-visible`. Not `--accent`,
  which is reserved.

## Consequences

- The 24 visual baselines of `/` and 404 change (`snapshot-update`).
- S1.2b adds the scenarios: fonts only from the site, as WOFF2, from at most 2 families; colours
  follow `prefers-color-scheme`; visible focus; main content in every engine.
- Later pages use the tokens and sizes; a new colour means a new token, checked by the same test.
- CJK and other scripts Plex lacks fall back to the system's fonts, at the system's metrics.
