"""generate.py: TEST fixtures only, and exactly the bytes of 4.4."""

import hashlib
import json
import subprocess
import sys
from pathlib import Path

import helpers as h
import pytest
import test_worked_examples as worked
import verify
from nacl.signing import SigningKey

import generate

PUBLIC_TEXT = b"vpw-test-seed-v1"  # 4.4.11: everything about the TEST key follows from this
CODE = "3124169ea38e3f58aa6ec3fb937d4ce8b63b3e34"
SIZES = [5, 0, 8, 1, 3, 2]


def key_file(text=PUBLIC_TEXT, **changes):
    private = hashlib.sha256(text).digest()
    public = SigningKey(private).verify_key.encode().hex()
    return {"label": "TEST", "seed": private.hex(), "publicKey": public, **changes}


def state(docs, time, name="TEST state", code=CODE):
    documents = [{"path": path, "text": text} for path, text in docs]
    return {"name": name, "time": time, "code": code, "documents": documents}


def cases(*states, time=h.TIME, msg="TEST"):
    return {"label": "TEST", "genesis": {"time": time, "msg": msg}, "states": list(states)}


def inputs(folder, the_cases, the_key=None):
    """Write both input files; bytes are written as they are."""
    folder.mkdir(exist_ok=True)
    paths = []
    the_key = key_file() if the_key is None else the_key
    for name, value in (("cases.json", the_cases), ("key.json", the_key)):
        data = value if type(value) is bytes else json.dumps(value).encode()
        (folder / name).write_bytes(data)
        paths.append(str(folder / name))
    return [*paths, str(folder / "out")]


def files(root):
    return {str(p.relative_to(root)): p.read_bytes() for p in Path(root).rglob("*") if p.is_file()}


def run(args):
    program = [sys.executable, "-I", generate.__file__]
    return subprocess.run([*program, *args], capture_output=True, text=True, check=False)


def refused(capsys, args, *words):
    """A clear error, exit code 2, and nothing written."""
    assert generate.main(args) == 2
    captured = capsys.readouterr()
    assert captured.err.startswith("error: ") and captured.err.count("\n") == 1
    assert captured.out == ""
    for word in words:
        assert word in captured.err
    assert not Path(args[2]).exists()
    return captured.err


# --- The worked example ---


def worked_cases():
    message = json.loads(worked.HEADER_0)["msg"]
    docs = [(path, text) for path, (text, _, _) in worked.DOCS.items()]
    return cases(state(docs[::-1], 1798848000), time=1798761600, msg=message)


def test_the_worked_example_and_a_second_run(tmp_path):
    entries = [
        {"hash": digest, "index": i, "path": path, "proof": worked.PROOFS[i]}
        for i, (path, (_, digest, _)) in enumerate(worked.DOCS.items())
    ]
    manifest = {"documents": entries, "height": 1, "root": worked.ROOT, "v": 1}
    expected = {
        "blocks/0.json": worked.RECORD_0.encode(),
        "blocks/1.json": worked.RECORD_1.encode(),
        "manifests/1.json": h.canon(manifest),
    }
    for name in ("first", "second"):
        args = inputs(tmp_path / name, worked_cases())
        done = run(args)
        assert (done.returncode, done.stderr) == (0, "")
        assert files(args[2]) == expected


# --- A longer chain ---


def documents(n):
    """n documents, never in path order when there are two or more."""
    docs = [
        ("work/w.md", "---\n{}\n---\n"),
        ("site.json", '{"TEST":"사이트"}'),
        ("posts/a-b.md", "---\n{}\n---\n\nTEST 二 \U0001f9ea e\u0301 \u2028\n"),
        ("posts/a.md", f"---\n{{}}\n---\n\nTEST {n}\n"),
        ("posts/a1.md", ""),
        ("log/z.json", '{"TEST":1}'),
        ("log/a.json", '{"TEST":2}'),
        ("posts/0.md", "TEST\r\n\ttext is hashed as it is given"),
    ]
    return docs[:n]


@pytest.fixture(scope="module")
def chain(tmp_path_factory):
    # The first two states share the genesis's time: time never decreases, but may repeat.
    states = [state(documents(n), h.TIME + max(0, i - 1)) for i, n in enumerate(SIZES)]
    message = "TEST 創世\nsecond line \u2028 \"quoted\" \\ é \U0001f9ea \"nonce\":0,"
    args = inputs(tmp_path_factory.mktemp("chain") / "in", cases(*states, msg=message))
    assert generate.main(args) == 0
    return Path(args[2]), message


def test_exactly_the_expected_files(chain):
    out, message = chain
    expected = {f"blocks/{i}.json" for i in range(7)} | {f"manifests/{i}.json" for i in range(1, 7)}
    assert set(files(out)) == expected
    genesis = json.loads((out / "blocks/0.json").read_bytes())["header"]
    assert genesis["msg"] == message
    assert message.replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n").encode() in (
        out / "blocks/0.json"
    ).read_bytes()


def test_the_ledger_is_valid(chain, capsys):
    code, result = h.cli(capsys, "chain", chain[0], "--ledger")
    assert code == 0 and result["tip"]["height"] == len(SIZES)


@pytest.mark.parametrize("height, size", list(enumerate(SIZES, start=1)))
def test_every_state_is_a_valid_website(chain, tmp_path, capsys, height, size):
    records = [(chain[0] / f"blocks/{i}.json").read_bytes() for i in range(height + 1)]
    docs = {path: text.encode() for path, text in documents(size)}
    assert len(docs) == size and (size < 2 or list(docs) != sorted(docs))
    manifest = (chain[0] / f"manifests/{height}.json").read_bytes()
    assert manifest == h.canon(h.manifest_for(docs, height))
    h.write_site(tmp_path, records, docs)
    (tmp_path / "manifest.json").write_bytes(manifest)
    code, result = h.cli(capsys, "website", tmp_path)
    assert code == 0 and result["documents"] == size


def test_the_first_nonce_is_taken(chain):
    header = json.loads((chain[0] / "blocks/0.json").read_bytes())["header"]
    nonce = header.pop("nonce")
    assert h.mine(header)[0]["nonce"] == nonce


# --- Refusals ---


def test_only_the_test_key(tmp_path, capsys):
    other = key_file(b"another TEST text")
    error = refused(capsys, inputs(tmp_path / "a", cases(), other), "TEST seed")
    assert other["seed"] not in error
    mixed = key_file(publicKey=other["publicKey"])
    refused(capsys, inputs(tmp_path / "b", cases(), mixed), "publicKey")
    upper = key_file(seed=key_file()["seed"].upper())
    refused(capsys, inputs(tmp_path / "c", cases(), upper), "TEST seed")


@pytest.mark.parametrize("bad", [b"", b"[]", b'{"label":"TEST"}', h.canon(key_file(extra="x"))])
def test_a_malformed_key_file(tmp_path, capsys, bad):
    refused(capsys, inputs(tmp_path / "in", cases(), bad), "KEY")


def test_an_existing_out_is_left_alone(tmp_path, capsys):
    args = inputs(tmp_path / "in", cases())
    out = Path(args[2])
    out.mkdir()
    assert generate.main(args) == 2 and "exists" in capsys.readouterr().err
    assert list(out.iterdir()) == []
    out.rmdir()
    out.symlink_to(tmp_path / "nowhere")
    assert generate.main(args) == 2 and "exists" in capsys.readouterr().err
    assert not (tmp_path / "nowhere").exists()


SITE = ("site.json", "{}")
GOOD = state([SITE], h.TIME)
BAD_CASES = [
    (b"{", "not-json"),
    (b"\xff", "not-utf8"),
    (b'{"label":"a","label":"b"}', "duplicate-key"),
    ([], "not-an-object"),
    ({**cases(), "more": 1}, "unknown-field"),
    ({**cases(), "label": 1}, "label"),
    ({**cases(), "states": {}}, "states"),
    ({"label": "TEST", "states": []}, "genesis"),
    (cases(msg=""), "header.msg"),
    (cases(msg="e\u0301"), "header.msg"),
    (cases(msg="a\tb"), "header.msg"),
    (cases(time=True), "header.time"),
    (cases(time="1"), "header.time"),
    (cases(time=2**53), "integer-too-large"),
    (cases({**GOOD, "name": 1}), "name"),
    (cases({k: v for k, v in GOOD.items() if k != "code"}), "code"),
    (cases({**GOOD, "code": "AB" * 20}), "header.code"),
    (cases({**GOOD, "time": h.TIME - 1}), "earlier"),
    (cases({**GOOD, "documents": {}}), "documents"),
    (cases({**GOOD, "documents": [{"path": "site.json"}]}), "text"),
    (cases({**GOOD, "documents": [{"path": "site.json", "text": 1}]}), "text"),
    (cases(state([SITE, SITE], h.TIME)), "twice"),
    (cases(state([("drafts/a.md", "")], h.TIME)), "path"),
    (cases(state([("site.json\n", "")], h.TIME)), "path"),
    (cases(state([("site.json", "\ud800")], h.TIME)), "lone-surrogate"),
]


@pytest.mark.parametrize("bad, word", BAD_CASES)
def test_bad_cases(tmp_path, capsys, monkeypatch, bad, word):
    def mined(*_):
        raise AssertionError("bad cases must be refused before any mining")

    monkeypatch.setattr(generate, "mine", mined)
    refused(capsys, inputs(tmp_path / "in", bad), "CASES", word)


def test_missing_files_and_arguments(tmp_path, capsys):
    args = inputs(tmp_path / "in", cases())
    refused(capsys, [str(tmp_path / "none"), *args[1:]], "CASES", "none", "No such file")
    refused(capsys, [*args[:2], str(tmp_path / "no" / "out")], "no/out")
    with pytest.raises(SystemExit) as caught:
        generate.main(args[:2])
    assert caught.value.code == 2


def test_the_program_fails_cleanly(tmp_path):
    done = run(inputs(tmp_path / "in", cases(), key_file(b"another TEST text")))
    assert done.returncode == 2 and "TEST seed" in done.stderr and "Traceback" not in done.stderr


def test_the_seed_is_derived_in_the_source():
    assert key_file()["seed"] not in Path(generate.__file__).read_text("utf-8")
    assert verify.point_ok(bytes.fromhex(key_file()["publicKey"]))
