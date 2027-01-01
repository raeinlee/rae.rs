# ADR-0151: The signer, the ledger's code and the reference verifier under the gates

- Status: Proposed in its `gate-change` PR (`gate-change/signer-and-verifier-gates`). Accepted when the owner
  merges it.
- Date: 2027-01-01
- Requirements: R-CRY-06, R-CRY-18; none changed
- Change: whitepaper 0.21.5, §2.1, §6.1, §6.4, §10
- Builds on: ADR-0119 (a floor per file), ADR-0126 (what is mutated), ADR-0133 (a check earns its place),
  ADR-0146 (the reference verifier). Changes ADR-0136 §2 (the pin)

## Context

M5 adds `signer/` and `ops/ledger-repo/`. Their mistakes can't be undone after publication, and no gate would
have run their tests or measured them (plan, Q8). The Python reference verifier and its cross-checks ran only on a
developer's machine. Until both change, a green gauntlet says nothing about either.

## Decision

1. **Both folders keep their code and tests inside** (plan, design rule 4). A test is a file in the folder's
   `tests/` or one named `*.test.*`. Every other script file counts as code, wherever it is, so none is
   missed by being in an unexpected place.
2. **G-COV holds each folder to the whole-repo limits on its own,** as well as with the repo. The repo is
   large enough to hide a wholly untested signer.
3. **G-MUT mutates `signer/` at 90,** per file and as a whole. A mutated folder that holds code but got no
   score fails: otherwise a lost pattern would look like a pass. An empty or missing folder passes.
4. **G-DEPS audits the packages each folder installs from its own lockfile,** and asks for their ADR. At the
   root, pnpm doesn't read them. G-LINT, G-SUPPRESS and G-TYPE already reach both folders.
5. **The reference verifier's environment is a shared step of the gauntlet.** It needs Python 3.13, which the
   pinned hashes cover, and installs wheels only, each with a pinned hash. It lives in `.cache/tools`, which
   CI already caches and G-SELF's worktrees share. If it fails, both gates fail.
   - CI gets Python 3.13 from `actions/setup-python`, pinned by commit, on the bare runner, where both gates
     and their patches run. The CI image doesn't change.
   - It isn't `tools/reference-verifier/.venv`, which `vpw assemble` uses: each of G-SELF's worktrees would
     install its own, and CI wouldn't cache it.
6. **G-KAT also runs the verifier's own tests and `tests/cross-check/`.** A skipped test fails, as in G-UNIT.
7. **G-CHAIN runs both verifiers over `dist/` and compares** the verdict, the genesis, the key, the tip and the
   number of documents. No verdict from the reference verifier is a failure, never a skip. When both refuse a
   site they agree, and the gate fails for the reason it already gives.
8. **G-CHAIN checks the pin on every chain but one under the TEST key.** ADR-0136 left the pin out, because
   every engineering build carries a TEST chain and would fail once the pin exists. This keeps that and still
   checks a real candidate. G-MOCK fails a production build that holds the TEST key.
   The gate reads that key from `tests/fixtures/chain/test-key.json`, and fails when it can't. It doesn't
   import the site's copy: that loads the site's content code in a second Node process, and the merged
   coverage then counts some of its functions twice, once as never called.

## Self-tests

Four new patches:

- G-UNIT and G-COV, in one patch: a failing test in `signer/`, and untested code in `ops/ledger-repo/`;
- G-MUT: signer code whose test checks nothing;
- G-KAT: one byte changed in a Python fixture, which no TypeScript test reads;
- G-CHAIN: a wrong signature prefix in the code that the build and the TypeScript verifier share. Before this
  PR, G-CHAIN passed such a site.

None for G-DEPS, or for a verifier that can't run: unit tests cover both, and the runner fails a gate whose
shared step failed (ADR-0133).

## Consequences

- **G-KAT takes about 30 seconds longer** (35 s on the developer's Mac, from about 6 in CI), and so does each
  of its self-test patches. G-CHAIN gains under a second. Installing the packages takes 4 to 6 seconds, once
  per cache. About 25 of the 30 seconds are the Python tests waiting for their small web server to stop, not
  work: a shorter wait there, written by an agent that hasn't seen the TypeScript code (R-CRY-18), would
  save them. Recommended as an ordinary PR.
- A change to the Python requirements alone doesn't change CI's cache key, so CI reinstalls them each run
  until the key next changes. That is slower, never wrong.
- **A lane that changes `signer/` runs `node gates/run.mjs --only G-MUT`** before its PR.
- Tests in CI resolve the signer's packages from the repository's `node_modules`, not from the signer's own
  lockfile. The two must name the same versions. No gate checks that yet.
