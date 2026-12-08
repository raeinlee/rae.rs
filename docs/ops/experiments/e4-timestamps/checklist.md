# E4: OpenTimestamps in ledger-repo CI (on a disposable public repository)

**Who:** the owner. Agents create no repositories and submit nothing to calendars.
**Time:** about 30 minutes of hands-on work, spread over 1 to 3 days while Bitcoin confirms.
**Decides:** the timestamp tool and how the ledger repository's CI stamps, upgrades and checks proofs
(whitepaper §4.4.10, R-CRY-14). S5.15 waits on it; the client it confirms is recorded by ADR before M5.
**Results go in:** `results.md`, in this folder. Use the template at the end.

The kit is `repo/` in this folder, the whole content of the disposable repository. Its workflows are kept in
`repo/workflows/` so this repository never runs them; step 3 moves them to `.github/workflows/`:

| File | What it does |
|---|---|
| `blocks/1.json` | A synthetic test record, labelled as such. It is not a block of any chain |
| `requirements.in` | Top-level pins: `opentimestamps-client==0.8.0`, `opentimestamps==0.5.0`, `python-bitcoinlib==0.12.2` |
| `workflows/lock.yml` | Run by hand. Resolves the pins into a hash-pinned `requirements.txt` and commits it |
| `workflows/stamp.yml` | On a pushed record, runs `ots stamp` on the whole record file and commits `ots/<h>.ots` |
| `workflows/upgrade.yml` | Every 6 hours: runs `ots upgrade`, fetches the attested block's raw header from **two** sources (Blockstream and mempool.space), checks online, then re-checks **offline** from the saved snapshot inside a network namespace with no network. Commits the proof and `evidence/<h>.json` |
| `check_ots.py` | The checker. It confirms the proof commits to the record's SHA-256. Each source's raw 80-byte header must hash to the block hash that source reports. The sources must agree. The header's Merkle-root field must equal the digest the attestation commits to |

The actions are pinned by commit, with the same versions the engineering repository uses.

---

## A. Desk check: maintenance status (about 15 minutes)

**1. Record the status of each package.** Check PyPI and GitHub, and record in results.md for each: the latest
version, its date, the last commit in its repository, open issues, and whether the maintainers answer.

| Package | Latest version (seen 2026-12-07) | Released |
|---|---|---|
| `opentimestamps-client` | 0.8.0 | 2026-10-27 |
| `opentimestamps` | 0.5.0 | 2026-10-27 |
| `python-bitcoinlib` | 0.12.2 | 2023-06-03 (old; note whether it is still maintained) |

For comparison, record the same for the npm package `opentimestamps`.

**2. Check that the public calendars answer.**
```sh
for c in a.pool.opentimestamps.org b.pool.opentimestamps.org a.pool.eternitywall.com ots.btc.catallaxy.com; do
  printf '%-30s ' $c; curl -s -o /dev/null -m 10 -w '%{http_code}\n' https://$c/; done
```
Expect: at least 2 answer. Any HTTP status means the server is up. `000` means it is unreachable.

## B. Repository and pinning

**3. Create and push the disposable repository.**
1. On GitHub, under **your** account (never `agent-tenx`), create a **public** repository `vpw-e4-ots` with
   no template and no README.
2. Under Settings › Actions › General › Workflow permissions, choose "Read and write permissions".
3. Push the kit:
   ```sh
   cp -R <REPO>/docs/ops/experiments/e4-timestamps/repo ~/vpw-e4-ots && cd ~/vpw-e4-ots
   mkdir -p .github && mv workflows .github/workflows
   git init -b main && git add -A && git commit -m "E4 disposable" && git remote add origin <url> && git push -u origin main
   ```

Expect: the push starts a `stamp` run, which **fails** at the install step, because `requirements.txt` doesn't
exist yet. That failure is expected.

**4. Lock the dependencies.** Go to Actions › lock › Run workflow, then `git pull`.

Expect: a commit adds `requirements.txt`. Every package in it, including transitive ones such as
`pycryptodomex`, `GitPython` and `PySocks`, has one or more `--hash=sha256:` lines. Record the number of
packages.

Fail: the lock can't be produced, or `pip install --require-hashes` fails later. Pinning with hashes isn't
workable as specified, so record the error.

## C. Stamp

**5. Stamp the record.** Go to Actions › stamp › Run workflow.

Expect, in the log:
- `ots stamp` submits to at least 2 calendars;
- the `--info` JSON shows `record_sha256` equal to the value below, `pending_calendars` with 2 or more URLs,
  and `bitcoin_attestations: []`.

A commit adds `ots/1.ots`. Compute the reference value with:
```sh
shasum -a 256 blocks/1.json
```

Fail: fewer than 2 calendars accept the record.

## D. Upgrade and the Bitcoin anchor (1 to 3 days)

**6. Let the `upgrade` workflow run on its 6-hour schedule.** Run it by hand too if you like. Until a calendar
has put the record in a Bitcoin block, each run logs `upgrade 1: not complete yet` and `online check 1: rc=2`
(pending).

When it anchors, the log shows:
- `online check 1: rc=0`;
- `offline check 1 (no network): anchored`;
- a commit with the upgraded `ots/1.ots` and `evidence/1.json`.

Record:
- the Bitcoin height (`anchored_in_block`);
- the time from stamping to anchoring;
- the number of runs it took.

**Fail:**
- no anchor after 72 hours;
- `rc=1` (invalid) or `rc=3` (unverified: fewer than 2 usable sources that agree) while the proof has a
  Bitcoin attestation;
- the offline check fails although the online check passed.

**7. Cross-check the block hash independently.** Open `evidence/1.json` and take the `hash` for the anchored
height. Look the height up on a **third** explorer of your choice in a browser.

Expect: the block hash is the same.

**8. Tamper test.**
1. Edit `blocks/1.json` on GitHub's web editor: change one character inside the `note` string, and commit.
2. Run Actions › upgrade › Run workflow.

Expect: the log for record 1 shows `invalid: proof does not commit to this record's SHA-256`, and the check
fails.

Then revert that commit on GitHub. Fail: the run reports `anchored` for the changed record.

## E. Keep the evidence and clean up

**9. Keep the synthetic files for later.** Copy `blocks/1.json`, `ots/1.ots` and `evidence/1.json` into
`docs/ops/experiments/e4-timestamps/results/`. They are synthetic, and S5.15 can reuse them as fixture proofs: one pending,
one anchored. Keep the first pending `ots/1.ots` too, from the commit history:
```sh
git show <stamp commit>:ots/1.ots > .../results/1.pending.ots
```

**10. Clean up.**
1. Disable the workflows (Actions › each workflow › Disable).
2. Archive or delete `vpw-e4-ots`.
3. Run `rm -rf ~/vpw-e4-ots`.

---

## Results template (copy it into `results.md`, in this folder)

```md
# E4 results

- Dates: stamped …, anchored …
- Repository URL (disposable):

| Step | Expected | Observed | Pass? |
|---|---|---|---|
| 1 maintenance | recorded | | |
| 2 calendars up | ≥ 2 | | |
| 4 hash lock | every package hashed | | |
| 5 stamp | ≥ 2 calendars; digest matches | | |
| 6 anchor | rc=0 online; offline anchored without network; ≤ 72 h | | |
| 7 third explorer | same block hash | | |
| 8 tamper | invalid | | |

- Anchored height; hours to anchor; number of upgrade runs:
- Calendar failures seen:
- CI minutes used:

## Raw outputs
(the --info JSON from step 5; the final evidence/1.json; the log lines from steps 6 and 8)

## Verdict
Tool: opentimestamps-client (Python) in ledger CI is workable: yes / no (why). Pinning with hashes: yes / no.
```
