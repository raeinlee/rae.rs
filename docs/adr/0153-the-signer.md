# ADR-0153: The signer: what it reads, shows, keeps and hands back

- Status: Proposed in the S5.10 to S5.12 PR (`m5/s5.10-signer`). Accepted when the owner merges it.
- Date: 2027-01-01
- Requirements: R-PUB-02, R-PUB-03, R-CRY-05, R-CRY-13, R-CRY-19
- Whitepaper: 0.21.4, §2.5, §4.4.1 to §4.4.3, §4.4.6, §4.4.9, §4.6.2, §4.6.3; no change to it
- Builds on: ADR-0069 (lifecycle), ADR-0078 (mine, then sign once), ADR-0080 (the signer), ADR-0144
  (the journal), ADR-0147 (the assembly)

## Context

§4.4.9 says what `vpw-sign` must do. It leaves open how it is called, what the exchange folder holds,
where the signer keeps its copy of the last state, and where the full hash and the time of the public tip
come from in a recovery. No slice of the plan names the command that makes the seed and genesis, though
S5.13 (the owner's rehearsal) needs it and `signer/` locks when this merges.

## Decision

### The exchange folder

`<exchange>` is the folder both accounts share (§2.5). Everything below is complete: another program can
be written from it.

**To the signer.** `vpw` writes one candidate, as a folder:

```
<exchange>/candidate/candidate.json
<exchange>/candidate/documents/site.json
<exchange>/candidate/documents/posts/<id>.md
<exchange>/candidate/documents/work/<id>.md
<exchange>/candidate/documents/log/<id>.json
```

- `documents/` holds each published document's exact bytes at its path (§4.4.3), and at least one. Any other
  file, folder, link or name, a `.DS_Store` included, refuses the whole candidate.
- `candidate.json` is `JCS` (§4.4.1), with no line feed at the end, of:

  ```
  {"v":1, "height":<h>, "tip":{"height":<t>, "H":"<64 hex>", "record":"<text>"}, "code":"<40 hex>"}
  ```

  | Field | Meaning |
  |---|---|
  | `v` | the version of this format, 1 |
  | `height` | the height the candidate was built for: `tip.height` + 1 |
  | `tip` | the newest block in the ledger repository: its height, its hash, and `blocks/<t>.json` as a string |
  | `code` | the adopted commit |

- Limits: 128 KiB for `candidate.json`, 1 MiB for a document, 64 MiB and 10,000 documents for a candidate.
- The Signer account must be able to read all of it: folders `750`, files `640`, in the shared group.
- Write it beside its place (`candidate.new/`), then rename it. An old `candidate/` is removed first.
- There is no claimed root. The signer works it out, and the assembly compares the signed record with the
  candidate (ADR-0147), so a claim would only repeat that.

**From the signer.** `<exchange>/record-<h>.json` holds exactly the record of block h, the bytes that go to
`blocks/<h>.json`. It is written under another name that starts with a dot, synced, and renamed, so
a reader sees the whole file or none. Its mode is `640`. Voiding block h deletes it. Nothing else is written
there.

**When the signer writes it:** after the owner approves; and again, without a question, whenever
`vpw-sign authorize` is run while block h is pending and the claims still name its height and its `prev`.

**How acceptance reaches the signer:** the next candidate's `tip` is the pending block.

### What the signer trusts

1. **A claim is compared, never believed.** `tip` must be the signer's own last accepted block, or its pending
   one, by height and hash; `height` must be the next one. Only `code` is taken from the candidate (§4.4.9),
   and a change of it is shown twice: in the summary, and after the differences.
2. **The signer's copy is in memory.** Each file is opened once, never through a link, and every later step uses
   the bytes read then.
3. **The time is the moment the review starts,** so the owner reads the time that is signed. A clock behind the
   last block's time stops the run; it is not moved forward, because a block's time is the clock's.
4. **Hidden characters** are everything Unicode calls a control, format, private, unassigned or ignorable
   character, every space but the plain one, and the empty Braille pattern. Tabs are shown too.

## Consequences

- `site.json` and each front matter are one line, so an edit in them shows as that whole line, before and after.
- `@noble/curves` and `@noble/hashes` are the site's versions, in a lockfile of the signer's own.
