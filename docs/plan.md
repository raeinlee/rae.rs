# M2–M7 plan: the snapshot ledger

Source: `docs/whitepaper.md` v0.21.3 (§2.3, §2.5, §3, §4.4, §4.6, §4.8, §6.1, §8, §9). This file
records current state and has the lowest authority (§0.8): feature files and gates win, then the
whitepaper. M1's plan and the M0 plan follow below. Their "How each slice is built", Owner actions,
Backlog and Assumptions still apply subject to current whitepaper §§0.4 and 6.7.
For appearance-only changes, narrow and wide mock previews and focused checks replace
M0's mandatory local quick run, its timing target and its evidence and completion rules
for that run. Reuse existing smoke tests. Reversible design choices within §0.4 need
no ADR unless explicitly required. P3 supersedes M1's blanket failing-first unit test
for light wiring. New interactions need smoke coverage and the local quick run.
Strict logic stays test-first. Preserve all hook, label, CI and milestone requirements.
G-MUT runs nightly only, on the protocol core and two privacy files (whitepaper §6.1, ADR-0126);
run `node gates/run.mjs --only G-MUT` when you change them.
CI runs every other gate on every PR; only G-SELF waits for its label or the nightly (whitepaper §6.1,
ADR-0129). No gate compares screenshots: show visual work on the preview, and give every trust signal
(verification state, warning, draft marker) an explicit behavior test.

These milestones turn M1's site into a chain of authorized states of the whole website (§4.4):
the editorial boundary and the protocol core (M2), the verifiable site and `/verify/` (M4), the
publication pipeline, the signer, the ledger and timestamps (M5), then content and launch (M7).
M3 has four review points below. Plan M6 (search) and MX when they start (§8). M3 runs
right after M2 closes (ADR-0118); M6 and MX can run any time after S2.10.

**Order** (owner, 2026-12-12, ADR-0099; M2b moved before M3 on 2026-12-22, ADR-0118)**:** M1 closed on
2026-12-12 ("M1 close status", below).
1. M2a, the editorial boundary (S2.1 to S2.10).
2. M2b, the protocol core (S2.11 to S2.16), and M2's QA run (S2.19).
3. M3, the ASCII engine. Use the review order below. The two tiers of rigor
   (whitepaper §6.1), the light-tier folders and the check that strict code imports no light
   code, came earlier, in S2.0b (owner, 2026-12-14, ADR-0101). They keep G-COV as it is (owner, 2026-12-13,
   option (a), whitepaper §6.1, ADR-0099 amended): the whole-repo limit (90%) measures light-tier
   script files and no coverage exclude widens, so islands stay thin wiring and logic that can be
   tested without a browser goes in `src/lib/`, in the strict tier.
4. M4a, M4b and M5a in that order; M5b and M5c after M5a. The Python reference verifier
   (S5.12a to S5.12c) is part of M5b and lands before S5.13, the genesis rehearsal (R-CRY-18).
5. M7 last.

**M2 closed (2026-12-23).** The Status table below is the record. The owner's prerequisites
("Before S2.1") are done, and so is every M2 slice not dropped. S2.19, M2's QA run, found three
failures, fixed in S2.20 to S2.22 and confirmed by its recheck (`docs/qa/M2.md`). The nightly passed on
the merged `master` (run 51093439802, G-SELF 37 of 37), and G-TRACE enforces M2 (PR #127, green on
`master` in run 51225757744). The reference verifier lands in M5 (step 4).

**M4 is closed (2027-01-01).** The QA run found two failed requirements, fixed in S4.12 and S4.13 and confirmed by
a fresh recheck (`docs/qa/M4.md`). The nightly passed on the commit the recheck used, `54df2d2` (run 52764031619,
G-SELF 46 of 46, no surviving mutant), and G-TRACE enforces M4 since PR 8 of the M4 build order. The recheck's F3, an older
gap in redaction (R-CNT-08, due at M1), is fixed in S4.15 and S4.16. S4.14 stays open and blocks nothing.

**M3 is closed.** Every PR of the M3 build order below is merged. The QA run found no failed requirement, so
there was no fix slice (`docs/qa/M3.md`; "M3 QA result", below). The nightly passed on the commit it checked (run
51769087964, G-SELF 41 of 41), and G-TRACE enforces M3 since PR 9, the last of them. What stays open blocks
nothing and is listed under "M3 QA result".

## M4 build order

Approved by the owner on 2026-12-26. Eight PRs. Slices that touch the same pages or files share one, because
every PR costs a CI round, a review and a rebase of the others (ADR-0133).

| PR | Slices | Branch | Waits for | Status |
|---|---|---|---|---|
| 1 | S4.1, S4.2: fixture chain, published documents, record files; the production configuration | `m4/s4.1-fixture-chain` | nothing | done (PR #147) |
| 2 | S4.8: OG images | `m4/s4.8-og-images` | nothing; any time before PR 7 | done (PR #146, and #148) |
| 3 | S4.3a, S4.3b: G-CHAIN, G-HEADERS, G-MOCK, G-REPRO; `/verify/` in G-LH; the verifier's step 4 (`gate-change`) | `gate-change/verifiable-site-gates` | PR 1 | done (PR #149) |
| 4 | S4.9, S4.10: `/verify/` in its three modes | `m4/s4.9-verify` | PR 1, and a `gate-change` to one G-DEPS test | done (PR #152) |
| 5 | S4.4, S4.5: the fingerprint, `/chain/` and `/key/`. Review point 1, with PR 4 | `m4/s4.5-chain-pages` | PR 3 | done (PR #151) |
| 6 | S4.6, S4.7: the post verification section. Review point 2 | `m4/s4.6-verification-section` | PR 5: G-LINK fails a link to a missing `/chain/` | done (PR #153) |
| 7 | S4.11: M4 QA run | `m4/s4.11-qa` | PRs 1 to 6, and a green nightly started after the last merges | done (PR #156): two failed requirements ("M4 QA result", below) |
| 7a | S4.12: a missing `.md` address shows the not-found page (QA F1) | `m4/s4.12-missing-document` | PR 7 | done (PR #157) |
| 7b | S4.13: pages are built from the published documents (QA F2) | `m4/s4.13-pages-from-documents` | PR 7; before M4 closes (owner, 2026-12-30) | done (PR #158) |
| 7c | S4.14: a link to `/verify/` from each post, and three refinements of `/verify/` (QA P1 to P4) | `m4/s4.14-verify-polish` | PR 7b, which changes the same pages. PR 8 doesn't wait for it | todo |
| 7d | S4.15: a redacted name with formatting inside it stops the build (recheck F3) | `m4/s4.15-redacted-name-markup` | nothing. PR 8 doesn't wait for it, but S7.3 does | done (PR #168) |
| 7e | S4.16: G-REDACT finds such a name too (`gate-change`) | `gate-change/redact-markup` | nothing. S7.3 waits for it | done (PR #169) |
| 8 | Enforce M4 in G-TRACE (`gate-change`) | `gate-change/enforce-m4` | PR 7 and its fixes (7a, 7b) | done (this PR) |

- **At most two PRs in CI at once.** An ordinary PR takes 7 of the account's 20 jobs, a `gate-change` PR 14, and
  each merge starts 7 more on `master`. Past 20 they queue.
- **Aim for about 20 browser scenarios in the whole milestone.** Most of M4 is data, which Vitest checks, and
  G-CHAIN checks the whole built chain and every document on every PR. Scenarios are for what a visitor does,
  the seeds in whitepaper §7, one per R-ID, and the trust signals: the TEST-chain label, and what `/verify/`
  accepts and rejects.
- **PRs 1 and 2 report `pnpm build`'s time before and after.** Almost every CI job repeats the build.
- **The mock site isn't capped** (owner, 2026-12-26). The fixture chain has one block, so it adds few pages. Add
  no mock pages for M4 unless a scenario needs one.

### M4 QA result

The verifier checked `master` at `1d48cbb` on its preview and wrote `docs/qa/M4.md`: two failed requirements, and
every M4 exit criterion met. Neither failure affects a hash, a signature or a verdict of `/verify/`. The nightly on that
commit (run 52735036264) is green: G-SELF caught 46 of 46 patches, and none of G-MUT's 1,559 mutants survived.

| From the report | What failed | Slice |
|---|---|---|
| F1, R-CNT-02 | A missing address ending in `.md` answers 404 as plain text, so a browser shows the not-found page's HTML source | S4.12 |
| F2, R-CRY-01 | Pages are built from the sources, not from the published documents. The title with decomposed accents differs from its document, though it looks the same | S4.13 |

Not run: the Python reference verifier, which doesn't exist until M5 (R-CRY-18). The report lists the other checks not
run, such as real Safari, a phone and a screen reader.

**Recheck (2026-12-30, on `54df2d2`).** F1 and F2 are fixed. It also found F3: a redacted organisation's name with
formatting inside it, such as one word in bold, is published, and neither the build nor G-REDACT notices. F3 is older
than M4 and belongs to R-CNT-08. S4.15 and S4.16 fix it.

The owner decided the rest on 2026-12-30. None of it fails a requirement:

| From the report | What | Decision |
|---|---|---|
| P1 | No page links to `/verify/` | link it from each post's verification section (S4.14); the owner writes the real link text |
| P2, P3, P4 | On `/verify/`: Enter in a field does nothing, nothing says so when its script can't load, and only the first of several dropped files is checked | fix all three (S4.14) |
| P5 | R-CNT-03 says `/chain/#h`; the site uses `/chain/#block-<h>` (ADR-0139) | corrected in PR 8 (whitepaper 0.21.4) |
| P6 | The `/verify/` scenarios lack the `@R-CNT-02` tag | add it with the next change to those files |

## M3 review order

Show each result with fictional content. The ten S3 references in whitepaper §8 track scope.
Batch compatible work in one reviewable slice per branch. A review point can span PRs when
gate and feature rules require separate changes. Keep the engine maths strict.

| Order | What the owner can review | Scope |
|---|---|---|
| 1 | Home with a captioned still torus, including without JS. Can a reader still find the first article on a phone? | S3.1–S3.3, S3.6 and G-BENCH at the first measurable target (S3.10) |
| 2 | Rotate with keyboard and touch, scroll past it, try reduced motion and resize. | S3.4, S3.5, S3.7 and the hero budget |
| 3 | Drag the About globe and tap the 404 field. Reuse the accessible framing. | S3.9 and S3.8 |
| 4 | Review all three pages against the performance limits and milestone QA. | S3.10 recheck and all §8 exit criteria |

### M3 build order

Approved by the owner on 2026-12-23; PR 6a added and PR 7 changed on 2026-12-25 (ADR-0129). Eight build
PRs, then two to close. One label rule (whitepaper §6.3) still forces a split: a `gate-change` PR can't
hold site code or `tests/e2e/`.

| PR | Slices | Branch | Waits for | Status |
|---|---|---|---|---|
| 1 | S3.1, S3.2, S3.3, S3.6 and the sizing half of S3.5: engine, torus, responsive still frame, caption, description | `m3/s3.1-still-torus` | nothing | done (PR #130) |
| 2 | The strict half of S3.8 and S3.9: the 𝔽₅₃ curve, the globe's math and bitmask | `m3/s3.8-curve-and-globe-math` | PR 1's frame format; built alongside PR 1 | done (PR #131) |
| 3 | S3.10: G-BENCH and its self-test patch (`gate-change`) | `gate-change/g-bench` | PR 1 merged; prepared alongside | done (PR #133) |
| 4 | Mock caption and new home baselines (`snapshot-update`). Review point 1 | `m3/s3.3-home-baselines` | PR 1 merged; prepared alongside | done (PR #132) |
| 5 | S3.4, S3.5, S3.7: animation, pausing, reduced motion, resizing, drag and arrow keys; the G-JS and G-BDD self-test patches. Review point 2 | `m3/s3.4-torus-motion` | PR 1 | done (PR #136) |
| 6 | The light half of S3.8 and S3.9: the 404 field and the About globe | `m3/s3.9-globe-and-field` | PR 2; PR 5's controls | done (PR #137) |
| 6a | Remove G-VIS and CI's cosmetic shortcut (`gate-change`, ADR-0129) | `gate-change/remove-g-vis` | PR 6 merged | done (PR #138) |
| 7 | Mock captions for the globe and the 404 walk; delete G-VIS's screenshots and their spec (scope below). Review point 3 | `m3/s3.9-mock-captions` | PR 6a merged | done (PR #139) |
| 8 | M3 QA run, S3.10 recheck and plan. Review point 4 | `m3/qa` | PRs 1 to 7 (6a included), and a nightly started once the last merges | done (PR #140) |
| 9 | Enforce M3 in G-TRACE; remove G-VIS's last helpers; `/about/` in G-LH (`gate-change`, below) | `gate-change/enforce-m3` | PR 8 | done (PR #141) |

- **A scene shows only when `site.yml` has its caption** (R-ASC-08, R-CNT-11). So PRs 1 and 6 leave
  the mock pages as they were, and their scenarios run on their own copy of the sample site.
- **Each requirement's tagged scenario lands in the PR that builds it.** Missing scenarios caused two
  of M2's three QA failures.
- **PR 7's scope.** An ordinary PR with no label, since it changes no golden snapshot:
  - mock captions for the globe and the 404 walk in `src/content/_mock/site.yml`, judged on the preview
    in both themes, at phone and desktop widths, with reduced motion and without JS;
  - delete `tests/e2e/visual.spec.ts` and `tests/e2e/visual.spec.ts-snapshots/` (228 files, 74 MB), and
    the comment about G-VIS in `tests/e2e/page-reuse.ts`;
  - `docs/ops/branch-protection.md`: the `snapshot-update` label covers golden snapshots only. Change
    the label's description on GitHub to match;
  - the mock-content marker is a trust signal, but its scenario reads the text in a page without its
    styles. Check on a served page that the marker is visible (whitepaper §6.1);
  - G-BDD's "When fonts arrive late, only prose re-wraps" timed out in WebKit with captions on: any page
    with a scene could stay blank until its fonts arrived, the home page too when its text is Latin
    only. The scripts were not the cause; the scenes' shared figure now prevents it (ADR-0130).
- **PR 9 also removes what PR 6a had to leave** because the spec uses it: `maxDiffRatio()`,
  `screenshotName()`, `BrowserCase.screenshot`, their tests and the note at the top of
  `gates/scripts/browser-gate.ts`. The `visual.pixelDiff` limit stays (ADR-0129). It also adds `/about/` to
  G-LH (ADR-0131) and corrects how the whitepaper says the scenes load (0.21.1).
- **Apply feedback on the torus before wiring up the globe and the field.**
- **PRs waiting on the same merge are rebased together,** for one CI run each.

### M3 QA result

The verifier checked `master` at `6143550` on its preview and wrote `docs/qa/M3.md`: no failed requirement, two gaps
in what the gates measure, and five low-severity observations. The nightly on that commit (run 51769087964) is
green: G-SELF caught 41 of 41 patches, and none of G-MUT's 1,497 mutants survived.

The agent building PR 8 added two checks after the report. The verifier didn't check them:

- **Slow fonts in real Safari** (27.2, macOS 27.2.1, a 1,337 px window). A local proxy served the preview and held its fonts.
  All three pages were drawn within 0.7 s without them. When every font arrived 3 s late, the header, navigation, heading
  and drawing didn't move. With ADR-0130's `<svg>` taken out, `/about/` stayed blank in all 3 tries. The 404 page
  stayed blank in 2 of 3; in the third, Safari ran frames but recorded no first paint. The home page was drawn
  without it. iOS Safari is not checked.
- **Lighthouse on `/about/`,** with G-LH's settings and limits, on this branch's local build: performance 100, LCP 754 ms,
  TBT 27 ms, CLS 0, SEO 100 (medians of 3 runs).

PR 9 closed G1: G-LH now measures `/about/` on every PR, with the same settings and limits (ADR-0131). It also
corrected the whitepaper's half of O5. The `spec-change` that followed it corrected the other half, R-ASC-04's
summary in `docs/requirements.yml`, so O5 is resolved.

Open after M3, none of it blocking:

| From the report | What | Needs |
|---|---|---|
| G2 | G-BENCH times only the torus; the globe and the field are faster today | nothing now |
| O2 | No scenario checks flashing for the torus or the globe; measured far below WCAG's threshold | a scenario with the next change to a scene |
| O1, O3, O4 | Polish: a drawing cut off with enlarged characters and no JavaScript, a console error when the coastlines fail to load, a description a screen reader can meet twice | the owner's feedback |

For later work, start each slice with what the reader or owner can try. For example, follow
one mock essay into verification in M4 and rehearse a fixture publication in M5. Preserve the
existing dependencies and QA. Keep real copy and articles for S7.1.

## Requirements

24 R-IDs are due by the close of M2, M4 and M5 (`docs/requirements.yml`: 7, 8 and 9 entries);
none is due in M7. A
requirement's milestone is when its first tagged scenario is due (ADR-0003); later slices add
scenarios for its later parts.

| R-ID | Due | Slices |
|---|---|---|
| R-CRY-01 Published documents | M2 | S2.5, S2.13, S4.1, S2.20, S2.21, S4.13 |
| R-CRY-02 Content hash | M2 | S2.13, S4.7, S2.20 |
| R-CRY-04 Proof of work | M2 | S2.14, S4.5, S2.20 |
| R-CRY-05 Genesis | M2 | S2.14, S5.5, S5.13, S2.20 |
| R-CRY-06 Chain verification | M2 | S2.11, S2.12, S2.15, S4.3a, S5.12c, S2.20 |
| R-PUB-04 Private preview | M2 | S2.6, S2.9, S5.7, S5.7a |
| R-PUB-05 Editorial boundary and publishable tree | M2 | S2.1, S2.5 to S2.8, S5.1, S2.21, S2.22 |
| R-CNT-03 Post verification section | M4 | S4.6, S4.7 |
| R-CNT-06 OG images | M4 | S4.8 |
| R-CRY-03 Ledger | M4 | S4.1, S4.5 |
| R-CRY-09 Raw verification | M4 | S4.1, S4.7 |
| R-CRY-10 Fingerprint | M4 | S4.4, S4.5 |
| R-CRY-11 Snapshot tree | M4 | S4.6, S4.7 |
| R-CRY-12 `/verify/` | M4 | S4.9, S4.10 |
| R-CRY-17 Website verification | M4 | S4.1, S4.10 |
| R-CRY-07 Append-only | M5 | S5.5, S5.14 |
| R-CRY-18 Independent verification | M5 (moved from M2, ADR-0099) | S2.16, S5.12a to S5.12c |
| R-CRY-13 Signatures | M5 | S5.11, S5.13 |
| R-CRY-14 OpenTimestamps | M5 | S5.15, S5.16 |
| R-CRY-19 Software provenance | M5 | S5.10, S5.15, S5.16 |
| R-PUB-01 Publication and no-op | M5 | S5.1 to S5.5 |
| R-PUB-02 Authorization | M5 | S5.10, S5.11 |
| R-PUB-03 Lifecycle and recovery | M5 | S5.3, S5.6, S5.11, S5.12 |
| R-PUB-06 Adopting a software version | M5 | S5.7 |

M1 requirements whose wording changed in v0.10.0 get new scenarios here: R-CNT-01 (Markdown only,
no `draft` field; S2.4, S2.7), R-CNT-04 and R-CNT-10 (drafts as a location, a single root; S2.7),
R-CNT-08 (no `org` in a redacted entry's document; S2.5, S2.8), R-CNT-02 (the new routes; S4.1,
S4.5, S4.9, S4.12) and R-NFR-06 (both Worker configurations; S4.2, S4.3b).

At each milestone's close the owner appends it to `trace.enforcedMilestones` (Owner actions,
ADR-0003).

## Design rules for M2–M7

1. **M0's and M1's rules still hold:** slices only add to owner-controlled files, one manifest per
   gate, gate logic in `gates/`, a self-test patch for every new or changed gate, no owner words,
   and a PR that changes golden snapshots adds no feature file (§6.3). M1's design rules 2 and 3 were
   about screenshot baselines and no longer apply (ADR-0129): a restyle ships with its scenarios.
2. **Gates land before or with what they guard** (§6.1). Each new or changed gate ships in a
   `gate-change` PR of its own, merged by the owner, with its self-test patch proven once with
   `node gates/run.mjs --only <gate>` ("How each slice is built"). G-SELF runs on that PR in CI.
   A `gate-change` PR can't carry code under `src/`, `scripts/` or `tests/`, so a gate that needs
   new code follows the slice that brings it, and that slice keeps the build interface the
   current gates call (`pnpm build` with `SITE_ENV` and `CONTENT_ROOT`) working.
   ADR-0115's one combined workflow change is ADR-0116; its exception is closed.
3. **Feature files ship with the slice that makes them pass,** never in a `spec-change` (G-BDD
   fails a scenario without steps). New feature files are new files on the slice's ordinary
   branch. The one slice that changes locked feature files (S2.7) runs in a session the owner
   starts with `CLAUDE_HARNESS_UNLOCK=1`; its PR is unlabelled and the owner reviews it (§2.4).
4. **`signer/` and `ops/ledger-repo/` lock on merge** (D-24). Their first slice creates them; later
   slices add files. A slice that must change a file already on `master` there runs in a session
   the owner starts with `CLAUDE_HARNESS_UNLOCK=1`, and its PR carries `gate-change`, whose scope
   covers both folders (§6.3). Their code and tests stay inside the folder, so such a PR needs
   nothing outside it.
5. **One protocol, two implementations.** The TypeScript libraries are written from §4.4 test
   first. The Python reference verifier and fixture generator are written by a subagent whose
   context holds the whitepaper and `tools/reference-verifier/` only, never the TypeScript code
   (R-CRY-18). Both produce fixtures independently; neither copies the other's output.
6. **Every new string is mock copy first.** A slice that adds a visible word adds its key to
   `src/content/_mock/site.yml`. The owner writes the same key in the real `site.yml` before the
   first publication; a production build fails while one is missing (R-CNT-10).
7. **No real content, accounts or credentials.** Pipeline, signer and ledger tests run against
   fixture stores, a TEST key and local bare repositories under a temporary folder. Agents run in
   the Owner account (ADR-0100) but never touch the store, the Signer account, the ledger
   repository or Cloudflare; only the owner does.
8. **`requirements.yml` cites the whitepaper version only when §3 changes** (owner, 2026-12-14).
   The file's header and `source:` line keep the version in which §3 last changed, so a whitepaper bump
   that leaves §3 alone doesn't touch the file. When §3 does change, a `gate-change` PR stacked
   on the `spec-change` regenerates `gates/selftest/G-TRACE--requirement-without-scenario.patch`,
   whose context includes the `source:` and `total:` lines, and proves it with
   `node gates/run.mjs --only G-TRACE`; the owner merges the two back to back. No single label
   covers both files (owner, 2026-12-14).

## Status

| Slice | Branch | Gates | Status |
|---|---|---|---|
| S2.0 M2–M7 plan | `docs/plan-snapshot-ledger` | none | done (PR #49) |
| S2.0a Agents in the Owner account (`spec-change`, ADR-0100) | `spec-change/drop-engineering-account` | none | done (PR #87) |
| S2.0b Claude Code read denial for the store, `~/.ssh/` and the exchange folder; the two tiers (the strict-imports-no-light check in G-LINT); `CLAUDE.md` and `testing.md` (`gate-change`, ADR-0101) | `gate-change/read-deny-and-light-tier` | G-LINT, G-SELF | done (PR #88) |
| S2.1 G-BOUNDARY, the `snapshot` mutation area, the TEST-key allowlist (`gate-change`) | `gate-change/g-boundary` | G-BOUNDARY (new), G-MUT, G-SECRETS, G-SELF | done (PR #90, ADR-0103) |
| Validation by impact: quick without G-MUT, CI's plan job (`gate-change`, ADR-0116) | `gate-change/validation-by-impact` | G-MUT, G-REPRO, G-BDD, G-VIS, G-A11Y, G-RATCHET, G-SELF | done (PR #112) |
| Mutation testing on the protocol core and two privacy files, nightly only (`gate-change`, ADR-0126) | `gate-change/mutation-scope` | G-MUT, G-RATCHET, G-SELF | done (PR #135, ADR-0126) |
| One shared browser cache in CI, and a warning when the saved mutation results are missing (`gate-change`, ADR-0132) | `gate-change/shared-browser-cache` | none (workflows only) | done (PR #144, ADR-0132) |
| Checks earn their place, and the M4 build order (`gate-change`, ADR-0133) | `gate-change/lean-m4` | none (guidance only) | done (ADR-0133) |
| S2.2 G-COPY (`gate-change`) | none | none | dropped (ADR-0104) |
| S2.3 Copy-coverage scenarios | none | none | dropped (ADR-0104) |
| S2.4 Markdown only | `m2/s2.4-markdown-only` | G-UNIT, G-DEPS, G-VIS | done (PR #96) |
| S2.4a Linked images and videos | `m2/s2.4a-linked-images` | G-UNIT, G-BDD, G-VIS, G-HEADERS | done (PR #103, ADR-0112) |
| S2.4b Linked images in the mock build (`snapshot-update`, ADR-0112) | `m2/s2.4b-mock-images` | G-VIS, G-BDD | done (PR #113) |
| S2.5 Projection v1 | `m2/s2.5-projection` | G-UNIT, G-KAT, G-MUT | done (PR #97, ADR-0107) |
| S2.6 Publishable tree and preparation | `m2/s2.6-prepare` | G-UNIT, G-COV | done (PR #98, ADR-0108) |
| S2.7 Single root, drafts as a location (unlock) | `m2/s2.7-single-root` | G-BDD, G-MOCK, G-VIS | done (PR #99, ADR-0109) |
| S2.8 G-MOCK, G-REDACT and G-FIT on the single root (`gate-change`) | `gate-change/single-root-gates` | G-MOCK, G-REDACT, G-FIT, G-VIS, G-SELF | done (PR #100, ADR-0110) |
| S2.9 Private preview | `m2/s2.9-private-preview` | G-BDD, G-UNIT | done (PR #104, ADR-0113) |
| S2.10 Per-mode headers, telemetry off | `m2/s2.10-mode-headers` | G-BDD, G-HEADERS | done (PR #117) |
| S2.11 JCS and the field grammar | `m2/s2.11-jcs-grammar` | G-UNIT, G-KAT, G-MUT | done (PR #114) |
| S2.12 Signatures and the point predicate | `m2/s2.12-signatures` | G-KAT, G-MUT | done (PR #115) |
| S2.13 Tree, proofs and manifest | `m2/s2.13-tree` | G-UNIT, G-KAT, G-MUT | done (PR #116) |
| S2.14 Mining, genesis and records | `m2/s2.14-mining` | G-UNIT, G-KAT, G-MUT | done (PR #118) |
| S2.15 Verification | `m2/s2.15-verify` | G-UNIT, G-MUT | done (PR #119) |
| S2.16 TEST key and TypeScript fixtures | `m2/s2.16-fixtures` | G-KAT, G-SECRETS | done (PR #120) |
| S2.19 M2 QA run | `m2/s2.19-qa` | none | done (PR #123) |
| S2.20 Protocol scenarios (QA F1) | `m2/s2.20-protocol-scenarios` | G-BDD, G-TRACE | done (PR #124) |
| S2.21 Repeated link definitions (QA F2) | `m2/s2.21-repeated-definitions` | G-UNIT, G-MUT | done (PR #125, ADR-0120) |
| S2.22 Publication boundary scenarios (QA F3) | `m2/s2.22-boundary-scenarios` | G-BDD | done (PR #126) |
| S2.23 `domutils` advisories | `m2/s2.23-domutils-advisory` | G-DEPS | done (PR #128, ADR-0122) |
| S4.1 Fixture chain and published documents | `m4/s4.1-fixture-chain` | G-BDD, G-REPRO, G-HTML | done (PR #147, ADR-0135) |
| S4.2 Production Worker configuration | in S4.1's PR | G-HEADERS | done (PR #147, ADR-0135) |
| S4.3a G-CHAIN with the TypeScript verifier (`gate-change`) | in S4.3b's PR | G-CHAIN (new), G-SELF | done (PR #149, ADR-0136) |
| S4.3b G-HEADERS, G-MOCK, G-REPRO (`gate-change`) | `gate-change/verifiable-site-gates` | G-HEADERS, G-MOCK, G-REPRO, G-SELF | done (PR #149, ADR-0136) |
| S4.4 Fingerprint | in S4.5's PR | G-GOLD, G-UNIT, G-MUT | done (PR #151, ADR-0139) |
| S4.5 `/chain/` and `/key/` | `m4/s4.5-chain-pages` | G-BDD, G-LH, G-A11Y | done (PR #151, ADR-0139) |
| S4.6 Post verification section | `m4/s4.6-verification-section` | G-BDD, G-UNIT | done (PR #153, ADR-0140) |
| S4.7 Verification-section scenarios | in S4.6's PR | G-BDD | done (PR #153, ADR-0140) |
| S4.8 OG images | `m4/s4.8-og-images` | G-BDD, G-DEPS, G-REDACT | done (PR #146, ADR-0134) |
| S4.9 `/verify/`: document mode, no-JS procedure | `m4/s4.9-verify` | G-BDD, G-JS, G-NOJS, G-A11Y | done (PR #152, ADR-0137) |
| S4.10 `/verify/`: website and checkpoint modes | in S4.9's PR | G-BDD, G-JS | done (PR #152, ADR-0137) |
| S4.11 M4 QA run | `m4/s4.11-qa` | none | done (PR #156) |
| S4.12 A missing document shows the not-found page (QA F1) | `m4/s4.12-missing-document` | G-BDD, G-HEADERS | done (PR #157, ADR-0141) |
| S4.13 Pages from the published documents (QA F2) | `m4/s4.13-pages-from-documents` | G-BDD, G-UNIT, G-REDACT | done (PR #158, ADR-0142) |
| S4.14 A link to `/verify/`, and its refinements (QA P1 to P4) | `m4/s4.14-verify-polish` | G-BDD, G-UNIT, G-JS, G-A11Y | todo |
| S4.15 A redacted name with formatting inside it stops the build (recheck F3) | `m4/s4.15-redacted-name-markup` | G-BDD, G-UNIT, G-MUT | done (PR #168, ADR-0149) |
| S4.16 G-REDACT finds such a name (recheck F3, `gate-change`) | `gate-change/redact-markup` | G-REDACT, G-SELF | done (PR #169, ADR-0150) |
| S5.1 Resolve, prepare and the no-op | `m5/s5.1-resolve-prepare` | G-BDD, G-UNIT | done (PR #159, ADR-0144) |
| S5.2 Rehearsal and the TEST signer | `m5/s5.2-rehearse` | G-BDD, G-UNIT | done (PR #163, ADR-0145) |
| S5.3 Assembly | `m5/s5.3-assemble` | G-BDD, G-UNIT | done (PR #164, ADR-0147) |
| S5.4 The `publish` profile (`gate-change`) | `gate-change/publish-profile` | the `publish` profile, G-SELF | done (this PR, ADR-0152) |
| S5.5 Accept, deploy and live check | `m5/s5.5-accept-deploy` | G-BDD, G-UNIT | todo |
| S5.6 Failure classes, voiding and resume | `m5/s5.6-failure-classes` | G-BDD | todo |
| S5.7 Adoption and clean extracts | `m5/s5.7-adopt` | G-BDD, G-UNIT | done (this PR, ADR-0154) |
| S5.7a Private-preview warnings for text the page doesn't show | `m5/s5.7a-preview-warnings` | G-BDD, G-UNIT | done (PR #160, ADR-0121) |
| S5.8 Publishing runbooks | `m5/s5.8-ops-docs` | none | todo |
| S5.9 `signer/` and `ops/ledger-repo/` under the gauntlet (`gate-change`) | `gate-change/signer-and-verifier-gates` | G-UNIT, G-COV, G-MUT, G-DEPS, G-SELF | done (this PR, ADR-0151) |
| S5.10 Signer: reading and showing the candidate | `m5/s5.10-signer` | G-UNIT, G-BDD | done (this PR, ADR-0153) |
| S5.11 Signer: authorization and durable history | `m5/s5.10-signer` | G-UNIT, G-MUT, G-BDD | done (this PR, ADR-0153) |
| S5.12 Signer: fail-closed recovery | `m5/s5.10-signer` | G-UNIT, G-MUT, G-BDD | done (this PR, ADR-0153) |
| S5.12a Python reference verifier (was S2.17) | `m5/s5.12a-reference-verifier` | local `pytest` (CI from S5.12c) | done (PR #161, ADR-0146) |
| S5.12b Python fixtures and cross-checks (was S2.18) | `m5/s5.12b-cross-fixtures` | G-KAT | done (PR #165) |
| S5.12c The reference verifier in G-KAT and G-CHAIN (`gate-change`; was part of S4.3a) | in S5.9's PR | G-KAT, G-CHAIN, G-SELF | done (this PR, ADR-0151) |
| S5.13 Signer install and genesis rehearsal | `m5/s5.13-signer-install` | none (owner dry run) | todo |
| S5.14 Ledger repository: verification and append-only | `m5/s5.14-ledger-template` | G-BDD, G-UNIT | todo |
| S5.15 Ledger repository: eligibility and timestamps | `m5/s5.15-ledger-timestamps` | G-BDD, G-UNIT | todo |
| S5.16 Timestamp statuses and code links on `/chain/` | `m5/s5.16-chain-statuses` | G-BDD | todo |
| S5.17 The daily public check (`gate-change`) | `gate-change/daily-check` | G-HEADERS, G-SELF | todo |
| S5.18 M5 QA run | `m5/s5.18-qa` | none | todo |
| S7.1 Content (owner) | none | none | todo |
| S7.2 Hosting cutover | `m7/s7.2-hosting-cutover` | G-HEADERS | todo |
| S7.3 Genesis, pin, adoption, block 1 (owner) | the owner's pin PR | the publication gate | todo |
| S7.4 Domain and launch checklist | `m7/s7.4-launch` | G-BDD, G-LINK | todo |
| S7.5 M7 QA run | `m7/s7.5-qa` | none | todo |

Slices have no size limit: P7 and its 400-line target were removed (owner, 2026-12-14,
whitepaper 0.14.0, ADR-0102).

**Before S2.1** (owner, done): the owner moved `src/content/site.yml` out of the repository
(D-22), so G-BOUNDARY was green on `master` (`23906bf`, 2026-12-12). E3 passed on 2026-12-12. The
owner then withdrew the Engineering account (2026-12-13, ADR-0100): agents run in the Owner
account behind Claude Code's read denial, and S2.0a and S2.0b landed before S2.1 (PRs #87, #88).
The Signer account, the `vpw` group and the exchange folder stay. Deleting the `engineer` macOS
account is the owner's step; this plan holds no record that it was done.

**Owner trials.** Three slices wait on a trial only the owner can run. The kits, with their steps,
expected observations and results templates, are in `docs/ops/experiments/` (its README says how
results are recorded). A slice that needs a result reads it there.

| Trial | Kit | Status | Needed by |
|---|---|---|---|
| E3: account isolation, Signer login, network-deny sandbox, private preview (D-13) | `docs/ops/experiments/e3-accounts/` | passed 2026-12-12 (`results.md`); its Engineering part is history (ADR-0100), and its Signer probe is the isolation check | S5.13; after each macOS upgrade |
| E4: OpenTimestamps in a disposable public repository (R-CRY-14) | `docs/ops/experiments/e4-timestamps/` | todo | S5.15 |
| E2: hosting on disposable Cloudflare Workers (§4.6.5) | `docs/ops/experiments/e2-hosting/` | todo | S7.2 |

The agent-run experiments behind this plan (E1, E5, E7, E8, E9) are finished. Their results are in
the whitepaper and the ADRs. E9's prototype of G-COPY, dropped before it was built (ADR-0104),
is kept as a record in `docs/ops/experiments/e9-copy-coverage.md`.

## Exit criteria (§8) and where they are met

Every milestone also needs: all its features pass, the gauntlet is green, and the verifier's
report is in `docs/qa/M<n>.md`.

| Milestone | Exit criterion | Met by |
|---|---|---|
| M2 | Claude Code's settings deny agents reading the store, `~/.ssh/` and the exchange folder | S2.0b. **Met:** owner check 2026-12-14, all six deny rules listed in `/permissions` |
| M2 | G-BOUNDARY is red on its patch and green on `master` | S2.1. **Met:** in PR #90, G-SELF caught its patch and G-BOUNDARY passed |
| M2 | A production build of the sample site never opens `drafts/`, and fails on an unknown path and on a `draft` key | S2.6 (unit, file-access probe), S2.7 (scenarios) |
| M2 | `private` renders a marked draft only behind its token | S2.9 (the token is the base path, ADR-0113) |
| M2 | A redacted entry's document has no `org` | S2.5, S2.8 |
| M2 | Known-answer tests pass on the TypeScript side (the reference verifier's are M5's, ADR-0099) | S2.11 to S2.16 |
| M2 | Mutation score of the protocol libraries ≥ 90 | S2.5, S2.11 to S2.15 (G-MUT, `snapshot` and `chain`) |
| M3 | G-BENCH passes, and the home, about and 404 pages meet their R-NFR-02 budgets | S3.10. **Met:** 0.409 ms median (limit 8); 2.35, 3.35 and 3.16 kB (limits 12, 14 and 10), run 51766062037 |
| M3 | The strict-tier code meets every strict rule, with G-MUT at its limit for `ec` | S3.1, S3.2, S3.8, S3.9. **Met:** `ec` 100 (limit 90), nightly run 51769087964 |
| M3 | The light-tier code is accepted by its smoke scenarios and preview evidence, and meets G-LH, G-JS and G-A11Y | S3.3 to S3.9. **Met:** run 51766062037, `docs/preview/m3/` and `docs/qa/M3.md`. G-LH left out `/about/`, which was measured by hand ("M3 QA result"); the gate covers it since PR 9 (ADR-0131) |
| M4 | `curl -s <preview>/posts/<slug>.md \| sha256sum` equals the hash the post page shows | S4.7 (scenario), S4.11 (on the preview). **Met:** all 9 posts, `docs/qa/M4.md` |
| M4 | The hash of each `/chain/<h>.json` header starts with `0000` | S4.1, S4.5. **Met:** blocks 0 and 1, `docs/qa/M4.md` |
| M4 | G-CHAIN is green, and red on its patches | S4.3a. **Met:** run 52728645866 and nightly run 52735036264 |
| M4 | `/verify/` accepts a document and the whole site, and rejects a one-byte change, a re-mined header and a forged record, within its JS budget; with JS off it shows the command-line procedure | S4.9, S4.10. **Met:** in three engines, 19.18 kB (limit 35), `docs/qa/M4.md` |
| M5 | Both implementations' fixtures are byte-identical; each accepts the other's and rejects every adversarial case (moved from M2, ADR-0099) | S2.16, S5.12a to S5.12c |
| M5 | Every failure class in §4.6.3 has a passing scenario: retry, void before acceptance, refusal after acceptance, fixing forward | S5.6 |
| M5 | A no-op publishes nothing; a resume is byte-identical; code changes only through adoption; assembly can't differ from the rehearsal unnoticed | S5.1, S5.6, S5.7, S5.3 |
| M5 | The Owner account can't read the seed or the history; the login window is required; S1–S5 and crash cases hold; recovery is fail-closed; a genesis rehearsal verifies with the reference verifier | S5.11, S5.12, S5.13 (owner dry run) |
| M5 | A scratch ledger repository stamps on push; "anchored" needs 2 or more agreeing sources; the daily check is red on a tip mismatch or an ineligible `code` | S5.15 (owner's scratch repository), S5.17 |
| M7 | The publication gate is green on real content; the hosting trial (E2) passed before the cutover | S7.2, S7.3 |
| M7 | Genesis, pin, adoption and block 1 are done, and block 1 verifies | S7.3 |
| M7 | The reference verifier, run from a clean environment that never had the TypeScript code, passes against production | S7.5 |
| M7 | The first proof is anchored; the launch checklist is done | S7.4 (owner) |

## Decisions (whitepaper §9)

The owner decided these on 2026-12-07 and 2026-12-08; the whitepaper states them. This table
records their effect on the plan.

| # | Decision | Effect on this plan |
|---|---|---|
| D-13 | Three macOS accounts (ADR-0068), reaffirmed 2026-12-12 (ADR-0099); changed 2026-12-13 to Owner and Signer only (ADR-0100) | Agents run in the Owner account behind S2.0b's read denial; S5.13's install is the owner's, after the Signer-side isolation check |
| D-14 | Eligibility by location: the publishable tree plus `drafts/`; no `draft` field (ADR-0072) | S2.6, S2.7 |
| D-15 | Explicit adoption through `release.json` (ADR-0070) | S5.7 |
| D-16 | Authorized, accepted and deployed are separate; void only before acceptance; canonicity by first acceptance; fail-closed recovery (ADR-0069) | S5.3, S5.6, S5.11, S5.12 |
| D-17 | G-COPY with an owner-approved structural allowlist (ADR-0075); changed 2026-12-14: G-COPY dropped, the rule stays (ADR-0104) | S2.2 and S2.3 dropped |
| D-18 | A software seed now; a hardware key later without a protocol change | S5.11 keeps the signing call behind one function |
| D-19 | Seed offline from the Signer account; content and journal to 2 encrypted destinations | S5.8 and S5.13 document it; the tool is the owner's, before S7.3 |
| D-20 | Block fields only under `/chain*` | S4.5, S4.6; S1.3a's "block columns" are dropped |
| D-21 | A Software Heritage save on each publication | S5.5 (after the live check) |
| D-22 | `site.yml`'s history is kept; the owner moves it out | Before S2.1 |
| D-23 | Markdown only (ADR-0076) | S2.4 |
| D-24 | `signer/`, `ops/ledger-repo/` and `chain.pin.json` are owner-controlled | Design rule 4; S7.3's pin PR is the owner's |
| D-25 | Mine, then sign once (ADR-0078) | S2.12, S2.14 |
| D-26 | Genesis is an identity-only exception; nothing deploys below height 1 | S2.14, S5.5 |
| D-27 | The normative point predicate; adversarial vectors kept for both implementations | S2.12, S5.12b |
| D-28 | Edge whitespace is rejected, not trimmed (ADR-0079) | S2.5 |
| D-29 | The publication gate's operational parameters (below) | S5.4 |
| D-30 | Images and videos are linked from allowlisted hosts; the layout sets their size; videos link out (ADR-0105). The owner's hosts are listed in `site.yml`, not in code (ADR-0106) | S2.4a |

### Operational parameters (whitepaper D-29)

These settings of the publication gate (the `publish` profile, whitepaper §6.1) are operational, not part of
protocol v1. A later owner decision may change them without a minor version of the whitepaper.

| Parameter | Value | Decided |
|---|---|---|
| Runtime budget of the rehearsal stage, on the owner's Mac | 5 minutes | owner, 2026-12-08 |
| G-LH in the `publish` profile | home and one changed post, 3 runs each, judged on the median | owner, 2026-12-08 |
| G-A11Y in the `publish` profile | the changed pages, and every list page, home and 404; every page when in doubt (Q12, ADR-0152) | owner, 2027-01-01 |

## Open questions for the owner

**Decided 2026-12-08:** the owner accepted the defaults of Q8 to Q10; Q9's is narrowed to the
expected changes only. Each still gets its ADR in the named slice, except Q9: G-VIS's removal closed it on 2026-12-25
(ADR-0129). Q11 was closed on 2026-12-14 (ADR-0104). Q12 was decided on 2027-01-01
(ADR-0152).

| # | Question | Decision | Slice |
|---|---|---|---|
| Q8 | §6.1 sets no mutation score for `signer/`, and G-UNIT, G-COV and G-MUT don't reach `signer/` or `ops/ledger-repo/`. | **Accepted:** S5.9 brings both folders into G-UNIT and G-COV, and `signer/` into G-MUT at 90, like `chain` | S5.9 |
| Q9 | "Adding a mock post changes no baseline outside `/chain*`" (§8 M4): the pages that list posts (`/`, `/posts/`) show the new post by design. | **Closed as moot** (owner, 2026-12-25, ADR-0129): the criterion left §8 with G-VIS, so there is nothing to except | none |
| Q10 | S2.7 changes three locked feature files with the code that makes them pass, and may exceed 400 lines. Splitting it means two unlocked sessions. | **Accepted:** a P7 exception, as with Q7, stated under "Decisions you're locking in". Moot since P7's removal (ADR-0102) | S2.7 |
| Q11 | Two pieces of punctuation are written by code, not by `site.yml`: the `", "` between role and org (`src/lib/page/meta.ts`) and the ellipsis on shortened titles (`src/lib/page/title.ts`). G-COPY scans words, so it doesn't require moving them (E9). | **Closed** (owner, 2026-12-14, ADR-0104): they stay in code; G-COPY is dropped | none |
| Q12 | G-A11Y dominates the rehearsal and grows with the site: about 0.4 s per page, so about 6 to 7 minutes at 200 posts, past the 5-minute budget (E5). Not needed at launch. | **Decided** (owner, 2027-01-01, ADR-0152): in the `publish` profile, G-A11Y runs on the changed pages plus every list page, home and 404, since engineering CI already covers the templates. The budget stays | S5.4 |

## Slices

### S2.0 M2–M7 plan

- **Adds:** this section; M1's status.
- **Exit criteria:** every M2, M4 and M5 R-ID and every §8 exit criterion maps to a slice; every
  slice names its branch, R-IDs, gates, feature files and exit criteria.

### S2.1 G-BOUNDARY, the `snapshot` mutation area, the TEST-key allowlist (`gate-change`)

- **R-IDs:** R-PUB-05. **Gates:** G-BOUNDARY (new), G-MUT, G-SECRETS, G-SELF.
- **Adds:** G-BOUNDARY (§6.1, ADR-0074) over the tree being merged; G-HUMAN's manifest, script,
  tests and patch removed. G-MUT's `snapshot` area at 90 in `thresholds.json`. A gitleaks
  allowlist entry for the one TEST-key file under `tests/fixtures/chain/`. Patch
  `G-BOUNDARY--unmarked-post.patch` (§6.4).
- **Needs:** `src/content/site.yml` gone from `master` (Before S2.1).
- **Exit criteria:** one red `--only` run with the patch; green on `master`; G-SELF catches every
  patch in CI.

### S2.2 and S2.3 (dropped)

G-COPY and its copy-coverage scenarios were dropped before they were built, with R-CNT-12 (owner,
2026-12-14, whitepaper 0.15.0, ADR-0104). The rule that every visible word comes from a committed
document stays in whitepaper §2.3, without a gate.

### S2.4 Markdown only

- **R-IDs:** R-CNT-01. **Gates:** G-UNIT, G-DEPS, G-VIS.
- **Adds:** `@astrojs/mdx` removed (D-23); collections load `.md` only; the two mock `.mdx` files
  become `.md`. Red commit: a unit test that the loaders accept `.md` only.
- **Exit criteria:** no baseline changes; G-DEPS passes without the package.

### S2.4a Linked images and videos

- **R-IDs:** R-NFR-01, R-NFR-06 (§4.8). **Gates:** G-UNIT, G-BDD, G-VIS, G-HEADERS.
- **Adds:** the host allowlist in `src/lib/` (strict, test first): `i.ytimg.com` in code plus
  `image_hosts` from `site.yml` (ADR-0106), validated by the site schema as bare lowercase
  hostnames; the mock `site.yml` lists a reserved example host. A build fails, naming file and
  line, on an image whose address isn't `https:` or whose host isn't listed; mock builds also
  accept a same-origin placeholder, production builds don't. The build writes the CSP's `img-src`
  into `dist/_headers`, exactly `'self'`, `data:`, `i.ytimg.com` and the listed hosts, checked by
  a unit test against the two lists. Images render lazily
  with `referrerpolicy="no-referrer"` in a fixed 16:9 box with a still `--rule` placeholder and
  `object-fit: contain` (light tier). A mock post shows the placeholder image and a linked
  thumbnail.
- **Feature:** one scenario: an image's box keeps its size when the image loads.
- **Needs:** nothing from the owner: the real host goes in the owner's `site.yml`, never in the
  repository (ADR-0106).
- **Split (ADR-0112):** the mock post stays under `tests/fixtures/linked-images/`, and the
  scenario builds it in a clean copy, so no baseline changes (design rule 1).

### S2.4b Linked images in the mock build

- **R-IDs:** R-NFR-01. **Gates:** G-VIS, G-BDD. **Label:** `snapshot-update`.
- **Adds:** the mock post from `tests/fixtures/linked-images/` moves into
  `src/content/_mock/posts/`; the linked-images scenario's steps read the served mock build
  instead of building a copy (the feature file is unchanged). New baselines for the post's page;
  updated baselines for the posts list, and the home page if the post is among its five newest,
  each with a one-line reason (ADR-0112).

### S2.5 Projection v1

- **R-IDs:** R-CRY-01, R-PUB-05, R-CNT-08. **Gates:** G-UNIT, G-KAT, G-MUT, G-COV.
- **Adds:** `src/lib/snapshot/project.ts` (§4.4.5): published documents byte for byte, defaults
  filled, no `org` in a redacted entry, edge whitespace rejected (D-28). Property tests over CRLF,
  BOM, NFD, controls and U+2028, and idempotence; the §4.4.11 projection examples as known
  answers. Patch `G-UNIT--trim-edge-whitespace.patch` (§6.4). Not yet wired into the build.
- **Exit criteria:** `snapshot` mutation score ≥ 90; one red `--only` run with the patch.

### S2.6 Publishable tree and preparation

- **R-IDs:** R-PUB-05, R-PUB-04, R-CNT-10. **Gates:** G-UNIT, G-COV.
- **Adds:** the preparation step (§4.6.1) that fills the single content root for each mode:
  `production` reads the allowlist only, never opens `drafts/`, and fails on an unknown path, a
  `draft` key, a mock item or an id in both; `private` adds `drafts/`, falls back to mock per
  missing type and writes `preview.json`; `preview` reads `src/content/_mock/` only. Unit tests
  over fixture roots, with a file-access probe for `drafts/`.

### S2.7 Single root, drafts as a location (unlock)

- **Session:** the owner starts it with `CLAUDE_HARNESS_UNLOCK=1`. Unlabelled PR, owner review.
- **R-IDs:** R-PUB-05, R-CNT-01, R-CNT-04, R-CNT-10. **Gates:** G-BDD, G-UNIT, G-MOCK, G-VIS.
- **Adds:** every build runs preparation, then projection, then Astro, from one root; the
  loader's fallback moves into preparation; the `draft` field and its filter are removed, and a
  `draft` key fails the build; the mock draft moves to `src/content/_mock/drafts/posts/`; the
  sample site follows. `pnpm build` keeps reading `SITE_ENV` and `CONTENT_ROOT`.
- **Changes:** `features/content/drafts.feature` (drafts are a location; production never opens
  `drafts/`; an unknown path or a `draft` key fails), `mock-content.feature` (one root; preview
  reads mock only; production fails on mock) and `collections.feature` (one root, `.md` only).
- **Exit criteria:** every M1 scenario still passes; no baseline changes.

### S2.8 G-MOCK, G-REDACT and G-FIT on the single root (`gate-change`)

- **R-IDs:** R-CNT-10, R-CNT-08, R-PUB-05. **Gates:** G-MOCK, G-REDACT, G-FIT, G-VIS, G-SELF.
- **Adds:** G-MOCK builds the sample site through preparation; G-VIS's and G-FIT's mock build is
  a plain `preview` build; G-REDACT reads names from the mock and sample trees and checks every
  build the gauntlet makes. Their patches updated where the single root moved their target.
- **Exit criteria:** each red on its patch, green on `master`. Merges straight after S2.7.

### S2.9 Private preview

- **R-IDs:** R-PUB-04. **Gates:** G-BDD, G-UNIT.
- **Adds:** `private` mode, built only with network access denied and served by
  `pnpm preview:private <store>` on `127.0.0.1` only, under an unguessable base path read from
  `<store>/private-preview`, never from the command line or the environment, with a host check
  (ADR-0113); drafts marked from `site.yml`; a build outside `private` refuses `preview.json`. The
  clean extract of the adopted code, which runs the same command, is S5.7's.
- **Feature:** `features/publication/private-preview.feature`: a marked draft renders only under
  the base path; another path or host answers 404 with an empty body, and nothing the preview
  prints shows the base path; its document equals the one production would publish; a private
  build that could reach the network fails.

### S2.10 Per-mode headers, telemetry off

- **R-IDs:** R-CNT-10, R-NFR-05, R-NFR-07. **Gates:** G-BDD, G-HEADERS.
- **Adds:** `preview` builds send `X-Robots-Tag: noindex`, production builds don't;
  `ASTRO_TELEMETRY_DISABLED=1` in every build.
- **Feature:** `features/site/engineering-preview.feature`: a preview tells crawlers not to index
  it; a production build of the sample site doesn't.

### S2.11 JCS and the field grammar

- **R-IDs:** R-CRY-06. **Gates:** G-UNIT, G-KAT, G-MUT.
- **Adds:** `src/lib/chain/jcs.ts` and strict parsing of the §4.4.1 profile (ADR-0078): bytes
  equal `JCS(parsed)`, integers in range. RFC 8785 test data in `tests/kat/`. Adversarial cases:
  uppercase hex, a boolean height, floats, duplicate keys.

### S2.12 Signatures and the point predicate

- **R-IDs:** R-CRY-06. **Gates:** G-KAT, G-MUT.
- **Adds:** signing and verifying `"vpw-block-v1\n" ‖ H` with `@noble/curves`, with the point
  predicate on the key and R and S < ℓ (D-27), library functions only. Wycheproof and the
  small-order, mixed-order, non-canonical and torsion cases. Patches
  `G-KAT--no-point-predicate-on-r.patch` and `G-KAT--zip215-verification.patch` (§6.4).
- **Exit criteria:** one red `--only` run per patch.

### S2.13 Tree, proofs and manifest

- **R-IDs:** R-CRY-01, R-CRY-02. **Gates:** G-UNIT, G-KAT, G-MUT.
- **Adds:** `src/lib/snapshot/{merkle,manifest}.ts` (§4.4.3): leaves bound to paths, RFC 6962
  roots and inclusion proofs, the manifest. RFC 6962 vectors; a property test of proofs for every
  n up to 64; the §4.4.11 examples.

### S2.14 Mining, genesis and records

- **R-IDs:** R-CRY-04, R-CRY-05. **Gates:** G-UNIT, G-KAT, G-MUT.
- **Adds:** `src/lib/chain/{mine,record}.ts` (§4.4.2, §4.4.6): headers, mining from nonce 0 to 16
  bits with `pow.ts`, genesis as identity only, records `JCS({header, sig})`. The §4.4.11 block
  examples as known answers.

### S2.15 Verification

- **R-IDs:** R-CRY-06. **Gates:** G-UNIT, G-MUT.
- **Adds:** `src/lib/chain/verify.ts`, the §4.4.7 algorithms for chain, website and document.
  Adversarial cases: flipped bits, a re-mined header with an old signature, a wrong `prev`,
  truncation, a replaced genesis, time going backwards, two records at one height.

### S2.16 TEST key and TypeScript fixtures

- **R-IDs:** R-CRY-18. **Gates:** G-KAT, G-SECRETS.
- **Adds:** the labelled TEST key in `tests/fixtures/chain/`; a generator writing the protocol
  fixtures (trees and proofs over given document sets, a genesis and blocks from the TEST seed,
  manifests); G-KAT checks they regenerate byte for byte.

### S2.19 M2 QA run

- **Gates:** none. The verifier runs §6.6 on the latest preview and writes `docs/qa/M2.md`.
  Failures become slices S2.20 onward.

### S4.1 Fixture chain and published documents

- **R-IDs:** R-CRY-03, R-CRY-09, R-CRY-17, R-CNT-02. **Gates:** G-BDD, G-REPRO, G-HTML.
- **Adds:** every `preview` build commits a TEST genesis and mines and signs block 1 with the TEST
  key, `code` set to the commit (§4.3), deterministically; `/posts/<slug>.md`, `/work/<slug>.md`,
  `/log/<id>.json`, `/site.json` (Markdown as `text/plain; charset=utf-8`), `/manifest.json`, and `/chain.json` and
  `/chain/<h>.json` (moved from S4.5: G-CHAIN and `/verify/` read them).
- **Feature:** `features/verification/raw-documents.feature` (§7 seed: the raw bytes hash to the
  manifest's entry) and `features/verification/manifest.feature` (the leaves rebuild the tip's
  root).

### S4.2 Production Worker configuration

- **R-IDs:** R-NFR-06. **Gates:** G-HEADERS.
- **Adds:** `wrangler.production.jsonc` for `rae-rs` (direct upload, preview URLs off, §4.6.5).
  `wrangler.jsonc` stays as it is until S7.2.

### S4.3a G-CHAIN with the TypeScript verifier (`gate-change`)

- **R-IDs:** R-CRY-06. **Gates:** G-CHAIN (new), G-SELF.
- **Adds:** G-CHAIN runs the TypeScript verifier over the built site. The reference verifier
  joins G-CHAIN and G-KAT in S5.12c (ADR-0099). Patch `G-CHAIN--block-1-byte-changed.patch`
  (§6.4). The re-mined header needs no patch of its own: the verifier's tests cover it (ADR-0133).
- **Exit criteria:** G-CHAIN green on `master` and red on its patch.

### S4.3b G-HEADERS, G-MOCK, G-REPRO (`gate-change`)

- **R-IDs:** R-NFR-06, R-NFR-08, R-CNT-10. **Gates:** G-HEADERS, G-MOCK, G-REPRO, G-SELF.
- **Adds:** G-HEADERS checks both Worker configurations; G-MOCK
  fails a production build that carries the TEST key; G-REPRO builds once without network on Linux,
  and stops pnpm relinking `node_modules/.bin` in its copies. A patch for each check; the
  relinking is no check, so a unit test covers it (ADR-0136).
- **Exit criteria:** each red on its patch. Lands before S4.5.

### S4.4 Fingerprint

- **R-IDs:** R-CRY-10. **Gates:** G-GOLD, G-UNIT, G-MUT.
- **Adds:** `src/lib/chain/fingerprint.ts` (§4.4.4), a 16×16 SVG with its label from `site.yml`;
  golden SVGs. Patch `G-GOLD--random-fingerprint.patch` (§6.4; G-GOLD and G-REPRO).

### S4.5 `/chain/` and `/key/`

- **R-IDs:** R-CRY-03, R-CRY-04, R-CRY-10, R-CNT-02. **Gates:** G-BDD, G-LH, G-A11Y.
- **Adds:** `/chain/` newest first (fingerprint, hash, time, code), genesis as identity with its
  message, the TEST-chain label; `/key/`.
- **Feature:** `features/verification/chain.feature` (§7 seed "Block fingerprint": each header
  hash starts with `0000`, and its fingerprint's first row is empty). Its scenarios also check that
  the TEST-chain label is visible: it is a trust signal (whitepaper §6.1).

### S4.6 Post verification section

- **R-IDs:** R-CNT-03, R-CRY-11 (scenarios in S4.7, same PR). **Gates:** G-BDD, G-UNIT.
- **Adds:** the section (§3.1): content hash, document link, root and proof in a closed
  `<details>`, "block h" linking to `/chain/#block-<h>` (ADR-0139), the command labelled from
  `site.yml`. Red commit: unit tests.
- **One PR with S4.7.** They were split only because changed screenshots couldn't share a PR with
  feature files (ADR-0129).

### S4.7 Verification-section scenarios

- **R-IDs:** R-CNT-03, R-CRY-09, R-CRY-11, R-CRY-02. **Gates:** G-BDD.
- **Feature:** `features/verification/post-section.feature`: the section's parts; the downloaded
  document hashes to the shown hash; its proof rebuilds the shown root.

### S4.8 OG images

- **R-IDs:** R-CNT-06, R-CNT-08. **Gates:** G-BDD, G-DEPS, G-REDACT, G-REPRO.
- **Adds:** a 1200×630 image per post, title only, no block data, its text also in PNG metadata
  so G-REDACT sees it; the tool chosen by ADR.
- **Feature:** `features/site/og-images.feature`.

### S4.9 `/verify/`: document mode, no-JS procedure

- **R-IDs:** R-CRY-12, R-CNT-09. **Gates:** G-BDD, G-JS, G-NOJS, G-A11Y.
- **Adds:** the verify island: a document is hashed and checked for inclusion, chain continuity
  and signatures, showing every step, with `@noble` and same-origin requests only; without JS,
  the command-line procedure, worded in `site.yml`.
- **Feature:** `features/verification/verify-document.feature`: accepts a document; rejects a
  one-byte change, a re-mined header and a forged record.

### S4.10 `/verify/`: website and checkpoint modes

- **R-IDs:** R-CRY-12, R-CRY-17. **Gates:** G-BDD, G-JS.
- **Feature:** `features/verification/verify-site.feature`: the whole site against
  `/manifest.json`, and a kept checkpoint.
- **Exit criteria:** `/verify/` within `js.verify`.

### S4.11 M4 QA run

- **Gates:** none. `docs/qa/M4.md`, including the `curl … | sha256sum` check on the preview.
- **Before it runs** (in PR 3 of the M4 build order; found by M2's QA): correct step 4 of
  `.claude/agents/verifier.md`. The leaf is `SHA-256(0x00 ‖ contentHash ‖ UTF-8(path))`, the root is
  the header's `root`, the file is `/chain/<h>.json`, and posts and a chain exist from M4, not M2.

### S4.12 A missing document shows the not-found page

- **R-IDs:** R-CNT-02. **Gates:** G-BDD, G-HEADERS. Found by M4's QA (F1).
- **Failing test first,** in a new feature file, because `not-found-status.feature` is locked: a browser that opens
  `/posts/no-such-post.md` gets status 404 and sees the not-found heading. Today the 404 is `text/plain`.
- **Keeps:** documents that exist are still served as `text/plain; charset=utf-8` (R-CRY-09).

### S4.13 Pages from the published documents

- **R-IDs:** R-CRY-01, and §4.3 ("Astro reads only the projection's output"). **Gates:** G-BDD, G-UNIT, G-REDACT.
  Found by M4's QA (F2); ADR-0109 left it to a later slice, and none had it.
- **Failing test first,** in a new feature file, because `post-section.feature` is locked: every post's heading is,
  character for character, the title in its document. It fails today on `decomposed-accents`.
- **Keeps:** the build's redaction checks, which need a redacted entry's `org`. Its document never holds it (ADR-0109).

### S4.14 A link to `/verify/`, and its refinements

- **R-IDs:** R-CNT-03, R-CRY-12. **Gates:** G-BDD, G-UNIT, G-JS, G-A11Y. From M4's QA (P1 to P4), chosen by the owner.
- **Adds:** a link to `/verify/` in each post's verification section; Enter in the height or hash field starts the check;
  a visible message when the script of `/verify/` can't load; a visible note when more than one file is dropped.
- **Copy:** every new text comes from `site.yml`. This slice writes mock text only; the owner writes the real text.

### S5.1 Resolve, prepare and the no-op

- **R-IDs:** R-PUB-01, R-PUB-05. **Gates:** G-BDD, G-UNIT.
- **Adds:** `scripts/publish/`: resolve (adopted version, ledger tip), prepare, the journal, and
  the no-op. Tests use a fictional store under `tests/fixtures/` and a local bare ledger.
- **Feature:** `features/publication/publish.feature` (§7 seed: nothing changed, nothing is
  published; a production build never opens `drafts/`).

### S5.2 Rehearsal and the TEST signer

- **R-IDs:** R-PUB-01. **Gates:** G-BDD, G-UNIT.
- **Adds:** the rehearsal build with a placeholder block at the next height; a TEST signer used
  only by tests; network denial for every step that reads the store.

### S5.3 Assembly

- **R-IDs:** R-PUB-01, R-PUB-03. **Gates:** G-BDD, G-UNIT.
- **Adds:** the rebuild with the real record, byte-identical to the rehearsal outside the block's
  slots; both verifiers with the pin; the tree hash recorded.
- **Feature:** `features/publication/assembly.feature`: a difference outside the slots stops the
  publication.

### S5.4 The `publish` profile (`gate-change`)

- **R-IDs:** R-PUB-01, R-CNT-08, R-CNT-10. **Gates:** the `publish` profile, G-SELF.
- **Adds:** the profile (§6.1), also run on the sample site in engineering CI; the canary; the
  D-29 parameters. A patch per check it adds. Settles Q12.
- **Exit criteria:** each patch red; the rehearsal of the sample site within budget.

### S5.5 Accept, deploy and live check

- **R-IDs:** R-PUB-01, R-PUB-03, R-CRY-07, R-CRY-05. **Gates:** G-BDD, G-UNIT.
- **Adds:** accept (refused unless the remote tip is `prev`), the deploy preconditions (tree hash,
  records equal the ledger's, height ≥ 1), the upload, the live check and the Software Heritage
  save. Tests use doubles for the host and the archive.

### S5.6 Failure classes, voiding and resume

- **R-IDs:** R-PUB-03. **Gates:** G-BDD.
- **Feature:** `features/publication/failure-classes.feature`: each §4.6.3 row; void before
  acceptance; refusal after it; fixing forward; a resume gives byte-identical output.

### S5.7 Adoption and clean extracts

- **R-IDs:** R-PUB-06, R-PUB-04. **Gates:** G-BDD, G-UNIT.
- **Adds:** `vpw adopt <sha>` (eligibility, clean extract into `workspace/<sha>/`, private preview,
  `release.json`); publishing reports newer eligible commits only; private previews run from the
  clean extract.
- **Feature:** `features/publication/adoption.feature`: code changes only through adoption.

### S5.7a Private-preview warnings for text the page doesn't show

- **R-IDs:** R-PUB-04. **Gates:** G-BDD, G-UNIT. Lands before S5.13 (ADR-0121).
- **Adds:** the private preview names the file and line of text that would be published but not
  shown: a footnote nothing refers to, words after a code block's language, a link with no text.
  It warns and never refuses. Protocol v1 and the documents don't change.

### S5.8 Publishing runbooks

- **Adds:** `docs/ops/accounts.md`, `editorial-store.md` and `publishing.md`, with backups (D-19).

### S5.9 `signer/` and `ops/ledger-repo/` under the gauntlet (`gate-change`)

- **Gates:** G-UNIT, G-COV, G-MUT, G-SELF.
- **Adds:** both folders in G-UNIT's and G-COV's scope, `signer/` in G-MUT at 90 (Q8). Lands before
  S5.10.

### S5.10 Signer: reading and showing the candidate

- **R-IDs:** R-PUB-02, R-CRY-19. **Gates:** G-UNIT, G-BDD.
- **Adds:** `signer/` (design rule 4): `vpw-sign` reads its own copy of the candidate, refusing
  symlinks and oversized files, and shows the summary and diff with invisible characters, escapes
  and bidi controls visible and any change of `code` prominent; the owner types the height.
- **Feature:** `features/publication/authorization.feature`.

### S5.11 Signer: authorization and durable history

- **R-IDs:** R-PUB-02, R-CRY-13, R-PUB-03. **Gates:** G-UNIT, G-MUT, G-BDD.
- **Adds:** mine, sign once, append to the history durably before any output; the history rules
  S1–S5 (§4.4.9); void with typed confirmation. Crash between append and output; a truncated line.

### S5.12 Signer: fail-closed recovery

- **R-IDs:** R-PUB-03. **Gates:** G-UNIT, G-MUT, G-BDD.
- **Adds:** recovery with and without a pending record, and with an attestation (§4.4.9).

### S5.12a Python reference verifier (was S2.17)

- **R-IDs:** R-CRY-18. **Gates:** local `pytest`; CI from S5.12c.
- **Adds:** `tools/reference-verifier/verify.py`: chain, website and document verification from
  the whitepaper alone (design rule 5), with `hashlib` and PyNaCl, hash-pinned (ADR-0082).
- **Exit criteria:** accepts the §4.4.11 examples and rejects every adversarial vector; the
  `pytest` run is in the PR.

### S5.12b Python fixtures and cross-checks (was S2.18)

- **R-IDs:** R-CRY-18. **Gates:** G-KAT, local `pytest`.
- **Adds:** the Python fixture generator (design rule 5); a G-KAT test that the TypeScript
  verifier accepts the Python fixtures and that both sets are byte-identical; the must-agree
  adversarial vectors judged alike.
- **Exit criteria:** byte-identical fixtures; each implementation verifies the other's.

### S5.12c The reference verifier in G-KAT and G-CHAIN (`gate-change`; was part of S4.3a)

- **R-IDs:** R-CRY-06, R-CRY-18. **Gates:** G-KAT, G-CHAIN, G-SELF.
- **Adds:** G-CHAIN runs both verifiers over the built site and requires them to agree; G-KAT
  runs `pytest` and the Python side of the cross-checks, with the pinned Python dependencies
  installed by the gate. A patch for each change, for example a byte changed in one Python
  fixture (G-KAT).
- **Exit criteria:** G-KAT and G-CHAIN green on `master` and red on their patches; merged before
  S5.13.

### S5.13 Signer install and genesis rehearsal

- **R-IDs:** R-CRY-05, R-CRY-13. **Gates:** none.
- **Adds:** `docs/ops/signer.md`: installing in the Signer account, the exchange folder, the seed
  backup.
- **Exit criteria** (the owner's dry run): the other accounts can't read the seed or history; the
  login window is required; a genesis rehearsal on a scratch chain verifies with `verify.py`.

### S5.14 Ledger repository: verification and append-only

- **R-IDs:** R-CRY-07, R-CRY-06. **Gates:** G-BDD, G-UNIT.
- **Adds:** `ops/ledger-repo/` (design rule 4): CI pinned by commit that runs both verifiers and
  rejects any change to an accepted record.
- **Feature:** `features/ledger/append-only.feature` (§7 seed).

### S5.15 Ledger repository: eligibility and timestamps

- **R-IDs:** R-CRY-14, R-CRY-19. **Gates:** G-BDD, G-UNIT.
- **Needs:** E4's result (tool and pinning), in `docs/ops/experiments/e4-timestamps/results.md`, and
  its synthetic proofs as fixtures.
- **Adds:** the eligibility re-check of `code`; stamping on push and upgrading; "anchored" only
  with 2 or more agreeing sources. Tests parse fixture proofs offline.
- **Exit criteria:** on the owner's scratch ledger repository, a push gets stamped.

### S5.16 Timestamp statuses and code links on `/chain/`

- **R-IDs:** R-CRY-14, R-CRY-19. **Gates:** G-BDD.
- **Adds:** `/chain/<h>.ots`, statuses as of the last publication, each block's `code` linked. No
  build, test or browser contacts a calendar.
- **Feature:** `features/verification/timestamps.feature`.

### S5.17 The daily public check (`gate-change`)

- **R-IDs:** R-NFR-06, R-CRY-06, R-CRY-19. **Gates:** G-HEADERS, G-SELF.
- **Adds:** `production.yml`, daily and on demand: headers, live verification, live tip against the
  ledger's tip, and the public rebuild compared with the live site (§4.6.5).
- **Exit criteria:** red on a tip mismatch and on an ineligible `code`, shown with fixtures.

### S5.18 M5 QA run

- **Gates:** none. `docs/qa/M5.md`.

### S7.1 Content (owner)

- The owner writes `site.yml` (every key mock `site.yml` has), the work entries, the log and the
  first posts in the store. Agents only report schema errors the owner shows them (§2.3).

### S7.2 Hosting cutover

- **R-IDs:** R-NFR-06. **Gates:** G-HEADERS.
- **Needs:** E2 passed (`docs/ops/experiments/e2-hosting/results.md`).
- **Adds:** `wrangler.jsonc` becomes `rae-rs-engineering`; `docs/ops/hosting.md` rewritten. The
  owner's dashboard steps are in the PR.

### S7.3 Genesis, pin, adoption, block 1 (owner)

- The owner runs the genesis ceremony, merges the pin PR, adopts that commit and publishes block 1
  with the publication gate green on real content. No agent slice.

### S7.4 Domain and launch checklist

- **Gates:** G-BDD, G-LINK.
- **Adds:** the domain in the one place Q4 set (D-2); the launch checklist in `docs/ops/`.
- **Exit criteria** (owner): Search Console, RSS validation, the social card, the first anchored
  proof.

### S7.5 M7 QA run

- **Gates:** none. The verifier runs §6.6 against production, and `verify.py` from a clean
  environment that holds only `tools/reference-verifier/`. `docs/qa/M7.md`.

### S4.15 A redacted name with formatting inside it stops the build

- **R-IDs:** R-CNT-08. **Gates:** G-BDD, G-UNIT, G-MUT. Found by M4's recheck (F3). Before S7.3.
- **Failing test first,** in a new feature file, because `redaction-elsewhere.feature` is locked: a post that names a
  redacted organisation with one word in bold stops the build, and the error names the file, never the name.
- **Adds:** the build searches the text a reader sees, as well as the source: bold, links, code and line breaks inside
  a name no longer hide it. The forms listed beside F3 in the report are in scope too where they look like the name:
  invisible characters, and ß written as SS.
- **Keeps:** every match the build finds today.

### S4.16 G-REDACT finds such a name (`gate-change`)

- **R-IDs:** R-CNT-08. **Gates:** G-REDACT, G-SELF. Found by M4's recheck (F3). Before S7.3.
- **Adds:** the same reading of each built page, and a self-test patch that publishes a name with one word in bold.
- **A separate PR,** because a `gate-change` PR may not change `src/` (§6.3).

## Coverage check

### Gates and patches

| Gate or patch | Slice |
|---|---|
| G-BOUNDARY, replacing G-HUMAN, and its §6.4 patch | S2.1 |
| G-MUT `snapshot` at 90 | S2.1 |
| G-UNIT: trim edge whitespace (§6.4) | S2.5 |
| G-KAT: no point predicate on R; ZIP-215 (§6.4) | S2.12 |
| G-KAT and G-CHAIN running the reference verifier | S5.12c |
| G-MOCK, G-REDACT, G-FIT on the single root | S2.8 |
| G-CHAIN and its patches | S4.3a |
| G-HEADERS both configurations, G-MOCK TEST key, G-REPRO without network | S4.3b |
| G-GOLD, G-REPRO: `Math.random()` in fingerprint rendering (§6.4) | S4.4 |
| The `publish` profile | S5.4 |
| `signer/` and `ops/ledger-repo/` in G-UNIT, G-COV, G-MUT | S5.9 |
| The daily public check | S5.17 |
| The tiers: light-tier folders and the strict-imports-no-light check (§6.1) | S2.0b (ADR-0101) |
| G-JS hero island; G-BDD reduced motion; G-BENCH (§6.4) | M3 |

This replaces M0's "After M0" table, whose placements predate the snapshot ledger.

### Earlier slice references

Slices planned before whitepaper 0.10.0 are replaced as follows: S1.3a's "block columns" and
M1 Q3's "S2.8 adds height, fingerprint and hash" are dropped (block fields only under `/chain*`,
D-20); S1.4b's OG image is S4.8; M1 Q4's one-line address change is S7.4; G-MOCK's
`mock.enforceOnRepo` (S7.2) was removed (ADR-0077); G-CHAIN's patches are in S4.3a, and there is
no production ledger in this repository.

Old slice numbers in the M1 and M0 plans below mean something else today. Their S2.8 (block
columns, height, fingerprint and hash) is the dropped work above; today's S2.8 changed content
gates. Their S2.10 (OG images) is S4.8. Their S2.3 (the fixtures ledger G-MOCK looks for) is S4.1's
fixture chain, with G-MOCK's check in S4.3b. A block is a snapshot of the whole site, not of one
post, so the home page keeps the latest 5 posts (§3.1), block fields stay under `/chain*` (S4.4,
S4.5), and a post shows its hash and proof in its verification section (S4.6, S4.7).

## Spec conflicts

Open: none.

Resolved:

- **The block link's address** (ADR-0139, confirmed by M4's QA; resolved by whitepaper 0.21.4). R-CNT-03 said
  `/chain/#h`; the site uses `/chain/#block-<h>`, because G-HTML rejects an `id` that starts with a digit.
  The text now says what the site does.
- **`client:load`** (found in M3's PR 9; resolved by whitepaper 0.21.2, ADR-0127). §4.5 said `/verify/` and
  `/search/` load with a directive that G-DEPS rejects. They load plain script files, as the scenes do.
- **`client:visible`** (found in S3.4, ADR-0127; resolved by whitepaper 0.21.1 and the `spec-change` that
  followed it). R-ASC-04, §4.5 and R-ASC-04's summary in `docs/requirements.yml` named an Astro directive
  that G-DEPS rejects. All three now say what ADR-0127 decided: plain script files whose motion waits until
  some of the drawing is on screen.
- **M4's baseline criterion and Q9** (resolved by whitepaper 0.21.0, ADR-0129). §8 (M4) and Q9
  disagreed about which screenshots a new mock post may change. The criterion is gone with G-VIS.
- **Test first without a tier** in `CLAUDE.md` and `.claude/rules/testing.md` (resolved by S2.0b,
  ADR-0101).

- **R-NFR-03 and late fonts** (resolved by whitepaper v0.11.1, found in S1.8, PR #53). R-NFR-03
  said metric-matched fallbacks make font swapping cause no layout shift, but prose can re-wrap
  when a font arrives after the page is shown. The owner accepted that (2026-12-08, ADR-0084),
  and `features/site/performance.feature` enforces it. v0.11.1 restates R-NFR-03 to match and
  says R-NFR-01's Lighthouse limits apply to a normal load, and `docs/requirements.yml`'s
  summaries follow.

## Assumptions

Each gets its ADR in the slice named.

- **Two M2 `gate-change` PRs, not one** (S2.1, S2.8). §8 names the editorial boundary's
  gate-changes together. The single-root changes can only follow S2.7 (design rule 2). ADR in
  S2.1.
- **G-MUT's `snapshot` area lands in S2.1,** with the boundary, not with the protocol core
  (§6.1), because the projection (S2.5) is the first code in `src/lib/snapshot/`. ADR in S2.1.
- **G-MOCK, G-REDACT and G-FIT change right after S2.7, not before it.** Before S2.7 the changed
  gates would be red, and a `gate-change` PR can't carry the code. S2.7 keeps the interface they
  call, so both PRs stay green. ADR in S2.8.
- **The Python side of the cross-checks runs locally in S5.12a and S5.12b,** with its output in
  the PR; CI runs it from S5.12c, which §6.1 places in M5, before the genesis rehearsal
  (ADR-0099). ADR in S5.12a.
- **The fixture chain's block 1 is reproducible:** its time and `code` come from the commit
  being built, never from the clock (P6, G-REPRO). In a copy without git history they are fixed
  values (ADR-0135).
- **`wrangler.jsonc` keeps the name `rae-rs` until the cutover,** so engineering deploys keep
  working; `wrangler.production.jsonc` exists from S4.2 for G-HEADERS (ADR-0135).

---

# M1 plan: content skeleton

Source: `docs/whitepaper.md` v0.8 (§3.1, §3.5, §5, §8 M1). This file records current state and
has the lowest authority (§0.8): feature files and gates win, then the whitepaper. The M0 plan
follows below, unchanged except for its close status. Its "How each slice is built", Owner
decisions (OD-1 to OD-10), Owner actions, Backlog and Assumptions still apply to M1; locked gate
files cite its sections, so it stays in this file.

M1 turns the hello-world page into a publishable site built from mock content: the three
collections, the design system, the post, work and about pages, feeds and metadata, math and code
rendering, redaction, drafts, and G-MOCK. No cryptography yet: blocks, fingerprints and the
ledger arrive in M2, the ASCII islands in M3.

## M1 requirements

19 R-IDs are due by M1's close (`docs/requirements.yml`). Five already have scenarios from M0.

| R-ID | Tagged in M0 | Scenarios M1 adds | Slice |
|---|---|---|---|
| R-CNT-01 Collections | no | Schema violations fail the build, naming the file and field | S1.1a |
| R-CNT-02 Routes | yes (404) | `/posts/`, `/posts/<slug>/`, `/work/`, `/work/<slug>/`, `/about/`, `/`; `/rss.xml`, sitemap, `/robots.txt`; no client JS on any of them | S1.3a to S1.3e, S1.4a |
| R-CNT-04 Drafts | no | A draft is absent from routes, the feed and the sitemap | S1.7 |
| R-CNT-05 Feeds and metadata | no | Full-content RSS, sitemap, canonical URL, unique title and description, OG and Twitter cards, JSON-LD | S1.4a, S1.4b |
| R-CNT-07 Build-time rendering | no | Math and code render without client JS | S1.3a |
| R-CNT-08 Redaction | no | The work page shows the descriptor, and the name is nowhere in `dist/` | S1.6 |
| R-CNT-09 No-JS | yes (home) | Every route's main content with JS off | S1.7 |
| R-CNT-10 Mock content | no | Preview falls back to mock and marks it; production fails on mock or a missing string | S1.1b |
| R-CNT-11 Empty states | no | Real but empty collections: "no posts yet", hidden sections and nav links | S1.3e |
| R-NFR-01 Performance | no | No layout shift while fonts load; G-LH measures the scores | S1.8 |
| R-NFR-02 JS budgets | no | Pages without islands load no script | S1.8 |
| R-NFR-03 Fonts | no | Self-hosted WOFF2 only, at most 2 families | S1.2b |
| R-NFR-04 Accessibility | yes (zoom) | Keyboard walkthrough with visible focus; 320 px and 200% zoom on every page | S1.2b, S1.3e |
| R-NFR-05 SEO | no | Valid sitemap and `robots.txt`; structured data parses | S1.4a, S1.4b |
| R-NFR-06 Security | yes | Nothing new: the header scenarios iterate over every route | n/a |
| R-NFR-07 Privacy | no | No page requests another origin | S1.8 |
| R-NFR-08 Reproducible builds | yes | Nothing new: the scenario compares every file | n/a |
| R-NFR-09 Browser support | no | Every page shows its main content in Chromium, Firefox and WebKit | S1.2b |
| R-NFR-10 Themes | no | Colors follow `prefers-color-scheme` | S1.2b |

At M1's close the owner appends `"M1"` to `trace.enforcedMilestones` (Owner actions, ADR-0003).

## Design rules for M1

1. **M0's rules still hold:** slices only add to owner-controlled files, one manifest per gate,
   gate logic in `gates/`, a self-test patch for every new gate, no owner words.
2. *(No longer applies: G-VIS is removed, ADR-0129.)* **Changed baselines and feature files never share a PR.** §6.3 limits a `snapshot-update` PR
   to code, snapshots and baselines, with no owner-controlled file, and `features/` is
   owner-controlled. So a slice that changes how an existing page looks ships its code and
   baselines first (`snapshot-update`), and its scenarios in the next slice. Its failing-first test is a
   unit test. New pages add baselines, which needs no label (ADR-0007), so they ship with their
   scenarios as usual. See "Open questions for the owner", Q1.
3. *(No longer applies, ADR-0129.)* **Batch look changes.** Each existing page's look changes in as few slices as possible. That
   is why the design system (S1.2a) lands before any new page, and why the navigation, which
   appears on every page, lands with the home page in one `snapshot-update` slice (S1.3d).
4. **Mock content is the test bed.** Every layout case the verifier tries (§6.6 step 2: a
   one-character post, a 10,000-word post, NFD and RTL titles, CJK, emoji, a long unbroken word,
   tags differing only in case, math, code) exists as a mock item under `src/content/_mock/`,
   marked `mock: true`, so G-A11Y, G-FIT and G-BDD see it on every PR.
5. **Build-level scenarios use a sample content root.** Scenarios that need content the repo
   must not have (a schema violation, real but empty collections, a production build) build a
   copy of a sample site under `tests/fixtures/` into a temporary folder. The content root is
   an environment variable read only by the build (S1.1a), so pages never branch on tests.

## Status

**M1 closed (2026-12-12).** Every M1 slice and every fix for the M1 QA findings has merged,
G-TRACE enforces M1 (PR #81), and the owner has reviewed the preview with `docs/qa/M1.md` ("M1
close status", below). M2 starts with S2.1 (M2–M7 plan, above).

**M1 resumed (2026-12-08).** The site's direction changed in whitepaper 0.10.0: a chain of
authorized states of the whole website, with real content kept outside the repository. M1 paused
on 2026-12-07 until that spec-change (PR #46) and the harness gate-change (PR #47) merged; both
did, and S1.8 and S1.9 ran against the new specification. R-CNT-04 keeps its M1 meaning ("a
draft is never published"), and S1.7's scenarios still hold until S2.7 changes them.

| Slice | Branch | Gates | Status |
|---|---|---|---|
| S1.0 M1 plan | `m1/s1.0-plan` | none | done (PR #5) |
| S1.1a Collections and schemas | `m1/s1.1a-collections` | G-BDD, G-UNIT | done (PR #6) |
| S1.1b Site copy, mock fallback and production rules | `m1/s1.1b-mock-fallback` | G-BDD, G-UNIT | done (PR #7) |
| S1.1c G-MOCK | `m1/s1.1c-g-mock` | G-MOCK (new) | done (PR #9) |
| S1.2a Design system (`snapshot-update`) | `m1/s1.2a-design-system` | G-VIS, G-A11Y, G-LH | done (PR #10) |
| S1.2b Design-system scenarios | `m1/s1.2b-design-scenarios` | G-BDD | done (PR #13) |
| S1.5 Math and code at build time | `m1/s1.5-katex-shiki` | G-UNIT, G-DEPS | done (PR #16) |
| S1.5b Shared page fixes | `m1/s1.5b-page-fixes` | G-HTML, G-LH, G-UNIT | done (PR #19) |
| S1.3a Posts: `/posts/` and `/posts/<slug>/` | `m1/s1.3a-posts` | G-BDD, G-VIS, G-A11Y | done (PR #20) |
| S1.3b Work: `/work/` and `/work/<slug>/` | `m1/s1.3b-work` | G-BDD, G-VIS, G-A11Y | done (PR #23) |
| S1.3c About: `/about/` | `m1/s1.3c-about` | G-BDD, G-VIS, G-A11Y | done (PR #18) |
| S1.5c Remove the per-post `math` flag | `m1/s1.5c-math-flag` | G-UNIT, G-BDD | done (PR #37) |
| S1.3d Home and navigation (`snapshot-update`) | `m1/s1.3d-home-nav` | G-VIS, G-LINK | done (PR #24) |
| S1.3e Home, navigation and empty-state scenarios | `m1/s1.3e-home-scenarios` | G-BDD | done (PR #25) |
| S1.4a Feed, sitemap and robots | `m1/s1.4a-feeds` | G-BDD, G-LINK, G-HTML | done (PR #39) |
| S1.4b Page metadata and JSON-LD | `m1/s1.4b-metadata` | G-BDD, G-LH | done (PR #41) |
| S1.6 Redaction | `m1/s1.6-redaction` | G-REDACT, G-BDD | done (PR #43) |
| G-VIS on a mock-only build, and G-FIT (`gate-change`) | `gate/g-vis-mock-build` | G-VIS, G-FIT (new), G-SELF | done (PR #44) |
| S1.7 Drafts and no-JS on every route | `m1/s1.7-drafts-nojs` | G-BDD, G-NOJS | done (PR #45) |
| S1.8a Font-independent widths (`snapshot-update`) | `m1/s1.8a-font-widths` | G-UNIT, G-VIS | done (PR #54) |
| S1.8 Performance, JS and privacy scenarios | `m1/s1.8-nfr-scenarios` | G-BDD, G-LH, G-JS | done (PR #53) |
| S1.8b Font timing in the layout-shift scenarios | `m1/s1.8b-font-timing` | G-BDD, G-UNIT | done (PR #56) |
| CI image for the browser gates (`gate-change`): A image, A.1 its env, A.2 its fonts, B gauntlet in it, nightly in it | `gate-change/ci-image`, `-env`, `-fonts`, `-pin`, `-nightly` | G-BDD, G-LH, G-A11Y, G-VIS, G-NOJS, G-FIT, G-SELF | A, A.1, A.2, B done (PR #57, #58, #60, #59, ADR-0086, ADR-0087); nightly done (PR #61, ADR-0088) |
| G-BDD faster: the visitor reuses a scenario's page and context, then one job per engine (`gate-change`) | `perf/bdd-reuse-context`, `gate-change/bdd-per-engine` | G-BDD, G-SELF | reuse done (PR #63); per-engine done (PR #64, ADR-0089) |
| S1.9 M1 QA run | `m1/s1.9-qa` | none | done (PR #70): 5 failures, S1.10, S1.11 and an owner `gate-change` |
| Worker names `rae-rs` and `rae-rs-engineering` (`spec-change`, owner) | `spec-change/worker-names` | none | done (PR #71, ADR-0093) |
| S1.10 Fix QA F1: the site's address and the production check | `m1/s1.10-site-address` | G-BDD, production check | done (PR #75, ADR-0094) |
| S1.11 Fix QA F2 to F5: the build refuses bad content | `m1/s1.11-content-validation` | G-BDD, G-UNIT | done (PR #78, ADR-0096, ADR-0097) |
| Gate-change for QA F1 (owner): the production check's host | `gate-change/m1-qa` | production check, G-SELF | done (PR #76, ADR-0095); hosting guide follow-up done (PR #77) |
| Build-only scenarios in one engine (`gate-change`, owner-directed): S1.11's six build-only scenarios in Chromium only, and a test that a listed scenario opens no page | `gate-change/one-engine-build-scenarios` | G-BDD, G-UNIT, G-SELF | done (PR #79, ADR-0098) |
| Name `ONE_ENGINE_SCENARIOS` in whitepaper §6.1's G-BDD row (`spec-change`, owner-directed) | `spec-change/one-engine-wording` | none | done (PR #80, whitepaper 0.11.5) |
| G-TRACE enforces M1 (`gate-change`, owner-directed) | `gate-change/trace-m1` | G-TRACE, G-SELF | done (PR #81, ADR-0003) |
| M1 close status | `m1/close`, `m1/close-owner-review` | none | done (PR #82); owner review recorded (this PR) |

Slices run in this order. S1.5 runs before S1.3a so that post pages get their baselines once,
with math and code already rendered. S1.5b runs before S1.3a and S1.3b (owner, 2026-12-04): it
fixes in shared code the G-HTML and G-LH failures both slices hit, so neither carries the fix. Sizes are estimates against P7's 400 lines (content, font
files, baselines and lockfiles excluded); a slice that grows past it is split before its PR opens.

### M1 exit criteria (§8) and where they are met

| Exit criterion | Met by |
|---|---|
| All M1 features pass | Every slice; G-BDD on S1.8's PR runs them all |
| Every Lighthouse budget is met on the G-LH routes that exist (`/`, one post, `/work/`, 404) | S1.8 records the G-LH report; `/chain/` arrives in M4 |
| The gauntlet is green | Every slice |
| Every M1 R-ID has a tagged scenario | G-TRACE, once the owner adds `"M1"` to `trace.enforcedMilestones` |
| The verifier's report is in `docs/qa/M1.md` | S1.9 |
| The owner has reviewed the preview with the report | Owner check |

### M1 close status

Every M1 slice is done, S1.0 to S1.11, and so is every owner `gate-change` and `spec-change` PR
in the Status table. All five QA findings in `docs/qa/M1.md` are fixed: F1 (the site's address
and the production check) by PRs #75, #76 and #77; F2 to F5 (the build refuses bad content) by
PR #78, with its six build-only scenarios moved to one engine by PR #79 and the whitepaper
wording by PR #80. F4's gate part continues in S2.8 (G-REDACT on every build) and S5.4 (the
`publish` profile).

| Row | Holds? | Evidence |
|---|---|---|
| All M1 features pass | yes | G-BDD on PR #81 (run 48944043854): 80 scenarios in Chromium, 59 in Firefox, 59 in WebKit, 0 failed |
| Every Lighthouse budget is met on the G-LH routes that exist (`/`, one post, `/work/`, 404) | yes | G-LH on PR #81 (run 48944043854): performance 100, LCP 753 to 755 ms, TBT 0 ms, CLS 0 and SEO 100 on all four; `/chain/` is skipped until M4 |
| The gauntlet is green | yes | `gauntlet` on PR #81: 28 of 28 gates, G-SELF 32 of 32 patches caught (run 48944043854). `gauntlet` on `master`'s head `8239145` passed, all 16 jobs (run 48944930284) |
| Every M1 R-ID has a tagged scenario | yes | G-TRACE enforces M1 since PR #81: M1 19/19, 19/60 overall, 0 problems |
| The verifier's report is in `docs/qa/M1.md` | yes | PR #70; its five findings, F1 to F5, are fixed (above) |
| The `production` check is green after a merge (QA F1) | yes | The `production` check started on the deploy of `master`'s head `8239145` and passed, 21 scenarios (run 48945081559); the scheduled runs on 2026-12-10 and 2026-12-11 passed too (runs 48648863529, 48887517013) |
| The owner has reviewed the preview with the report | yes | The owner reviewed the preview together with `docs/qa/M1.md` and closed M1 on 2026-12-12 |

Every row holds: M1 closed on 2026-12-12. M2 starts with S2.1 (M2–M7 plan, above).

## Open questions for the owner

Agents use the default until the owner decides (§0.5). Each default gets its ADR in the named
slice.

**Decided 2026-12-02:** the owner accepted all five defaults below (Q1 to Q5). Each still gets
its ADR in the named slice.

| # | Question | Default | Slice |
|---|---|---|---|
| Q1 | A slice that restyles an existing page can't carry its scenarios (design rule 2). Keep the split, or allow new feature files in `snapshot-update` PRs (a `spec-change` to §6.3 and a `gate-change` to the label rules)? | Keep the split: S1.2a/S1.2b and S1.3d/S1.3e | S1.2a |
| Q2 | KaTeX's HTML output loads about 20 KaTeX font families, but R-NFR-03 allows 2. | Render math as MathML only (`output: "mathml"`): no KaTeX CSS or fonts, and every supported browser renders MathML | S1.5 |
| Q3 | The home page lists "the latest 5 blocks", but blocks arrive in M2. | M1 lists the latest 5 posts by date; S2.8 adds height, fingerprint and hash | S1.3d |
| Q4 | Canonical URLs, the feed and the sitemap need the site's address before the domain is chosen (D-2, M7). | The production `workers.dev` address, set in one place so S7.3 changes one line | S1.4a |
| Q5 | Where the font files come from (D-3: IBM Plex Mono and IBM Plex Sans). | Subset WOFF2 files committed under `public/fonts/`, taken from IBM's OFL release, with the license file beside them; no font package at build time | S1.2a |

**Decided 2026-12-04:**

| # | Question | Decision |
|---|---|---|
| Q6 | S1.3a and S1.3b fail G-HTML (inline styles on code, `<title>` over 70 characters) and G-LH (CLS 0.03 on `/work/`) only because of shared code. Fix it in each slice, or in a slice of its own first? | **Approved:** a new slice, S1.5b "Shared page fixes" (`m1/s1.5b-page-fixes`), before S1.3a and S1.3b |
| Q7 | S1.3a (about 430 changed lines) and S1.3b (about 456) exceed P7's 400-line target. Split them? | **Accepted as P7 exceptions; don't split.** Each slice's list and detail page share scenarios and helpers, so splitting would add overhead. Each PR states the exception and the reason under "Decisions you're locking in" |

## Slices

### S1.0 M1 plan

- **Adds:** this section; M0's close status.
- **Exit criteria:** every M1 R-ID is assigned to a slice; every slice names its gates, feature
  files and exit criteria.

### S1.1a Collections and schemas

- **R-IDs:** R-CNT-01. **Gates:** G-BDD, G-UNIT.
- **Adds:** `src/content.config.ts` with `posts`, `work` and `log` and the R-CNT-01 fields
  (`summary` ≤ 160 characters, at most 5 `outcomes`, `orgDescriptor` required when redacted,
  `period` as `YYYY-MM`, `mock` optional). `@astrojs/mdx` (ADR-0001). Each collection reads the
  real folder and `_mock/`; the content root comes from an environment variable the build reads,
  defaulting to `src/content` (ADR). Mock posts, work entries and log entries covering design
  rule 4, including a named and featured work entry and one log entry of each `kind`.
- **Feature:** `features/content/collections.feature`: a summary of 161 characters fails the
  build, naming the file and field; a redacted work entry without a descriptor fails the build;
  the mock content builds.
- **Exit criteria:** the scenarios pass in 3 engines; Astro's content-collection API is checked
  against current documentation (§0.7) and its version recorded.

### S1.1b Site copy, mock fallback and production rules

- **R-IDs:** R-CNT-10. **Gates:** G-BDD, G-UNIT.
- **Adds:** the loader reads `src/content/site.yml` when it exists and falls back to the mock twin
  in dev and preview builds, per string group; the same per collection. `SITE_ENV=production`
  fails the build, naming the cause, when `site.yml` is missing, a required string is missing, or
  any page, feed or sitemap entry comes from a `mock: true` item. The footer marker shows
  whenever mock copy or content was used. Sample content under `tests/fixtures/sample-site/`
  (clearly fictional, not mock-marked, never deployed) for the production scenarios.
- **Feature:** `features/content/mock-content.feature`: a preview build without real content shows
  mock content and the marker; a production build without `site.yml` fails naming it; a
  production build with a mock post fails naming it; a production build of the sample site
  succeeds with no marker.
- **Exit criteria:** scenarios pass; the repo's own preview build is unchanged.

### S1.1c G-MOCK

- **R-IDs:** R-CNT-10. **Gates:** G-MOCK (new).
- **Adds:** `gates/gauntlet/G-MOCK.json`, `gates/scripts/mock.ts` and its tests. The gate builds
  the sample site with `SITE_ENV=production` and fails on any mock item, any string from
  `src/content/_mock/site.yml` in `dist/`, or a build that used the fixtures ledger. The ledger
  check looks for the fixtures ledger's block hashes in `dist/`; until S2.3 creates that ledger
  there is nothing to compare, and the gate says so (ADR-0034, which replaces the build record
  this line first planned). With `mock.enforceOnRepo` true (S7.2), it also checks the repo's own
  production build. Self-test patch `G-MOCK--production-build-with-mock-post.patch` (§6.4).
- **Exit criteria:** one red `--only` run with the patch applied; the gate's tests reach 100%.

### S1.2a Design system (`snapshot-update`)

- **R-IDs:** R-NFR-03, R-NFR-04, R-NFR-10 (scenarios in S1.2b). **Gates:** G-VIS, G-A11Y, G-LH.
- **Adds:** §5 tokens (`--bg`, `--fg`, `--muted`, `--rule`, `--accent`, light and dark), the four
  type sizes, 68-character prose at 1.6 line height, 1 px rules, visible focus styles, the page
  shell (header with the site name, main, footer) with every string from `site.yml`. IBM Plex Sans
  and Mono (D-3) as self-hosted subset WOFF2 with metric-matched fallbacks (Q5; ADR naming the
  source, subset and license). Red commit: a unit test that every token pair meets 4.5:1 in both
  themes.
- **Changes:** the 24 baselines of `/` and the not-found page, each with a one-line reason.
- **Exit criteria:** G-A11Y 0 violations, G-LH passes on `/` and 404, CLS 0.

### S1.2b Design-system scenarios

- **R-IDs:** R-NFR-03, R-NFR-04, R-NFR-09, R-NFR-10. **Gates:** G-BDD.
- **Feature:** `features/site/design.feature`: fonts load only from the site, as WOFF2, from at
  most 2 families; the page colors follow `prefers-color-scheme`; a keyboard user sees where
  focus is; every page shows its main content in every engine (R-NFR-09, tied to the 3 engines
  G-BDD runs).
- **Exit criteria:** the scenarios pass against S1.2a's site.

### S1.5 Math and code at build time

- **R-IDs:** R-CNT-07 (scenario in S1.3a). **Gates:** G-UNIT, G-DEPS.
- **Adds:** `remark-math`, `rehype-katex` and `katex` (ADR-0001) with MathML output (Q2), Shiki
  with a light and a dark theme through CSS variables. Unit tests over the Markdown pipeline: math
  becomes MathML, code becomes highlighted HTML, and neither adds a `<script>` or a font.
- **Exit criteria:** G-DEPS passes; no existing baseline changes.

### S1.5b Shared page fixes

- **R-IDs:** R-CNT-07, R-NFR-01, R-NFR-03. **Gates:** G-HTML, G-LH, G-UNIT.
- **Why:** S1.3a and S1.3b fail local gates only because of code every page shares (Q6).
- **Adds:** highlighted code carries classes with matching rules in `code.css`, not inline styles
  (G-HTML `no-inline-style`, ADR-0049); the browser `<title>` is cut to 70 characters with "…",
  the visible heading stays whole (G-HTML `long-title`, ADR-0050); the page shell preloads Sans
  SemiBold, the heading face, so it no longer swaps in and shifts `/work/` (CLS 0.03 to 0,
  ADR-0051). Red commit: unit and property tests of the three.
- **Exit criteria:** no gate changed; no existing baseline changes; S1.3a's pages pass G-HTML and
  S1.3b's `/work/` measures CLS ≤ 0.01 with this change applied.

### S1.5c Remove the per-post `math` flag

- **R-IDs:** R-CNT-01, R-CNT-07. **Gates:** G-UNIT, G-BDD.
- **Why:** spec 0.8.1 renders math as MathML on every post with no per-post flag, but `postSchema`
  still accepts `math` and `src/content/_mock/posts/math-sampler.md` sets it (Spec conflicts).
- **Adds:** `math` removed from `postSchema` and from the mock post in one change (the schema is
  strict, so a post that keeps it then fails the build, naming the field). Red commit: a unit test
  that a post with `math` is refused. Runs after S1.3b, so it doesn't collide with the mock posts
  S1.3a adds.

### S1.3a Posts: `/posts/` and `/posts/<slug>/`

- **R-IDs:** R-CNT-02, R-CNT-07. **Gates:** G-BDD, G-VIS, G-A11Y, G-LH.
- **Adds:** the posts list (newest first: title, date; the block columns of R-CNT-02 arrive in
  S2.8) and the post page (title, date, tags, body). Hashes don't exist yet.
- **Feature:** `features/site/posts.feature`: the list shows every published post, newest first;
  a post page shows its title and body; math and code render with no client script.
- **Exit criteria:** new baselines committed from the CI artifact (ADR-0009); G-LH measures the
  first post.

### S1.3b Work: `/work/` and `/work/<slug>/`

- **R-IDs:** R-CNT-02. **Gates:** G-BDD, G-VIS, G-A11Y, G-LH.
- **Adds:** the work list (featured first, then newest period first) and the detail page (role,
  org or descriptor, period, stack, outcomes, links).
- **Feature:** `features/site/work.feature`: the list order; the detail page's fields.

### S1.3c About: `/about/`

- **R-IDs:** R-CNT-02. **Gates:** G-BDD, G-VIS, G-A11Y.
- **Adds:** the bio from `site.yml` and the log timeline, newest first, with each entry's kind
  worded from `site.yml`. The globe arrives in M3 (S3.9).
- **Feature:** `features/site/about.feature`: the bio and every log entry, newest first.

### S1.3d Home and navigation (`snapshot-update`)

- **R-IDs:** R-CNT-02, R-CNT-11 (scenarios in S1.3e). **Gates:** G-VIS, G-LINK, G-A11Y.
- **Adds:** the home page (intro, latest 5 posts (Q3), 3 featured work entries, contact links,
  all from `site.yml` and the collections); navigation on every page, with a section's link
  hidden when it has no content (R-CNT-11). The hero arrives in M3. Red commit: unit tests of the
  home selection and the nav rules.
- **Changes:** the baselines of every existing page, each with a one-line reason.

### S1.3e Home, navigation and empty-state scenarios

- **R-IDs:** R-CNT-02, R-CNT-11, R-NFR-04. **Gates:** G-BDD.
- **Feature:** `features/site/home.feature` and `features/content/empty-states.feature`: the home
  page's sections; a keyboard-only walk reaches every link with visible focus; a production build
  of the sample site with empty collections builds, shows the "no posts yet" line and hides the
  work and log sections and their nav links; every page fits 320 px and 200% zoom without
  horizontal scrolling.

### S1.4a Feed, sitemap and robots

- **R-IDs:** R-CNT-02, R-CNT-05, R-NFR-05. **Gates:** G-BDD, G-LINK, G-HTML, G-REPRO.
- **Adds:** `@astrojs/rss` and `@astrojs/sitemap` (ADR-0001); the site address (Q4); a
  full-content `/rss.xml`, the sitemap and `/robots.txt` pointing to it. No dates from the build
  clock (G-REPRO).
- **Feature:** `features/site/feeds.feature`: the feed lists every published post with its full
  content; the sitemap lists every page and parses; `robots.txt` names the sitemap.

### S1.4b Page metadata and JSON-LD

- **R-IDs:** R-CNT-05, R-NFR-05. **Gates:** G-BDD, G-LH (SEO 100).
- **Adds:** canonical URL, unique title and description per page, Open Graph and Twitter tags, and
  JSON-LD (`Person` on home and about, `BlogPosting` on posts), with every visitor-facing string
  from `site.yml` or the content.
- **Feature:** `features/site/metadata.feature`: every page has a canonical URL and a title and
  description no other page shares; post pages carry `BlogPosting` and home carries `Person`, both
  parsing as JSON. The OG image arrives in S2.10.
- **Depends on:** the `spec-change` PR for ADR-0064 (`spec-change/json-ld-is-not-client-js`): a
  JSON-LD data block is not client JS, so S1.4b narrows the step "the page holds no script" to
  ignore `application/ld+json` blocks. S1.4b merges after it.

### S1.6 Redaction

- **R-IDs:** R-CNT-08. **Gates:** G-REDACT, G-BDD.
- **Adds:** nothing new if S1.3b and S1.4 already show the descriptor everywhere; otherwise the fix.
- **Feature:** `features/content/redaction.feature` (§7 seed): the work pages, feed, sitemap and
  JSON-LD show the descriptor, and no file in `dist/` contains the redacted name.

### Gate-change: G-VIS on a mock-only build, and G-FIT

- **Why:** master's G-VIS failed on 194 of 204 screenshots after the owner edited `site.yml`
  (84d7166, 9731428): its build showed the owner's copy, so every wording edit changed every
  baseline. Every other gate passed.
- **Adds:** G-VIS screenshots a build made from `src/content/_mock/` only; G-FIT (new) checks on
  the real `dist/` that no page scrolls sideways and no text spills out of its box. One-time
  refresh of G-VIS's baselines in the same PR (owner's choice). ADR-0066.
- **Unblocks:** S1.7, which waits until this is merged and master is green.

### S1.7 Drafts and no-JS on every route

- **R-IDs:** R-CNT-04, R-CNT-09. **Gates:** G-BDD, G-NOJS.
- **Adds:** a mock draft post; drafts are left out of every list, page, the feed and the sitemap.
- **Feature:** `features/content/drafts.feature` and `features/site/no-js.feature`: the draft's
  address answers 404 and its title appears in no page, feed or sitemap; every route shows its
  main content with JavaScript off.

### S1.8a Font-independent widths (`snapshot-update`)

- **R-IDs:** R-NFR-01, R-NFR-03. **Gates:** G-UNIT, G-VIS.
- **Why:** S1.8 found that lengths in `ch` (the column, the header and tag gaps, the about page's
  date margin) change when Plex replaces its fallback, so the whole column moved sideways, and
  that in Firefox a list's bullet made its line 1.5 px taller until the web font loaded.
- **Adds:** those lengths in `em` (exact in Plex: 1ch = 0.6em), `::marker` at line height 1, and
  a unit test that no CSS length depends on which font is showing. Chromium on Linux had rounded
  `68ch` to 680 px; it is now 652.8 px like the other engines, so its 52 changed baselines ship
  here, before S1.8's feature file (design rule 2). ADR-0085.
- **Unblocks:** S1.8, which merges after it.

### S1.8 Performance, JS and privacy scenarios

- **R-IDs:** R-NFR-01, R-NFR-02, R-NFR-07. **Gates:** G-BDD, G-LH, G-JS.
- **Feature:** `features/site/performance.feature`: no layout shift while a page and its fonts
  load (R-NFR-01; Lighthouse's scores stay with G-LH, ADR); pages with no island load no script
  (R-NFR-02; G-JS measures the island budgets); no page sends a request to another origin
  (R-NFR-07).
- **Exit criteria:** the M1 Lighthouse exit criterion, from the G-LH report.

### S1.8b Font timing in the layout-shift scenarios

- **R-IDs:** R-NFR-01. **Gates:** G-BDD, G-UNIT.
- **Why:** after S1.8 merged, "Nothing moves while a page and its fonts load" failed in Firefox on
  both CI runs of PR #55, on a different page each time: a title re-wrapped by whole lines on a
  page counted as having its fonts on time. The step measured the page and counted its loaded
  fonts in two calls into the browser, so a font that arrived between them was counted as on
  time although the page had been measured with its fallback.
- **Fixes:** both readings come from one call, at each moment, so whether the fonts were on time
  is judged from the same instant as the layout. No rule, feature file or tolerance changes
  (ADR-0084 §3).

### S1.9 M1 QA run

- **Gates:** none. The verifier agent runs §6.6 in a fresh context and writes `docs/qa/M1.md`,
  including the OD-6 check of the "later" parts listed in `docs/qa/M0.md`. Failures become slices
  S1.10 onward.
- **Preview:** this slice's own preview (PR #70), built from `master`. S1.8's preview had expired,
  and S1.8a and S1.8b landed after it (as in M0's S0.11).
- **Result:** Steps 1, 5 and OD-6 pass, Step 4 is not applicable (no documents or chain until M2),
  Steps 2 and 3 fail: F1 to F5. They become three PRs (owner, 2026-12-10): S1.10 (F1), S1.11
  (F2 to F5) and one owner `gate-change` (F1's production check). F4's gate
  part is S2.8 and S5.4.

### S1.10 Fix QA F1: the site's address and the production check

- **Gates:** G-BDD, the `production` workflow
- **R-IDs:** R-CNT-05, R-NFR-05, R-NFR-06 (OD-9)
- **Failure:** every absolute address the site publishes (canonical, `og:url`, JSON-LD, feed,
  sitemap, `robots.txt`) points to `https://personal.r-lee-intl.workers.dev`, which still serves the
  M0 page; there `/sitemap-index.xml`, `/rss.xml` and the post pages answer 404. Deploys now go to the
  Worker `rae-rs`. The `production` workflow checks the old host: its scheduled runs failed on
  2026-12-08 and 2026-12-09, and its runs after merges are skipped.
- **Owner decision (2026-12-10):** production is `https://rae-rs.r-lee-intl.workers.dev` until S7.3,
  the host `master` deploys to. The address stays committed in one place, the site address
  setting (Q4), because it is part of the published bytes (P6, R-NFR-08).
- **Depends on:** the `spec-change` PR for ADR-0093 (`spec-change/worker-names`): the whitepaper
  and this plan name the Workers `rae-rs` and `rae-rs-engineering`. S1.10 merges after it.
- **Adds:**
  - A failing test first: the scenario "The deployed site's own links lead to its pages"
    (`docs/qa/M1.md` Step 2, A10), run against the production host after each deploy.
  - The one site-address setting (Q4), `wrangler.jsonc`'s name and `docs/ops/hosting.md` changed to
    the chosen host, with an ADR.
  - The production check itself changes in the owner's `gate-change` (below).
- **Exit criteria:** the scenario fails against today's production and passes after; the
  `production` workflow runs after a merge and is green.
- **Done so far (ADR-0094):** `features/site/deployed-links.feature` follows the published links
  exactly as published when `SITE_URL` names a deployed site, and by path on G-BDD's local copy.
  `pnpm test:deployed` runs it. It passes on production only once this slice has merged and
  deployed; the `production` workflow runs it after the owner's `gate-change`.

### S1.11 Fix QA F2 to F5: the build refuses bad content

- **Gates:** G-BDD, G-UNIT
- **R-IDs:** R-CNT-01, R-CNT-07, R-CNT-08, R-NFR-04
- **Why one slice:** F2 to F4 each make the build stop on bad input and share the sample-site build
  scenarios; F5 needs only an ADR (owner, 2026-12-10).
- **Failures:**
  - F2: a post saying `It costs $5 and then $10` builds and shows "5andthen" as maths. R-CNT-07
    requires the build to fail, naming the file and line. No test covers the rule.
  - F3: `date: 2026-02-30` builds, and the post is published as 2 March 2026 on its page, in its
    JSON-LD and in the feed.
  - F4: a post naming a redacted work entry's organisation (as typed, or in capitals) builds, and the
    name is in the post's page and `rss.xml`.
  - F5: the `lang: ar` mock post's body is laid out left to right, while its title is right to left.
- **Adds:**
  - Failing tests first: the scenarios "Inline maths followed directly by a digit stops the build"
    (B1), "A date that does not exist stops the build" (B8) and "A redacted name in any other
    document stops the build" (C1 to C3), all from `docs/qa/M1.md` Step 2, in new or
    owner-approved feature files; a unit test of the Markdown pipeline with F2's text; a property
    test that every date the schema accepts prints back as the same `YYYY-MM-DD`.
  - Build checks for all three: F2 names the file and line, F3 the file and the field, F4 the file but
    never the name. Strict dates for posts and log entries.
  - An ADR for F5: post bodies are left to right only, because the owner writes only in
    left-to-right languages. Titles keep `dir="auto"` (ADR-0040), and the right-to-left mock content
    stays, since §6.6 and `redaction.feature` use it. No baseline changes.
- **Exit criteria:** each test fails before its change and passes after; the mock content and the
  sample site still build.
- **Done so far (ADR-0096, ADR-0097):** three new feature files, `inline-math.feature`,
  `dates.feature` and `redaction-elsewhere.feature`, each committed failing before its fix. The
  build names `file:line` for F2, the file and `date` for F3, and the file and fields but never
  the name for F4, which also reads log entries, `site.yml` and other work entries. A failed
  `pnpm build` removes `dist/`. F5 is accepted in ADR-0097. The unit and property tests follow
  their fixes, since the pre-commit hook runs them. The new scenarios open no browser, and ADR-0098
  lists them in `ONE_ENGINE_SCENARIOS` (`gates/`), so they run in Chromium only.

### Gate-change for QA F1 (owner)

- **Gates:** the `production` workflow, G-SELF
- **Who:** the owner (`.github/` and `gates/` are locked), with an ADR.
- **Adds:**
  - `.github/workflows/production.yml`: the site address read from the repository's committed
    setting instead of a second copy; any successful "Workers Builds: …" check on `master`'s newest
    commit starts it, not one Worker's name; it also runs S1.10's deployed-links scenario.
  - `.claude/agents/verifier.md`: the production host named the same way, without a second copy.
  - G-REDACT is unchanged: S1.11's build check stops the leak, S2.8 makes G-REDACT read the names
    from the mock and sample trees and check every build, and S5.4's `publish` profile checks the
    real candidate (R-CNT-08).
- **Exit criteria:** the `production` workflow runs after a merge and is green, and finds a broken
  link when pointed at the old host.

## M1 coverage check

| Gate or patch | Slice |
|---|---|
| G-MOCK and its §6.4 patch | S1.1c |
| G-LH on one post and `/work/` | S1.3a, S1.3b (G-LH measures them once they exist) |
| G-JS `js.static` on posts and work | S1.3a, S1.3b (same) |
| No other new gate or patch | The rest of M1 extends existing gates with new files |

---

# M0 plan: the gauntlet (closed 2026-12-02)

Source: `docs/whitepaper.md` v0.8, which states every owner decision below.
This file records current state and has the lowest authority (§0.8): feature files and gates
win, then the whitepaper.
Requirement IDs come from `docs/requirements.yml` (51 IDs). Gate IDs come from §6.1 (29 gates).

## Owner decisions (2026-11-28)

The owner approved OD-1 to OD-6 after the M0 plan audit, and whitepaper v0.6 adopted all six. OD-7 to OD-10 came later, and whitepaper v0.8 states them all: OD-7 in §2.4, §6.3 and §6.7, OD-8 in §6.1 (G-SELF), OD-9 in R-NFR-06 and G-HEADERS, OD-10 in R-CNT-02. Whitepaper v0.8.3 states OD-11 in §6.3. This table records when and why; the whitepaper is the rule.

| # | Decision | Effect on this plan |
|---|---|---|
| OD-1 | Gate logic lives in `gates/scripts/`, and its tests in `gates/tests/`. Both are owner-controlled with the rest of `gates/`. | Every gate script, the route finder, the gate report and the ratchet live there. `scripts/` keeps only the later `chain:*` and `globe:bitmask` tools. |
| OD-2 | One required check, `gauntlet`. It runs every gate and fails if any blocking gate fails. The gate report shows each gate. | The runner never stops at the first failure. G-SELF runs inside the same check. |
| OD-3 | Gates whose target doesn't exist in M0 (G-CHAIN, G-MOCK, G-BENCH) land with their target, each with its self-test patch in the same slice. | M0 builds and proves 26 gates. The other 3 are assigned under "Coverage check". |
| OD-4 | Security headers on the 404 page are a hard requirement. | If Cloudflare doesn't apply `_headers` to the 404 response, S0.9a stops and the owner decides. No ADR can waive it. |
| OD-5 | Every string a visitor reads or hears comes from `site.yml`, accessible labels included (for example the fingerprint's `aria-label`). Golden tests render with the mock `site.yml`. | Mostly M1 to M5. In M0, the hello-world page, its 404 and the mock marker read from `src/content/_mock/site.yml`. |
| OD-6 | A requirement's `milestone` is the milestone by whose close at least one scenario is tagged with it (ADR-0003). At each milestone, the verifier checks that parts delivered later get their own scenarios. | The verifier's instructions (S0.10) carry the check, and S0.11 runs it for M0. |
| OD-7 | (2026-11-30) The repository stays private on GitHub's free plan, which offers no rulesets or branch protection for private repositories. **Since then the repository went public** (`gh repo view --json visibility`: `PUBLIC`, checked 2026-12-05), so GitHub can enforce rulesets, branch protection and CODEOWNERS, and its standard runners cost nothing (ADR-0059). | They are not on yet: on 2026-12-05 `master` had no ruleset and no branch protection. Until the owner turns them on (Owner actions), nothing on GitHub enforces the `gauntlet` check, the force-push block or code-owner review, and a direct push to `master` could still add a merge commit. The owner merges only PRs with a green `gauntlet`; merge commits and squash merging are off in the repository settings, so PRs land by rebase only; the local hooks still guard edits. Branch protection is an Owner action again, no longer waiting on OD-7, set up as OD-11 decides. |
| OD-8 | (2026-12-01) G-SELF runs nightly and on PRs labelled `gate-change`, as whitepaper §6.1 says, and not on other PRs, even ones that change `gates/`. Agents never run it locally unless the owner asks (`pnpm gauntlet:selftest`). | A full G-SELF took 31.4 minutes on PR #28's last completed run (run 47414847131: 1886 s, 28 of 28 patches caught), and 15.3 minutes on the last green nightly (run 46761437635: 920 s, 27 patches). The latest nightly, run 47267000488, failed its control run after 1236 s, so it is no measure. It has not been timed locally. In one job of its own it took 1702 s on PR #32 (run 47451684886: 28 of 28 caught, ADR-0060); split across five jobs, 478 s of wall time on PR #34 (run 47515798562: 28 of 28 caught, 9.0 minutes to the `gauntlet` check, ADR-0061); and split the same way at night, 16 minutes of wall time (run 48354919344: 30 of 30 caught, against 41 minutes for the last one-job nightly, run 48083702418, ADR-0088). On a PR, G-SELF's patches are split across seven selftest jobs beside the other jobs (ADR-0060, ADR-0061, ADR-0091); nightly splits them the same way, in seven jobs: the patches for G-BDD in one job per engine (`SELFTEST_ENGINES`, so each engine must catch them on its own), those for G-LH and G-A11Y each alone and those for G-VIS, G-NOJS and G-FIT together, in the pinned CI image, and every other patch with the full G-MUT run on the bare runner (ADR-0088, ADR-0091). Split by engine, G-BDD's proof took 2:43 to 3:53 per job instead of 11:09 for `selftest-bdd` (run 48506227163, attempt 2, ADR-0091). `pnpm gauntlet:selftest` still runs every patch in one local run. Only the owner applies `gate-change`, so only rule changes pay it before merge; an agent's slice is proven the next night. Each slice still proves its own patch once with an `--only` run. ADR-0017. |
| OD-9 | (2026-12-01) Cloudflare previews are exempt from OD-4: on a preview, a 404 for a request that isn't a browser navigation may lack the security headers (QA F1, undocumented Cloudflare behavior with no setting to change it). Production is not exempt and is checked after every deploy. | S0.12 records the exemption in an ADR that replaces ADR-0025's claim, and adds a check of the deployed production site (owner `gate-change`). Every other preview check still applies. |
| OD-10 | (2026-12-01) All four M0 QA failures are fixed in M0 (S0.12 to S0.15), and `/404` must never answer 200: no ADR accepting it. | M0 closes only when S0.12 to S0.15 are done. |
| OD-11 | (2026-12-05) One branch ruleset on `master`, with Repository admin allowed to bypass it always. The owner, the only admin and the only human who will ever work on the repository, may break its rules knowingly. Agents work through their own GitHub account with the Write role, never with the owner's credentials, so the ruleset binds them. No separate code-owner ruleset and no bypass for agents. | Supersedes `docs/ops/branch-protection.md` steps 1 and 3 (who opens PRs, and two rulesets). The ruleset requires a PR with 1 approval and code-owner review (dismissed when new commits are pushed), the `gauntlet` check on an up-to-date branch, linear history, and no force pushes or deletion. An agent can't approve its own PR, so nothing merges without the owner. Whitepaper §6.3 states it. Until both Owner actions are done, the OD-7 fallback applies. |

## Status

A "genesis PR" is a pull request in the private genesis repository, where S0.1 to S0.15 were
built. Work moved to this public repository on 2026-12-01 and its PR numbers start again at #1,
so genesis PR #2 and PR #2 here are different PRs.

| Slice | Branch | Gates | Status |
|---|---|---|---|
| S0.1 Scaffold, script contract, CI | `m0/s0.1-scaffold` | G-TYPE, G-LINT | done (genesis PR #2) |
| S0.2a Traceability and thresholds | `m0/s0.2a-trace` | G-TRACE | done (genesis PR #4) |
| S0.2b Source scanners | `m0/s0.2b-source-scanners` | G-CODESIZE, G-SUPPRESS | done (genesis PR #5) |
| S0.3a Sample library, unit, known-answer and coverage tests | `m0/s0.3a-unit-gates` | G-UNIT, G-KAT, G-COV | done (genesis PR #6) |
| S0.3b Mutation and golden tests | `m0/s0.3b-mutation-golden` | G-MUT, G-GOLD | done (genesis PR #7, landed on `master` by genesis PR #14) |
| S0.4a Acceptance and no-JS on hello world | `m0/s0.4a-acceptance` | G-BDD, G-NOJS | done (genesis PR #8, landed on `master` by genesis PR #14) |
| S0.4b Accessibility and visual regression | `m0/s0.4b-a11y-visual` | G-A11Y, G-VIS | done (genesis PR #9, landed on `master` by genesis PR #14) |
| S0.5a Lighthouse and JS budgets | `m0/s0.5a-perf-budgets` | G-LH, G-JS | done (genesis PR #10) |
| S0.5b HTML, links and redaction | `m0/s0.5b-build-output` | G-HTML, G-LINK, G-REDACT | done (genesis PR #11) |
| S0.5c Supply chain | `m0/s0.5c-supply-chain` | G-SECRETS, G-DEPS | done (genesis PR #12); gitleaks race fix done (genesis PR #31, gate-change, ADR-0024) |
| S0.6a Ratchet and label rules | `m0/s0.6a-ratchet` | G-RATCHET | done (genesis PR #16) |
| S0.6b Ownership and human content | `m0/s0.6b-ownership` | G-HUMAN | done (genesis PR #20) |
| S0.8 Gate self-tests and schedules | `m0/s0.8-selftest` | G-SELF | done (genesis PR #22) |
| S0.7 Gate report | `m0/s0.7-gate-report` | none | done (genesis PR #24) |
| S0.9a Hosting and security headers | `m0/s0.9a-hosting` | G-HEADERS | done (genesis PR #25, #27); preview-build fix done (genesis PR #32, ADR-0025) |
| S0.9b Reproducible build | `m0/s0.9b-repro` | G-REPRO | done (genesis PR #29) |
| S0.10 Agent harness guidance | `m0/s0.10-harness-guidance` | none | done (genesis PR #30) |
| S0.11 M0 QA run | `m0/s0.11-qa` | none | done (genesis PR #33) |
| S0.12 Fix QA F1: preview 404s lose the security headers | `m0/s0.12-preview-404-headers` | G-HEADERS, G-BDD | done (genesis PR #34); the verifier checks headers on production (owner genesis `gate-change` PR #39) |
| S0.13 Fix QA F2: Stop hook misses renamed or moved locked files | `m0/s0.13-hook-locked-renames` | Stop hook | done (genesis PR #35, with the owner's genesis `gate-change` PR #36) |
| S0.14 Fix QA F3: long unbroken words overflow at 320 px | `m0/s0.14-long-word-wrap` | G-BDD, G-A11Y | done (genesis PR #37) |
| S0.15 Fix QA F4: the not-found page answers 200 at `/404` | `m0/s0.15-404-status` | G-BDD, G-LINK | done (genesis PR #38) |

Slices run in this order; S0.8 runs before S0.7 so that G-SELF proves every patch from then on
(owner decision, 2026-11-30). Each is one branch and one PR (P7, CLAUDE.md). From S0.3a to S0.11,
agent sessions built them in review batches of stacked PRs. §8's S0.2 to S0.6 and
S0.9 are split so each PR stays near P7's 400-line target (see Assumptions). Sizes are
estimates: a slice that grows past the target is split again before its PR opens.

### M0 exit criteria (§8) and where they are met

| Exit criterion | Met by | Evidence |
|---|---|---|
| CI is green on hello world | Every slice ends green; the hello-world page lands in S0.4a | The `gauntlet` check on each PR |
| Every patch in `gates/selftest/` fails CI | Each gate's slice ships its patch; G-SELF runs them all from S0.8 | G-SELF in the S0.9b gate report: 27 of 27 patches caught |
| The Stop hook blocks a deliberate type error and a deliberate lint error | S0.1 (hook output in the PR), S0.10 (scenarios) | The S0.1 PR and the S0.10 scenarios |
| The owner has received the first gate report with a preview link | S0.7 (report), S0.9a (preview) | The gate report comment on the S0.9a PR |
| The verifier's QA report is in `docs/qa/M0.md` (§8 intro, Appendix B) | S0.11 | The file, with a result for each §6.6 step |

A PR can't show the following, so each is a yes/no the owner confirms after the named slice
merges:

| Owner check | After |
|---|---|
| The three labels are set up and only rebase merging is allowed, per `docs/ops/branch-protection.md` steps 2 and 4 (branch protection waited on OD-7; now it is an Owner action, per OD-11) | S0.6b |
| The first scheduled nightly run is green | S0.8 |
| A push to `master` deploys, and the production `workers.dev` address serves the hello-world page | S0.9a |
| The owner has reviewed the preview together with `docs/qa/M0.md` (§8 intro) | S0.11 |

M0 closes when every row in both tables holds.

### M0 close status (closed 2026-12-02)

Every slice, S0.1 to S0.15, is done. OD-10 holds: all four QA failures (F1 to F4) are fixed.

| Row | Holds? | Evidence |
|---|---|---|
| CI is green on hello world | yes | `gauntlet` passed on genesis PRs #37, #38 and #39 |
| Every patch in `gates/selftest/` fails CI | yes | G-SELF in the gate report on genesis `gate-change` PR #39: 27 of 27 patches caught |
| The Stop hook blocks a deliberate type and lint error | yes | S0.1 genesis PR #2 and the S0.10 scenarios; renames and moves too since S0.13 |
| The owner has received the first gate report with a preview link | yes | S0.9a genesis PRs #25 and #27 |
| The verifier's QA report is in `docs/qa/M0.md` | yes | genesis PR #33; its four failures became S0.12 to S0.15, all done |
| Labels set up and rebase-only merging | yes | Labels `gate-change`, `spec-change` and `snapshot-update` exist; the repository allows rebase merging only |
| The first scheduled nightly run is green | yes | The 03:17 UTC schedule on 2026-12-01 started no run, so the owner started `nightly` by hand, as this row allowed: run 46761437635 on `3373d30`, green on 2026-12-01 at 22:36 UTC. No scheduled run has appeared yet, so whether the schedule starts runs is still unconfirmed |
| A push to `master` deploys, and production serves the hello-world page | yes | The `production` workflow passes after each merge; `https://personal.r-lee-intl.workers.dev/` answers 200, `/no-such-page/`, `/404` and `/404.html` answer 404 with all 5 R-NFR-06 headers |
| The owner has reviewed the preview together with `docs/qa/M0.md` | yes | The owner closed M0 and started M1 on 2026-12-02 |

M0 closed on 2026-12-02, and M1 planning started (S1.0). `trace.enforcedMilestones`
already starts at `["M0"]` and no requirement belongs to M0 (ADR-0003), so closing M0 needs no
`gate-change` PR; the first one appends `"M1"` when M1 closes.

## Owner actions

| When | Action |
|---|---|
| After S0.3a merges | Turn on `test:fast` in `stop-gate.sh` (§6.7: one line, already there, commented out). **Done** by the owner in `de87495` |
| After S0.6b merges | Labels and merge settings, per `docs/ops/branch-protection.md` steps 2 and 4. **Done** (M0 close status) |
| Now (OD-7, OD-11) | 1. Create the agent account: a GitHub account of its own with the **Write** role on the repository (Settings → Collaborators), a classic token with the `repo` and `workflow` scopes (fine-grained tokens can't reach a repository the account only collaborates on; the account reaches this repository alone), and agents' `gh` and `git` signed in with that token instead of the owner's. **Done** 2026-12-05: `agent-tenx` is a collaborator with the Write role, and a `claude-tenx` session signs in and authors commits as `agent-tenx` |
| Now (OD-11) | 2. Create the branch ruleset (Settings → Rules → Rulesets → New branch ruleset): name `master`; Active; bypass list Repository admin, Always allow; target the default branch; Restrict deletions, Require linear history, Require a pull request before merging (1 approval, dismiss stale approvals, review from Code Owners), Require status checks to pass (`gauntlet` from GitHub Actions, branches up to date), Block force pushes. Check: the next PR shows `gauntlet` as Required. **Done** 2026-12-05: ruleset 28785982, active; GitHub reports `current_user_can_bypass` `always` for the owner and `never` for `agent-tenx` |
| During S0.9a | The Cloudflare dashboard steps listed in S0.9a |
| At each milestone's close | Append it to `trace.enforcedMilestones` in a `gate-change` PR (ADR-0003) |

## Backlog

Decisions and work deferred by the owner. Each names what reopens it.

| Item | Context | Revisit when |
|---|---|---|
| Tidy up after going public | OD-7. The repository is public (checked 2026-12-05); branch protection moved to Owner actions (OD-11). Listed before going public and not confirmed since: check the tracked file under `.human/`; reword CLAUDE.md's "The owner does not read code" for job-market readers (unchanged on `master`); a README explaining the method (`README.md` exists; whether it explains the method is the owner's call). | The owner decides, at the latest before launch (M7) |
| A lasting footer tagline ("Verifiable by design.") | `footer.mockMarker` shows only while a build uses mock content, so it disappears at launch (S7.3, `SITE_ENV=production`). The owner keeps it as the marker's wording until then (decided 2026-12-03). A tagline on every page after launch needs its own string in `site.yml`, written by the owner, and a slice that adds it to the page shell. That changes the look of every page, so the owner reviews it on the preview, on every kind of page. | The owner decides, at the latest before launch (S7.3) |

## Design rules for M0

1. **Slices only add files.** Owner-controlled files (§2.4: `gates/`, `.github/`, `CODEOWNERS`,
   `CLAUDE.md`, `.claude/`, `docs/whitepaper.md`, `docs/requirements.yml`, `ledger/key.json`,
   `features/` and `lefthook.yml`) lock once they are on `master`. No slice edits one that an earlier slice merged.
   Every shared structure is therefore designed for the final site when it is created. In
   particular, S0.1's CI workflow already supports everything later slices need.
2. **One manifest per gate.** Each gate is declared by one file in `gates/gauntlet/` that holds
   its CI order, its command, whether it blocks, and when it runs. `pnpm gauntlet` and the single
   CI job run every manifest in order, write `reports/gates/<id>.json`, keep going after a
   failure, and exit non-zero at the end if any blocking gate failed (OD-2). A new gate is a new
   file, and the CI workflow never needs to change (ADR-0002). A gate built on tests (G-UNIT,
   G-KAT, G-GOLD, G-BDD and the like) runs a whole test directory, so later slices extend it by
   adding test files, never by editing its manifest.
3. **Gate logic is owner-controlled** (OD-1). Gate scripts live in `gates/scripts/` and their
   tests in `gates/tests/`, so weakening a gate after merge needs the owner's `gate-change` PR.
4. **A gate's self-test is its failing test.** Each gate's slice adds a known-bad patch to
   `gates/selftest/`, builds the gate test first and then the gate, and proves the patch once:
   one red `--only` run with the patch applied ("How each slice is built"). G-SELF then keeps proving it
   (P1, P3). Patch names say which gate must catch them, a convention fixed in
   ADR-0002. Patches add new files where they can, so they keep applying as the code grows.
5. **Feature files lock on merge.** M0 scenarios describe behavior that stays true after M1
   replaces the hello-world page.
6. **No owner words.** M0 pages show only mock copy from `src/content/_mock/site.yml`
   (`mock: true`). Tests read expected strings from that file or assert on structure (§2.3).

## How each slice is built

These rules apply to every slice, whether it is built alone or stacked on another. They follow CLAUDE.md; the faster loop was approved by the owner
on 2026-11-30.

- **Read first:** whitepaper §2, §6.7 and every §6 subsection the slice's gates touch; the
  slice's section, "Design rules for M0", Assumptions and Coverage check in this file; and
  ADR-0001 (pinned versions), ADR-0002 (manifest, report, patch-name and workflow contracts),
  ADR-0004 (`thresholds.json`) and ADR-0005 (the shared file listing, and suppressions).
- **Build only what the slice lists under "Adds".** Install the ADR-0001 versions. For any tool
  installed, check its current official documentation (§0.7) and record the exact version in the
  PR. Files under `gates/` lock on merge, so make them complete for every later use this plan
  describes. Settings that define a gate live in `gates/` or are checked against it
  (ADR-0002 §7).
- **Self-test, once per patch.** Write the gate's self-test patch, then the gate test (failing
  tests before the code; show the failing run), then the gate. Prove the patch once, in the main
  checkout: apply it, run `node gates/run.mjs --only <gate>`, confirm the gate fails, and
  revert, in one command that reverts even if the run crashes:

  ```sh
  git apply gates/selftest/<patch> && (trap 'git apply -R gates/selftest/<patch>' EXIT; node gates/run.mjs --only <gate>)
  ```

  That single red result is the evidence. A gate that reads commits rather than files (G-HUMAN)
  gets a local commit inside the same command, undone before it ends and never pushed. There is
  no "patch gets through before the gate exists" run, no fresh worktree or fresh install, no
  temporary apply and revert commits (on locked files or any other), and no pushing patches or
  watching CI for them. Never end a turn with a patch applied.
- **G-SELF (S0.8) is the standing proof.** It applies and runs every patch in `gates/selftest/`
  nightly and on `gate-change` PRs (OD-8). Once it lands, a slice only adds its patch and the one
  red `--only` result.
  Agents never run G-SELF locally unless the owner asks.
- **Inner loop:** only the tests the change touches, plus the pre-commit hook. One
  `pnpm gauntlet:quick` per slice, at the end, in the main checkout: every gate but G-LH and the
  browser gates. CI runs every gate on the PR (ADR-0059).
- **Evidence:** each exit criterion goes in a table in the PR, with its result and proof: the red
  `--only` run for a self-test patch, the final local `gauntlet:quick` for the rest. Never wait on, poll
  or watch GitHub CI: push, open the PR and move on. The owner reads CI at review.
- **Targets, reported in every PR:** agent time on the slice (aim under 1 hour) and
  `gauntlet:quick` time (aim under 1 minute). If a slice runs over
  either, the PR says why.
- **Spec silent or ambiguous:** choose the simplest option, write an ADR and list it under
  Assumptions. Sources disagree: follow the higher one and list it under Spec conflicts.
- **PR text:** whitepaper Appendix C, plus Spec conflicts and a "Decisions you're locking in"
  list at the top. Put anything that starts with `@` in backticks, so GitHub doesn't notify a
  real user.
- **Status table:** the slice's own row says "in review (PR #n)"; also mark any slice merged
  since the last update "done".
- **Done** when a commit passes the pre-commit hook and `pnpm gauntlet:quick` is green: push, fill in the PR
  description and mark it ready.

## Slices

### S0.1 Scaffold, script contract and CI

- **Gates:** G-TYPE, G-LINT
- **R-IDs:** none
- **Adds:**
  - `package.json` with pinned pnpm and Node LTS, and the scripts `fix`, `lint` and `typecheck`
    (§6.7), plus `build`, `test` and `gauntlet`. `test` runs Vitest as a plain runner; its gates
    come in S0.3a. Also `pnpm-lock.yaml`.
  - `astro.config.mjs` (static output); `tsconfig.json` with `strict`,
    `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`; `src/pages/index.astro`
    (a placeholder with no copy).
  - `biome.json` with `noExplicitAny`, `noNonNullAssertion`, `noFocusedTests`, `noSkippedTests`
    and cognitive complexity ≤ 10. Warnings fail.
  - `vitest.config.ts`, which includes `gates/tests/`.
  - `gates/run.mjs` (the gauntlet runner, design rule 2), and `gates/gauntlet/` manifests for
    G-TYPE and G-LINT.
  - `.github/workflows/gauntlet.yml`, complete for all of M0 because it locks on merge:
    - Triggers: pull requests (opened, synchronize, reopened, labeled, unlabeled, edited), so a
      label or description change re-runs it; pushes to `master`.
    - Permissions: read contents, read actions (the ratchet reads `master`'s artifacts, S0.6a) and
      read pull requests. The job gets the workflow's token.
    - One job, `gauntlet`, with full history: Node and pnpm at the versions pinned in
      `package.json`; two caches under `.cache/`: tool downloads such as Playwright browsers
      (`.cache/tools/`, keyed by the lockfile and `gates/`) and incremental state such as
      Stryker's file (`.cache/state/`, restored from the branch, then from `master`); the
      runner, `node gates/run.mjs`, called directly because `package.json` is not
      owner-controlled (`pnpm gauntlet` runs the same command; ADR-0002); then upload `reports/`
      whether it passed or failed.
    - Gates read the PR's labels and description from the event file GitHub provides.
    - Tools (Playwright browsers, gitleaks) are installed by gate commands, so no later slice
      needs a workflow step.
  - `docs/adr/0001-stack.md`: every §4.1 tool at an exact version, checked against current
    documentation (§0.7).
  - `docs/adr/0002-gauntlet.md`: the design rules above; the manifest, report and patch-name
    formats; the workflow contract; the snapshot and baseline paths; how gate-defining tool
    settings are pinned (see Assumptions).
- **Feature files:** none. Stop-hook scenarios land in S0.10, once BDD exists.
- **Self-test patches:** G-LINT: add a test with `.skip` (§6.4). G-TYPE: add a file with a type
  error (stand-in).
- **Exit criteria:**
  - On a clean clone, `pnpm install`, `fix`, `lint`, `typecheck` and `build` all pass.
  - The Stop hook blocks a deliberate type error and a deliberate lint error, then lets the
    turn end once they are fixed. The hook output is in the PR.
  - CI runs G-TYPE and G-LINT and is green. Each patch, pushed on its own, turns the `gauntlet`
    check red. With both pushed together, the run reports both gates as failed. Run links are
    in the PR.
  - Adding a label to the PR re-runs the check (run link in the PR).

### S0.2a Traceability and thresholds

- **Gates:** G-TRACE
- **R-IDs:** none. G-TRACE reads all 51.
- **Uses:** `docs/requirements.yml` (locked on `master`) and ADR-0003 (accepted in v0.5). This
  slice changes neither.
- **Adds:**
  - `gates/thresholds.json`, complete now because it locks on merge:
    - every numeric pass/fail limit in §3 and §6: file and function size, cognitive complexity,
      property-test runs, coverage, mutation score per area, visual difference, Lighthouse
      (R-NFR-01, R-NFR-05), JS budgets (R-NFR-02, R-ASC-09), the frame benchmark's failure limit
      and target (R-ASC-09, G-BENCH), frame rate (R-ASC-04), flashes per second (R-ASC-06),
      text contrast (R-NFR-04), and the experiment's limits (R-EXP-01, E4);
    - each with its direction (`min` or `max`), so the ratchet knows which way is stricter;
    - `trace.enforcedMilestones: ["M0"]` (ADR-0003) and `mock.enforceOnRepo: false` (G-MOCK,
      turned on in S7.2).
  - `gates/scripts/trace.ts`, its tests in `gates/tests/`, and the G-TRACE manifest.
- **Feature files:** none.
- **Self-test patches:** G-TRACE: add a requirement with `milestone: M0` and no scenario (§6.4).
- **Exit criteria:**
  - G-TRACE's tests show it fails on each case in ADR-0003 decision 3: an `@R-…` tag that isn't
    in `requirements.yml`; an enforced requirement with no scenario; a missing field, a
    duplicate ID, an unknown milestone, or a wrong `total`.
  - On the current repo it passes and reports 0/51 covered.
  - A test checks that every limit listed above has an entry in `thresholds.json` with a
    direction.
  - The patch makes G-TRACE fail. CI runs the gate. Its own tests run locally until G-UNIT
    lands in S0.3a.

### S0.2b Source scanners

- **Gates:** G-CODESIZE, G-SUPPRESS
- **R-IDs:** none
- **Adds:**
  - `gates/scripts/codesize.ts` (file and function lengths in `src/lib/**`, measured with the
    TypeScript parser) and `gates/scripts/suppress.ts`, with tests in `gates/tests/`.
  - Manifests for both gates.
- **Feature files:** none.
- **Self-test patches:** G-SUPPRESS: add `@ts-ignore` without an ADR reference (§6.4), and the
  `@ts-expect-error` form the pre-commit hook's `pnpm fix` turns it into (stand-in, ADR-0005).
  G-CODESIZE: add a 41-line function under `src/lib/` (stand-in).
- **Exit criteria:**
  - G-CODESIZE reads its limits from `thresholds.json`: a test that lowers a limit in a copy of
    the file makes a passing fixture fail.
  - G-SUPPRESS fails, with one test each, on `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`,
    every `biome-ignore` form, `v8`/`c8`/`istanbul` ignore comments and `stryker disable`
    comments that have no `ADR-NNNN` reference on the same line.
  - Each patch makes its gate fail.

### S0.3a Sample library, unit, known-answer and coverage tests

- **Gates:** G-UNIT, G-KAT, G-COV
- **R-IDs:** none
- **Adds:**
  - A sample library, written test first, that later milestones reuse:
    - `src/lib/crypto/hex.ts`: bytes to and from hex.
    - `src/lib/crypto/hash.ts`: SHA-256 to hex through `@noble/hashes`.
    - `src/lib/chain/pow.ts`: leading-zero-bit count and the difficulty check.
    - `src/lib/crypto/bits.ts`: the hash bits as a grid of text, most significant bit first
      (the §4.4.4 text form).
  - Tests:
    - `tests/unit/` and `tests/property/` (`fast-check`; run counts come from `thresholds.json`).
    - `tests/kat/` with NIST CAVP SHA-256 short-message vectors, and RFC 8032 §7.1 Ed25519
      vectors run against `@noble/curves`. G-KAT's manifest runs everything under `tests/kat/`,
      so the JCS vectors (S2.1) are new files, not a manifest change.
  - V8 coverage with thresholds from `thresholds.json` and the repo-wide scope fixed now.
  - The script `test:fast` (§6.7: unit tests related to changed files, under 30 s).
  - Manifests for the three gates.
- **Feature files:** none. This is library code with nothing a visitor sees; the tests are the
  spec.
- **Self-test patches:**
  - §6.4: G-UNIT: change `<` to `<=` in the proof-of-work check.
  - Stand-ins: G-KAT: the SHA-256 wrapper hashes a trimmed input. G-COV: an untested branch
    in `src/lib/`.
- **Exit criteria:**
  - The PR names a commit in its history where the new tests fail (P3).
  - The G-UNIT report shows every property test ran at least 1,000 cases.
  - Coverage on `src/lib/**` is at least 98% for lines, branches and functions, and at least
    90% repo-wide.
  - The SHA-256 and Ed25519 known-answer tests pass.
  - On the machine that runs the Stop hook, `test:fast` after a change to one library file
    finishes in under 30 s. The timed output is in the PR.
  - Each patch makes its gate fail.

### S0.3b Mutation and golden tests

- **Gates:** G-MUT, G-GOLD
- **R-IDs:** none
- **Adds:**
  - `gates/stryker.config.json` (mutates `src/lib/**`, with its incremental file in `.cache/`)
    and `gates/equivalent-mutants.md` (format only, no entries).
  - `gates/scripts/mutation-score.ts`:
    - scores per area against `thresholds.json`; code under `src/lib/` outside the five §6.1
      areas (for example `src/lib/content/`) uses the lower score, 80;
    - fails when a `stryker disable` comment has no matching entry in `equivalent-mutants.md`
      (§2.4).
  - `tests/golden/`: bit-grid snapshots. G-GOLD's manifest runs everything under
    `tests/golden/`, so fingerprints (S2.7) and ASCII frames (S3.1) are new files.
  - `gates/scripts/snapshots.ts`, run by G-GOLD and G-VIS: changing or deleting an existing
    snapshot or visual baseline needs the `snapshot-update` label and a one-line reason per file
    in the PR description. Adding a new one doesn't.
  - The script `test:mut`. Manifests for both gates.
- **Feature files:** none.
- **Self-test patches:**
  - §6.4: G-MUT: delete the assertions from the proof-of-work tests.
  - Stand-in: G-GOLD: `Math.random()` in the bit grid.
- **Exit criteria:**
  - The mutation score for `crypto` and `chain` is at least 90.
  - A second CI run with no source change reuses the cached incremental result. The G-MUT
    report shows the reused mutants.
  - A changed snapshot without the label fails G-GOLD, and passes with the label and a reason.
  - A `stryker disable` comment without an entry in `equivalent-mutants.md` fails G-MUT.
  - Each patch makes its gate fail.

### S0.4a Acceptance and no-JS on hello world

- **Gates:** G-BDD, G-NOJS
- **R-IDs tagged early** (G-TRACE enforces them when M1 closes): R-CNT-02, R-CNT-09, R-NFR-04
- **Adds:**
  - The hello-world page, `src/pages/index.astro` and `src/pages/404.astro`, with `lang`, a
    title, a main landmark and a heading. All text, including the mock marker in the footer,
    comes from `src/content/_mock/site.yml` through a minimal loader (`src/lib/content/site.ts`).
  - `playwright.config.ts`: Chromium, WebKit and Firefox against the built site, served by a
    local static server that answers unknown addresses with the 404 page and status 404 (ADR-0008).
    S0.9a switches it to `wrangler dev` with the deploy config.
  - `tests/bdd/steps/` and `tests/e2e/nojs.spec.ts`.
  - `gates/scripts/routes.ts`: finds routes in `dist/`, for G-NOJS, G-A11Y, G-JS and G-HEADERS.
    It handles every route shape in R-CNT-02 now, because it locks on merge.
  - The `test:bdd` script and manifests.
- **Feature files:** `features/site/baseline.feature`
  - `@R-CNT-09` Scenario: The home page shows its main content without JavaScript
  - `@R-NFR-04` Scenario: Pinch zoom is never disabled
  - `@R-CNT-02` Scenario: An unknown address answers with status 404
- **Self-test patches** (stand-ins): G-BDD: the home page renders an empty main. G-NOJS: the
  home content is rendered only by client JS.
- **Exit criteria:**
  - The scenarios pass in all three engines.
  - With JavaScript disabled, G-NOJS finds the main content on every route in `dist/`.
  - G-TRACE reports 3/51.
  - Each patch makes its gate fail.

### S0.4b Accessibility and visual regression

- **Gates:** G-A11Y, G-VIS
- **R-IDs:** none. R-NFR-04's first scenario landed in S0.4a.
- **Adds:**
  - `tests/e2e/a11y.spec.ts`: axe on every route, in light and dark, at 375 and 1280 px.
  - `tests/e2e/visual.spec.ts`, with baselines generated in the CI container and the pixel
    limit from `thresholds.json`.
  - Manifests for both gates.
- **Feature files:** none.
- **Self-test patches:** §6.4: G-A11Y: add an `<img>` without `alt`. Stand-in: G-VIS: change a
  color.
- **Exit criteria:**
  - axe finds 0 violations on every route, in both themes, at both widths.
  - The baselines are committed, and a change above 0.1% of pixels fails G-VIS.
  - Each patch makes its gate fail.

### S0.5a Lighthouse and JS budgets

- **Gates:** G-LH, G-JS
- **R-IDs:** none. R-NFR-01 and R-NFR-02 get their scenarios with the M1 pages.
- **Adds:**
  - `gates/lighthouserc.json`: R-NFR-01 assertions, from `thresholds.json`, for `/`, one post,
    `/work/`, `/chain/` and 404. Routes not yet in `dist/` are skipped.
  - `gates/size-limit.json`: R-NFR-02 budgets by page type, with each route's JS measured from
    `dist/`.
  - Manifests for both gates.
- **Feature files:** none.
- **Self-test patches** (stand-ins): G-JS: a client script on `/` imports a 50 KB dependency
  (stands in for the hero-island patch). G-LH: a large render-blocking script.
- **Exit criteria:** both gates pass on hello world; `reports/gates/G-LH.json` and
  `reports/gates/G-JS.json` list by name the routes they skipped; each patch makes its gate fail.

### S0.5b HTML, links and redaction

- **Gates:** G-HTML, G-LINK, G-REDACT
- **R-IDs:** none. R-CNT-08 gets its scenarios with the M1 work pages.
- **Adds:**
  - `gates/htmlvalidate.json`. linkinator checks internal links on PRs; S0.8 schedules the
    weekly external report.
  - `gates/scripts/redact.ts`: collects the org names whose `orgVisibility` is `redacted`
    (the default, D-10) from real and mock work entries, and searches every file in `dist/`
    byte for byte, source maps included. A byte search can't see a name drawn into an image's
    pixels, so the OG images (S2.10) carry their input text in PNG metadata (Assumptions).
  - `src/content/_mock/work/<slug>.md`: one mock work entry (`mock: true`) with a fictional
    redacted org, so G-REDACT has something to find.
  - Manifests for the three gates.
- **Feature files:** none.
- **Self-test patches:**
  - §6.4: G-REDACT: put the mock redacted org name into a page.
  - Stand-ins: G-HTML: a duplicate `id`. G-LINK: a link to a missing page.
- **Exit criteria:** all three gates pass on hello world; G-REDACT's tests show it finds the
  name in HTML, JSON, XML, source maps and image metadata; each patch makes its gate fail.

### S0.5c Supply chain

- **Gates:** G-SECRETS, G-DEPS
- **R-IDs:** none
- **Adds:**
  - gitleaks at a pinned version with a verified checksum, run over the PR's commits. Its
    allowlist covers `gates/selftest/` and the five RFC 8032 test keys in G-KAT's Ed25519
    vectors, by exact value (ADR-0012).
  - `gates/scripts/deps.ts` (whitepaper §6.1, v0.7.1):
    - `pnpm audit` finds 0 high or critical vulnerabilities in any package.
    - Every package whose code reaches visitors (what client-side code imports, and the
      packages they bring with them) has a license `gates/licenses.json` allows: MIT, ISC, BSD,
      Apache-2.0, 0BSD and BlueOak-1.0.0, OFL for named font packages, and public domain or CC0
      for named data packages. Licenses of build and test tools are reported, not gated.
    - Every package in `package.json` is named in an ADR.
  - Tests and manifests.
- **Feature files:** none.
- **Self-test patches** (stand-ins): G-SECRETS: commit a fake API key. G-DEPS: add a
  dependency that no ADR names, and, separately, a client script that ships an MPL-2.0 package.
- **Exit criteria:** both gates pass, and each patch makes its gate fail.

### S0.6a Ratchet and label rules

- **Gates:** G-RATCHET
- **R-IDs:** none
- **Adds:**
  - `gates/scripts/ratchet.ts`:
    - No threshold in `thresholds.json` is looser than `master`'s, judged by its direction.
      `trace.enforcedMilestones` only grows, and `mock.enforceOnRepo` never goes back to `false`.
    - Measured coverage and mutation scores are not below `master`'s latest recorded scores,
      taken from `master`'s CI artifacts (ADR).
  - `gates/scripts/labels.ts`, run by G-RATCHET: the §6.3 label rules. A PR carries at most one
    of the three labels, and:
    - `snapshot-update`: snapshot and baseline changes and the code that causes them, but no
      owner-controlled file;
    - `spec-change`: only `features/`, `docs/whitepaper.md`, `docs/requirements.yml`,
      `docs/plan.md`, `docs/adr/` and `SETUP.md`;
    - `gate-change`: only `gates/`, `.github/`, `CODEOWNERS`, `CLAUDE.md`, `.claude/`,
      `docs/adr/`, `package.json` and the lockfile.
  - Tests in `gates/tests/`, and the manifest.
- **Feature files:** none.
- **Self-test patches:** G-RATCHET: lower a coverage threshold (§6.4).
- **Exit criteria:**
  - G-RATCHET's tests show it fails when a `max` limit rises, a `min` limit falls,
    `trace.enforcedMilestones` shrinks, `mock.enforceOnRepo` goes back to `false`, or a
    measured score drops below `master`'s.
  - The label tests cover each label's allowed paths and the one-label limit.
  - The patch makes G-RATCHET fail.

### S0.6b Ownership and human content

- **Gates:** G-HUMAN
- **R-IDs:** none
- **Adds:**
  - `gates/scripts/human.ts`: no commit in the PR that carries a Claude co-author trailer or
    another agent signature touches `src/content/**` outside `_mock/`, or `ledger/genesis.txt`.
  - `CODEOWNERS` with the §6.3 list; `src/content/_mock/` is left without an owner.
  - `.github/pull_request_template.md` (Appendix C).
  - `docs/ops/branch-protection.md`: the owner's steps for `master` (a PR with code-owner
    review, the `gauntlet` check required (OD-2), linear history, no force pushes) and the
    three labels to create.
  - Tests in `gates/tests/`, and the manifest.
- **Feature files:** none.
- **Self-test patches:** G-HUMAN: an agent-signed commit adds `src/content/posts/<slug>.md`
  (stand-in). The post in the patch is marked `mock: true` and is obviously not the owner's
  writing.
- **Exit criteria:**
  - G-HUMAN's tests show it flags agent-signed commits that touch `src/content/**` outside
    `_mock/` or `ledger/genesis.txt`, and passes the owner's commits.
  - The patch makes G-HUMAN fail.

### S0.8 Gate self-tests and schedules

- **Gates:** G-SELF
- **R-IDs:** none
- **Adds:**
  - `gates/scripts/selftest.ts`: for each patch in `gates/selftest/`, works in a fresh worktree:
    1. Apply the patch.
    2. Commit it with an agent co-author trailer.
    3. Run the gate or gates the patch names and expect them to fail.
    - A patch that no longer applies counts as a G-SELF failure.
    - So does any gate in `gates/gauntlet/`, other than G-SELF, that has no patch.
  - The G-SELF manifest: it runs nightly and, inside the `gauntlet` check, on PRs labelled
    `gate-change` (OD-8). Other PRs and local runs report it skipped.
  - The script `gauntlet:nightly`: the full mutation run and G-SELF. The script
    `gauntlet:selftest`: G-SELF alone, on demand (OD-8).
  - `.github/workflows/nightly.yml`: runs `gauntlet:nightly` every night, plus the weekly
    external-link report, which never blocks.
- **Feature files:** none.
- **Exit criteria:**
  - G-SELF passes when run (`reports/gates/G-SELF.json`): all 25 patches present at this point
    make their gates fail. (S0.7, the gate report, comes after this slice.)
  - A test shows G-SELF fails, naming the gate, when a gate has no patch.
  - `pnpm gauntlet:nightly` passes locally, with its output in the PR.

### S0.7 Gate report

- **Gates:** none. This is the §6.5 aggregator.
- **R-IDs:** none
- **Adds:**
  - `gates/scripts/gate-report.ts`: renders `reports/gates/*.json` in the §6.5 format:
    - the overall result and gate count;
    - each gate's value and its change against `master`;
    - gates that didn't run on this PR (G-SELF, outside the PRs it runs on), shown as skipped
      with the reason;
    - the top 10 surviving mutants;
    - traceability as x/51;
    - visual diffs and the preview link.
  - `.github/workflows/gate-report.yml`: when the `gauntlet` workflow finishes, and again when
    Cloudflare's build check on the PR completes, creates or updates a single comment on the
    PR. The preview link is read from Cloudflare's PR comment or check run. It is the only
    workflow allowed to write to PRs.
  - Tests in `gates/tests/`, with fixture reports and a golden Markdown output.
- **Feature files:** none.
- **Self-test patches:** none (not a gate). Golden tests check its output.
- **Exit criteria:**
  - After two pushes, the PR has one comment, showing the second push's results.
  - With a gate patched to fail, the comment shows FAIL and that gate's name (run link in the
    PR).
  - The gate count in the comment equals the number of manifests in `gates/gauntlet/`.
  - The preview line says "not configured" (Cloudflare is connected in S0.9a).

### S0.9a Hosting and security headers

- **Gates:** G-HEADERS
- **R-IDs tagged early:** R-NFR-06
- **Hosting:** Cloudflare Workers Static Assets, built and deployed by Cloudflare's Git
  integration (Workers Builds), as D-5 says. Not Pages. GitHub has no deploy workflow and holds
  no Cloudflare secrets.
  - Each push to `master` builds and deploys to production.
  - Each push to any other branch builds a preview. Cloudflare posts the preview URL on the PR,
    as a comment and as a check run, and the gate report (S0.7) links it.
  - Cloudflare builds its own copy of each commit. G-REPRO (S0.9b) is what shows that copy
    matches the bytes the gauntlet checked.
- **Adds:**
  - `wrangler.jsonc`:
    - `name`, `compatibility_date`, and `assets` with `directory: "./dist"` and
      `not_found_handling: "404-page"`, which serves `404.html` with status 404.
    - No Worker script (`main`), so every response is a static asset and `_headers` applies
      to all of them.
    - The production branch cannot be set in this file. It is a dashboard setting (see the
      exit criteria).
  - `public/_headers`, which Astro copies into `dist/`. It sets the following on every path:
    a CSP without `unsafe-inline` for scripts, HSTS, `X-Content-Type-Options`,
    `Referrer-Policy` and `Permissions-Policy`.
  - `wrangler` as a pinned dev dependency. Workers Builds uses the version in `package.json`.
  - `gates/scripts/headers.ts` (G-HEADERS, a test on the deploy config):
    - every R-NFR-06 header is set for every path;
    - the CSP has no `unsafe-inline` for scripts;
    - `wrangler.jsonc` still serves `./dist` with no Worker script, because Cloudflare does not
      apply `_headers` to responses a Worker generates.
  - The acceptance tests switch to serving `dist/` with `wrangler dev` and this config, so the
    scenarios see the same headers and 404 handling as Cloudflare.
  - An ADR for hosting (D-5). It records Workers Static Assets through Git integration,
    `SITE_ENV=preview` until launch, and how Cloudflare's build gets the same Node and pnpm
    versions as CI.
  - `docs/ops/hosting.md`: the dashboard steps below.
  - Tests and the manifest.
- **Feature files:** `features/site/security-headers.feature`
  - `@R-NFR-06` Scenario: Every page is served with the required security headers
  - `@R-NFR-06` Scenario: The content security policy never allows inline scripts
  - `@R-NFR-06` Scenario: No page sets a cookie or loads a third-party script
- **Self-test patches** (stand-in): G-HEADERS: remove HSTS from `_headers`.
- **Exit criteria:**
  - **Dashboard steps the owner does**, also written in `docs/ops/hosting.md`. The slice
    cannot finish until they are done:
    1. On GitHub, install the "Cloudflare Workers & Pages" app with access to this repository,
       then authorize it for your own account. These are two separate steps.
    2. In the Cloudflare dashboard, under Workers & Pages, create a Worker by importing this
       repository. Give it the same name as `name` in `wrangler.jsonc`.
    3. Settings › Build: set the build command to `pnpm build`. Keep the default deploy command
       (`npx wrangler deploy`) and preview command (`npx wrangler preview`).
    4. Settings › Build › Branch control: the production branch is `master` (the default
       branch; the dashboard may not offer a choice), and tick "Enable Preview Builds".
    5. Settings › Build › Build variables and secrets: add `SITE_ENV` = `preview`. It stays
       `preview` until launch (S7.3), because a production build needs your `site.yml`. Node
       comes from `.node-version` in the repository, not from a dashboard variable (ADR-0021).
    6. Settings › Domains & Routes: keep `workers.dev` and previews on, so the PR comment carries
       a preview URL. Add no custom domain until S7.3.
    7. Add nothing to GitHub's secrets. None are needed.
  - This slice's own PR shows Cloudflare's build check and a preview URL, and the gate report
    links it.
  - On the preview, every page, the 404 page included, carries the R-NFR-06 headers (OD-4). If
    the 404 response lacks them, the slice stops and the owner decides.
  - G-HEADERS passes, and its patch makes it fail.
  - G-TRACE reports 4/51.
  - The owner has received the first gate report with a preview link (an M0 exit criterion).

### S0.9b Reproducible build

- **Gates:** G-REPRO
- **R-IDs tagged early:** R-NFR-08
- **Adds:**
  - `gates/scripts/repro.ts`: two clean builds in separate directories must be byte-identical,
    with any difference listed file by file.
  - `gates/repro-allowlist.json`: empty; only the owner approves entries.
  - Tests and the manifest.
- **Feature files:** `features/site/reproducible-build.feature`
  - `@R-NFR-08` Scenario: Two clean builds of the same commit are byte-identical
- **Self-test patches** (stand-in): G-REPRO: put the build time into a page (stands in for the
  fingerprint `Math.random()` patch).
- **Exit criteria:**
  - G-REPRO passes, and its patch makes it fail.
  - G-SELF, which runs because this PR changes `gates/`, shows all 27 M0 patches caught (an M0
    exit criterion).
  - G-TRACE reports 5/51.

### S0.10 Agent harness guidance

- **Gates:** none. This is the §6.7 guidance layer.
- **R-IDs:** none
- **Adds:**
  - `.claude/rules/crypto.md`, scoped to `src/lib/crypto/**` and `src/lib/chain/**`, carrying
    the §4.4 formats.
  - `.claude/rules/testing.md`, scoped to `tests/**`, `gates/tests/**` and `features/**`. It
    covers: test first; no `.skip`, `.only` or `.todo`; the snapshot rule; expected copy,
    accessible labels included, read from `site.yml` (OD-5).
  - `.claude/agents/verifier.md`: the §6.6 QA procedure, run in a fresh context as a black box,
    writing `docs/qa/M<n>.md`. It adds the OD-6 check: for each R-ID first tagged in an earlier
    milestone that this milestone extends, the new parts have tagged scenarios.
  - Steps that run `.claude/hooks/stop-gate.sh` against a temporary copy of the repo.
  - These files are new, so the lock doesn't apply to them (§2.4). If the guard hook blocks
    them anyway, the slice stops and the owner decides whether to run the session with
    `CLAUDE_HARNESS_UNLOCK=1` (§6.7).
- **Feature files:** `features/harness/stop-hook.feature`
  - `@harness` Scenario: A turn cannot end while there is a type error
  - `@harness` Scenario: A turn cannot end while there is a lint warning
  - `@harness` Scenario: A turn cannot end after a locked file was changed on the branch
  - `@harness` Scenario: A tree that already passed ends the turn without re-running the checks
- **Exit criteria:**
  - The PR links the current Claude Code documentation for rules and subagents, and each new
    file's frontmatter uses only fields that page lists (§0.7).
  - The scenarios pass.
  - `verifier.md` has one section for each §6.6 step and one for the OD-6 check.

### S0.11 M0 QA run

- **Gates:** none
- **R-IDs:** none
- **Runs:** the verifier (S0.10) runs §6.6 for M0 in a fresh context, against this PR's preview
  and the gate output. The agents that built M0 don't run it (P8).
- **Adds:** `docs/qa/M0.md`, with:
  - a result for each §6.6 step: pass, fail, or not applicable with the reason (for example,
    step 4 has no posts to verify in M0);
  - the adversarial cases tried against the M0 gates and pages;
  - the OD-6 check for R-CNT-02, R-CNT-09, R-NFR-04, R-NFR-06 and R-NFR-08, the IDs tagged
    early in M0;
  - surviving mutants, each either killed by a new test in a new slice or proposed for
    `gates/equivalent-mutants.md`, which is locked, so the owner adds it in a `gate-change` PR.
- **Feature files:** none.
- **Exit criteria:**
  - `docs/qa/M0.md` has a result for every §6.6 step and for the OD-6 check.
  - Every failure it lists has a new slice in this plan's Status table (§6.6 step 2).

### S0.12 Fix QA F1: preview 404s lose the security headers

- **Gates:** G-HEADERS, G-BDD
- **R-IDs:** R-NFR-06, R-CNT-02 (OD-4: the 404 headers are a hard requirement)
- **Failure:** on the preview, a request for an unknown address that isn't a browser navigation
  (`curl`, `fetch`, a crawler) gets a bare `Not found` with none of the 5 required headers.
  Browser navigations and production are correct. ADR-0025 assumed previews handle 404s like
  production. The gauntlet missed it because it runs against `wrangler dev` locally, never the
  deployed preview.
- **Owner decision:** OD-9. Previews are exempt; production is checked after every deploy.
  Cloudflare serves the 404 page and `_headers` on a preview only to requests with
  `Sec-Fetch-Mode: navigate`; its documentation (read 2026-12-01) neither describes this nor
  offers a setting for it.
- **Adds:**
  - A failing test first: the R-NFR-06 scenario "An unknown address requested by a non-browser
    client still carries every header" (`docs/qa/M0.md` Step 2), and a way to run the
    security-headers and baseline feature files against a deployed URL given as an environment
    variable.
  - A check that runs those scenarios against the production `workers.dev` address after each
    deploy to `master`: a new workflow, `.github/workflows/production.yml`. It is a new file, so it
    is created on the slice branch and locks when the owner merges it (§2.4); later changes to it
    are `gate-change`.
  - An ADR recording OD-9 and replacing ADR-0025's claim that previews handle 404s like
    production; `docs/ops/hosting.md` notes the exemption.
- **Exit criteria:**
  - The new scenario passes against production, and fails when pointed at a preview (showing the
    check would catch the same fault in production).
  - The production check runs after a deploy to `master` and fails if a header is removed.

### S0.13 Fix QA F2: Stop hook misses renamed or moved locked files

- **Gates:** the Stop hook (§6.7)
- **R-IDs:** none (`@harness`)
- **Failure:** `git mv` of `CLAUDE.md`, or of a feature file inside or out of `features/`,
  staged or committed, ends the turn with exit 0. Deleting the same files is caught.
- **Adds:**
  - A failing test first: the `@harness` scenario "A turn cannot end after a locked file was
    renamed or moved on the branch" (`docs/qa/M0.md` Step 2).
  - The Stop hook treats a rename or move of a locked file like an edit or deletion: one flag
    (`--no-renames`) in `changed_locked_paths`, `.claude/hooks/lib.sh` (ADR-0027).
  - `.claude/hooks/` is locked: the owner makes that change in a `gate-change` PR, merged before
    this slice's PR. The new scenarios go in a new feature file,
    `features/harness/locked-renames.feature`, so no locked feature file changes.
  - CI: G-RATCHET's label rules already check both sides of a rename; CI doesn't check the lock on
    unlabeled PRs (OD-7). No CI change.
- **Exit criteria:**
  - The new scenario fails before the change and passes after.
  - The existing `features/harness/stop-hook.feature` scenarios still pass.

### S0.14 Fix QA F3: long unbroken words overflow at 320 px

- **Gates:** G-BDD, G-A11Y
- **R-IDs:** R-NFR-04
- **Failure:** a 500-character word makes the page 8,008 px wide at 320 px in all 3 engines; a
  long URL makes it 453 px wide in Chromium and WebKit.
- **Adds:**
  - A failing test first: the R-NFR-04 scenario "A very long unbroken word does not make the page
    scroll sideways at 320 px", using mock copy under `src/content/_mock/` (`mock: true`). A new
    feature file, or an owner-approved addition to a locked one.
  - Wrapping rules in the site's stylesheet so long words and URLs break instead of overflowing.
- **Exit criteria:**
  - The scenario fails before the change and passes after, in Chromium, Firefox and WebKit.
  - G-VIS and G-A11Y stay green. Any baseline change carries the `snapshot-update` label and a
    reason.

### S0.15 Fix QA F4: the not-found page answers 200 at `/404`

- **Gates:** G-BDD, G-LINK
- **R-IDs:** R-CNT-02 (also R-NFR-05, due M1)
- **Failure:** `/404.html` redirects (307) to `/404`, which answers 200 with the not-found
  heading, on the preview and in production.
- **Adds:**
  - A failing test first: the R-CNT-02 scenario "The not-found page is never served with status
    200" (`docs/qa/M0.md` Step 2).
  - A fix so `/404` and `/404.html` never answer 200 (OD-10: fixed, not accepted).
- **Exit criteria:**
  - The scenario fails before the change and passes after, on the preview and in production.
  - G-HEADERS and the R-NFR-06 scenarios stay green.

### S0.16 Fix: `ws` advisory through `wrangler`

- **Gates:** G-DEPS
- **R-IDs:** none
- **Failure:** GHSA-37g9-w4hg-h9qr (high, published 2026-12-01) affects `ws@8.21.0`, which
  `wrangler` brings in through `miniflare`. G-DEPS fails on every run; no newer `wrangler` fixes it.
- **Adds:** a pnpm override to `ws@8.23.1` in `pnpm-workspace.yaml`, and ADR-0030.
- **Exit criteria:** G-DEPS passes, and the gates that run the site through `wrangler dev`
  (G-BDD, G-NOJS, G-HEADERS, G-LH) still pass.

## Coverage check

### Gates (§6.1): 29 total, 26 in M0

| Gate | Slice | Note |
|---|---|---|
| G-TYPE | S0.1 | |
| G-LINT | S0.1 | |
| G-CODESIZE | S0.2b | §8 doesn't place it (Assumptions) |
| G-SUPPRESS | S0.2b | §8 doesn't place it (Assumptions) |
| G-UNIT | S0.3a | |
| G-KAT | S0.3a | JCS vectors (S2.1) are new files the manifest already runs |
| G-COV | S0.3a | |
| G-MUT | S0.3b | S0.8 schedules the nightly full run |
| G-GOLD | S0.3b | §8 doesn't place it. Fingerprints (S2.7) and ASCII frames (S3.1) are new files the manifest already runs |
| G-BDD | S0.4a | |
| G-TRACE | S0.2a | |
| G-A11Y | S0.4b | |
| G-VIS | S0.4b | "ASCII frozen at frame 0" applies from M3 |
| G-LH | S0.5a | Only `/` and 404 exist in M0; other routes are measured as they appear |
| G-JS | S0.5a | |
| G-HTML | S0.5b | |
| G-LINK | S0.5b | S0.8 schedules the weekly external report |
| G-NOJS | S0.4a | |
| G-CHAIN | **not M0**, S2.5 | Both its checks exist from S2.5: `chain:verify` (S2.4) and the append-only check (S2.5). OD-3 |
| G-MOCK | **not M0**, S1.1 | Proven on sample content under `tests/`; `mock.enforceOnRepo` turns on the repo check in S7.2 (R-CNT-10). OD-3 |
| G-HUMAN | S0.6b | Built in M0 (P1, §8 S1.1) |
| G-REDACT | S0.5b | Built in M0 (P1, §8 S1.6) |
| G-REPRO | S0.9b | §8 doesn't place it (Assumptions) |
| G-BENCH | **not M0**, S3.10 | Its pass condition measures the torus, which arrives in S3.2. OD-3 |
| G-DEPS | S0.5c | |
| G-SECRETS | S0.5c | |
| G-HEADERS | S0.9a | Lands with the deploy config it tests |
| G-RATCHET | S0.6a | Also runs the §6.3 label rules |
| G-SELF | S0.8 | |

### Self-test patches (§6.4): 14 total, 8 in M0

| Patch | Caught by | Slice | Target |
|---|---|---|---|
| Add `.skip` to a test | G-LINT | S0.1 | A new test file |
| Lower a coverage threshold | G-RATCHET | S0.6a | `gates/thresholds.json` |
| Delete the assertions from the proof-of-work tests | G-MUT | S0.3b | Tests of `src/lib/chain/pow.ts` |
| Change `<` to `<=` in the proof-of-work check | G-UNIT | S0.3a | `src/lib/chain/pow.ts` |
| Edit block 1 in the ledger | G-CHAIN | **not M0**, S2.5 | The fixtures ledger. S7.2 adds a second patch, as a new file, for the production ledger |
| Add a 50 KB dependency to the hero island | G-JS | **not M0**, S3.4 | The hero island |
| Add an `<img>` without `alt` | G-A11Y | S0.4b | A new page |
| Put a redacted org name into a page | G-REDACT | S0.5b | A new page, using the mock redacted org |
| Use `Math.random()` in fingerprint rendering | G-GOLD, G-REPRO | **not M0**, S2.7 | Fingerprint rendering |
| Remove the reduced-motion check | G-BDD | **not M0**, S3.4 | The island loop |
| Add a requirement ID with no scenario | G-TRACE | S0.2a | `docs/requirements.yml` |
| Add `@ts-ignore` without an ADR reference | G-SUPPRESS | S0.2b | A new source file |
| A production build that includes a `mock: true` post | G-MOCK | **not M0**, S1.1 | The sample content under `tests/` |
| A busy loop that pushes the torus frame past 8 ms | G-BENCH | **not M0**, S3.10 | The torus frame function |

### Stand-in self-tests in M0 (in addition to §6.4)

P1 requires every M0 gate to be proven to fail in M0. These 18 patches cover the 17 M0 gates
that §6.4 doesn't test in M0; G-DEPS has two, one for each check a patch can trip (the ADR check
and the license check). With the 8 above, all 25 M0 gates other than G-SELF have a patch. G-SELF
has none: it is what runs the patches.

| Gate | Stand-in patch | Slice |
|---|---|---|
| G-TYPE | A new file with a type error | S0.1 |
| G-CODESIZE | A 41-line function under `src/lib/` | S0.2b |
| G-KAT | The SHA-256 wrapper hashes a trimmed input | S0.3a |
| G-COV | An untested branch in `src/lib/` | S0.3a |
| G-GOLD | `Math.random()` in the bit grid | S0.3b |
| G-BDD | The home page renders an empty main | S0.4a |
| G-NOJS | Home content rendered only by client JS | S0.4a |
| G-VIS | A color change | S0.4b |
| G-LH | A large render-blocking script | S0.5a |
| G-JS | A 50 KB dependency in a client script on `/` | S0.5a |
| G-HTML | A duplicate `id` | S0.5b |
| G-LINK | A link to a missing page | S0.5b |
| G-SECRETS | A fake API key | S0.5c |
| G-DEPS | A dependency that no ADR names | S0.5c |
| G-DEPS | A client script on `/` that ships an MPL-2.0 package (license check) | S0.5c |
| G-HUMAN | An agent-signed commit adding a post outside `_mock/` | S0.6b |
| G-HEADERS | HSTS removed from `_headers` | S0.9a |
| G-REPRO | The build time written into a page | S0.9b |

G-SUPPRESS also has a stand-in, although §6.4 tests it: `@ts-expect-error` without an ADR
reference (S0.2b). Biome already fails G-LINT on the §6.4 `@ts-ignore` patch, but its safe fix,
which the pre-commit hook's `pnpm fix` applies, rewrites it into this form, which only G-SUPPRESS
catches (ADR-0005).

M0 patches in total: 27 (the 8 §6.4 patches, the 18 stand-ins in the table, and G-SUPPRESS's
extra stand-in). Present when G-SELF lands in S0.8, after S0.6b: 25 (all except G-HEADERS and
G-REPRO). S0.7 adds none. After S0.9b: 27.

### After M0

| Gate | Patch | Slice |
|---|---|---|
| G-MOCK | A production build of the sample content that includes a `mock: true` post (§6.4) | S1.1 |
| G-CHAIN | Edit block 1 in the fixtures ledger (§6.4) | S2.5 |
| G-CHAIN | Re-mine block 1 with a changed header and relink the chain, which only the append-only check catches (stand-in) | S2.5 |
| G-GOLD, G-REPRO | `Math.random()` in fingerprint rendering (§6.4) | S2.7 |
| G-JS | A 50 KB dependency in the hero island (§6.4) | S3.4 |
| G-BDD | Remove the reduced-motion check (§6.4) | S3.4 |
| G-BENCH | A busy loop that pushes the torus frame past 8 ms (§6.4) | S3.10 |
| G-CHAIN | Edit block 1 in the production ledger (§6.4, a new file) | S7.2 |

The fixtures ledger stays for tests after S7.2 (§4.2), so the S2.5 patch keeps applying.

## Spec conflicts

- **Per-post `math` flag** (resolved by S1.5c, found 2026-12-04). Spec 0.8.1 (R-CNT-01, R-CNT-07, ADR-0039)
  renders math on every post with no flag, but `postSchema` in `src/lib/content/collections.ts`
  still has `math: boolean` and `src/content/_mock/posts/math-sampler.md` sets `math: true`. The
  whitepaper wins: S1.5c removed the flag from both, and a post that still sets it fails the build.

Resolved by whitepaper v0.8.3 (the `spec-change/after-faster-gauntlet` PR), as listed in PR #28's
Spec conflicts:

- §6.1's G-BDD row said every scenario runs in Chromium, WebKit and Firefox; scenarios that open
  no browser run in Chromium only (ADR-0059).
- §6.1's first line said `pnpm gauntlet` runs the gates "in the same order as CI"; CI runs three
  jobs side by side.
- Appendix B asked for `pnpm gauntlet` locally, against §6.7, CLAUDE.md and this plan's
  `gauntlet:quick`.
- OD-7 said the repository is private; it is public.
- OD-8 gave G-SELF as about 7 minutes locally and 9 in CI; it now gives measured runs.
- ADR-0002's "Amended by" line didn't name ADR-0059.

Earlier conflicts: none open. Whitepaper v0.6 and `requirements.yml` (commit `f80c992`) resolved all 17 conflicts
from the M0 plan audit. The v0.6 changelog summarizes them.

## Spec changes applied in v0.6

All 26 proposed changes were applied as written, checked against the v0.6 diff: W1 to W21 in
`docs/whitepaper.md`, R1 to R5 in `docs/requirements.yml`, plus the version, date and
changelog line. The full list, with the v0.5 text each change replaced, is in this file at
commit `20f4d26`.

## Assumptions

Each assumption has its ADR, or the slice where its ADR will be written.

- **Requirements schema and G-TRACE scope** (ADR-0003, accepted in v0.5): the fields are `id`,
  `title`, `summary` and `milestone`.
  - Milestones come from §8. NFRs, which §8 doesn't place, are M1, R-NFR-06 included.
  - No R-ID is M0.
  - G-TRACE only checks tags shaped like `@R-…`. Other tags, such as `@harness`, are free.
- **Additive slices, gate manifests and a single CI job** that runs every gate, with results in
  `reports/gates/` (OD-2, ADR-0002, S0.1).
- **Gate logic in `gates/scripts/` and `gates/tests/`** (OD-1, ADR-0002, S0.1). BDD step
  definitions stay in `tests/bdd/steps/`: they grow with every slice, so locking them would
  turn each new step into a `gate-change`. §2.4 forbids weakening them, and G-BDD's patches and
  the verifier check that they still catch failures.
- **Gate-defining tool settings are pinned.** §6.3 doesn't protect `package.json`,
  `tsconfig.json`, `biome.json` or the Vitest and Playwright configs, so an agent could weaken a
  gate there without touching a locked file. The strict TS flags, Biome rules, coverage scope
  and browser list live in `gates/` or are checked against it (ADR-0002, S0.1).
- **ADR-0001 pre-approves every §4.1 dependency** (P9, G-DEPS). Anything else needs its own ADR.
- **The sample library is hex, SHA-256, a proof-of-work check and a bit grid** (ADR-0006),
  not hex alone. This gives three §6.4 patches a real target in M0, and M2 reuses the code
  instead of throwing it away.
- **M0 has 18 slices.** §8's S0.2, S0.3, S0.4, S0.5, S0.6 and S0.9 are split, and S0.11 is
  added, to keep each PR near P7's 400-line target. G-REPRO moved out of hosting because the two
  are unrelated.
- **OG images carry their text in PNG metadata** (ADR in S2.10), so G-REDACT's byte search covers
  them as R-CNT-08 requires. The metadata is fixed for the same input, so G-REPRO still holds.
- **S0.8 runs before S0.7** (owner decision, 2026-11-30), although §8 lists S0.7 first. §8
  lists M0's contents and sets no order, and neither slice needs the other's code. Running G-SELF
  first means every later patch is proven by it, and the gate report has a real G-SELF to show.
- **G-DEPS has two patches** (owner decision, 2026-11-30): one for the ADR check, one for the
  license check (whitepaper v0.7.1). One patch trips only one check, so the second is what keeps
  the license check proven.
- **Gate placements §8 doesn't make:** G-CODESIZE and G-SUPPRESS (S0.2b), G-GOLD (S0.3b),
  G-REPRO (S0.9b) and G-CHAIN (S2.5). Each slice's PR records its placement.
- **`thresholds.json` holds every numeric pass/fail limit in §3 and §6, each with a direction**
  (S0.2a). Constants that define data formats (the 16 proof-of-work bits, the 160-character
  summary, the 1200×630 OG image, the Bloom filter's 1%) stay in code and its tests.
- **G-SUPPRESS also covers coverage and mutation suppressions** (`v8`/`c8`/`istanbul` ignore,
  `stryker disable`). Otherwise they would silently widen excludes, which §2.4 forbids. It also
  covers html-validate's disable comments and `gitleaks:allow`, which switch off G-HTML and
  G-SECRETS the same way. Each reference must name an ADR in `docs/adr/` (ADR-0005).
- **G-CODESIZE measures what the spec leaves open as follows** (ADR-0005): physical lines; every
  function with a body, nested ones included; and `src/lib/` holds only JavaScript, TypeScript
  and JSON, so a file the gate can't measure fails it.
- **G-COV's "whole repo" means the TypeScript and JavaScript under `src/`, `scripts/` and
  `gates/scripts/`**, excluding type declarations, tests, config and generated files (ADR-0006).
  It is fixed in S0.3a, because excludes may never widen later.
- **Mutation score outside the five areas.** Code under `src/lib/` outside `crypto`, `chain`,
  `ec`, `ascii` and `bloom` uses the lower §6.1 score, 80 (ADR-0007).
- **The snapshot rule covers changes, not additions.** Changing or deleting a golden snapshot
  needs the `snapshot-update` label; adding one doesn't. Otherwise a PR that adds a page
  with its feature file would need the label, and §6.3 bars owner-controlled files, feature
  files included, from `snapshot-update` PRs (ADR-0007).
- **G-RATCHET enforces the §6.3 label scopes** (ADR in S0.6a). §6.1 names no gate for them, and
  they guard the same thing: gates and thresholds changing by the back door.
- **G-SELF runs nightly and on `gate-change` PRs** (OD-8, ADR-0017), not on other PRs that
  change `gates/`, and locally only when the owner asks (`pnpm gauntlet:selftest`).
- **G-LH and G-JS measure the routes that exist in `dist/`.** Their reports list the routes they
  skipped, so missing routes are visible (S0.5a).
- **Acceptance tests serve `dist/` the way Cloudflare does.** From S0.4a, a static server with a
  404 page (ADR-0008); from S0.9a, `wrangler dev` with the deploy config (ADR in S0.9a).
- **The ratchet's measured baselines come from `master`'s CI artifacts** (ADR in S0.6a).
- **Hosting:** Cloudflare Workers Static Assets, built and deployed by Cloudflare's Git
  integration, with no GitHub secrets (D-5). Every build uses `SITE_ENV=preview` until launch,
  because production builds need the owner's `site.yml`. Cloudflare builds its own copy of each
  commit, so G-REPRO is what ties the deployed bytes to the ones the gauntlet checked (ADR in
  S0.9a).
- **G-MOCK builds only the sample site.** The repository holds no real content; the publication
  gate checks the owner's real candidate (ADR-0077, which removed `mock.enforceOnRepo`).
- **M0 copy is mock only** (`src/content/_mock/site.yml`). The full fallback and production
  rules (R-CNT-10) and G-MOCK arrive in S1.1.
- **Vitest arrives in S0.1 as a plain runner** so that S0.2a can work test first. Until G-UNIT
  lands in S0.3a, the gate scripts' tests run locally only.
