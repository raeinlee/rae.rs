# ADR-0134: OG images, drawn by Takumi from the title alone

- Status: Proposed in the S4.8 PR (`m4/s4.8-og-images`). Accepted when the owner merges it.
- Date: 2026-12-26
- Requirements: R-CNT-06, R-CNT-08 (neither changes)
- Change: none to the whitepaper
- Builds on: ADR-0036 (the site's fonts), ADR-0063 (page metadata), ADR-0133 (the build's time is a
  budget)
- New dependency: `@takumi-rs/core` (P9)

## Context

Each post needs a 1200×630 image made at build time, showing its title and no block data. R-CNT-06 leaves
the tool to an ADR. Almost every CI job repeats `pnpm build`, so its time matters most. The image must be
the same, byte for byte, in every build, with no network. That rules out the machine's own fonts, which
differ between the owner's Mac, CI and Cloudflare.

## The candidates

Measured on 2026-12-26 on an Apple M1 Pro: the nine mock titles, in one Node process, fonts included.

| Tool | Time | Output | License | Size (Linux x64) |
|---|---|---|---|---|
| **`@takumi-rs/core` 2.23.2** | **0.16 s** | Wraps, clamps, shapes and orders both directions. Reads the site's WOFF2 files. Never uses system fonts. | MIT or Apache-2.0 | 9.7 MB |
| `@napi-rs/canvas` 1.2.1 (Skia) | 0.56 s | As good, but no wrapping: we would write it. Took emoji from macOS's own font, so its output depends on the machine. | MIT | 36 MB |
| `sharp` 0.35.5 (already here, through Astro) | 9.3 s the first time, about 5 ms an image after | Chooses fonts through the system's font list; the long unbroken title failed. | Apache-2.0 | none added |
| `@resvg/resvg-js` 2.6.2 | not comparable | Drew no text: it can't read WOFF2. No wrapping either. | MPL-2.0 | 4.4 MB |

`satori` was not run: it reads no WOFF2, doesn't order right-to-left text, and needs a second tool to turn
its SVG into a PNG.

## Decision

1. **Takumi, pinned to 2.23.2.** It is a build tool: no code of it reaches a visitor. 2.24.0 came out on the
   day of this decision, so we took the version before it. It brings one package of its own
   (`@takumi-rs/helpers`), a native file per platform, and no install script.
2. **The design:** the title alone, in the site's heading face (IBM Plex Sans SemiBold) and its light
   colours, read from `tokens.css`. Titles up to 100 columns (a Chinese, Japanese or Korean character is
   two) are 64 px on at most 5 lines; longer ones are 48 px on at most 7, and end in an ellipsis if they
   still don't fit. A title whose first letter is Arabic or Hebrew starts from the right, as on the page.
3. **Fonts for other scripts, committed under `src/assets/og-fonts/`** and never published in `dist/`. All are
   under the SIL Open Font License 1.1 and unmodified, from npm:

   | Files (SemiBold) | Source |
   |---|---|
   | IBM Plex Sans JP | `@ibm/plex-sans-jp` 3.0.0 |
   | IBM Plex Sans SC, KR, Arabic, Hebrew | `@ibm/plex-sans-sc`, `-kr`, `-arabic`, `-hebrew` 1.1.0 |
   | Noto Emoji (one colour) | `@fontsource/noto-emoji` 6.0.0 |

   They are 7.5 MB in all. The packages themselves are 18 to 124 MB each for the Asian fonts, which every CI
   job would install. A build loads only the fonts its titles use.
4. **Chinese characters** use Japanese letterforms, or Chinese ones when the post's `lang` is `zh`; what the
   first font lacks comes from the other.
5. **The address is `/og/<slug>.png`,** named in `og:image` on the post's page with its size and the title as
   its text alternative. Other pages have none: R-CNT-06 asks for posts only.
6. **The title is also written into the PNG** (an uncompressed `iTXt` chunk), whole even when the picture cuts
   it, so G-REDACT, which can't read pixels, searches it.

## Consequences

- `pnpm build` takes about 0.14 s longer on the mock site (medians of 8 builds each, alternating: 1.62 s
  before, 1.76 s after). Most of it is loading the Asian fonts once; an image takes about 4 ms.
- The repository grows by 7.5 MB, once.
- Traditional Chinese has no font of its own, so a rare character may be missing. So does any script not
  listed, such as Cyrillic or Thai. A missing character shows as an empty box in the image; the page is not
  affected. Adding a script is one font file and one line.
- Upgrading Takumi or a font may change every image's bytes. Nothing signed covers them: the snapshot covers
  documents, not images.
- A post's Twitter card is `summary_large_image`, so X shows the whole image; a page without an image keeps
  `summary`. ADR-0063 §5 planned the large card for when the images arrived. The accepted scenario in
  `features/site/metadata.feature` changed with it, at the owner's request (2026-12-26).
