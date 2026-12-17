#!/usr/bin/env python3
"""Read-only export of RiffanTV end-to-end playback diagnostic traces from production.
Fetches click-to-play timelines, Turbo/Edge/Legacy route metrics, and slow/failed proxy spans
from the running Riffan container without exposing secrets, tokens, or upstream credentials.
"""
import argparse
import json
import subprocess
import sys
from pathlib import Path
from urllib.parse import urlencode

SERVICE = "riffan-riffan-8hyrnl"


def docker(*args, timeout=30):
    p = subprocess.run(
        ["docker", *args],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        timeout=timeout,
        check=False,
    )
    if p.returncode:
        raise RuntimeError("Docker command failed: " + args[0])
    return p.stdout


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--hours", type=int, default=24, help="Lookback window in hours (1-168)")
    p.add_argument("--limit", type=int, default=40, help="Maximum detailed traces to include (1-200)")
    p.add_argument("--channel", default="", help="Optional substring filter on channel/title")
    p.add_argument("--type", choices=["live", "vod", ""], default="", help="Filter by live or vod")
    p.add_argument("--issues-only", action="store_true", help="Only include slow (>=3s), failed, failover, or rebuffer traces")
    p.add_argument("--format", choices=["markdown", "json", "raw-jsonl"], default="markdown")
    p.add_argument("--export", default="", help="Optional output file path on host (e.g. /tmp/riffan_diag.md)")
    args = p.parse_args()

    ids = docker("ps", "-q", "--filter", "label=com.docker.swarm.service.name=" + SERVICE).decode().split()
    if len(ids) != 1:
        raise RuntimeError("Expected exactly one running Riffan app task")
    app_id = ids[0]

    if args.format == "raw-jsonl":
        out = docker(
            "exec",
            app_id,
            "sh",
            "-c",
            'f="${DATA_DIR:-/app/data}/diagnostics/playback-traces.jsonl"; if [ -f "$f" ]; then tail -n '
            + str(max(1, min(1000, args.limit * 5)))
            + ' "$f"; fi',
            timeout=20,
        ).decode("utf-8", "replace")
    else:
        qs = {
            "hours": str(max(1, min(168, args.hours))),
            "limit": str(max(1, min(200, args.limit))),
        }
        if args.channel.strip():
            qs["channel"] = args.channel.strip()
        if args.type:
            qs["type"] = args.type
        if args.issues_only:
            qs["issues"] = "1"
        if args.format == "markdown":
            qs["format"] = "markdown"
        url = "http://127.0.0.1:3000/api/metrics/playback-traces?" + urlencode(qs)
        node_script = (
            "const tok = process.env.INTERNAL_METRICS_TOKEN || '';"
            "const h = tok ? { 'x-internal-token': tok } : {};"
            f"fetch({json.dumps(url)}, {{ headers: h, signal: AbortSignal.timeout(10000) }})"
            ".then(async r => { if (!r.ok) process.exit(2); process.stdout.write(await r.text()); })"
            ".catch(() => process.exit(1));"
        )
        out = docker("exec", app_id, "node", "-e", node_script, timeout=20).decode("utf-8", "replace")

    if args.export:
        dest = Path(args.export)
        dest.write_text(out, encoding="utf-8")
        print(f"Exported diagnostics report to {dest} ({len(out)} bytes)")
    else:
        sys.stdout.write(out)


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print("Playback diagnostics export stopped:", type(e).__name__, str(e), file=sys.stderr)
        sys.exit(1)
