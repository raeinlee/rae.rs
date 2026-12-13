<!-- gauntlet-gate-report -->
## Gauntlet: PASS (23/24 passed, 1 skipped)

**Skipped:** G-SELF Gate self-test: G-SELF runs nightly and on PRs labelled gate-change (OD-8); run it now with `pnpm gauntlet:selftest`.

| Gate | Result | Value | vs master |
|---|---|---|---|
| G-TYPE Types | pass | — | — |
| G-LINT Lint and format | pass | — | — |
| G-CODESIZE Code size | pass | largest file 71/300 lines, longest function 14/40 lines | ±0 |
| G-SUPPRESS No silent suppressions | pass | 6 suppressions, all with an ADR | ±0 |
| G-UNIT Unit and property tests | pass | 1098/1098 tests passed; 14 properties, fewest cases 1000 | tests +8, passed +8 |
| G-KAT Known-answer tests | pass | 92/92 tests passed | ±0 |
| G-COV Coverage | pass | src/lib 100% lines, 100% branches, 100% functions; repo 98.54% lines, 92.72% branches, 98.37% functions | coverage.repo.lines +0.3 |
| G-MUT Mutation testing | pass | crypto 97.44, chain 100, other 100; 171 mutants, 2 not killed | mutation.crypto +1.29 |
| G-GOLD Golden outputs | pass | 5/5 tests passed; no golden snapshot changed | ±0 |
| G-BDD Acceptance | pass | 3 scenario(s) in chromium, firefox, webkit | ±0 |
| G-TRACE Traceability | pass | 4/51 | covered +1 |
| G-A11Y Accessibility | pass | 0 axe violations on 2 page(s), light and dark, 375 and 1280 px, in chromium, firefox, webkit | ±0 |
| G-VIS Visual regression | pass | 2 page(s), light and dark, 375 and 1280 px, in chromium, firefox, webkit match their baselines | ±0 |
| G-LH Lighthouse | pass | home: performance 100, LCP 602 ms, TBT 0 ms, CLS 0, SEO 100; 404: performance 100, LCP 602 ms, TBT 0 ms, CLS 0, SEO 100; skipped: post, work, chain | ±0 |
| G-JS JS budgets | pass | / 0.41 kB, /404.html 0.00 kB; skipped: posts, work, about, chain, verify, key, search | largestBytes +410 |
| G-HTML HTML validity | pass | 2 page(s), 0 problems | ±0 |
| G-LINK Links | pass | 0 internal link(s) on 2 page(s), 0 broken | ±0 |
| G-NOJS Works without JS | pass | 2 page(s) without JavaScript in chromium, firefox, webkit | ±0 |
| G-BOUNDARY Editorial boundary | pass | 20 files under src/content/, 20 mock content files checked | — |
| G-REDACT Redaction | pass | 1 redacted org(s), 2 file(s) in dist/, 0 leaks | ±0 |
| G-DEPS Dependencies | pass | 0 shipped package(s), 0 high or critical advisories, 754 tool package(s) reported | ±0 |
| G-SECRETS Secrets | pass | 2 commit(s) since 475e1a8, 0 finding(s) | ±0 |
| G-RATCHET Ratchet and label rules | pass | thresholds against master; no scoped label | — |
| G-SELF Gate self-test | skipped | G-SELF runs nightly and on PRs labelled gate-change (OD-8); run it now with `pnpm gauntlet:selftest`. | — |

**Surviving mutants (top 10):**
- `src/lib/crypto/pow.ts:12` EqualityOperator: `bits <= target` (Survived)
- `src/lib/crypto/pow.ts:19` BlockStatement: `{}` (NoCoverage)

**Traceability:** 4/51 requirements covered

**Visual diffs:** none

**Preview:** not configured

Run: https://github.com/owner/repo/actions/runs/123
