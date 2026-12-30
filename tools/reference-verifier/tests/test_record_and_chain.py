"""Strict parsing, records, signatures and chains."""

import json

import helpers as h
import pytest
import verify

ROOT = h.root_of(h.DOCS)
KEY = h.TEST_KEY.verify_key.encode()


def parse_reason(data):
    with pytest.raises(verify.Invalid) as caught:
        verify.parse_record(data)
    assert caught.value.step == "record.1"
    return caught.value.reason, caught.value.detail


def record_failure(data, height=1, key=KEY):
    with pytest.raises(verify.Invalid) as caught:
        verify.check_record(data, height, key)
    return caught.value.step, caught.value.reason


def chain_failure(records, **kwargs):
    with pytest.raises(verify.Invalid) as caught:
        verify.verify_chain(verify.RawChain(records), **kwargs)
    error = caught.value
    return error.step, error.height, error.cause and error.cause.step, error.reason


def header(which, **changes):
    if which == 0:
        base = {**h.genesis_header(), "nonce": 0}
    else:
        base = {"v": 1, "height": 1, "prev": "a" * 64, "time": 5, "root": "b" * 64,
                "code": "c" * 40, "nonce": 0}
    base.update(changes)
    return {k: v for k, v in base.items() if v is not ...}


def raw(which=1, **changes):
    return h.canon({"header": header(which, **changes), "sig": "0" * 128})


# --- record step 1 ---

GOOD = raw()

BYTES = {
    "empty": (b"", "not-json"),
    "not utf-8": (GOOD.replace(b"aaaa", b"aa\xffa", 1), "not-utf8"),
    "overlong utf-8": (GOOD.replace(b"aaaa", b"aa\xc0\xaf", 1), "not-utf8"),
    "utf-8 surrogate": (GOOD.replace(b"aaaa", b"a\xed\xa0\x80", 1), "not-utf8"),
    "byte order mark": (b"\xef\xbb\xbf" + GOOD, "byte-order-mark"),
    "utf-16": (GOOD.decode().encode("utf-16"), "not-utf8"),
    "truncated": (GOOD[:-1], "not-json"),
    "two values": (GOOD + GOOD, "not-json"),
    "NaN": (GOOD.replace(b'"time":5', b'"time":NaN'), "not-json"),
    "Infinity": (GOOD.replace(b'"time":5', b'"time":Infinity'), "not-json"),
    "-Infinity": (GOOD.replace(b'"time":5', b'"time":-Infinity'), "not-json"),
    "leading zero": (GOOD.replace(b'"time":5', b'"time":05'), "not-json"),
    "raw line feed in a string": (GOOD.replace(b"aaaa", b"aa\na", 1), "not-json"),
    "deep nesting": (b"[" * 200_000, "nested-too-deeply"),
    "duplicate key": (GOOD.replace(b'"time":5', b'"time":5,"time":5'), "duplicate-key"),
    "duplicate, escaped": (GOOD.replace(b'"time":5', b'"time":5,"tim\\u0065":5'), "duplicate-key"),
    "syntax error after a duplicate": (GOOD.replace(b'"time":5', b'"time":5,"time":5,'), "not-json"),
    "non-ascii key": (GOOD.replace(b'"time"', '"timé"'.encode()), "non-ascii-key"),
    "null": (GOOD.replace(b'"time":5', b'"time":null'), "null"),
    "float": (GOOD.replace(b'"time":5', b'"time":5.0'), "not-an-integer"),
    "exponent": (GOOD.replace(b'"time":5', b'"time":5e0'), "not-an-integer"),
    "minus zero": (GOOD.replace(b'"time":5', b'"time":-0'), "negative-number"),
    "negative": (GOOD.replace(b'"time":5', b'"time":-5'), "negative-number"),
    "2^53": (GOOD.replace(b'"time":5', b'"time":9007199254740992'), "integer-too-large"),
    "2^53 + 1": (GOOD.replace(b'"time":5', b'"time":9007199254740993'), "integer-too-large"),
    "ten thousand digits": (GOOD.replace(b"5", b"9" * 10_000, 1), "integer-too-large"),
    "lone high surrogate": (GOOD.replace(b"aaaa", b"\\ud800", 1), "lone-surrogate"),
    "lone low surrogate": (GOOD.replace(b"aaaa", b"\\udc00", 1), "lone-surrogate"),
    "surrogates reversed": (GOOD.replace(b"aaaa", b"\\udc00\\ud800", 1), "lone-surrogate"),
    "trailing line feed": (GOOD + b"\n", "not-canonical"),
    "leading space": (b" " + GOOD, "not-canonical"),
    "space after a colon": (GOOD.replace(b'"time":5', b'"time": 5'), "not-canonical"),
    "needless escape": (GOOD.replace(b"aaaa", b"\\u0061aaa", 1), "not-canonical"),
    "key order": (
        json.dumps({"sig": "0" * 128, "header": header(1)}, separators=(",", ":")).encode(),
        "not-canonical",
    ),
}


def test_the_unchanged_record_parses():
    verify.parse_record(GOOD)
    verify.parse_record(raw(time=2**53 - 1, nonce=2**53 - 1, height=2**53 - 1))


@pytest.mark.parametrize("name", BYTES)
def test_strict_parsing(name):
    data, reason = BYTES[name]
    assert parse_reason(data)[0] == reason


@pytest.mark.parametrize("escape", [b"\\u000a", b"\\u4e16", b"\\/", b"\\u2028"])
def test_escapes_jcs_does_not_produce(escape):
    good = raw(0, msg="@")
    verify.parse_record(good)
    assert parse_reason(good.replace(b"@", escape)) == ("not-canonical", "")


FIELDS = {
    "v is 2": (1, {"v": 2}, "header.v"),
    "v is true": (1, {"v": True}, "header.v"),
    "height is true": (1, {"height": True}, "header.height"),
    "height is false": (0, {"height": False}, "header.height"),
    "height is a string": (1, {"height": "1"}, "header.height"),
    "time is a string": (1, {"time": "5"}, "header.time"),
    "time is true": (1, {"time": True}, "header.time"),
    "nonce is true": (1, {"nonce": True}, "header.nonce"),
    "nonce is a list": (1, {"nonce": []}, "header.nonce"),
    "prev is short": (1, {"prev": "a" * 63}, "header.prev"),
    "prev is uppercase": (1, {"prev": "A" * 64}, "header.prev"),
    "prev ends in a line feed": (1, {"prev": "a" * 64 + "\n"}, "header.prev"),
    "prev has full-width digits": (1, {"prev": "１" * 64}, "header.prev"),
    "prev is a number": (1, {"prev": 1}, "header.prev"),
    "root is long": (1, {"root": "b" * 65}, "header.root"),
    "root is uppercase": (1, {"root": "B" * 64}, "header.root"),
    "code has 64 characters": (1, {"code": "c" * 64}, "header.code"),
    "code is uppercase": (1, {"code": "C" * 40}, "header.code"),
    "genesis prev is not zeros": (0, {"prev": "0" * 63 + "1"}, "header.prev"),
    "msg is empty": (0, {"msg": ""}, "header.msg"),
    "msg is a list": (0, {"msg": ["x"]}, "header.msg"),
    "msg is not NFC": (0, {"msg": "e\u0301"}, "header.msg"),
    "msg has a tab": (0, {"msg": "a\tb"}, "header.msg"),
    "msg has a CR": (0, {"msg": "a\r\n"}, "header.msg"),
    "msg has NUL": (0, {"msg": "\0"}, "header.msg"),
    "msg has U+007F": (0, {"msg": "\x7f"}, "header.msg"),
    "msg has U+0085": (0, {"msg": "a\x85"}, "header.msg"),
    "msg has U+009F": (0, {"msg": "a\x9f"}, "header.msg"),
    "key is short": (0, {"key": "a" * 62}, "header.key"),
    "key is uppercase": (0, {"key": h.key_hex().upper()}, "header.key"),
}


@pytest.mark.parametrize("name", FIELDS)
def test_field_grammar(name):
    which, changes, where = FIELDS[name]
    assert parse_reason(raw(which, **changes)) == ("bad-field", where)


@pytest.mark.parametrize("which", [0, 1])
def test_header_fields_are_exact(which):
    for name in header(which):
        assert parse_reason(raw(which, **{name: ...})) == ("missing-field", f"header.{name}")
    assert parse_reason(raw(which, extra=1))[0] == "unknown-field"
    # A field of the other kind of header is unknown too.
    other = {"root": "b" * 64} if which == 0 else {"msg": "x"}
    assert parse_reason(raw(which, **other))[0] == "unknown-field"


def test_record_fields_are_exact():
    assert parse_reason(b"[]")[0] == "not-an-object"
    assert parse_reason(b"{}") == ("missing-field", "record.header")
    assert parse_reason(h.canon({"header": header(1)})) == ("missing-field", "record.sig")
    assert parse_reason(h.canon({"header": [], "sig": "0" * 128})) == ("not-an-object", "header")
    extra = {"header": header(1), "sig": "0" * 128, "ots": {}}
    assert parse_reason(h.canon(extra))[0] == "unknown-field"
    for sig in ("0" * 126, "A" * 128, "0" * 128 + "\n", 5):
        data = h.canon({"header": header(1), "sig": sig})
        assert parse_reason(data) == ("bad-field", "record.sig")


# --- record steps 2 to 4 ---


def test_wrong_height(records):
    assert record_failure(records[1], 2) == ("record.2", "wrong-height")
    assert record_failure(records[0], 1) == ("record.2", "wrong-height")


def test_proof_of_work(records):
    weak = h.seal(h.block_header(1, records[0], ROOT), good=False)
    assert record_failure(weak) == ("record.3", "proof-of-work")


def test_fifteen_zero_bits_are_too_few(records):
    base, nonce = h.block_header(1, records[0], ROOT), 0
    while h.sha(h.canon({**base, "nonce": nonce}))[:2] != b"\0\1":
        nonce += 1
    data = h.record_bytes({**base, "nonce": nonce})
    assert record_failure(data) == ("record.3", "proof-of-work")


def test_a_nonce_that_is_not_the_smallest_is_fine(records):
    base = h.block_header(1, records[0], ROOT)
    nonce = h.mine(base)[0]["nonce"] + 1
    while h.sha(h.canon({**base, "nonce": nonce}))[:2] != b"\0\0":
        nonce += 1
    verify.check_record(h.record_bytes({**base, "nonce": nonce}), 1, KEY)


def with_sig(records, make):
    value = json.loads(records[1])
    digest = h.sha(h.canon(value["header"]))
    return h.record_bytes(value["header"], digest, sig=make(bytes.fromhex(value["sig"]), digest))


def test_signature_by_another_key(records):
    data = with_sig(records, lambda _, d: h.OTHER_TEST_KEY.sign(b"vpw-block-v1\n" + d).signature)
    assert record_failure(data) == ("record.4", "signature-wrong")


@pytest.mark.parametrize("prefix", [b"", b"vpw-block-v1", b"vpw-block-v2\n"])
def test_signature_over_another_message(records, prefix):
    data = with_sig(records, lambda _, d: h.TEST_KEY.sign(prefix + d).signature)
    assert record_failure(data) == ("record.4", "signature-wrong")


@pytest.mark.parametrize("times", [1, 2, 7])
def test_s_plus_a_multiple_of_the_order(records, times):
    def forge(sig, _):
        s = int.from_bytes(sig[32:], "little") + times * h.L
        return sig[:32] + s.to_bytes(32, "little")

    assert record_failure(with_sig(records, forge)) == ("record.4", "signature-s-not-reduced")


def test_s_equal_to_the_order(records):
    data = with_sig(records, lambda sig, _: sig[:32] + h.L.to_bytes(32, "little"))
    assert record_failure(data) == ("record.4", "signature-s-not-reduced")


def test_small_order_points_are_what_they_claim():
    identity = h.small_order_points()[0]
    for point in h.small_order_points()[1:]:
        for _ in range(3):
            point = h.sodium.crypto_core_ed25519_add(point, point)
        assert point == identity


BAD_POINTS = [
    *[pytest.param(p, id=f"small-order-{i}") for i, p in enumerate(h.small_order_points())],
    *[pytest.param(p, id=f"non-canonical-{i}") for i, p in enumerate(h.noncanonical_points())],
    *[pytest.param(p, id=f"mixed-order-{i}") for i, p in enumerate(h.mixed_order_points())],
    pytest.param((2).to_bytes(32, "little"), id="not-on-the-curve"),
]


@pytest.mark.parametrize("point", BAD_POINTS)
def test_bad_r_is_named(records, point):
    """R is judged by the point predicate, before the equation."""
    data = with_sig(records, lambda _, d: h.sign_with_r(point, 0, d))
    assert record_failure(data) == ("record.4", "signature-r-point")


def test_the_chosen_r_helper_makes_real_signatures(records):
    scalar = 12345
    r = h.sodium.crypto_scalarmult_ed25519_base_noclamp(scalar.to_bytes(32, "little"))
    verify.check_record(with_sig(records, lambda _, d: h.sign_with_r(r, scalar, d)), 1, KEY)
    # The same R plus torsion satisfies the cofactored equation, and must still fail.
    for torsion in h.small_order_points()[1:]:
        mixed = h.sodium.crypto_core_ed25519_add(r, torsion)
        data = with_sig(records, lambda _, d: h.sign_with_r(mixed, scalar, d))
        assert record_failure(data) == ("record.4", "signature-r-point")


@pytest.mark.parametrize("point", BAD_POINTS)
def test_bad_genesis_key_is_named(point):
    data = h.record_bytes({**h.genesis_header(), "key": point.hex(), "nonce": 0})
    assert chain_failure([data]) == ("chain.1", 0, "record.1", "key-point")


# --- chain ---


def test_valid_chain(records):
    assert len(verify.verify_chain(verify.RawChain(records)).records) == 3


def test_no_genesis(records):
    assert chain_failure([]) == ("chain.1", 0, None, "missing-record")
    assert chain_failure([None, records[1]]) == ("chain.1", 0, None, "missing-record")
    assert chain_failure(records[1:]) == ("chain.1", 0, None, "not-genesis")


def test_genesis_must_be_a_valid_record():
    weak = h.seal(h.genesis_header(), good=False)
    assert chain_failure([weak]) == ("chain.1", 0, "record.3", "proof-of-work")
    forged = h.seal(h.genesis_header(), key=h.OTHER_TEST_KEY)
    assert chain_failure([forged]) == ("chain.1", 0, "record.4", "signature-wrong")
    assert chain_failure([forged + b"\n"]) == ("chain.1", 0, "record.1", "not-canonical")


def test_pin(records):
    good = h.sha(h.canon(json.loads(records[0])["header"])).hex()
    raw_chain = verify.RawChain(records)
    verify.verify_chain(raw_chain, (good, h.key_hex()))
    failure = chain_failure(records, pin=("0" * 64, h.key_hex()))
    assert failure == ("chain.2", 0, None, "pin-genesis")
    failure = chain_failure(records, pin=(good, h.key_hex(h.OTHER_TEST_KEY)))
    assert failure == ("chain.2", 0, None, "pin-key")


def test_the_pin_is_checked_before_later_records(records):
    failure = chain_failure([records[0], b"broken"], pin=("0" * 64, h.key_hex()))
    assert failure[0] == "chain.2"


def test_inner_record_failures_carry_step_and_height(records):
    failure = chain_failure([records[0], records[1], records[2] + b" "])
    assert failure == ("chain.3", 2, "record.1", "not-canonical")
    failure = chain_failure([records[0], records[2]])
    assert failure == ("chain.3", 1, "record.2", "wrong-height")
    weak = h.seal(h.block_header(1, records[0], ROOT), good=False)
    assert chain_failure([records[0], weak]) == ("chain.3", 1, "record.3", "proof-of-work")
    forged = h.seal(h.block_header(1, records[0], ROOT), key=h.OTHER_TEST_KEY)
    assert chain_failure([records[0], forged]) == ("chain.3", 1, "record.4", "signature-wrong")
    assert chain_failure([records[0], records[0]]) == ("chain.3", 1, "record.2", "wrong-height")
    assert chain_failure([records[0], None]) == ("chain.3", 1, None, "missing-record")


def test_broken_link(records):
    wrong = h.seal(h.block_header(2, records[0], ROOT))
    assert chain_failure([*records[:2], wrong]) == ("chain.3", 2, None, "broken-link")


def test_time(records):
    same = h.seal(h.block_header(2, records[1], ROOT, time=h.TIME + 1))
    verify.verify_chain(verify.RawChain([*records[:2], same]))
    earlier = h.seal(h.block_header(2, records[1], ROOT, time=h.TIME))
    assert chain_failure([*records[:2], earlier]) == ("chain.3", 2, None, "time-decreases")


def test_a_wrong_point_predicate_in_the_library_is_noticed(monkeypatch, capsys):
    _, key, error = verify.load_nacl()
    monkeypatch.setattr(verify, "load_nacl", lambda: (lambda _: True, key, error))
    with pytest.raises(verify.Unchecked, match="point predicate"):
        verify.self_check()
    assert verify.main(["chain", "."]) == 2
    assert "point predicate" in capsys.readouterr().out


# --- the pin file ---


def test_pin_file_need_not_be_canonical():
    text = f'{{ "key": "{"a" * 64}",\n "genesis": "{"b" * 64}" }}\n'
    assert verify.parse_pin(text.encode()) == ("b" * 64, "a" * 64)


@pytest.mark.parametrize(
    "text",
    [
        "", "[]", "{}", '{"genesis":null,"key":null}',
        f'{{"genesis":"{"b" * 64}"}}',
        f'{{"genesis":"{"b" * 64}","key":"{"a" * 64}","x":1}}',
        f'{{"genesis":"{"b" * 64}","key":"{"a" * 64}","key":"{"a" * 64}"}}',
        f'{{"genesis":"{"B" * 64}","key":"{"a" * 64}"}}',
        f'\ufeff{{"genesis":"{"b" * 64}","key":"{"a" * 64}"}}',
    ],
)
def test_a_broken_pin_is_not_a_verdict(text):
    with pytest.raises(verify.Unchecked, match="pin"):
        verify.parse_pin(text.encode())
