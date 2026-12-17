#!/usr/bin/env python3
"""Compare decoded audio/video progression on approved live HLS routes.
Header sampling is an optional separate request and cannot attest the decoder's route.
No browser presentation, content identity or perceptual sync is inferred.
"""
import argparse
import json
import re
import subprocess
import sys
import time
from urllib.parse import urlencode

HOST = "https://riffantv.duckdns.org"
SERVICE = "riffan-riffan-8hyrnl"
EDGE = "riffan-turbo-edge"
GATEWAY = "riffan-turbostream"

DECODE_PROBE_NODE = r"""
const { spawn } = require('node:child_process');
const fs = require('node:fs');

const input = JSON.parse(fs.readFileSync(0, 'utf8'));
const targetUrl = input.url;
const durationSec = Math.max(4, Math.min(20, Number(input.durationSec) || 8));

async function detectRouteHeader(url) {
  const t0 = performance.now();
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(10000),
      headers: { 'Accept-Encoding': 'identity', 'User-Agent': 'Riffan-Real-Playback-Audit/2' },
    });
    const route = (res.headers.get('x-riffan-media-route') || 'legacy').toLowerCase();
    const edge = res.headers.get('x-riffan-turbo-edge') === '1';
    const cache = res.headers.get('x-riffan-turbo-cache') || 'none';
    const status = res.status;
    await res.body?.cancel().catch(() => {});
    return { status, route, edge, cache, manifest_ms: performance.now() - t0 };
  } catch (e) {
    return { status: 0, route: 'error', edge: false, cache: 'none', manifest_ms: performance.now() - t0 };
  }
}

function runSinglePassFfmpegProbe(url, sec) {
  return new Promise((resolve) => {
    const started = performance.now();
    const child = spawn(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel', 'info',
        '-rw_timeout', '10000000',
        '-i', url,
        '-t', String(sec),
        '-af', 'ashowinfo',
        '-vf', 'showinfo,blackdetect=d=1.5:pix_th=0.10',
        '-f', 'null',
        '-',
      ],
      { stdio: ['ignore', 'ignore', 'pipe'] }
    );

    let stderr = '';
    const stats = { errors: 0, black: 0, video: 0, audio: 0, maxGap: 0, static: true };
    const last = {};
    let checksum;
    let timedOut = false;
    let firstFrameWallMs = null;
    let firstFramePtsSec = null;
    let firstVideoLine = null;
    let firstAudioLine = null;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, (sec + 22) * 1000);

    child.stderr.setEncoding('utf8');
    let pendingLine = '';
    const inspectLine = (line) => {
      if (/Error while decoding|Invalid data found|corrupt|non-existing PPS/i.test(line)) stats.errors++;
      if (/black_start:/.test(line)) stats.black++;
      const sample = /Parsed_(a?)showinfo.*?\bn:\s*\d+.*?\bpts_time:([\d.eE+-]+)/.exec(line);
      if (sample && Number.isFinite(Number(sample[2]))) {
        const type = sample[1] ? 'audio' : 'video';
        const pts = Number(sample[2]);
        if (stats[type]++) stats.maxGap = Math.max(stats.maxGap, Math.abs(pts - last[type]));
        else stats[type + 'Start'] = pts;
        last[type] = pts;
        stats[type + 'Span'] = pts - stats[type + 'Start'];
        if (type === 'video') {
          if (firstFrameWallMs === null) {
            firstFrameWallMs = Math.round(performance.now() - started);
            firstFramePtsSec = pts;
          }
          const hash = /\bchecksum:([A-F0-9]+)/i.exec(line)?.[1];
          if (checksum && hash && checksum !== hash) stats.static = false;
          checksum = hash;
        }
      }
      if (!firstVideoLine && /Stream #\d+:\d+[^:]*:\s*Video:/.test(line)) {
        firstVideoLine = line;
      }
      if (!firstAudioLine && /Stream #\d+:\d+[^:]*:\s*Audio:/.test(line)) {
        firstAudioLine = line;
      }
    };

    child.stderr.on('data', (chunk) => {
      if (stderr.length < 262144) stderr += chunk;
      const combined = pendingLine + chunk;
      const parts = combined.split(/\r\n|\n|\r/);
      pendingLine = parts.pop() || '';
      for (const line of parts) inspectLine(line);
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (pendingLine) inspectLine(pendingLine);
      resolve({
        code,
        stderr,
        stats,
        elapsedMs: performance.now() - started,
        timedOut,
        firstFrameWallMs,
        firstFramePtsSec,
        firstVideoLine,
        firstAudioLine,
      });
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({
        code: -1,
        stderr: String(err.message || err),
        stats,
        elapsedMs: performance.now() - started,
        timedOut,
        firstFrameWallMs,
        firstFramePtsSec,
        firstVideoLine,
        firstAudioLine,
      });
    });
  });
}

(async () => {
  const hdr = input.headers ? await detectRouteHeader(targetUrl) : {};
  const dec = await runSinglePassFfmpegProbe(targetUrl, durationSec);
  const errText = dec.stderr || '';

  const videoCodecMatch = dec.firstVideoLine
    ? /Video:\s*([a-zA-Z0-9_]+)/.exec(dec.firstVideoLine)
    : null;
  const dimMatch = dec.firstVideoLine
    ? /,\s*(\d{2,5})x(\d{2,5})\b/.exec(dec.firstVideoLine)
    : null;
  const width = dimMatch ? Number(dimMatch[1]) || 0 : 0;
  const height = dimMatch ? Number(dimMatch[2]) || 0 : 0;

  const audioCodecMatch = dec.firstAudioLine
    ? /Audio:\s*([a-zA-Z0-9_]+)/.exec(dec.firstAudioLine)
    : null;
  const sampleRateMatch = dec.firstAudioLine
    ? /(\d{4,6})\s*Hz\b/.exec(dec.firstAudioLine)
    : null;
  let audioChannels = 0;
  if (dec.firstAudioLine) {
    if (/\b5\.1\b/.test(dec.firstAudioLine)) audioChannels = 6;
    else if (/\b7\.1\b/.test(dec.firstAudioLine)) audioChannels = 8;
    else if (/\bstereo\b/i.test(dec.firstAudioLine)) audioChannels = 2;
    else if (/\bmono\b/i.test(dec.firstAudioLine)) audioChannels = 1;
    else {
      const chMatch = /(\d+)\s*channels\b/i.exec(dec.firstAudioLine);
      if (chMatch) audioChannels = Number(chMatch[1]) || 0;
    }
  }

  const decodedFrames = dec.stats.video;
  const speedMatches = [...errText.matchAll(/\bspeed=\s*([0-9.]+)x/g)];
  const decodeSpeedX = speedMatches.length ? Number(speedMatches[speedMatches.length - 1][1]) : 0;
  const { black: blackSegments, errors: decodeErrors, videoSpan, audioSpan, maxGap } = dec.stats;
  const ok = dec.code === 0 && !dec.timedOut && width > 0 && height > 0 &&
    decodedFrames >= durationSec * 5 && dec.stats.audio > 1 && !dec.stats.static &&
    videoSpan >= durationSec - 0.5 && audioSpan >= durationSec - 0.5 &&
    maxGap <= 0.5 && blackSegments === 0 && decodeErrors === 0;

  console.log(JSON.stringify({
    ok,
    header_status: hdr.status ?? null,
    sampled_route: hdr.route ?? null,
    video_span_sec: videoSpan ?? null,
    audio_span_sec: audioSpan ?? null,
    max_pts_gap_sec: maxGap,
    static_video: dec.stats.static,
    decoded_audio_frames: dec.stats.audio,
    edge: hdr.edge,
    cache: hdr.cache,
    manifest_ms: hdr.manifest_ms ?? null,
    first_decoded_frame_ms: dec.firstFrameWallMs,
    first_frame_pts_sec: dec.firstFramePtsSec,
    decode_wall_ms: dec.elapsedMs,
    duration_sec: durationSec,
    video_codec: videoCodecMatch ? videoCodecMatch[1] : null,
    width,
    height,
    audio_codec: audioCodecMatch ? audioCodecMatch[1] : null,
    audio_channels: audioChannels,
    audio_sample_rate: sampleRateMatch ? Number(sampleRateMatch[1]) || 0 : 0,
    decoded_frames: decodedFrames,
    decode_speed_x: decodeSpeedX,
    black_segments: blackSegments,
    decode_errors: decodeErrors,
    timed_out: dec.timedOut,
  }));
})();
"""


def docker(*args, input_bytes=None, timeout=90):
    p = subprocess.run(
        ["docker", *args],
        input=input_bytes,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        timeout=timeout,
        check=False,
    )
    if p.returncode:
        raise RuntimeError("Docker command failed: " + args[0])
    return p.stdout


def container_stats(app_id):
    targets = [app_id]
    for name in (EDGE, GATEWAY):
        if subprocess.run(["docker", "ps", "-q", "--filter", "name=^/" + name + "$"], capture_output=True).stdout.strip():
            targets.append(name)
    out = docker(
        "stats",
        "--no-stream",
        "--format",
        "{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}|{{.NetIO}}",
        *targets,
        timeout=20,
    ).decode("utf-8", "replace")
    res = {}
    for line in out.splitlines():
        parts = line.split("|")
        if len(parts) == 4:
            res[parts[0]] = {
                "cpu": parts[1].strip(),
                "mem": parts[2].strip(),
                "net_io": parts[3].strip(),
            }
    return res


def read_edge_counters():
    try:
        ids = subprocess.run(
            ["docker", "ps", "-q", "--filter", "name=^/" + EDGE + "$"],
            capture_output=True,
            text=True,
        ).stdout.strip()
        if not ids:
            return None
        raw = docker(
            "exec",
            EDGE,
            "node",
            "-e",
            "fetch('http://127.0.0.1:3002/health',{signal:AbortSignal.timeout(2000)}).then(async r=>process.stdout.write(await r.text())).catch(()=>process.exit(1))",
            timeout=10,
        )
        body = json.loads(raw)
        if not isinstance(body, dict):
            return None
        return {
            "directDelivered": int(body.get("directDelivered") or 0),
            "verifiedMediaSegments": int(body.get("verifiedMediaSegments") or 0),
            "verifiedMediaBytes": int(body.get("verifiedMediaBytes") or 0),
            "directPreferredRoutes": int(body.get("directPreferredRoutes") or 0),
            "directPromotions": int(body.get("directPromotions") or 0),
        }
    except Exception:
        return None


def run_decode_probe(app_id, source_url, bypass, duration_sec, headers=False):
    query = {"url": source_url}
    if bypass:
        query["turbo_bypass"] = "1"
    proxy_url = HOST + "/api/hls-proxy?" + urlencode(query)
    payload = json.dumps({"url": proxy_url, "durationSec": duration_sec, "headers": headers}).encode("utf-8")
    out = docker(
        "exec",
        "-i",
        app_id,
        "node",
        "-e",
        DECODE_PROBE_NODE,
        input_bytes=payload,
        timeout=duration_sec + 55,
    )
    for line in out.decode("utf-8", "replace").splitlines():
        line = line.strip()
        if line.startswith("{"):
            return json.loads(line)
    raise RuntimeError("Decode probe produced no JSON result")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--indexes", default="1,2,36", help="1-based approved live-HLS route indexes (max 6)")
    p.add_argument("--duration", type=int, default=6, help="Seconds to decode per channel (4-15)")
    p.add_argument("--headers", dest="headers", action="store_true", default=True, help="Sample manifest route headers per probe (default: enabled)")
    p.add_argument("--no-headers", dest="headers", action="store_false", help="Disable separate manifest header probe")
    args = p.parse_args()
    if not 4 <= args.duration <= 15:
        p.error("duration must be 4-15 seconds")

    indexes = list(dict.fromkeys(int(s.strip()) for s in args.indexes.split(",")))
    if not 1 <= len(indexes) <= 6 or min(indexes) < 1:
        raise ValueError("Choose 1 to 6 approved indexes")

    ids = docker("ps", "-q", "--filter", "label=com.docker.swarm.service.name=" + SERVICE).decode().split()
    if len(ids) != 1:
        raise RuntimeError("Expected exactly one running Riffan app task")
    app_id = ids[0]

    doc = json.loads(docker("exec", app_id, "cat", "/app/data/turbostream-private.json"))
    routes = [r for r in doc["routes"] if r.get("kind") == "live-hls" and r.get("audience") == "public-authorized"]
    if any(i > len(routes) for i in indexes):
        raise ValueError("Index outside approved HLS inventory")

    print("Real FFmpeg playback audit | routes:", len(routes), "| testing indexes:", indexes, flush=True)
    print("Resources BEFORE:", json.dumps(container_stats(app_id)), flush=True)
    edge_before = read_edge_counters()

    summary_rows = []
    manifest_times_ms = []
    for idx in indexes:
        src = routes[idx - 1]["sourceUrl"]
        turbo = run_decode_probe(app_id, src, False, args.duration, args.headers)
        manifest_times_ms.append(turbo.get("manifest_ms"))
        print(f"Index {idx} TURBO ", json.dumps(turbo), flush=True)
        time.sleep(1)
        legacy = run_decode_probe(app_id, src, True, args.duration, args.headers)
        print(f"Index {idx} LEGACY", json.dumps(legacy), flush=True)
        summary_rows.append({"index": idx, "turbo": turbo, "legacy": legacy})
        time.sleep(1)

    edge_after = read_edge_counters()
    edge_delta = None
    if edge_before and edge_after:
        edge_delta = {
            "directDelivered_delta": edge_after["directDelivered"] - edge_before["directDelivered"],
            "verifiedMediaSegments_delta": edge_after["verifiedMediaSegments"] - edge_before["verifiedMediaSegments"],
            "verifiedMediaBytes_delta": edge_after["verifiedMediaBytes"] - edge_before["verifiedMediaBytes"],
            "directPreferredRoutes_after": edge_after["directPreferredRoutes"],
            "directPromotions_delta": edge_after["directPromotions"] - edge_before["directPromotions"],
        }

    print("Resources AFTER: ", json.dumps(container_stats(app_id)), flush=True)
    turbo_ok = sum(1 for r in summary_rows if r["turbo"].get("ok"))
    legacy_ok = sum(1 for r in summary_rows if r["legacy"].get("ok"))
    print(
        "AUDIT_SUMMARY",
        json.dumps({
            "channels_tested": len(summary_rows),
            "turbo_decoded_av_ok": turbo_ok,
            "legacy_decoded_av_ok": legacy_ok,
            "turbo_sampled_routes": [r["turbo"].get("sampled_route") for r in summary_rows],
            "turbo_edge_flags": [r["turbo"].get("edge") for r in summary_rows],
            "turbo_resolutions": [f"{r['turbo'].get('width', 0)}x{r['turbo'].get('height', 0)}" for r in summary_rows],
            "turbo_manifest_ms": manifest_times_ms,
            "edge_delta": edge_delta,
        }),
        flush=True,
    )
    print("Note: Decode only. Identity, sync and presentation unverified; confirm final subjective smoothness on real devices (mobile, PC, Tizen, Android TV, webOS).")
    sys.exit(0 if turbo_ok == len(summary_rows) else 2)


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print("Real playback audit stopped:", type(e).__name__, str(e), file=sys.stderr)
        sys.exit(1)
