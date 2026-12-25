# ADR-0129: G-VIS is removed; the preview shows how pages look, tests show how they behave

- Status: Proposed in its `gate-change` PR. Accepted when the owner merges it.
- Date: 2026-12-25
- Requirements: none changed
- Change: whitepaper 0.21.0, §2.1 (P3, P5), §2.3, §2.4, §6.1 to §6.3, §6.5, §6.7, §8 (M3, M4, M6), §10, Appendices B and C
- Amends: ADR-0007 (the snapshot rule covers golden snapshots only), ADR-0009 (G-VIS), ADR-0018 (the
  report's visual diffs), ADR-0035 (its split existed for baselines), ADR-0054 (G-VIS's slices),
  ADR-0066 (G-VIS's mock-only build and one-time refresh), ADR-0083 (the `/chain*` mask), ADR-0092
  (G-VIS's new pages), ADR-0099 (how light-tier code is accepted), ADR-0116 (the cosmetic class)
- Keeps: G-GOLD and the `snapshot-update` label; G-FIT, G-A11Y, G-NOJS, G-LH and G-BDD as they are

## Context

G-VIS compared every page, in two themes, two widths and three browsers, with a stored screenshot: 228
files, 74 MB. Every intended visual change needed the `snapshot-update` label, a reason per file and an
extra CI round to make the new screenshots, and the label's scope split slices into two PRs. The owner
finds visual problems on the preview, and Playwright covers behavior. The owner decided on 2026-12-25
that the gate costs more than it gives.

## Decision

1. **G-VIS is removed:** its manifest, its self-test patch, its place in the CI and nightly jobs, its
   line in the gate report, its mock-only build, its one-time baseline refresh (ADR-0066) and the code
   and tests only it used. G-FIT keeps measuring the shared build of `dist/`.
2. **The cosmetic shortcut goes too** (ADR-0116). It deferred gates because G-VIS compared the views a
   style file could reach. Nothing replaces it. With it gone, the behavior and full classes did the
   same work, so CI no longer classifies the diff: every PR starts every gate of the `pr` profile, and
   scores are always compared with `master`. The plan job still lists the jobs, G-SELF still waits for
   its label or the nightly run, and the merge still holds every job's report to that list. It also
   still checks for itself that G-RATCHET compared scores, now always with `master`: the report must
   name the `master` run, or the fallback to `master`'s floors when `master` has no successful run
   (ADR-0031). A report without that evidence fails, even if the gate passed.
3. **Light-tier code is accepted by smoke scenarios and preview evidence** (whitepaper §6.7).
4. **Trust needs a test.** A verification state, a warning or a draft marker needs an explicit behavior
   test that it is there and visible. A look at the preview is never enough.
5. **`visual.pixelDiff` stays in `gates/thresholds.json`,** marked as no longer measured, because
   G-RATCHET rejects a removed limit. No other limit changes.
6. **The `snapshot-update` label and its rules stay,** for G-GOLD, which compares exact text output.
7. **M4's criterion that a mock post changes no baseline outside `/chain*` is dropped,** and with it
   the open question of its exceptions (plan Q9). Nothing measures it.
8. **The screenshots and their spec leave in the next PR.** A `gate-change` PR can't touch
   `tests/e2e/`. Until then `browser-gate.ts` keeps `maxDiffRatio()`, `screenshotName()` and
   `BrowserCase.screenshot`, which the spec uses. A later `gate-change` PR removes them (plan, M3
   build order).

## Consequences

What we give up:

- **A visual fault on a page, theme, width or browser nobody looks at can reach `master`.** The owner
  accepts this risk. G-FIT still fails sideways scrolling and spilled text, G-A11Y contrast and
  semantics, G-NOJS missing content, G-LH layout shift, and G-BDD whatever its scenarios check.
- **A style rule that hides or dims something is caught only where a test checks that it is visible.**
  That is why rule 4 exists.

What gets simpler or stricter:

- A visual change needs no label, no reason per file and no second CI round, and can ship with its
  scenarios in one PR.
- A spacing-only PR now runs every gate before merge, instead of deferring some to `master`.

Rejected:

- Fewer screenshots, or a looser limit: the label, the reasons and the extra round would stay.
- Removing the pixel limit: G-RATCHET would need an exception.
- Another rule for a cosmetic shortcut: nothing would check what it skips.
