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

**When the signer writes it:** after the owner approves; when a recovery completes a surviving record; and
again, without a question, whenever `vpw-sign authorize` is run while block h is pending and the claims still
name its height and its `prev` (for genesis, `vpw-sign genesis`).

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

### The signer's home

`--home` names a folder only the Signer account can open (mode `700`, checked):

| Path | Holds |
|---|---|
| `seed` | the 32-byte seed as 64 hex characters and a line feed; mode `600`, checked |
| `history.log` | the history (§4.4.9) |
| `states/<H>/` | the documents of the last accepted block and of the pending one |
| `recovery.log` | the typed attestations, one `JCS` line each: `{"attestation", "t", "tip":{"H","height"}}` |
| `history.log.old-<t>` | an unreadable history that a recovery replaced |

5. **All folders are arguments.** None is written in the code. The commands are below. Approvals come from a
   terminal only: with a pipe on either side, the signer refuses. Exit status: 0 done, 1 stopped or declined, 2 a
   wrong command.

   ```
   signer/vpw-sign.ts init      --home <folder>
   signer/vpw-sign.ts genesis   --home <folder> --exchange <folder> --message <file>
   signer/vpw-sign.ts authorize --home <folder> --exchange <folder>
   signer/vpw-sign.ts void      --home <folder> --exchange <folder>
   signer/vpw-sign.ts recover   --home <folder> --exchange <folder> [--pending <file>]
   ```

6. **A copy in `states/` counts only if its root is the block's.** If it is missing or differs, the signer says
   that it has no copy, and shows every document as added.
7. **Every line of the history is checked when it is read:** its form, S1 to S5, and each record's work, link,
   time and signature under the signer's own key. Any fault makes the history unreadable.
8. **Voiding replaces the history file** with one where the record is gone from its `authorized` line and a
   `voided` line follows. It is the one change that isn't an append, because §4.4.9 asks for the erasure.
   The record in the exchange folder goes first, so a crash can't leave a voided record there.
9. **The history is read again just before each write.** If another run changed it, the signer stops.
10. **Signing is one function,** `sign` of the key that `openKey` returns (D-18). A hardware key replaces that file.

### The seed and genesis (not in the plan)

11. **`init` makes the seed and an empty `history.log` together,** and refuses to overwrite either. An empty history
    is a new chain's. A missing one is a loss. That is what tells a new key from a restored one.
12. **`genesis` takes the owner's message from a file,** drops one line feed at its end (editors add it), shows it
    with hidden characters visible, and asks for block 0's height like any other block. It is authorized,
    written, voided and accepted like any other block. It works only on a history with no accepted block.

### Recovery

13. **The full hash and the time of the public tip come from `tip.record`,** because the owner types only a prefix.
    The record must be valid under the signer's own key. The owner then types the height and at least the first
    8 characters of the hash, read on another device. The signer shows neither before they are typed.
14. **A surviving record** is given with `--pending <file>`. It must be the valid next block after that tip. If the
    unreadable history still holds such a record, the signer finds it itself, and no attestation is accepted in
    its place. The owner types `complete <h>` or `void <h>`.
15. **The recovered history** starts with the tip's `authorized` and `accepted` lines, so later checks are the same.
    It is written whole and renamed into place, after the attestation is durable. The old file is kept under
    another name, unless it holds the surviving record: no second copy of that may stay behind.
16. **`recover` works only on a history that is missing, unreadable or empty.** If a valid history no longer
    matches the ledger (an old backup), the owner moves the file away first.

## Consequences

- S5.5 writes the candidate and reads the record. S5.6's void must delete every copy of a voided record that `vpw`
  made, and must stop if the record reached the ledger: the signer can't know that and only says so.
- `site.json` and each front matter are one line, so an edit in them shows as that whole line, before and after.
- After a recovery, the first review shows every document as added.
- Node's permission flags, which deny a build the network, can't be used here: they also switch off `fsync`, and
  the history needs it more. Instead, a test allows the signer's code only Node's file, path, terminal and
  argument modules and `@noble`, so nothing in it can open a connection.
- A clock that was far ahead when a block was signed blocks the next one until that time has passed. The
  review shows the time before anything is signed.
- `@noble/curves` and `@noble/hashes` are the site's versions, in a lockfile of the signer's own.
