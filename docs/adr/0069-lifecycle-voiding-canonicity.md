# ADR-0069: Publication lifecycle: authorized, accepted and deployed; voiding and canonicity

- Status: Proposed in this PR. Accepted when the owner merges it.
- Date: 2026-12-07
- Change: spec-change, snapshot-ledger direction (`spec-change/snapshot-ledger-direction`)
- Whitepaper: 0.10.0, §3.6 (R-PUB-01 to R-PUB-03), §4.6
- Supersedes: the publishing flow of whitepaper 0.9.0 §4.3 (mint in a content PR, merge to
  deploy, stamp later), amendments (R-CRY-08, removed) and D-9's "agents mint in content PRs".

## Context

A signature can't be taken back. If the site were checked only after signing, a defect found
then would leave a signed state that must not go live. Even a state that is never deployed can
leak: its root, once public, confirms a guess about a low-entropy secret in it.

Publication has several steps that can fail independently: signing, adding the record to the
public ledger, uploading the site, and checking it live. Each needs a defined outcome.

The signer's history could be lost with a machine, or replayed from a backup. Two validly signed
records for the same height could then exist.

## Decision

1. **Validation comes before signing.** The candidate site is built with a placeholder block of
   the same shape and passes the whole publication gate before the owner is asked to authorize
   it. After signing, only deterministic assembly and verification remain: the assembled site
   must equal the rehearsal outside the block's own slots.
2. **Three separate states:**
   - **authorized:** the owner approved the state in the Signer account; private, durable in the
     signer's history, at most one pending;
   - **accepted:** the record is in the public ledger repository;
   - **deployed:** the live site's tip is that block, checked live.

   A block certifies authorization, not deployment. An accepted block that is never deployed is
   legitimate; the owner fixes forward with the next height.
3. **Void only before acceptance.** A pending authorization may be voided: its record bytes are
   erased and its height and hash kept, and the height can be used again. An accepted block can
   never be voided.
4. **Canonicity by first acceptance.** The canonical block at a height is the record accepted into
   the public ledger repository at that height, and accepted records never change. Any other
   validly signed record for that height is non-canonical: a voided authorization, one lost with
   a machine, or one replayed from a backup. The ledger repository's history and the earliest
   OpenTimestamps anchor show which record was accepted.
5. **Every failure is classed as retryable or terminal,** with its resolution (whitepaper §4.6):

   | Stage | Retryable | Terminal | Resolution |
   |---|---|---|---|
   | Prepare and rehearse | a crash, a flaky browser | the content fails a check | fix the content; nothing is signed |
   | Authorize | a crash before the durable write | the owner declines | nothing is signed; after the durable write the signer emits the same record again |
   | Assemble | a crash | output differs outside the block's slots, or verification fails | void, fix the code, adopt it, publish again |
   | Accept | a network or GitHub outage, authentication | the remote tip isn't `prev`, or the ledger was tampered with | retry, or investigate; voiding is still possible |
   | Deploy | a Cloudflare outage | a defect found after acceptance | retry, or leave the block accepted and not deployed and fix forward |
   | Live check | propagation delay | the served bytes differ | upload the saved build again; investigate the host |

6. **Recovery is fail-closed.** A signer whose history is missing refuses to authorize until the
   owner has entered the public tip (checked on another device), and has either handed over a
   surviving pending record (to complete or void) or typed an attestation that none exists.
7. **No amendments.** Editing a published document is plain editing; the next publication makes a
   new state block. There are no amendment blocks, reasons or revision counters, and only the
   owner publishes. Agents never mint, sign or publish.

## Consequences

- The ledger is ahead of the live site for a while after an accepted block whose deployment
  failed. The live check flags it.
- A stale authorization may surface after a recovery. It is non-canonical by rule, but it still
  shows that the key signed it (§10).
- The byte formats, the signer's history file and the recovery steps are specified as protocol
  v1 (§4.4) in the next minor version of the whitepaper.
