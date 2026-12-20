# ADR-0100: Coding agents run in the Owner account; the Engineering account is withdrawn

- Status: Proposed in the `spec-change/drop-engineering-account` PR (owner-directed `spec-change`).
  Accepted when the owner merges it.
- Date: 2026-12-13 (the owner's decision of 2026-12-13)
- Whitepaper: 0.13.0, §2.5, §4.6.1, §4.7, §6.7, §8 (M2, M5), §9 (D-13), §10
- Supersedes: ADR-0068 in part (the Engineering account). Its Owner and Signer accounts, the
  `700` homes, the two-account group and the exchange folder stand.
- Clarified by whitepaper 0.17.3 (2026-12-20): "the owner's GitHub login" in item 4 is the login
  signed in on the Owner account, which an agent could reach. Agents work on GitHub as their own
  account, `agent-tenx` (OD-11), which reaches this repository only. The decision is unchanged.

## Context

ADR-0068 put coding agents in a standard Engineering account, so that the operating system kept
them away from the owner's drafts, secrets and logins. E3 showed that the isolation works
(2026-12-12).

Using it means running every agent session as `engineer`: fast user switching, or a
`su -l engineer` Terminal window used for nothing else, with its own toolchain, Claude Code login,
GitHub token and git identity to keep up. For a personal site, the owner judged that this
friction outweighs what it protects. An account boundary that the owner works around protects
nothing.

The two accounts protect different things. The Engineering account protected privacy (drafts,
logins, the deploy token): a leak there is recoverable, since tokens are revoked and passwords
changed. The Signer account protects the key: a leak there is not recoverable without a new key,
and so a new genesis (ADR-0099, D-7). Only the Signer account is kept.

## Decision

1. **Coding agents run in the Owner account.** There is no Engineering account. The Owner account
   still never builds from an agent's working tree: `production` and `private` builds use clean
   extracts from public GitHub (§2.5, §4.6).
2. **Claude Code's settings deny agents reading** `~/vpw/`, `~/.ssh/` and the exchange folder,
   through its own tools and, where Claude Code supports it, through the commands it runs. A
   `gate-change` implements this in `.claude/settings.json`, and brings `CLAUDE.md`'s Accounts
   section in line with this decision. It is in addition to the rules in
   §2.3 and §2.4, which still forbid agents the store, the Signer account and secrets.
3. **The Signer account, the `700` homes, the `vpw` group and the exchange folder stay** as in
   ADR-0068. The owner still enters the Signer account at the login window.
4. **Agents use the owner's GitHub login, which can reach the ledger repository.** The owner
   accepts this. Forging a record still needs the key. The ledger repository's CI rejects any
   push that changes or removes a record (R-CRY-07), and the daily public check is red on a tip
   mismatch (§4.6.5). Only the owner pushes to the ledger repository.
5. **The owner's isolation check** covers the Signer side only: the Signer account can't read the
   owner's home or the store, and the Owner account can't read the Signer's home. It is run
   before S5.13 and after each macOS upgrade.

## Consequences

- No second session and no second toolchain. Agents run where the owner already works.
- The protection of drafts and secrets from agents drops from the operating system (type O) to
  Claude Code's settings and policy (type P). It covers Claude Code only. Another vendor's agent,
  or a process an agent starts outside Claude Code's sandbox, reads what the owner can read. A
  compromised dependency that an agent installs runs as the owner.
- An agent could write to the exchange folder, and so to what the signer is asked to approve,
  if the read denial fails. The control that remains is the summary and diff the signer shows
  before each approval (R-PUB-02).
- With the owner's GitHub login, an agent could also change or remove the ledger repository's
  history or its CI. It still can't produce a record that verifies under the pinned key, and a
  changed tip turns the daily check red. Repairing it is the owner's work.
- Moving back to an Engineering account later needs only a `spec-change` and the setup ADR-0068
  describes; no key or chain changes. The order matters the other way only for the key
  (ADR-0099).
- E3's kit and results stay in `docs/ops/experiments/e3-accounts/` as history. Its Signer probe
  is the isolation check of decision 5.
