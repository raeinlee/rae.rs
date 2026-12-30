"""Hostile and failing inputs. None of these may become a verdict."""

import os
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import helpers as h
import pytest
import verify


def unchecked(capsys, *args):
    code, result = h.cli(capsys, *args)
    assert code == 2 and result["result"] == "unchecked", result
    return result["detail"]


def test_nothing_there(tmp_path, capsys):
    assert "not a directory" in unchecked(capsys, "chain", tmp_path / "none")
    assert "chain.json" in unchecked(capsys, "chain", tmp_path)
    assert "blocks/0.json" in unchecked(capsys, "chain", tmp_path, "--ledger")


def test_no_manifest_or_pin(site, capsys):
    (site / "manifest.json").unlink()
    assert "manifest.json" in unchecked(capsys, "website", site)
    assert unchecked(capsys, "chain", site, "--pin", site / "none")
    (site / "pin").write_text("{}")
    assert "pin" in unchecked(capsys, "chain", site, "--pin", site / "pin")


def test_symbolic_links_are_not_followed(site, tmp_path, capsys):
    outside = tmp_path / "outside"
    outside.write_bytes(h.DOCS["site.json"])
    (site / "site.json").unlink()
    (site / "site.json").symlink_to(outside)
    assert "site.json" in unchecked(capsys, "website", site)
    (site / "site.json").unlink()
    (site / "site.json").write_bytes(h.DOCS["site.json"])
    (site / "posts").rename(tmp_path / "posts")
    (site / "posts").symlink_to(tmp_path / "posts")
    assert "posts/" in unchecked(capsys, "website", site)


def test_not_a_regular_file(site, capsys):
    (site / "site.json").unlink()
    os.mkfifo(site / "site.json")
    assert "not a regular file" in unchecked(capsys, "website", site)
    (site / "site.json").unlink()
    (site / "site.json").mkdir()
    assert "not a regular file" in unchecked(capsys, "website", site)


def test_unreadable_file(site, capsys):
    if os.geteuid() == 0:
        pytest.fail("run the tests as an ordinary user")
    (site / "site.json").chmod(0)
    assert "denied" in unchecked(capsys, "website", site)


@pytest.mark.parametrize("path", ["../x", "a/../../x", "/etc/passwd", "a//b", ".", "", "a\0b"])
def test_directory_source_refuses_paths_outside(tmp_path, path):
    with pytest.raises(verify.Unchecked, match="refused"):
        verify.DirectorySource(str(tmp_path)).get(path, 10)


def test_size_limit(tmp_path, monkeypatch, site, capsys):
    (tmp_path / "f").write_bytes(b"x" * 11)
    source = verify.DirectorySource(str(tmp_path))
    assert len(source.get("f", 11)) == 11
    with pytest.raises(verify.Unchecked, match="limit"):
        source.get("f", 10)
    monkeypatch.setattr(verify, "MAX_BLOCKS", 2)
    assert "limit" in unchecked(capsys, "chain", site)


def test_a_bug_is_not_a_verdict(site, capsys, monkeypatch):
    def crash(*_):
        raise ZeroDivisionError("\x1b[31m")

    monkeypatch.setattr(verify, "verify_chain", crash)
    detail = unchecked(capsys, "chain", site)
    assert "internal error" in detail and "\x1b" not in detail


@pytest.mark.parametrize(
    "args",
    [
        [], ["chain"], ["chain", "x", "--checkpoint", "1:ab"], ["chain", "x", "--checkpoint", "-1"],
        ["document", "x", "site.json", "--index", "0"],
        ["document", "x", "site.json", "--height", "1", "--index", "0", "--size", "1",
         "--proof", "zz"],
        ["document", "x", "site.json", "--height", "9007199254740992"],
    ],
)
def test_usage_errors(args, capsys):
    with pytest.raises(SystemExit) as caught:
        verify.main(args)
    assert caught.value.code == 2


def test_as_a_program(site):
    program = [sys.executable, "-I", verify.__file__]
    done = subprocess.run([*program, "website", site], capture_output=True, text=True, check=False)
    assert done.returncode == 0 and done.stdout.startswith("VALID: website") and not done.stderr
    (site / "site.json").write_bytes(b"")
    done = subprocess.run([*program, "website", site], capture_output=True, text=True, check=False)
    assert done.returncode == 3 and "website.5" in done.stdout and not done.stderr


# --- HTTP ---


@pytest.fixture
def server(site, monkeypatch):
    """The site over plain HTTP on this machine. `overrides` maps a path to a behaviour."""
    overrides, seen = {}, []

    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, *_):
            pass

        def do_GET(self):
            seen.append(self.path)
            if self.path in overrides:
                return overrides[self.path](self)
            target = site / self.path[1:]
            if target.is_file():
                reply(self, 200, target.read_bytes())
            else:
                reply(self, 404, b"not found")

    class Server(ThreadingHTTPServer):
        daemon_threads = True

        def handle_error(self, *_):
            pass  # the client hanging up is expected here

    httpd = Server(("127.0.0.1", 0), Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    monkeypatch.setattr(verify, "SOCKET_TIMEOUT", 0.5)
    monkeypatch.setattr(
        verify, "open_source", lambda where: verify.HttpSource(where, _plain_http_for_tests=True)
    )
    yield f"http://127.0.0.1:{httpd.server_port}", overrides, seen
    httpd.shutdown()
    httpd.server_close()


def reply(handler, status, body, headers=(), length=None):
    handler.send_response(status)
    for name, value in headers:
        handler.send_header(name, value)
    handler.send_header("Content-Length", str(len(body) if length is None else length))
    handler.end_headers()
    handler.wfile.write(body)
    if length is not None:
        handler.close_connection = True


def chunked(handler, chunks, finish=True):
    handler.send_response(200)
    handler.send_header("Transfer-Encoding", "chunked")
    handler.end_headers()
    for chunk in chunks:
        handler.wfile.write(b"%x\r\n%s\r\n" % (len(chunk), chunk))
    if finish:
        handler.wfile.write(b"0\r\n\r\n")
    else:
        handler.close_connection = True


def test_site_over_http(server, capsys):
    url, overrides, seen = server
    assert h.cli(capsys, "website", url)[0] == 0
    assert "/chain/3.json" in seen  # an unlisted next block would have been noticed
    overrides["/site.json"] = lambda r: chunked(r, [h.DOCS["site.json"][:3], h.DOCS["site.json"][3:]])
    assert h.cli(capsys, "website", url)[0] == 0


def test_http_verdicts(server, capsys):
    url, overrides, _ = server
    overrides["/site.json"] = lambda r: reply(r, 200, b"other")
    code, result = h.cli(capsys, "website", url)
    assert (code, result["step"], result["reason"]) == (3, "website.5", "document-hash")
    overrides["/site.json"] = lambda r: reply(r, 404, b"")
    code, result = h.cli(capsys, "website", url)
    assert (code, result["step"], result["reason"]) == (3, "website.5", "missing-document")


def stall(handler):
    handler.send_response(200)
    handler.send_header("Content-Length", "10")
    handler.end_headers()
    threading.Event().wait(1.5)
    handler.close_connection = True


def hang_up(handler):
    handler.close_connection = True


FAILURES = {
    "redirect to another host": lambda r: reply(r, 302, b"", [("Location", "https://example.com/")]),
    "redirect to the same host": lambda r: reply(r, 308, b"", [("Location", "/other")]),
    "server error": lambda r: reply(r, 503, b""),
    "forbidden": lambda r: reply(r, 403, b""),
    "partial content": lambda r: reply(r, 206, b"x"),
    "cut short": lambda r: reply(r, 200, b"x", length=10),
    "cut short, chunked": lambda r: chunked(r, [b"x"], finish=False),
    "compressed": lambda r: reply(r, 200, b"x", [("Content-Encoding", "gzip")]),
    "hangs up": hang_up,
    "not http": lambda r: (r.wfile.write(b"nonsense\r\n\r\n"), hang_up(r)),
}


@pytest.mark.parametrize("name", FAILURES)
@pytest.mark.parametrize("path", ["/chain.json", "/chain/1.json", "/chain/3.json", "/site.json"])
def test_http_failures_are_not_verdicts(server, capsys, name, path):
    url, overrides, seen = server
    overrides[path] = FAILURES[name]
    unchecked(capsys, "website", url)
    assert "/other" not in seen


def test_stalled_server(server, capsys):
    url, overrides, _ = server
    overrides["/chain/1.json"] = stall
    unchecked(capsys, "website", url)


def test_endless_body(server, capsys, monkeypatch):
    url, overrides, _ = server
    monkeypatch.setattr(verify, "MAX_DOCUMENT", 1000)
    overrides["/log/l.json"] = lambda r: reply(r, 200, b"x" * 1001)
    assert "limit" in unchecked(capsys, "website", url)
    monkeypatch.setattr(verify, "REQUEST_DEADLINE", -1.0)
    assert "longer than" in unchecked(capsys, "website", url)


def test_a_dropped_idle_connection_is_retried(server, capsys):
    url, overrides, seen = server
    calls = []

    def once(handler):
        calls.append(1)
        if len(calls) == 1:
            return hang_up(handler)
        return reply(handler, 200, h.DOCS["site.json"])

    overrides["/site.json"] = once
    assert h.cli(capsys, "website", url)[0] == 0 and len(calls) == 2


@pytest.mark.parametrize(
    "url",
    [
        "http://example.com", "ftp://example.com", "file:///etc", "https://", "https://a@example.com",
        "https://example.com/?q", "https://example.com/#f", "https://example.com:x/",
        "https://example.com/a b", "https://[::1", "https://example.com/\r\nX: y",
    ],
)
def test_urls_that_are_refused(url, capsys, monkeypatch):
    def connect(*_):
        raise AssertionError("tried to connect")

    monkeypatch.setattr(verify.HttpSource, "_request", connect)
    assert "internal error" not in unchecked(capsys, "chain", url)


def test_no_connection(capsys, monkeypatch):
    monkeypatch.setattr(verify, "SOCKET_TIMEOUT", 0.5)
    unchecked(capsys, "chain", "https://127.0.0.1:1")
