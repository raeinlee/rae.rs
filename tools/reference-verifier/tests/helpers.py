"""TEST material only. The key's seed is a constant anyone can read here."""

import hashlib
import json
import sys
from pathlib import Path

import nacl.bindings as sodium
from nacl.signing import SigningKey

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import verify  # noqa: E402

TEST_KEY = SigningKey(hashlib.sha256(b"TEST KEY - NOT A SECRET").digest())
OTHER_TEST_KEY = SigningKey(hashlib.sha256(b"OTHER TEST KEY - NOT A SECRET").digest())
L = verify.GROUP_ORDER
P = 2**255 - 19
TIME = 1_800_000_000


def sha(data):
    return hashlib.sha256(data).digest()


def canon(value):
    """Written apart from verify.jcs on purpose."""
    if type(value) is dict:
        return b"{" + b",".join(canon(k) + b":" + canon(value[k]) for k in sorted(value)) + b"}"
    if type(value) is list:
        return b"[" + b",".join(map(canon, value)) + b"]"
    return json.dumps(value, ensure_ascii=False).encode()


def key_hex(key=TEST_KEY):
    return key.verify_key.encode().hex()


def mine(header, good=True):
    """The first nonce that meets the proof of work, or the first that doesn't."""
    before, after = canon({**header, "nonce": "@"}).split(b'"@"')
    nonce = 0
    while (sha(b"%s%d%s" % (before, nonce, after))[:2] == b"\0\0") != good:
        nonce += 1
    header = {**header, "nonce": nonce}
    return header, sha(canon(header))


def record_bytes(header, digest=None, key=TEST_KEY, sig=None):
    digest = digest or sha(canon(header))
    if sig is None:
        sig = key.sign(b"vpw-block-v1\n" + digest).signature
    return canon({"header": header, "sig": sig.hex()})


def seal(header, key=TEST_KEY, good=True):
    header, digest = mine(header, good)
    return record_bytes(header, digest, key)


def genesis_header(key=TEST_KEY, **changes):
    base = {"v": 1, "height": 0, "prev": "0" * 64, "time": TIME, "msg": "TEST genesis\n創世 \u2028 \"ok\""}
    return {**base, "key": key_hex(key), **changes}


def block_header(height, prev_record, root, **changes):
    prev = sha(canon(json.loads(prev_record)["header"])).hex()
    base = {"v": 1, "height": height, "prev": prev, "time": TIME + height, "root": root}
    return {**base, "code": "ab" * 20, **changes}


def mth(leaves):
    if not leaves:
        return sha(b"")
    if len(leaves) == 1:
        return leaves[0]
    k = 1
    while k * 2 < len(leaves):
        k *= 2
    return sha(b"\x01" + mth(leaves[:k]) + mth(leaves[k:]))


def audit_path(m, leaves):
    if len(leaves) == 1:
        return []
    k = 1
    while k * 2 < len(leaves):
        k *= 2
    if m < k:
        return audit_path(m, leaves[:k]) + [mth(leaves[k:])]
    return audit_path(m - k, leaves[k:]) + [mth(leaves[:k])]


def leaf(path, data):
    return sha(b"\x00" + sha(data) + path.encode())


def manifest_for(docs, height):
    paths = sorted(docs)
    leaves = [leaf(p, docs[p]) for p in paths]
    entries = [
        {"path": p, "hash": sha(docs[p]).hex(), "index": i,
         "proof": [h.hex() for h in audit_path(i, leaves)]}
        for i, p in enumerate(paths)
    ]
    return {"v": 1, "height": height, "root": mth(leaves).hex(), "documents": entries}


def chain_file(records):
    blocks = [{"record": json.loads(r), "ots": {"status": "none"}} for r in records]
    return {"v": 1, "asOf": TIME, "blocks": blocks}


OLD_DOCS = {"site.json": b'{"TEST":true}'}
DOCS = {
    "site.json": b'{"TEST":true}',
    "posts/one.md": b"---\n{}\n---\n\nTEST one\n",
    "posts/two-2.md": "---\n{}\n---\n\nTEST 二\n".encode(),
    "work/w.md": b"---\n{}\n---\n",
    "log/l.json": b'{"TEST":1}',
}


def root_of(docs):
    return manifest_for(docs, 1)["root"]


def write(root, files):
    for name, data in files.items():
        target = Path(root) / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)


def write_site(root, records, docs=DOCS):
    write(root, {f"chain/{h}.json": r for h, r in enumerate(records)})
    write(root, {"chain.json": canon(chain_file(records)), **docs})
    if len(records) > 1:
        write(root, {"manifest.json": canon(manifest_for(docs, len(records) - 1))})


def write_ledger(root, records):
    write(root, {f"blocks/{h}.json": r for h, r in enumerate(records)})


def cli(capsys, *args):
    """Run the program in process. Returns (exit code, its JSON result)."""
    code = verify.main([*map(str, args), "--json"])
    return code, json.loads(capsys.readouterr().out)


def steps(result):
    """The failed steps from the outside in, such as ["chain.3", "record.4"]."""
    found = []
    while result:
        found.append(result["step"])
        result = result.get("cause")
    return found


def small_order_points():
    """All canonical encodings of small-order points, and non-canonical ones."""
    identity = (1).to_bytes(32, "little")
    order2 = (P - 1).to_bytes(32, "little")
    order4 = [bytes(32), bytes(31) + b"\x80"]
    order8 = [
        bytes.fromhex(x)
        for x in (
            "26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05",
            "26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc85",
            "c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a",
            "c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac03fa",
        )
    ]
    return [identity, order2, *order4, *order8]


def noncanonical_points():
    sign = 1 << 255
    values = [P, P + 1, P | sign, (P + 1) | sign, 1 | sign, (P - 1) | sign, 2**255 - 1]
    # y = p + y0 for every y0 < 19: the only non-canonical y-coordinates there are.
    values += [P + y for y in range(2, 19)]
    return [v.to_bytes(32, "little") for v in values]


def mixed_order_points():
    good = TEST_KEY.verify_key.encode()
    return [sodium.crypto_core_ed25519_add(good, t) for t in small_order_points()[1:]]


def sign_with_r(r_point, r_scalar, digest):
    """A signature with a chosen R, whose S satisfies the equation up to R's torsion."""
    message = b"vpw-block-v1\n" + digest
    public = TEST_KEY.verify_key.encode()
    secret = bytearray(hashlib.sha512(TEST_KEY.encode()).digest()[:32])
    secret[0] &= 248
    secret[31] = secret[31] & 127 | 64
    k = int.from_bytes(hashlib.sha512(r_point + public + message).digest(), "little") % L
    s = (r_scalar + k * int.from_bytes(secret, "little")) % L
    return r_point + s.to_bytes(32, "little")
