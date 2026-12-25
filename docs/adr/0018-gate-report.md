# ADR-0018: The gate report comment

- Status: Proposed in the S0.7 PR. Accepted when the owner merges it.
- Date: 2026-12-01
- Amended by: ADR-0129 (the report has no visual diffs)
- Slice: S0.7 (`m0/s0.7-gate-report`)

## Context

§6.5 says CI aggregates every gate's output into one Markdown comment on the PR, and shows the
format. The plan adds: each gate's change against `master`, gates that didn't run shown as
skipped with the reason, the top 10 surviving mutants, traceability, visual diffs and the preview
link read from Cloudflare; one comment per PR, updated when the gauntlet finishes and again when
Cloudflare's build check completes; and `gate-report.yml` as the only workflow allowed to write to
PRs. The spec doesn't say what "change against master" compares, which mutants are the "top" 10,
how the comment is found again, what happens when events arrive out of order, or where exactly
Cloudflare puts the link.

## Decision

1. **Two scripts.** `gates/scripts/gate-report.ts` turns a reports directory (and master's) into
   the Markdown. `gates/scripts/gate-comment.ts` handles GitHub: which PR and run, the downloads,
   the preview link and the comment. Run alone, `gate-report.ts` prints the report for a local
   `reports/` directory.
2. **A separate workflow, run from master.** `gauntlet.yml` keeps read-only permissions: it runs
   the PR's code, so it never gets write access. `gate-report.yml` runs on `workflow_run` (the
   gauntlet completed) and `check_run` (completed; only Cloudflare's app is acted on). GitHub runs
   both events from the workflow file on master, and the job checks out master. It never checks
   out or runs the PR's code and installs nothing. Its permissions are `contents`, `actions` and
   `checks` read, `pull-requests` write. A test fails if any other workflow gets `pull-requests`
   or `issues` write.
3. **The PR's reports are data.** They come from the PR's run, so every string from them is shown
   as text: line breaks collapsed, `<` escaped, `|` escaped in table cells, backticks removed in
   code spans, and long values cut at 200 characters.
4. **Comparing with master.** The baseline is the `gauntlet-reports` artifact of master's latest
   successful push run, which is also G-RATCHET's. For each gate, every numeric value in
   `result.metrics` that both sides have is compared, and the ones that changed are listed with
   their difference, up to four per gate ("±0" when none did). A gate master has no report for
   is "new". With no master run, every row says "no master run" and a line under the table
   explains why. A gate with no metrics shows "—". The comparison is information only: G-RATCHET
   is what fails on a drop.
5. **Counts and the overall result.** The gate count is the number of gates in the run's
   `gauntlet.json`, which is every manifest in the `pr` profile. Every manifest in
   `gates/gauntlet/` is in that profile, and a test keeps the fixture and the manifests equal.
   The result is FAIL when a blocking gate failed, as the runner decides it. Failed and skipped
   gates are listed with their reasons above the table, and a skipped gate's Value cell gives
   the reason as well.
6. **Top 10 surviving mutants.** Stryker doesn't rank mutants, so "top" means the first 10 in
   G-MUT's order (by file, then line), followed by how many more there are. "Surviving" covers
   survived and uncovered mutants, as G-MUT counts them.
7. **Visual diffs.** G-VIS's problems (failed comparisons, missing baselines) and its changed
   baselines are listed, with a pointer to the run's artifact for the diff images. Images aren't
   hosted in the comment. A skipped G-VIS (off Linux) shows "not checked" with the reason.
8. **One comment, kept current.** The comment starts with the marker
   `<!-- gauntlet-gate-report -->`, and only a comment by `github-actions[bot]` that starts with
   it is updated, so quoting the marker can't take over the report. Before posting, the script
   checks that the commit is still the PR's head: an event for an older commit is skipped, so a
   late event can't overwrite a newer report. One report runs at a time per commit. Both events
   post the full report, so when GitHub drops a waiting run for a newer one, nothing is lost.
   A cancelled gauntlet run (replaced by a newer push) and runs on `master` post nothing.
9. **Preview link.** The first `https://…workers.dev` or `…pages.dev` address in the output of
   Cloudflare's check run on the commit, or else in a comment by Cloudflare's bot. "Cloudflare's"
   means an app or login containing `cloudflare`. While the check runs, the line says "building";
   if it ends without a link, "no link found" with the check's name and conclusion; with neither
   a check nor a comment, "not configured", as it will be until S0.9a connects Cloudflare. If
   Cloudflare's check finishes before the gauntlet, nothing is posted then: the gauntlet's own
   event posts the report, preview included. S0.9a checks this against Cloudflare's real check
   run and comment.
10. **Golden output.** `gates/tests/fixtures/gate-report/expected.md` is the report for the
    fixture runs (`head`, `base`). It's compared exactly, so any format change shows as a diff
    of that file in the PR.

## Consequences

- GitHub only runs `workflow_run` and `check_run` workflows that are on the default branch, so
  the comment first appears on the PR after this one (S0.9a). This PR shows the comment's
  behavior through tests and the golden output, not a live comment.
- The report adds a few seconds of a second workflow per gauntlet run and per Cloudflare build.
- If Cloudflare changes where it publishes the link, the line says "no link found" rather than
  showing a wrong link. Fixing it is a `gate-change`.
- Report text that comes from a PR can't break the table or add HTML to the comment.
