#!/usr/bin/env python3
"""Read-only export and query CLI for RiffanTV end-to-end playback diagnostic traces & auto-saved DB reports.
Supports live queries plus querying/generating automatically persisted PostgreSQL + disk snapshot reports.
"""
import argparse
import json
import subprocess
import sys
from pathlib import Path
from urllib.parse import quote, urlencode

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


def container_http(app_id, method, url, body=None):
    node_script = (
        "const tok = process.env.INTERNAL_METRICS_TOKEN || '';"
        "const h = Object.assign({}, tok ? { 'x-internal-token': tok } : {}, "
        + ("{ 'Content-Type': 'application/json' }" if body is not None else "{}")
        + ");"
        f"fetch({json.dumps(url)}, {{"
        f"  method: {json.dumps(method)},"
        "  headers: h,"
        + (f"  body: {json.dumps(json.dumps(body))}," if body is not None else "")
        + "  signal: AbortSignal.timeout(15000)"
        "})"
        ".then(async r => { const t = await r.text(); if (!r.ok) { process.stderr.write('HTTP ' + r.status + ': ' + t); process.exit(2); } process.stdout.write(t); })"
        ".catch(err => { process.stderr.write(String(err)); process.exit(1); });"
    )
    return docker("exec", app_id, "node", "-e", node_script, timeout=25).decode("utf-8", "replace")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--hours", type=int, default=24, help="Lookback window in hours (1-168)")
    p.add_argument("--limit", type=int, default=40, help="Maximum detailed traces or saved reports to include")
    p.add_argument("--channel", default="", help="Optional substring filter on channel/title")
    p.add_argument("--type", choices=["live", "vod", ""], default="", help="Filter by live or vod")
    p.add_argument("--issues-only", action="store_true", help="Only include slow (>=3s), failed, failover, or rebuffer traces")
    p.add_argument("--format", choices=["markdown", "json", "raw-jsonl"], default="markdown")
    p.add_argument("--saved-list", action="store_true", help="List automatically saved PostgreSQL/disk reports")
    p.add_argument("--saved-latest", action="store_true", help="Fetch the latest automatically saved report")
    p.add_argument("--saved-id", default="", help="Fetch a specific saved report by ID")
    p.add_argument("--snapshot-now", action="store_true", help="Generate and save a new DB+disk report snapshot immediately")
    p.add_argument("--export", default="", help="Optional output file path on host (e.g. /tmp/riffan_diag.md)")
    args = p.parse_args()

    ids = docker("ps", "-q", "--filter", "label=com.docker.swarm.service.name=" + SERVICE).decode().split()
    if len(ids) != 1:
        raise RuntimeError("Expected exactly one running Riffan app task")
    app_id = ids[0]

    base = "http://127.0.0.1:3000"
    if args.saved_list:
        out = container_http(app_id, "GET", f"{base}/api/metrics/playback-traces/reports?limit={max(1, min(100, args.limit))}")
    elif args.saved_latest:
        fmt = "markdown" if args.format == "markdown" else "json"
        out = container_http(app_id, "GET", f"{base}/api/metrics/playback-traces/reports/latest?format={fmt}")
    elif args.saved_id.strip():
        fmt = "markdown" if args.format == "markdown" else "json"
        out = container_http(app_id, "GET", f"{base}/api/metrics/playback-traces/reports/{quote(args.saved_id.strip(), safe='')}?format={fmt}")
    elif args.snapshot_now:
        out = container_http(
            app_id,
            "POST",
            f"{base}/api/metrics/playback-traces/reports/snapshot",
            body={"hours": max(1, min(168, args.hours)), "limit": max(10, min(100, args.limit))},
        )
    elif args.format == "raw-jsonl":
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
        out = container_http(app_id, "GET", f"{base}/api/metrics/playback-traces?{urlencode(qs)}")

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
