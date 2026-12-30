#!/usr/bin/env python3
"""TEST fixture generator for protocol v1, written from the whitepaper alone (R-CRY-18).

It signs with the public TEST key of 4.4.11 and can't sign with any other. Section numbers
in comments refer to the whitepaper. Exit codes: 0 written, 2 refused or failed.
"""

from __future__ import annotations

import argparse
import hashlib
import os
import sys
from typing import Any

# With -I, Python leaves this folder off the path. It goes last, so nothing here can stand in
# for a standard module.
sys.path.append(os.path.dirname(os.path.abspath(__file__)))
import verify  # noqa: E402

ZEROS = "0" * 64


class Refused(Exception):
    """Bad input, with a message for the person who ran the program."""


# --- Input ---------------------------------------------------------------------------


def read_input(name: str, path: str) -> bytes:
    try:
        with open(path, "rb") as handle:
            return handle.read()
    except (OSError, ValueError) as error:
        reason = getattr(error, "strerror", None) or error
        raise Refused(f"{name}: can't read {path!a}: {reason}") from None


def text_field(value: dict[str, Any], name: str, where: str) -> None:
    verify.need(type(value[name]) is str, f"{where}.{name}")


def key_grammar(value: Any) -> None:
    verify.fields(value, {"label", "seed", "publicKey"}, "key")
    for name in ("label", "seed", "publicKey"):
        text_field(value, name, "key")


def cases_grammar(value: Any) -> None:
    """The shape only. The values that go into a header are judged by the header's grammar."""
    verify.fields(value, {"label", "genesis", "states"}, "cases")
    text_field(value, "label", "cases")
    verify.fields(value["genesis"], {"time", "msg"}, "genesis")
    verify.need(type(value["states"]) is list, "states")
    for i, state in enumerate(value["states"]):
        where = f"states[{i}]"
        verify.fields(state, {"name", "time", "code", "documents"}, where)
        text_field(state, "name", where)
        verify.need(type(state["documents"]) is list, f"{where}.documents")
        for j, document in enumerate(state["documents"]):
            at = f"{where}.documents[{j}]"
            verify.fields(document, {"path", "text"}, at)
            text_field(document, "path", at)
            text_field(document, "text", at)


def load_cases(path: str) -> dict[str, Any]:
    data = read_input("CASES", path)
    try:
        return verify.parse_strict(data, cases_grammar, canonical=False)
    except verify.ParseError as error:
        raise Refused(f"CASES: {error.reason} {error.detail}".rstrip()) from None


def load_test_key(path: str) -> Any:
    """The TEST signing key, always made from its public text and never from the file."""
    from nacl.signing import SigningKey

    data = read_input("KEY", path)
    try:
        value = verify.parse_strict(data, key_grammar, canonical=False)
    except verify.ParseError as error:
        # No detail: it could repeat a part of someone's real key.
        raise Refused(
            f'KEY: {error.reason}; expected {{"label", "seed", "publicKey"}}, all strings'
        ) from None
    derived = hashlib.sha256(b"vpw-test-seed-v1").digest()
    if value["seed"] != derived.hex():
        raise Refused("KEY: this is not the public TEST seed of 4.4.11, and no other is accepted")
    key = SigningKey(derived)
    if value["publicKey"] != key.verify_key.encode().hex():
        raise Refused("KEY: publicKey is not the TEST seed's public key")
    return key


# --- 4.4.3 Documents, proofs and manifest --------------------------------------------


def audit_path(m: int, leaves: list[bytes]) -> list[bytes]:
    """PATH(m, D[0:n]), from the leaf upward."""
    n = len(leaves)
    if n == 1:
        return []
    k = 1 << ((n - 1).bit_length() - 1)  # the largest power of two less than n
    if m < k:
        return [*audit_path(m, leaves[:k]), verify.tree_root(leaves[k:])]
    return [*audit_path(m - k, leaves[k:]), verify.tree_root(leaves[:k])]


def make_manifest(height: int, documents: list[dict[str, str]]) -> dict[str, Any]:
    hashes: dict[str, bytes] = {}
    for document in documents:
        path = document["path"]
        if not verify.DOCUMENT_PATH.fullmatch(path):
            raise Refused(f"CASES: block {height}: {verify.show(path)} is not a document path")
        if path in hashes:
            raise Refused(f"CASES: block {height}: {path} is listed twice")
        hashes[path] = hashlib.sha256(document["text"].encode("utf-8")).digest()
    paths = sorted(hashes)  # ASCII, so this is byte order
    leaves = [verify.leaf_hash(hashes[path], path) for path in paths]
    entries = [
        {
            "path": path,
            "hash": hashes[path].hex(),
            "index": i,
            "proof": [p.hex() for p in audit_path(i, leaves)],
        }
        for i, path in enumerate(paths)
    ]
    root = verify.tree_root(leaves).hex()
    return {"v": 1, "height": height, "root": root, "documents": entries}


# --- 4.4.2 Blocks --------------------------------------------------------------------


def mine(header: dict[str, Any]) -> dict[str, Any]:
    """Nonces 0, 1, 2, ...: the first that meets the proof of work."""
    # JCS sorts the keys, so everything before and after the nonce is the same on each try.
    before = verify.jcs({k: v for k, v in header.items() if k < "nonce"})[:-1] + b',"nonce":'
    after = b"," + verify.jcs({k: v for k, v in header.items() if k > "nonce"})[1:]
    start = hashlib.sha256(before)
    nonce = 0
    while True:
        attempt = start.copy()
        attempt.update(b"%d%s" % (nonce, after))
        if attempt.digest()[:2] == b"\0\0":
            return {**header, "nonce": nonce}
        nonce += 1


def make_record(header: dict[str, Any], key: Any) -> tuple[bytes, str]:
    """The mined and signed record's bytes, and its hex(H)."""
    header = mine(header)
    digest = hashlib.sha256(verify.jcs(header)).digest()
    signature = key.sign(verify.SIGN_PREFIX + digest).signature
    return verify.jcs({"header": header, "sig": signature.hex()}), digest.hex()


def generate(cases: dict[str, Any], key: Any) -> dict[str, bytes]:
    """Every output file. All of CASES is judged before the first block is mined."""
    public = key.verify_key.encode().hex()
    headers = [{"v": 1, "height": 0, "prev": ZEROS, **cases["genesis"], "key": public}]
    files: dict[str, bytes] = {}
    for height, state in enumerate(cases["states"], start=1):
        manifest = make_manifest(height, state["documents"])
        files[f"manifests/{height}.json"] = verify.jcs(manifest)
        headers.append(
            {
                "v": 1,
                "height": height,
                "prev": ZEROS,  # replaced below, once the previous block is mined
                "time": state["time"],
                "root": manifest["root"],
                "code": state["code"],
            }
        )
    for height, header in enumerate(headers):
        try:
            verify.header_grammar({**header, "nonce": 0})
        except verify.ParseError as error:
            raise Refused(f"CASES: block {height}: {error.reason} {error.detail}") from None
        if height and header["time"] < headers[height - 1]["time"]:
            raise Refused(f"CASES: block {height}: its time is earlier than the previous block's")

    prev = ZEROS
    for height, header in enumerate(headers):
        files[f"blocks/{height}.json"], prev = make_record({**header, "prev": prev}, key)
    return files


# --- The program ---------------------------------------------------------------------


def write(out: str, files: dict[str, bytes]) -> None:
    os.mkdir(out)  # fails if it exists, even as a broken symbolic link
    for folder in ("blocks", "manifests"):
        os.mkdir(os.path.join(out, folder))
    for name, data in files.items():
        with open(os.path.join(out, name), "xb") as handle:
            handle.write(data)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="generate.py", description="Make protocol v1 fixtures, signed with the TEST key."
    )
    parser.add_argument("cases", metavar="CASES", help="JSON: the genesis and the states")
    parser.add_argument("key", metavar="KEY", help="JSON: the TEST key of 4.4.11, and no other")
    parser.add_argument("out", metavar="OUT", help="the directory to create; it must not exist")
    args = parser.parse_args(argv)
    try:
        if os.path.lexists(args.out):
            raise Refused(f"OUT: {args.out!a} already exists")
        if not os.path.isdir(os.path.dirname(os.path.abspath(args.out))):
            raise Refused(f"OUT: the folder to hold {args.out!a} does not exist")
        verify.self_check()
        key = load_test_key(args.key)
        write(args.out, generate(load_cases(args.cases), key))
    except (Refused, verify.Unchecked) as error:
        print(f"error: {error}", file=sys.stderr)
        return 2
    except OSError as error:
        print(f"error: OUT: {error.strerror}: {error.filename!a}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
