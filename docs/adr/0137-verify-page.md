# ADR-0137: The `/verify/` page

- Status: Proposed in the S4.9 and S4.10 PR (`m4/s4.9-verify`). Accepted when the owner merges it.
- Date: 2026-12-28
- Requirements: R-CRY-03, R-CRY-12, R-CRY-17, R-CNT-09, R-CNT-02, R-NFR-02
- Whitepaper: 0.21.3, §3.2, §4.4.7, §4.5, §6.1; no change to it
- Builds on: ADR-0101 (strict code imports no light code), ADR-0127 (plain script files), ADR-0130 (pages
  shown before their fonts), ADR-0135 (the TEST chain in the build), ADR-0139 (the TEST-chain label)

## Context

`/verify/` is strict, page and island. Strict code may not import light code, and the site's shell
(`src/components/Page.astro`) and its styles are light. The spec leaves open what each mode shows, how a
document is matched to its entry, and what happens when something can't be fetched.

## Decision

1. **A light route around a strict page.** `src/pages/verify/_Verify.astro` holds everything the page says
   and does. `src/pages/verify.astro` gives it its address and puts the shell around it, and holds nothing
   else. Light code may import strict code. The island is in `src/lib/verify/`, a strict folder.
2. **One verifier.** Every judgement is `src/lib/chain/verify.ts`'s. It gained one exported function,
   `verifyCheckpoint`, which is the check `verifyDocument` already made.
3. **Three verdicts:** accepted, rejected, and unchecked. When a file can't be fetched, or a typed
   checkpoint isn't one, the page says that nothing was checked. A network fault must not look like a
   forgery, or like a pass. A listed document that the site answers with 404 is a rejection.
4. **Matching a document.** By its bytes first, so a renamed file or pasted text is accepted. When no entry
   has those bytes, by its file name, to show both hashes. Otherwise it is rejected as unlisted. The proof is
   checked against the tip's root, whatever height the manifest gives.
5. **What is fetched:** `/chain.json`, `/manifest.json` and, for the website, each document, only when the
   visitor asks and never from a cache. A path that isn't a document's is never fetched, because the manifest
   isn't verified yet and a path could name another site.
6. **What is shown.** Each step with its input and output, up to the one that failed. Hashes are whole,
   since they are there to be compared. The names of values are the protocol's; every sentence is
   `site.yml`'s, under `verify`. An accepted result also gives the tip's height and hash, to keep as a
   checkpoint. The result is scrolled into view, because the controls take more than a screen.
7. **Without JavaScript,** CSS (`scripting: none`) hides the tool and `<noscript>` shows the commands. No
   script swaps them, so nothing moves while the page loads. The commands name the site's one address
   (`SITE_ADDRESS`), since a static page can't know which preview serves it.
8. **The TEST-chain label** stands under the heading, above every control, on the condition ADR-0139 sets for
   `/chain/` and `/key/`. "Accepted" on a TEST chain says nothing about the owner. The label is light-tier
   code, so the route passes it to the page through a slot.

## Consequences

- **No pin yet.** Until `chain.pin.json` exists (S7.3), the page can't tell a chain replaced from genesis on
  from the owner's. It shows the key and genesis's hash and message, and a kept checkpoint catches it. When
  the pin lands, a production build must pass it to the verifier here.
- The owner's `site.yml` needs the `verify` strings and `meta.verifyDescription` before its next build, in
  production or in the private preview.
- Before the ledger exists, a production or private build has no chain, and the page says that nothing could
  be checked.
