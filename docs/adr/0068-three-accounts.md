# ADR-0068: Three macOS accounts: Engineering, Owner and Signer

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-07
- Change: spec-change, snapshot-ledger direction (`spec-change/snapshot-ledger-direction`)
- Whitepaper: 0.10.0, §2.3, §2.5, §4.7
- Supersedes: nothing earlier. ADR-0016's protection of real content is extended by §2.5's
  account boundary.

## Context

The site becomes a chain of authorized states of the whole website. The owner's drafts and
editorial history stay private, and only the owner authorizes a state, with a key that never
leaves the machine.

Until now, coding agents ran in the owner's own macOS account. In that account an agent's
process, and every hook, MCP server or dependency it starts, can read whatever the owner can:
drafts, SSH and `gh` credentials, the keychain, browser data, and any deploy token or signing
key. A vendor sandbox could deny some of these paths. But it is one vendor's configuration, it
doesn't cover processes started outside it, and it has to be redone for each agent vendor.

The owner's home folder is readable by the `staff` group, and every standard account belongs to
`staff`. A localhost server is reachable from every account on the machine.

## Decision

1. **Three macOS accounts, enforced by the operating system:**

   | Account | Kind | Holds | Runs |
   |---|---|---|---|
   | Engineering | standard | a clone of the engineering repository; mock content only | coding agents of any vendor |
   | Owner | admin | the editorial store `~/vpw/` (content, drafts, the adopted version, the publication journal, secrets) | private previews and publication, from clean extracts of adopted code |
   | Signer | standard | the signing seed and the signing history | the signer, `vpw-sign`, and nothing else |

2. **The owner's home folder and the store are mode `700`.** The `staff` group can then read
   neither.
3. **Owner and Signer exchange files through one folder** owned by the Owner account, in a group
   of exactly those two accounts, mode `2770`. The world-writable `/Users/Shared` itself is
   never used.
4. **Code reaches the Owner account only as a clean extract** of a commit fetched from public
   GitHub: the adopted commit (ADR-0070), or one being evaluated for adoption. The Owner account
   never runs a coding agent and never builds from an agent's working tree.
5. **The Signer account is entered at the login window** (password or Touch ID), so the owner's
   approval of a state happens on the system's secure input path.
6. **The agent GitHub account has no access to the ledger repository.** Only the owner pushes to
   it, with a deploy key kept in the store's `secrets/`.
7. **Before anything relies on this isolation, the owner checks it:**
   - Engineering can't read the owner's home, the store or the exchange folder;
   - the Signer login works;
   - network denial works for the steps that read the store;
   - a private preview can't be reached without its token.

   The check is repeated after each macOS upgrade.

## Consequences

- The isolation covers every process an agent starts, from any vendor. Switching agent vendors
  changes nothing.
- Agents work in a separate session (fast user switching, or a terminal opened with `su -l` and
  used for nothing else). Toolchains are installed per account; the repository already pins Node
  and the Playwright cache per repository.
- Two exposures remain, each with its own control: localhost services are visible to every
  account (handled by the private preview's unguessable path, ADR-0073), and the shared folder
  (handled by the two-account group).
- A root or admin compromise of the Mac defeats every local boundary. This is listed in §10.
- `CLAUDE.md` and the harness rules are updated to match in the harness gate-change that follows
  this spec-change.
