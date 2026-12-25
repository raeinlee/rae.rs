# ADR-0099: Two tiers of rigor, M3 before the protocol core, the reference verifier in M5

- Status: Proposed in the `spec-change/tiers-and-order` PR (owner-directed `spec-change`).
  Accepted when the owner merges it.
- Date: 2026-12-13 (the owner's decisions of 2026-12-12)
- Amended by: ADR-0129 (light-tier code is accepted by smoke scenarios and preview evidence)
- Whitepaper: 0.12.0, §2.1 (P3, P4), §3.2 (R-CRY-06, R-CRY-18), §6.1, §6.6, §8, Appendices A and B
- Reaffirms: ADR-0068 (D-13, the three accounts).
- Amended 2026-12-13: light-tier coverage (whitepaper 0.12.1, §6.1), below.

## Context

The gauntlet holds every line of code to the same rules: test first (P3), coverage, mutation
testing, known-answer tests. Those rules exist because some mistakes can't be undone. A wrong
hash, a forged record that verifies, a draft that is published, or a bad genesis stays wrong
forever once it is signed, accepted or seen. A misaligned caption or a stuttering animation does
not: the next PR fixes it, and no visitor's trust depends on it.

M3 (the ASCII engine) and M6 (search) are mostly presentation: islands, wiring, styling and page
polish. Holding them to test first and mutation testing costs engineering time without
protecting anything that can't be fixed later.

Three more questions were open:

- **Order.** The plan ran the protocol core (S2.11 to S2.18) straight after the editorial
  boundary (S2.1 to S2.10). §8 already lets M3 run any time after S2.10.
- **The Python reference verifier** (R-CRY-18) was due in M2. Nothing irreversible depends on it
  until the genesis rehearsal (S5.13): M5's exit criteria require that rehearsal to verify with
  it, and genesis can never be redone without a new chain.
- **The Signer account** (D-13). E3 passed on 2026-12-12. The owner weighed whether a third
  account is worth its upkeep.

## Decision

### 1. Order

After S2.1 to S2.10 (the editorial boundary), M3 comes next, before S2.11 to S2.16 (the protocol
core). This is a plan change only: §8 sets no order between M2's protocol core and M3. M3 is
planned in `docs/plan.md` when it starts, and its first PR is the `gate-change` that brings the
light tier (§2).

### 2. Two tiers of rigor, by folder

- **Strict tier:** everything whose mistakes can't be fixed after publication: the protocol core
  (crypto, snapshot, chain, ec), the signer, the publication pipeline, the ledger repository,
  `/verify/`, the reference verifier, and the editorial boundary (anything that decides what gets
  published). The pure math in `src/lib/ascii/` and `src/lib/bloom/` (the engine core, R-CRY-15's
  filter maths, R-CRY-16's curve maths) is strict too, at its current mutation limit. Every
  current rule stays as it is: test first, coverage, mutation, known-answer tests and the
  boundary gates.
- **Light tier:** presentation code, whose mistakes are fixed in the next PR: M3's scenes,
  islands and their wiring, M6's search UI, styling, layout and page polish. It needs no test
  first (P3) and no mutation testing; it is accepted by smoke scenarios (G-BDD) and visual checks
  (G-VIS).
- **Both tiers:** every budget visitors feel stays strict: G-LH, G-JS (with `size-limit`),
  G-A11Y, G-BENCH and R-NFR-02.
- **Scope, not thresholds.** The tiers are defined by folder (whitepaper §6.1). No threshold is
  lowered and no exclude widened: G-MUT mutates only `src/lib/**`, and light-tier code lives
  outside it. Every code folder not named as light is strict.
- **Direction.** Strict code never depends on light code. The `gate-change` that brings the tiers
  adds a check for it.
- The whitepaper specifies the tiers (P3, P4, §6.1, §8's M3 and M6 exit criteria) so that the
  `gate-change` can implement them exactly. This PR changes no gate.

### 3. The Python reference verifier moves to M5

- It lands in M5, before S5.13 (the genesis rehearsal). Its slices, the plan's S2.17 and S2.18
  and the Python part of S4.3a (G-KAT's and G-CHAIN's cross-implementation checks), move there.
- Until it lands, G-KAT and G-CHAIN run the TypeScript side only, and so does every other check
  the whitepaper gives to both verifiers.
- R-CRY-18's milestone in `docs/requirements.yml` moves from M2 to M5, and M2's exit criterion
  "the fixtures of both implementations are byte-identical…" moves to M5.
- R-CRY-18's independence rule stays: the verifier is written from the whitepaper alone, by an
  agent that has never seen the TypeScript implementation.

### 4. The Signer account stays (D-13 reaffirmed)

The three accounts of ADR-0068 stand.

**Exit path.** The Signer account can later be replaced by moving the same seed into the Owner
account or onto a hardware key (D-18). The public key doesn't change, so the chain, its genesis
and the pin stay valid: no new genesis is needed. The cost is one `spec-change` (§2.5, §4.7) and
one slice (the signer's install and runbook).

Moving the other way, from a relaxed setup to a strict one, isn't possible without a new key: a
seed that has lived in a less isolated place must be assumed exposed, and a new key means a new
genesis (D-7). That is why the project starts strict.

## Consequences

- M3 and M6 move faster: their presentation slices skip test first and mutation, and their
  acceptance is a small set of smoke scenarios plus G-VIS baselines.
- A presentation bug can reach `master`. It is caught by G-BDD, G-VIS or the milestone's QA run,
  and fixed in the next PR. Nothing a visitor relies on cryptographically is in the light tier.
- G-COV's whole-repo limit (90%) still measures light-tier script files. Island code without
  unit tests lowers that figure; the `gate-change` that brings the tiers has to account for it
  without lowering the limit.
- From M2 to the end of M4, only the TypeScript implementation checks the protocol fixtures and
  the built site. A protocol mistake shared by the TypeScript verifier and generator is caught
  only when the reference verifier lands, still before anything is signed for real.
- The owner-controlled guidance (`CLAUDE.md`, `.claude/rules/testing.md`) still says "test first"
  without a tier. The `gate-change` that brings the tiers updates it.

## Amended 2026-12-13: light-tier coverage

The owner chose option (a) for the open point under Consequences: G-COV's whole-repo limit (90%)
keeps measuring light-tier script files, and no coverage exclude widens. Islands stay thin wiring;
logic that can be tested without a browser lives in `src/lib/`, in the strict tier. Why: excluding
light-tier files would be the widened exclude the tiers rule out (§6.1), and logic kept in
`src/lib/` stays where test first, G-COV's 98% and mutation testing reach it. Whitepaper 0.12.1
states the rule in §6.1's "Both tiers".
