#!/usr/bin/env python3
"""Reference verifier for protocol v1, written from the whitepaper alone (R-CRY-18).

Section numbers in comments refer to the whitepaper. The curve is only ever touched
through PyNaCl (libsodium); nothing here computes curve arithmetic.

Exit codes: 0 valid, 3 invalid, 2 could not check. 1 is never used on purpose: it is what
Python itself returns when it crashes, so it must not look like a verdict.
"""

from __future__ import annotations

import argparse
import errno
import hashlib
import http.client
import json
import os
import re
import ssl
import stat
import sys
import time
import unicodedata
from dataclasses import dataclass, field
from typing import Any, Callable, NoReturn
from urllib.parse import urlsplit

EXIT_VALID, EXIT_UNCHECKED, EXIT_INVALID = 0, 2, 3

# Limits of this program, not of the protocol. Passing one is "could not check".
MAX_RECORD = 1 << 20
MAX_JSON = 16 << 20
MAX_DOCUMENT = 16 << 20
MAX_BLOCKS = 100_000
SOCKET_TIMEOUT = 20.0
REQUEST_DEADLINE = 60.0

INT_LIMIT = 1 << 53
GROUP_ORDER = (1 << 252) + 27742317777372353535851937790883648493
SIGN_PREFIX = b"vpw-block-v1\n"

# Always used with fullmatch: in Python, `$` also matches before a final line feed.
HEX64 = re.compile(r"[0-9a-f]{64}")
HEX40 = re.compile(r"[0-9a-f]{40}")
HEX128 = re.compile(r"[0-9a-f]{128}")
_ID = r"[a-z0-9]+(?:-[a-z0-9]+)*"
DOCUMENT_PATH = re.compile(rf"site\.json|posts/{_ID}\.md|work/{_ID}\.md|log/{_ID}\.json")
RECORD_FILE = re.compile(r"(0|[1-9][0-9]{0,15})\.json")

STEPS = {
    "record.1": "the record parses strictly and follows the grammar",
    "record.2": "the header's height is the record's position",
    "record.3": "the block hash meets the proof of work",
    "record.4": "the signature is valid under the genesis key",
    "chain.1": "the first record is a valid genesis under its own key",
    "chain.2": "genesis and its key equal the pin",
    "chain.3": "each record is valid, links to the previous one, and time never decreases",
    "website.1": "the tip commits to content (height at least 1)",
    "website.2": "the manifest parses strictly and names the tip's height and root",
    "website.3": "the manifest's paths are well formed, unique, in byte order and indexed 0 to n-1",
    "website.4": "the manifest's leaves give the tip's root, and every proof checks",
    "website.5": "every document hashes to its manifest entry",
    "document.1": "the document's leaf can be computed",
    "document.2": "the inclusion proof checks against the block's root",
    "document.3": "the block is on a valid chain, up to the tip and any checkpoint",
    # Not steps of 4.4.7: rules stated in 4.4.7's prose and in 4.4.8.
    "equivocation": "no two different valid records share a height",
    "mirror.1": "/chain.json parses strictly and follows its grammar",
    "mirror.2": "/chain.json and /chain/<h>.json hold the same records",
    "ledger": "the chain agrees with the other copy of the ledger",
    "checkpoint": "the chain holds the checkpoint's hash at its height",
}


class Invalid(Exception):
    """A verdict: the named step failed."""

    def __init__(
        self,
        step: str,
        reason: str,
        detail: str = "",
        height: int | None = None,
        cause: Invalid | None = None,
    ) -> None:
        assert step in STEPS
        super().__init__(step, reason, detail)
        self.step, self.reason, self.detail = step, reason, detail
        self.height, self.cause = height, cause


class Unchecked(Exception):
    """Not a verdict: something kept the check from being made."""


class Missing(Unchecked):
    """The source answered that it has no such file."""


def show(value: object) -> str:
    """Hostile text, made safe for a terminal."""
    text = ascii(value)
    return text if len(text) <= 100 else text[:97] + "..."


# --- 4.4.1 Strict JSON ---------------------------------------------------------------


class ParseError(Exception):
    def __init__(self, reason: str, detail: str = "") -> None:
        super().__init__(reason, detail)
        self.reason, self.detail = reason, detail


def jcs(value: Any) -> bytes:
    text = json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return text.encode("utf-8")


def parse_strict(data: bytes, grammar: Callable[[Any], None], canonical: bool = True) -> Any:
    """The five steps of "Strict parsing", in order."""
    # 1. UTF-8 without a byte order mark.
    try:
        text = data.decode("utf-8", "strict")
    except UnicodeDecodeError as error:
        raise ParseError("not-utf8", f"byte {error.start}") from None
    if text.startswith("\ufeff"):
        raise ParseError("byte-order-mark")

    # 2. JSON. Profile violations are only noted here, so a syntax error is reported first.
    noted: list[tuple[str, str]] = []

    def note(reason: str, token: str) -> int:
        noted.append((reason, show(token)))
        return 0

    def integer(token: str) -> int:
        if token.startswith("-"):
            return note("negative-number", token)
        if len(token) > 16 or int(token) >= INT_LIMIT:
            return note("integer-too-large", token)
        return int(token)

    def constant(token: str) -> NoReturn:
        raise ParseError("not-json", token)  # NaN and Infinity are not RFC 8259

    def pairs(items: list[tuple[str, Any]]) -> dict[str, Any]:
        result: dict[str, Any] = {}
        for key, value in items:
            if key in result:
                note("duplicate-key", key)
            if not key.isascii():
                note("non-ascii-key", key)
            result[key] = value
        return result

    try:
        value = json.loads(
            text,
            parse_int=integer,
            parse_float=lambda token: note("not-an-integer", token),
            parse_constant=constant,
            object_pairs_hook=pairs,
        )
    except RecursionError:
        raise ParseError("nested-too-deeply") from None  # no grammar nests more than 5 deep
    except ValueError as error:
        raise ParseError("not-json", show(str(error))) from None

    # 3. The profile.
    if noted:
        raise ParseError(*noted[0])
    pending = [value]
    while pending:
        item = pending.pop()
        if item is None:
            raise ParseError("null")
        if isinstance(item, str):
            if any("\ud800" <= c <= "\udfff" for c in item):
                raise ParseError("lone-surrogate")
        elif isinstance(item, list):
            pending.extend(item)
        elif isinstance(item, dict):
            pending.extend(item.values())

    # 4. The grammar.
    grammar(value)

    # 5. Canonical bytes.
    if canonical and jcs(value) != data:
        raise ParseError("not-canonical")
    return value


def fields(value: Any, names: set[str], where: str) -> None:
    if type(value) is not dict:
        raise ParseError("not-an-object", where)
    for name in sorted(names - value.keys()):
        raise ParseError("missing-field", f"{where}.{name}")
    for name in sorted(value.keys() - names):
        raise ParseError("unknown-field", f"{where}: {show(name)}")


def is_int(value: Any) -> bool:
    return type(value) is int  # a boolean is never an integer


def need(condition: bool, name: str) -> None:
    if not condition:
        raise ParseError("bad-field", name)


def matches(pattern: re.Pattern[str], value: Any) -> bool:
    return type(value) is str and pattern.fullmatch(value) is not None


# --- 4.4.2 Blocks, signatures and records --------------------------------------------


def load_nacl() -> tuple[Any, Any, Any]:
    try:
        from nacl.bindings import crypto_core_ed25519_is_valid_point
        from nacl.exceptions import BadSignatureError
        from nacl.signing import VerifyKey
    except ImportError as error:
        raise Unchecked(f"PyNaCl is not installed: {show(str(error))}") from None
    return crypto_core_ed25519_is_valid_point, VerifyKey, BadSignatureError


# The base point, and the base point plus the point of order 2. libsodium before the fix
# for CVE-2025-69277 (PyNaCl before 1.6.2) wrongly calls the second one valid.
_GOOD_POINT = bytes.fromhex("58" + "66" * 31)
_MIXED_POINT = bytes.fromhex("95" + "99" * 31)


def self_check() -> None:
    is_valid_point, _, _ = load_nacl()
    if not is_valid_point(_GOOD_POINT) or is_valid_point(_MIXED_POINT):
        raise Unchecked("the installed libsodium gets the point predicate wrong; use PyNaCl 1.6.2")


def point_ok(x: bytes) -> bool:
    return len(x) == 32 and bool(load_nacl()[0](x))


def signature_problem(sig: bytes, message: bytes, key: bytes) -> str | None:
    """None for a valid signature, or the condition of 4.4.2 that failed."""
    _, VerifyKey, BadSignatureError = load_nacl()
    if len(sig) != 64 or int.from_bytes(sig[32:], "little") >= GROUP_ORDER:
        return "signature-s-not-reduced"
    if not point_ok(key):
        return "key-point"
    if not point_ok(sig[:32]):
        return "signature-r-point"
    try:
        VerifyKey(key).verify(message, sig)
    except BadSignatureError:
        return "signature-wrong"
    return None


@dataclass(frozen=True)
class Record:
    header: dict[str, Any]
    sig: bytes
    hash: bytes


def is_control(c: str) -> bool:
    return c < " " or "\x7f" <= c <= "\x9f"


def header_grammar(header: Any) -> None:
    if type(header) is not dict:
        raise ParseError("not-an-object", "header")
    if "height" not in header:
        raise ParseError("missing-field", "header.height")
    need(is_int(header["height"]), "header.height")
    common = {"v", "height", "prev", "time", "nonce"}
    genesis = header["height"] == 0
    fields(header, common | ({"msg", "key"} if genesis else {"root", "code"}), "header")
    need(is_int(header["v"]) and header["v"] == 1, "header.v")
    need(is_int(header["time"]), "header.time")
    need(is_int(header["nonce"]), "header.nonce")
    need(matches(HEX64, header["prev"]), "header.prev")
    if not genesis:
        need(matches(HEX64, header["root"]), "header.root")
        need(matches(HEX40, header["code"]), "header.code")
        return
    need(header["prev"] == "0" * 64, "header.prev")
    msg = header["msg"]
    need(type(msg) is str and msg != "", "header.msg")
    need(not any(is_control(c) and c != "\n" for c in msg), "header.msg")
    need(unicodedata.is_normalized("NFC", msg), "header.msg")
    need(matches(HEX64, header["key"]), "header.key")
    if not point_ok(bytes.fromhex(header["key"])):
        raise ParseError("key-point", "header.key")


def record_grammar(value: Any) -> None:
    fields(value, {"header", "sig"}, "record")
    header_grammar(value["header"])
    need(matches(HEX128, value["sig"]), "record.sig")


def parse_record(data: bytes) -> Record:
    try:
        value = parse_strict(data, record_grammar)
    except ParseError as error:
        raise Invalid("record.1", error.reason, error.detail) from None
    header = value["header"]
    return Record(header, bytes.fromhex(value["sig"]), hashlib.sha256(jcs(header)).digest())


def check_record(data: bytes, height: int, key: bytes) -> Record:
    """4.4.7, Record."""
    record = parse_record(data)
    if record.header["height"] != height:
        raise Invalid("record.2", "wrong-height", f"the header says {record.header['height']}")
    if record.hash[:2] != b"\0\0":
        raise Invalid("record.3", "proof-of-work", f"H is {record.hash.hex()}")
    problem = signature_problem(record.sig, SIGN_PREFIX + record.hash, key)
    if problem:
        raise Invalid("record.4", problem)
    return record


# --- 4.4.3 Tree and proofs -----------------------------------------------------------


def node_hash(left: bytes, right: bytes) -> bytes:
    return hashlib.sha256(b"\x01" + left + right).digest()


def leaf_hash(content_hash: bytes, path: str) -> bytes:
    return hashlib.sha256(b"\x00" + content_hash + path.encode("utf-8")).digest()


def tree_root(leaves: list[bytes]) -> bytes:
    if not leaves:
        return hashlib.sha256(b"").digest()
    if len(leaves) == 1:
        return leaves[0]
    k = 1 << ((len(leaves) - 1).bit_length() - 1)
    return node_hash(tree_root(leaves[:k]), tree_root(leaves[k:]))


def proof_problem(
    index: int, size: int, leaf: bytes, proof: list[bytes], root: bytes
) -> str | None:
    """None when the proof checks, or why it doesn't (RFC 9162, 2.1.3.2)."""
    if index >= size:
        return "index-outside-tree"
    fn, sn, r = index, size - 1, leaf
    for p in proof:
        if sn == 0:
            return "proof-too-long"
        if fn & 1 or fn == sn:
            r = node_hash(p, r)
            while fn != 0 and not fn & 1:
                fn >>= 1
                sn >>= 1
        else:
            r = node_hash(r, p)
        fn >>= 1
        sn >>= 1
    if sn != 0:
        return "proof-too-short"
    return None if r == root else "proof-wrong-root"


# --- Other files ---------------------------------------------------------------------


def manifest_grammar(value: Any) -> None:
    fields(value, {"v", "height", "root", "documents"}, "manifest")
    need(is_int(value["v"]) and value["v"] == 1, "manifest.v")
    need(is_int(value["height"]), "manifest.height")
    need(matches(HEX64, value["root"]), "manifest.root")
    need(type(value["documents"]) is list, "manifest.documents")
    for i, entry in enumerate(value["documents"]):
        where = f"documents[{i}]"
        fields(entry, {"path", "hash", "index", "proof"}, where)
        need(type(entry["path"]) is str, f"{where}.path")
        need(matches(HEX64, entry["hash"]), f"{where}.hash")
        need(is_int(entry["index"]), f"{where}.index")
        proof = entry["proof"]
        need(type(proof) is list and all(matches(HEX64, p) for p in proof), f"{where}.proof")


def chain_file_grammar(value: Any) -> None:
    fields(value, {"v", "asOf", "blocks"}, "chain.json")
    need(is_int(value["v"]) and value["v"] == 1, "chain.json.v")
    need(is_int(value["asOf"]), "chain.json.asOf")
    need(type(value["blocks"]) is list, "chain.json.blocks")
    for h, block in enumerate(value["blocks"]):
        where = f"blocks[{h}]"
        fields(block, {"record", "ots"}, where)
        # The record itself is judged as a record, so that a bad one is named as such.
        need(type(block["record"]) is dict, f"{where}.record")
        ots = block["ots"]
        need(type(ots) is dict and "status" in ots, f"{where}.ots")
        anchored = ots["status"] == "anchored"
        fields(ots, {"status", "bitcoin"} if anchored else {"status"}, f"{where}.ots")
        need(ots["status"] in ("none", "pending", "anchored"), f"{where}.ots.status")
        need(not anchored or is_int(ots["bitcoin"]), f"{where}.ots.bitcoin")


def pin_grammar(value: Any) -> None:
    fields(value, {"genesis", "key"}, "pin")
    need(matches(HEX64, value["genesis"]), "pin.genesis")
    need(matches(HEX64, value["key"]), "pin.key")


def parse_pin(data: bytes) -> tuple[str, str]:
    try:
        value = parse_strict(data, pin_grammar, canonical=False)
    except ParseError as error:
        # The pin is the caller's own reference. A broken one says nothing about the chain.
        raise Unchecked(f"the pin is not usable: {error.reason} {error.detail}".rstrip()) from None
    return value["genesis"], value["key"]


# --- Sources -------------------------------------------------------------------------


def read_bounded(read: Callable[[int], bytes], limit: int, name: str) -> bytes:
    parts, total = [], 0
    while chunk := read(min(65536, limit + 1 - total)):
        parts.append(chunk)
        total += len(chunk)
        if total > limit:
            raise Unchecked(f"{name}: larger than this program's limit of {limit} bytes")
    return b"".join(parts)


class DirectorySource:
    """Files under a root. No symbolic link below the root is followed."""

    def __init__(self, root: str) -> None:
        self.root = root
        if not os.path.isdir(root):
            raise Unchecked(f"{show(root)} is not a directory")

    def _open(self, path: str, directory: bool = False) -> int:
        parts = path.split("/")
        if any(p in ("", ".", "..") or "\0" in p for p in parts):
            raise Unchecked(f"refused path {show(path)}")
        try:
            fd = os.open(self.root, os.O_RDONLY | os.O_DIRECTORY)
            for i, part in enumerate(parts):
                last = i == len(parts) - 1
                kind = os.O_DIRECTORY if directory or not last else os.O_NONBLOCK
                try:
                    below = os.open(part, os.O_RDONLY | os.O_NOFOLLOW | kind, dir_fd=fd)
                finally:
                    os.close(fd)
                fd = below
        except OSError as error:
            if error.errno == errno.ENOENT:
                raise Missing(f"{path}: no such file") from None
            if error.errno in (errno.ELOOP, errno.EMLINK):
                raise Unchecked(f"{path}: symbolic links are not followed") from None
            raise Unchecked(f"{path}: {error.strerror}") from None
        return fd

    def get(self, path: str, limit: int) -> bytes:
        fd = self._open(path)
        try:
            if not stat.S_ISREG(os.fstat(fd).st_mode):
                raise Unchecked(f"{path}: not a regular file")
            return read_bounded(lambda n: os.read(fd, n), limit, path)
        except OSError as error:
            raise Unchecked(f"{path}: {error.strerror}") from None
        finally:
            os.close(fd)

    def record_beyond(self, folder: str, count: int) -> int | None:
        """The lowest height >= count that has a record file."""
        try:
            fd = self._open(folder, directory=True)
        except Missing:
            return None
        try:
            names = [RECORD_FILE.fullmatch(name) for name in os.listdir(fd)]
        except OSError as error:
            raise Unchecked(f"{folder}: {error.strerror}") from None
        finally:
            os.close(fd)
        return min((h for m in names if m and (h := int(m[1])) >= count), default=None)


class HttpSource:
    """Files under an https base URL. No redirect is followed, to any host."""

    def __init__(self, base: str, _plain_http_for_tests: bool = False) -> None:
        try:
            url = urlsplit(base)
            host, port = url.hostname, url.port
        except ValueError:
            raise Unchecked(f"{show(base)} is not a usable URL") from None
        if url.scheme != "https" and not _plain_http_for_tests:
            raise Unchecked("only https URLs are accepted")
        if not host or "@" in url.netloc or url.query or url.fragment:
            raise Unchecked("the URL must be https://host[:port][/path], with nothing else")
        if not base.isascii() or not re.fullmatch(r"[A-Za-z0-9._~/%-]*", url.path):
            raise Unchecked("the URL's path has characters this program does not accept")
        self.prefix = url.path.rstrip("/")
        self._connect: Callable[[], http.client.HTTPConnection]
        if url.scheme == "https":
            context = ssl.create_default_context()
            self._connect = lambda: http.client.HTTPSConnection(
                host, port, timeout=SOCKET_TIMEOUT, context=context
            )
        else:
            self._connect = lambda: http.client.HTTPConnection(host, port, timeout=SOCKET_TIMEOUT)
        self._connection: http.client.HTTPConnection | None = None

    def get(self, path: str, limit: int) -> bytes:
        # A server may close an idle connection, so a reused one gets a second, fresh try.
        for reused in (self._connection is not None, False):
            try:
                return self._request(path, limit)
            except (OSError, http.client.HTTPException) as error:
                self._close()
                if not reused:
                    raise Unchecked(f"/{path}: {type(error).__name__}: {show(str(error))}") from None
            except Unchecked:
                self._close()
                raise
        raise AssertionError("unreachable")

    def _close(self) -> None:
        if self._connection is not None:
            self._connection.close()
            self._connection = None

    def _request(self, path: str, limit: int) -> bytes:
        deadline = time.monotonic() + REQUEST_DEADLINE
        if self._connection is None:
            self._connection = self._connect()
        self._connection.request(
            "GET",
            f"{self.prefix}/{path}",
            headers={
                "Accept-Encoding": "identity",
                "Cache-Control": "no-cache",
                "User-Agent": "reference-verifier",
            },
        )
        response = self._connection.getresponse()
        if response.status in (404, 410):
            raise Missing(f"/{path}: HTTP {response.status}")
        if 300 <= response.status < 400:
            raise Unchecked(f"/{path}: HTTP {response.status}, and redirects are not followed")
        if response.status != 200:
            raise Unchecked(f"/{path}: HTTP {response.status}")
        if response.getheader("Content-Encoding", "identity").strip().lower() != "identity":
            raise Unchecked(f"/{path}: sent compressed although this program asked for plain bytes")
        expected = response.length

        def read(n: int) -> bytes:
            if time.monotonic() > deadline:
                raise Unchecked(f"/{path}: took longer than {REQUEST_DEADLINE:.0f} seconds")
            return response.read1(n)

        body = read_bounded(read, limit, f"/{path}")
        if expected is not None and len(body) != expected:
            raise Unchecked(f"/{path}: the connection ended early")
        return body

    def record_beyond(self, folder: str, count: int) -> int | None:
        """A server can't be listed, so only the next height is asked for."""
        try:
            self.get(f"{folder}/{count}.json", MAX_RECORD)
        except Missing:
            return None
        return count


Source = DirectorySource | HttpSource


def open_source(where: str) -> Source:
    return HttpSource(where) if "://" in where else DirectorySource(where)


def read_file(path: str, limit: int) -> bytes:
    """A file the caller named."""
    try:
        with open(path, "rb") as handle:
            return read_bounded(handle.read, limit, show(path))
    except (OSError, ValueError) as error:
        raise Unchecked(f"{show(path)}: {show(str(error))}") from None


# --- 4.4.7 Chain ---------------------------------------------------------------------


@dataclass
class Copy:
    """Another copy of the records, compared with the one being verified."""

    step: str
    name: str
    records: list[bytes]


@dataclass
class RawChain:
    records: list[bytes | None]  # None: listed in /chain.json, but the file is missing
    copies: list[Copy] = field(default_factory=list)
    beyond: tuple[str, int] | None = None  # (step, height) of a record file past the end


@dataclass
class Chain:
    records: list[Record]

    @property
    def tip(self) -> Record:
        return self.records[-1]


def get_record(source: Source, path: str) -> bytes | None:
    try:
        return source.get(path, MAX_RECORD)
    except Missing:
        return None


def load_ledger(source: Source) -> RawChain:
    records: list[bytes | None] = []
    while (data := get_record(source, f"blocks/{len(records)}.json")) is not None:
        records.append(data)
        if len(records) > MAX_BLOCKS:
            raise Unchecked(f"more than this program's limit of {MAX_BLOCKS} blocks")
    beyond = source.record_beyond("blocks", len(records)) if records else None
    if not records:
        raise Unchecked("there is no blocks/0.json here")
    return RawChain(records, beyond=None if beyond is None else ("chain.3", beyond))


def load_site(source: Source) -> RawChain:
    data = source.get("chain.json", MAX_JSON)
    try:
        value = parse_strict(data, chain_file_grammar)
    except ParseError as error:
        raise Invalid("mirror.1", error.reason, error.detail) from None
    listed = [jcs(block["record"]) for block in value["blocks"]]
    if len(listed) > MAX_BLOCKS:
        raise Unchecked(f"more than this program's limit of {MAX_BLOCKS} blocks")
    records = [get_record(source, f"chain/{h}.json") for h in range(len(listed))]
    beyond = source.record_beyond("chain", len(records))
    return RawChain(
        records,
        [Copy("mirror.2", "/chain.json", listed)],
        None if beyond is None else ("mirror.2", beyond),
    )


def is_valid_record(data: bytes | None, height: int, key: bytes) -> bool:
    try:
        return data is not None and bool(check_record(data, height, key))
    except Invalid:
        return False


def verify_chain(raw: RawChain, pin: tuple[str, str] | None = None) -> Chain:
    # Step 1.
    first = raw.records[0] if raw.records else None
    if first is None:
        raise Invalid("chain.1", "missing-record", height=0)
    try:
        genesis = parse_record(first)
        if genesis.header["height"] != 0:
            raise Invalid("chain.1", "not-genesis", height=0)
        key = bytes.fromhex(genesis.header["key"])
        check_record(first, 0, key)
    except Invalid as error:
        if error.step == "chain.1":
            raise
        raise Invalid("chain.1", error.reason, error.detail, 0, error) from None

    # Step 2.
    if pin is not None:
        if genesis.hash.hex() != pin[0]:
            raise Invalid("chain.2", "pin-genesis", height=0)
        if genesis.header["key"] != pin[1]:
            raise Invalid("chain.2", "pin-key", height=0)

    # Equivocation comes before step 3: a fork also breaks a link further on, and naming
    # the broken link instead would hide that the key signed two records.
    differences: list[tuple[Copy, int]] = []
    for copy in raw.copies:
        for h, (ours, theirs) in enumerate(zip(raw.records, copy.records)):
            if ours == theirs:
                continue
            differences.append((copy, h))
            if is_valid_record(ours, h, key) and is_valid_record(theirs, h, key):
                raise Invalid(
                    "equivocation", "two-valid-records", f"the other one is in {copy.name}", h
                )

    # Step 3.
    records = [genesis]
    for h, data in enumerate(raw.records[1:], start=1):
        if data is None:
            raise Invalid("chain.3", "missing-record", height=h)
        try:
            record = check_record(data, h, key)
        except Invalid as error:
            raise Invalid("chain.3", error.reason, error.detail, h, error) from None
        if record.header["prev"] != records[-1].hash.hex():
            raise Invalid("chain.3", "broken-link", "prev is not the previous block's hash", h)
        if record.header["time"] < records[-1].header["time"]:
            raise Invalid("chain.3", "time-decreases", height=h)
        records.append(record)

    if raw.beyond is not None:
        step, h = raw.beyond
        reason = "missing-record" if step == "chain.3" else "unlisted-record"
        raise Invalid(step, reason, f"there is a record file for height {h}", len(records))
    for copy, h in differences:
        raise Invalid(copy.step, "records-differ", f"in {copy.name}", h)
    return Chain(records)


def check_checkpoint(chain: Chain, checkpoint: tuple[int, str]) -> None:
    height, expected = checkpoint
    if height >= len(chain.records):
        raise Invalid("checkpoint", "checkpoint-beyond-tip", height=height)
    if chain.records[height].hash.hex() != expected:
        raise Invalid("checkpoint", "checkpoint-hash", height=height)


# --- 4.4.7 Website -------------------------------------------------------------------


def parse_manifest(data: bytes) -> dict[str, Any]:
    try:
        return parse_strict(data, manifest_grammar)
    except ParseError as error:
        raise Invalid("website.2", error.reason, error.detail) from None


def check_manifest(manifest: dict[str, Any], tip: Record) -> None:
    """Steps 1 to 3, for a manifest that has parsed."""
    if tip.header["height"] < 1:
        raise Invalid("website.1", "no-content-committed")
    if manifest["height"] != tip.header["height"]:
        raise Invalid("website.2", "manifest-height")
    if manifest["root"] != tip.header["root"]:
        raise Invalid("website.2", "manifest-root")
    previous = ""
    for i, entry in enumerate(manifest["documents"]):
        path = entry["path"]
        if not DOCUMENT_PATH.fullmatch(path):
            raise Invalid("website.3", "bad-path", show(path))
        if path == previous:
            raise Invalid("website.3", "duplicate-path", path)
        if path < previous:  # paths are ASCII by now, so this is byte order
            raise Invalid("website.3", "path-order", path)
        if entry["index"] != i:
            raise Invalid("website.3", "bad-index", path)
        previous = path


def verify_website(source: Source, chain: Chain) -> int:
    """Steps 1 to 5, for a chain that is already valid. Returns the number of documents."""
    if chain.tip.header["height"] < 1:
        raise Invalid("website.1", "no-content-committed")
    manifest = parse_manifest(source.get("manifest.json", MAX_JSON))
    check_manifest(manifest, chain.tip)
    documents = manifest["documents"]
    root = bytes.fromhex(chain.tip.header["root"])
    leaves = [leaf_hash(bytes.fromhex(d["hash"]), d["path"]) for d in documents]
    if tree_root(leaves) != root:
        raise Invalid("website.4", "wrong-root")
    for entry, leaf in zip(documents, leaves):
        proof = [bytes.fromhex(p) for p in entry["proof"]]
        problem = proof_problem(entry["index"], len(documents), leaf, proof, root)
        if problem:
            raise Invalid("website.4", problem, entry["path"])
    for entry in documents:
        try:
            data = source.get(entry["path"], MAX_DOCUMENT)
        except Missing:
            raise Invalid("website.5", "missing-document", entry["path"]) from None
        if hashlib.sha256(data).hexdigest() != entry["hash"]:
            raise Invalid("website.5", "document-hash", entry["path"])
    return len(documents)


# --- 4.4.7 Document ------------------------------------------------------------------


@dataclass(frozen=True)
class Proof:
    height: int
    index: int
    size: int
    hashes: list[bytes]


def verify_document(
    data: bytes,
    path: str,
    raw: RawChain,
    evidence: Proof | bytes,
    pin: tuple[str, str] | None = None,
    checkpoint: tuple[int, str] | None = None,
) -> Chain:
    """`evidence` is a proof, or the bytes of the site's manifest to take one from."""
    # Step 1.
    if not DOCUMENT_PATH.fullmatch(path):
        raise Invalid("document.1", "bad-path", show(path))
    leaf = leaf_hash(hashlib.sha256(data).digest(), path)

    # The chain is judged in step 3, but step 2 already needs a readable block.
    chain, chain_error = None, None
    try:
        chain = verify_chain(raw, pin)
    except Invalid as error:
        chain_error = error

    def block(height: int) -> Record:
        if height >= len(raw.records):
            raise Invalid("document.2", "no-such-block", height=height)
        try:
            data = raw.records[height]
            if data is None:
                raise Invalid("chain.3", "missing-record", height=height)
            return parse_record(data)
        except Invalid as error:
            cause = chain_error or error
            raise Invalid("document.3", cause.reason, cause.detail, cause.height, cause) from None

    # Step 2.
    if isinstance(evidence, bytes):
        tip = block(max(len(raw.records) - 1, 0))
        if "root" not in tip.header:
            raise Invalid("document.2", "no-content-committed", height=0)
        try:
            manifest = parse_manifest(evidence)
            check_manifest(manifest, tip)
        except Invalid as error:
            raise Invalid("document.2", error.reason, error.detail, cause=error) from None
        entry = next((d for d in manifest["documents"] if d["path"] == path), None)
        if entry is None:
            raise Invalid("document.2", "not-in-manifest", path)
        hashes = [bytes.fromhex(p) for p in entry["proof"]]
        size = len(manifest["documents"])
        evidence = Proof(manifest["height"], entry["index"], size, hashes)
    record = block(evidence.height)
    if "root" not in record.header:
        raise Invalid("document.2", "no-content-committed", height=evidence.height)
    root = bytes.fromhex(record.header["root"])
    problem = proof_problem(evidence.index, evidence.size, leaf, evidence.hashes, root)
    if problem:
        raise Invalid("document.2", problem, path, evidence.height)

    # Step 3.
    try:
        if chain_error is not None:
            raise chain_error
        assert chain is not None
        if checkpoint is not None:
            check_checkpoint(chain, checkpoint)
    except Invalid as error:
        raise Invalid("document.3", error.reason, error.detail, error.height, error) from None
    return chain


# --- Command line --------------------------------------------------------------------


def natural(text: str) -> int:
    if not re.fullmatch(r"0|[1-9][0-9]{0,15}", text) or int(text) >= INT_LIMIT:
        raise argparse.ArgumentTypeError("must be a whole number from 0 to 2^53 - 1")
    return int(text)


def checkpoint_argument(text: str) -> tuple[int, str]:
    height, _, value = text.partition(":")
    if not HEX64.fullmatch(value):
        raise argparse.ArgumentTypeError("must be HEIGHT:HASH, with 64 lowercase hex characters")
    return natural(height), value


def proof_argument(text: str) -> list[bytes]:
    items = text.split(",") if text else []
    if not all(HEX64.fullmatch(item) for item in items):
        raise argparse.ArgumentTypeError("must be hashes of 64 lowercase hex characters, or empty")
    return [bytes.fromhex(item) for item in items]


def arguments(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Verify a chain, a website or one document (protocol v1).",
        epilog="Exit codes: 0 valid, 3 invalid, 2 could not check.",
        allow_abbrev=False,
    )
    commands = parser.add_subparsers(dest="command", required=True)

    def command(name: str, text: str) -> argparse.ArgumentParser:
        sub = commands.add_parser(name, help=text, description=text, allow_abbrev=False)
        sub.add_argument("source", help="a directory or an https base URL")
        sub.add_argument("--pin", metavar="FILE", help="chain.pin.json, from a source you trust")
        sub.add_argument(
            "--checkpoint", metavar="HEIGHT:HASH", type=checkpoint_argument, help="one you kept"
        )
        sub.add_argument(
            "--against",
            metavar="LEDGER",
            help="also compare with this copy of the ledger repository (directory or https URL)",
        )
        sub.add_argument("--json", action="store_true", help="print the result as JSON")
        return sub

    chain = command("chain", "Verify the chain.")
    chain.add_argument(
        "--ledger", action="store_true", help="source is a ledger repository (blocks/<h>.json)"
    )
    command("website", "Verify the chain, the manifest and every document.")
    document = command("document", "Verify one document.")
    document.add_argument("path", help="its path, such as posts/<id>.md")
    document.add_argument("--file", help="its bytes; without this they come from the source")
    document.add_argument("--height", type=natural, help="the block the proof is for")
    document.add_argument("--index", type=natural)
    document.add_argument("--size", type=natural, help="the number of documents in that state")
    document.add_argument("--proof", type=proof_argument, metavar="HASH,HASH,...")
    args = parser.parse_args(argv)
    if args.command == "document":
        given = [x is not None for x in (args.height, args.index, args.size, args.proof)]
        if any(given) and not all(given):
            parser.error("give --height, --index, --size and --proof together, or none of them")
    return args


def run(args: argparse.Namespace) -> dict[str, Any]:
    self_check()
    pin = parse_pin(read_file(args.pin, MAX_RECORD)) if args.pin else None
    source = open_source(args.source)
    notes: list[str] = []
    if args.command == "document" and not DOCUMENT_PATH.fullmatch(args.path):
        # Before anything is fetched: a path outside the grammar is never opened.
        raise Invalid("document.1", "bad-path", show(args.path))

    try:
        ledger = args.command == "chain" and args.ledger
        raw = load_ledger(source) if ledger else load_site(source)
        if args.against:
            other = load_ledger(open_source(args.against))
            if other.beyond is not None:
                raise Invalid("ledger", "missing-record", "in the other copy", len(other.records))
            records = [r for r in other.records if r is not None]
            raw.copies.append(Copy("ledger", "the other copy of the ledger", records))
            if len(records) != len(raw.records):
                notes.append(
                    f"the other copy of the ledger has {len(records)} records, this one "
                    f"{len(raw.records)}; one may simply be older"
                )
    except Invalid as error:
        if args.command != "document":
            raise
        raise Invalid(
            "document.3", error.reason, error.detail, error.height, error
        ) from None

    documents = None
    if args.command == "document":
        if args.file:
            data = read_file(args.file, MAX_DOCUMENT)
        else:
            data = source.get(args.path, MAX_DOCUMENT)
        evidence: Proof | bytes
        if args.proof is None:
            # A genesis-only chain has no manifest, and verify_document says so.
            evidence = source.get("manifest.json", MAX_JSON) if len(raw.records) > 1 else b""
        else:
            evidence = Proof(args.height, args.index, args.size, args.proof)
        chain = verify_document(data, args.path, raw, evidence, pin, args.checkpoint)
    else:
        chain = verify_chain(raw, pin)
        if args.checkpoint:
            check_checkpoint(chain, args.checkpoint)
        if args.command == "website":
            documents = verify_website(source, chain)

    tip = chain.tip
    if tip.header["height"] == 0:
        notes.append("no content is committed: the chain holds only its genesis")
    if pin is None:
        notes.append("no pin was given, so whose chain this is was not checked")
    result = {
        "result": "valid",
        "checked": args.command,
        "tip": {"height": tip.header["height"], "hash": tip.hash.hex()},
        "genesis": chain.records[0].hash.hex(),
        "key": chain.records[0].header["key"],
        "notes": notes,
    }
    if documents is not None:
        result["documents"] = documents
    return result


def describe(error: Invalid) -> dict[str, Any]:
    result: dict[str, Any] = {
        "step": error.step,
        "rule": STEPS[error.step],
        "reason": error.reason,
        "detail": error.detail,
    }
    if error.height is not None:
        result["height"] = error.height
    if error.cause is not None:
        result["cause"] = describe(error.cause)
    return result


def as_text(result: dict[str, Any]) -> str:
    if result["result"] == "unchecked":
        return f"COULD NOT CHECK (this is not a verdict): {result['detail']}"
    if result["result"] == "valid":
        lines = [f"VALID: {result['checked']}"]
        if "documents" in result:
            lines.append(f"  documents: {result['documents']}")
        lines.append(f"  genesis:   {result['genesis']}")
        lines.append(f"  key:       {result['key']}")
        lines.append(f"  tip, usable as a checkpoint: {result['tip']['height']}:{result['tip']['hash']}")
        return "\n".join(lines + [f"  note: {note}" for note in result["notes"]])
    lines, level = ["INVALID"], result
    while level:
        at = f" at height {level['height']}" if "height" in level else ""
        lines.append(f"  failed step: {level['step']}{at} ({level['rule']})")
        reason = level["reason"] + (f": {level['detail']}" if level["detail"] else "")
        level = level.get("cause")
    if result["reason"] == "no-content-committed":
        lines.append("  no content is committed")
    return "\n".join([*lines, f"  reason: {reason}"])


def main(argv: list[str] | None = None) -> int:
    args = arguments(argv)
    try:
        result, code = run(args), EXIT_VALID
    except Invalid as error:
        result, code = {"result": "invalid", **describe(error)}, EXIT_INVALID
    except Unchecked as error:
        result, code = {"result": "unchecked", "detail": str(error)}, EXIT_UNCHECKED
    except (Exception, KeyboardInterrupt) as error:  # a bug or an interruption, never a verdict
        detail = f"internal error: {type(error).__name__}: {show(str(error))}"
        result, code = {"result": "unchecked", "detail": detail}, EXIT_UNCHECKED
    try:
        print(json.dumps(result) if args.json else as_text(result), flush=True)
    except OSError:
        return EXIT_UNCHECKED
    return code


if __name__ == "__main__":
    sys.exit(main())
