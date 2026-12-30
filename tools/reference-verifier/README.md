# Reference verifier

`verify.py` checks a published chain, a whole website or one document against protocol v1. It was
written from the whitepaper alone (§4.4, R-CRY-18), without sight of the TypeScript verifier, so
that a mistake in one is unlikely to be repeated in the other.

## Install

You need Python 3.13 or later. The hashes cover CPython 3.13 on macOS (arm64) and Linux (x86_64
and arm64).

```sh
python3.13 -m venv .venv
.venv/bin/pip install --require-hashes --only-binary :all: -r requirements.txt
```

PyNaCl must be 1.6.2 or later: the libsodium in older versions accepts some bad points
(CVE-2025-69277). The program tests for this each time it starts.

## Run

A source is a directory or an `https://` address.

```sh
.venv/bin/python -I verify.py chain    https://example.org --pin chain.pin.json
.venv/bin/python -I verify.py website  https://example.org --pin chain.pin.json
.venv/bin/python -I verify.py document https://example.org posts/my-post.md --file saved.md
.venv/bin/python -I verify.py chain    path/to/ledger --ledger
```

- `--pin FILE`: the genesis hash and key you expect. **Without it, the program can't tell whose
  chain it is**, and says so.
- `--checkpoint HEIGHT:HASH`: a tip you kept earlier. Every valid result prints one.
- `--against LEDGER`: also compare with a copy of the ledger repository.
- `--ledger`: the source is a ledger repository (`blocks/<h>.json`), not a website.
- `document` takes the proof from the site's manifest. To check an older state, give `--height`,
  `--index`, `--size` and `--proof` instead.
- `--json`: print the result as JSON.

| Exit code | Meaning |
|---|---|
| 0 | Valid |
| 3 | Invalid. The output names the first step that failed (§4.4.7) |
| 2 | Could not check: a network or file error, a limit, or a wrong argument. Not a verdict |

A chain that holds only its genesis is valid, and the output says that no content is committed.

Some rules have no step number in §4.4.7. They are reported as `equivocation` (two different valid
records at one height), `mirror.1` (`/chain.json` is malformed), `mirror.2` (`/chain.json` and
`/chain/<h>.json` disagree), `ledger` and `checkpoint`.

A file that the chain or the manifest lists, but that the source says does not exist, makes the
result invalid. If the entry file itself is missing (`chain.json`, `manifest.json`), the result is
"could not check". If a site is being updated during a run, run it again.

## What it does not check

- That this is the canonical chain. That is the ledger repository's word (§4.4.8): use `--against`.
- That you were shown the latest state. Use a checkpoint or the ledger.
- OpenTimestamps proofs, the statuses in `/chain.json`, and whether a block's time is true.
- Whether a block's `code` commit exists, was approved, or built the site.
- The web pages. Only the published documents are checked, not the HTML made from them, nor the
  content type they are served with.
- Whether a document's bytes follow the projection's rules (§4.4.5). Only their hash is checked.
- A tree size given with `--size`. The root does not commit to it.
- Records past the next height on a website: a server can't be asked for a list of its files.

It follows no redirects and no symbolic links. It refuses records over 1 MiB, documents, manifests
and `/chain.json` over 16 MiB, and chains over 100,000 blocks.

## Make TEST fixtures

`generate.py` makes a chain and its manifests from a list of states. It was written from §4.4 alone,
like the verifier, so that its files can be compared byte for byte with the TypeScript
implementation's.

**It only ever signs with the TEST key** of §4.4.11, whose seed is public. It makes that key from its
public text, and stops if the key file holds any other seed or a public key that doesn't match.

```sh
.venv/bin/python -I generate.py CASES KEY OUT
```

- `CASES`: `{"label", "genesis": {"time", "msg"}, "states": [{"name", "time", "code", "documents":
  [{"path", "text"}]}]}`. Each state is one block, from height 1. Documents can be in any order, and
  a state can have none. `text` is hashed exactly as given: the rules of §4.4.5 are not applied.
- `KEY`: `{"label", "seed", "publicKey"}`, in hex.
- `OUT`: a directory to create. It must not exist.

It writes `OUT/blocks/<h>.json` for every height from 0, and `OUT/manifests/<h>.json` from 1. The same
input always gives the same bytes. The labels and names are not written anywhere. The exit code is 0,
or 2 with a message when it refuses the input.

`OUT` has a ledger's layout, so `verify.py chain OUT --ledger` checks its chain.

## Tests

```sh
.venv/bin/pip install --require-hashes --only-binary :all: -r requirements-dev.txt
.venv/bin/python -m pytest
```

The tests make their own chains with keys marked TEST, derived from constants in `tests/helpers.py`.
