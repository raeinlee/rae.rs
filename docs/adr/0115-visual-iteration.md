# ADR-0115 · Preview visual changes early and scope local evidence to risk

Proposed for an owner-directed harness change. Amends ADR-0059 and clarifies ADR-0099.

The quick profile pays for mutation testing of the strict library even for CSS changes,
while excluding the browser checks that can reveal most layout problems. Repeating it locally
provides little evidence about spacing or visual hierarchy. The owner reviews the preview.

Use the appearance-only rule in whitepaper §6.7. Keep the hooks. Mixed or uncertain work
keeps the ordinary local checks. Show the home scene before refining secondary scenes.
Keep §8's requirements and review the four outcomes in the active plan.

The cost is that an unrelated regression may first surface in CI. A CSS rule that
could hide a draft marker or proof still requires ordinary validation. Keep label
boundaries, coverage, thresholds, milestone QA and owner review.

One optional follow-up `gate-change` PR may change selection, frequency and score
comparisons together with the runner, reports, workflows and workflow tests (§6.1).
Preserve each gate's proof. The exception expires on merge. CI and P5 continue as
written until then because the local evidence rule changes no executable checks.
Product work can proceed independently.
