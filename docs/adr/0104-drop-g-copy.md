# ADR-0104: G-COPY is dropped; the copy rule stays

- Status: Proposed in the `spec-change/drop-g-copy` PR. Accepted when the owner merges it.
- Date: 2026-12-14
- Change: spec-change
- Whitepaper: 0.15.0, §2.3, §3.1, §4.7, §6.1, §6.4, §8 (M2), §9 (D-17), §10
- Supersedes: ADR-0075 decisions 3 to 6 (G-COPY, its pseudo-localized builds, its look-alike
  alphabet, its patch and when it lands) and the "owner-approved allowlist" in its decision 2.
  Its decisions 1 and 2 (what editorial text and structural output are) stay.

## Context

G-COPY was to build the mock site twice with every editorial string pseudo-localized, then scan
`dist/`, the feeds and the JSON-LD for any readable word that was neither pseudo-localized nor on
an owner-approved structural allowlist in `gates/` (ADR-0075, R-CNT-12). E9 prototyped it.

The owner weighed it against engineering time on 2026-12-14:
- It would be M2's largest gate, and the only one that grows with the site: every new page with
  structural words needs allowlist entries, and each entry is a `gate-change` PR the owner
  merges. M4 alone was expected to add 10 to 20.
- It scans third-party output (KaTeX, Shiki, the feeds), so library upgrades would bring false
  positives.
- It guards a low-stakes risk. E9 found no hard-coded copy on `master`. The documents that matter
  most (posts, work entries, the log) are projected and hashed, so G-COPY never covered them; it
  covered only the site's chrome, which the owner reads in the private preview before each
  publication (§2.2).

Nothing executable depended on it: no test, feature file, step or gate script calls it, and none
of E9's design rules was implemented.

## Decision

The owner, 2026-12-14 (D-17 changed):
1. G-COPY is dropped before it is built. Its §6.1 row and §6.4 patch row are removed.
2. R-CNT-12 (copy coverage) is removed from §3 and `docs/requirements.yml`. Its ID is not
   reused.
3. **The rule stays** (§2.3): every word a visitor can read or hear comes from a committed
   document, and code renders data only in locale-neutral forms. Review and the owner's preview
   check it. Tests keep reading expected copy from `site.yml` (OD-5).
4. Command lines and protocol names are structural output, with no allowlist to approve.
5. Q11 (the `", "` and the ellipsis written by code) is closed: they stay in code.
6. A cheap automated backstop (a source check for words hard-coded in templates) is a separate
   decision. If the owner wants it, it comes as its own `gate-change`, with its own patch row.

## Consequences

- S2.2 and S2.3 are dropped from the plan, and M2 loses one gate-change.
- The locale-neutral rule loses its only automated check. A month name in a date would show on
  the preview; the owner accepts that risk as cosmetic.
- The completeness of the copy moves from the engineering guarantees to the editorial ones in
  §4.7. The build still reads only prepared documents, and M5 keeps its text-containment check
  and the daily public rebuild.
- `docs/ops/experiments/e9-copy-coverage.md` stays as a record of the prototype.
- `CLAUDE.md` cites "G-COPY, R-CNT-12" for the locale-neutral rule. It is locked; the owner drops
  that citation (follow-up below the PR).
