"""E4: check an OpenTimestamps proof for a record file against Bitcoin block headers.

  python check_ots.py <record> <proof.ots> --info
      Parse the proof and list its attestations. No network.
  python check_ots.py <record> <proof.ots> --online <snapshot.json>
      Fetch the raw 80-byte header of every attested block from two independent sources, save them
      to <snapshot.json>, then check the proof against them.
  python check_ots.py <record> <proof.ots> --offline <snapshot.json>
      Check the proof against a saved snapshot only. Opens no network connection.

The check is header-based, not JSON-field-based: each source's raw header must hash (double SHA-256)
to the block hash that source reports for the height, both sources must agree, and the header's
Merkle-root field (bytes 36..68, internal byte order) must equal the digest the attestation commits to.

Exit codes: 0 anchored, 1 invalid or error, 2 pending only, 3 unverified (too few sources).
"""

import hashlib
import json
import sys
import urllib.request

from opentimestamps.core.notary import BitcoinBlockHeaderAttestation, PendingAttestation
from opentimestamps.core.op import OpSHA256
from opentimestamps.core.serialize import StreamDeserializationContext
from opentimestamps.core.timestamp import DetachedTimestampFile

SOURCES = {
    "blockstream": "https://blockstream.info/api",
    "mempool": "https://mempool.space/api",
}
MIN_SOURCES = 2


def load(record_path, ots_path):
    data = open(record_path, "rb").read()
    with open(ots_path, "rb") as f:
        dtf = DetachedTimestampFile.deserialize(StreamDeserializationContext(f))
    if not isinstance(dtf.file_hash_op, OpSHA256):
        sys.exit(f"invalid: proof hash op is {dtf.file_hash_op}, expected sha256")
    if dtf.file_digest != hashlib.sha256(data).digest():
        sys.exit("invalid: proof does not commit to this record's SHA-256")
    pending, bitcoin = [], []
    for msg, att in dtf.timestamp.all_attestations():
        if isinstance(att, PendingAttestation):
            pending.append(att.uri)
        elif isinstance(att, BitcoinBlockHeaderAttestation):
            bitcoin.append((att.height, msg))
    return hashlib.sha256(data).hexdigest(), pending, bitcoin


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "ots-check"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode().strip()


def fetch(heights):
    snap = {}
    for h in sorted(set(heights)):
        snap[str(h)] = {}
        for name, base in SOURCES.items():
            try:
                bh = get(f"{base}/block-height/{h}")
                snap[str(h)][name] = {"hash": bh, "header": get(f"{base}/block/{bh}/header")}
            except Exception as e:  # recorded, not fatal: the threshold decides
                snap[str(h)][name] = {"error": str(e)}
    return snap


def check_height(height, msg, entries):
    good = []
    for name, e in entries.items():
        if "header" not in e:
            continue
        header = bytes.fromhex(e["header"])
        if len(header) != 80:
            continue
        if hashlib.sha256(hashlib.sha256(header).digest()).digest()[::-1].hex() != e["hash"]:
            continue  # source's header doesn't match its own block hash
        good.append((name, e["hash"], header[36:68] == msg))
    hashes = {g[1] for g in good}
    agree = len(good) >= MIN_SOURCES and len(hashes) == 1
    return {
        "height": height,
        "sources_ok": [g[0] for g in good],
        "sources_agree": agree,
        "merkle_root_matches": agree and all(g[2] for g in good),
        "block_hash": hashes.pop() if len(hashes) == 1 else None,
    }


def main(argv):
    if len(argv) < 4 or (argv[3] != "--info" and len(argv) < 5):
        sys.exit(__doc__)
    record, proof, mode = argv[1], argv[2], argv[3]
    digest, pending, bitcoin = load(record, proof)
    out = {"record_sha256": digest, "pending_calendars": pending, "bitcoin_attestations": [h for h, _ in bitcoin]}
    if mode == "--info":
        print(json.dumps(out, indent=2))
        return 0
    if mode == "--online":
        snap = fetch([h for h, _ in bitcoin])
        with open(argv[4], "w") as f:
            json.dump(snap, f, indent=2, sort_keys=True)
    elif mode == "--offline":
        snap = json.load(open(argv[4]))
    else:
        sys.exit(__doc__)
    results = [check_height(h, msg, snap.get(str(h), {})) for h, msg in bitcoin]
    out["checks"] = results
    anchored = [r for r in results if r["merkle_root_matches"]]
    if anchored:
        out["status"] = "anchored"
        out["anchored_in_block"] = min(r["height"] for r in anchored)
    elif any(r["sources_agree"] for r in results):
        out["status"] = "invalid"  # sources agree on the block, but it doesn't commit to this proof
    elif results:
        out["status"] = "unverified"  # fewer than MIN_SOURCES usable, agreeing sources
    else:
        out["status"] = "pending"
    print(json.dumps(out, indent=2))
    return {"anchored": 0, "invalid": 1, "pending": 2, "unverified": 3}[out["status"]]


if __name__ == "__main__":
    sys.exit(main(sys.argv))
