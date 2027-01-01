# A Verifiable Personal Website

**Whitepaper and build plan**

| | |
|---|---|
| Owner | raeinlee |
| Version | 0.21.6 |
| Date | 2027-01-01 |
| Location in repo | `docs/whitepaper.md` (owner-controlled, locked on `master`) |

**Changelog**
- 0.21.6: §6.1 says what each check of the publication gate covers: accessibility on the changed pages and every list page, home and 404 (owner decision Q12 in `docs/plan.md`), what the canary plants and where, and that only this machine's own addresses are in reach. G-PUBLISH runs that gate on the sample site in engineering CI, with two self-test patches (§6.4). No requirement or threshold changes (ADR-0152).
- 0.21.5: The signer and the verifiers come under the gates (ADR-0151). G-UNIT, G-COV and G-DEPS reach `signer/` and `ops/ledger-repo/`, each of which meets G-COV's whole-repo limit on its own too, and G-MUT mutates `signer/` at 90. The Python reference verifier runs in G-KAT and G-CHAIN. G-CHAIN checks the pin on any chain but a TEST chain. §2.1, §6.1, §6.4 and §10 follow. No requirement changes and no threshold is lowered; `mutation.signer` is new.
- 0.21.4: R-CNT-03 gives the block link's address as the site has it, `/chain/#block-<h>` (ADR-0139). No requirement, gate or threshold changes.
- 0.21.3: G-LH also measures `/verify/`, with the settings and limits it already has (§6.1, ADR-0136). No requirement or threshold changes.
- 0.21.2: A check earns its place, and CI time is a budget (§2.1, ADR-0133). `/verify/` and `/search/` load plain script files, as the three scenes do, instead of an Astro directive that G-DEPS rejects (§4.5, ADR-0127). M4's gate change no longer lists new G-KAT vectors, because they landed in M2 (§6.1, §8). No requirement, gate or threshold changes.
- 0.21.1: G-LH also measures `/about/`, with the settings and limits it already has (§6.1, ADR-0131). R-ASC-04 and §4.5 describe how the three scenes load as ADR-0127 decided: plain script files loaded with the page, whose motion waits until the drawing is on screen. They no longer name an Astro directive that G-DEPS rejects. The scenes' required behavior and every limit are unchanged.
- 0.21.0: The owner's decision of 2026-12-25 (ADR-0129). G-VIS, the pixel comparison of every page with a stored screenshot, is removed: visual changes are judged on the preview, and behavior by tests. Trust signals (verification states, warnings, draft markers) need an explicit behavior test, never only a look at the preview. The cosmetic shortcut that relied on G-VIS is removed too, so every pull request runs every gate of the PR set; only G-SELF still waits for its label or the nightly run. `visual.pixelDiff` stays in `gates/thresholds.json`, marked as no longer measured. §2.1 (P3, P5), §2.3, §2.4, §6.1 to §6.3, §6.5, §6.7, §8 (M3, M4, M6), §10 and Appendices B and C follow. M4's criterion about baselines goes with them. Every other gate, every other limit, the `snapshot-update` label for golden snapshots and the requirements in §3 are unchanged.
- 0.20.0: The owner's decision of 2026-12-23 (ADR-0126). Mutation testing covers only what can't be fixed after publication: `src/lib/crypto/`, `src/lib/snapshot/`, `src/lib/chain/` and `src/lib/ec/` at 90, and `src/lib/content/redaction.ts` and `src/lib/content/prepare.ts` at 80. `ascii`, `bloom` and the rest of `src/lib/` are no longer mutated. G-MUT runs nightly only, never on a PR, a push or the daily run; `--only G-MUT` still runs it locally. A green nightly run is required before the first real publication (§6.1, §8 M7). P4, P5, §6.1, §6.2, §6.5 to §6.7, §8 and §10 follow. Every other gate, every limit and the requirements in §3 are unchanged.
- 0.19.1: G-MUT's floor applies to each file as well as each area (§6.1, ADR-0119), so a well-tested area can't hide a weakly tested file. The limits, the ratchet and the requirements in §3 are unchanged.
- 0.19.0: Validate by impact (ADR-0116), the coordinated workflow change ADR-0115 allowed, which closes its exception. `pnpm gauntlet:quick` no longer runs G-MUT; `--only G-MUT` runs it during strict work. CI decides from a pull request's trusted base-to-merge diff which jobs to start: a proven cosmetic change (narrowly defined spacing in a listed style file, with its views' baselines) defers G-MUT and G-REPRO to the push to `master` and the daily scheduled run, runs G-BDD in Chromium and G-VIS on the views that file styles, and holds measured scores to their floors; every other change, and every push to `master`, runs every gate and compares scores with `master`. The `gauntlet` check holds every job's reports to the same decision and fails missing, skipped, stale or unexpected work (P4, P5, §6.1, §6.2, §6.3, §6.7, §8, Appendices B and C). Requirements in §3, thresholds, labels, hooks and publication are unchanged.
- 0.18.0: Preview reversible visual changes before stabilizing them. Define local evidence for appearance-only work, group M3 by visible outcomes and authorize one coordinated workflow change (§0.4, §2.1, §6.1, §6.7, §8 and Appendices A–C, ADR-0115). CI, hooks, coverage scope, labels, publication rules and the requirements in §3 are unchanged.
- 0.17.3: Says which account is which. Coding agents run in the owner's macOS account and work on GitHub as an account of their own, `agent-tenx`, with the Write role on this repository only (OD-11). The owner's own GitHub login is also signed in on that Mac, so an agent could still reach the ledger repository; the risk ADR-0100 accepted is unchanged. The Abstract and §2.5 said "an account of their own" and "the owner's GitHub login" without saying which kind of account. No requirement, gate or threshold changes.
- 0.17.2: Brought §2.5's trust-boundary table in line with ADR-0113. For the private preview, the network is denied to the build, and the server listens on `127.0.0.1` only; the row said "denied" for both. Nothing else changes.
- 0.17.1: Brought the spec in line with ADR-0113. §2.5's store table gains `~/vpw/private-preview`, the file that holds the private preview's base path. §4.6.1 names the command that starts the preview, `pnpm preview:private <store> [--port <n>]`, and says a private build runs only with network access denied. §4.7's row on a compromised dependency says what that denial doesn't cover. No requirement or threshold changes.
- 0.17.0: The owner's decision of 2026-12-14 (ADR-0106, D-30 changed). The owner's image hosts move from code to `site.yml`, under `image_hosts`, so the repository never names them; `i.ytimg.com` stays fixed in code (§4.8). `site.yml` holds this one piece of owner data besides copy (§2.3). The build writes the CSP's `img-src` from the two lists. Protocol v1 and §3 are unchanged.
- 0.16.0: The owner's decision of 2026-12-14 (ADR-0105, D-30). Posts and work entries may show images hosted elsewhere, linked with plain Markdown: the site commits each image's address and alt text, never its bytes (§4.8). Only allowlisted hosts are accepted, and the CSP's `img-src` names exactly them. The layout sets each image's size, not the image: a fixed box with a still placeholder and `contain` fit, so a late image never moves the page. Videos are a thumbnail that links out; nothing is embedded. §4.7 gains a row. Protocol v1 and §3 are unchanged.
- 0.15.0: The owner's decision of 2026-12-14 (ADR-0104, D-17 changed). G-COPY is dropped before it was built, and R-CNT-12 (copy coverage) is removed; its ID is not reused. The rule stays: every word a visitor reads comes from a committed document, and code renders data in locale-neutral forms (§2.3); review and the owner's preview check it, not a gate. Command lines and protocol names are structural output with no allowlist. P1, §3.1, §4.7, §6.1, §6.4, §8 (M2), D-17 and §10 follow.
- 0.14.0: The owner's decision of 2026-12-14 (ADR-0102). P7, small slices with a 400-line target per PR, is removed, and its ID is not reused (§2.1). No requirement, gate or threshold changes.
- 0.13.1: Brought the spec in line with ADR-0101. G-LINT also fails strict code that imports light-tier code, and a G-SELF patch proves it (§6.1, §6.4). The tiers are in place before M3, not with its first PR (§6.1, §8). §6.7's read denial says what it covers: Claude Code's file tools and the shell commands whose paths it can read; the Bash sandbox is off. No requirement or threshold changes.
- 0.13.0: The owner's decision of 2026-12-13 (ADR-0100). Coding agents run in the Owner account; the Engineering account is withdrawn, and ADR-0068 is superseded in that part. The Signer account, the `700` homes and the exchange folder stay. Claude Code's settings deny agents reading `~/vpw/`, `~/.ssh/` and the exchange folder (§6.7). Agents use the owner's GitHub login, which can reach the ledger repository; the owner accepts this, because forging a record still needs the key. The owner's isolation check covers the Signer side only. §2.5, §4.6.1, §4.7, §8 (M2, M5), §9 (D-13) and §10 follow.
- 0.12.1: §6.1's "Both tiers" states the owner's coverage decision of 2026-12-13 (ADR-0099, amended): G-COV's whole-repo limit keeps measuring light-tier script files and no coverage exclude widens; islands stay thin wiring, and logic that can be tested without a browser lives in `src/lib/`, in the strict tier. Nothing else changes.
- 0.12.0: The owner's decisions of 2026-12-12 (ADR-0099). Two tiers of rigor, defined by folder and never by a lower threshold (§6.1): the strict tier keeps every current rule; the light tier (presentation code: M3's scenes, islands and their wiring, M6's search UI, styling, layout and page polish) needs no test first and no mutation testing, and is accepted by smoke scenarios (G-BDD) and visual checks (G-VIS). Budgets visitors feel stay strict in both, and strict code never depends on light code. P3, P4, §6.1, §8's M3 and M6 exit criteria and Appendices A and B follow. The Python reference verifier (R-CRY-18) moves from M2 to M5, before the genesis rehearsal; until it lands, G-KAT, G-CHAIN and every other check given to both verifiers run the TypeScript side alone (R-CRY-06, R-CRY-18, §6.1, §6.6, §8). M2's exit criterion on byte-identical fixtures moves to M5. D-13 is reaffirmed; the ADR records its exit path.
- 0.11.5: Brought §6.1 in line with ADR-0098. G-BDD's build-only scenarios that run in Chromium only are the ones listed in `ONE_ENGINE_SCENARIOS` in `gates/scripts/playwright-gate.ts` (ADR-0059, ADR-0098), not only those ADR-0059 lists. Nothing else changes.
- 0.11.4: Renamed the Workers after the repository's rename to `rae.rs` (ADR-0093): production is `rae-rs` and the engineering Worker is `rae-rs-engineering`, in §4.1, §4.6.5, §8 (S7.2) and D-5. Nothing else changes.
- 0.11.3: Brought §6.1 in line with the CI layout of ADR-0091. CI proves G-SELF's G-BDD patches in one job per engine, so each engine must catch them on its own, and the `gauntlet` check fails G-SELF unless each engine was proved in exactly one job. `pnpm gauntlet:selftest` still proves them in every engine in one local run.
- 0.11.2: Brought §6.1 in line with the CI layout of ADR-0089. CI runs G-BDD in one job per engine, and the `gauntlet` check merges their reports into one G-BDD result. `pnpm gauntlet` still runs every engine in one local run.
- 0.11.1: R-NFR-03 says what S1.8 decided and enforces (ADR-0084, ADR-0085). The fonts a page's first screen uses are preloaded and usually arrive before the page is shown, and then nothing moves. A font that arrives later may make prose re-wrap by whole lines, but the header, the navigation and the column stay put and no line changes height. Sizes and spacing don't depend on which font is showing. R-NFR-01 says Lighthouse measures a normal load and leaves late fonts to R-NFR-03. No threshold changes.
- 0.11.0: Protocol v1, frozen (D-25, ADR-0078). §4.4 states it normatively, with worked examples computed from a TEST seed (§4.4.11). It covers:
  - the JSON profile, JCS and strict parsing (§4.4.1);
  - blocks and records, mined and then signed once, with the field grammar and a point predicate that makes every Ed25519 implementation agree (§4.4.2, D-27);
  - the snapshot tree over each state's documents, inclusion proofs and the manifest (§4.4.3);
  - projection v1 and the publishable tree, which rejects edge whitespace rather than trimming it (§4.4.5, D-28, ADR-0079);
  - genesis as an identity-only exception, and the pin (§4.4.6, D-26);
  - the verification algorithms (§4.4.7);
  - the ledger repository, canonicity, `/chain.json` and the site's mirrors (§4.4.8);
  - the signer's history and fail-closed recovery (§4.4.9, ADR-0080);
  - timestamps (§4.4.10, ADR-0081).

  §4.3 describes the build from the projection, including the fixture chain of engineering builds. Canonical post bytes, per-post blocks, the tree over block hashes and the old `/chain.json` are removed. The reference verifier uses `hashlib` and PyNaCl (§4.1, ADR-0082). §6.1 separates the engineering gauntlet from the publication gate (the `publish` profile, D-29) and says when each gate change lands. G-KAT gains RFC 6962, the Ed25519 edge cases and fixtures produced by both implementations, G-MUT gains `snapshot`, and G-VIS masks `/chain*` (ADR-0083). §6.4 and §6.6 step 4 follow the new formats. The daily production check rebuilds the live site from public inputs (§4.6.5). Owner decisions D-25 to D-29 (§9).
- 0.10.1: The harness follows 0.10.0 (ADR-0077). The `gate-change` label's scope gains `signer/` and `ops/ledger-repo/` (§6.3, D-24). `chain.pin.json` is in no label's scope, and once it is on `master`, G-RATCHET fails any PR that changes, renames or deletes it (§6.3). The edit hook no longer guards a ledger in this repository (§6.7). G-MOCK builds only the sample site: the repository holds no real content, and the publication gate checks the owner's real candidate, so `mock.enforceOnRepo` and its ratchet rule are removed (§6.1).
- 0.10.0: The direction of the snapshot ledger. The site becomes a chain of authorized states of the whole website, not of individual posts (Abstract). Three macOS accounts separate coding agents, the owner's content and the signing key (§2.5, ADR-0068). Real content lives in an editorial store outside the repository. A document is published if and only if it sits at an allowlisted path of the publishable tree, outside `drafts/`, and the `draft` field is removed (§2.3, R-PUB-05, ADR-0072). Editorial text and structural output are defined, and G-COPY checks that every visible word comes from committed content (§2.3, R-CNT-12, ADR-0075). The boundary gate replaces G-HUMAN (§6.1, ADR-0074). A new §4.6 describes the build modes `production`, `private` and `preview` (ADR-0073), the publication stages, the lifecycle (authorized, accepted, deployed; void only before acceptance; canonicity by first acceptance) and its failure classes (ADR-0069), explicit adoption of software versions (ADR-0070), and the hosting split (ADR-0071). A new §4.7 holds the threat model. Requirements: R-CRY-08 (amendments) is removed; R-PUB-01 to R-PUB-06, R-CRY-17 to R-CRY-19 and R-CNT-12 are added; the affected R-IDs are reworded; R-CNT-04 keeps its meaning. Markdown only (D-23, ADR-0076). Owner decisions D-13 to D-24 (§9). §8's M2, M4, M5 and M7 get new contents; §10 gets the new risks. The publishing flow of §4.3, `chain:mint`, amendments and D-8's alternative are removed. Protocol v1's byte formats replace §4.3's pipeline and §4.4 in the next minor version.
- 0.9.0: G-VIS screenshots a build made from mock content only, so the owner's words never change a baseline, and the repository's `dist/` is left to the other gates (§2.3, §6.1). A new gate, G-FIT, checks the real build without baselines: no page scrolls sideways and no text spills out of its box at 375 and 1280 px, in every engine (§6.1). It is a browser gate, so `pnpm gauntlet:quick` leaves it out (§6.7). The gate-change PR that brings this may replace G-VIS's baselines once (§6.3). ADR-0066.
- 0.8.5: A JSON-LD data block, `<script type="application/ld+json">`, is structured data, not client JS (ADR-0064). "Client JS" and "script" in requirements and scenarios mean script a browser runs; a data block is allowed on any page, isn't counted by G-JS, and must not contain a `<` that could close the element (§4.5). R-CNT-05's JSON-LD is written as such a block (§3.1).
- 0.8.4: Brought the spec in line with the current CI layout (ADR-0060, ADR-0061). CI runs the gates in parallel jobs, with G-SELF's patches split across several of them, and one `gauntlet` check merges their reports; the workflow and its test own the list of jobs (§6.1). `pnpm gauntlet:quick` leaves out G-SELF as well as G-LH and the browser gates (§6.1, §6.7).
- 0.8.3: Brought the spec in line with the faster gauntlet (ADR-0059). G-BDD runs every scenario that opens a browser in Chromium, WebKit and Firefox, and scenarios that open no browser (`@harness`, and the build-only scenarios ADR-0059 lists) in Chromium (§6.1). CI runs the gates in three jobs side by side with one `gauntlet` check, `pnpm gauntlet` still runs every gate locally, and agents run `pnpm gauntlet:quick` before a PR (§6.1, Appendix B). The repository is public, so the fallback for unenforced branch protection now reads "doesn't enforce" and covers rulesets not yet turned on (§6.3), and the owner, the only admin, may bypass branch protection while agents, without admin rights, may not (§6.3, OD-11).
- 0.8.2: `fix`, `lint`, `typecheck` and `test:fast` moved from the Stop hook to a git pre-commit hook (lefthook); the Stop hook keeps only the locked-file check, and its `.claude/.gate-pass` cache is gone. Agents MUST NOT bypass git hooks. `lefthook.yml` is owner-controlled, and a `gate-change` PR may also change the files a harness change needs. Because the hook rejects a red commit, P3's evidence is the failing run in the PR, not a red commit (§2.1, §2.4, §6.3, §6.7, Appendix B, ADR-0057).
- 0.8.1: Brought the spec in line with S1.5 (ADR-0039). Math renders as MathML only, with no KaTeX stylesheet or fonts (R-CNT-07, R-NFR-03). Math is on in every Markdown file: posts lose the `math` field, a literal dollar sign is written `\$`, and the build fails on inline math followed directly by a digit, which is almost always two prices read as a formula (R-CNT-01, R-CNT-07). The `@astrojs/markdown-remark` version was checked on 2026-12-03 (§0.7, §4.1). The math plugins run through `unified()` from `@astrojs/markdown-remark`, because Astro 7's default processor doesn't take remark or rehype plugins, and Shiki uses the css-variables theme, colored by the design tokens (§4.1). Code has three colors of its own, `--code-keyword`, `--code-string` and `--code-constant`, never green, so `--accent` stays reserved for live cryptographic state (§5.2).
- 0.8: The whitepaper is stateless. It specifies the site and its process and never tracks progress, which lives only in `docs/plan.md`; other documents refer to it (§0.6, §0.8). Removed the Status row, the "until OD-7 is resolved" wording (now a standing rule for whenever GitHub can't enforce branch protection: §2.4, §6.3, §6.7), the note that `test:fast` was still to be enabled (§6.7), "seeded at genesis" (§6.7, Appendix A) and the removed `SETUP.md` (§6.3). Added the owner decisions previously recorded only in the plan and ADRs: the R-NFR-06 headers cover the not-found page, except on previews for requests that aren't browser navigations, and production is checked after every deploy (OD-4, OD-9, ADR-0026; R-NFR-06, G-HEADERS); no address serves the not-found page with status 200 (OD-10, ADR-0028; R-CNT-02).
- 0.7.2: Until OD-7 is resolved, nothing on GitHub enforces branch protection or CODEOWNERS; the owner merges only PRs with a green `gauntlet` check (§2.4, §6.3, §6.7).
- 0.7.1: G-DEPS gates licenses only for code that reaches visitors, against the allowlist in `gates/licenses.json`. Licenses of build and test tools are reported, not gated (§6.1).
- 0.7: G-DEPS also allows LGPL-3.0 and MPL-2.0, for dev-only tools only: packages reached solely through `devDependencies`, never in a production dependency's tree and never in the build output (§6.1).
- 0.6: Applied the M0 plan audit (owner decisions OD-1 to OD-6 in `docs/plan.md`). Gate logic moves into `gates/` (§4.2). One required `gauntlet` check, with explicit label scopes (§6.3). P1 covers gates whose target exists; G-CHAIN, G-MOCK and G-BENCH land with their targets and their self-test patches (§6.4). G-TRACE is enforced per milestone in §0.3 and §6.1, and the verifier checks later parts (§0.6, §6.6). G-MOCK is phased to S7.2 (§6.1). Every visitor-facing word, accessible labels included, comes from `site.yml` (§2.3, §3, §4.4.4, §7). The M0 exit criteria add the QA report, and M3 to M7 and MX get exit criteria (§8).
- 0.5: Hosting is Cloudflare Workers Static Assets via Cloudflare's Git integration, with no secrets in GitHub (D-5, S0.9). Resolved the M0 plan's spec conflicts: `test:fast` lands in S0.3; `requirements.yml` locks on merge; G-TRACE is enforced per milestone (ADR-0003); §6.5 counts; seed scenarios read copy from `site.yml`; R-ASC-09 target vs. CI ceiling; G-MOCK enforced on the repo from S7.2.
- 0.4: The production branch is `master`. Hooks detect it automatically (§6.7).
- 0.3: Content is human-owned (§2.3). Agents write code and clearly marked mock content only. Added `src/content/site.yml` for all site copy, R-CNT-10, gates G-MOCK and G-HUMAN, and the empty states (R-CNT-11). Rewrote S7.1.
- 0.2: Added the agent harness (§6.7): Claude Code hooks, the `fix`/`lint`/`typecheck` script contract, and the lock-on-master rule for owner-controlled files. Added the order of authority (§0.8). Replaced Appendix A with a pointer to the repo's `CLAUDE.md`. Added slice S0.10.
- 0.1: First draft. The owner is named by GitHub handle, raeinlee (Raein Andy Lee).

---

## Abstract

This is the plan for a personal website that works as a tech blog, a portfolio of past work and achievements, and a home page for a software engineer. Its concept is that everything the site publishes is cryptographically accounted for. The website is a chain of authorized states. Each time the owner publishes, the whole public state of the site (every post, work entry, log entry and line of site copy) is committed to one block: a Merkle root over its documents, mined to a small proof of work, drawn as a fingerprint of its hash, and signed once by the owner's key in a separate macOS account. Only documents in the publishable tree are ever published; drafts and editorial history stay private. Each block is recorded in a public ledger and anchored in Bitcoin through OpenTimestamps, automatically. Anyone can check a document with nothing more than `curl` and `sha256sum`, and the whole site with an independent verifier.

The page itself is quiet: text, two typefaces, one accent color. The one loud object is a live ASCII rendering of the curve y² = x³ + 7 (the secp256k1 equation) over the complex numbers, where it is a torus.

The site is built by AI agents whose code the owner does not read. The agents run in the owner's macOS account, work on GitHub as an account of their own, and never see real content or the key. Confidence comes from a gauntlet of executable constraints defined in §2 and §6. **Those two sections are binding. Everything else is specification.**

---

## Contents

0. Reading guide for agents
1. Vision
2. Development philosophy: the gauntlet
3. Requirements
4. Architecture
5. Design system
6. The gauntlet (quality gates)
7. Acceptance specs (seed features)
8. Delivery plan
9. Open decisions
10. Risks
11. Glossary
- Appendix A: `CLAUDE.md`
- Appendix B: Definition of Done
- Appendix C: PR template

---

## 0. Reading guide for agents

**0.1 Reading order.** Read the whole document once. Read §2 and §6 again before writing any code.

**0.2 Normative language.** MUST, MUST NOT, SHOULD, SHOULD NOT and MAY are used as defined in RFC 2119.

**0.3 Identifiers.**

| Prefix | Meaning |
|---|---|
| `R-*` | Requirement (§3) |
| `G-*` | Quality gate (§6) |
| `E*` | Experiment graduation gate (§3.4) |
| `D-*` | Open decision (§9) |
| `M*` / `S*.*` | Milestone / slice (§8) |
| `P*` | Principle (§2) |

Every `R-*` ID MUST be covered by at least one Gherkin scenario tagged with it by the close of its milestone in `requirements.yml` (gate G-TRACE, ADR-0003).

**0.4 When the spec is silent or ambiguous.** Pick the simplest option consistent with §1 and §5. Record assumptions in an ADR in `docs/adr/` and list them in the PR. A reversible visual choice within §5 and the existing requirements needs only preview evidence (§6.7). Explicit ADR requirements still apply. Do not stop work.

**0.5 When a decision in §9 is open.** Use its stated default. Do not block on it.

**0.6 Derived documents.** This whitepaper is the source of truth. It is stateless: it says what the site and the process are, never how far the work has got. Other documents derive from it and refer to it rather than restate it. When the owner decides something that changes the specification, this whitepaper is updated to state it; the plan or an ADR may record when and why, but is never its only home.
1. `docs/requirements.yml`: every `R-*` ID from §3 with a one-line summary. This is the source for G-TRACE. It is owner-controlled and locks once merged to `master` (§2.4). Each requirement records the milestone by whose close at least one scenario MUST be tagged with it. The verifier checks parts delivered later at each milestone (§6.6), and G-TRACE only enforces milestones listed in `trace.enforcedMilestones`, which the owner extends as each milestone closes (ADR-0003).
2. `docs/plan.md`: slices for the current milestone and the state of the work. Each slice lists its R-IDs, the feature files it will add, its exit criteria and its status. Progress (what is done, in review, or waiting on the owner) is recorded there and only there.

**0.7 Versions.** Tool versions in §4.1 were checked on npm on 2026-11-27, and `@astrojs/markdown-remark` on 2026-12-03. Verify APIs against current official documentation instead of relying on memory of older versions. This applies especially to Astro's content collections configuration.

**0.8 Order of authority.** When sources disagree:
1. Approved feature files and gates. They are executable, so they win.
2. This whitepaper: intent and specification.
3. `docs/plan.md`: current state. It refers to this whitepaper for every rule; a rule stated only in the plan is a gap in this whitepaper, fixed through a `spec-change` PR.

Agents MUST NOT silently pick one. Follow the higher source and list the conflict under "Spec conflicts" in the PR. The owner then fixes the lower source through a `spec-change` PR.

**0.9 How to load this document.** It is a living document, versioned through the changelog above, and it is too long to load in every session. `CLAUDE.md` MUST NOT `@import` it, because imports load in full every session. Agents open the sections a task needs; `CLAUDE.md` says which.

---

## 1. Vision

### 1.1 What the site is

- **Tech blog.** Long-form posts on software engineering, cryptography, blockchain and mathematics.
- **Portfolio.** Past involvement (projects, roles, outcomes) and achievements (talks, releases, notable work).
- **Home.** Who the owner is, how to reach him, and his public key.

**About the owner, for tone.** The owner, raeinlee, is a software engineer: fullstack TypeScript (React, React Native and Expo, Next.js, Node.js, PostgreSQL, Supabase, serverless), with at least four years of React Native. He is an enthusiast of cryptography, blockchain and mathematics.

### 1.2 Design thesis: one loud object on a quiet page

Every visual idea must pass three tests:

1. **It means something.** It shows something true, not decoration.
2. **People can touch it.** Visitors can interact with it, not only watch it.
3. **It stays out of the way.** Reading is never harder because of it.

As a result, the only animated thing on the site is the ASCII object. Everything else is static typography. Cryptographic features show up as data (hashes, fingerprints, proofs), not as effects.

### 1.3 Identity guardrails

**Inspiration:** Plain static HTML, Markdown content, one strong idea, a clear voice, Simplicity, personality,  minimalism.

**Strictly in scope:** cryptography, blockchain, mathematics, software engineering, ASCII art.

## 2. Development philosophy: the gauntlet

Robert C. Martin ("Uncle Bob") describes not reading the code his agents write. Instead, he chooses to *"surround the agents with extreme constraints"*: unit tests, Gherkin tests, QA procedures, quality metrics, mutation testing, coverage and more. His confidence in the code comes from it having passed all of them. We use those constraints where failures matter most. Reversible visual choices get early feedback in the preview (§6.7).

### 2.1 Principles (binding)

| ID | Principle | What it means here |
|---|---|---|
| P1 | Constraints before code | M0 builds the full gauntlet around an empty site. No feature work starts until every gate whose target exists runs and is proven to fail on bad input (G-SELF). G-CHAIN, G-MOCK, G-BENCH and G-BOUNDARY land with their targets, each with its self-test patch in the same slice or in the `gate-change` PR that comes before it. |
| P2 | Behavior lives in Gherkin | Feature files are the contract and the owner's main review surface. |
| P3 | Test first | In the strict tier (§6.1), every behavior change starts with a failing test: unit, property or acceptance. The PR SHOULD show the new tests failing before the implementation (the failing run in its evidence). The light tier (§6.1) has no test-first requirement: its tests MAY follow the code, and it is accepted by smoke scenarios (G-BDD) and preview evidence (§6.7). |
| P4 | Tests must bite | Coverage shows code ran. Mutation testing shows tests notice when it's wrong. Both are gated: coverage on every PR, mutation testing nightly, on the protocol core, the signer and the two files that keep private data out of the site (§6.1, ADR-0126). |
| P5 | Ratchet | Thresholds only go up. CI fails if any threshold drops below `master`, or any measured coverage score drops below `master`'s (§6.2). |
| P6 | Determinism | Same inputs give the same hashes, frames and build output, and that is tested. |
| P8 | Nobody grades their own work | The implementing agent never approves its own PR. A verifier agent with a fresh context runs the QA procedure (§6.6). |
| P9 | No silent trust | No new runtime dependency without an ADR. Production cryptography comes only from audited libraries (`@noble/*`) and is never hand-rolled. Hand-written math is allowed only for the educational toy curve (§3.3), and it is tested like cryptography. |

Engineering time is scarce. Match the work to the consequence of being wrong. Protect what is published, signed, disclosed or claimed with strict checks. Keep rendering faithful and reading accessible. For reversible visual choices, inspect the result early, ship a coherent improvement and refine it from feedback. A green build confirms the automated checks passed. The owner judges the design in the preview.

Guardrails exist to make building faster, never to become the work. A new check must catch a realistic mistake that nothing else catches, and must be worth what it adds to every later PR. A mistake that can't be undone after publication, or a false trust signal, is worth a check; one that the next PR can fix usually isn't. CI time is a budget (ADR-0133).

P7 (small slices, with a 400-line target per PR) was removed in 0.14.0 (ADR-0102). Its ID is not reused. A slice's size is a matter of judgment.

### 2.2 What the owner reviews

**The owner reviews:**

1. Feature file diffs (behavior).
2. The preview deployment of the PR.
3. The gate report (§6.5).
4. ADRs.
5. Real content, which the owner writes in the editorial store, outside the repository (§2.3, §2.5).
6. Each publication: the owner previews it privately, and authorizes it in the Signer account after reading the summary and the diff the signer shows (§4.6, R-PUB-02).

**The owner does not review source code.** Write PR descriptions about behavior and evidence, not implementation.

### 2.3 Content is human-owned

The gauntlet covers code. Content is different: **every word a visitor reads as the owner's is written by the owner.** That includes posts, work entries, the log, the bio, the one-line intro, scene captions, the 404 copy, the genesis message, and any other site copy.

**Where content lives.** Real content and drafts live only in the owner's editorial store, `~/vpw/content/`, in the Owner account (§2.5, ADR-0072). They never enter the engineering repository. The repository holds code, mock content and sample sites only.

- Agents MUST NOT read, create, edit, move, rewrite, translate, summarize or "polish" real content, drafts or real site copy, even for typos, and MUST NOT look for the editorial store. They MAY point out problems the owner shows them.
- Agents MAY write **mock content**, but only under `src/content/_mock/` (mock drafts under `src/content/_mock/drafts/`), and every mock file MUST be marked `mock: true`. Mock content should be creative, plausible placeholders that exercise the layout (long titles, CJK text, math, code blocks), never text that could pass as the owner's.
- All site copy lives in one owner-written file, `site.yml`, in the publishable tree, with a mock twin at `src/content/_mock/site.yml`. Components read strings from it. This includes accessible labels, such as `aria-label`, and status words shown to visitors. It also holds one piece of owner data that no visitor reads as copy: `image_hosts`, the owner's image hosts (§4.8, ADR-0106). Tests assert on structure, or read expected strings from the same file, never on hard-coded copy.
- Engineering builds (`preview` mode) read mock content only. Production builds MUST NOT contain any mock content (G-MOCK).
- The edit hook blocks agents from `src/content/**` (except `_mock/`) on every branch (§6.7). The boundary gate fails any PR whose tree holds content outside `src/content/_mock/`, or an unmarked mock file (G-BOUNDARY, ADR-0074).

**The publishable tree** (R-PUB-05, ADR-0072). A content root holds the publishable tree, an allowlist of exactly `site.yml`, `posts/<id>.md`, `work/<id>.md` and `log/<id>.yml`, and `drafts/`, with the same layout. A document is published **if and only if** it sits at an allowlisted path outside `drafts/`. No field grants or withholds eligibility: there is no `draft` field, and a `draft` key fails the build. Production builds read only allowlisted paths, never open `drafts/`, and fail on any other path. Publishing a new document is a move from `drafts/` into the tree. Editing a published document is plain editing; the next publication commits the new state.

**Editorial text and structural output** (ADR-0075, ADR-0104).
- **Editorial text** is every natural-language word a visitor can read or hear: text nodes, `alt`, `title`, `aria-label` and `aria-description`, `placeholder`, `<title>`, the meta description, Open Graph and Twitter tags, string values in JSON-LD, and feed text. It includes labels, navigation, headings, captions, descriptions of ASCII scenes, empty states, error pages, and the prose of verification instructions. It MUST come from a committed document: the collections, `site.yml` (templates with placeholders such as `{height}`), or the genesis message.
- **Structural output** is derived by code from committed data or from the protocol, and is not content: hashes, heights, numbers, ISO dates, URLs and paths; HTML, CSS and SVG structure, fingerprints and ASCII glyphs; markup for math and code generated from committed Markdown; JSON keys, `@type` and language codes; and command lines and protocol names.
- Code MUST render data in locale-neutral forms only (ISO dates, digits). Any word comes from committed content.
- Completeness (nothing rendered comes from outside the committed state) is a rule for code, checked in review and in the owner's preview of each publication, not by a gate (ADR-0104). It is never presented as cryptographic (§4.7).

### 2.4 Rules agents MUST NOT break

**Owner-controlled files** are `gates/`, `.github/`, `CODEOWNERS`, `CLAUDE.md`, `.claude/`, `docs/whitepaper.md`, `docs/requirements.yml`, `features/`, `lefthook.yml`, `signer/`, `ops/ledger-repo/` and `chain.pin.json` (D-24). An agent MAY create them on a branch; that is how M0 builds the gauntlet. **Once a file exists on `master`, it is locked.** Hooks block changes during the session (§6.7), and CODEOWNERS blocks the merge wherever GitHub enforces it (§6.3).

An agent MUST NOT:

- Change or delete a locked owner-controlled file, by any route: edit tools, Bash, scripts, renames, or deleting and recreating.
- Change Claude Code settings or hooks, or disable hooks, in the repo or in the user's home directory.
- Bypass git hooks (`--no-verify`, `-n`, `core.hooksPath`, `LEFTHOOK=0` or similar).
- Lower any threshold, or widen any coverage or mutation exclude.
- Add `.skip`, `.only` or `.todo` to tests, or delete or weaken an existing test or scenario.
- Update golden snapshots without the `snapshot-update` label and a one-line reason per snapshot.
- Suppress a type or lint error inline (`@ts-ignore`, `@ts-expect-error`, `biome-ignore`) without an ADR reference such as `ADR-0007` on the same line.
- Read, create, edit or move real content, drafts or real site copy, or look for the editorial store (§2.3).
- Create a production ledger record, a genesis, the pin (`chain.pin.json`) or an adoption, or publish anything. Only the owner does these (§4.6).
- Touch signing material, the Signer account, Cloudflare credentials, the ledger repository's deploy key or backups. The only key an agent creates is the clearly labelled TEST key under `tests/fixtures/chain/`.
- Mark a mutant as equivalent without an entry in `gates/equivalent-mutants.md` explaining why.
- Edit an accepted feature file. Behavior changes go in a separate PR labeled `spec-change`. One exception: when a change to an accepted feature file needs step definitions or code, which a `spec-change` PR can't carry, the feature file changes in the implementing slice's own PR, in a session the owner starts with the harness unlock (§6.7), and the owner reviews that PR.

Proposals to change a gate go in a separate PR labeled `gate-change`, with an ADR. Only the owner merges these.

### 2.5 Accounts, stores and trust boundaries

Two macOS accounts on the owner's Mac separate the key from everything else. The operating system enforces the separation, so it holds for every process, whatever started it (ADR-0068, ADR-0100, D-13). Coding agents run in the Owner account, kept away from the store and secrets by policy and by Claude Code's settings (§6.7), not by the operating system.

| Account | Kind | Holds | Runs |
|---|---|---|---|
| **Owner** | admin | the editorial store `~/vpw/`; a clone of the engineering repository: code, mock content, sample sites | coding agents, with their hooks, servers and dependencies; private previews and publication, from clean extracts of adopted code |
| **Signer** | standard user | the signing seed and the signing history | the signer, `vpw-sign`, and nothing else |

- Coding agents run in the Owner account and MUST NOT read the store, `~/.ssh/` or the exchange folder (§2.3, §2.4). Claude Code's settings deny these reads (§6.7). `production` and `private` builds never use an agent's working tree.
- The owner's home folder and the store are mode `700`, so the Signer account can't read them.
- Code reaches the Owner account only as a clean extract, from public GitHub, of the adopted commit (§4.6) or of a commit being evaluated for adoption.
- The Owner and Signer accounts exchange files through one folder, in a group of exactly those two accounts (mode `2770`).
- The owner enters the Signer account at the login window, so each approval happens on the system's secure input path.
- Only the owner pushes to the ledger repository. Agents commit, push and open pull requests as a GitHub account of their own, `agent-tenx`, with the Write role on this repository only and no admin rights (OD-11). The owner's own GitHub login is also signed in on the Owner account, so an agent could reach the ledger repository with it; the owner accepts this, because a record that verifies still needs the key, the ledger repository's CI rejects any change to a record (R-CRY-07), and the daily check is red on a tip mismatch (§4.6.5, ADR-0100).
- Before anything relies on this separation, and again after each macOS upgrade, the owner checks it: the Signer account can't read the owner's home or the store, and the Owner account can't read the Signer's home.

**The editorial store** (ADR-0072):

| Path | Holds |
|---|---|
| `~/vpw/content/` | the owner's publishable tree and `drafts/` (§2.3) |
| `~/vpw/private-preview` | the private preview's base path, on one line; mode `600`, made on first use, never on a command line or printed (§4.6.1, ADR-0113) |
| `~/vpw/release.json` | the adopted code version, `{code}` (§4.6) |
| `~/vpw/workspace/<sha>/` | clean extracts of code, with their caches |
| `~/vpw/journal/`, `~/vpw/outbox/` | publication state, and the public files waiting to be accepted |
| `~/vpw/secrets/` | the deploy token and the ledger repository's deploy key |

**Backups** (D-19): the content and the journal go to two encrypted destinations, one of them off site, with a restore test every quarter. The signing seed is backed up offline only, from the Signer account (paper or an encrypted USB drive), apart from every other backup, and never in Time Machine or a cloud service.

**Trust boundaries:**

| Process | Real content | Key | Deploy token, ledger push | Network | Enforced by |
|---|---|---|---|---|---|
| Coding agents | no | no | deploy token no; ledger push possible, accepted (ADR-0100) | yes | policy (§2.3, §2.4); Claude Code's read denial (§6.7); the Signer account for the key |
| Engineering CI and the engineering Worker | mock only | no | no | yes | the boundary gate (§6.1) |
| Private preview (owner) | the store, drafts included | no | no | denied for the build; the server listens on `127.0.0.1` only | a clean extract; the build's network denial; `127.0.0.1`; an unguessable base path (§4.6.1, ADR-0113) |
| Prepare and assemble (owner) | the store, read only | no | no | denied | network denial for every step that reads the store |
| Signer | its own copy of the public candidate | yes | no | no | a separate account; the login window; it parses no content |
| Accept and deploy (owner) | the outbox (public files) only | no | yes | yes | the Owner account |
| Ledger repository CI | public records | no | its own token | yes | a separate repository; code pinned by commit |

---

## 3. Requirements

### 3.1 Content and pages (R-CNT)

**R-CNT-01 Collections.** Three content collections, validated by schema at build time. Any violation fails the build. Log entries are YAML. Posts and work entries are Markdown (`.md`) only, and no collection has a `draft` field: whether a document is published depends only on where it is (R-PUB-05). Both arrive with the editorial boundary in M2 (D-23, ADR-0076, ADR-0072).

| Collection | Fields |
|---|---|
| `posts` | `title`, `summary` (≤ 160 chars), `date`, `tags` (string[]), `lang` (default `"en"`) |
| `work` | `title`, `role`, `org`, `orgVisibility` (`"named"` or `"redacted"`), `orgDescriptor` (required when redacted, for example "European mobile games studio"), `period` `{ start: "YYYY-MM", end?: "YYYY-MM" }`, `stack` (string[]), `outcomes` (string[], at most 5), `links` (`{ label, url }[]`), `featured` (bool), `order` (int) |
| `log` | `date`, `kind` (`"talk"`, `"release"`, `"publication"`, `"award"`, `"oss"`, `"milestone"`), `title`, `url?`, `note?` |

Every collection item MAY set `mock: true`. Mock items live only under `src/content/_mock/` (§2.3).

**R-CNT-02 Routes.**

| Route | Content | Client JS |
|---|---|---|
| `/` | Hero, one-line intro, latest 5 posts, 3 featured work entries, contact links | Hero island |
| `/posts/` | All posts, newest first, with title and date | None |
| `/posts/<slug>/` | Post plus its verification section (R-CNT-03) | None |
| `/posts/<slug>.md`, `/work/<slug>.md`, `/log/<id>.json`, `/site.json` | Each published document's exact bytes (R-CRY-09) | n/a |
| `/manifest.json` | The current state's documents, hashes and inclusion proofs (R-CRY-17) | n/a |
| `/work/` | Work entries, featured first, then newest period first | None |
| `/work/<slug>/` | Work entry detail | None |
| `/about/` | Bio, log timeline, globe scene (D-1) | Globe island |
| `/chain/` | Ledger explorer: every block, newest first, with its fingerprint, hash, time, code version and timestamp status; genesis shown as the chain's identity, with its message | None |
| `/chain.json`, `/chain/<h>.json`, `/chain/<h>.ots` | The ledger's records, timestamp proofs and statuses, used by `/verify/` | n/a |
| `/verify/` | Client-side verification tool (R-CRY-12) | Verify island |
| `/key/` | Public key and its fingerprint | None |
| `/search/` | Bloom filter search (R-CRY-15) | Search island |
| 404 | The point at infinity (R-CRY-16) | Field island |
| `/rss.xml`, sitemap, `/robots.txt` | Feeds and crawling | n/a |

Every address that is not a route above answers with the not-found page and status 404. No address serves the not-found page with status 200, its own addresses (`/404`, `/404.html`) included. No ADR can accept a 200 here (OD-10, ADR-0028).

**R-CNT-03 Post verification section.** Every published post ends with a verification section, headed from `site.yml`, showing: its content hash, a link to its published document, the snapshot root and its inclusion proof inside `<details>`, "block h" (worded in `site.yml`) linking to `/chain/#block-<h>`, and a command for verifying it yourself, labelled from `site.yml`:

```sh
curl -s https://<domain>/posts/<slug>.md | sha256sum
```

Block hashes, fingerprints and other block fields appear only under `/chain*` (D-20), so a new block never changes a post page except for its proof, root and height.

**R-CNT-04 Drafts.** A draft is never published: it never appears in routes, feeds, the sitemap, any block or the search index. Where drafts live, and how production never reads them, is R-PUB-05.

**R-CNT-05 Feeds and metadata.** Full-content RSS, sitemap, canonical URLs, a unique title and description per page, Open Graph and Twitter cards, and JSON-LD (`BlogPosting`, `Person`). JSON-LD is written as a data block, `<script type="application/ld+json">`, which is structured data, not client JS (§4.5).

**R-CNT-06 OG images.** Each post gets a 1200×630 image generated at build time, showing its title and no block data (D-20), so publishing a later block never changes it. The tool is chosen by ADR.

**R-CNT-07 Build-time rendering only.** Math uses KaTeX via `remark-math` and `rehype-katex`, and renders as MathML only, with no KaTeX stylesheet or fonts (R-NFR-03). Math is on in every Markdown file, with no per-post flag: `$…$` and `$$…$$` are math, and a literal dollar sign is written `\$`. The build fails, naming the file and line, when inline math is followed directly by a digit, as in `$5 and then $10`. Code uses Shiki. Neither ships client JS.

**R-CNT-08 Redaction.** When `orgVisibility` is `"redacted"`, the org name MUST NOT appear anywhere in build output: HTML, JSON, feeds, OG images or source maps. Gate G-REDACT searches `dist/` for it.

**R-CNT-10 Mock content.** Builds that aren't production builds use mock content from `src/content/_mock/` where they have no real content (in `preview` mode, everywhere; §4.6), and show a small mock-content marker in the footer, worded in `site.yml`. Production builds (`SITE_ENV=production`) MUST fail if any page, feed, sitemap entry, OG image or block comes from mock content, or if `site.yml` is missing a required string. G-MOCK proves this on sample content kept under `tests/`; from M5, the publication gate also checks the owner's real candidate (§4.6).

**R-CNT-11 Empty states.** With real content but empty collections, production still builds: `/posts/` and the home page show the line from `site.yml` for "no posts yet"; the work and log sections are hidden; nav links to empty sections are hidden. A site whose chain holds only genesis is never deployed (R-CRY-05).

R-CNT-12 (copy coverage) was removed in 0.15.0 (ADR-0104); its ID is not reused. The rule it checked, that every word a visitor can read or hear comes from a committed document, stays in §2.3.

**R-CNT-09 No-JS.** Every route shows its main content with JavaScript disabled. `/verify/` instead shows instructions for verifying with command-line tools.

### 3.2 Cryptographic layer (R-CRY)

The site commits to states, not to individual posts. Each publication makes one block over the whole public state of the site: its snapshot (every published document) and the code that built it. Protocol v1 specifies the byte formats (§4.4). R-CRY-08 (amendments) was removed in 0.10.0: an edit is plain editing, and the next block commits the new state. Its ID is not reused.

**R-CRY-01 Published documents.** Hashes are computed over each published document's bytes, never over rendered HTML, so dependency upgrades never change hashes. A deterministic projection turns the owner's sources into those bytes (§4.4); it is the only normalization step, and the build reads only its output.

**R-CRY-02 Content hash.** `contentHash = SHA-256(document bytes)`, encoded as lowercase hex.

**R-CRY-03 Ledger.** The ledger is an append-only sequence of block records, one per authorized state of the site. Its canonical copy is a public ledger repository, separate from the engineering repository, to which only the owner pushes; the site mirrors it under `/chain*`. Engineering builds use a fixture chain mined and signed at build time with a TEST key, labelled as a TEST chain. The engineering repository never holds a production record (§4.6).

**R-CRY-04 Proof of work.** Every block hash MUST have at least 16 leading zero bits (D-8). Mining is deterministic: the nonce search starts at 0 and counts up. The proof of work is symbolic. A block is mined first and then signed once, so the signature covers the mined hash.

**R-CRY-05 Genesis.** Block 0 establishes the chain's identity: it carries the owner's genesis message (D-4) and public key, and commits to no website content and no software. Block 1 is the first authorized content state. Nothing is deployable at height 0, and verifying a genesis-only chain reports that no content is committed. After genesis, `chain.pin.json` in the engineering repository pins the chain's identity (owner-controlled).

**R-CRY-06 Chain verification.** A verifier checks that:
- heights run contiguously from 0;
- each block links to the previous block's hash;
- every hash recomputes from its header and meets the proof of work;
- every record's signature verifies under the genesis key;
- time never decreases;
- genesis and its key equal the pin, where the pin is available.

The build itself verifies nothing. G-CHAIN verifies the built site with the TypeScript verifier and, once it lands in M5, the reference verifier (R-CRY-18).

**R-CRY-07 Append-only.** Accepted records never change. The ledger repository's CI rejects any push that modifies or removes a record, and the publication gate checks that the site's chain extends the ledger, with its tip equal to the ledger's tip.

**R-CRY-09 Raw verification.** Every published document is served at its public path (R-CNT-02) with its exact bytes, as `text/plain; charset=utf-8` for Markdown. Running `curl -s https://<domain>/posts/<slug>.md | sha256sum` MUST equal the content hash shown on the post page.

**R-CRY-10 Fingerprint.** A 16×16 drawing of a block hash's bits, specified in §4.4.4. It is inline SVG rendered at build time, with zero JS, and appears only under `/chain*` (D-20): beside each block on `/chain/`. At 16 bits of proof of work, the top row is always empty. This is intended, and `/chain/` explains it.

**R-CRY-11 Snapshot tree.** Each block's root is the root of an RFC 6962 tree over the documents of that state, one leaf per document, bound to its path (§4.4). Each post page includes its document's inclusion proof and the root inside `<details>` (R-CNT-03). No volatile hash appears in the site footer.

**R-CRY-12 `/verify/`.** Three modes: a single document (dropped or pasted), the whole website against `/manifest.json`, and a checkpoint the visitor kept. The page hashes in the browser, checks inclusion against the tip's root and the chain up to the tip (or the checkpoint), and verifies the signatures. It shows the input and output of every step, makes same-origin requests only, and uses `@noble/hashes` and `@noble/curves`.

**R-CRY-13 Signatures.** Every record carries one Ed25519 signature over its mined block hash. Only the owner signs, in the Signer account, after approving the state (R-PUB-02). The key never leaves that account: it is never in a repository, in CI or in the Owner account. The public key is in genesis, pinned by `chain.pin.json`, and shown on `/key/`. There are no unsigned blocks. Signatures are verified strictly, with the point predicate on the key and on R, so that every implementation accepts exactly the same signatures (§4.4.2, D-27).

**R-CRY-14 OpenTimestamps.** The ledger repository's CI stamps each accepted record with OpenTimestamps, and upgrades pending proofs on a schedule. A proof counts as anchored only when its attestation matches block headers from at least 2 independent sources. `/chain/` shows each record's status (not yet submitted, pending, or anchored in Bitcoin block N), worded in `site.yml`, as of the evidence snapshot taken at the last publication. Statuses refresh at the next publication. Builds, tests and visitors' browsers never contact calendars or block explorers.

**R-CRY-15 Bloom filter search (M6).** Each post gets a Bloom filter over its normalized tokens: NFKC, lowercased, split on anything that isn't a letter or digit, dropping tokens shorter than 2 characters. Each filter is sized for a target false-positive rate of p = 1%:

- m = ⌈ −n · ln p / (ln 2)² ⌉ bits
- k = round((m / n) · ln 2) hash functions

The k indices come from double hashing (Kirsch–Mitzenmacher) over the SHA-256 of the token. The index ships as one binary file. The UI says that results are probabilistic and shows the expected false-positive rate. Optionally, it visualizes the bit array, lighting up the k bits for each query token.

**R-CRY-16 404 is 𝒪.** The 404 page shows the 𝔽ₚ field scene (§3.3) walking k·G until it reaches 𝒪, the point at infinity and the group's identity element. Its caption comes from `site.yml` (§2.3).

**R-CRY-17 Website verification.** `/manifest.json` lists every document of the current state with its path, hash and inclusion proof. Rebuilding the tree from it gives the tip's root, and every listed document, fetched from its path, hashes to its entry. The manifest describes the current state only; it is derived, and never part of a block or the ledger.

**R-CRY-18 Independent verification.** A reference verifier in Python, written from this whitepaper alone and using only established libraries pinned with hashes, verifies the chain, the website and any single document, and generates the protocol fixtures. Its fixtures are byte-identical to those of the TypeScript implementation, and each implementation verifies the other's. A written procedure lets anyone verify with standard command-line tools alone. The reference verifier lands in M5, before the genesis rehearsal (§8). Until then, every check this whitepaper gives to both verifiers or both implementations (G-KAT, G-CHAIN, assembly, the ledger repository's CI and §6.6's end-to-end check) runs with the TypeScript side alone.

**R-CRY-19 Software provenance.** Every content block records the commit of the code that built that state. That commit is eligible (reachable from `master` with a green `gauntlet` check) and adopted by the owner (R-PUB-06). The signer shows any change of code prominently, the ledger repository's CI re-checks eligibility publicly, and `/chain/` links each block's commit.

### 3.3 ASCII engine (R-ASC)

**R-ASC-01 Pure engine.** `src/lib/ascii/` has no DOM access. `renderFrame(scene, state, grid)` returns a `Frame`: rows of cells, each `{ ch, tone }` with tone `fg`, `muted` or `accent`. Identical inputs MUST produce identical frames.

**R-ASC-02 Scenes.**

| Scene | Math | Placement |
|---|---|---|
| `torus` | y² = x³ + 7 over ℂ. A nonsingular cubic over ℂ is a genus-1 surface, a torus ℂ/Λ. Rendered as a parametric torus with a z-buffer and Lambert shading. Ramp: `.,-~:;=!*#$@` | Home hero (D-1 default) |
| `field` | Same curve over 𝔽₅₃. Because 53 ≡ 2 (mod 3), the group has p + 1 = 54 points (53 affine plus 𝒪). Animates k·G for a G of maximal order. Current point uses the accent tone, with a 2-step trail. | 404 |
| `globe` | A sphere with land from Natural Earth 1:110m (public domain), rasterized at build time to a 120×60 bitmask (900 bytes). Land ramp: `-=+*#%@`. Ocean: `.` in a checker pattern. | `/about/` (D-1) |

**R-ASC-03 Server-rendered first frame.** The first frame is rendered at build time into a `<pre>`. The container's height is reserved with CSS `aspect-ratio`, so hydration causes no layout shift. The scene works, as a still frame, with JS off.

**R-ASC-04 Island behavior.** The island is a plain script file, loaded with the page (ADR-0127). Its motion starts only once some of the drawing is on screen, and it animates via `requestAnimationFrame` at 20 fps or less. It pauses when off screen (IntersectionObserver) or when the tab is hidden. Under `prefers-reduced-motion: reduce`, it shows a still frame and never starts an animation loop.

**R-ASC-05 Responsive grid.** The grid adapts to the container width. Monospace character width and height are measured at runtime, falling back to a 0.6 width-to-height ratio. Circles MUST look circular, which is checked by an aspect test.

**R-ASC-06 Accessibility.** `<pre aria-hidden="true">` with a visually hidden description of the scene next to it. No information is conveyed only by the art. Nothing flashes more than 3 times per second (WCAG 2.3.1).

**R-ASC-07 Interaction.** Dragging rotates the torus and the globe. Arrow keys rotate them when the hero has focus. Tapping the field scene steps k forward. Touch interaction MUST NOT block vertical scrolling: only start rotating after a horizontal drag passes a threshold.

**R-ASC-08 Caption.** Each scene has a one-line monospace caption stating its math. The text comes from `site.yml` (§2.3).

**R-ASC-09 Performance.** Frame computation targets a median of 4 ms or less at 64×32 in the Node benchmark. CI fails above 8 ms, to allow for CI machine variance (G-BENCH). The hero island is 12 KB gzipped or less.

**R-ASC-10 Toy-curve correctness.** Property tests cover closure, identity, inverses, commutativity and associativity on the 𝔽₅₃ group. The point count from brute force MUST equal 54. Every rendered point MUST satisfy the curve equation. The order of G MUST divide the group order.

### 3.4 Experiment: decrypt on read (R-EXP)

**Status: experimental.** Off by default, behind the build flag `EXPERIMENT_DECRYPT`. It lives at `/lab/decrypt/`, alongside a control page `/lab/control/` with the same article and the flag off. It graduates only through an ADR after every E-gate passes. Otherwise the code is deleted, which changes no content.

**Why it can be safe for SEO.** The only real SEO risk is the page ever containing ciphertext instead of the owner's words, because Google renders JavaScript before indexing. The design below makes that impossible: the real text is in the HTML and is never changed. The effect is purely a decorative layer.

**R-EXP-01 No text mutation.** Article text nodes are never mutated. The effect is an `aria-hidden` overlay, absolutely positioned over each paragraph. While it plays, the real paragraph is `color: transparent`. The overlay is removed after 600 ms or less.

**R-EXP-02 Never above the fold.** The effect is never applied to content visible at first paint. This protects LCP and avoids a flash of plaintext. It triggers while a paragraph is still below the fold (IntersectionObserver with a bottom `rootMargin` of about 20%).

**R-EXP-03 Real ciphertext.** Overlay glyphs come from an AES-CTR keystream (WebCrypto, random key per page view), with bytes mapped to a hex or base32 glyph set. CTR mode keeps ciphertext the same length as plaintext. Whitespace and line breaks are copied so lines align. Alignment is exact only for monospace text (D-3).

**R-EXP-04 Once, and only when allowed.** Each paragraph animates once per page view. The effect is skipped entirely under reduced motion and when JS is off.

**Graduation gates (all MUST pass):**

| ID | Check | How |
|---|---|---|
| E1 | No text mutation | Playwright: a MutationObserver on the article records zero `characterData` or `childList` changes during a full scroll-through |
| E2 | Same text as control | The article's `innerText` after a full scroll equals the control page's |
| E3 | Works without JS | A JS-disabled context shows full plaintext and no overlay elements |
| E4 | No layout or speed cost | Lighthouse CI: CLS = 0, LCP within 5% of the control page, TBT ≤ 50 ms |
| E5 | Respects reduced motion | A reduced-motion context creates zero overlay elements |
| E6 | Accessibility | axe reports zero violations. The accessibility tree snapshot equals the control page's. |
| E7 | Google sees plaintext (owner, manual) | Search Console URL Inspection, live test: the rendered HTML contains the plaintext |

### 3.5 Non-functional requirements (R-NFR)

**R-NFR-01 Performance.** Lighthouse, mobile, median of 3 runs: Performance ≥ 95, LCP ≤ 1.5 s, TBT ≤ 50 ms, CLS ≤ 0.01 (target 0).
Lighthouse measures a normal load, where the preloaded fonts arrive before the page is shown.
Movement when a font arrives later is governed by R-NFR-03.

**R-NFR-02 JS budgets (gzipped).**

| Page | Budget |
|---|---|
| Posts, work, chain, key | 0 KB |
| Home (hero) | ≤ 12 KB |
| About (globe, including bitmask) | ≤ 14 KB |
| 404 (field) | ≤ 10 KB |
| Verify | ≤ 35 KB |
| Search | ≤ 20 KB plus index |

**R-NFR-03 Fonts.** Self-hosted WOFF2, subset, at most 2 families, each with a metric-matched
fallback. The fonts a page's first screen uses are preloaded, so they usually arrive before
the page is shown, and then nothing moves. When a font arrives later and swaps in, prose may
re-wrap onto more or fewer lines, but the header, the navigation and the column don't move,
and no line changes height. Sizes and spacing don't depend on which font is showing
(ADR-0084, ADR-0085).

**R-NFR-04 Accessibility.** WCAG 2.2 AA. Zero axe violations. Fully usable by keyboard, with visible focus. Text contrast ≥ 4.5:1 in both themes. Usable at 320 px width and at 200% zoom. Pinch zoom MUST NOT be disabled.

**R-NFR-05 SEO.** Lighthouse SEO = 100. Valid sitemap and `robots.txt`. Structured data validates.

**R-NFR-06 Security.** Static output only. No third-party scripts and no cookies. Headers: a CSP without `unsafe-inline` for scripts (if the framework makes that impossible, write an ADR), HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`. The headers are on every response, the not-found page included, and no ADR can waive that (OD-4). One exemption: on a preview deployment, a 404 answering a request that is not a browser navigation (curl, `fetch`, a crawler) may lack them, because the host serves those differently on previews and offers no setting to change it. Every other check still applies to previews. Production has no exemption, and is checked after every deploy (OD-9, ADR-0026).

**R-NFR-07 Privacy.** No tracking by default (D-6).

**R-NFR-08 Reproducible builds.** Two clean builds of the same commit produce byte-identical `dist/`. Any unavoidable difference needs an owner-approved allowlist entry.

**R-NFR-09 Browser support.** The last 2 versions of Chrome, Firefox, Safari and Edge, and of iOS Safari.

**R-NFR-10 Themes.** Light and dark, following `prefers-color-scheme`. No toggle required.

### 3.6 Publication (R-PUB)

**R-PUB-01 Publication and no-op.** `vpw publish`, run by the owner in the Owner account, turns the owner's publishable tree into a new state block through the stages in §4.6: prepare and rehearse, authorize, assemble, accept, deploy, and check live. A state equal to the tip's, with the same code, creates no block and deploys nothing.

**R-PUB-02 Authorization.** Only the owner authorizes a block, in the Signer account. The signer copies the candidate, accepts only regular files at publishable-tree paths (never a draft path), and checks their bytes. It derives the height and `prev` from its own history and the time from its own clock. It shows a summary (chain, height, time, code, document count; added, changed and removed paths) and a diff against its own copy of the last published state, with every invisible, bidirectional or zero-width character shown as `<U+XXXX>`. The owner approves by typing the height. The signer then mines, signs once, and records the authorization durably before it emits anything.

**R-PUB-03 Lifecycle and recovery.** A block is authorized, accepted or deployed, each a separate state (§4.6, ADR-0069). At most one authorization is pending. A pending authorization may be voided; an accepted block never can. The canonical block at each height is the one accepted into the ledger repository. Every failure is retryable or terminal and has a defined resolution (§4.6). A signer whose history is missing refuses to authorize until the owner completes recovery.

**R-PUB-04 Private preview.** The owner previews the publishable tree together with `drafts/` in `private` mode (§4.6, ADR-0073): built in the Owner account from a clean extract of the adopted code, served only on `127.0.0.1` under an unguessable base path that never appears on a command line, and never deployed. Drafts are marked, worded in `site.yml`, and their documents are byte-identical to what would be published.

**R-PUB-05 Editorial boundary and publishable tree.** A document is published if and only if it sits at an allowlisted path of the publishable tree outside `drafts/` (§2.3). Production builds read only those paths and never open `drafts/`. They fail on any other path, on a `draft` key, on mock content, and on an id used both in the tree and in `drafts/`. The engineering repository holds no real content (G-BOUNDARY).

**R-PUB-06 Adopting a software version.** Production builds use only the code version the owner adopted (§4.6, ADR-0070). Adopting checks that the commit is eligible and renders a private preview with it. Publishing reports newer eligible versions but never adopts them, so engineering activity never changes production.

---

## 4. Architecture

### 4.1 Stack

Versions checked on npm on 2026-11-27, and `@astrojs/markdown-remark` on 2026-12-03. Pin exact versions in the lockfile.

| Concern | Choice | Version |
|---|---|---|
| Framework | Astro, static output | 7.x |
| Content | Astro content collections over Markdown only (D-23, ADR-0076) | n/a |
| Feeds | `@astrojs/rss`, `@astrojs/sitemap` | 4.x, 3.x |
| Islands | Vanilla TypeScript. A UI framework needs an ADR showing it fits the budget. | n/a |
| Hashing and signatures | `@noble/hashes`, `@noble/curves`; strict Ed25519 only (§4.4.2) | 2.x |
| Reference verifier | Python, with `hashlib` and PyNaCl (libsodium), pinned with hashes (R-CRY-18, ADR-0082) | 3.13, 1.6.x |
| Math | `remark-math`, `rehype-katex`, `katex`, run through `unified()` from `@astrojs/markdown-remark`, because Astro 7's default processor (Sätteri) doesn't take remark or rehype plugins | 6.x, 7.x, 0.19.x, 7.x |
| Code highlighting | Shiki (built into Astro), css-variables theme, colored by the design tokens (§5.2) | bundled |
| Timestamps | OpenTimestamps, run only by the ledger repository's CI (R-CRY-14, §4.4.10); the client is chosen by ADR before M5 | n/a |
| Language | TypeScript, strict | current |
| Package manager | pnpm, Node LTS | current |
| Lint and format | Biome | 2.x |
| Unit and property tests | Vitest, `fast-check`, `@vitest/coverage-v8` | 5.x, 4.x |
| Mutation testing | `@stryker-mutator/core` and `vitest-runner` | 10.x |
| Acceptance tests | `@playwright/test`, `playwright-bdd` | 1.65.x, 9.x |
| Accessibility | `@axe-core/playwright` | 4.x |
| Performance | `@lhci/cli` (Lighthouse CI) | 0.16.x |
| Bundle budgets | `size-limit` | 14.x |
| HTML validation | `html-validate` | 11.x |
| Link checking | `linkinator` | 8.x |
| Secrets | gitleaks | current |
| CI | GitHub Actions | n/a |
| Hosting | Cloudflare Workers Static Assets (no Worker code). Production: the Worker `rae-rs`, by direct upload from the owner's publication workflow only. Engineering: the Worker `rae-rs-engineering`, connected to Git, with mock-only previews per branch (D-5, §4.6, ADR-0071). No deploy secrets in GitHub. | n/a |

### 4.2 Repository layout

```
.
├── CLAUDE.md                     # agent instructions (Appendix A)
├── CODEOWNERS
├── .claude/                      # owner-controlled agent harness (§6.7)
│   ├── settings.json             # hooks
│   ├── hooks/                    # guard-protected.sh, stop-gate.sh, lib.sh
│   ├── rules/*.md                # path-scoped guidance (S0.10)
│   └── agents/verifier.md        # QA subagent (S0.10)
├── docs/
│   ├── whitepaper.md             # this document
│   ├── requirements.yml          # R-IDs, source for G-TRACE (owner-controlled)
│   ├── plan.md                   # current milestone slices
│   ├── adr/                      # 0001-stack.md, 0002-gauntlet.md, ...
│   └── qa/                       # verifier reports per milestone
├── chain.pin.json                # the chain's identity, after genesis (owner-controlled)
├── features/                     # Gherkin, tagged @R-*
├── gates/                        # owner-controlled
│   ├── thresholds.json
│   ├── stryker.config.json
│   ├── lighthouserc.json
│   ├── size-limit.json
│   ├── equivalent-mutants.md
│   ├── run.mjs                   # gauntlet runner
│   ├── gauntlet/                 # one manifest per gate
│   ├── scripts/                  # gate scripts, gate-report, ratchet
│   ├── tests/                    # tests of the gate scripts
│   └── selftest/*.patch          # known-bad changes that must fail CI
├── ops/ledger-repo/              # the ledger repository's template and CI (owner-controlled)
├── scripts/
│   ├── publish/                  # vpw: resolve, prepare, rehearse, assemble, accept,
│   │                             # deploy, adopt, journal (§4.6)
│   └── …                         # globe:bitmask
├── signer/                       # vpw-sign, the signer (owner-controlled)
├── tools/reference-verifier/     # the Python verifier and fixture generator (R-CRY-18)
├── src/
│   ├── content/_mock/            # the mock publishable tree; mock drafts in drafts/
│   │                             # (real content lives in the editorial store, §2.5)
│   ├── lib/
│   │   ├── crypto/               # hash, hex, bits
│   │   ├── snapshot/             # project, merkle, manifest (§4.4.3, §4.4.5)
│   │   ├── chain/                # jcs, record, mine, pow, verify, fingerprint (§4.4.1, §4.4.2)
│   │   ├── ec/                   # toy curve over F_p
│   │   ├── ascii/                # engine, scenes/{torus,field,globe}
│   │   └── bloom/
│   ├── islands/                  # hero, globe, field, verify, search
│   ├── components/
│   ├── pages/
│   ├── styles/
│   └── generated/                # build output, gitignored
└── tests/{unit,property,kat,golden,bench}/
    └── fixtures/chain/           # the fixture chain and its clearly labelled TEST key
```

The production ledger is not in this repository. It lives in the ledger repository (R-CRY-03).

### 4.3 Build pipeline

```
content root, prepared for one build mode (§4.6.1)
  → projection v1 (§4.4.5): the published documents, byte for byte
  → snapshot (§4.4.3): leaves, root, inclusion proofs, manifest
  → records: the ledger's (production, private) or the fixture chain (preview)
  → derive (fingerprints, Bloom index, globe bitmask)
  → astro build
  → dist/
  → post-build gates: the engineering gauntlet, or the publication gate (§6.1)
```

- Astro reads only the projection's output. The projection is the only step that normalizes content (R-CRY-01).
- **Engineering builds** (`preview`) project `src/content/_mock/` and build a **fixture chain**: a committed TEST genesis, plus block 1, mined and signed at build time (milliseconds) with the TEST key in `tests/fixtures/chain/`. Block 1 commits the mock state, with `code` set to the commit being built. Previews can therefore be verified with the same tools as production, and they are labelled as a TEST chain. The fixture chain uses deterministic inputs only (P6).
- **Production and private builds** take their records from the ledger repository, plus, during assembly, the record being published (§4.6.2).
- Derived data is generated into `src/generated/` at build time, and is gitignored.
- The build itself verifies nothing. G-CHAIN and the publication gate verify what it produced (R-CRY-06, §6.1).

Publishing is the owner's local workflow, never a merge (§4.6).

### 4.4 Protocol v1

Protocol v1 is the set of byte formats and verification rules in this section. Every implementation follows it: the site and its build, `/verify/`, the publication tool, the signer, the ledger repository's CI, and the Python reference verifier, which is written from this section alone (R-CRY-18).

**Protocol v1 is frozen** (D-25, ADR-0078). Once this text is on `master`, no rule in §4.4.1 to §4.4.3 or §4.4.5 to §4.4.10 changes. A change to any of them is a new protocol version (`v` = 2), decided by the owner with an ADR, and records with `v` = 1 keep verifying under these rules forever. Two kinds of change are exempt:
- §4.4.4 describes presentation, which no verifier depends on;
- a change that only turns a refused source into an accepted one, without changing the bytes of any document projection v1 already accepts (for example, adding an element to the raw HTML allowlist in §4.4.5), is a patch version of this whitepaper, with an ADR.

The key words MUST, MUST NOT, SHOULD and MAY in this section are to be interpreted as described in BCP 14 (RFC 2119, RFC 8174) when, and only when, they appear in capitals.

#### 4.4.1 Conventions

**Primitives.**
- SHA-256 (FIPS 180-4) is the only hash, except inside Ed25519.
- Ed25519 is pure Ed25519 (RFC 8032 §5.1), with no context and no prehash.
- Production code (the site, the publication tool and the signer) uses only `@noble/hashes` and `@noble/curves` (P9). The reference verifier uses Python's `hashlib` and PyNaCl (libsodium), pinned with hashes (ADR-0082). No implementation computes curve arithmetic by hand.

**Notation.**
- `‖` is byte concatenation. `0x00` and `0x01` are single bytes.
- `UTF-8(s)` is the UTF-8 encoding of a string, with no byte order mark.
- `hex(b)` is the lowercase hexadecimal encoding of the bytes b. Uppercase hex is invalid everywhere.
- ℓ = 2^252 + 27742317777372353535851937790883648493 is the order of the prime-order subgroup of edwards25519, and B is its base point (RFC 8032 §5.1).

**The JSON profile.** Every JSON value in protocol v1 is within this profile:
- objects, arrays, strings, the booleans `true` and `false`, and integers n with 0 ≤ n < 2^53;
- no `null`, and no other numbers: no fraction, exponent or minus sign;
- object keys are ASCII and unique within their object;
- strings are sequences of Unicode scalar values. An escape for a code point from U+D800 to U+DFFF is valid only as a high surrogate escape immediately followed by a low surrogate escape.

**Canonical form.** `JCS(v)` is the JSON Canonicalization Scheme (RFC 8785) serialization of v, as UTF-8 bytes. Over the profile, these three are byte-identical:
- `JCS(v)`;
- ECMAScript `JSON.stringify` with the keys of every object sorted;
- Python's `json.dumps(v, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")`.

The profile's ASCII keys are what make the three agree. JCS sorts keys by UTF-16 code units and Python by code points, which order some non-ASCII keys differently.

**Strict parsing.** Every verifier MUST parse protocol JSON (a record, a manifest, `/chain.json`) in this order:
1. The input is valid UTF-8 and doesn't begin with a byte order mark.
2. It parses as JSON (RFC 8259).
3. It is within the profile: no duplicate key, no `null`, no number token other than an integer without sign, fraction or exponent, and every integer is checked against 2^53 explicitly. The check in step 5 doesn't catch 2^53 + 1 in every language.
4. Its fields are exactly those of its grammar: none missing, none unknown.
5. **The input bytes equal `JCS(parsed value)`.** This rejects whitespace, any other key order, `-0`, escapes JCS doesn't produce (such as `A` or `\/`), and a trailing line feed.

**Lines.** Wherever protocol v1 speaks of lines, the only line terminator is LF (U+000A). CR, U+0085, U+2028 and U+2029 are not line terminators. (Python's `str.splitlines()` splits on all of them; use `split("\n")`.)

#### 4.4.2 Blocks and records

A block commits either to one state of the website (an **ordinary block**) or to the chain's identity (the **genesis block**, §4.4.6).

**Header.** An ordinary header has exactly the fields `v`, `height`, `prev`, `time`, `root`, `code` and `nonce`. A genesis header has exactly `v`, `height`, `prev`, `time`, `msg`, `key` and `nonce`. A header whose `height` is 0 is a genesis header; any other is an ordinary header.

| Field | Grammar |
|---|---|
| `v` | the integer `1` |
| `height` | an integer, 0 ≤ n < 2^53: 0 for genesis, at least 1 for an ordinary block |
| `nonce` | an integer, 0 ≤ n < 2^53 |
| `time` | an integer number of seconds since 1970-01-01T00:00:00Z, 0 ≤ n < 2^53; the signer's own clock |
| `prev` | 64 lowercase hex characters (`^[0-9a-f]{64}$`): the previous block's H; genesis has 64 zeros |
| `root` | 64 lowercase hex characters: the root of the state's snapshot tree (§4.4.3) |
| `code` | 40 lowercase hex characters (`^[0-9a-f]{40}$`): the commit of the adopted code that built the state (R-CRY-19) |
| `msg` | a non-empty string in NFC, containing no code point of general category Cc (U+0000–U+001F, U+007F–U+009F) other than LF: the owner's genesis message (D-4) |
| `key` | 64 lowercase hex characters: an Ed25519 public key that satisfies the point predicate below |

A boolean is never an integer, and an integer is never a string: `"height": true` and `"height": "1"` are both invalid.

**Block hash and proof of work.**
- `H = SHA-256(JCS(header))`, 32 bytes, written `hex(H)`.
- **Proof of work:** the first two bytes of H are zero, that is, H has at least 16 leading zero bits (R-CRY-04, D-8). The difficulty is fixed by `v`; there is no difficulty field.
- **Mining:** with every other field set, the signer tries `nonce` = 0, 1, 2, … and takes the first nonce that meets the proof of work. Verifiers check the zero bits, not that the nonce is the smallest.

**Signature.** The signer signs H once (D-25):
- the signed message is `m = UTF-8("vpw-block-v1\n") ‖ H`, 45 bytes;
- `sig = Ed25519.Sign(sk, m)` (RFC 8032 §5.1.6), 64 bytes: `R ‖ S`, where R is bytes 0 to 31 and S is bytes 32 to 63;
- it is written `hex(sig)`, 128 lowercase hex characters (`^[0-9a-f]{128}$`).

The nonce is inside H and the signature covers H, so no one without the key can re-mine a block.

**The point predicate** (D-27). 32 bytes x satisfy the point predicate if and only if all three hold:
1. x is the canonical encoding of a point on edwards25519: decoding per RFC 8032 §5.1.3 succeeds, the encoded y-coordinate is less than p = 2^255 − 19, and the sign bit is 0 when the x-coordinate is 0;
2. the point is not of small order: [8]P is not the identity;
3. the point is torsion-free: [ℓ]P is the identity.

Together, 2 and 3 say that P lies in the prime-order subgroup and is not the identity.

**A valid signature.** `sig` is a valid signature by the key A (32 bytes) over m if and only if:
1. `sig` is 64 bytes, and S, read as a little-endian integer, is less than ℓ;
2. A and R both satisfy the point predicate;
3. [S]B = R + [k]A, where k = SHA-512(R ‖ A ‖ m), read as a little-endian integer, mod ℓ.

When A and R lie in the prime-order subgroup, this equation and the cofactored equation [8][S]B = [8]R + [8][k]A accept exactly the same signatures. A verifier that checks either therefore agrees with one that checks the other. Without condition 2 on R, the key holder could make a signature that one accepts and the other rejects.

Implementations MUST check the point predicate with library functions, never with hand-written arithmetic:

| Implementation | Point predicate | Signature |
|---|---|---|
| `@noble/curves` | `ed25519.Point.fromBytes(x, false)` succeeds, then `!isSmallOrder()` and `isTorsionFree()` | `ed25519.verify(sig, m, A, { zip215: false })` |
| PyNaCl | `nacl.bindings.crypto_core_ed25519_is_valid_point(x)` | `nacl.signing.VerifyKey(A).verify(m, sig)` |

`@noble/curves` verifies by ZIP-215's rules unless told otherwise. ZIP-215 MUST NOT be used: it accepts encodings that RFC 8032 rejects. G-KAT holds the vectors that both implementations must judge alike (§6.1).

**Record.** `record = JCS({"header": header, "sig": hex(sig)})`. Those bytes are the block file: no byte order mark and no trailing line feed. A record holds nothing else. Timestamp proofs and statuses live in other files (§4.4.8). The ledger repository stores it at `blocks/<height>.json`, and the site serves the same bytes at `/chain/<height>.json`.

From the command line, `jq -cjS .header < 7.json | sha256sum` prints H for any header within this grammar, because `msg` holds no control characters (checked with jq 1.7.1).

#### 4.4.3 Snapshot: documents, tree, proofs and manifest

A **state** is the set of documents published together. Each **document** has:
- an identity, its **path**, which is exactly one of `site.json`, `posts/<id>.md`, `work/<id>.md` or `log/<id>.json`, where `<id>` matches `^[a-z0-9]+(-[a-z0-9]+)*$`;
- its **bytes**, produced by the projection (§4.4.5).

The site serves a document's exact bytes at `/` followed by its path (R-CRY-09).

**Content hash.** `contentHash = SHA-256(document bytes)`. So `curl -s https://<site>/posts/<id>.md | sha256sum` prints `hex(contentHash)`.

**Leaf.** `leaf = SHA-256(0x00 ‖ contentHash ‖ UTF-8(path))`. Binding the path into the leaf means a document can't be moved to another path under the same root.

**Order.** The documents of a state are sorted by the bytes of `UTF-8(path)`, ascending (paths are ASCII). A document's **index** is its position in that order, from 0. The tree size n is the number of documents.

**Tree** (RFC 6962 §2.1). With D[0:n] the leaves in order:
- `MTH(D[0:0]) = SHA-256("")`, the empty string's hash;
- `MTH(D[i:i+1]) = D[i]`, the leaf itself;
- for n > 1: `MTH(D[0:n]) = SHA-256(0x01 ‖ MTH(D[0:k]) ‖ MTH(D[k:n]))`, where k is the largest power of two less than n.

The state's **root** is `MTH` over all its leaves. Domain separation (0x00 for leaves, 0x01 for nodes) prevents second-preimage attacks. The last leaf is never duplicated: Bitcoin's tree does that, and it led to CVE-2012-2459.

**Inclusion proof.** The proof for index m in a tree of size n is RFC 6962's audit path `PATH(m, D[0:n])`, listed from the leaf upward:
- `PATH(0, D[0:1])` is empty;
- for n > 1 and m < k: `PATH(m, D[0:n]) = PATH(m, D[0:k]) : MTH(D[k:n])`;
- for n > 1 and m ≥ k: `PATH(m, D[0:n]) = PATH(m − k, D[k:n]) : MTH(D[0:k])`.

**Checking a proof** (RFC 9162 §2.1.3.2). Given index m, size n, a leaf and its proof:
1. If m ≥ n, fail. Set fn = m, sn = n − 1, r = leaf.
2. For each p in the proof, in order:
   1. if sn = 0, fail;
   2. if fn is odd or fn = sn: set r = SHA-256(0x01 ‖ p ‖ r); then, while fn is not 0 and fn is even, shift fn and sn right by one;
   3. otherwise, set r = SHA-256(0x01 ‖ r ‖ p);
   4. shift fn and sn right by one.
3. Succeed if and only if sn = 0 and r equals the expected root.

**Manifest.** `/manifest.json` is `JCS` of:

```
{"v":1, "height":<h>, "root":"<hex>", "documents":[{"path":"<path>", "hash":"<hex>", "index":<i>, "proof":["<hex>", …]}, …]}
```

- `height` and `root` are the tip's. `documents` lists every document of the tip's state in index order, with its content hash, index and proof.
- The manifest describes the current state only. It is derived, and it is never part of a block or of the ledger (R-CRY-17).

#### 4.4.4 Fingerprint

- Input: the 32-byte block hash. Bits are read most significant bit first, starting from byte 0. The cell at row r, column c is `bit[16r + c]`.
- SVG: `viewBox="0 0 16 16"`, a single merged `<path>` for set bits, `fill="currentColor"`, `shape-rendering="crispEdges"`, `role="img"`, and an `aria-label` from the fingerprint label in `site.yml`, filled in with the block height and the first 16 hex characters of the hash.
- Unset bits are not drawn. A variant with muted dots MAY be used in lists.
- Text form, for the CLI and the command-line procedure: rows of `██` (set) and `··` (unset).
- The same hash MUST produce a byte-identical SVG (golden test).

#### 4.4.5 Projection v1 and the publishable tree

The projection `project(root, mode) → {(path, bytes)}` turns a content root (§2.3) into published documents (D-28, ADR-0079).

- **Input:** the publishable tree's sources `site.yml`, `posts/<id>.md`, `work/<id>.md` and `log/<id>.yml`, and `drafts/` with the same layout.
- **Output:** the documents `site.json`, `posts/<id>.md`, `work/<id>.md` and `log/<id>.json` (§4.4.3).
- **Properties:** pure and deterministic: the same sources always give the same bytes. **Idempotent:** projecting the output again, with `site.json` read as `site.yml` and `log/<id>.json` as `log/<id>.yml`, gives the same bytes. Every JSON document is also a YAML document, so the projection reads its own output.

**Eligibility** (R-PUB-05). In `production` mode the projection reads only allowlisted paths and never opens `drafts/`. It fails on:
- any other file outside `drafts/`;
- an id that doesn't match the id grammar;
- the same id in the tree and in `drafts/`, within one collection;
- a `draft` key;
- `mock: true`.

The `private` and `preview` modes are described in §4.6.1. A draft projected in `private` mode gets exactly the bytes publishing it would give.

**Text rules.** These apply to every source file, in this order:
1. The bytes MUST be valid UTF-8. A leading byte order mark is removed.
2. CRLF and lone CR become LF.
3. The text is normalized to NFC.
4. The projection fails on U+FFFE, U+FFFF, and every code point of general category Cc (U+0000–U+001F, U+007F–U+009F) except LF, and except TAB in a Markdown body.

**Source format.**
- A Markdown source starts with a line `---`, then the front matter, then a line `---`, then the body.
- Front matter and data sources are YAML 1.2 (core schema), and a duplicate key fails.
- Values are validated against the collection's schema (R-CNT-01) or the site schema. Any violation fails.

**Edge whitespace** (D-28). The projection rejects rather than trims wherever trimming could change what the owner meant or what the Markdown means. W is the set of code points that ECMAScript's `String.prototype.trim` removes: U+0009–U+000D, U+0020, U+00A0, U+1680, U+2000–U+200A, U+2028, U+2029, U+202F, U+205F, U+3000 and U+FEFF.
- **Field values.** In a post, work entry or log entry, no string value, at any depth (tags, list items, link labels and addresses included), may begin or end with a code point in W. The site trims these values when it renders them, so a value with edge whitespace would be committed in one form and shown in another. Strings in `site.json` are committed as written, and nothing trims them.
- **Body,** in this order:
  1. Leading blank lines (lines of only SP and TAB) are removed.
  2. If the body now begins with a code point in W, the projection fails. An indented first line would change meaning: it would be committed as an indented code block and rendered as a paragraph.
  3. Trailing blank lines and trailing LFs are removed.
  4. If the body now ends with a code point in W, the projection fails.
  5. A non-empty body gets exactly one final LF.
- **All other whitespace is kept byte for byte:** indentation, blank lines between blocks, trailing spaces that make a hard line break inside the body, and tabs.

**Markdown checks.** Outside code spans and code blocks, the projection fails on:
- an HTML comment;
- raw HTML (protocol v1's raw HTML allowlist is empty);
- a link reference definition that no link uses.

These catch private notes that would be invisible on the page but present in the published bytes.

**Output: posts and work entries.** The document is `"---\n" + JCS(fields) + "\n---\n"`, followed, when the body isn't empty, by `"\n" + body`. The fields are:
- every public field of the collection (R-CNT-01), with defaults filled in: `tags`, `stack`, `outcomes` and `links` are `[]`, `lang` is `"en"`, `featured` is `false` and `orgVisibility` is `"redacted"`;
- optional fields without a default (`orgDescriptor`, `period.end`) only when present;
- never `mock`;
- **never `org` when `orgVisibility` is `"redacted"`,** so a redacted name never reaches a published document;
- dates as bare `YYYY-MM-DD` strings (a source date with a time of day fails), and months as `YYYY-MM`;
- tags in the owner's order, with exact duplicates removed (the first is kept);
- integers within the JSON profile, so `order` is at least 0.

**Output: data documents.** `log/<id>.json` is the `JCS` of the validated entry, and `site.json` is the `JCS` of the validated site object (optional log fields `url` and `note` only when present; never `mock`). There is no trailing LF.

**What changed from 0.9.0's canonical post bytes, which this replaces:** the whole document is hashed, not a header and a body; `date` is committed; tags keep the owner's order; and the path is bound into the leaf.

#### 4.4.6 Genesis

Genesis is an explicit exception to the ordinary block (D-26). It establishes the chain's identity.
- **Header:** `{v:1, height:0, prev:"0"×64, time, msg, key, nonce}`, mined like any block, and signed by the key it names.
- **Contents:** the owner's genesis message, inline and written by the owner (D-4), and the public key. No `root` and no `code`: genesis commits to no website content and no software (R-CRY-05).
- **Block 1 is the first authorized content state.**
  - Verifiers and `/chain/` label genesis as the chain's identity, with no content committed.
  - Nothing is deployable at height 0, and verifying a genesis-only chain reports that no content is committed.
- **The pin.** `chain.pin.json` in the engineering repository holds a JSON object with exactly two fields, `genesis` (block 0's `hex(H)`) and `key` (genesis's `key`). It is owner-controlled and never changes (R-CRY-05, §6.3). It is parsed as JSON within the profile, but its bytes need not be canonical.
- **Launch order:**
  1. the genesis ceremony in the Signer account;
  2. genesis accepted into the ledger repository;
  3. the owner's pin PR merges;
  4. the owner adopts that commit;
  5. the first publication creates block 1.

#### 4.4.7 Verification

Each algorithm returns valid, or the first step that failed. A verifier MUST report which step failed.

**Record** at height h, under key K:
1. The record parses strictly (§4.4.1) as `{"header", "sig"}`, and the header follows the grammar for its height (§4.4.2).
2. The header's `height` is h.
3. H meets the proof of work.
4. `sig` is a valid signature by K over `UTF-8("vpw-block-v1\n") ‖ H`, including the point predicate on R.

**Chain**, records r₀ … rₜ:
1. r₀ is a genesis header. Its `key` satisfies the point predicate, and r₀ is a valid record at height 0 under its own key. That key is K.
2. If the pin is available: `hex(H₀)` equals the pin's `genesis`, and K equals its `key`.
3. For each i from 1 to t: rᵢ is a valid record at height i under K, its `prev` equals `hex(Hᵢ₋₁)`, and its `time` is at least rᵢ₋₁'s `time`.
4. The tip is rₜ. A chain with t = 0 is valid and commits no content.

**Two records at one height.** Two different valid records at the same height are **equivocation**. A verifier that sees both reports it, and doesn't silently pick one. The canonical one is defined in §4.4.8.

**Website**, given a valid chain, `/manifest.json`, and the documents at their paths:
1. The tip's height is at least 1. Otherwise, report that no content is committed.
2. The manifest parses strictly, and its `height` and `root` equal the tip's.
3. Its paths follow the path grammar, are unique, and are listed in byte order with indices 0 … n−1.
4. The leaves computed from each entry's `path` and `hash` give the tip's `root`, and each entry's proof checks against it (§4.4.3).
5. Every document, fetched from `/` followed by its path, hashes to its entry's `hash`.

**Document**, given its bytes, path, index, the tree size, a proof and a height h:
1. Compute its leaf.
2. The proof checks against the `root` of the block at height h.
3. That block is on a valid chain, up to the tip or up to a checkpoint the visitor kept. A checkpoint is a pair (height, `hex(H)`) saved earlier. The chain is valid if it holds a record with that H at that height, and the current chain extends it.

#### 4.4.8 Ledger, canonicity and the site's mirrors

**The ledger repository** is public, belongs to the owner, and only the owner pushes to it (R-CRY-03, §2.5):
- `blocks/<h>.json`: the records, never modified;
- `ots/<h>.ots`: the OpenTimestamps proofs, written by its CI (§4.4.10);
- `README`: how to verify by hand.

**The canonicity rule (normative).** The canonical block at height h is the record **accepted into the ledger repository** at h, and accepted records never change. Any other validly signed record at h is non-canonical, whether it was voided, lost with a machine or replayed from a backup. The ledger repository's history and the earliest OpenTimestamps anchor show which record was accepted (D-16).

**Site mirrors** (R-CNT-02):
- `/chain/<h>.json`: the same bytes as `blocks/<h>.json`;
- `/chain/<h>.ots`: the same bytes as `ots/<h>.ots`, when it exists;
- `/key/`: the public key and its fingerprint;
- `/chain.json`: the `JCS` of

  ```
  {"v":1, "asOf":<t>, "blocks":[{"record":<the record, as a JSON object>, "ots":{"status":"none"|"pending"|"anchored", "bitcoin":<n>}}, …]}
  ```

  - `blocks` is in height order, from 0.
  - `JCS(blocks[h].record)` equals the bytes of `/chain/<h>.json`.
  - `ots.bitcoin` is present only when `status` is `"anchored"`, and is the Bitcoin block height of the anchor.
  - `asOf` is the time, in Unix seconds, of the evidence snapshot taken at the publication. Statuses are true as of then, and refresh at the next publication (R-CRY-14).
  - Statuses aren't covered by any signature, and no verifier depends on them.

#### 4.4.9 The signer: authorization, history and recovery

**The trusted base** is `vpw-sign` (ADR-0080): TypeScript using `@noble/*` only, with its own lockfile and its own Node, installed in the Signer account from a pinned commit of `signer/`. It **never parses content**: no YAML, Markdown or projection code.

**Authorization** (R-PUB-02):
1. The owner switches to the Signer account at the login window.
2. The signer copies the candidate from the exchange folder. It accepts regular files only (checked with `lstat` and opened with `O_NOFOLLOW`), up to a size cap.
3. It checks every file's bytes:
   - valid UTF-8, LF line endings, no byte order mark;
   - no code point of general category Cc other than LF and TAB;
   - a path from the path grammar of §4.4.3, which can never name a draft.
4. It computes the leaves and the root. `height` and `prev` come from its own history, `time` from its own clock, and `code` from the candidate.
5. It shows a summary: the chain, height, time, `code`, the document count, and the added, changed and removed paths. `code` is shown as "unchanged" or "X → Y (adopted)".
6. It shows a `diff -u` against its own copy of the last accepted state, with every non-printing, bidirectional or zero-width character shown as `<U+XXXX>`.
7. The owner types the height. The signer mines, signs H once, **appends the authorization to its history durably**, and only then writes the record to the exchange folder.

**History.** `history.log` is append-only. Each entry is one line, `JCS(entry) + "\n"`, where an entry is:

```
{"height":<h>, "H":"<hex>", "status":"authorized"|"accepted"|"voided", "t":<seconds>, "record":"<the record bytes, as a string>"}
```

`record` is present only on `authorized` entries.
- **Durability:** every append is written, then the file and its directory are fsynced, before the signer emits anything. A trailing partial line, one without its final LF, is discarded on start: nothing was emitted for it.
- **Invariants:**
  - (S1) at most one `authorized` entry is pending, and it is always the highest;
  - (S2) height h may be authorized only once h − 1 is accepted and no authorization is pending. The signer learns that h − 1 is accepted when the candidate's claimed ledger tip equals the H it stored;
  - (S3) asked again for a pending height, the signer emits the stored record again;
  - (S4) **void** applies only to a pending authorization and needs a typed confirmation. It appends a `voided` entry; the record bytes are erased, and `(h, H)` is kept;
  - (S5) an accepted entry can never be voided.
- No database and no consensus. The only state that exists nowhere public is the one pending authorization (copied into the owner's journal) and the hashes of voided entries.

**Recovery is fail-closed** (R-PUB-03). If the history is missing or unreadable (a new machine, a restored seed), the signer starts in recovery and refuses to authorize until the owner has done all three of these:
1. entered the public tip, its height and a prefix of its H, **checked on another device** against the ledger repository;
2. supplied any surviving pending record (from the journal, an old machine or a backup), which the signer validates; the owner then completes it (emits it for acceptance) or voids it;
3. if none can be found, typed the attestation "no surviving authorization above <tip>", which is recorded durably.

Authorization then resumes at tip + 1. A stale authorization that surfaces later is non-canonical (§4.4.8). If an old machine comes back, its signer is wiped once any pending record has been taken from it.

**The key is permanent for protocol v1** (D-7). If it is compromised or lost, the owner publishes a statement and starts a new genesis whose `msg` names the old tip. Rotating keys within a chain would be protocol v2.

#### 4.4.10 Timestamps

OpenTimestamps runs only in the ledger repository's CI, from code pinned by commit and with only that repository's token (R-CRY-14, ADR-0081):
- **On each push:** verify the chain with both verifiers; check that the push only appends; check that each new block's `code` is eligible (§4.6.4); then stamp the record file, `blocks/<h>.json`. The stamp covers the header and the signature.
- **On a schedule:** upgrade pending proofs. A proof counts as **anchored** only once its attestation matches Bitcoin block headers from at least 2 independent sources.
- **On the site:** statuses are "not yet submitted", "pending", or "anchored in Bitcoin block N", worded in `site.yml`, as of the evidence snapshot (§4.4.8). "Anchored" is shown only after the publication gate has checked the proof offline against headers fetched at that snapshot.
- Builds, tests and visitors' browsers never contact calendars or block explorers.
- The OpenTimestamps client and its version are fixed by an ADR before M5, after a trial in a disposable repository.

A timestamp proves that a record existed before its anchor. It plays no part in a record's validity.

#### 4.4.11 Worked examples

Every value below was computed with `@noble/hashes` and `@noble/curves`. Each was then recomputed independently with Python's `hashlib` and PyNaCl, and checked with `sha256sum` and `jq`. **Everything here is TEST material:** the seed is public, the chain is not the owner's, and no production record uses any of it.

**TEST key.**

| | Value |
|---|---|
| seed | `SHA-256(UTF-8("vpw-test-seed-v1"))` = `52ac5c7bd81d4bb2cab35862118be2fd4c591a412f82746ba6752153282b1eb5` |
| public key | `3fb130ce3e1d2807bcbe9aa3dd4e9108115bfef5089e0896d0f30bd7b4e26147` (satisfies the point predicate) |

**Three documents** (projection v1 output; `␊` marks each LF, and the files hold the bytes exactly as shown):

`log/2026-01-test.json`, with no trailing LF:

```
{"date":"2026-01-15","kind":"release","title":"TEST release for the worked example"}
```

`posts/worked-example.md`:

```
---␊
{"date":"2026-01-20","lang":"en","summary":"A TEST post for the protocol v1 worked examples.","tags":["example","test"],"title":"Worked example"}␊
---␊
␊
Hello, chain. This TEST document exists only to show the arithmetic.␊
```

`work/test-entry.md`, with an empty body; `org` is absent because the entry is redacted:

```
---␊
{"featured":false,"links":[],"order":1,"orgDescriptor":"A TEST organization","orgVisibility":"redacted","outcomes":[],"period":{"start":"2025-01"},"role":"TEST role","stack":["typescript"],"title":"TEST work entry"}␊
---␊
```

**Leaves**, in path byte order:

| Index | Path | Content hash | Leaf `SHA-256(0x00 ‖ contentHash ‖ UTF-8(path))` |
|---|---|---|---|
| 0 | `log/2026-01-test.json` | `065bfeb203c4a04cf6ee4f75cac59022a5c2731a614ee80963fdff8b2bc36b11` | `b37119d63e49e773d1161e45a043519a26f904c1e0926db3129cd11956512469` |
| 1 | `posts/worked-example.md` | `b311b978ef65f409a424f623b4693e02a6f20c35b8b1ca69383543f6bbd23bfd` | `ecabe214d0a8dff55e295da572c37dfce885d15d120f500153d1af379d93b7fb` |
| 2 | `work/test-entry.md` | `8c03a2486750fc201fb47e1907c27da4ed1138fe26dcf1a5607f3aa8dd6243e1` | `62ceef725587ad6e51ad412607073f50550678f543fb93f2b665bb327ab05b8e` |

**Tree** (n = 3, so k = 2):
- `SHA-256(0x01 ‖ leaf₀ ‖ leaf₁)` = `70d267266cad10bb176477a7a1694cf175dec07eb53ad1f82275d2eac9bf79a1`
- **root** = `SHA-256(0x01 ‖ that ‖ leaf₂)` = `8ed2ba3cf647abcd8b585c6d50ef206c9a58bc095688ae6fcae5a2303447c179`
- The empty tree's root would be `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`.

**Proof for index 1** (`posts/worked-example.md`, n = 3): `[leaf₀, leaf₂]`.
1. Start: fn = 1, sn = 2, r = leaf₁.
2. p = leaf₀: fn is odd, so r = SHA-256(0x01 ‖ leaf₀ ‖ leaf₁) = `70d26726…`; fn is odd, so the inner shift doesn't run; then fn = 0, sn = 1.
3. p = leaf₂: fn = 0 is even and not equal to sn, so r = SHA-256(0x01 ‖ r ‖ leaf₂) = `8ed2ba3c…`; then fn = 0, sn = 0.
4. sn = 0 and r is the root.

The proofs for indices 0 and 2 are `[leaf₁, leaf₂]` and `[70d26726…]`.

**Genesis** (`time` 1798761600, which is 2027-01-01T00:00:00Z). `JCS(header)`, where `<key>` stands for the 64 hex characters of the TEST public key above:

```
{"height":0,"key":"<key>","msg":"TEST genesis for the protocol v1 worked examples. This is not the owner's chain.","nonce":460,"prev":"0000000000000000000000000000000000000000000000000000000000000000","time":1798761600,"v":1}
```

- Mining tried nonces 0 to 460; 460 is the first that meets the proof of work.
- H₀ = `0000c21358b2bd0388e285922318f66c1fd178ec77e470daf1ae1b5fe1cd77e7`
- m = `7670772d626c6f636b2d76310a` ‖ H₀ (the first 13 bytes are `vpw-block-v1␊`)
- sig = `c0852f677a7318d9e146b907dca3456d840f0697f10d9cad3be9f12840df96df4b822c7245063a04211c869473acabe55f92eeaefe30843180c13f2b02633b00` (R satisfies the point predicate)
- The record, `/chain/0.json`, is `{"header":` + the header above + `,"sig":"c0852f67…3b00"}`, with no trailing LF.

**Block 1** (`time` 1798848000, the root above, and `code` `3124169ea38e3f58aa6ec3fb937d4ce8b63b3e34`). `JCS(header)`:

```
{"code":"3124169ea38e3f58aa6ec3fb937d4ce8b63b3e34","height":1,"nonce":104184,"prev":"0000c21358b2bd0388e285922318f66c1fd178ec77e470daf1ae1b5fe1cd77e7","root":"8ed2ba3cf647abcd8b585c6d50ef206c9a58bc095688ae6fcae5a2303447c179","time":1798848000,"v":1}
```

- Nonce 104184 is the first that meets the proof of work.
- H₁ = `00001c660d482ec69193941ea95c343a459a8d263a4c3fae119bc830abc47037`
- sig = `79638636c5addc4fd139d076b9436218d5672947fd0a12247b4f0d18fbae0ab66e54dff683561473ea5a4622d496019e62a38c6c8b960e238557c7c8e88fe60c`
- The record, `/chain/1.json`:

  ```
  {"header":{"code":"3124169ea38e3f58aa6ec3fb937d4ce8b63b3e34","height":1,"nonce":104184,"prev":"0000c21358b2bd0388e285922318f66c1fd178ec77e470daf1ae1b5fe1cd77e7","root":"8ed2ba3cf647abcd8b585c6d50ef206c9a58bc095688ae6fcae5a2303447c179","time":1798848000,"v":1},"sig":"79638636c5addc4fd139d076b9436218d5672947fd0a12247b4f0d18fbae0ab66e54dff683561473ea5a4622d496019e62a38c6c8b960e238557c7c8e88fe60c"}
  ```

- `jq -cjS .header < 1.json | sha256sum` prints H₁.
- Its fingerprint, in text form (the first row is empty because of the proof of work):

  ```
  ································
  ······██████······████····████··
  ········████··██··██····██······
  ····██··██████··████······████··
  ██····██······████····██····████
  ██····██··██··········████████··
  ██··██··██····██··██··██████····
  ····████··██········██████··██··
  ··██······██··████····████··██··
  ██······████··██····██····████··
  ····██████··██····██····████····
  ····██████████████··██··██████··
  ······██······████····████··████
  ████····██··········████········
  ██··██··██··████████······██····
  ··██████············████··██████
  ```

**The manifest** for this state, at height 1, is `JCS` of:

```
{"documents":[{"hash":"065bfeb2…6b11","index":0,"path":"log/2026-01-test.json","proof":["ecabe214…b7fb","62ceef72…5b8e"]},{"hash":"b311b978…3bfd","index":1,"path":"posts/worked-example.md","proof":["b37119d6…2469","62ceef72…5b8e"]},{"hash":"8c03a248…43e1","index":2,"path":"work/test-entry.md","proof":["70d26726…79a1"]}],"height":1,"root":"8ed2ba3c…c179","v":1}
```

Hashes are shortened here; the real manifest holds them in full.

### 4.5 Client JS policy

Islands exist only where R-CNT-02 lists them. Hero, globe and 404 are plain script files loaded with the page, and their motion waits until some of the drawing is on screen (R-ASC-04, ADR-0127). Verify and search are plain script files too, loaded only on their own pages. Everything else is static HTML and CSS.

"Client JS" and "script" in requirements and scenarios mean script a browser runs: classic or module scripts, inline or loaded. A JSON-LD data block, `<script type="application/ld+json">`, is structured data, not client JS. Browsers never run it and the CSP doesn't apply to it. It is allowed on any page, G-JS doesn't count it, and it MUST NOT contain a `<` that could close the element (ADR-0064).

### 4.6 Publication

#### 4.6.1 Build modes

`SITE_ENV` sets the mode (ADR-0073). Unset means `preview`, and any other value stops the build. Each build reads a single content root, which a preparation step fills with what its mode allows; the build never chooses between real and mock folders itself.

| Mode | Reads | Built in | Served |
|---|---|---|---|
| `production` | the publishable tree only (R-PUB-05) | the Owner account, from a clean extract of the adopted code | the production Worker |
| `private` | the publishable tree and `drafts/`; a missing type falls back to `src/content/_mock/`, with the mock marker | the Owner account, from a clean extract | `127.0.0.1` only, under an unguessable base path that never appears on a command line, with a host check; never deployed (R-PUB-04) |
| `preview` | `src/content/_mock/` only | engineering CI and the agents' clone in the Owner account | the engineering Worker, as a TEST chain, with `X-Robots-Tag: noindex` |

The owner starts the private preview with `pnpm preview:private <store> [--port <n>]`. It reads the base path from `<store>/private-preview` (§2.5), builds `<store>/content` in `private` mode and serves the build. A private build runs only with network access denied, and refuses to run otherwise (ADR-0113).

In `private` mode, drafts are listed in a sidecar, `preview.json`, and rendered with a marker worded in `site.yml`; the documents themselves are byte-identical to what would be published. A build outside `private` mode MUST refuse `preview.json`.

#### 4.6.2 Publication stages

The owner runs `vpw publish` in the Owner account (R-PUB-01). Validation happens before anything is signed.

1. **Resolve and prepare.** Read the adopted version and the ledger tip; prepare the candidate root from the publishable tree. Unknown paths, controls, mock content and redacted names fail here. A candidate equal to the tip's state, with the same code, ends the run: nothing is published.
2. **Rehearse.** Build the candidate with the current ledger plus a placeholder block of the same shape, and run the whole publication gate on it, without network access.
3. **Authorize.** The owner switches to the Signer account and approves, or declines, the summary and diff the signer shows (R-PUB-02). The signer mines, signs once, records the authorization durably, and only then writes the record.
4. **Assemble.** Build again with the real record. The result MUST be byte-identical to the rehearsal outside the block's own slots, and both verifiers MUST accept it.
5. **Accept.** Push the record to the ledger repository. The push is refused unless the remote tip equals the block's `prev`.
6. **Deploy.** Upload exactly the assembled build to the production Worker. A tip at height 0 is never deployed.
7. **Check live.** The live tip equals the ledger's tip, and the live site verifies.

#### 4.6.3 Lifecycle and failure classes

```
 CANDIDATE ──gate fails──► nothing authorized; fix the content
     │ the owner approves in the Signer account
     ▼
 AUTHORIZED (private; at most one; durable in the signer's history)
     │ assembly passes                 │ assembly fails terminally, the owner withdraws,
     ▼                                 ▼ or it must not become public
 ACCEPTED (in the ledger repository)   VOIDED (record erased, hash kept; the height can be used again)
     │ deployment passes
     ▼
 DEPLOYED (the live tip, verified)
```

- **Authorized, accepted and deployed are separate states** (ADR-0069). A block certifies authorization, not deployment: an accepted block that is never deployed is legitimate, and the owner fixes forward with the next height.
- **Void only before acceptance.** An accepted block can never be voided.
- **Canonicity.** The canonical block at a height is the record accepted into the ledger repository at that height, and accepted records never change. Any other validly signed record at that height is non-canonical, whether it was voided, lost with a machine or replayed from a backup.
- **Recovery is fail-closed.** A signer whose history is missing refuses to authorize until the owner has entered the public tip (checked on another device) and has either handed over any surviving pending record, to complete or void it, or typed an attestation that none exists.

| Stage | Retryable | Terminal | Resolution |
|---|---|---|---|
| Prepare and rehearse | a crash, a flaky browser | the content fails a check | fix the content; nothing is signed |
| Authorize | a crash before the durable write (no output) | the owner declines | nothing is signed; after the durable write, the signer emits the same record again |
| Assemble | a crash | the output differs outside the block's slots, or verification fails | void, fix the code, adopt it, publish again |
| Accept | a network or GitHub outage; authentication | the remote tip isn't `prev`; the ledger was tampered with | retry; investigate. Voiding is still possible |
| Deploy | a Cloudflare outage | a defect found after acceptance | retry; or leave the block accepted and not deployed, and fix forward (the site stays at the previous height) |
| Live check | propagation delay | the served bytes differ | upload the saved build again; investigate the host |

#### 4.6.4 Software version adoption

Production uses only the code version the owner adopted (R-PUB-06, ADR-0070).

- **Eligible** means reachable from `master` with a green `gauntlet` check. It is necessary, and never sufficient.
- **Adopted** means recorded as `{code}` in `~/vpw/release.json`. `vpw adopt <sha>` checks eligibility, renders a private preview with the new code, and updates `release.json`.
- `vpw publish` reports newer eligible commits, for information only, and never adopts them. After an adoption, publishing makes a block in which only `code` changed.
- The signer shows any change of `code` prominently, and the ledger repository's CI re-checks eligibility publicly (R-CRY-19).

#### 4.6.5 Hosting

Two Workers on the owner's Cloudflare account (D-5, ADR-0071):

- **`rae-rs` (production):** direct upload only, from the owner's publication workflow, with a token scoped to Workers kept in `~/vpw/secrets/`. Preview URLs are off, and the `workers.dev` address is turned off once a domain exists. Hosting rollbacks are forbidden: a rollback is a new block.
- **`rae-rs-engineering`:** connected to Git; it serves `preview` builds of every branch and of `master`.

The production check (ADR-0026) runs after each deploy, daily and on demand, against the live sitemap's routes. The daily check also compares the live tip with the ledger's tip, and rebuilds the live state on Linux from public inputs (the published documents, the ledger's records and the tip's `code`), which must equal the live site byte for byte. In a trial, mock builds on macOS and on Linux from the same inputs were byte-identical. The trial is repeated once the fixture chain exists.

### 4.7 Threat model

Boundaries are of four types: **C** cryptographic, **O** enforced by the operating system, **P** procedural or operational, **E** editorial policy. Tests are never a boundary.

| Threat | Type | Mitigation | Residual |
|---|---|---|---|
| A draft published by accident | O/P | The publishable tree: production never opens `drafts/`, and the signer's path allowlist can't express a draft path. A planted canary draft, leak scans, the signer's diff | The owner moves a document into the tree without reading the diff |
| Drafts or secrets reaching agents | P | §2.3 and §2.4 forbid it; Claude Code's settings deny agents reading the store, `~/.ssh/` and the exchange folder (§6.7); the key stays in the Signer account | Another vendor's agent, a process started outside Claude Code's sandbox, or a dependency an agent installs reads what the owner can (ADR-0100) |
| Drafts on the private preview | O/P | An unguessable base path kept off the command line; `127.0.0.1`; a host check | none material |
| A draft read by a compromised dependency in the Owner account | O/P | Network denied for steps that read the store; dependency install scripts denied; G-DEPS | Exfiltration if network denial fails, or through what it doesn't cover. For the private build, Node's permission model covers JavaScript's APIs only, so a native addon or worker thread the build allows could still open the network. The private preview's server listens, so it isn't denied the network; its code opens no connection (ADR-0113) |
| Leak of historical content | E/P | Blocks carry roots only. No old manifests are published. The ledger holds records and proofs only. Voided records are erased | Third-party archives; guessable roots |
| Leak through a root accepted but never deployed | C/P | Validation runs before signing; voiding is possible until acceptance; acceptance happens only after assembly | A low-entropy secret in an accepted root |
| Key theft | O | The Signer account (seed `0600`, excluded from Time Machine); a separate offline seed backup | A root compromise |
| Malicious or defective agent code | O/P | The signer is owner-controlled and parses no content. Publication runs adopted code from clean extracts. The boundary gate | Adopted code mishandling drafts in the Owner account |
| Unauthorized signing | O/C | The login window for every approval; a typed height; the signer derives everything it shows | none material |
| Display spoofing (escapes, bidirectional text) | O/C | Preparation rejects controls; the signer checks bytes and shows invisible characters | none material |
| Content changed after authorization | C | The signer's own copy; assembly equal to the rehearsal outside the block's slots; the verifiers; the deploy uploads exactly the gated build; the live check | none material |
| Rendered output differs from what was committed, or copy that isn't committed | P | The build reads only prepared documents. A text-containment check at publication. A daily public rebuild. The owner's preview of each publication | An engineering and procedural guarantee, not a cryptographic one |
| Truncation, replacement or equivocation | C/P | The pin; append-only checks in the ledger's CI and the gate; the signer's invariants; canonicity by acceptance; OpenTimestamps; checkpoints | First-time visitors without a checkpoint |
| Replay of an older state, or rollback | P | The live tip must equal the ledger's tip; hosting rollbacks are forbidden; the daily check | Undetectable by a first-time visitor |
| Concurrent publications | O/C | A lock on the store; at most one pending authorization; the push is refused unless the remote tip equals `prev`; one signing machine | none |
| Interrupted or failed publication | P | The failure classes (§4.6.3); the journal; the signer emits the same record again; void before acceptance; the saved build | The ledger ahead of the live site for a while (flagged) |
| Unintended software upgrade | P | Explicit adoption; the signer shows any change of `code` | none |
| Signing history lost | P | The history is written durably and copied to the journal; fail-closed recovery; the canonicity rule | A stale authorization may surface (it is non-canonical) |
| Timestamp failures or pending proofs | P/C | The ledger's CI stamps again; checks against 2 or more sources; an offline re-check in the gate | Visitors who don't run `ots verify` trust the label |
| Deploy token theft | O/P | Kept only in the Owner account; scoped to Workers. Signatures make tampering evident | Defacement until detected |
| Old deployments reachable | P | Production preview URLs off; `workers.dev` off once a domain exists; G-HEADERS checks both Worker configurations | Cloudflare's internal retention |
| The engineering site taken for the real one | P | The mock marker; the TEST chain label; `X-Robots-Tag: noindex` | none |
| A linked image changed or removed by its host | P | Only allowlisted hosts, the owner's own store first, listed in `site.yml`; the site commits the address and alt text, and says so (§4.8) | The picture can change without a new block |

**What each kind of boundary guarantees:**
- **Cryptographic:** a document matches its hash; a document belongs to a state; the pinned key authorized a record; the chain is continuous; a record existed before its Bitcoin anchor.
- **Enforced by the operating system:** the key's isolation; the isolation of agents from content and secrets.
- **Engineering:** rendering fidelity.
- **Operational:** freshness; the confidentiality of drafts against adopted code.
- **Editorial:** human authorship; completeness of the copy (§2.3).

### 4.8 Linked images and videos

Images are hosted outside the site and linked; no image is a published document (ADR-0105, D-30).

- **What is committed.** An image is written in plain Markdown, `![alt](https://host/path)`, inside a post or work entry. The document commits the address and the alt text, which is editorial text (§2.3). It never commits the image's bytes, and the site makes no promise about what the address serves. Protocol v1 is unchanged: the projection already accepts Markdown images.
- **Hosts.** The site accepts images only from an allowlist of hosts: YouTube's thumbnail host, `i.ytimg.com`, fixed in code, and the hosts the owner lists in `site.yml` under `image_hosts`, such as the owner's Cloudflare image store (ADR-0106). The repository never names the owner's hosts; the mock `site.yml` lists a reserved example host (RFC 2606). Each entry is a bare lowercase hostname, with no scheme, port, path or wildcard, and the site schema fails any other value; a missing or empty list allows `i.ytimg.com` only. Adding a host is a one-line edit to `site.yml`, published with the next block like any other change to it. The build writes the CSP's `img-src` from the two lists, naming exactly `'self'`, `data:`, `i.ytimg.com` and the listed hosts, so the same commit and the same `site.json` always give the same header. A build fails on an image whose address isn't `https:` or whose host isn't listed, naming the file and line. Mock content may use a small same-origin placeholder instead, which only builds outside `production` accept.
- **Privacy.** Each image is requested with `referrerpolicy="no-referrer"`, so its host learns a visitor's address and the time of the request, but not the page. The site itself still tracks no one (R-NFR-07).
- **Layout sets the size.** Every image sits in a box of a fixed shape, 16:9 at the column's width, drawn at build time. Until the image arrives, the box shows a still placeholder in `--rule`, with no animation (§5.4). The image is fitted inside with `object-fit: contain`. Its own size never changes the box, so a late or missing image never moves the page (R-NFR-01). Images load lazily.
- **Videos.** A video is a thumbnail that links out, written in plain Markdown: `[![alt](https://i.ytimg.com/vi/<id>/hqdefault.jpg)](https://www.youtube.com/watch?v=<id>)`. Nothing is embedded: no `<iframe>`, no third-party script, no cookie; `frame-src` stays `'none'`.
- **Tests.** One check covers the layout: an image's box has the same size before and after the image loads. Tests use only the same-origin placeholder and never reach a third-party host.

---

## 5. Design system

**5.1 Typography.** Two families: a monospace for structure (navigation, metadata, hashes, captions, code, ASCII) and a text face for prose (D-3). Four sizes: 13, 16, 20 and 28 px. ASCII art has its own size. Prose is at most 68 characters wide, with a 1.6 line height.

**5.2 Color.** Tokens: `--bg`, `--fg`, `--muted`, `--rule`, `--accent`, each with light and dark values. The accent is reserved for live cryptographic state: the current point in the field walk, flipped bits, a passing verification. Nothing else uses it. Code has three colors of its own: `--code-keyword`, `--code-string` and `--code-constant`. Each has light and dark values, meets the text contrast limit on `--bg` in both themes, is used only inside code blocks, and is never green, so `--accent` stays reserved for live cryptographic state.

**5.3 Layout.** Single column. No cards, shadows, gradients, rounded containers, icons or stock images. 1 px rules in `--rule` separate sections. Generous vertical whitespace.

**5.4 Motion.** Only the ASCII object moves. No page transitions and no scroll-triggered animation, except inside the decrypt experiment.

**5.5 Hashes.** Always monospace and always selectable. Shortened forms show the first 8 and last 8 hex characters, with the full value in a `title` attribute.

**5.6 Voice.** Plain, precise, first person. Dry humor at most in captions. No marketing words ("passionate", "ninja", "rockstar"). No puns on the owner's name.

---

## 6. The gauntlet (quality gates)

### 6.1 Gates

There are two sets of gates. The **engineering gauntlet** (the table below) runs on every PR in public CI, over mock content, sample sites and the fixture chain. The **publication gate** (the `publish` profile, below) runs locally in the Owner account, over the owner's real candidate, before anything is signed.

All gates block merging unless marked otherwise. `pnpm gauntlet` runs every gate but G-MUT locally, in one run. CI runs the same gates in parallel jobs, with G-SELF's patches split across several of them (G-BDD's patches one job per engine) and G-BDD's engines split one per job, and one `gauntlet` check merges their reports (ADR-0059, ADR-0060, ADR-0061, ADR-0089, ADR-0091). A plan job lists the jobs to start (below, ADR-0116, ADR-0129). `pnpm gauntlet:quick` runs every gate but G-LH, the browser gates, G-MUT and G-SELF (§6.7, ADR-0059, ADR-0060, ADR-0116). G-MUT runs nightly (ADR-0126); `node gates/run.mjs --only G-MUT` runs it locally, on its own.

| ID | Gate | Tool | Pass condition | Runs |
|---|---|---|---|---|
| G-TYPE | Types | `tsc --noEmit` and `astro check`, with `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` | 0 errors | PR |
| G-LINT | Lint and format | Biome; script | 0 errors and 0 warnings. Rules include `noExplicitAny`, `noNonNullAssertion`, `noFocusedTests`, `noSkippedTests`, and cognitive complexity ≤ 10 (or current equivalents). Strict code imports no light-tier code (below, ADR-0101) | PR |
| G-CODESIZE | Code size | script | In `src/lib/**`, files ≤ 300 lines and functions ≤ 40 lines | PR |
| G-SUPPRESS | No silent suppressions | script | Every suppression comment has an `ADR-NNNN` reference on the same line | PR |
| G-UNIT | Unit and property tests | Vitest, `fast-check` | 100% pass. Each property test runs at least 1,000 cases in CI. `signer/` and `ops/ledger-repo/` keep their tests inside the folder, and those run too (ADR-0151). | PR |
| G-KAT | Known-answer tests | Vitest, and the reference verifier | SHA-256 (NIST CAVP short-message vectors), Ed25519 (RFC 8032 §7.1), JCS (RFC 8785 reference test data), RFC 6962 trees and proofs, the worked examples (§4.4.11). Ed25519 edge cases (Wycheproof, and the small-order, mixed-order, non-canonical and torsion-component cases) judged alike by both implementations under §4.4.2's rules. Protocol fixtures produced independently by both implementations, byte-identical, each verified by the other (R-CRY-18). The reference verifier's own tests pass too. No Python test may be skipped, and a reference verifier that can't run fails the gate (ADR-0151) | PR |
| G-COV | Coverage | `@vitest/coverage-v8` | `src/lib/**`: ≥ 98% lines, branches and functions. Whole repo, `signer/` and `ops/ledger-repo/` included: ≥ 90%. Each of those two folders also meets 90% on its own. Their tests aren't measured (ADR-0151) | PR |
| G-MUT | Mutation testing | Stryker | Score ≥ 90 for `src/lib/crypto/`, `snapshot/`, `chain/` and `ec/`, and for `signer/` without its tests (ADR-0151). Score ≥ 80 for `src/lib/content/redaction.ts` and `src/lib/content/prepare.ts` together, because a privacy leak can't be undone. Each file must meet its area's score too (ADR-0119). A folder that holds code but got no score fails. Nothing else is mutated (ADR-0126). Every mutant runs again each night | Nightly (blocks no PR; required before the first publication, below) |
| G-GOLD | Golden outputs | Vitest snapshots | ASCII frames at fixed parameters and fingerprint SVGs match exactly. Updates require the `snapshot-update` label. | PR |
| G-BDD | Acceptance | Playwright, `playwright-bdd` | 100% of scenarios pass against the built site. Every scenario that opens a browser passes in Chromium, WebKit and Firefox. Scenarios that open no browser (those tagged `@harness`, and the build-only scenarios listed in `ONE_ENGINE_SCENARIOS` in `gates/scripts/playwright-gate.ts` (ADR-0059, ADR-0098)) pass in Chromium (ADR-0059). | PR |
| G-TRACE | Traceability | script | Every R-ID whose milestone is in `trace.enforcedMilestones` has at least one scenario tag. No `@R-*` tag outside `requirements.yml`. Other tags, such as `@harness`, are allowed. | PR |
| G-A11Y | Accessibility | `@axe-core/playwright` | 0 violations on every route, in light and dark, at 375 and 1280 px | PR |
| G-FIT | Content fits its layout | Playwright | On every route of `dist/`, at 375 and 1280 px, in Chromium, WebKit and Firefox: the page never scrolls sideways, and no text spills out of its box, except inside a box that scrolls sideways on purpose (ADR-0066). | PR |
| G-LH | Lighthouse | `@lhci/cli` | R-NFR-01 on `/`, one post, `/work/`, `/about/`, `/chain/`, `/verify/` and 404 | PR |
| G-JS | JS budgets | `size-limit` | R-NFR-02 | PR |
| G-HTML | HTML validity | `html-validate` | 0 errors in `dist/**/*.html` | PR |
| G-LINK | Links | `linkinator` | 0 broken internal links. External links are checked weekly, as a non-blocking report. | PR |
| G-NOJS | Works without JS | Playwright, JS disabled | Main content visible on every route | PR |
| G-CHAIN | Chain and website | the TypeScript verifier and the reference verifier (R-CRY-18), over the built site | Both verifiers accept the built site and its chain by §4.4.7 (R-CRY-06, R-CRY-17), with the pin once it exists, and agree on every result. A chain under the TEST key, which every engineering build carries, is never the pinned one, so the pin isn't applied to it. A reference verifier that gives no verdict fails the gate (ADR-0151) | PR |
| G-MOCK | No mock in production | script over a production build | A production build of the sample content under `tests/` has 0 mock items, 0 mock strings and doesn't use the fixtures ledger. The repository holds no real content; the publication gate checks the owner's real candidate (R-CNT-10, §4.6). | PR |
| G-PUBLISH | Publication gate on the sample site | the `publish` profile | Every check of the publication gate's rehearsal stage (below) passes on a rehearsed first publication of the sample content under `tests/` (ADR-0152) | PR |
| G-BOUNDARY | Editorial boundary | script over the tree being merged | No file under `src/content/` outside `src/content/_mock/`, and every content file under `_mock/` is marked `mock: true`: the repository holds no real content, whoever committed it (§2.3, ADR-0074). Replaces G-HUMAN | PR |
| G-REDACT | Redaction | script over `dist/` | 0 occurrences of redacted org names | PR |
| G-REPRO | Reproducible build | script | Two clean builds produce identical output; on Linux, one of them runs with no network | PR + push + daily |
| G-BENCH | Frame benchmark | Vitest bench | Torus at 64×32. Target a median of ≤ 4 ms, warn above 4 ms and fail above 8 ms (R-ASC-09) | PR |
| G-DEPS | Dependencies | `pnpm audit`, license check, ADR check | 0 high or critical vulnerabilities in any package. Every package whose code reaches visitors (what client-side code imports, and the packages they bring with them) has a license on the allowlist in `gates/licenses.json`. Licenses of build and test tools, which never reach visitors, are reported but don't fail the gate. New dependencies need an ADR. The vulnerability and ADR checks also read the packages `signer/` and `ops/ledger-repo/` install from a lockfile of their own (ADR-0151). | PR |
| G-SECRETS | Secrets | gitleaks | 0 findings | PR |
| G-HEADERS | Security headers | test on deploy config | All R-NFR-06 headers present, in both Worker configurations (§4.6.5). The same header scenarios run against production after every deploy and daily; a failure shows on `master`'s newest commit (ADR-0026). | PR; production after deploy + daily |
| G-RATCHET | Ratchet | script | No threshold, and no measured coverage score, below `master` (a mutation score too, in a run that includes G-MUT) | PR |
| G-SELF | Gate self-test | script | Every patch in `gates/selftest/` makes CI fail | Nightly + every `gate-change` PR |

**A green nightly run comes first.** Before the first real publication (§8, M7), the latest `nightly` run on `master` MUST be green, G-MUT and G-SELF included, and MUST cover the commit the owner adopts (§4.6.4); it can be started by hand from the Actions tab. Mutation testing blocks no PR, so this is what holds a weak test back from publication (ADR-0126).

**The publication gate (`publish` profile).** It runs in the Owner account, during `vpw publish` (§4.6.2), with no network access: its browser checks reach this machine's own addresses and no others. Every check of its rehearsal stage also runs in engineering CI on the sample site (G-PUBLISH), so G-SELF proves it. Each run also plants a canary: a draft and a redacted name, new each time, in a copy of the candidate's sources. That copy is prepared and built by the same steps, and neither may appear in its output. The owner's `content/` is never written.

- **Rehearsal, before signing.** The candidate is built with the ledger's records plus a placeholder block of the same shape at the next height. Then:
  - the schema, projection idempotence and the Markdown checks (§4.4.5);
  - the canary; the draft, mock and TEST-key checks;
  - G-REDACT, with the redacted names from the store;
  - gitleaks over the candidate's documents;
  - text containment: committed text is rendered, on the document's own page;
  - G-HTML and G-LINK, `/chain*` included;
  - G-FIT on every page, and G-A11Y on the changed pages and every list page, home and 404, in Chromium, at 375 and 1280 px, light and dark. A page is unchanged only if its document is the previous block's, and neither the code nor `site.json` changed. In doubt, and on a first publication, G-A11Y checks every page too (ADR-0152);
  - G-JS;
  - G-LH on the home page and one changed post, 3 runs each, judged on the median (D-29).
- **Assembly, after signing.**
  - The build is repeated with the real record.
  - It MUST be byte-identical to the rehearsal outside the block's own slots: the `data-block-h` slots in `/chain/`, and the files `/chain.json` and `/chain/<h>.json`.
  - Both verifiers accept it, with the pin. Every embedded proof is valid. The statuses match the proofs and the saved headers.
  - The tree hash of `dist/` is recorded.
- **Before deploying:** the tree hash matches; `dist/chain/<h>.json` equals the ledger's `blocks/<h>.json` for every h; the tip equals the ledger's tip; the height is at least 1.
- **After deploying:** the deployed checks (ADR-0026), full verification of the live site, and the live tip equal to the ledger's tip.

The runtime budget of the rehearsal is an operational parameter, not part of the protocol. It is recorded in `docs/plan.md` and may change without a minor version (D-29).

**Two tiers of rigor** (ADR-0099). Every code folder belongs to one of two tiers. The tiers decide which rules reach a folder; they never lower a threshold or widen an exclude.
- **Strict tier:** everything whose mistakes can't be fixed after publication: the protocol core (`src/lib/crypto/`, `src/lib/snapshot/`, `src/lib/chain/`, `src/lib/ec/`), the signer (`signer/`), the publication pipeline, the ledger repository (`ops/ledger-repo/`), `/verify/` (its page and its island), the reference verifier (`tools/reference-verifier/`), and the editorial boundary: anything that decides what gets published (preparation, the publishable tree, the build modes, the content schemas). The pure math in `src/lib/ascii/` and `src/lib/bloom/` (the engine core, R-CRY-15's filter maths, R-CRY-16's curve maths) is strict. Every code folder the light tier doesn't name is strict. Every rule applies: test first (P3), G-COV, G-KAT and the boundary gates. G-MUT covers the part of it the table names.
- **Light tier:** presentation code, whose mistakes are fixed in the next PR: M3's scenes, islands and their wiring, M6's search UI, styling, layout and page polish. Its folders are `src/components/`, `src/layouts/`, `src/islands/`, `src/styles/` and `src/pages/`, except `src/pages/verify/`, which is strict; `/verify/`'s island lives in a strict folder. In this tier:
  - P3's test-first rule doesn't apply;
  - G-MUT never mutates a light-tier file;
  - acceptance is by smoke scenarios (G-BDD) and preview evidence (§6.7);
  - trust signals are the exception: a verification state, a warning or a draft marker needs an explicit behavior test that it is there and visible, never only a look at the preview (ADR-0129).
- **Both tiers:** every budget visitors feel stays strict: G-LH, G-JS (`size-limit`), G-A11Y, G-BENCH and R-NFR-02. Every other gate runs on both tiers as the table says. G-COV's whole-repo limit (90%) keeps measuring light-tier script files, and no coverage exclude widens for them; islands stay thin wiring, and logic that can be tested without a browser lives in `src/lib/`, in the strict tier (ADR-0099).
- **Direction:** strict code MUST NOT depend on light code. No file in a strict folder imports from a light-tier folder; G-LINT fails such an import (`gates/scripts/tiers.ts`, which also names the light-tier folders, ADR-0101).

**When each gate change lands.** A gate whose subject doesn't exist yet would be vacuous or red, so each change ships in its own `gate-change` PR, before or with the first slice it guards, with its self-test patch proven once with `node gates/run.mjs --only <gate>`:
- **M2:** G-BOUNDARY (replacing G-HUMAN), and the changes to G-MOCK, G-REDACT and G-FIT; G-MUT's `snapshot` area at 90, with the protocol core;
- **M4:** G-CHAIN with the TypeScript verifier, and G-HEADERS for both Worker configurations;
- **M5:** `signer/` and `ops/ledger-repo/` in G-UNIT, G-COV and G-DEPS, and `signer/` in G-MUT at 90, before the signer's first slice; the reference verifier in G-KAT and G-CHAIN, with the cross-implementation fixtures, before the genesis rehearsal (R-CRY-18); the `publish` profile.

Until then, each gate runs as it does today.

**What CI runs (ADR-0116, ADR-0129).** Every pull request, push to `master` and daily scheduled run starts every gate of the PR set, whatever the change. No flag, PR text, label or reading of the diff leaves one out. G-SELF alone waits: its jobs start on `gate-change` PRs and in the nightly run. G-MUT is nightly (ADR-0126).

The gauntlet workflow's plan job (`gates/scripts/impact.ts`) lists the jobs, and the `gauntlet` check holds every job's reports to that list: G-SELF is reported skipped with why and when it runs, and fails if a job ran it without being asked. A gate no job reported, a blocking gate or shard that skipped, G-BDD in fewer than its three engines, a G-RATCHET report without evidence that scores were compared with `master` (or with its floors, when `master` has no successful run), and a job report that is missing, unreadable, from another runner start or without a run id each fail. GitHub ties the artifacts to the workflow run: the check downloads only that run's artifacts and fails unless every job succeeded.

### 6.2 Ratchet

`gates/thresholds.json` holds every numeric threshold. G-RATCHET compares it, and each measured score, with `master`: with the scores of `master`'s latest successful push run, the only runs that serve as baselines. It counts only reports its own run wrote, fails a score `master` has whose gate ran and reported none, lists one whose gate the run left out, and, when G-COV is part of the run, fails every blocking coverage floor it has no score for. Those runs leave G-MUT out, so mutation scores have no baseline: the nightly run holds them to their limits (ADR-0126). The limits for `ascii` and `bloom`, and the pixel limit of the removed G-VIS (ADR-0129), stay in the file, marked as no longer measured. When a score improves by more than one point, the next `gate-change` PR raises the threshold to match. Thresholds never go down without an owner-approved ADR.

### 6.3 Tamper protection

- `CODEOWNERS` requires owner approval for `gates/**`, `.github/**`, `CODEOWNERS`, `CLAUDE.md`, `.claude/**`, `docs/whitepaper.md`, `docs/requirements.yml`, `features/**`, `lefthook.yml`, `signer/**`, `ops/ledger-repo/**`, `chain.pin.json` and `src/content/**` (except `_mock/`).
- Claude Code hooks enforce the lock-on-master rule during the session (§6.7), before CI runs.
- Branch protection on `master`: the `gauntlet` check, which fails if any blocking gate fails or any gate the plan starts (§6.1) is missing, is required, no force pushes, linear history. Wherever GitHub doesn't enforce branch protection or CODEOWNERS (for example, a private repository on the free plan, or before the owner turns the rulesets on), the owner merges only PRs with a green `gauntlet` check, and the repository allows rebase merging only. The owner, the repository's only admin and only human, may bypass these rules; agents work through an account without admin rights, so the rules bind them (OD-11).
- Label rules: `snapshot-update`, `spec-change` and `gate-change` PRs are each limited to their own kind of change. A `snapshot-update` PR changes golden snapshots and the code that causes them, but no owner-controlled file. A `spec-change` PR changes only `features/`, `docs/whitepaper.md`, `docs/requirements.yml`, `docs/plan.md` and `docs/adr/`. A `gate-change` PR changes only `gates/`, `.github/`, `CODEOWNERS`, `CLAUDE.md`, `.claude/`, `docs/adr/`, `package.json` and the lockfile, plus what a harness change needs with them: `lefthook.yml`, `pnpm-workspace.yaml`, `.gitignore`, `features/harness/`, the harness steps (`tests/bdd/steps/stop-hook.steps.ts`), `docs/whitepaper.md` and `docs/plan.md`; and the owner-controlled code of publication, `signer/` and `ops/ledger-repo/` (D-24). A PR carries at most one of these labels. `chain.pin.json` is in no label's scope: the owner adds it once, in an unlabelled PR, and once it is on `master` no PR may change, rename or delete it, whatever its labels (R-CRY-05, ADR-0077).

### 6.4 Gate self-tests (G-SELF)

Gates are code too, so they get tested. `gates/selftest/` holds known-bad patches, and each one MUST make CI fail. The initial set:

| Patch | Must be caught by |
|---|---|
| Add `.skip` to a test | G-LINT |
| Lower a coverage threshold | G-RATCHET |
| Delete the assertions from the proof-of-work tests | G-MUT |
| Change `<` to `<=` in the proof-of-work check | G-UNIT |
| Change one byte of block 1's record in the fixture chain | G-CHAIN |
| Sign blocks over another version's prefix, in the code the build and the TypeScript verifier share | G-CHAIN |
| Change one byte in a fixture of the Python reference verifier | G-KAT |
| Add a failing test to `signer/`, and untested code to `ops/ledger-repo/` | G-UNIT, G-COV |
| Add code to `signer/` whose test checks no result | G-MUT |
| Drop the point predicate on R from the TypeScript verifier | G-KAT |
| Verify Ed25519 with ZIP-215 (the library default) | G-KAT |
| Trim edge whitespace from a body instead of rejecting it | G-UNIT |
| Add a 50 KB dependency to the hero island | G-JS |
| Add an `<img>` without `alt` | G-A11Y |
| Put a redacted org name into a page | G-REDACT |
| Use `Math.random()` in fingerprint rendering | G-GOLD, G-REPRO |
| Remove the reduced-motion check | G-BDD |
| Add a requirement ID with no scenario | G-TRACE |
| Add `@ts-ignore` without an ADR reference | G-SUPPRESS |
| Import light-tier code from a strict folder | G-LINT |
| A production build that includes a `mock: true` post | G-MOCK |
| A production build that takes the store's drafts | G-PUBLISH (the canary) |
| A page that doesn't show a text its document commits | G-PUBLISH (text containment) |
| Add a post under `src/content/posts/` that isn't marked `mock: true` | G-BOUNDARY |
| A busy loop that pushes the torus frame past 8 ms | G-BENCH |

Every gate except G-SELF has at least one patch. The checks that only the publication gate runs have theirs under G-PUBLISH, which runs them.

### 6.5 Gate report

CI aggregates every gate's output into one Markdown comment on the PR. This report is what the owner reads instead of code.

```md
## Gauntlet: PASS (28/28)

| Gate        | Result | Value      | vs master |
|-------------|--------|------------|---------|
| G-COV lib   | pass   | 99.1%      | +0.3    |
| G-LH /      | pass   | 99 / 0.8 s | ±0      |
| G-JS hero   | pass   | 9.8 KB     | +0.4 KB |
| ...         |        |            |         |

Traceability: 60/60 requirements covered
Preview: https://<preview-url>
```

### 6.6 QA procedure (verifier agent)

The verifier runs at the end of every milestone, in a fresh context, and treats the system as a black box. It may read feature files, tests and gate output, but it does not review implementation code.

1. Read the milestone's feature files and R-IDs. For each R-ID first tagged in an earlier milestone that this milestone extends (for example R-CNT-02's routes), check that the new parts have tagged scenarios.
2. For each feature, write at least one adversarial scenario the author did not: empty input, a one-character post, NFD Unicode in a title, emoji, CJK text, a 10,000-word post, a very long unbroken string, right-to-left text, tags that differ only in case. Anything that fails becomes a failing test in a new slice.
3. Check the preview in a browser: keyboard-only walkthrough, 320 px width, 200% zoom, dark mode, reduced motion, JS off, throttled network.
4. Verify the preview end to end, with tools independent of the codebase:
   - `curl -s <preview>/posts/<slug>.md | sha256sum` equals the displayed content hash.
   - `curl -s <preview>/chain/<h>.json | jq -cjS .header | sha256sum` starts with `0000`, and equals the next record's `prev`.
   - Run the reference verifier (`tools/reference-verifier/`) on the preview: the chain, the website, and one document (§4.4.7). Before it lands in M5 (R-CRY-18), say so in the report.
   - Check one inclusion proof by hand against the tip's root, following §4.4.3 and the worked example in §4.4.11.
5. Review the surviving mutants in the latest `nightly` run's reports. Either write tests that kill them, or justify them in `gates/equivalent-mutants.md`.
6. Write `docs/qa/M<n>.md` with findings and evidence.

### 6.7 Agent harness (Claude Code)

Instructions in Markdown guide an agent, but Claude Code treats them as context, not as enforced configuration. Anything that must hold is enforced by code. The harness has three layers:

| Layer | Where | Role |
|---|---|---|
| Guidance | `CLAUDE.md` (under 200 lines), `.claude/rules/*.md` (path-scoped), `.claude/agents/verifier.md` | Tells agents how to work. Can be ignored, so nothing critical relies on it alone. |
| In-session enforcement | Claude Code hooks in `.claude/settings.json`, scripts in `.claude/hooks/` | Blocks bad actions while the agent works, before anything reaches CI |
| Authority | CI gates (§6.1), branch protection, CODEOWNERS (§6.3) | Decides what merges. Hooks run on the owner's machine and can be bypassed there; CI cannot. Wherever GitHub doesn't enforce branch protection and CODEOWNERS, the owner merges only PRs with a green `gauntlet` check (§6.3). |

**Hooks** (owner-controlled):

| Event | Script | Behavior |
|---|---|---|
| `PreToolUse` on `Edit`, `Write`, `MultiEdit`, `NotebookEdit` | `guard-protected.sh` | Blocks any edit to human-owned content on every branch (§2.3, except `src/content/_mock/`), edits to locked owner-controlled files (§2.4), and to Claude Code settings and hooks anywhere (including the home directory) |
| `Stop` and `SubagentStop` | `stop-gate.sh` | The agent cannot end its turn after changing a locked file on the branch, committed or not (this also catches edits made through Bash). On failure, the error output becomes the agent's next instruction. |
| git `pre-commit` (lefthook, `lefthook.yml`) | `pnpm fix`, `lint`, `typecheck`, `test:fast` | Every commit, by an agent or the owner, runs in order and stops at the first failure: `fix` (rewritten files are re-staged), `lint` with zero warnings, `typecheck`, `test:fast`. A failure rejects the commit. `pnpm install` installs the hook (`prepare` script), in worktrees too. An uncommitted tree can be red when a turn ends; CI runs every gate regardless (ADR-0057). |

**Read denial** (ADR-0100). Agents run in the Owner account (§2.5), so `.claude/settings.json` (owner-controlled) denies them reading `~/vpw/`, `~/.ssh/` and the exchange folder: through Claude Code's file tools, and through the shell commands whose paths it can read (`cat`, `head`, `sed` and the like). Claude Code's Bash sandbox, which would also cover commands that open files themselves, is off (ADR-0101). It is a policy boundary (type P, §4.7): it covers Claude Code only.

**Visual work.** Start with a running mock preview. Iterate on the affected page before preparing permanent tests for a visual choice. Keep the strict parts of mixed work test-first. A new interaction such as keyboard rotation needs a smoke scenario and the local quick run. A spacing, palette or layout refinement already covered by the existing behavior contract needs no new scenario. No gate compares pixels, so a visual fault on a page, theme, width or browser nobody looks at can reach `master` (ADR-0129): look at every view the change can reach. A trust signal (a verification state, a warning, a draft marker) needs an explicit behavior test, never only a look at the preview.

**Before a PR.** Use the following rule for the entire diff, including staged and uncommitted work.

- **Appearance only.** The change affects only presentation in light-tier files and the corresponding plan status. Adjusting home page spacing qualifies if nothing else changes. It preserves content, semantics, interactions, accessibility, privacy, verification results, data flow and trust boundaries. Inspect the affected mock views at narrow and wide widths, check both themes for shared styles or colors and reduced motion for animation. Run relevant focused checks. Show the result in the PR with screenshots or a recording and state what was checked. This replaces the required local `pnpm gauntlet:quick` run for this case only.
- **Everything else, including uncertainty.** Run `pnpm gauntlet:quick` locally as defined in §6.1. This includes any strict file, new behavior, changed test logic, fixtures, configuration, dependencies, or even CSS that could hide a warning, draft marker or verification state. For visual work include preview evidence too. Quick leaves out G-MUT: while writing strict logic, in a folder or file G-MUT covers (§6.1), run `node gates/run.mjs --only G-MUT`. No PR check runs it, so a weak test there shows up only in the nightly run.

CI makes no such distinction: every PR runs every gate of the PR set (§6.1).

All hooks and required CI checks apply in both cases. Fix every failed requirement before merge, even if no check catches it. Keep label scopes, reasons for changed golden snapshots, thresholds, coverage, milestone QA and owner review. No file may move tiers to qualify. The owner may accept reversible polish for a later iteration within the existing requirements.

Claude Code caps consecutive stop-hook continuations (8 by default) and resets the count whenever the agent calls a tool. So an agent that is actively fixing errors keeps going, and one that is stuck stops instead of looping forever.

**Script contract.** `package.json` MUST define these scripts from S0.1 onward. The pre-commit hook calls the scripts, never tools directly, so tools can change without touching the hooks.

| Script | Does | Writes files |
|---|---|---|
| `fix` | Format and apply safe lint fixes, for example `biome check --write .` | Yes |
| `lint` | Lint and format check with zero warnings, for example `biome check --error-on-warnings .` | No |
| `typecheck` | `astro check` and `tsc --noEmit` | No |
| `test:fast` (from S0.3) | Unit tests related to changed files, under 30 seconds | No |

**Owner override.** The owner edits harness files in his own editor, which hooks don't affect. To let Claude edit them during a `gate-change` session the owner is directing, start Claude Code with `CLAUDE_HARNESS_UNLOCK=1`. Agents cannot set this themselves, because hooks inherit Claude Code's environment, not the agent's shell.

**Workspace trust.** In interactive sessions, Claude Code doesn't run hooks from settings files until the owner accepts the workspace trust dialog for the folder. Accept it on first launch.

---

## 7. Acceptance specs (seed features)

These are starting points. Agents expand them in each slice. Once the owner approves a feature file, it is locked (§2.4).

```gherkin
@R-CRY-10 @R-CRY-04
Feature: Block fingerprint

  Scenario: Every block on the chain page shows a fingerprint of its hash
    Given a chain of 3 blocks
    When I open "/chain/"
    Then each block shows a 16 by 16 fingerprint labelled with its block hash
    And each fingerprint's first row is empty because the block was mined at 16 bits

  Scenario: The same block always draws the same fingerprint
    Given a block hash
    When the fingerprint is rendered twice
    Then both SVGs are byte-identical
```

```gherkin
@R-PUB-01 @R-PUB-05
Feature: Publishing commits the whole state

  Scenario: An edit is published as a new state
    Given a published post whose body changed by one character
    When the owner publishes
    Then a new block commits to the new state
    And the post's page shows the new content hash

  Scenario: Nothing changed, nothing is published
    Given the publishable tree equals the tip's state and the code is unchanged
    When the owner publishes
    Then no block is created and nothing is deployed

  Scenario: A draft is never read by a production build
    Given a draft in "drafts/posts/"
    When a production build runs
    Then the build never opens "drafts/"
```

```gherkin
@R-CRY-07
Feature: Append-only ledger

  Scenario: Rewriting history is rejected
    Given the ledger repository has 12 accepted blocks
    When a push modifies block 7
    Then the ledger's CI rejects it as not append-only
```

```gherkin
@R-CRY-09
Feature: Anyone can verify a post with standard tools

  Scenario: Raw bytes hash to the displayed content hash
    Given a published post
    When I download "/posts/<slug>.md"
    Then its SHA-256 equals the content hash shown on the post page
```

```gherkin
@R-ASC-03 @R-ASC-04
Feature: Hero respects the visitor

  Scenario: Works without JavaScript
    Given JavaScript is disabled
    When I open the home page
    Then I see a still frame of the torus and its caption

  Scenario: Reduced motion shows a still frame
    Given my system prefers reduced motion
    When I open the home page
    Then the hero shows a single still frame
    And no animation frames are requested after load

  Scenario: Pauses when off screen
    Given the hero is animating
    When I scroll until the hero is out of view
    Then no animation frames are requested
```

```gherkin
@R-CRY-16
Feature: Not found is the point at infinity

  Scenario: The 404 page walks to the identity
    When I open a URL that does not exist
    Then the response status is 404
    And I see the curve over F53 with the 404 caption from site.yml
```

```gherkin
@R-CNT-08
Feature: Redacted clients stay redacted

  Scenario: A redacted org name never ships
    Given a work entry with org "Example Studio" marked redacted
    When the site is built
    Then no file in the build output contains "Example Studio"
    And the work page shows its descriptor instead
```

```gherkin
@R-EXP-01
Feature: Decrypt on read never changes what crawlers see

  Scenario: Article text is never mutated
    Given the decrypt experiment is enabled
    When I scroll through the spike article
    Then no text inside the article changes at any point
    And the page text equals the control page text
```

---

## 8. Delivery plan

Each milestone ends with the verifier's QA report and an owner review of the preview. M1 already produces a publishable site, and the cryptographic features build on it step by step. Every milestone's exit criteria also include: all of its features pass, the gauntlet is green, and the verifier's report is in `docs/qa/M<n>.md`.

### M0: The gauntlet (constraints before code)

- S0.1 Scaffold Astro (static), pnpm, strict TypeScript, Biome. Add the `fix`, `lint` and `typecheck` scripts from §6.7, which the pre-commit hook runs. ADR-0001 (stack), ADR-0002 (gauntlet).
- S0.2 `gates/thresholds.json` and the G-TRACE script, which reads `docs/requirements.yml` (§0.6).
- S0.3 Wire unit, property, known-answer, coverage and mutation testing around a small sample library (for example, bytes to and from hex) to prove the gates work. Add the `test:fast` script (§6.7).
- S0.4 Playwright with `playwright-bdd`, axe and no-JS checks on a hello-world page, with one feature file. (It also added a visual check, G-VIS, removed by ADR-0129.)
- S0.5 Lighthouse CI, `size-limit`, `html-validate`, `linkinator`, gitleaks, audit, license.
- S0.6 Ratchet script, `CODEOWNERS`, branch protection instructions, PR template, labels.
- S0.7 Gate report aggregator.
- S0.8 G-SELF patches and the nightly workflow.
- S0.9 Hosting and preview deploys per PR (D-5): a `wrangler.jsonc` serving `./dist` with no Worker script, the `_headers` file, and G-HEADERS. The production branch (`master`), preview builds and the `SITE_ENV=preview` build variable are dashboard settings. The owner connects the repo in the Cloudflare dashboard; agents never handle Cloudflare credentials.
- S0.10 Agent harness guidance (§6.7): path-scoped rules in `.claude/rules/` (for example, `crypto.md` scoped to `src/lib/crypto/**` and `src/lib/chain/**` carrying the §4.4 formats; `testing.md` scoped to `tests/**` and `features/**`), the verifier subagent in `.claude/agents/verifier.md` running §6.6.

**Exit criteria:** CI is green on hello world, every patch in `gates/selftest/` fails CI, the pre-commit hook rejects a deliberate type error and a deliberate lint error, the Stop hook blocks a change to a locked file, and the owner has received the first gate report with a preview link, and the verifier's report is in `docs/qa/M0.md`.

### M1: Content skeleton

- S1.1 Collections, schemas, `site.yml` loading, and mock content under `_mock/` (R-CNT-01, R-CNT-10, R-CNT-11), plus G-MOCK (G-HUMAN is built in M0).
- S1.2 Base layout, typography, color tokens and themes (§5, R-NFR-03, R-NFR-10).
- S1.3 Routes: `/`, `/posts/`, `/posts/<slug>/`, `/work/`, `/work/<slug>/`, `/about/` (R-CNT-02).
- S1.4 RSS, sitemap, robots, metadata, JSON-LD (R-CNT-05).
- S1.5 KaTeX and Shiki at build time (R-CNT-07).
- S1.6 Redaction (G-REDACT is built in M0) (R-CNT-08).
- S1.7 No-JS and drafts (R-CNT-09, R-CNT-04).

**Exit criteria:** all M1 features pass and every Lighthouse budget is met on the G-LH routes that exist.

### M2: Editorial boundary and protocol core

Slices for M2, M4, M5 and M7 are planned in `docs/plan.md`. Each gate change follows §6.1, in its own `gate-change` PR.

- **Editorial boundary.** The owner sets up the Owner and Signer accounts (§2.5) and moves `site.yml` out of the repository. The preparation step and the publishable tree; the `draft` field and the render-time filter removed; MDX removed; a single content root for every build; `private` mode behind its token; per-mode `_headers`; Astro telemetry off (R-PUB-04, R-PUB-05). Its gate-changes bring G-BOUNDARY (replacing G-HUMAN) and the changes to G-MOCK, G-REDACT and G-FIT. The feature files for drafts as a location, mock content and the single root, and private preview come with these slices.
- **Protocol core.** The libraries for protocol v1 (§4.4): projection, documents, tree and proofs, records, mining and verification (R-CRY-01, R-CRY-02, R-CRY-04 to R-CRY-06). Known-answer tests for JCS (RFC 8785), RFC 6962 and Wycheproof, and protocol fixtures produced by the TypeScript implementation. The Python reference verifier comes in M5 (R-CRY-18).

**Exit criteria:**
- Claude Code's settings deny agents reading the store, `~/.ssh/` and the exchange folder (the owner's check, §6.7);
- G-BOUNDARY is red on its self-test patch and green on `master`;
- a production build of the sample site never opens `drafts/`, and fails on an unknown path and on a `draft` key;
- `private` mode renders a marked draft only behind its token;
- the mutation score of the protocol libraries is at least 90.

### M3: ASCII engine

Use four review points with mock content. The S3 identifiers track capabilities within them. Plan one slice per independently reviewable change and split where label rules or dependencies require it.

1. **See the torus on the home page.** Render the first frame in the reading layout with JS off and space reserved (S3.3, R-ASC-03). Check that a phone reader can find the first story. Include the engine, grid, tones and golden tests (S3.1, R-ASC-01), torus scene (S3.2, R-ASC-02), accessible description and caption (S3.6, R-ASC-06, R-ASC-08). Bring G-BENCH with the first measurable torus under P1 and §6.1 (S3.10, R-ASC-09).
2. **Try it on a phone and keyboard.** Measure and fit the grid (S3.5, R-ASC-05), animate, pause and respect reduced motion (S3.4, R-ASC-04). Rotate by drag and arrow keys while preserving vertical scrolling (S3.7, R-ASC-07). Check the 12 KB gzipped island budget from its first build (R-ASC-09).
3. **Explore the other scenes.** Reuse the presentation and access patterns for the draggable globe and its bitmask on `/about/` (S3.9, R-ASC-02) and the toy curve and tappable field on the 404 page (S3.8, R-ASC-02, R-ASC-10, R-CRY-16). Retain the required property tests.
4. **Check the complete experience.** Recheck S3.10 and all three pages against the exit criteria in milestone QA. Fix failed requirements. Leave optional polish for feedback.

The tiers (§6.1) are in place before M3 (ADR-0101). The engine core, the grid and tones, the scenes' math and the toy curve (S3.1, the math of S3.2 and S3.9, S3.8's curve, S3.10) are strict tier; the first frame's component, the islands, their wiring and the pages (S3.3 to S3.7, the field scene's 404 page, the globe on `/about/`) are light tier.

**Exit criteria:**
- G-BENCH passes, and the home, about and 404 pages meet their R-NFR-02 budgets;
- the strict-tier code meets every strict rule, with G-MUT at its limit for `ec`;
- the light-tier code is accepted by its smoke scenarios (G-BDD) and preview evidence (§6.7), and meets G-LH, G-JS and G-A11Y.

### M4: Verifiable site and `/verify/`

- **Verifiable site, on the fixture chain.** The published-document endpoints, `/manifest.json`, `/chain/`, `/chain.json`, the record mirrors, `/key/`, and each post's verification section (R-CNT-03, R-CNT-06, R-CRY-03, R-CRY-09 to R-CRY-11, R-CRY-17). G-CHAIN runs the TypeScript verifier over the built site on every PR; the Python reference verifier joins it in M5 (R-CRY-18). Its gate-change brings G-CHAIN, and G-HEADERS for both Worker configurations.
- **`/verify/`** in its three modes (R-CRY-12).

**Exit criteria:**
- `curl -s <preview>/posts/<slug>.md | sha256sum` equals the content hash the post page shows;
- the hash of each `/chain/<h>.json` record's header starts with `0000`;
- G-CHAIN is green, and red on its self-test patches;
- `/verify/` accepts a document and the whole site, and rejects a one-byte change, a re-mined header and a forged record, within its JS budget; with JS off it shows the command-line procedure.

### M5: Publication, signer, ledger and timestamps

- **Publication pipeline.** The `vpw` stages (§4.6.2), rehearsal and assembly, the journal, `vpw adopt`, the publication gate (the `publish` profile), the canary, and a test signer (R-PUB-01, R-PUB-03, R-PUB-06). Its gate-change brings the `publish` profile.
- **Signer.** `vpw-sign` in `signer/`, its durable history and fail-closed recovery, installed in the Signer account, with a genesis rehearsal on a scratch chain (R-PUB-02, R-CRY-13).
- **Reference verifier,** before the genesis rehearsal. The Python reference verifier and fixture generator, written from this whitepaper alone by an agent that has never seen the TypeScript implementation (R-CRY-18); protocol fixtures produced by both implementations, cross-checked. Its gate-change brings the reference verifier into G-KAT and G-CHAIN.
- **Ledger and timestamps.** The ledger repository's template and CI in `ops/ledger-repo/`: verification, append-only checks, the eligibility re-check, OpenTimestamps stamping and upgrades; timestamp statuses on the site; the daily public check (R-CRY-07, R-CRY-14, R-CRY-19).

**Exit criteria:**
- the fixtures of both implementations are byte-identical, and each implementation accepts the other's and rejects every adversarial case;
- every failure class in §4.6.3 has a passing scenario: retry, void before acceptance, refusal after acceptance, fixing forward;
- a no-op publishes nothing; a resumed publication is byte-identical; the code changes only through adoption; assembly can't differ from the rehearsal unnoticed;
- the Owner account can't read the seed or the history; the login window is required; recovery is fail-closed; a genesis rehearsal verifies with the reference verifier;
- a scratch ledger repository stamps on push; "anchored" appears only once 2 or more sources agree; the daily check is red on a tip mismatch or an ineligible `code`.

### M6: Search

- S6.1 Tokenizer, Bloom filter build and index format (R-CRY-15).
- S6.2 Search island, false-positive display and bit-array visualization.

The tokenizer, the filter maths and the index format (S6.1, `src/lib/bloom/`) are strict tier; the search island and its page (S6.2) are light tier (§6.1).

**Exit criteria:**
- searching for a word from a post finds it, the page shows the index's expected false-positive rate, and `/search/` meets its R-NFR-02 budget;
- the strict-tier code meets every strict rule;
- the search UI is accepted by its smoke scenarios (G-BDD) and preview evidence (§6.7), and meets G-LH, G-JS and G-A11Y.

### M7: Content and launch

- S7.1 The owner writes `site.yml`, the work entries, the log and the first posts in the editorial store. Agents only report schema errors the owner shows them (§2.3).
- S7.2 Hosting cutover, after the trial on disposable Workers: `rae-rs` becomes direct upload only, and `rae-rs-engineering` serves previews (§4.6.5).
- S7.3 Genesis ceremony in the Signer account with the genesis message (D-4); genesis accepted into the ledger repository; the owner's pin PR (`chain.pin.json`) merges; the owner adopts that commit; the first publication creates block 1.
- S7.4 Production domain and launch checklist: Search Console verification, RSS validation, social card check, the first anchored timestamp, and the reference verifier run from a clean environment, one that never had the TypeScript code, against production.

**Exit criteria:** the nightly run was green on the adopted commit before the first publication (§6.1), the publication gate is green on real content, block 1 is deployed and verifies, the clean-environment run of the reference verifier passes against production, the first proof is anchored, and the owner has completed the S7.4 checklist.

### MX: Decrypt-on-read spike (after M3, in parallel)

- SX.1 Control and spike pages, plus the flag.
- SX.2 Overlay implementation (R-EXP-01 to R-EXP-04).
- SX.3 Automate E1 to E6. The owner runs E7.
- SX.4 ADR: graduate it or delete it.

**Exit criteria:** E1 to E6 pass in CI, the owner has recorded E7, and the graduation ADR is merged.

---

## 9. Open decisions

Agents use the default until the owner decides. A row marked "Decided" records the owner's choice.

| ID | Decision | Default | Needed by |
|---|---|---|---|
| D-1 | Hero scene | Torus on `/`, globe on `/about/`, field on 404 | M3 |
| D-2 | Domain name | Owner to choose | M7 |
| D-3 | Typefaces | IBM Plex Mono and IBM Plex Sans (both OFL, designed as a family) | M1 |
| D-4 | Genesis message | Owner writes it, in the genesis ceremony. It is committed inline in genesis and can never change after launch. | M7 |
| D-5 | Hosting | Cloudflare Workers Static Assets. Production (`rae-rs`) by direct upload from the owner's publication workflow; engineering previews (`rae-rs-engineering`) through Cloudflare's Git integration. The cutover happens at launch, after a trial on disposable Workers (ADR-0071) | M7 |
| D-6 | Analytics | None | M7 |
| D-7 | Signing key | A dedicated Ed25519 key, permanent for protocol v1. If it is lost or compromised, the owner publishes a statement and starts a new genesis whose message names the old tip | M5 |
| D-8 | Proof-of-work difficulty | Fixed at 16 bits by the protocol version | M2 |
| D-9 | Who publishes | Decided (owner, 2026-12-07): only the owner publishes, and authorizes each block in the Signer account. Agents never mint, sign or publish | M5 |
| D-10 | Named or redacted orgs | Owner decides per entry. Default: redacted. | M7 |
| D-11 | Comments | None | n/a |
| D-12 | Languages | English at launch. The `lang` field is ready for more. | n/a |
| D-13 | Account model | Decided (owner, 2026-12-07): three macOS accounts, Engineering, Owner and Signer (§2.5, ADR-0068). Changed (owner, 2026-12-13): two accounts, Owner and Signer; coding agents run in the Owner account behind Claude Code's read denial (ADR-0100) | M2 |
| D-14 | Eligibility | Decided (owner, 2026-12-07): the publishable tree plus `drafts/`; the `draft` field is removed (§2.3, ADR-0072) | M2 |
| D-15 | Software version | Decided (owner, 2026-12-07): explicit adoption through `release.json` (§4.6.4, ADR-0070) | M5 |
| D-16 | Lifecycle | Decided (owner, 2026-12-07): authorized, accepted and deployed are separate states; void only before acceptance; canonicity by first acceptance; fail-closed recovery with an attestation (§4.6.3, ADR-0069) | M5 |
| D-17 | Copy coverage | Decided (owner, 2026-12-07): G-COPY, with a short owner-approved structural allowlist; command lines in code, all prose in `site.yml` (§2.3, ADR-0075). Changed (owner, 2026-12-14): G-COPY is dropped; command lines stay in code and all prose in `site.yml`, as a rule without a gate (ADR-0104) | M2 |
| D-18 | Key medium | Decided (owner, 2026-12-07): a software seed in the Signer account now; a hardware key may replace it later without a protocol change | M5 |
| D-19 | Backups | Decided (owner, 2026-12-07): the seed offline only, from the Signer account; the content and the journal to 2 encrypted destinations, one off site, with a restore test every quarter. The tool is the owner's choice, made before the first real publication (§2.5) | M7 |
| D-20 | Where block hashes appear | Decided (owner, 2026-12-07): only under `/chain*` (R-CNT-03, R-CRY-10) | M4 |
| D-21 | Independent witness | Decided (owner, 2026-12-07): a Software Heritage save on each publication | M5 |
| D-22 | `site.yml` history | Decided (owner, 2026-12-07): the git history is kept; the owner moves `src/content/site.yml` out of the repository | M2 |
| D-23 | MDX | Decided (owner, 2026-12-07): Markdown (`.md`) only; MDX is removed (ADR-0076) | M2 |
| D-24 | Ownership of `signer/` and `ops/ledger-repo/` | Decided (owner, 2026-12-07): owner-controlled, with `chain.pin.json` (§2.4) | M2 |
| D-25 | Block construction | Decided (owner, 2026-12-07): mine, then sign once. `H = SHA-256(JCS(header))` with at least 16 leading zero bits; one Ed25519 signature over `"vpw-block-v1\n" ‖ H`; the record is `JCS({header, sig})`, stamped by OpenTimestamps. Protocol v1 is frozen when the whitepaper that states it merges, confirmed by the owner at that moment (§4.4, ADR-0078) | M2 |
| D-26 | Genesis | Decided (owner, 2026-12-07): an identity-only exception. Its header is `{v, height:0, prev:0×64, time, msg, key, nonce}`, self-signed; block 1 is the first content state; nothing deploys below height 1 (§4.4.6, ADR-0078) | M2 |
| D-27 | Signature edge cases | Decided (owner, 2026-12-08): a normative point predicate. The key and R must be canonical, not of small order and torsion-free, and S < ℓ, checked with library functions only, so the TypeScript and Python implementations accept exactly the same signatures. The adversarial vectors stay in G-KAT (§4.4.2, ADR-0078) | M2 |
| D-28 | Edge whitespace | Decided (owner, 2026-12-08): the projection rejects, rather than trims, edge whitespace wherever trimming could change the owner's meaning or the Markdown's: field values in posts, work entries and log entries, and a body's first and last characters. Only blank lines at the edges of a body are removed. Internal whitespace is kept byte for byte (§4.4.5, ADR-0079) | M2 |
| D-29 | Publication gate parameters | Decided (owner, 2026-12-08): G-LH stays in the `publish` profile, on the home page and one changed post, 3 runs each, judged on the median. The rehearsal's runtime budget is 5 minutes on the owner's Mac. Both are operational parameters, not part of the protocol, and are recorded in `docs/plan.md` (§6.1) | M5 |
| D-30 | Images and videos | Decided (owner, 2026-12-14): images are hosted elsewhere and linked; only allowlisted hosts (the owner's Cloudflare store, YouTube thumbnails); the layout sets the size with a still placeholder and `contain` fit; videos are thumbnails that link out (§4.8, ADR-0105). Changed (owner, 2026-12-14): the owner's hosts are listed in `site.yml`, not in code; `i.ytimg.com` stays in code (§4.8, ADR-0106) | M2 |

---

## 10. Risks

| Risk | Mitigation |
|---|---|
| Hashes change when tooling changes | Hash the published documents, not HTML. The projection is versioned with the protocol (§4.4.5). |
| Two verifiers disagree on an edge case of Ed25519 or JSON | The point predicate and the strict JSON profile make the rules exact (§4.4.1, §4.4.2). G-KAT holds the adversarial vectors, and both implementations must judge them alike |
| Agents game the gates | Tamper protection (§6.3), G-SELF, ratchet, mutation testing, a separate verifier agent |
| Flaky gates (Lighthouse variance) | Median of 3 runs. Flaky tests are fixed or quarantined with owner approval, never skipped. |
| A visual fault reaches `master`: no gate compares pixels (ADR-0129) | The preview at narrow and wide widths and in both themes, G-FIT, G-A11Y, G-NOJS, G-LH and G-BDD. Trust signals have explicit behavior tests |
| Mutation testing is slow | It covers only the protocol core, the signer and two privacy files, nightly (ADR-0126, ADR-0151). A weak test there may show up the next morning; none reaches the first publication without a green nightly run |
| OpenTimestamps calendars are unavailable | Stamping happens only in the ledger repository's CI. "Pending" is a normal state and never blocks a build or a publication. |
| Private key exposure | The key lives only in the Signer account and its offline seed backup, never in a repository, CI or the Owner account. Loss or compromise means a statement and a new genesis (D-7) |
| Monospace prose is tiring to read | D-3 uses a text face for prose. Decrypt on read stays experimental. |
| ASCII is slow on low-end phones | fps cap, pausing off screen, the benchmark gate, reduced motion |
| Overengineering delays launch | M1 is publishable on its own, and each cryptographic feature is a separate milestone |
| Placeholder posts end up in the real chain | Engineering builds read mock content only and use a labelled TEST chain. Production records exist only in the ledger repository, and production builds fail on mock content |
| No cryptographic freshness for first-time visitors | A visitor without a checkpoint can't tell a replayed older state from the tip. The live tip is checked against the ledger daily, and `/verify/` accepts a checkpoint |
| Adopted publication code, and its dependencies, can read drafts in the Owner account | Network denial for every step that reads the store; dependency install scripts denied; explicit adoption. Otherwise documented as a limit |
| A root or admin compromise of the Mac | Defeats every local boundary. Out of scope; the accounts protect against everything short of it |
| An accepted root containing a low-entropy secret can confirm a guess about it | Validation before signing, and voiding before acceptance. Reduced, not eliminated |
| A stale authorization surfaces after a recovery | Non-canonical by rule (§4.6.3), but it still shows the key signed it |
| Completeness and rendering fidelity rest on engineering checks and review | Text containment, the daily public rebuild, the owner's preview. Never presented as cryptographic (§4.7) |
| `code` inherits git's SHA-1 | Git's collision detection; an accepted limit |
| The earlier commits of `site.yml` stay in the public history | Accepted by the owner (D-22) |
| Upkeep: the timestamp tool, two accounts across macOS upgrades, backup restore tests | The isolation check after each macOS upgrade; a restore test every quarter (§2.5) |

---

## 11. Glossary

| Term | Meaning |
|---|---|
| Publishable tree | The allowlisted paths a content root publishes: `site.yml`, `posts/<id>.md`, `work/<id>.md`, `log/<id>.yml` (§2.3) |
| Draft | A document under `drafts/`, which production never reads |
| Editorial store | The owner's private store, `~/vpw/`, in the Owner account (§2.5) |
| Editorial text | Every natural-language word a visitor can read or hear; it comes from committed documents (§2.3) |
| Structural output | What code derives from committed data or the protocol: hashes, numbers, dates, markup (§2.3) |
| Projection | The deterministic step that turns the owner's sources into published documents (§4.4.5) |
| Content hash | SHA-256 of a published document's bytes |
| Block | A ledger record committing to one authorized state of the whole site, or to the chain's identity (genesis) |
| Authorized, accepted, deployed | A block approved in the Signer account; recorded in the ledger repository; live on the site (§4.6.3) |
| Void | Withdrawing a pending authorization before acceptance (§4.6.3) |
| Adopted version | The code version production builds use, chosen by the owner (§4.6.4) |
| Build mode | `production`, `private` or `preview` (§4.6.1) |
| Block hash (H) | SHA-256 of the JCS-serialized block header (§4.4.2) |
| Record | A block file: `JCS({header, sig})`, stored in the ledger repository and mirrored under `/chain/` (§4.4.2) |
| Point predicate | The rule that a key or R is a canonical, torsion-free point that isn't of small order (§4.4.2) |
| Manifest | `/manifest.json`: every document of the current state with its hash and inclusion proof (§4.4.3) |
| Canonical block | The record accepted into the ledger repository at its height (§4.4.8) |
| Pin | `chain.pin.json`: the genesis hash and key, owner-controlled (§4.4.6) |
| JCS | JSON Canonicalization Scheme, RFC 8785 |
| Proof of work | The at least 16 leading zero bits a block hash must have; the difficulty is fixed by the protocol version |
| Merkle root | The root of the RFC 6962 tree over one state's documents (R-CRY-11) |
| Inclusion proof | The sibling hashes needed to recompute the root from one leaf |
| OTS | OpenTimestamps, a protocol that anchors hashes in Bitcoin |
| E(ℂ) | The curve y² = x³ + 7 over the complex numbers, topologically a torus |
| E(𝔽ₚ) | The same curve over the integers mod p, a finite group |
| 𝒪 | The point at infinity, the group's identity element |
| k·G | Adding the point G to itself k times (scalar multiplication) |
| Bloom filter | A probabilistic set: no false negatives, some false positives |
| Mutation score | The percentage of injected bugs (mutants) that the tests catch |
| Ratchet | A threshold that can only go up |
| Gate | An automated check that blocks merging when it fails |

---

## Appendix A: `CLAUDE.md`

The repo's `CLAUDE.md` is the authoritative copy. It is owner-controlled and locked on `master`. It stays under 200 lines and covers:

- which whitepaper sections to open for which task (§0.9), and the order of authority (§0.8);
- how to work: one planned PR per branch, test first in the strict tier (§6.1), ADRs for assumptions with the visual exception in §0.4, and preview evidence under §6.7.
- what the Stop hook checks before a turn can end and the pre-commit hook checks before a commit (§6.7);
- the owner-controlled files and the lock-on-master rule (§2.4);
- the "never" list from §2.4;
- the project's commands.

Changes to `CLAUDE.md` go through a `gate-change` PR, like any other part of the harness.

## Appendix B: Definition of Done

A slice is done when:

- [ ] Its feature files are tagged with R-IDs (or `@harness` for harness behavior) and approved by the owner.
- [ ] In the strict tier, tests were written first, and the PR shows them failing before the implementation. In the light tier, its smoke scenarios pass and the PR shows preview evidence (§6.1). Trust signals have explicit behavior tests.
- [ ] The final commit passed the pre-commit hook, and the Stop hook passed at the end of the agent's final turn.
- [ ] Local evidence meets §6.7 for the whole change and CI is green. Visual changes show the affected views in the PR.
- [ ] No threshold changed, and the ratchet is level or improved.
- [ ] The gate report and preview link are on the PR.
- [ ] Assumptions meet §0.4.
- [ ] `docs/plan.md` status is updated.
- [ ] At the end of a milestone, the verifier's QA report is in `docs/qa/`.

## Appendix C: PR template

```md
## Behavior
What changed, described from a visitor's or the owner's point of view.

## Requirements
R-…, R-…

## Evidence
- Gate report: (CI comment, with any deferred gates)
- Preview: <url>
- For visual changes, include a screenshot or recording, affected views and focused checks (§6.7).

## Assumptions
- ADR-NNNN: …

## Not done / follow-ups
- …
```
