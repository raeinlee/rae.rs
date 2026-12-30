"""The two implementations of protocol v1 agree (R-CRY-18, S5.12b). TEST material only.

Run from the repository, in the reference verifier's environment (its README):

    tools/reference-verifier/.venv/bin/python -m pytest -p no:cacheprovider tests/cross-check

The TypeScript side is in tests/kat/. This file only compares: the Python code it runs is in
tools/reference-verifier/, which was written without sight of the TypeScript code.
"""

import hashlib
import json
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
CHAIN = ROOT / "tests/fixtures/chain"
VECTORS = ROOT / "tests/kat/vectors"
TOOL = ROOT / "tools/reference-verifier"
sys.path.insert(0, str(TOOL))

import verify  # noqa: E402

HOSTILE = json.loads((CHAIN / "hostile.json.expected").read_text("utf-8"))
EDGES = json.loads((VECTORS / "ed25519-edge-cases.json").read_text("utf-8"))

# The TypeScript verifier's name for each step, and the whitepaper's step (4.4.7) it stands for.
STEPS = {
    "format": {"record.1", "website.2"},
    "height": {"record.2", "chain.1"},
    "work": {"record.3"},
    "signature": {"record.4"},
    "genesis": {"chain.1"},
    "key": {"record.1"},  # part of the header's grammar (4.4.3)
    "prev": {"chain.3"},
    "time": {"chain.3"},
    "no-content": {"website.1"},
    "tip": {"website.2"},
    "paths": {"website.3"},
    "root": {"website.4"},
    "proof": {"website.4"},
    "document": {"website.5"},
}


class Served:
    """The files of a case, as a source for the website checks."""

    def __init__(self, files: dict[str, bytes]) -> None:
        self.files = files

    def get(self, path: str, limit: int) -> bytes:
        if path not in self.files:
            raise verify.Missing(path)
        return self.files[path]


def judge(case: dict) -> dict | None:
    records = [
        bytes.fromhex(HOSTILE["base"][r] if isinstance(r, int) else r) for r in case["records"]
    ]
    try:
        chain = verify.verify_chain(verify.RawChain(records))
        if "manifest" in case:
            files = {p: bytes.fromhex(b) for p, b in HOSTILE["documents"].items()}
            files["manifest.json"] = bytes.fromhex(case["manifest"])
            verify.verify_website(Served(files), chain)
    except verify.Invalid as error:
        inner = error
        while inner.cause is not None:
            inner = inner.cause
        return {"step": inner.step, "height": error.height}
    return None


@pytest.mark.parametrize("case", HOSTILE["cases"], ids=lambda case: case["name"])
def test_hostile_case(case):
    ours, theirs = judge(case), case["fails"]
    assert (ours is None) == (theirs is None), f"Python: {ours}, TypeScript: {theirs}"
    if theirs is not None:
        assert ours["step"] in STEPS[theirs["step"]]
        if "height" in theirs:
            assert ours["height"] == theirs["height"]


def test_there_are_cases_of_both_kinds():
    verdicts = [case["fails"] is None for case in HOSTILE["cases"]]
    assert verdicts.count(True) >= 4 and verdicts.count(False) >= 80


@pytest.mark.parametrize("point", EDGES["points"], ids=lambda point: point["name"])
def test_point(point):
    assert verify.point_ok(bytes.fromhex(point["bytes"])) == point["valid"]


@pytest.mark.parametrize("edge", EDGES["signatures"], ids=lambda edge: edge["name"])
def test_signature(edge):
    message = verify.SIGN_PREFIX + bytes.fromhex(EDGES["hash"])
    problem = verify.signature_problem(
        bytes.fromhex(edge["sig"]), message, bytes.fromhex(edge["A"])
    )
    assert (problem is None) == edge["valid"], problem


@pytest.fixture(scope="module")
def generated(tmp_path_factory):
    folder = tmp_path_factory.mktemp("fixtures")
    test_key = json.loads((CHAIN / "test-key.json").read_text("utf-8"))
    names = ("label", "seed", "publicKey")
    (folder / "key.json").write_text(json.dumps({name: test_key[name] for name in names}))
    command = [sys.executable, "-I", TOOL / "generate.py", CHAIN / "cases.json"]
    subprocess.run([*command, folder / "key.json", folder / "out"], check=True)
    return folder / "out"


def test_the_generator_gives_the_same_bytes(generated):
    expected = CHAIN / "expected"
    stored = {str(p.relative_to(expected)) for p in expected.rglob("*") if p.is_file()}
    ours = {}
    for file in generated.rglob("*.json"):
        name, data = str(file.relative_to(generated)), file.read_bytes()
        if name == "blocks/0.json":  # stored as its hash (generate.ts says why)
            ours[f"{name}.sha256"] = f"{hashlib.sha256(data).hexdigest()}\n".encode()
        else:
            ours[f"{name}.expected"] = data
    assert ours.keys() == stored
    for name, data in ours.items():
        assert data == (expected / name).read_bytes(), name
