#!/usr/bin/env python3
"""Kaggle TPU Bridge: manage a free kaggle-tpu-lab session and reverse-proxy /v1."""

from __future__ import annotations

import json
import os
import re
import signal
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from http.client import HTTPConnection, HTTPSConnection
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

ALLOWED_MODELS = ("glm53-flash", "qwen38-27b")
MODEL_ALIASES = {
    "glm-5.3-flash": "glm53-flash",
    "glm53-flash": "glm53-flash",
    "qwen3.8-27b": "qwen38-27b",
    "qwen38-27b": "qwen38-27b",
}
HOP_BY_HOP = {
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailers",
    "transfer-encoding",
    "upgrade",
    "host",
    "content-length",
}
SECRET_PATTERNS = (
    re.compile(r"(?i)(api[\s_-]*key|authorization|bearer|kaggle[\s_-]*key)\s*[:=]\s*\S+"),
    re.compile(r"(?i)(sk-|glm-)[a-z0-9]{8,}"),
)
BASE_URL_RE = re.compile(r"base URL\s*:\s*(\S+)", re.I)
API_KEY_RE = re.compile(r"API key\s*:\s*(\S+)", re.I)
TUNNEL_RE = re.compile(r"https://[a-z0-9.-]+\.trycloudflare\.com\S*", re.I)
INACTIVE_BODY = {
    "error": {
        "message": "Kaggle TPU session is not active",
        "type": "tpu_inactive",
    }
}


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def env(name: str, default: str = "") -> str:
    return (os.environ.get(name) or default).strip()


def data_dir() -> Path:
    return Path(env("BRIDGE_DATA_DIR", "/data"))


def lab_dir() -> Path:
    return Path(env("KAGGLE_TPU_LAB_DIR", "/opt/kaggle-tpu-lab"))


def launch_py() -> Path:
    override = env("BRIDGE_LAUNCH_PY")
    return Path(override) if override else lab_dir() / "launch.py"


def kaggle_home() -> Path:
    return Path(env("KAGGLE_CONFIG_DIR", str(Path.home() / ".kaggle")))


def lab_state_path() -> Path:
    override = env("BRIDGE_LAB_STATE")
    return Path(override) if override else Path.home() / ".kaggle-tpu-lab.json"


def bridge_state_path() -> Path:
    return data_dir() / "bridge-state.json"


def default_model() -> str:
    raw = env("BRIDGE_DEFAULT_MODEL", "glm53-flash")
    return MODEL_ALIASES.get(raw, "glm53-flash")


def redact(text: str) -> str:
    cleaned = text
    key = env("KAGGLE_KEY")
    if key:
        cleaned = cleaned.replace(key, "[redacted]")
    token = env("BRIDGE_ADMIN_TOKEN")
    if token:
        cleaned = cleaned.replace(token, "[redacted]")
    session = STATE.session_key
    if session:
        cleaned = cleaned.replace(session, "[redacted]")
    for pattern in SECRET_PATTERNS:
        cleaned = pattern.sub("[redacted]", cleaned)
    return cleaned


def write_kaggle_credentials() -> bool:
    username = env("KAGGLE_USERNAME")
    key = env("KAGGLE_KEY")
    if not username or not key:
        return False
    directory = kaggle_home()
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / "kaggle.json"
    path.write_text(json.dumps({"username": username, "key": key}), encoding="utf-8")
    os.chmod(path, 0o600)
    return True


def persist_public_state() -> None:
    data_dir().mkdir(parents=True, exist_ok=True)
    payload = {
        "state": STATE.state,
        "model": STATE.model,
        "upstreamReady": STATE.upstream_ready(),
        "startedAt": STATE.started_at,
        "upstreamHost": urlparse(STATE.upstream_origin).hostname if STATE.upstream_origin else None,
        "updatedAt": utc_now(),
        "lastError": STATE.last_error,
    }
    tmp = bridge_state_path().with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    tmp.replace(bridge_state_path())


def load_public_state() -> dict[str, Any]:
    path = bridge_state_path()
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def read_lab_state() -> dict[str, Any]:
    path = lab_state_path()
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def normalize_origin(url: str) -> str:
    raw = url.strip().rstrip("/")
    if raw.endswith("/v1"):
        raw = raw[:-3]
    return raw.rstrip("/")


class RuntimeState:
    def __init__(self) -> None:
        self.lock = threading.RLock()
        self.state = "idle"
        self.model: str | None = None
        self.upstream_origin = ""
        self.session_key = ""
        self.started_at: str | None = None
        self.last_error: str | None = None
        self.process: subprocess.Popen[str] | None = None
        self.stdout_tail: list[str] = []

    def upstream_ready(self) -> bool:
        return self.state == "ready" and bool(self.upstream_origin) and bool(self.session_key)

    def snapshot(self) -> dict[str, Any]:
        with self.lock:
            return {
                "ok": self.state != "error",
                "state": self.state,
                "model": self.model,
                "upstreamReady": self.upstream_ready(),
                "startedAt": self.started_at,
            }


STATE = RuntimeState()


def set_state(**kwargs: Any) -> None:
    with STATE.lock:
        for key, value in kwargs.items():
            setattr(STATE, key, value)
        persist_public_state()


def append_stdout(line: str) -> None:
    with STATE.lock:
        STATE.stdout_tail.append(line.rstrip())
        STATE.stdout_tail = STATE.stdout_tail[-80:]
        maybe_capture_ready_locked(line)


def maybe_capture_ready_locked(line: str) -> None:
    url_match = BASE_URL_RE.search(line)
    key_match = API_KEY_RE.search(line)
    tunnel_match = TUNNEL_RE.search(line)
    if url_match:
        STATE.upstream_origin = normalize_origin(url_match.group(1))
    elif tunnel_match and "not live yet" not in line.lower() and STATE.state == "starting":
        # Heartbeat lines include the live endpoint after the banner.
        if "still serving" in line.lower() or "endpoint is live" in line.lower():
            STATE.upstream_origin = normalize_origin(tunnel_match.group(0))
    if key_match:
        STATE.session_key = key_match.group(1).strip()
    lab = read_lab_state()
    if lab.get("api_key") and not STATE.session_key:
        STATE.session_key = str(lab["api_key"])
    if STATE.upstream_origin and STATE.session_key and STATE.state == "starting":
        STATE.state = "ready"
        STATE.last_error = None
        persist_public_state()


def launch_cmd(*args: str) -> list[str]:
    python = env("BRIDGE_PYTHON", sys.executable)
    return [python, str(launch_py()), *args]


def run_launch(args: list[str], timeout: int | None = 120) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        launch_cmd(*args),
        capture_output=True,
        text=True,
        timeout=timeout,
        cwd=str(lab_dir() if lab_dir().exists() else Path.cwd()),
        env=os.environ.copy(),
    )


def watch_stdout(proc: subprocess.Popen[str]) -> None:
    assert proc.stdout is not None
    try:
        for line in proc.stdout:
            append_stdout(line)
    except Exception as exc:
        set_state(last_error=redact(str(exc)))
    code = proc.wait()
    with STATE.lock:
        if STATE.process is proc and STATE.state in ("starting", "ready"):
            if STATE.state == "starting":
                STATE.state = "error"
                STATE.last_error = f"launch.py exited with code {code} before the endpoint was ready"
            elif code not in (0, None):
                STATE.state = "error"
                STATE.last_error = f"launch.py watcher exited with code {code}"
            persist_public_state()


def start_session(model: str) -> dict[str, Any]:
    recipe = MODEL_ALIASES.get(model)
    if recipe not in ALLOWED_MODELS:
        raise ValueError("model must be glm53-flash or qwen38-27b")
    with STATE.lock:
        if STATE.state in ("starting", "ready") and STATE.process and STATE.process.poll() is None:
            return {
                "ok": True,
                "state": STATE.state,
                "model": STATE.model,
                "alreadyRunning": True,
            }
        STATE.state = "starting"
        STATE.model = recipe
        STATE.upstream_origin = ""
        STATE.session_key = ""
        STATE.started_at = utc_now()
        STATE.last_error = None
        STATE.stdout_tail = []
        persist_public_state()
    proc = subprocess.Popen(
        launch_cmd("serve", "--model", recipe),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        cwd=str(lab_dir() if lab_dir().exists() else Path.cwd()),
        env=os.environ.copy(),
        bufsize=1,
    )
    with STATE.lock:
        STATE.process = proc
    thread = threading.Thread(target=watch_stdout, args=(proc,), daemon=True)
    thread.start()
    return {"ok": True, "state": "starting", "model": recipe, "startedAt": STATE.started_at}


def stop_session() -> dict[str, Any]:
    proc: subprocess.Popen[str] | None
    with STATE.lock:
        proc = STATE.process
        STATE.process = None
    if proc and proc.poll() is None:
        proc.send_signal(signal.SIGTERM)
        try:
            proc.wait(timeout=8)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait(timeout=3)
    if proc and proc.stdout:
        try:
            proc.stdout.close()
        except Exception:
            pass
    stop_out = ""
    try:
        result = run_launch(["stop"], timeout=90)
        stop_out = redact(((result.stdout or "") + (result.stderr or "")).strip())
    except Exception as exc:
        stop_out = redact(str(exc))
    set_state(
        state="idle",
        model=None,
        upstream_origin="",
        session_key="",
        started_at=None,
        last_error=None,
        stdout_tail=[],
    )
    return {"ok": True, "state": "idle", "stopOutput": stop_out}


def status_payload() -> dict[str, Any]:
    launch_status = ""
    try:
        result = run_launch(["status"], timeout=45)
        launch_status = redact(((result.stdout or "") + (result.stderr or "")).strip())
    except Exception as exc:
        launch_status = redact(str(exc))
    lab = read_lab_state()
    with STATE.lock:
        return {
            "ok": STATE.state != "error",
            "state": STATE.state,
            "model": STATE.model,
            "upstreamReady": STATE.upstream_ready(),
            "startedAt": STATE.started_at,
            "upstreamHost": urlparse(STATE.upstream_origin).hostname if STATE.upstream_origin else None,
            "kernel": lab.get("kernel"),
            "launchStatus": launch_status,
            "lastError": STATE.last_error,
            "recentLog": [redact(line) for line in STATE.stdout_tail[-20:]],
        }


def probe_upstream() -> bool:
    with STATE.lock:
        origin = STATE.upstream_origin
        key = STATE.session_key
        ready = STATE.upstream_ready()
    if not ready:
        return False
    req = urllib.request.Request(
        origin + "/v1/models",
        headers={"Authorization": "Bearer " + key, "Accept": "application/json"},
        method="GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=1.5) as response:
            return 200 <= response.status < 500
    except Exception:
        return False


def restore_from_disk() -> None:
    public = load_public_state()
    lab = read_lab_state()
    origin = ""
    host = public.get("upstreamHost")
    if isinstance(host, str) and host:
        origin = "https://" + host
    session_key = str(lab.get("api_key") or "")
    model = public.get("model") if isinstance(public.get("model"), str) else None
    started = public.get("startedAt") if isinstance(public.get("startedAt"), str) else None
    if origin and session_key:
        set_state(
            state="ready",
            model=model,
            upstream_origin=origin,
            session_key=session_key,
            started_at=started,
            last_error=None,
        )
        if not probe_upstream():
            set_state(state="idle", upstream_origin="", session_key="", last_error=None)


def json_bytes(payload: Any, status: int = 200) -> tuple[int, bytes, str]:
    return status, json.dumps(payload).encode("utf-8"), "application/json"


class BridgeHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args: Any) -> None:
        sys.stderr.write("%s - %s\n" % (self.address_string(), redact(fmt % args)))

    def _read_json(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        if not raw:
            return {}
        try:
            data = json.loads(raw.decode("utf-8"))
        except Exception:
            return {}
        return data if isinstance(data, dict) else {}

    def _send(self, status: int, body: bytes, content_type: str = "application/json") -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _admin_ok(self) -> bool:
        token = env("BRIDGE_ADMIN_TOKEN")
        if not token:
            return True
        header = self.headers.get("Authorization") or ""
        return header == "Bearer " + token

    def _require_admin(self) -> bool:
        if self._admin_ok():
            return True
        self._send(*json_bytes({"error": {"message": "unauthorized", "type": "auth"}}, 401))
        return False

    def do_GET(self) -> None:  # noqa: N802
        path = urlparse(self.path).path
        if path == "/health":
            payload = STATE.snapshot()
            self._send(*json_bytes(payload, 200 if payload["ok"] else 503))
            return
        if path == "/status":
            if not self._require_admin():
                return
            self._send(*json_bytes(status_payload()))
            return
        if path.startswith("/v1"):
            self._proxy()
            return
        self._send(*json_bytes({"error": {"message": "not found", "type": "not_found"}}, 404))

    def do_POST(self) -> None:  # noqa: N802
        path = urlparse(self.path).path
        if path == "/start":
            if not self._require_admin():
                return
            body = self._read_json()
            model = str(body.get("model") or default_model())
            try:
                payload = start_session(model)
            except ValueError as exc:
                self._send(*json_bytes({"error": {"message": str(exc), "type": "invalid_model"}}, 400))
                return
            except Exception as exc:
                set_state(state="error", last_error=redact(str(exc)))
                self._send(*json_bytes({"error": {"message": "failed to start", "type": "start_failed"}}, 500))
                return
            self._send(*json_bytes(payload, 202))
            return
        if path == "/stop":
            if not self._require_admin():
                return
            self._read_json()
            self._send(*json_bytes(stop_session()))
            return
        if path.startswith("/v1"):
            self._proxy()
            return
        self._send(*json_bytes({"error": {"message": "not found", "type": "not_found"}}, 404))

    def do_OPTIONS(self) -> None:  # noqa: N802
        if urlparse(self.path).path.startswith("/v1"):
            self._proxy()
            return
        self.send_response(204)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _proxy(self) -> None:
        with STATE.lock:
            ready = STATE.upstream_ready()
            origin = STATE.upstream_origin
            session_key = STATE.session_key
        if not ready:
            self._send(*json_bytes(INACTIVE_BODY, 503))
            return
        parsed_path = self.path if self.path.startswith("/") else "/" + self.path
        target = urlparse(origin)
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length) if length > 0 else b""
        headers: dict[str, str] = {}
        for key, value in self.headers.items():
            if key.lower() in HOP_BY_HOP:
                continue
            headers[key] = value
        headers["Host"] = target.netloc
        headers["Authorization"] = "Bearer " + session_key
        if parsed_path.startswith("/v1/messages") or "anthropic" in (self.headers.get("User-Agent") or "").lower():
            headers["x-api-key"] = session_key
        conn: HTTPConnection | HTTPSConnection
        if target.scheme == "https":
            conn = HTTPSConnection(target.hostname, target.port or 443, timeout=600)
        else:
            conn = HTTPConnection(target.hostname, target.port or 80, timeout=600)
        try:
            conn.request(self.command, parsed_path, body=body or None, headers=headers)
            upstream = conn.getresponse()
            self.send_response(upstream.status, upstream.reason)
            content_type = ""
            for key, value in upstream.getheaders():
                lower = key.lower()
                if lower in HOP_BY_HOP or lower == "content-length":
                    continue
                if lower == "content-type":
                    content_type = value
                self.send_header(key, value)
            streaming = "text/event-stream" in content_type.lower() or upstream.getheader("Transfer-Encoding") == "chunked"
            if streaming:
                self.send_header("Cache-Control", "no-cache")
                self.send_header("X-Accel-Buffering", "no")
                self.end_headers()
                while True:
                    chunk = upstream.read(1024)
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    self.wfile.flush()
            else:
                payload = upstream.read()
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)
        except Exception:
            if not self.wfile.closed:
                try:
                    self._send(*json_bytes(INACTIVE_BODY, 503))
                except Exception:
                    pass
        finally:
            conn.close()


def serve(host: str | None = None, port: int | None = None) -> ThreadingHTTPServer:
    write_kaggle_credentials()
    data_dir().mkdir(parents=True, exist_ok=True)
    restore_from_disk()
    bind_host = host or env("BRIDGE_HOST", "0.0.0.0")
    bind_port = port if port is not None else int(env("BRIDGE_PORT", "8080") or "8080")
    httpd = ThreadingHTTPServer((bind_host, bind_port), BridgeHandler)
    return httpd


def main() -> None:
    httpd = serve()
    host, port = httpd.server_address[:2]
    print(f"kaggle-tpu-bridge listening on {host}:{port}", flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
