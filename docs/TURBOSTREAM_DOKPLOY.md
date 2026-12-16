# Riffan TurboStream — phased deployment

## Implemented in RiffanTV
- The existing playing-event startup metric remains unchanged.
- Supported browsers additionally record a compositor-presented video frame after playing; the measurement starts from the existing streamLoadStartRef, not the initial UI click. Do not compare these samples directly with click-to-frame measurements or mix live and VOD.
- Technical diagnostics displays p50/p95 and sample counts (local rolling history, not fleet-level statistics).
- Speculative warmup shares a process-wide budget of three active jobs and 12 queued jobs. Queued work older than 2.5 seconds is dropped on dispatch; existing per-batch priority and request deduplication are preserved. This is not a provider-specific concurrency guarantee.
- The production playback route is unchanged. No source was migrated.

## 1. Baseline on VPS (Termius SSH)
Run these read-only commands before adding services. Do not paste environment variables, credentials or URLs with embedded tokens into chat or public logs.

```sh
free -h
nproc
df -h /app / 2>/dev/null || df -h /
docker stats --no-stream --format 'table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.NetIO}}'
```

Record first-frame samples under technical diagnostics, separating device, live/VOD, cold/warm starts and signal changes. Do not lower existing playback timeouts just to improve the reported latency.

## 2. Private gateway pilot
In Dokploy create a new Docker Compose service named riffan-turbostream. Paste deploy/turbostream/compose.yaml. Do not edit the existing RiffanTV application, Redis, Postgres or Ollama settings. The image tag is pinned to 3.3.216, listed in the upstream registry; record the actual pulled digest and review updates before any production rollout.

The pilot publishes management only to 127.0.0.1:8901, with no Dokploy public domain. Access it using an SSH local port forward (local 8901 -> VPS 127.0.0.1:8901), not an internet-facing admin UI. Keep administration authenticated. Create credentials locally; never commit them. The 512 MiB/1 CPU limits are initial pilot ceilings, not sizing claims. Abort the pilot if the host lacks headroom.

```sh
docker ps --filter name=riffan-turbostream
docker inspect --format '{{.State.Health.Status}}' riffan-turbostream
docker stats --no-stream riffan-turbostream
```

Use the official setup wizard with one owned or explicitly authorized test source. Confirm that its license and provider contract permit retransmission, sharing, caching and prefetch. Configure its target in reverse proxy mode, enable shared HLS and/or MPEG-TS only when the selected version and format support it. Keep provider connection limits and authentication enforced; no public playlists or origin credentials. Do not import the existing catalog wholesale.

Official references:
- https://github.com/euzu/tuliprox/blob/develop/docs/src/getting-started.md
- https://github.com/euzu/tuliprox/blob/develop/docs/src/configuration/source.md
- https://github.com/euzu/tuliprox/blob/develop/docs/src/configuration/reverse-proxy.md

## 3. Release gate
Use the same authorized source and device to compare direct, existing proxy, and pilot: at least 30 cold/warm trials each, one and several permitted viewers, record success rate, p50/p95 click-to-frame, stalls, CPU, RSS, ingress/egress, upstream connections and actual live-edge delay. Keep first-frame time and live latency distinct. Stop if resource limits, contract limits or stability regressions are exceeded.

## 4. Future cutover — not implemented yet
Only after pilot verification, add server-controlled allowlisted mapping from authorized catalog IDs to the gateway. Protect playback by short-lived audience-scoped authorization, avoid exposing Tuliprox credentials, require TLS, reject arbitrary client URLs, and isolate private admin traffic. A dedicated authenticated media route should bypass Node for byte delivery; existing Node proxy remains the rollback route. Validate same-origin/CORS, playlist rewriting, cache isolation, audio compatibility and HLS discontinuity handling on Web/Android/Tizen/webOS. Do not assume failover is seamless across incompatible codecs or timelines.

## 5. Rollback
Stop only the pilot container in Dokploy. Do not remove persistent production volumes. No production routing was changed, so the existing playback path remains active.

Do not reuse previously shared secrets. Rotate exposed JWT, admin, database, Redis and OAuth credentials in a coordinated maintenance procedure.
