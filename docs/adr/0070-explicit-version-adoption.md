# ADR-0070: Production uses only a software version the owner adopted

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-07
- Change: spec-change, snapshot-ledger direction (`spec-change/snapshot-ledger-direction`)
- Whitepaper: 0.10.0, §3.2 (R-CRY-19), §3.6 (R-PUB-06), §4.6
- Supersedes: nothing.

## Context

Agents change the code continuously. "The newest green commit on `master`" is a moving target:
if production followed it, any merge could change what the next publication builds, and an
engineering slip would reach the public site without the owner choosing it.

## Decision

1. **Eligible** means reachable from `master` with a green `gauntlet` check. It is necessary, and
   never sufficient.
2. **Adopted** means recorded in `~/vpw/release.json` as `{code}`. Production builds use only
   that commit, from a clean extract.
3. **`vpw adopt <sha>`** is an owner command. It checks eligibility, renders a private preview
   with the new code, and updates `release.json`.
4. **`vpw publish`** reports newer eligible commits, for information only. It never adopts them.
5. **Every content block records its `code`.** The signer shows any change of `code`
   prominently, and the ledger repository's CI re-checks eligibility publicly. After an adoption,
   publishing makes a block in which only `code` changed.

## Consequences

- Engineering activity can never change production.
- Each block names the exact code that built that state, so anyone can rebuild it.
- `code` is a git commit id and inherits git's SHA-1, with collision detection (§10).
