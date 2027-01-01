# ADR-0154: Adopting a version, and running only the adopted code

- Status: Proposed in the S5.7 PR (`m5/s5.7-adopt`). Accepted when the owner merges it.
- Date: 2027-01-01
- Requirements: R-PUB-06, R-PUB-04, R-CRY-19
- Whitepaper: 0.21.4, §2.5, §4.6.1, §4.6.4, §4.7; no change to it
- Builds on: ADR-0070 (adoption), ADR-0113 (the private preview), ADR-0144, ADR-0145, ADR-0147

## Context

§4.6.4 says that adopting checks eligibility, renders a private preview with the new code, and updates
`release.json`. §4.7 says that publication runs adopted code from clean extracts. The spec leaves open
how each is done, and ADR-0145 left open whether private previews show a chain.

## Decision

1. **The command is `pnpm vpw adopt <sha> <store> [--port <n>]`,** with the full commit id only. The steps
   run in this order: the `gauntlet` check, the clean extract, the private preview, the owner's answer,
   `release.json`. A stop at any step leaves the old adoption as it was.
2. **Adopting means the owner was shown the preview and typed `adopt`.** The preview is served while the
   command waits. Any other answer, Ctrl-C or the end of the input adopts nothing.
3. **The check is read from GitHub's public API, without credentials.** Only runs by GitHub Actions count,
   because any app can use the name. A commit can have several runs (the push, the daily run), each given
   as its latest rerun: all must have succeeded. A commit without the check, or with one that is pending,
   skipped or red, is "not eligible". An outage, a rate limit or an incomplete answer is "could not be
   checked". Neither adopts.
4. **The extract is a clone of public GitHub's `master` in `workspace/<sha>/`, at that commit.** A commit
   `master` doesn't reach isn't eligible. Git runs without the account's settings and logins. Packages come
   from the lockfile, without install scripts.
5. **Adopting also installs the reference verifier's Python environment,** from its pinned hashes, with
   `python3.13`. Assembling needs it, and must not use the network for it after the owner has signed.
6. **A mark written last says that an extract is finished,** after its files were compared with the commit. Before each use, the extract must have its
   mark, be at its commit, and hold no changed or added file. Adopting again repairs one that fails this.
7. **Publishing, assembling and the private preview run in the adopted extract.** The owner can start them
   from any copy of the code. That copy checks the extract and hands the whole command over to it. Without
   a usable extract they refuse.
8. **Assembling refuses a block prepared with another version than the adopted one.** Adopting the first
   version again finishes it.
9. **`vpw publish` names the newest eligible version after the adopted one,** before the content is opened.
   It looks at 10 commits at most, because GitHub allows 60 questions an hour. A failure there is one
   printed line and stops nothing.
10. **Private previews show no chain.** They hold drafts and mock stand-ins, which no block commits to. The
    rehearsal shows the chain.

## Consequences

- There is no way to preview with unadopted code except through `vpw adopt`. Agents who preview a
  fictional store need an adopted version in it, as the scenarios do.
- The copy the owner starts from is trusted to check and hand over. It should be a clean copy of `master`,
  not one an agent is working in.
- A change inside `node_modules` or the Python environment is not noticed: git ignores both.
- Each extract takes a full clone and its packages. Old ones can be deleted by hand.
- The preview and a publication share the extract's build folder. Don't publish while a preview is open.
- The store's lock (§4.7) is not here yet. S5.5 adds it, and adopting should take it too.
