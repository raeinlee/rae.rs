# Experiments behind the M2–M7 plan

Time-boxed trials whose results the plan depends on. Each one either has a finished record here, or
is a kit the owner runs, with its results recorded in the same folder. Progress is tracked only in
`docs/plan.md` ("Owner trials").

These experiments are numbered E1 to E9. They are unrelated to the decrypt-on-read graduation gates
E1 to E7 in whitepaper §3.4.

## Kits the owner runs

Agents never run these steps: they create accounts, touch Cloudflare, create GitHub repositories or
submit to timestamp calendars.

| Trial | Kit | Results | Needed by |
|---|---|---|---|
| E3: account isolation, Signer login, network-deny sandbox, private localhost preview (D-13, §2.5) | [`e3-accounts/checklist.md`](e3-accounts/checklist.md) | `e3-accounts/results.md` | Before S2.1; S5.13 |
| E4: OpenTimestamps in a disposable public repository (R-CRY-14, §4.4.10) | [`e4-timestamps/checklist.md`](e4-timestamps/checklist.md) | `e4-timestamps/results.md`, with the synthetic proofs in `e4-timestamps/results/` | S5.15 |
| E2: hosting on disposable Cloudflare Workers (§4.6.5) | [`e2-hosting/checklist.md`](e2-hosting/checklist.md) | `e2-hosting/results.md` | S7.2 |

Each checklist ends with a results template. Once you've run a trial, either:
- fill in `results.md` yourself in an ordinary PR; or
- give the raw outputs to an agent session, which records them in that file and updates the plan.

The slice that needs a result reads it here.

## Finished records

| Experiment | Result | Where it is now |
|---|---|---|
| E1: JSON front matter through Astro's loader | Pass | Projection v1 (§4.4.5): edge whitespace rejected, `order` ≥ 0 (D-28, ADR-0079) |
| E5: publication gate runtime, one Lighthouse run | Pass | D-29 and the plan's operational parameters; S5.4 |
| E6: hardware-key signing | Not needed | D-18: a software seed now, a hardware key later without a protocol change |
| E7: JCS against `json.dumps`; Ed25519 agreement | Pass | §4.4 field grammar and point predicate (D-27, ADR-0078); PyNaCl (ADR-0082) |
| E8: macOS and Linux builds byte-identical | Pass | R-NFR-08; S4.3b handles the side finding about `node_modules/.bin` |
| E9: copy-coverage prototype | Pass | [`e9-copy-coverage.md`](e9-copy-coverage.md), for S2.2 and S2.3 |
