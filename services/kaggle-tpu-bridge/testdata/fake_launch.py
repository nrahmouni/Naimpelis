#!/usr/bin/env python3
import json
import os
import sys
import time
from pathlib import Path

STATE = Path(os.environ.get("BRIDGE_LAB_STATE") or (Path.home() / ".kaggle-tpu-lab.json"))
UPSTREAM = os.environ.get("FAKE_UPSTREAM_URL", "http://127.0.0.1:9")


def main() -> None:
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "serve":
        model = "glm53-flash"
        if "--model" in sys.argv:
            model = sys.argv[sys.argv.index("--model") + 1]
        STATE.write_text(json.dumps({"kernel": "user/demo", "topic": "ktl-test", "api_key": "glm-session-test"}), encoding="utf-8")
        print("Pushing kernel...", flush=True)
        time.sleep(0.05)
        print("YOUR ENDPOINT IS LIVE", flush=True)
        print(f"  base URL : {UPSTREAM}", flush=True)
        print("  API key  : glm-session-test", flush=True)
        print(f"  model    : {model}", flush=True)
        while True:
            time.sleep(0.2)
    if cmd == "status":
        print("Kernel: user/demo", flush=True)
        print("API key: glm-session-test", flush=True)
        return
    if cmd == "stop":
        if STATE.exists():
            STATE.unlink()
        print("done", flush=True)
        return
    sys.exit(f"unknown command {cmd}")


if __name__ == "__main__":
    main()
