"""Every value in 4.4.11, recomputed."""

import hashlib
import json

import helpers as h
import pytest
import verify
from nacl.signing import SigningKey

# The TEST seed, by its derivation in 4.4.11. The public key below shows that it is the right one.
SEED = hashlib.sha256(b"vpw-test-seed-v1").hexdigest()
PUBLIC_KEY = "3fb130ce3e1d2807bcbe9aa3dd4e9108115bfef5089e0896d0f30bd7b4e26147"
DOCS = {
    "log/2026-01-test.json": (
        '{"date":"2026-01-15","kind":"release","title":"TEST release for the worked example"}',
        "065bfeb203c4a04cf6ee4f75cac59022a5c2731a614ee80963fdff8b2bc36b11",
        "b37119d63e49e773d1161e45a043519a26f904c1e0926db3129cd11956512469",
    ),
    "posts/worked-example.md": (
        '---\n{"date":"2026-01-20","lang":"en","summary":"A TEST post for the protocol v1 worked'
        ' examples.","tags":["example","test"],"title":"Worked example"}\n---\n\n'
        "Hello, chain. This TEST document exists only to show the arithmetic.\n",
        "b311b978ef65f409a424f623b4693e02a6f20c35b8b1ca69383543f6bbd23bfd",
        "ecabe214d0a8dff55e295da572c37dfce885d15d120f500153d1af379d93b7fb",
    ),
    "work/test-entry.md": (
        '---\n{"featured":false,"links":[],"order":1,"orgDescriptor":"A TEST organization",'
        '"orgVisibility":"redacted","outcomes":[],"period":{"start":"2025-01"},"role":"TEST role",'
        '"stack":["typescript"],"title":"TEST work entry"}\n---\n',
        "8c03a2486750fc201fb47e1907c27da4ed1138fe26dcf1a5607f3aa8dd6243e1",
        "62ceef725587ad6e51ad412607073f50550678f543fb93f2b665bb327ab05b8e",
    ),
}
LEAVES = [leaf for _, _, leaf in DOCS.values()]
NODE_01 = "70d267266cad10bb176477a7a1694cf175dec07eb53ad1f82275d2eac9bf79a1"
ROOT = "8ed2ba3cf647abcd8b585c6d50ef206c9a58bc095688ae6fcae5a2303447c179"
HEADER_0 = (
    '{"height":0,"key":"' + PUBLIC_KEY + '","msg":"TEST genesis for the protocol v1 worked examples. '
    'This is not the owner\'s chain.","nonce":460,"prev":"' + "0" * 64 + '",'
    '"time":1798761600,"v":1}'
)
H0 = "0000c21358b2bd0388e285922318f66c1fd178ec77e470daf1ae1b5fe1cd77e7"
SIG_0 = (
    "c0852f677a7318d9e146b907dca3456d840f0697f10d9cad3be9f12840df96df"
    "4b822c7245063a04211c869473acabe55f92eeaefe30843180c13f2b02633b00"
)
HEADER_1 = (
    '{"code":"3124169ea38e3f58aa6ec3fb937d4ce8b63b3e34","height":1,"nonce":104184,'
    '"prev":"' + H0 + '","root":"' + ROOT + '","time":1798848000,"v":1}'
)
H1 = "00001c660d482ec69193941ea95c343a459a8d263a4c3fae119bc830abc47037"
SIG_1 = (
    "79638636c5addc4fd139d076b9436218d5672947fd0a12247b4f0d18fbae0ab6"
    "6e54dff683561473ea5a4622d496019e62a38c6c8b960e238557c7c8e88fe60c"
)
RECORD_1 = '{"header":' + HEADER_1 + ',"sig":"' + SIG_1 + '"}'
RECORD_0 = '{"header":' + HEADER_0 + ',"sig":"' + SIG_0 + '"}'
FINGERPRINT = """\
································
······██████······████····████··
········████··██··██····██······
····██··██████··████······████··
██····██······████····██····████
██····██··██··········████████··
██··██··██····██··██··██████····
····████··██········██████··██··
··██······██··████····████··██··
██······████··██····██····████··
····██████··██····██····████····
····██████████████··██··██████··
······██······████····████··████
████····██··········████········
██··██··██··████████······██····
··██████············████··██████"""


def test_key():
    assert SigningKey(bytes.fromhex(SEED)).verify_key.encode().hex() == PUBLIC_KEY
    assert verify.point_ok(bytes.fromhex(PUBLIC_KEY))


@pytest.mark.parametrize("path", DOCS)
def test_content_hash_and_leaf(path):
    text, content_hash, leaf = DOCS[path]
    assert hashlib.sha256(text.encode()).hexdigest() == content_hash
    assert verify.leaf_hash(bytes.fromhex(content_hash), path).hex() == leaf


def test_tree():
    leaves = [bytes.fromhex(x) for x in LEAVES]
    assert list(DOCS) == sorted(DOCS)
    assert verify.node_hash(leaves[0], leaves[1]).hex() == NODE_01
    assert verify.tree_root(leaves).hex() == ROOT
    empty = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
    assert verify.tree_root([]).hex() == empty


PROOFS = [[LEAVES[1], LEAVES[2]], [LEAVES[0], LEAVES[2]], [NODE_01]]


@pytest.mark.parametrize("index", range(3))
def test_proofs(index):
    leaves = [bytes.fromhex(x) for x in LEAVES]
    proof = [bytes.fromhex(x) for x in PROOFS[index]]
    assert h.audit_path(index, leaves) == proof
    assert verify.proof_problem(index, 3, leaves[index], proof, bytes.fromhex(ROOT)) is None


@pytest.mark.parametrize(
    "text, header, digest, sig, nonce",
    [(RECORD_0, HEADER_0, H0, SIG_0, 460), (RECORD_1, HEADER_1, H1, SIG_1, 104184)],
)
def test_block(text, header, digest, sig, nonce):
    value = json.loads(header)
    assert verify.jcs(value) == header.encode()
    assert hashlib.sha256(header.encode()).hexdigest() == digest
    del value["nonce"]
    assert h.mine(value) == ({**value, "nonce": nonce}, bytes.fromhex(digest))
    message = bytes.fromhex("7670772d626c6f636b2d76310a") + bytes.fromhex(digest)
    assert message == verify.SIGN_PREFIX + bytes.fromhex(digest) and len(message) == 45
    assert SigningKey(bytes.fromhex(SEED)).sign(message).signature.hex() == sig
    assert verify.point_ok(bytes.fromhex(sig[:64]))
    record = verify.check_record(text.encode(), value["height"], bytes.fromhex(PUBLIC_KEY))
    assert record.hash.hex() == digest


def test_fingerprint():
    bits = f"{int(H1, 16):0256b}"
    rows = [bits[i : i + 16] for i in range(0, 256, 16)]
    drawn = "\n".join("".join("██" if bit == "1" else "··" for bit in row) for row in rows)
    assert drawn == FINGERPRINT


def test_the_example_as_a_website(tmp_path, capsys):
    docs = {path: text.encode() for path, (text, _, _) in DOCS.items()}
    records = [RECORD_0.encode(), RECORD_1.encode()]
    h.write_site(tmp_path, records, docs)
    entries = [
        {"hash": digest, "index": i, "path": path, "proof": PROOFS[i]}
        for i, (path, (_, digest, _)) in enumerate(DOCS.items())
    ]
    manifest = {"documents": entries, "height": 1, "root": ROOT, "v": 1}
    assert (tmp_path / "manifest.json").read_bytes() == h.canon(manifest)
    pin = tmp_path / "pin"
    pin.write_text(json.dumps({"key": PUBLIC_KEY, "genesis": H0}))
    code, result = h.cli(capsys, "website", tmp_path, "--pin", pin)
    assert code == 0 and result["tip"] == {"height": 1, "hash": H1} and result["documents"] == 3
