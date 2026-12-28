#!/usr/bin/env python3
import json
import os
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import bridge


class MockUpstream(BaseHTTPRequestHandler):
    last_headers = {}
    last_path = ""

    def log_message(self, fmt, *args):
        return

    def do_GET(self):
        MockUpstream.last_headers = {k.lower(): v for k, v in self.headers.items()}
        MockUpstream.last_path = self.path
        if self.path.startswith("/v1/models"):
            body = json.dumps({"data": [{"id": "glm-5.3-flash"}]}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        self.send_response(404)
        self.end_headers()

    def do_POST(self):
        MockUpstream.last_headers = {k.lower(): v for k, v in self.headers.items()}
        MockUpstream.last_path = self.path
        length = int(self.headers.get("Content-Length") or 0)
        self.rfile.read(length)
        if self.path.startswith("/v1/chat/completions"):
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()
            self.wfile.write(b"data: {\"choices\":[{\"delta\":{\"content\":\"hola\"}}]}\n\n")
            self.wfile.write(b"data: [DONE]\n\n")
            return
        if self.path.startswith("/v1/messages"):
            body = json.dumps({"id": "msg_1", "content": [{"type": "text", "text": "ok"}]}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        self.send_response(404)
        self.end_headers()


def http_json(url, method="GET", payload=None, headers=None):
    data = None if payload is None else json.dumps(payload).encode()
    req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
    if payload is not None:
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=5) as response:
            raw = response.read()
            return response.status, json.loads(raw.decode() or "{}") if raw else {}
    except urllib.error.HTTPError as exc:
        raw = exc.read()
        parsed = json.loads(raw.decode() or "{}") if raw else {}
        return exc.code, parsed


class BridgeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        root = Path(cls.tmp.name)
        os.environ["BRIDGE_DATA_DIR"] = str(root / "data")
        os.environ["BRIDGE_LAB_STATE"] = str(root / "lab.json")
        os.environ["KAGGLE_CONFIG_DIR"] = str(root / "kaggle")
        os.environ["HOME"] = str(root)
        os.environ["BRIDGE_LAUNCH_PY"] = str(Path(__file__).resolve().parent / "testdata" / "fake_launch.py")
        os.environ["KAGGLE_TPU_LAB_DIR"] = str(root)
        os.environ["KAGGLE_USERNAME"] = "demo-user"
        os.environ["KAGGLE_KEY"] = "demo-secret-key"
        os.environ.pop("BRIDGE_ADMIN_TOKEN", None)

        cls.upstream = ThreadingHTTPServer(("127.0.0.1", 0), MockUpstream)
        cls.upstream_thread = threading.Thread(target=cls.upstream.serve_forever, daemon=True)
        cls.upstream_thread.start()
        os.environ["FAKE_UPSTREAM_URL"] = f"http://127.0.0.1:{cls.upstream.server_address[1]}"

        bridge.STATE.state = "idle"
        bridge.STATE.model = None
        bridge.STATE.upstream_origin = ""
        bridge.STATE.session_key = ""
        bridge.STATE.process = None
        cls.httpd = bridge.serve("127.0.0.1", 0)
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()
        cls.base = f"http://127.0.0.1:{cls.httpd.server_address[1]}"

    @classmethod
    def tearDownClass(cls):
        try:
            bridge.stop_session()
        except Exception:
            pass
        cls.httpd.shutdown()
        cls.upstream.shutdown()
        cls.tmp.cleanup()

    def test_health_idle(self):
        status, payload = http_json(self.base + "/health")
        self.assertEqual(status, 200)
        self.assertEqual(payload["state"], "idle")
        self.assertFalse(payload["upstreamReady"])
        self.assertIn("ok", payload)

    def test_invalid_model_and_admin_token(self):
        status, payload = http_json(self.base + "/start", method="POST", payload={"model": "gpt-4o"})
        self.assertEqual(status, 400)
        self.assertEqual(payload["error"]["type"], "invalid_model")
        os.environ["BRIDGE_ADMIN_TOKEN"] = "admin-secret"
        try:
            status, payload = http_json(self.base + "/status")
            self.assertEqual(status, 401)
            status, payload = http_json(
                self.base + "/status",
                headers={"Authorization": "Bearer admin-secret"},
            )
            self.assertEqual(status, 200)
            self.assertNotIn("admin-secret", json.dumps(payload))
        finally:
            os.environ.pop("BRIDGE_ADMIN_TOKEN", None)

    def test_v1_fast_fail_when_idle(self):
        status, payload = http_json(
            self.base + "/v1/chat/completions",
            method="POST",
            payload={"model": "glm-5.3-flash", "messages": [{"role": "user", "content": "hola"}]},
        )
        self.assertEqual(status, 503)
        self.assertEqual(payload["error"]["type"], "tpu_inactive")

    def test_kaggle_json_written_without_leaking_in_status(self):
        path = Path(os.environ["KAGGLE_CONFIG_DIR"]) / "kaggle.json"
        self.assertTrue(path.exists())
        self.assertEqual(path.stat().st_mode & 0o777, 0o600)
        status, payload = http_json(self.base + "/status")
        self.assertEqual(status, 200)
        dumped = json.dumps(payload)
        self.assertNotIn("demo-secret-key", dumped)
        self.assertNotIn("glm-session-test", dumped)

    def test_start_ready_proxy_and_stop(self):
        status, payload = http_json(self.base + "/start", method="POST", payload={"model": "glm53-flash"})
        self.assertEqual(status, 202)
        deadline = time.time() + 4
        health = {}
        while time.time() < deadline:
            _, health = http_json(self.base + "/health")
            if health.get("state") == "ready":
                break
            time.sleep(0.05)
        self.assertEqual(health.get("state"), "ready")
        self.assertTrue(health.get("upstreamReady"))

        req = urllib.request.Request(
            self.base + "/v1/chat/completions",
            data=json.dumps({"model": "glm-5.3-flash", "messages": [{"role": "user", "content": "hola"}], "stream": True}).encode(),
            method="POST",
            headers={"Content-Type": "application/json"},
        )
        with urllib.request.urlopen(req, timeout=5) as response:
            body = response.read().decode()
            self.assertEqual(response.status, 200)
            self.assertIn("hola", body)
        self.assertEqual(MockUpstream.last_headers.get("authorization"), "Bearer glm-session-test")

        status, _ = http_json(
            self.base + "/v1/messages",
            method="POST",
            payload={"model": "glm-5.3-flash", "messages": [{"role": "user", "content": "hola"}]},
        )
        self.assertEqual(status, 200)
        self.assertEqual(MockUpstream.last_headers.get("x-api-key"), "glm-session-test")

        status, payload = http_json(self.base + "/stop", method="POST", payload={})
        self.assertEqual(status, 200)
        self.assertEqual(payload["state"], "idle")
        status, payload = http_json(
            self.base + "/v1/models",
            method="GET",
        )
        self.assertEqual(status, 503)


if __name__ == "__main__":
    unittest.main()
