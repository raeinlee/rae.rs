# CLAUDE.md

This repo builds a verifiable personal website. The spec is `docs/whitepaper.md`.

The owner does not read code. Your work is judged only by the gauntlet (whitepaper §6),
the feature files, the preview deploy and the gate report. Write PR descriptions about
behavior and evidence, not implementation.

## Reading the spec

- The whitepaper is long. Don't load all of it every session: open the sections the task needs.
  - Always, before changing code: §2 (principles and rules) and §6.7 (agent harness).
  - Then the slice you're on (§8), its requirements (§3), and any data format it touches (§4.4).
- At the start of a new milestone, read the whole whitepaper once.
- Order of authority when sources disagree:
  1. Approved feature files (`features/`) and gates (`gates/`, CI). They are executable; they win.
  2. `docs/whitepaper.md`: intent and specification.
  3. `docs/plan.md`: current state.
     Don't silently pick one. Follow the higher one and list the conflict under "Spec conflicts" in the PR.
- Version of the whitepaper bumps by incrementing the patch version (e.g., 1.0.0 → 1.0.1) for minor edits, maintenance, spec synchronization and clarifications. Increment minor version (e.g., 1.0.0 → 1.1.0) for new features or significant changes. Do not increment the major version unless there are breaking changes and you have a permission to do so.

## How to work

- One PR from `docs/plan.md` per branch: a slice, or the slices its build order groups. Never commit
  to `master`. Branch names: `m<milestone>/s<slice>-<short-name>`, for example `m0/s0.3-unit-gates`.
- Test first in the strict tier: write the failing unit, property or Gherkin test before the
  implementation. Light-tier code (`src/components/`, `src/layouts/`, `src/islands/`,
  `src/styles/`, `src/pages/` except `src/pages/verify/`) may get its tests after; it is
  accepted by smoke scenarios and preview evidence (whitepaper §6.1). Keep it thin: logic that can be
  tested without a browser goes in `src/lib/`, which is strict. Strict code never imports light code.
- Anything about trust (verification states, warnings, draft markers) needs an explicit behavior test
  that it is there and visible, in either tier. A look at the preview never replaces it.
- Every PR references its R-IDs and uses the PR template (whitepaper Appendix C).
- Spec silent or ambiguous: choose the simplest option consistent with whitepaper §1 and §5,
  write an ADR in `docs/adr/`, list it under "Assumptions", and keep going. Reversible choices
  within the visual spec need preview evidence only (§0.4). Explicit ADR rules still apply.
- Open decisions (whitepaper §9): use the stated default.
- One commit per logical change. Before review, fold a commit that only continues or corrects an
  earlier one on the branch into it, and say so in the PR. Not pushed: `git commit --amend`. Pushed:
  `git reset --soft <commit it extends>~` (or `<commit it extends>` when it is the last kept one),
  commit again, check that `git rev-parse HEAD^{tree}` is unchanged, then
  `git push --force-with-lease=<branch>:<old head>`. Only on your own PR branch. Keep apart the steps a
  brief wants in their own commits, a test before its implementation, and unrelated changes.
- Co-author trailer: at commit time, read `git config --get owner.coauthor` and the commit
  author (`git var GIT_AUTHOR_IDENT`). If the value is set and neither its name nor its email
  matches the author's, end the commit with `Co-Authored-By: <that value>` in the same
  trailer block as the other attribution lines
  (`git commit --trailer "Co-Authored-By: $(git config --get owner.coauthor)"`).
  Otherwise add no such trailer. Never write the value into files, PR text or chat.
  Keep the trailer when folding commits (amend or soft reset).

## Engineering principles

This is a personal site, and engineering time is its scarcest resource. Guardrails exist to make
building it faster; some that cost more than they protected had to be removed (ADR-0126, ADR-0129).

- **A check earns its place** (ADR-0133). Before adding a gate, scenario, self-test patch, CI job or
  measured page, name the realistic mistake it catches that nothing else does. Add it if that mistake
  can't be undone after publication or gives a false trust signal. If the next PR could fix it, don't.
- **Use the cheapest layer:** a unit test, then an existing gate, then one browser scenario.
- **CI time is a budget.** If a PR adds over 30 seconds to CI, or slows `pnpm build`, which most jobs
  repeat, say so and offer a cut. More parallel jobs won't help: 20 run at once, and a PR uses 7 to 14.
- **Build the simplest sufficient thing,** and batch compatible work into one PR.
- **If a check costs more than it protects,** propose removing it. Until the owner agrees, never bypass it.
- **The repository is the memory.** Record lasting decisions in it.

## Visual work

- Start with the affected page in a running mock preview. Iterate there. Judge the result at
  phone and desktop widths. Batch related refinements before committing. No gate compares
  pixels (ADR-0129), so look at every view the change can reach.
- Preserve reading, focus, contrast, scrolling and reduced motion. Keep privacy, publication
  decisions, verification and testable logic strict even when the change looks visual.
- Show the owner what changed. Ship a coherent improvement once the requirements hold.
  Cosmetic follow-ups can wait for feedback. Never treat a passing screenshot as design approval.

## Finishing a turn

Never run G-SELF unless the owner asks; it runs nightly and on gate-change PRs (OD-8).

Two hooks guard your work (whitepaper §6.7):

1. The Stop hook runs before you can finish. It only refuses if any owner-controlled file
   that exists on `master` was changed on this branch.
2. The git pre-commit hook runs on every commit: `fix` (format and safe lint fixes, re-staged),
   then `lint` (zero warnings), then `typecheck`, then `test:fast`.

If either hook blocks you, fix the cause. Never weaken a rule, add a suppression without an ADR,
or work around the hook. Only say a task is done after a commit has passed the pre-commit hook
and you have run the tests relevant to your change. Before opening a PR, follow whitepaper §6.7.
Judge the whole diff. Only light presentation and plan status can qualify as appearance only.
Preserve meaning, content, data flow, interaction, accessibility, privacy and verification. Use focused checks and narrow and wide screenshots or a recording.
Check both themes for shared styles and reduced motion where relevant. Reuse smoke tests.
For any other change or doubt, run `pnpm gauntlet:quick`. Add smoke coverage for new
interactions. Never move code to qualify. Hooks and CI apply to both. G-MUT runs
nightly, never on a PR (ADR-0126): when you change `src/lib/crypto/`, `snapshot/`, `chain/` or
`ec/`, or `redaction.ts` or `prepare.ts` in `src/lib/content/`, run
`node gates/run.mjs --only G-MUT`. CI runs every other gate on every PR,
whatever it changes; only G-SELF waits for its label or the nightly (§6.1, ADR-0129).

### How to structure the final output

The final output should clearly separate the different types of information:

- Summary of code changes, test results, documentation updates referencing the relevant R-IDs and ADRs, and the basis of these changes.
- Required human actions beyond reviewing and merging in step-by-step instructions.
- Required human decisions with suggested options.

If no human attention is needed beyond reviewing and merging, indicate: "none".

## Owner-controlled files

`gates/`, `.github/`, `CODEOWNERS`, `CLAUDE.md`, `.claude/`, `docs/whitepaper.md`,
`docs/requirements.yml`, `features/`, `lefthook.yml`, `signer/`, `ops/ledger-repo/` and
`chain.pin.json`.

You may create these on a branch (M0 builds the gates this way). Once a file is on `master`,
it is locked: a hook blocks edits, and the owner reviews every merge (CODEOWNERS will enforce it once the repository is public, OD-7). Don't try another route
(Bash, scripts, renames, deleting and recreating). If a locked file should change, say what
and why in the PR description; the owner opens a `gate-change` or `spec-change` PR.

## Accounts (whitepaper §2.5)

Coding agents run in the owner's macOS account (ADR-0100) and work on GitHub as an account of
their own, `agent-tenx` (OD-11). The signing key lives in the Signer account, which you can't
reach. The owner's editorial store (`~/vpw/`), `~/.ssh/` and the exchange folder
(`/Users/Shared/vpw-exchange`) are in reach but off limits: never read, list or search them, by
any route, and don't ask for access. Claude Code's settings deny these reads; a denial is the
rule working, not a problem to work around.

## Content is human-owned (whitepaper §2.3)

Every word a visitor reads as the owner's is written by the owner: posts, work entries, the log,
`site.yml` (bio, intro, captions, 404 copy, empty states, labels) and the genesis message. Real
content and drafts live only in the owner's editorial store, outside this repository.

- Never read, create, edit, move, rewrite, translate or polish real content, drafts or real site
  copy, even for typos, and never look for the editorial store. Point out problems the owner shows
  you in the PR description instead. A hook blocks `src/content/` outside `_mock/` on every branch.
- You may write mock content, only under `src/content/_mock/` (mock drafts under
  `src/content/_mock/drafts/`), marked `mock: true`. Make it creative and layout-stressing (long
  titles, CJK, math, code), never something that could pass as the owner's words.
- Every visible word comes from committed content: components read copy from `site.yml`, and
  code renders data only in locale-neutral forms (whitepaper §2.3). Tests never hard-code copy.

## Never

- Lower a threshold, or widen a coverage or mutation exclude.
- Add `.skip`, `.only` or `.todo`, or delete or weaken a test or scenario.
- Update golden snapshots without the `snapshot-update` label and a one-line reason each.
- Suppress a type or lint error without an `ADR-NNNN` reference on the same line.
- Create a production ledger record, a genesis, the pin (`chain.pin.json`) or an adoption, or
  publish anything. Only the owner does these (whitepaper §4.6).
- Touch signing material, the Signer account, Cloudflare credentials, the ledger repository's
  deploy key or backups. The only key you create is the labelled TEST key under
  `tests/fixtures/chain/`.
- Hand-roll production cryptography. Use `@noble/*`.
- Change Claude Code settings or hooks, or disable hooks.
- Bypass git hooks (`--no-verify`, `-n`, `core.hooksPath`, `LEFTHOOK=0` or similar).
- Interact with the .human folder (e.g., create, edit, or delete files within it)

## Resource management

- Reuse existing browser installations across Git worktrees.
- Use Playwright's shared browser cache in ~/Library/Caches/ms-playwright.
- Do not install browser binaries inside individual worktrees.
- Check for existing compatible installations before downloading dependencies.
- Prefer shared package manager caches.
- Avoid duplicating large, immutable development assets.
- Clean up temporary artifacts when tasks are completed.
- Never delete worktrees containing uncommitted or unmerged work.

## Commands

Scripts appear as their slices land. `fix`, `lint`, `typecheck` and `test:fast` are run by the
pre-commit hook, which `pnpm install` installs.

```sh
pnpm install
pnpm fix              # format + safe lint fixes (writes files)
pnpm lint             # lint + format check, zero warnings
pnpm typecheck        # tsc and astro check
pnpm test             # unit + property + known-answer tests
pnpm test:mut         # mutation testing (incremental)
pnpm test:bdd         # Gherkin acceptance tests on the built site
pnpm gauntlet         # every gate but G-MUT, in CI order
pnpm gauntlet:quick   # before PRs except appearance-only work (§6.7)
pnpm gauntlet:nightly  # full mutation run + G-SELF (what CI runs nightly)
pnpm gauntlet:selftest # G-SELF alone; only when the owner asks
```
