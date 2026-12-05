# A Verifiable Personal Website

**Whitepaper and build plan**

| | |
|---|---|
| Owner | raeinlee |
| Version | 0.9.0 |
| Date | 2026-12-06 |
| Location in repo | `docs/whitepaper.md` (owner-controlled, locked on `master`) |

**Changelog**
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

This is the plan for a personal website that works as a tech blog, a portfolio of past work and achievements, and a home page for a software engineer. Its concept is that every piece of published writing is cryptographically accounted for. Each post is a block in an append-only hash chain, mined to a small proof of work, and drawn as a fingerprint generated from its block hash. All blocks are committed to a Merkle tree. The chain tip is anchored in Bitcoin through OpenTimestamps, and anyone can check a post with nothing more than `curl` and `sha256sum`.

The page itself is quiet: text, two typefaces, one accent color. The one loud object is a live ASCII rendering of the curve y² = x³ + 7 (the secp256k1 equation) over the complex numbers, where it is a torus.

The site is built by AI agents whose code the owner does not read. Confidence comes from a gauntlet of executable constraints defined in §2 and §6. **Those two sections are binding. Everything else is specification.**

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

**0.4 When the spec is silent or ambiguous.** Pick the simplest option consistent with §1 and §5. Record it as an ADR in `docs/adr/` and list it under "Assumptions" in the PR. Do not stop work.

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

Robert C. Martin ("Uncle Bob") describes not reading the code his agents write. Instead, he chooses to *"surround the agents with extreme constraints"*: unit tests, Gherkin tests, QA procedures, quality metrics, mutation testing, coverage and more. His confidence in the code comes from it having passed all of them. This project adopts that approach completely.

### 2.1 Principles (binding)

| ID | Principle | What it means here |
|---|---|---|
| P1 | Constraints before code | M0 builds the full gauntlet around an empty site. No feature work starts until every gate whose target exists runs and is proven to fail on bad input (G-SELF). G-CHAIN, G-MOCK and G-BENCH land with their targets, each with its self-test patch in the same slice. |
| P2 | Behavior lives in Gherkin | Feature files are the contract and the owner's main review surface. |
| P3 | Test first | Every behavior change starts with a failing test: unit, property or acceptance. The PR SHOULD show the new tests failing before the implementation (the failing run in its evidence). |
| P4 | Tests must bite | Coverage shows code ran. Mutation testing shows tests notice when it's wrong. Both are gated. |
| P5 | Ratchet | Thresholds only go up. CI fails if any threshold or measured score drops below `master`. |
| P6 | Determinism | Same inputs give the same hashes, frames and build output, and that is tested. |
| P7 | Small slices | One slice is one PR covering a few R-IDs. Target 400 changed lines or fewer, excluding content, generated files and lockfiles. |
| P8 | Nobody grades their own work | The implementing agent never approves its own PR. A verifier agent with a fresh context runs the QA procedure (§6.6). |
| P9 | No silent trust | No new runtime dependency without an ADR. Production cryptography comes only from audited libraries (`@noble/*`) and is never hand-rolled. Hand-written math is allowed only for the educational toy curve (§3.3), and it is tested like cryptography. |

### 2.2 What the owner reviews

**The owner reviews:**

1. Feature file diffs (behavior).
2. The preview deployment of the PR.
3. The gate report (§6.5).
4. ADRs.
5. Real content, which he writes himself (§2.3).

**The owner does not review source code.** Write PR descriptions about behavior and evidence, not implementation.

### 2.3 Content is human-owned

The gauntlet covers code. Content is different: **every word a visitor reads as the owner's is written by the owner.** That includes posts, work entries, the log, the bio, the one-line intro, scene captions, the 404 copy, the genesis message, and any other site copy.

- Agents MUST NOT create, edit, rewrite, translate, summarize or "polish" real content, even for typos. They MAY point out problems in the PR description.
- Agents MAY write **mock content**, but only under `src/content/_mock/`, and every mock file MUST be marked `mock: true`. Mock content should be creative, plausible placeholders that exercise the layout (long titles, CJK text, math, code blocks), never text that could pass as the owner's.
- All site copy lives in one owner-written file, `src/content/site.yml`, with a mock twin at `src/content/_mock/site.yml`. Components read strings from it. This includes accessible labels, such as `aria-label`, and status words shown to visitors. Tests assert on structure, or read expected strings from the same file, never on hard-coded copy.
- Dev and preview builds use mock content when real content is missing. Production builds MUST NOT contain any mock content (G-MOCK). G-VIS screenshots a build made from mock content only, so the owner's words never change a visual baseline (ADR-0066).
- The edit hook blocks agents from `src/content/**` (except `_mock/`) and `ledger/genesis.txt` on every branch (§6.7). CI rejects agent-authored commits that touch real content (G-HUMAN).

### 2.4 Rules agents MUST NOT break

**Owner-controlled files** are `gates/`, `.github/`, `CODEOWNERS`, `CLAUDE.md`, `.claude/`, `docs/whitepaper.md`, `docs/requirements.yml`, `ledger/key.json`, `features/` and `lefthook.yml`. An agent MAY create them on a branch; that is how M0 builds the gauntlet. **Once a file exists on `master`, it is locked.** Hooks block changes during the session (§6.7), and CODEOWNERS blocks the merge wherever GitHub enforces it (§6.3).

An agent MUST NOT:

- Change or delete a locked owner-controlled file, by any route: edit tools, Bash, scripts, renames, or deleting and recreating.
- Change Claude Code settings or hooks, or disable hooks, in the repo or in the user's home directory.
- Bypass git hooks (`--no-verify`, `-n`, `core.hooksPath`, `LEFTHOOK=0` or similar).
- Lower any threshold, or widen any coverage or mutation exclude.
- Add `.skip`, `.only` or `.todo` to tests, or delete or weaken an existing test or scenario.
- Update visual or golden snapshots without the `snapshot-update` label and a one-line reason per snapshot.
- Suppress a type or lint error inline (`@ts-ignore`, `@ts-expect-error`, `biome-ignore`) without an ADR reference such as `ADR-0007` on the same line.
- Modify or delete existing entries in `ledger/chain.json`, or existing files in `ledger/sigs/`.
- Mark a mutant as equivalent without an entry in `gates/equivalent-mutants.md` explaining why.
- Edit an accepted feature file. Behavior changes go in a separate PR labeled `spec-change`.

Proposals to change a gate go in a separate PR labeled `gate-change`, with an ADR. Only the owner merges these.

---

## 3. Requirements

### 3.1 Content and pages (R-CNT)

**R-CNT-01 Collections.** Three content collections, validated by schema at build time. Any violation fails the build.

| Collection | Fields |
|---|---|
| `posts` | `title`, `summary` (≤ 160 chars), `date`, `tags` (string[]), `draft` (bool), `lang` (default `"en"`) |
| `work` | `title`, `role`, `org`, `orgVisibility` (`"named"` or `"redacted"`), `orgDescriptor` (required when redacted, for example "European mobile games studio"), `period` `{ start: "YYYY-MM", end?: "YYYY-MM" }`, `stack` (string[]), `outcomes` (string[], at most 5), `links` (`{ label, url }[]`), `featured` (bool), `order` (int) |
| `log` | `date`, `kind` (`"talk"`, `"release"`, `"publication"`, `"award"`, `"oss"`, `"milestone"`), `title`, `url?`, `note?` |

Every collection item MAY set `mock: true`. Mock items live only under `src/content/_mock/` (§2.3).

**R-CNT-02 Routes.**

| Route | Content | Client JS |
|---|---|---|
| `/` | Hero, one-line intro, latest 5 blocks, 3 featured work entries, contact links | Hero island |
| `/posts/` | All posts as a block explorer: height, mini fingerprint, title, date, hash prefix | None |
| `/posts/<slug>/` | Post plus block footer (R-CNT-03) | None |
| `/posts/<slug>.md` | Canonical bytes (R-CRY-09) | n/a |
| `/work/` | Work entries, featured first, then newest period first | None |
| `/work/<slug>/` | Work entry detail | None |
| `/about/` | Bio, log timeline, globe scene (D-1) | Globe island |
| `/chain/` | Ledger explorer: tip, Merkle root, every block, timestamp status | None |
| `/chain.json` | Ledger plus derived data, used by `/verify/` | n/a |
| `/verify/` | Client-side verification tool (R-CRY-12) | Verify island |
| `/key/` | Public key and its fingerprint | None |
| `/search/` | Bloom filter search (R-CRY-15) | Search island |
| 404 | The point at infinity (R-CRY-16) | Field island |
| `/rss.xml`, sitemap, `/robots.txt` | Feeds and crawling | n/a |

Every address that is not a route above answers with the not-found page and status 404. No address serves the not-found page with status 200, its own addresses (`/404`, `/404.html`) included. No ADR can accept a 200 here (OD-10, ADR-0028).

**R-CNT-03 Post block footer.** Every published post ends with a block section, headed from `site.yml`, showing: full-size fingerprint, height, block hash, previous block hash (linked), content hash, nonce, difficulty bits, time, signature status, timestamp status, amendments if any, the Merkle inclusion proof inside `<details>`, and a command for verifying it yourself, labelled from `site.yml`:

```sh
curl -s https://<domain>/posts/<slug>.md | sha256sum
```

**R-CNT-04 Drafts.** Drafts never appear in routes, feeds, the sitemap, the ledger or the search index.

**R-CNT-05 Feeds and metadata.** Full-content RSS, sitemap, canonical URLs, a unique title and description per page, Open Graph and Twitter cards, and JSON-LD (`BlogPosting`, `Person`). JSON-LD is written as a data block, `<script type="application/ld+json">`, which is structured data, not client JS (§4.5).

**R-CNT-06 OG images.** Each post gets a 1200×630 image generated at build time, showing its fingerprint, title and block height. The tool is chosen by ADR.

**R-CNT-07 Build-time rendering only.** Math uses KaTeX via `remark-math` and `rehype-katex`, and renders as MathML only, with no KaTeX stylesheet or fonts (R-NFR-03). Math is on in every Markdown file, with no per-post flag: `$…$` and `$$…$$` are math, and a literal dollar sign is written `\$`. The build fails, naming the file and line, when inline math is followed directly by a digit, as in `$5 and then $10`. Code uses Shiki. Neither ships client JS.

**R-CNT-08 Redaction.** When `orgVisibility` is `"redacted"`, the org name MUST NOT appear anywhere in build output: HTML, JSON, feeds, OG images or source maps. Gate G-REDACT searches `dist/` for it.

**R-CNT-10 Mock content.** Dev and preview builds fall back to `src/content/_mock/` for any collection or copy that has no real content, and show a small mock-content marker in the footer, worded in `site.yml`. Production builds (`SITE_ENV=production`) MUST fail if any page, feed, sitemap entry, OG image or ledger block comes from mock content, or if `src/content/site.yml` is missing a required string. G-MOCK is proven in M1 against sample content kept under `tests/`, and enforced on the repo's own production build from S7.2, when real content exists.

**R-CNT-11 Empty states.** With real content but empty collections, production still builds: `/posts/` and the home page show the chain with only its genesis block and the line from `site.yml` for "no posts yet"; the work and log sections are hidden; nav links to empty sections are hidden.

**R-CNT-09 No-JS.** Every route shows its main content with JavaScript disabled. `/verify/` instead shows instructions for verifying with command-line tools.

### 3.2 Cryptographic layer (R-CRY)

**R-CRY-01 Canonical bytes.** Hashes are computed over source content, never over rendered HTML, so dependency upgrades never change hashes. The format is specified in §4.4.1.

**R-CRY-02 Content hash.** `contentHash = SHA-256(canonical bytes)`, encoded as lowercase hex.

**R-CRY-03 Ledger.** `ledger/chain.json` is an append-only array of block entries, specified in §4.4.2. Until launch, builds use `ledger/fixtures/chain.json` with sample posts. The production ledger is created at launch, starting from its genesis block (S7.2).

**R-CRY-04 Proof of work.** A block hash MUST have at least `bits` leading zero bits. The default is 16 bits (D-8). Mining is deterministic: the nonce search starts at 0 and counts up.

**R-CRY-05 Genesis.** Block 0 has kind `genesis`, `prev` of 64 zeros, and `content` set to the SHA-256 of the genesis message (D-4), which is stored in `ledger/genesis.txt`.

**R-CRY-06 Chain verification.** `pnpm chain:verify` runs in every build and in CI. It checks that:
- heights run contiguously from 0;
- each `prev` equals the previous block's hash;
- every hash recomputes from its header;
- every block meets its proof of work;
- every non-draft post has exactly one `post` block;
- every post's current content hash equals the `content` of its latest `post` or `amend` block ("no drift");
- every signature present verifies.

**R-CRY-07 Append-only.** CI compares the ledger with the base branch. Existing entries MUST be byte-identical. Only appends are allowed.

**R-CRY-08 Amendments.** Changing a published post requires `pnpm chain:amend <slug> --note "<reason>"`. This appends a block of kind `amend` with `ref` set to the original post's height. The post page shows how many times it was amended, worded in `site.yml`, and lists each amendment's note and hash.

**R-CRY-09 Raw verification.** `/posts/<slug>.md` serves the canonical bytes as `text/plain; charset=utf-8`. Running `curl -s <url> | sha256sum` MUST equal the content hash shown on the post page.

**R-CRY-10 Fingerprint.** Specified in §4.4.4. It is inline SVG rendered at build time, with zero JS. It appears full size on the post page and as a 16 to 24 px mini version in lists. At 16 bits of proof of work, the top row is always empty. This is intended, and `/chain/` explains it.

**R-CRY-11 Merkle tree.** An RFC 6962 tree over block hashes in height order (§4.4.3). The root appears in the site footer (first 16 hex characters, linking to `/chain/`) and in full on `/chain/`. Each post page includes its inclusion proof.

**R-CRY-12 `/verify/`.** The visitor pastes text or drops a `.md` file. The page canonicalizes and hashes it in the browser, finds the matching block in `/chain.json`, checks Merkle inclusion against the published root, and verifies the signature. It shows the input and output of every step. It uses `@noble/hashes` and `@noble/curves`.

**R-CRY-13 Signatures (M5).** Ed25519 over the 32-byte block hash, stored as `ledger/sigs/<height>.sig`. Signing is local-only, via `pnpm chain:sign <height>`, with the private key path read from an environment variable. The private key is never committed and never available in CI. The public key lives in `ledger/key.json` (protected by CODEOWNERS) and on `/key/`. Unsigned blocks are allowed and shown as unsigned, worded in `site.yml`.

**R-CRY-14 OpenTimestamps (M5).** `pnpm chain:stamp` submits the tip block hash to OpenTimestamps calendars and writes `ledger/ots/<height>.ots`. Stamping the tip commits to every earlier block through the hash chain. `pnpm chain:upgrade` upgrades pending proofs once they have a Bitcoin attestation. `/chain/` shows each block's status (none, pending, or confirmed with the Bitcoin block height), worded in `site.yml`. `/chain.json` keeps the values in §4.4.5. Network calls happen only in these scripts, run locally or in a scheduled workflow that opens a PR. Builds and tests use committed files and fixtures and never touch the network.

**R-CRY-15 Bloom filter search (M6).** Each post gets a Bloom filter over its normalized tokens: NFKC, lowercased, split on anything that isn't a letter or digit, dropping tokens shorter than 2 characters. Each filter is sized for a target false-positive rate of p = 1%:

- m = ⌈ −n · ln p / (ln 2)² ⌉ bits
- k = round((m / n) · ln 2) hash functions

The k indices come from double hashing (Kirsch–Mitzenmacher) over the SHA-256 of the token. The index ships as one binary file. The UI says that results are probabilistic and shows the expected false-positive rate. Optionally, it visualizes the bit array, lighting up the k bits for each query token.

**R-CRY-16 404 is 𝒪.** The 404 page shows the 𝔽ₚ field scene (§3.3) walking k·G until it reaches 𝒪, the point at infinity and the group's identity element. Its caption comes from `site.yml` (§2.3).

### 3.3 ASCII engine (R-ASC)

**R-ASC-01 Pure engine.** `src/lib/ascii/` has no DOM access. `renderFrame(scene, state, grid)` returns a `Frame`: rows of cells, each `{ ch, tone }` with tone `fg`, `muted` or `accent`. Identical inputs MUST produce identical frames.

**R-ASC-02 Scenes.**

| Scene | Math | Placement |
|---|---|---|
| `torus` | y² = x³ + 7 over ℂ. A nonsingular cubic over ℂ is a genus-1 surface, a torus ℂ/Λ. Rendered as a parametric torus with a z-buffer and Lambert shading. Ramp: `.,-~:;=!*#$@` | Home hero (D-1 default) |
| `field` | Same curve over 𝔽₅₃. Because 53 ≡ 2 (mod 3), the group has p + 1 = 54 points (53 affine plus 𝒪). Animates k·G for a G of maximal order. Current point uses the accent tone, with a 2-step trail. | 404 |
| `globe` | A sphere with land from Natural Earth 1:110m (public domain), rasterized at build time to a 120×60 bitmask (900 bytes). Land ramp: `-=+*#%@`. Ocean: `.` in a checker pattern. | `/about/` (D-1) |

**R-ASC-03 Server-rendered first frame.** The first frame is rendered at build time into a `<pre>`. The container's height is reserved with CSS `aspect-ratio`, so hydration causes no layout shift. The scene works, as a still frame, with JS off.

**R-ASC-04 Island behavior.** The island loads with `client:visible` and animates via `requestAnimationFrame` at 20 fps or less. It pauses when off screen (IntersectionObserver) or when the tab is hidden. Under `prefers-reduced-motion: reduce`, it shows a still frame and never starts an animation loop.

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

**R-NFR-02 JS budgets (gzipped).**

| Page | Budget |
|---|---|
| Posts, work, chain, key | 0 KB |
| Home (hero) | ≤ 12 KB |
| About (globe, including bitmask) | ≤ 14 KB |
| 404 (field) | ≤ 10 KB |
| Verify | ≤ 35 KB |
| Search | ≤ 20 KB plus index |

**R-NFR-03 Fonts.** Self-hosted WOFF2, subset, at most 2 families, with metric-matched fallbacks so font swapping causes no layout shift.

**R-NFR-04 Accessibility.** WCAG 2.2 AA. Zero axe violations. Fully usable by keyboard, with visible focus. Text contrast ≥ 4.5:1 in both themes. Usable at 320 px width and at 200% zoom. Pinch zoom MUST NOT be disabled.

**R-NFR-05 SEO.** Lighthouse SEO = 100. Valid sitemap and `robots.txt`. Structured data validates.

**R-NFR-06 Security.** Static output only. No third-party scripts and no cookies. Headers: a CSP without `unsafe-inline` for scripts (if the framework makes that impossible, write an ADR), HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`. The headers are on every response, the not-found page included, and no ADR can waive that (OD-4). One exemption: on a preview deployment, a 404 answering a request that is not a browser navigation (curl, `fetch`, a crawler) may lack them, because the host serves those differently on previews and offers no setting to change it. Every other check still applies to previews. Production has no exemption, and is checked after every deploy (OD-9, ADR-0026).

**R-NFR-07 Privacy.** No tracking by default (D-6).

**R-NFR-08 Reproducible builds.** Two clean builds of the same commit produce byte-identical `dist/`. Any unavoidable difference needs an owner-approved allowlist entry.

**R-NFR-09 Browser support.** The last 2 versions of Chrome, Firefox, Safari and Edge, and of iOS Safari.

**R-NFR-10 Themes.** Light and dark, following `prefers-color-scheme`. No toggle required.

---

## 4. Architecture

### 4.1 Stack

Versions checked on npm on 2026-11-27, and `@astrojs/markdown-remark` on 2026-12-03. Pin exact versions in the lockfile.

| Concern | Choice | Version |
|---|---|---|
| Framework | Astro, static output | 7.x |
| Content | Astro content collections, MDX via `@astrojs/mdx` | 8.x |
| Feeds | `@astrojs/rss`, `@astrojs/sitemap` | 4.x, 3.x |
| Islands | Vanilla TypeScript. A UI framework needs an ADR showing it fits the budget. | n/a |
| Hashing and signatures | `@noble/hashes`, `@noble/curves` | 2.x |
| Math | `remark-math`, `rehype-katex`, `katex`, run through `unified()` from `@astrojs/markdown-remark`, because Astro 7's default processor (Sätteri) doesn't take remark or rehype plugins | 6.x, 7.x, 0.19.x, 7.x |
| Code highlighting | Shiki (built into Astro), css-variables theme, colored by the design tokens (§5.2) | bundled |
| Timestamps | `opentimestamps` (scripts only) | 0.4.x |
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
| Hosting | Cloudflare Workers Static Assets (no Worker code), deployed by Cloudflare's Git integration with preview URLs per branch (D-5). No deploy secrets in GitHub. | n/a |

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
├── ledger/
│   ├── chain.json                # production ledger (append-only, from launch)
│   ├── genesis.txt
│   ├── key.json                  # public key (owner-controlled)
│   ├── sigs/<height>.sig         # append-only
│   ├── ots/<height>.ots
│   └── fixtures/chain.json       # pre-launch and test ledger
├── scripts/                      # chain:mint, chain:amend, chain:sign,
│                                 # chain:stamp, chain:upgrade, chain:verify,
│                                 # globe:bitmask
├── src/
│   ├── content/{posts,work,log}/
│   ├── lib/
│   │   ├── crypto/               # jcs, canonicalize, hash, fingerprint
│   │   ├── chain/                # header, mine, ledger, verify, merkle
│   │   ├── ec/                   # toy curve over F_p
│   │   ├── ascii/                # engine, scenes/{torus,field,globe}
│   │   └── bloom/
│   ├── islands/                  # hero, globe, field, verify, search
│   ├── components/
│   ├── pages/
│   ├── styles/
│   └── generated/                # build output, gitignored
└── tests/{unit,property,kat,golden,bench}/
```

### 4.3 Build pipeline

```
content (md/mdx)
  → schema check
  → canonicalize + hash
  → chain:verify
  → derive (Merkle tree, proofs, fingerprints, Bloom index, globe bitmask)
  → astro build
  → dist/
  → post-build gates
```

Derived data is generated into `src/generated/` at build time and is gitignored. The only committed cryptographic state is the ledger, signatures and timestamp proofs.

**Publishing flow:**

1. Write the post with `draft: true` and open a PR. The owner reviews copy on the preview.
2. When it's ready, set `draft: false` and run `pnpm chain:mint <slug>`. This appends a block and prints the fingerprint in the terminal.
3. Optionally, the owner signs locally: `pnpm chain:sign <height>`.
4. Merge, which deploys.
5. Run `pnpm chain:stamp`, locally or through the scheduled workflow, which opens a PR with the `.ots` file.

### 4.4 Data formats

#### 4.4.1 Canonical post bytes (v1)

1. Read the file as UTF-8 and strip any BOM.
2. Split the YAML frontmatter from the body.
3. Build the header object `{ title, summary, tags, lang, math }`, with `tags` sorted and deduplicated. Serialize it with JCS (RFC 8785). `date` is excluded because the block records time, and `draft` is excluded because it isn't content.
4. Normalize the body to Unicode NFC. Convert CRLF and CR to LF. Remove trailing newlines, then add exactly one LF. Do not change any other whitespace, since Markdown hard line breaks depend on it.
5. `canonical = JCS(header) + "\n\n" + body`.

Any change to these rules bumps the header version `v` and requires an ADR.

Required property tests: CRLF, BOM, NFD input, frontmatter key order and tag order MUST NOT change the result, and canonicalization MUST be deterministic.

#### 4.4.2 Block header and ledger entry (v1)

```json
{
  "bits": 16,
  "content": "9f2c…64 hex…",
  "height": 12,
  "kind": "post",
  "nonce": 48213,
  "note": null,
  "prev": "0000a1…64 hex…",
  "ref": null,
  "slug": "merkle-trees-for-humans",
  "time": 1764201600,
  "v": 1
}
```

- `kind` is `genesis`, `post` or `amend`.
- `ref` is the original post's height for `amend`, otherwise `null`.
- `note` is the amendment reason for `amend`, otherwise `null`.
- `time` is Unix seconds, UTC. It is self-asserted; OpenTimestamps provides the external proof.
- `blockHash = SHA-256(UTF-8(JCS(header)))`, as lowercase hex. Because of the proof of work, block hashes visibly start with `0000`.

A ledger entry is `{ "header": { … }, "hash": "<blockHash>" }`. Entries never change after they are appended. Signatures and timestamp proofs live in separate files for exactly that reason.

#### 4.4.3 Merkle tree

Follows RFC 6962 §2.1:

- Leaf: `SHA-256(0x00 ‖ blockHash)`
- Node: `SHA-256(0x01 ‖ left ‖ right)`
- For n > 1 leaves, split at the largest power of two smaller than n.

The domain-separation prefixes prevent second-preimage attacks. This rules out duplicating the last leaf, the approach Bitcoin uses, which led to CVE-2012-2459. Leaves are all blocks, including genesis and amendments, in height order. Inclusion proofs are RFC 6962 audit paths. The root changes with every new block, which is expected.

#### 4.4.4 Fingerprint

- Input: the 32-byte block hash. Bits are read most significant bit first, starting from byte 0. The cell at row r, column c is `bit[16r + c]`.
- SVG: `viewBox="0 0 16 16"`, a single merged `<path>` for set bits, `fill="currentColor"`, `shape-rendering="crispEdges"`, `role="img"`, and an `aria-label` from the fingerprint label in `site.yml`, filled in with the block height and the first 16 hex characters of the hash.
- Unset bits are not drawn. A variant with muted dots MAY be used in lists.
- Text form, for the CLI and `/chain.json`: rows of `██` (set) and `··` (unset).
- The same hash MUST produce a byte-identical SVG (golden test).

#### 4.4.5 `/chain.json`

```json
{
  "version": 1,
  "tip": "<hash>",
  "merkleRoot": "<hex>",
  "publicKey": "<hex> | null",
  "blocks": [
    { "header": { … }, "hash": "…", "sig": "<hex> | null", "ots": "none | pending | confirmed:<btc-height>" }
  ],
  "proofs": { "<height>": ["<hex>", "…"] }
}
```

### 4.5 Client JS policy

Islands exist only where R-CNT-02 lists them. Hero, globe and 404 load with `client:visible`. Verify and search load with `client:load`. Everything else is static HTML and CSS.

"Client JS" and "script" in requirements and scenarios mean script a browser runs: classic or module scripts, inline or loaded. A JSON-LD data block, `<script type="application/ld+json">`, is structured data, not client JS. Browsers never run it and the CSP doesn't apply to it. It is allowed on any page, G-JS doesn't count it, and it MUST NOT contain a `<` that could close the element (ADR-0064).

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

All gates block merging unless marked otherwise. `pnpm gauntlet` runs every gate locally, in one run. CI runs the same gates in parallel jobs, with G-SELF's patches split across several of them, and one `gauntlet` check merges their reports (ADR-0059, ADR-0060, ADR-0061). `pnpm gauntlet:quick` runs every gate but G-LH, the browser gates and G-SELF (§6.7, ADR-0059, ADR-0060).

| ID | Gate | Tool | Pass condition | Runs |
|---|---|---|---|---|
| G-TYPE | Types | `tsc --noEmit` and `astro check`, with `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` | 0 errors | PR |
| G-LINT | Lint and format | Biome | 0 errors and 0 warnings. Rules include `noExplicitAny`, `noNonNullAssertion`, `noFocusedTests`, `noSkippedTests`, and cognitive complexity ≤ 10 (or current equivalents) | PR |
| G-CODESIZE | Code size | script | In `src/lib/**`, files ≤ 300 lines and functions ≤ 40 lines | PR |
| G-SUPPRESS | No silent suppressions | script | Every suppression comment has an `ADR-NNNN` reference on the same line | PR |
| G-UNIT | Unit and property tests | Vitest, `fast-check` | 100% pass. Each property test runs at least 1,000 cases in CI. | PR |
| G-KAT | Known-answer tests | Vitest | SHA-256 (NIST CAVP short-message vectors), Ed25519 (RFC 8032 §7.1), JCS (RFC 8785 reference test data) | PR |
| G-COV | Coverage | `@vitest/coverage-v8` | `src/lib/**`: ≥ 98% lines, branches and functions. Whole repo: ≥ 90% | PR |
| G-MUT | Mutation testing | Stryker | Score ≥ 90 for `crypto`, `chain`, `ec`. Score ≥ 80 for `ascii`, `bloom`. Incremental on PRs, full nightly. | PR + nightly |
| G-GOLD | Golden outputs | Vitest snapshots | ASCII frames at fixed parameters and fingerprint SVGs match exactly. Updates require the `snapshot-update` label. | PR |
| G-BDD | Acceptance | Playwright, `playwright-bdd` | 100% of scenarios pass against the built site. Every scenario that opens a browser passes in Chromium, WebKit and Firefox. Scenarios that open no browser (those tagged `@harness`, and the build-only scenarios ADR-0059 lists) pass in Chromium (ADR-0059). | PR |
| G-TRACE | Traceability | script | Every R-ID whose milestone is in `trace.enforcedMilestones` has at least one scenario tag. No `@R-*` tag outside `requirements.yml`. Other tags, such as `@harness`, are allowed. | PR |
| G-A11Y | Accessibility | `@axe-core/playwright` | 0 violations on every route, in light and dark, at 375 and 1280 px | PR |
| G-VIS | Visual regression | Playwright screenshots of a build made from mock content only (§2.3, ADR-0066) | ≤ 0.1% pixel difference. ASCII is frozen at frame 0. | PR |
| G-FIT | Content fits its layout | Playwright | On every route of `dist/`, at 375 and 1280 px, in Chromium, WebKit and Firefox: the page never scrolls sideways, and no text spills out of its box, except inside a box that scrolls sideways on purpose (ADR-0066). No baselines. | PR |
| G-LH | Lighthouse | `@lhci/cli` | R-NFR-01 on `/`, one post, `/work/`, `/chain/` and 404 | PR |
| G-JS | JS budgets | `size-limit` | R-NFR-02 | PR |
| G-HTML | HTML validity | `html-validate` | 0 errors in `dist/**/*.html` | PR |
| G-LINK | Links | `linkinator` | 0 broken internal links. External links are checked weekly, as a non-blocking report. | PR |
| G-NOJS | Works without JS | Playwright, JS disabled | Main content visible on every route | PR |
| G-CHAIN | Ledger | `pnpm chain:verify` | R-CRY-06 and R-CRY-07 | PR + every build |
| G-MOCK | No mock in production | script over a production build | A production build of the sample content under `tests/` has 0 mock items, 0 mock strings and doesn't use the fixtures ledger. From S7.2 (`mock.enforceOnRepo`), so does the repo's own production build. | PR |
| G-HUMAN | Human-owned content | script over the PR's commits | No commit with a Claude co-author trailer (or other agent signature) touches `src/content/**` outside `_mock/`, or `ledger/genesis.txt` | PR |
| G-REDACT | Redaction | script over `dist/` | 0 occurrences of redacted org names | PR |
| G-REPRO | Reproducible build | script | Two clean builds produce identical output | PR (nightly if slow) |
| G-BENCH | Frame benchmark | Vitest bench | Torus at 64×32: median ≤ 8 ms fails the build, ≤ 4 ms is the target and warns above it | PR |
| G-DEPS | Dependencies | `pnpm audit`, license check, ADR check | 0 high or critical vulnerabilities in any package. Every package whose code reaches visitors (what client-side code imports, and the packages they bring with them) has a license on the allowlist in `gates/licenses.json`. Licenses of build and test tools, which never reach visitors, are reported but don't fail the gate. New dependencies need an ADR. | PR |
| G-SECRETS | Secrets | gitleaks | 0 findings | PR |
| G-HEADERS | Security headers | test on deploy config | All R-NFR-06 headers present. The same header scenarios run against production after every deploy and daily; a failure shows on `master`'s newest commit (ADR-0026). | PR; production after deploy + daily |
| G-RATCHET | Ratchet | script | No threshold, and no measured coverage or mutation score, below `master` | PR |
| G-SELF | Gate self-test | script | Every patch in `gates/selftest/` makes CI fail | Nightly + every `gate-change` PR |

### 6.2 Ratchet

`gates/thresholds.json` holds every numeric threshold. G-RATCHET compares it, and each measured score, with `master`. When a score improves by more than one point, the next `gate-change` PR raises the threshold to match. Thresholds never go down without an owner-approved ADR.

### 6.3 Tamper protection

- `CODEOWNERS` requires owner approval for `gates/**`, `.github/**`, `CODEOWNERS`, `CLAUDE.md`, `.claude/**`, `docs/whitepaper.md`, `docs/requirements.yml`, `features/**`, `lefthook.yml`, `src/content/**` (except `_mock/`), `ledger/genesis.txt` and `ledger/key.json`.
- Claude Code hooks enforce the lock-on-master rule during the session (§6.7), before CI runs.
- Branch protection on `master`: the `gauntlet` check, which runs every gate and fails if any blocking gate fails, is required, no force pushes, linear history. Wherever GitHub doesn't enforce branch protection or CODEOWNERS (for example, a private repository on the free plan, or before the owner turns the rulesets on), the owner merges only PRs with a green `gauntlet` check, and the repository allows rebase merging only. The owner, the repository's only admin and only human, may bypass these rules; agents work through an account without admin rights, so the rules bind them (OD-11).
- Label rules: `snapshot-update`, `spec-change` and `gate-change` PRs are each limited to their own kind of change. A `snapshot-update` PR changes snapshots and baselines and the code that causes them, but no owner-controlled file. A `spec-change` PR changes only `features/`, `docs/whitepaper.md`, `docs/requirements.yml`, `docs/plan.md` and `docs/adr/`. A `gate-change` PR changes only `gates/`, `.github/`, `CODEOWNERS`, `CLAUDE.md`, `.claude/`, `docs/adr/`, `package.json` and the lockfile, plus what a harness change needs with them: `lefthook.yml`, `pnpm-workspace.yaml`, `.gitignore`, `features/harness/`, the harness steps (`tests/bdd/steps/stop-hook.steps.ts`), `docs/whitepaper.md` and `docs/plan.md`. A PR carries at most one of these labels. Once only, the `gate-change` PR that brings ADR-0066 may also replace G-VIS's baselines (ADR-0066).

### 6.4 Gate self-tests (G-SELF)

Gates are code too, so they get tested. `gates/selftest/` holds known-bad patches, and each one MUST make CI fail. The initial set:

| Patch | Must be caught by |
|---|---|
| Add `.skip` to a test | G-LINT |
| Lower a coverage threshold | G-RATCHET |
| Delete the assertions from the proof-of-work tests | G-MUT |
| Change `<` to `<=` in the proof-of-work check | G-UNIT |
| Edit block 1 in the ledger (the fixtures ledger from S2.5; a second patch for the production ledger from S7.2) | G-CHAIN |
| Add a 50 KB dependency to the hero island | G-JS |
| Add an `<img>` without `alt` | G-A11Y |
| Put a redacted org name into a page | G-REDACT |
| Use `Math.random()` in fingerprint rendering | G-GOLD, G-REPRO |
| Remove the reduced-motion check | G-BDD |
| Add a requirement ID with no scenario | G-TRACE |
| Add `@ts-ignore` without an ADR reference | G-SUPPRESS |
| A production build that includes a `mock: true` post | G-MOCK |
| A busy loop that pushes the torus frame past 8 ms | G-BENCH |

Every gate except G-SELF has at least one patch.

### 6.5 Gate report

CI aggregates every gate's output into one Markdown comment on the PR. This report is what the owner reads instead of code.

```md
## Gauntlet: PASS (29/29)

| Gate        | Result | Value      | vs master |
|-------------|--------|------------|---------|
| G-COV lib   | pass   | 99.1%      | +0.3    |
| G-MUT crypto| pass   | 93.4       | +1.2    |
| G-LH /      | pass   | 99 / 0.8 s | ±0      |
| G-JS hero   | pass   | 9.8 KB     | +0.4 KB |
| ...         |        |            |         |

Surviving mutants (top 10): …
Traceability: 51/51 requirements covered
Visual diffs: none
Preview: https://<preview-url>
```

### 6.6 QA procedure (verifier agent)

The verifier runs at the end of every milestone, in a fresh context, and treats the system as a black box. It may read feature files, tests and gate output, but it does not review implementation code.

1. Read the milestone's feature files and R-IDs. For each R-ID first tagged in an earlier milestone that this milestone extends (for example R-CNT-02's routes), check that the new parts have tagged scenarios.
2. For each feature, write at least one adversarial scenario the author did not: empty input, a one-character post, NFD Unicode in a title, emoji, CJK text, a 10,000-word post, a very long unbroken string, right-to-left text, tags that differ only in case. Anything that fails becomes a failing test in a new slice.
3. Check the preview in a browser: keyboard-only walkthrough, 320 px width, 200% zoom, dark mode, reduced motion, JS off, throttled network.
4. Verify one post end to end, using an implementation independent of the codebase:
   - `curl -s <preview>/posts/<slug>.md | sha256sum` equals the displayed content hash.
   - Recompute the block hash from `/chain.json` with a separate implementation, for example Python's `json.dumps(sort_keys=True, separators=(",", ":"), ensure_ascii=False)` followed by `hashlib.sha256`.
   - Check the Merkle inclusion proof by hand against the published root.
5. Review the surviving mutants. Either write tests that kill them, or justify them in `gates/equivalent-mutants.md`.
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
| `PreToolUse` on `Edit`, `Write`, `MultiEdit`, `NotebookEdit` | `guard-protected.sh` | Blocks any edit to human-owned content on every branch (§2.3, except `src/content/_mock/`), edits to locked owner-controlled files (§2.4), to Claude Code settings and hooks anywhere (including the home directory), and direct edits to `ledger/` |
| `Stop` and `SubagentStop` | `stop-gate.sh` | The agent cannot end its turn after changing a locked file on the branch, committed or not (this also catches edits made through Bash). On failure, the error output becomes the agent's next instruction. |
| git `pre-commit` (lefthook, `lefthook.yml`) | `pnpm fix`, `lint`, `typecheck`, `test:fast` | Every commit, by an agent or the owner, runs in order and stops at the first failure: `fix` (rewritten files are re-staged), `lint` with zero warnings, `typecheck`, `test:fast`. A failure rejects the commit. `pnpm install` installs the hook (`prepare` script), in worktrees too. An uncommitted tree can be red when a turn ends; CI runs every gate regardless (ADR-0057). |

**Before a PR.** Agents run `pnpm gauntlet:quick`, the `quick` profile: every gate of the `pr` profile except G-LH, the browser gates (G-BDD, G-A11Y, G-VIS, G-FIT, G-NOJS) and G-SELF. CI runs every gate on the PR, and its `gauntlet` check decides (ADR-0059, ADR-0060).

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

  Scenario: Every published post shows a fingerprint of its block hash
    Given a published post "merkle-trees-for-humans"
    When I open its page
    Then I see a 16 by 16 fingerprint labelled with the post's block hash
    And the fingerprint's first row is empty because the block was mined at 16 bits

  Scenario: The same block always draws the same fingerprint
    Given a block hash
    When the fingerprint is rendered twice
    Then both SVGs are byte-identical
```

```gherkin
@R-CRY-06 @R-CRY-08
Feature: Content drift is caught

  Scenario: Editing a published post without an amendment fails the build
    Given a published post whose body changed by one character
    And no amend block exists for it
    When the site is built
    Then the build fails with "content drift" naming the post

  Scenario: An amendment is recorded and shown
    Given a published post whose body changed
    When I run "chain:amend" with the note "fix typo"
    Then a new block of kind "amend" refers to the post's height
    And the post page shows 1 amendment, worded from site.yml, with the note "fix typo"
```

```gherkin
@R-CRY-07
Feature: Append-only ledger

  Scenario: Rewriting history is rejected
    Given the production ledger on master has 12 blocks
    When a change modifies block 7
    Then CI fails with "ledger is append-only"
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
- S0.4 Playwright with `playwright-bdd`, axe, visual and no-JS checks on a hello-world page, with one feature file.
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

### M2: Cryptographic core

- S2.1 JCS and canonical bytes (R-CRY-01, R-CRY-02).
- S2.2 Header, block hash and proof-of-work miner (R-CRY-04).
- S2.3 Ledger file, genesis and the mint CLI, using the fixtures ledger (R-CRY-03, R-CRY-05).
- S2.4 `chain:verify` and build integration (R-CRY-06).
- S2.5 Append-only check in CI (R-CRY-07).
- S2.6 Amend CLI and amendment display (R-CRY-08).
- S2.7 Fingerprint SVG and text form (R-CRY-10).
- S2.8 Post block footer and `/posts/` explorer (R-CNT-03).
- S2.9 Raw endpoint and the `curl` parity test (R-CRY-09).
- S2.10 OG images (R-CNT-06).

**Exit criteria:** every post is a block, and the verifier's independent hash recomputation (§6.6 step 4) passes.

### M3: ASCII engine

- S3.1 Engine core, grid, tones and golden tests (R-ASC-01).
- S3.2 Torus scene (R-ASC-02).
- S3.3 Server-rendered first frame with reserved size (R-ASC-03).
- S3.4 Island loop, pausing and reduced motion (R-ASC-04).
- S3.5 Character measurement and responsive grid (R-ASC-05).
- S3.6 Accessibility and captions (R-ASC-06, R-ASC-08).
- S3.7 Interaction (R-ASC-07).
- S3.8 Toy curve math, field scene and 404 (R-ASC-10, R-CRY-16).
- S3.9 Globe bitmask build step and globe scene on `/about/` (R-ASC-02).
- S3.10 Benchmark gate (R-ASC-09).

**Exit criteria:** G-BENCH passes, and the home, about and 404 pages meet their R-NFR-02 budgets.

### M4: Merkle tree, `/chain/` and `/verify/`

- S4.1 RFC 6962 tree and inclusion proofs (R-CRY-11).
- S4.2 Root in the footer and proof on each post.
- S4.3 `/chain/` explorer and `/chain.json`.
- S4.4 `/verify/` island (R-CRY-12).

**Exit criteria:** The verifier checks one inclusion proof by hand (§6.6), and `/verify/` accepts a post and rejects it with one byte changed.

### M5: Trust anchors

- S5.1 Key and `/key/` page.
- S5.2 Sign CLI, signature files, and verification in `chain:verify` and `/verify/` (R-CRY-13).
- S5.3 OpenTimestamps stamp and upgrade scripts, fixtures, and status display (R-CRY-14).

**Exit criteria:** A signed block verifies in `chain:verify` and `/verify/`, and committed `.ots` fixtures show as pending and confirmed, with no network access in builds or tests.

### M6: Search

- S6.1 Tokenizer, Bloom filter build and index format (R-CRY-15).
- S6.2 Search island, false-positive display and bit-array visualization.

**Exit criteria:** Searching for a word from a post finds it, the page shows the index's expected false-positive rate, and `/search/` meets its R-NFR-02 budget.

### M7: Content and launch

- S7.1 The owner writes `site.yml`, the work entries, the log and the first posts. Agents only report schema errors (§2.3).
- S7.2 Remove sample content. Create the production ledger with the genesis message (D-4), then mint the first real posts.
- S7.3 Production domain, security headers, deploy pipeline.
- S7.4 Launch checklist: Search Console verification, RSS validation, social card check, first OpenTimestamps stamp.

**Exit criteria:** G-MOCK passes on the repo's production build, the production ledger starts at genesis, and the owner has completed the S7.4 checklist.

### MX: Decrypt-on-read spike (after M3, in parallel)

- SX.1 Control and spike pages, plus the flag.
- SX.2 Overlay implementation (R-EXP-01 to R-EXP-04).
- SX.3 Automate E1 to E6. The owner runs E7.
- SX.4 ADR: graduate it or delete it.

**Exit criteria:** E1 to E6 pass in CI, the owner has recorded E7, and the graduation ADR is merged.

---

## 9. Open decisions

Agents use the default until the owner decides.

| ID | Decision | Default | Needed by |
|---|---|---|---|
| D-1 | Hero scene | Torus on `/`, globe on `/about/`, field on 404 | M3 |
| D-2 | Domain name | Owner to choose | M7 |
| D-3 | Typefaces | IBM Plex Mono and IBM Plex Sans (both OFL, designed as a family) | M1 |
| D-4 | Genesis message | Owner writes one line. It can never change after launch. | M7 |
| D-5 | Hosting | Cloudflare Workers Static Assets via Cloudflare's Git integration | M0 |
| D-6 | Analytics | None | M7 |
| D-7 | Signing key | Dedicated Ed25519 key | M5 |
| D-8 | Proof-of-work difficulty | Fixed at 16 bits. Alternative: add 1 bit every 16 posts, so fingerprints visibly get "harder" over time. | M2 |
| D-9 | Who mints | Agents mint in content PRs. Only the owner signs. | M2 |
| D-10 | Named or redacted orgs | Owner decides per entry. Default: redacted. | M7 |
| D-11 | Comments | None | n/a |
| D-12 | Languages | English at launch. The `lang` field is ready for more. | n/a |

---

## 10. Risks

| Risk | Mitigation |
|---|---|
| Hashes change when tooling changes | Hash the canonical source, not HTML. The canonicalization spec is versioned through `v`. |
| Agents game the gates | Tamper protection (§6.3), G-SELF, ratchet, mutation testing, a separate verifier agent |
| Flaky gates (Lighthouse variance, screenshots) | Median of 3 runs, frozen animation frames. Flaky tests are fixed or quarantined with owner approval, never skipped. |
| Mutation testing is slow | Incremental runs on PRs, full runs nightly |
| OpenTimestamps calendars are unavailable | Stamping happens only in scripts. "Pending" is a normal state and never blocks a build. |
| Private key exposure | Signing is local-only, the key is never in the repo or CI, and rotation is handled by ADR |
| Monospace prose is tiring to read | D-3 uses a text face for prose. Decrypt on read stays experimental. |
| ASCII is slow on low-end phones | fps cap, pausing off screen, the benchmark gate, reduced motion |
| Overengineering delays launch | M1 is publishable on its own, and each cryptographic feature is a separate milestone |
| Placeholder posts end up in the real chain | Fixtures ledger until launch. The production ledger starts at S7.2. |

---

## 11. Glossary

| Term | Meaning |
|---|---|
| Canonical bytes | The normalized byte form of a post that gets hashed (§4.4.1) |
| Content hash | SHA-256 of the canonical bytes |
| Block | A ledger entry committing to a post, an amendment or genesis |
| Block hash | SHA-256 of the JCS-serialized block header |
| JCS | JSON Canonicalization Scheme, RFC 8785 |
| Proof of work (bits) | The number of leading zero bits a block hash must have |
| Merkle root | The root of the RFC 6962 tree over all block hashes |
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
- how to work: one slice per branch, test first, ADRs for assumptions;
- what the Stop hook checks before a turn can end and the pre-commit hook checks before a commit (§6.7);
- the owner-controlled files and the lock-on-master rule (§2.4);
- the "never" list from §2.4;
- the project's commands.

Changes to `CLAUDE.md` go through a `gate-change` PR, like any other part of the harness.

## Appendix B: Definition of Done

A slice is done when:

- [ ] Its feature files are tagged with R-IDs (or `@harness` for harness behavior) and approved by the owner.
- [ ] Tests were written first. The PR shows them failing before the implementation.
- [ ] The final commit passed the pre-commit hook, and the Stop hook passed at the end of the agent's final turn.
- [ ] `pnpm gauntlet:quick` passes locally and CI is green.
- [ ] No threshold changed, and the ratchet is level or improved.
- [ ] The gate report and preview link are on the PR.
- [ ] Every assumption has an ADR.
- [ ] `docs/plan.md` status is updated.
- [ ] At the end of a milestone, the verifier's QA report is in `docs/qa/`.

## Appendix C: PR template

```md
## Behavior
What changed, described from a visitor's or the owner's point of view.

## Requirements
R-…, R-…

## Evidence
- Gate report: (CI comment)
- Preview: <url>
- Screenshots or recordings, if visual

## Assumptions
- ADR-NNNN: …

## Not done / follow-ups
- …
```
