# ADR-0077: The harness for the snapshot ledger

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-08
- Change: gate-change, snapshot-ledger harness (`gate-change/snapshot-ledger-harness`)
- Whitepaper: 0.10.1, §2.4, §6.1 (G-MOCK), §6.3, §6.7
- Supersedes: ADR-0034's repository build (`mock.enforceOnRepo`); ADR-0013's rule that
  `mock.enforceOnRepo` never goes back to `false`. ADR-0034's sample-site build and ADR-0013's
  other rules stay.

## Context

Whitepaper 0.10.0 moved the ledger, the genesis message and every piece of real content out of
the engineering repository (ADR-0068, ADR-0072), and made `signer/`, `ops/ledger-repo/` and
`chain.pin.json` owner-controlled (D-24). The harness still describes the old design:

- `CLAUDE.md` lists `ledger/key.json` among the owner-controlled files, offers `chain:mint`,
  `chain:amend` and `chain:verify`, and says the ledger changes only through those scripts. None
  of them exist, and none will.
- `.claude/rules/crypto.md` restates canonical post bytes, per-post blocks and a tree over block
  hashes, which 0.10.0 retired. Agents reading it would implement the wrong formats.
- `labels.ts` and `CODEOWNERS` protect `ledger/key.json` and `ledger/genesis.txt` and don't know
  the three new owner-controlled paths.
- The edit hook blocks `ledger/genesis.txt` as human-owned and `ledger/*` as "change only through
  `chain:*`".
- G-MOCK carries a switch, `mock.enforceOnRepo`, to build the repository's own content as
  production from S7.2. The repository will never hold real content (G-BOUNDARY, ADR-0074), so
  that build could only ever be a build of nothing. The owner's real candidate is checked by the
  publication gate (R-CNT-10, §4.6).

## Decision

1. **Ownership.** `signer/`, `ops/ledger-repo/` and `chain.pin.json` join the owner-controlled
   list in `labels.ts`, `CODEOWNERS`, `CLAUDE.md` and the edit hook. `ledger/key.json` and
   `ledger/genesis.txt` leave them. The `gate-change` label's scope gains `signer/` and
   `ops/ledger-repo/`, so the owner can change them through a labelled PR once they exist on
   `master`.
2. **The pin never changes.** `chain.pin.json` is the chain's identity (R-CRY-05): the trust
   anchor every verification compares with, not machinery. It is in no label's scope. The owner
   adds it once, in an unlabelled PR, after the genesis ceremony. From then on, G-RATCHET's label
   step fails every PR that changes, renames or deletes it, labelled or not. Label scopes bind
   only labelled PRs, so without this rule an unlabelled PR could still change the pin, with
   only CODEOWNERS review standing in the way. Replacing the pin (a new chain identity, for
   example after a lost key) first needs a gate-change that removes this rule.
3. **`CLAUDE.md`** states the account rule (§2.5), the content rules of §2.3 (the editorial store,
   mock drafts, copy coverage) and the never-list of §2.4 for records, keys and publication. The
   `chain:*` commands are removed.
4. **`.claude/rules/crypto.md`** no longer restates any byte format. It points to protocol v1 in
   §4.4 and keeps only working rules: `@noble/*`, determinism, tests, the Python reference's
   independence, and that agents create no production record and only the TEST key. Until §4.4
   states protocol v1, no code implements any block, record or tree format.
5. **G-MOCK** builds only the sample site. `mock.enforceOnRepo` and G-RATCHET's rule for it are
   removed. `gates/thresholds.json` keeps only `limits` and `trace`.
6. **G-RATCHET reads only the `limits` and `trace` of master's thresholds,** the parts it
   compares. Master's file passed the full schema when it merged, so this loses no check. It lets a
   gate-change retire a section, as this one does, without the ratchet failing on master's copy.
7. **The hook files are changed by the owner, not the agent.** Agents never change hooks, and the
   harness unlock doesn't lift that rule; the hooks also guard the session that would be editing
   them. The PR carries the exact patch for `.claude/hooks/lib.sh` and
   `.claude/hooks/guard-protected.sh`, and the owner applies it as a separate commit on the
   branch before merging, so CI and G-SELF run on the whole change.

## Consequences

- No harness file mentions a ledger in this repository. Agents meet only the paths that will
  exist.
- G-MOCK's self-test patch (a mock post in the sample site's production build) still bites.
  G-RATCHET's (a lowered coverage threshold) still bites.
- The pin rule has no self-test patch yet: a patch can only change files, and the rule bites only
  once the pin is on `master`. Its unit tests prove it on throwaway repositories. The PR that adds
  the pin also adds a patch that changes it, for G-SELF.
- The fixtures-ledger check in G-MOCK, and G-MOCK's role in the `publish` profile, change with the
  gate-changes of M2 and M5, which build what they check.
