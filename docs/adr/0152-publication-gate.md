# ADR-0152: The publication gate, its entry point, and its run on the sample site

- Status: Proposed in the S5.4 PR (`gate-change/publish-profile`). Accepted when the owner merges it.
- Date: 2027-01-01
- Requirements: R-PUB-01, R-CNT-08, R-CNT-10, R-CNT-04
- Whitepaper: 0.21.6, §4.6.2, §6.1, §6.4, D-29
- Settles: Q12 in `docs/plan.md` (owner: option (a))
- Builds on: ADR-0144 (the journal), ADR-0145 (the rehearsal), ADR-0149 and ADR-0150 (redacted names)

## Context

§6.1 lists what must hold of a rehearsed site before the owner signs. Most of those checks exist as
engineering gates, which build the site themselves and look at mock content. The spec leaves open how
they get the candidate, what "no network access" means for a browser, which pages count as changed, and
how engineering CI can prove checks that only run on the owner's Mac.

## Decision

1. **One profile of the same runner.** The checks are the gates in `gates/gauntlet/` whose profiles
   include `publish`. Their shared build step puts the rehearsed site in `dist/` instead of building one.
   G-REDACT, G-MOCK and G-SECRETS read the candidate in the journal, and build nothing.
2. **The interface.** From the folder of the adopted code, with its packages installed:

   ```sh
   node gates/scripts/publish-gate.ts <store>/journal/<height>
   ```

   - It needs the journal as `rehearse` leaves it: `state.json` at stage `rehearsed`, `content/`,
     `documents/`, `ledger/` and `rehearsal/`. It refuses any other folder.
   - Exit codes: 0 only if every check passed; 1 if one failed or could not run; 2 for a wrong command.
   - Its output goes to the terminal, and its reports to `reports/` in the code's folder.
   - It replaces `dist/` and `reports/` there. In the journal it only adds and removes `canary-*`.
   - `publishGate(folder, io)` is the same as a function, with every outside effect in `io`.
   - `--sample` is for G-PUBLISH only.
3. **Only this machine is in reach.** Tools are fetched first, if missing, by a step that is told nothing
   of the candidate. Everything after runs under macOS's `sandbox-exec`, which refuses every connection
   but to this machine's own addresses. A test tries TCP, UDP and its own address. Listening and
   connecting need separate rules: one rule on the local address allowed both, and let a process connect
   anywhere. On another system the gate refuses to run, except on the sample site.
4. **Two checks are new.** G-CANDIDATE: the sources still project to the candidate's documents, twice
   over; the site serves those documents and no others; each page shows the text its document commits.
   G-CANARY: a planted draft and a planted redacted name appear in no file or address of a build of the
   candidate's sources. The planted work entry's title must appear, or the run proved nothing.
5. **Changed pages (Q12).** G-A11Y leaves out a post's or work entry's page only if its document equals the
   previous block's. That block's documents come from the journal and count only if their root is the one
   in the ledger. A first publication, a change to `site.json` or to the code, or missing documents mean
   every page. G-FIT checks every page: it is quick.
6. **G-PUBLISH proves it in CI.** It rehearses the sample site in a clean copy and runs the entry point on it.
   G-SELF's rule that every gate has a patch is met through it: a test requires a `G-PUBLISH--` patch for
   each check only the `publish` profile runs.
7. **Drafts' redacted names are searched for too.** G-REDACT reads the names in the store's draft work
   entries, since a name can leak into a post before its own entry is published. It reports the entry,
   never the name.

## Measured

On the owner's Mac, 2027-01-01: 80 s for a first publication of the sample site (11 pages), 75 s for a
second one (12 pages, 3 left out of G-A11Y). G-LH takes about 62 s of it and doesn't grow with the site.
The budget is 300 s. The gate prints its time and says when it is over, and doesn't fail for it.

In CI, G-PUBLISH adds about 85 s of runner time to the `pages` job, by the local measure. That job ends
well before `lighthouse`, so the run shouldn't get longer. The cut on offer, if it does: leave G-LH out of
the sample run, which saves about 62 s, since the PR's own G-LH runs the same script.

## Consequences

- A store on the TEST key fails the gate, as R-CRY-03 wants. Tests of `vpw publish` on a TEST ledger use a
  double for the gate.
- `journal/<height>/documents/` must be kept after a publication, or the next one checks every page.
- A change to the code or to `site.json` checks every page, so with about 200 posts such a publication
  would pass the 5-minute budget (E5).
- A text that is only in a page's metadata counts as shown, such as a post's summary on its own page.
- `sandbox-exec` is deprecated by Apple, though it works on the owner's system. If it goes, the gate
  fails; it never runs with the network open. A program on this Mac that forwards connections stays in reach.
- G-LH can fail on a busy Mac. On 2027-01-01, with other work running, unmodified `master` and this branch
  both went over the limit on total blocking time (62 to 93 ms, limit 50) in some runs, and the same pages
  measured 0 ms in others. A good candidate may then be
  refused: close other programs and run the gate again.
- The gates' command-line tests load `src/lib/` in plain Node, whose type stripping gives the code other
  columns than Vite does. Coverage counts some functions twice then, and one only Vite ran looks untested.
  Tests therefore run the published work schema, and a body with a TAB, in Node too. The schema isn't a
  check in G-CANDIDATE: G-REDACT and the build already catch what it would.
- The assembly's checks are S5.3's. Those before and after deploying are S5.5's.
