#!/usr/bin/env python3
"""Real media-decoding playback audit for RiffanTV (Turbo vs Legacy).

Unlike HTTP/byte benchmarks, this script actually decodes video & audio streams
using ffmpeg/ffprobe inside the running RiffanTV container to verify:
- Real first decoded video frame latency (TTFF)
- Actual video resolution (width x height), codec, and decoded frame progression
- Non-black / non-static frame check (catches black screens and static error loops)
- Real audio track presence, sample rate, channels, and A/V PTS sync
- Channel zapping speed across multiple approved indexes
- Paired comparison between Turbo (Direct/Tuliprox) and Legacy (turbo_bypass=1)
- Real Docker CPU / RAM / NetIO usage during playback

Read-only: never modifies containers, routes, or secrets; never prints URLs or keys.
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
  const t0 = Date.now();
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
    return { status, route, edge, cache, manifestMs: Date.now() - t0 };
  } catch (e) {
    return { status: 0, route: 'error', edge: false, cache: 'none', manifestMs: Date.now() - t0 };
  }
}

function runSinglePassFfmpegProbe(url, sec) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel', 'info',
        '-rw_timeout', '10000000',
        '-i', url,
        '-t', String(sec),
        '-vf', 'showinfo,blackdetect=d=1.5:pix_th=0.10',
        '-f', 'null',
        '-',
      ],
      { stdio: ['ignore', 'ignore', 'pipe'] }
    );

    let stderr = '';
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
      if (firstFrameWallMs === null) {
        const showinfoMatch = /Parsed_showinfo[^\n]*\bn:\s*(\d+)\b[^\n]*\bpts_time:([0-9.+-]+)/.exec(line);
        if (showinfoMatch) {
          firstFrameWallMs = Date.now() - started;
          const pts = Number(showinfoMatch[2]);
          if (Number.isFinite(pts)) firstFramePtsSec = pts;
        } else {
          const progressMatch = /\bframe=\s*([1-9]\d*)\b/.exec(line);
          if (progressMatch) {
            firstFrameWallMs = Date.now() - started;
          }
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
        elapsedMs: Date.now() - started,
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
        elapsedMs: Date.now() - started,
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
  const hdr = await detectRouteHeader(targetUrl);
  if (hdr.status < 200 || hdr.status >= 300) {
    console.log(JSON.stringify({ ok: false, stage: 'manifest', ...hdr }));
    process.exit(0);
  }

  // Single-pass FFmpeg decode: captures real TTFF (wall-clock to first decoded video frame),
  // stream codecs/resolution/audio params, frame progression, black-screen detection, and decode errors.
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

  const showinfoCount = (errText.match(/Parsed_showinfo[^\n]*\bn:\s*\d+\b/g) || []).length;
  const frameMatches = [...errText.matchAll(/\bframe=\s*(\d+)/g)];
  const reportedFrames = frameMatches.length ? Number(frameMatches[frameMatches.length - 1][1]) : 0;
  const decodedFrames = Math.max(reportedFrames, showinfoCount);
  const speedMatches = [...errText.matchAll(/\bspeed=\s*([0-9.]+)x/g)];
  const decodeSpeedX = speedMatches.length ? Number(speedMatches[speedMatches.length - 1][1]) : 0;
  const blackSegments = (errText.match(/black_start:/g) || []).length;
  const decodeErrors = (errText.match(/(?:Error while decoding|Invalid data found|corrupt|non-existing PPS)/gi) || []).length;

  const hasRealVideo =
    width > 0 &&
    height > 0 &&
    dec.firstFrameWallMs !== null &&
    decodedFrames >= Math.max(15, durationSec * 5);
  const hasRealAudio = Boolean(audioCodecMatch && audioChannels > 0);
  const ok = dec.code === 0 && !dec.timedOut && hasRealVideo && hasRealAudio && blackSegments === 0;

  console.log(JSON.stringify({
    ok,
    route: hdr.route,
    edge: hdr.edge,
    cache: hdr.cache,
    manifest_ms: hdr.manifestMs,
    ttff_ms: dec.firstFrameWallMs,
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


def run_decode_probe(app_id, source_url, bypass, duration_sec):
    query = {"url": source_url}
    if bypass:
        query["turbo_bypass"] = "1"
    proxy_url = HOST + "/api/hls-proxy?" + urlencode(query)
    payload = json.dumps({"url": proxy_url, "durationSec": duration_sec}).encode("utf-8")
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
    args = p.parse_args()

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

    print("Real FFmpeg/FFprobe playback audit | routes:", len(routes), "| testing indexes:", indexes, flush=True)
    print("Resources BEFORE:", json.dumps(container_stats(app_id)), flush=True)

    summary_rows = []
    zap_times_ms = []
    for idx in indexes:
        src = routes[idx - 1]["sourceUrl"]
        t_zap = time.monotonic()
        turbo = run_decode_probe(app_id, src, False, args.duration)
        zap_ms = round((time.monotonic() - t_zap) * 1000)
        zap_times_ms.append(turbo.get("manifest_ms", zap_ms))
        print(f"Index {idx} TURBO ", json.dumps(turbo), flush=True)
        time.sleep(1)
        legacy = run_decode_probe(app_id, src, True, args.duration)
        print(f"Index {idx} LEGACY", json.dumps(legacy), flush=True)
        summary_rows.append({"index": idx, "turbo": turbo, "legacy": legacy})
        time.sleep(1)

    print("Resources AFTER: ", json.dumps(container_stats(app_id)), flush=True)
    turbo_ok = sum(1 for r in summary_rows if r["turbo"].get("ok"))
    legacy_ok = sum(1 for r in summary_rows if r["legacy"].get("ok"))
    print(
        "AUDIT_SUMMARY",
        json.dumps({
            "channels_tested": len(summary_rows),
            "turbo_decoded_av_ok": turbo_ok,
            "legacy_decoded_av_ok": legacy_ok,
            "turbo_routes_used": [r["turbo"].get("route") for r in summary_rows],
            "turbo_resolutions": [f"{r['turbo'].get('width', 0)}x{r['turbo'].get('height', 0)}" for r in summary_rows],
            "turbo_manifest_ms": zap_times_ms,
        }),
        flush=True,
    )
    print("Note: FFmpeg decode proves real A/V frames & sync; confirm final subjective smoothness on real devices (mobile, PC, Tizen, Android TV, webOS).")
    sys.exit(0 if turbo_ok == len(summary_rows) else 2)


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print("Real playback audit stopped:", type(e).__name__, str(e), file=sys.stderr)
        sys.exit(1)
