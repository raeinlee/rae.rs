"""Websites, documents, checkpoints and equivocation, through the command line."""

import json
import os

import helpers as h
import pytest
import verify


def failure(capsys, *args):
    code, result = h.cli(capsys, *args)
    assert code == 3 and result["result"] == "invalid", result
    return steps_and_reason(result)


def steps_and_reason(result):
    return h.steps(result), result["reason"], result.get("height")


def block_hash(record):
    return h.sha(h.canon(json.loads(record)["header"])).hex()


def edit_manifest(site, change):
    value = json.loads((site / "manifest.json").read_bytes())
    change(value)
    (site / "manifest.json").write_bytes(h.canon(value))


# --- valid ---


def test_valid_site(site, records, capsys, tmp_path):
    pin = tmp_path / "pin.json"
    pin.write_text(json.dumps({"genesis": block_hash(records[0]), "key": h.key_hex()}))
    for command in (["chain", site], ["website", site], ["document", site, "posts/one.md"]):
        code, result = h.cli(capsys, *command, "--pin", pin)
        assert code == 0 and result["notes"] == []
        assert result["tip"] == {"height": 2, "hash": block_hash(records[2])}


def test_without_a_pin_the_result_says_so(site, capsys):
    _, result = h.cli(capsys, "chain", site)
    assert any("no pin" in note for note in result["notes"])


def test_wrong_pin(site, records, capsys, tmp_path):
    pin = tmp_path / "pin.json"
    pin.write_text(json.dumps({"genesis": block_hash(records[1]), "key": h.key_hex()}))
    assert failure(capsys, "website", site, "--pin", pin) == (["chain.2"], "pin-genesis", 0)
    found = failure(capsys, "document", site, "site.json", "--pin", pin)
    assert found == (["document.3", "chain.2"], "pin-genesis", 0)


def test_genesis_only(tmp_path, records, capsys):
    h.write_site(tmp_path, records[:1])
    code, result = h.cli(capsys, "chain", tmp_path)
    assert code == 0 and any("no content is committed" in note for note in result["notes"])
    assert verify.main(["chain", str(tmp_path)]) == 0
    assert "no content is committed" in capsys.readouterr().out
    found = failure(capsys, "website", tmp_path)
    assert found == (["website.1"], "no-content-committed", None)
    found = failure(capsys, "document", tmp_path, "site.json")
    assert found == (["document.2"], "no-content-committed", 0)
    found = failure(capsys, "document", tmp_path, "site.json",
                    "--height", 0, "--index", 0, "--size", 1, "--proof", "")
    assert found == (["document.2"], "no-content-committed", 0)


# --- /chain.json and the mirrors ---


@pytest.mark.parametrize(
    "change, reason",
    [
        (lambda v: v.update(v=2), "bad-field"),
        (lambda v: v.update(asOf=True), "bad-field"),
        (lambda v: v.update(extra=1), "unknown-field"),
        (lambda v: v.pop("asOf"), "missing-field"),
        (lambda v: v.update(blocks={}), "bad-field"),
        (lambda v: v["blocks"][1].update(record="x"), "bad-field"),
        (lambda v: v["blocks"][1].pop("ots"), "missing-field"),
        (lambda v: v["blocks"][1].update(ots={"status": "other"}), "bad-field"),
        (lambda v: v["blocks"][1].update(ots={"status": "anchored"}), "missing-field"),
        (lambda v: v["blocks"][1].update(ots={"status": "none", "bitcoin": 1}), "unknown-field"),
        (lambda v: v["blocks"][1].update(ots={"status": "anchored", "bitcoin": True}), "bad-field"),
    ],
)
def test_chain_file_grammar(site, records, capsys, change, reason):
    value = h.chain_file(records)
    change(value)
    (site / "chain.json").write_bytes(h.canon(value))
    assert failure(capsys, "chain", site)[:2] == (["mirror.1"], reason)


def test_chain_file_statuses_are_not_judged(site, records, capsys):
    value = h.chain_file(records)
    value["blocks"][0]["ots"] = {"status": "anchored", "bitcoin": 0}
    value["blocks"][1]["ots"] = {"status": "pending"}
    (site / "chain.json").write_bytes(h.canon(value))
    assert h.cli(capsys, "chain", site)[0] == 0


def test_chain_file_must_be_canonical(site, records, capsys):
    (site / "chain.json").write_bytes(h.canon(h.chain_file(records)) + b"\n")
    assert failure(capsys, "chain", site)[:2] == (["mirror.1"], "not-canonical")


def test_empty_chain_file(site, capsys):
    (site / "chain.json").write_bytes(b'{"asOf":1,"blocks":[],"v":1}')
    assert failure(capsys, "chain", site) == (["chain.1"], "missing-record", 0)


def test_mirror_differs_without_equivocation(site, records, capsys):
    value = h.chain_file(records)
    value["blocks"][1]["record"]["sig"] = "0" * 128
    (site / "chain.json").write_bytes(h.canon(value))
    assert failure(capsys, "chain", site) == (["mirror.2"], "records-differ", 1)


def test_missing_and_extra_mirror_files(site, records, capsys):
    (site / "chain/1.json").rename(site / "chain/3.json")
    assert failure(capsys, "chain", site) == (["chain.3"], "missing-record", 1)
    h.write_site(site, records)
    assert failure(capsys, "chain", site) == (["mirror.2"], "unlisted-record", 3)


def test_a_tampered_record_fails_in_its_own_step(site, records, capsys):
    changed = json.loads(records[1])
    changed["header"]["root"] = "f" * 64
    bad = [records[0], h.canon(changed), records[2]]
    h.write_site(site, bad)
    assert failure(capsys, "website", site) == (["chain.3", "record.3"], "proof-of-work", 1)


# --- equivocation ---


@pytest.fixture
def fork(records):
    return h.seal(h.block_header(1, records[0], h.root_of({"site.json": b"{}"})))


def test_equivocation_inside_a_site(site, records, fork, capsys):
    (site / "chain.json").write_bytes(h.canon(h.chain_file([records[0], fork, records[2]])))
    assert failure(capsys, "chain", site) == (["equivocation"], "two-valid-records", 1)
    # Also when the served record is the one that breaks the next link.
    h.write_site(site, records)
    (site / "chain/1.json").write_bytes(fork)
    assert failure(capsys, "website", site) == (["equivocation"], "two-valid-records", 1)
    found = failure(capsys, "document", site, "site.json")
    assert found == (["document.3", "equivocation"], "two-valid-records", 1)


def test_two_signatures_over_one_hash_are_two_records(site, records, capsys):
    scalar = 777
    r = h.sodium.crypto_scalarmult_ed25519_base_noclamp(scalar.to_bytes(32, "little"))
    header = json.loads(records[2])["header"]
    digest = h.sha(h.canon(header))
    second = h.record_bytes(header, digest, sig=h.sign_with_r(r, scalar, digest))
    (site / "chain/2.json").write_bytes(second)
    assert failure(capsys, "chain", site) == (["equivocation"], "two-valid-records", 2)


def test_against_a_ledger(site, records, fork, capsys, tmp_path):
    ledger = tmp_path / "ledger"
    h.write_ledger(ledger, records)
    assert h.cli(capsys, "chain", site, "--against", ledger)[0] == 0
    (ledger / "blocks/2.json").unlink()
    code, result = h.cli(capsys, "chain", site, "--against", ledger)
    assert code == 0 and any("2 records" in note for note in result["notes"])
    h.write_ledger(ledger, [records[0], fork])
    found = failure(capsys, "chain", site, "--against", ledger)
    assert found == (["equivocation"], "two-valid-records", 1)
    h.write_ledger(ledger, [h.seal(h.genesis_header(h.OTHER_TEST_KEY), h.OTHER_TEST_KEY)])
    (ledger / "blocks/1.json").write_bytes(records[1])
    found = failure(capsys, "chain", site, "--against", ledger)
    assert found == (["ledger"], "records-differ", 0)


def test_ledger_layout(tmp_path, records, capsys):
    h.write_ledger(tmp_path, records)
    assert h.cli(capsys, "chain", tmp_path, "--ledger")[0] == 0
    (tmp_path / "blocks/1.json").unlink()  # a gap must not read as a shorter, valid chain
    found = failure(capsys, "chain", tmp_path, "--ledger")
    assert found == (["chain.3"], "missing-record", 1)


# --- checkpoint ---


def test_checkpoint(site, records, capsys):
    for command in (["chain", site], ["website", site], ["document", site, "site.json"]):
        outer = ["document.3"] if command[0] == "document" else []
        for height in range(3):
            kept = f"{height}:{block_hash(records[height])}"
            assert h.cli(capsys, *command, "--checkpoint", kept)[0] == 0
        found = failure(capsys, *command, "--checkpoint", f"1:{block_hash(records[2])}")
        assert found == ([*outer, "checkpoint"], "checkpoint-hash", 1)
        found = failure(capsys, *command, "--checkpoint", f"3:{block_hash(records[2])}")
        assert found == ([*outer, "checkpoint"], "checkpoint-beyond-tip", 3)


# --- website ---


def swap(value):
    docs = value["documents"]
    docs[0], docs[1] = docs[1], docs[0]
    docs[0]["index"], docs[1]["index"] = 0, 1


def set_entry(i, **changes):
    return lambda value: value["documents"][i].update(changes)


def duplicate(value):
    value["documents"].insert(1, {**value["documents"][0], "index": 1})
    for i, entry in enumerate(value["documents"]):
        entry["index"] = i


def drop_last(value):
    value["documents"].pop()


BAD_PATHS = [
    "../secret", "/site.json", "posts/../site.json", "posts/a/b.md", "posts/A.md", "posts/a_b.md",
    "posts/-a.md", "posts/a-.md", "posts/a--b.md", "posts/.md", "posts/a.json", "log/a.md",
    "posts/a.md\n", "posts/é.md", "drafts/a.md", "site.yml", "", "posts/%2e%2e.md", "posts/a.md?x",
    "posts/\u0661.md", "https://example.com/posts/a.md", "posts\\a.md", "posts/a.md\0",
]

MANIFEST = {
    "v": (lambda v: v.update(v=2), "website.2", "bad-field"),
    "height is true": (lambda v: v.update(height=True), "website.2", "bad-field"),
    "another height": (lambda v: v.update(height=1), "website.2", "manifest-height"),
    "another root": (lambda v: v.update(root="0" * 64), "website.2", "manifest-root"),
    "root in uppercase": (lambda v: v.update(root=v["root"].upper()), "website.2", "bad-field"),
    "unknown field": (lambda v: v.update(time=1), "website.2", "unknown-field"),
    "missing field": (lambda v: v.pop("documents"), "website.2", "missing-field"),
    "entry with an unknown field": (set_entry(0, size=1), "website.2", "unknown-field"),
    "hash with a line feed": (set_entry(0, hash="a" * 64 + "\n"), "website.2", "bad-field"),
    "index as a string": (set_entry(0, index="0"), "website.2", "bad-field"),
    "proof as a string": (set_entry(0, proof="a" * 64), "website.2", "bad-field"),
    "short proof hash": (set_entry(0, proof=["a" * 62]), "website.2", "bad-field"),
    "path as a number": (set_entry(0, path=1), "website.2", "bad-field"),
    "order": (swap, "website.3", "path-order"),
    "duplicate path": (duplicate, "website.3", "duplicate-path"),
    "index not its position": (set_entry(1, index=2), "website.3", "bad-index"),
    "another content hash": (set_entry(1, hash="0" * 64), "website.4", "wrong-root"),
    "another path": (set_entry(1, path="posts/onf.md"), "website.4", "wrong-root"),
    "a document left out": (drop_last, "website.4", "wrong-root"),
    "no documents": (lambda v: v.update(documents=[]), "website.4", "wrong-root"),
    "wrong proof": (set_entry(1, proof=["0" * 64] * 3), "website.4", "proof-wrong-root"),
    "short proof": (set_entry(1, proof=[]), "website.4", "proof-too-short"),
    "long proof": (set_entry(4, proof=["0" * 64] * 9), "website.4", "proof-too-long"),
    **{f"path {p!r}": (set_entry(0, path=p), "website.3", "bad-path") for p in BAD_PATHS},
}


@pytest.mark.parametrize("name", MANIFEST)
def test_manifest(site, capsys, name):
    change, step, reason = MANIFEST[name]
    edit_manifest(site, change)
    assert failure(capsys, "website", site)[:2] == ([step], reason)


def test_manifest_bytes_are_canonical(site, capsys):
    data = (site / "manifest.json").read_bytes()
    (site / "manifest.json").write_bytes(data + b"\n")
    assert failure(capsys, "website", site)[:2] == (["website.2"], "not-canonical")


def test_every_document_is_checked(site, capsys):
    for path, data in h.DOCS.items():
        (site / path).write_bytes(data + b"\n")
        assert failure(capsys, "website", site)[:2] == (["website.5"], "document-hash")
        (site / path).unlink()
        assert failure(capsys, "website", site)[:2] == (["website.5"], "missing-document")
        (site / path).write_bytes(data)
    assert h.cli(capsys, "website", site)[0] == 0


@pytest.mark.parametrize("count", [0, 1, 2, 3, 4, 5, 8, 9])
def test_tree_sizes(tmp_path, records, capsys, count):
    docs = {f"posts/p{i}.md": b"TEST %d" % i for i in range(count)}
    block = h.seal(h.block_header(1, records[0], h.root_of(docs)))
    h.write_site(tmp_path, [records[0], block], docs)
    code, result = h.cli(capsys, "website", tmp_path)
    assert code == 0 and result["documents"] == count


def test_a_changed_chain_is_reported_before_the_manifest(site, records, capsys):
    (site / "manifest.json").write_bytes(b"broken")
    assert failure(capsys, "website", site)[:2] == (["website.2"], "not-json")
    (site / "chain/1.json").write_bytes(records[1] + b"\n")
    assert failure(capsys, "website", site)[0] == ["chain.3", "record.1"]


# --- document ---


def explicit(path, docs, height, changes=()):
    entry = next(d for d in h.manifest_for(docs, 1)["documents"] if d["path"] == path)
    values = {"height": height, "index": entry["index"], "size": len(docs),
              "proof": ",".join(entry["proof"])}
    values.update(changes)
    return [text for name, value in values.items() for text in (f"--{name}", value)]


def test_document_from_a_file(site, capsys, tmp_path):
    copy = tmp_path / "copy"
    copy.write_bytes(h.DOCS["work/w.md"])
    assert h.cli(capsys, "document", site, "work/w.md", "--file", copy)[0] == 0
    copy.write_bytes(h.DOCS["work/w.md"] + b" ")
    found = failure(capsys, "document", site, "work/w.md", "--file", copy)
    assert found == (["document.2"], "proof-wrong-root", 2)
    copy.write_bytes(h.DOCS["work/w.md"])
    found = failure(capsys, "document", site, "posts/one.md", "--file", copy)
    assert found == (["document.2"], "proof-wrong-root", 2)


def test_document_paths(site, capsys, tmp_path):
    (tmp_path / "secret").write_text("x")
    for path in ("../secret", "posts/A.md", "chain.json"):
        assert failure(capsys, "document", site, path)[:2] == (["document.1"], "bad-path")
    copy = tmp_path / "copy"
    copy.write_bytes(b"x")
    found = failure(capsys, "document", site, "posts/none.md", "--file", copy)
    assert found[:2] == (["document.2"], "not-in-manifest")


def test_document_with_its_own_proof(site, capsys):
    assert h.cli(capsys, "document", site, "work/w.md", *explicit("work/w.md", h.DOCS, 2))[0] == 0
    # A state the site no longer describes in its manifest.
    old = explicit("site.json", h.OLD_DOCS, 1)
    assert h.cli(capsys, "document", site, "site.json", *old)[0] == 0


@pytest.mark.parametrize(
    "changes, reason, height",
    [
        ({"height": 1}, "proof-wrong-root", 1),
        ({"height": 0}, "no-content-committed", 0),
        ({"height": 3}, "no-such-block", 3),
        ({"index": 3}, "proof-too-short", 2),
        ({"proof": ",".join(["0" * 64] * 9)}, "proof-too-long", 2),
        ({"index": 5}, "index-outside-tree", 2),
        ({"size": 0}, "index-outside-tree", 2),
        ({"size": 100}, "proof-too-short", 2),
        ({"proof": ""}, "proof-too-short", 2),
    ],
)
def test_document_with_a_wrong_proof(site, capsys, changes, reason, height):
    args = explicit("work/w.md", h.DOCS, 2, changes)
    assert failure(capsys, "document", site, "work/w.md", *args) == (
        ["document.2"], reason, height,
    )


def test_document_with_a_broken_manifest(site, capsys):
    edit_manifest(site, lambda v: v.update(height=1))
    found = failure(capsys, "document", site, "site.json")
    assert found[:2] == (["document.2", "website.2"], "manifest-height")


def test_document_on_a_broken_chain(site, records, capsys):
    """The proof still checks against its block, so step 3 is the one that fails."""
    forged = h.seal(h.genesis_header(), key=h.OTHER_TEST_KEY)
    h.write_site(site, [forged, *records[1:]])
    found = failure(capsys, "document", site, "site.json")
    assert found == (["document.3", "chain.1", "record.4"], "signature-wrong", 0)
    h.write_site(site, records)
    (site / "chain.json").write_bytes(b"{}")
    found = failure(capsys, "document", site, "site.json")
    assert found[:2] == (["document.3", "mirror.1"], "missing-field")


def test_document_whose_block_cannot_be_read(site, records, capsys):
    h.write(site, {"chain/2.json": records[2] + b"\n"})
    found = failure(capsys, "document", site, "site.json")
    assert found == (["document.3", "chain.3", "record.1"], "not-canonical", 2)


def test_text_output(site, capsys):
    (site / "chain/2.json").write_bytes(b"x")
    assert verify.main(["chain", str(site)]) == 3
    out = capsys.readouterr().out
    assert out.startswith("INVALID\n  failed step: chain.3 at height 2")
    assert "failed step: record.1" in out and "reason: not-json" in out
    os.unlink(site / "chain.json")
    assert verify.main(["chain", str(site)]) == 2
    assert capsys.readouterr().out.startswith("COULD NOT CHECK")
