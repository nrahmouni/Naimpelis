# Riffan TurboStream — phased deployment

## Implemented in RiffanTV
- The existing playing-event startup metric remains unchanged.
- Supported browsers additionally record a compositor-presented video frame after playing; the measurement starts from the existing streamLoadStartRef, not the initial UI click. Do not compare these samples directly with click-to-frame measurements or mix live and VOD.
- Technical diagnostics displays p50/p95 and sample counts (local rolling history, not fleet-level statistics).
- Speculative warmup shares a process-wide budget of three active jobs and 12 queued jobs. Queued work older than 2.5 seconds is dropped on dispatch; existing per-batch priority and request deduplication are preserved. This is not a provider-specific concurrency guarantee.
- An opt-in bridge is wired into the common HLS and binary proxy handlers. With no approved mappings, existing playback is unchanged.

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

## 4. Single-release cutover (live and VOD)

The shared handlers now recognize exact operator-approved source URLs across all sections that already use these handlers. Supported kinds: live-hls, live-ts, vod-hls, vod-mp4. Direct playback, embed/DRM, AAC remux, custom referer, probe and explicit replay-segment requests stay on the original route. There is no automatic wholesale import of the existing catalog. Only media the operator has authorization to redistribute publicly to the same audience as the existing proxy may be listed; private subscription sources need a separate entitlement-aware design.

Keep the gateway on the private Docker network, reachable from RiffanTV as http://riffan-turbostream:8901. No public admin domain. The manual Docker deployment needs its own lifecycle management; do not deploy the duplicate Dokploy Compose while it owns the same name/port.

### Automated batch provisioning on the VPS

The repository includes `deploy/turbostream/provision.py`. Create a private JSON inventory on the VPS (chmod 600); its contents must reflect the operator's actual public redistribution rights and stable direct media URLs. Example schema (placeholder host only, not a real source):

```json
{
  "authorization": "public-redistribution-confirmed",
  "max_viewers": 4,
  "provider_limits": {"my-provider": 2},
  "sources": [
    {"provider": "my-provider", "sourceUrl": "https://media.example.com/channel.m3u8", "kind": "live-hls"},
    {"provider": "my-provider", "sourceUrl": "https://media.example.com/film.mp4", "kind": "vod-mp4"},
    {"provider": "my-provider", "sourceUrl": "https://media.example.com/episode.m3u8", "kind": "vod-hls"}
  ]
}
```

With TurboStream mode off and the script copied from a reviewed commit:

```sh
python3 provision.py --inventory /root/turbostream-approved.json
python3 provision.py --inventory /root/turbostream-approved.json --apply
```

The first invocation validates only. The second backs up the dedicated pilot source and API-proxy configuration, groups approved media by provider, creates local M3U inputs with explicit connection limits, configures shared live transport, and restarts only Tuliprox. It matches the generated gateway paths by unique title; if not all approved entries are present, it restores the prior gateway configuration. It checks the Riffan data mount before storing a mode-0600 private route map and generated key at `/app/data/turbostream-private.json`. It never deploys the application. This file is loaded on startup when mode is on and the legacy environment variables are unset/empty. Preserve the data volume, do not export the map, and leave the old environment overrides unset. Then set only `TURBOSTREAM_MODE=on` and deploy once in Dokploy. Do not edit the duplicated TurboStream Compose service. The script is designed for the known pilot, not an arbitrary production Tuliprox installation. VOD episodes are treated as standalone VOD items for transport; Riffan retains season/episode metadata. Expiring URLs, DRM, custom headers, and private entitlements require a different integration. Gateway credentials rotate between batches: disable mode and deploy before replacing an active map.

### Guided VPS cutover and isolated edge

Download the four reviewed Python scripts in this directory into one private directory on the VPS. Run `python3 prepare_cutover.py` to discover direct stable media, including recognized local HLS/TS proxy wrappers. It asks for exact approved origins, explicit redistribution confirmation and an aggregate upstream limit; the normal policy file permits separate budgets per provider. Unknown, expiring, encrypted, private, embedded or header-dependent sources stay on their original route. The scan does not dynamically execute external extractors.

After a successful batch, add the following variables to the **main Riffan application** in Dokploy and deploy the updated image once. Leave the ticket key and route JSON environment overrides unset.

```dotenv
TURBOSTREAM_MODE=on
TURBOSTREAM_EDGE_ENABLED=1
```

The main application serves accelerated tickets even before the separate worker is installed. Then run `python3 edge.py --apply` on the VPS. This requires Python's yaml module (Ubuntu package python3-yaml), the standard Dokploy HTTPS router without custom middleware, and a valid approved route map. The installer uses the same local image as RiffanTV, starts a private 384 MiB/0.75 CPU edge, verifies its readiness, and adds a separate file-provider rule for only /api/turbostream/media/. It copies the existing TLS policy, never publishes an admin domain, and verifies HTTPS routing using a deliberately invalid ticket. If setup fails it removes its own route and worker. Traefik health-based failover returns new ticket requests to the main app if the edge becomes unavailable. The edge has a private copy of the exact route map: stop/remove it before provisioning a different batch, and recreate it after deploying new code or rotating the map.

When edge handoff is enabled, approved HLS and MP4/TS entry requests receive a same-origin 307 to the dedicated ticket worker. Initial HLS requests qualify the shared media timeline before returning a synthetic master; unsupported layouts or invalid child playlists fall back to the existing proxy before headers. Later child failures can still require player recovery. Existing external extractors and incompatible formats keep their previous behavior. This is not a guarantee of uninterrupted failover midstream or proof of faster first frame. The worker is an isolated Node bridge to Tuliprox; it is not raw unrestricted Traefik routing to the Tuliprox administrative/API port.

### Private preflight and version checks before public rollout

Copy the reviewed scripts from a known commit to the VPS. After deploying a new app image, check the existing worker without changing it:

```sh
python3 edge.py --status
python3 preflight.py --indexes 1
```

The status command reports image and private map equality, route count and HTTP health without disclosing keys or URLs. A temporary preflight container uses the currently deployed image, an independent ticket key, and only the selected approved routes. It publishes no ports and does not change Traefik or replace the existing worker. It is removed on exit. The test makes real gateway requests, so run during low usage and within approved connection limits. Start with one route; expand to at most four sequentially using indexes in the full private map. Its success means that bounded media bytes reached the isolated worker, not that a video frame was decoded or sustained playback was proven. A fallback is not an accelerated success.

Only after private verification, and in an appropriate maintenance window, refresh a stale edge worker using the existing rollback/apply commands. Then use `python3 benchmark.py --indexes 1,2,3 --rounds 2` to compare public end-to-end paths for approved live-HLS routes (these indexes refer to the filtered live-HLS inventory). The benchmark excludes fallback or mixed-route trials from speed comparisons and reports how many requests were served entirely by the edge. A single successful route is not permission or evidence to activate all other sources. Keep the existing rollback plan and measure sustained playback separately.

### Manual alternative

Set these variables in the main Riffan application, not the gateway:

- TURBOSTREAM_MODE=off initially; change to on in one controlled deployment after provisioning.
- TURBOSTREAM_TICKET_KEY: new independent 32-byte random key (64 hex characters; generate locally with openssl rand -hex 32). Never commit or send it in chat.
- TURBOSTREAM_ROUTES_JSON: compact JSON array of exact approved source URLs and the actual generated private gateway media paths, with kind and audience.

Example structure ONLY (invented placeholder paths; do not deploy as-is):

```json
[
  {"sourceUrl":"https://media.example.com/channel.m3u8","gatewayPath":"/m3u-stream/live/USER/PASS/100.m3u8","kind":"live-hls","audience":"public-authorized"},
  {"sourceUrl":"https://media.example.com/film.mp4","gatewayPath":"/movie/USER/PASS/200.mp4","kind":"vod-mp4","audience":"public-authorized"},
  {"sourceUrl":"https://media.example.com/episode.m3u8","gatewayPath":"/series/USER/PASS/300.m3u8","kind":"vod-hls","audience":"public-authorized"}
]
```

Add all approved entries in a single batch; the map must match the exact raw source URL already passed to the proxy and the real stream path generated by Tuliprox, not a guessed ID. The gateway must have been provisioned and its playlist refreshed. Never publish this mapping because its paths can include upstream service credentials. Configure provider limits separately on Tuliprox. Empty or invalid config leaves the original playback path in place.

HLS child URLs are sealed with AES-GCM tickets (8-hour maximum lifetime), bound to the configured route. The bridge only contacts the fixed private gateway, denies redirects, and does not expose admin, catalog, or arbitrary URL endpoints. Unsupported encrypted/dynamic HLS stays on the legacy route at entry; nested failures return 502 and cool the entry for future starts. Initial failure before headers falls back to the existing proxy. Once bytes have been sent, a transparent switch is not safe; a new request is required. Existing player retry/failover behavior is unchanged. A gateway response has X-Riffan-Media-Route: turbostream. Child URLs are capabilities; do not log or publish them.

Important: the dedicated edge still streams bytes through a separate Node bridge. It delegates upstream sharing/cache to Tuliprox and avoids exposing the gateway directly. Do not claim a CPU reduction or near-instant first frame before measuring. No media route changes are made for unlisted or incompatible sources.

## 5. Rollback
First run `python3 edge.py --rollback` if the dedicated worker was installed, then set TURBOSTREAM_MODE=off and TURBOSTREAM_EDGE_ENABLED=0 in RiffanTV and redeploy. Newly started playback will use the legacy proxy; active accelerated HLS tickets will be invalidated, so reopen those streams. For the manually created gateway, docker stop riffan-turbostream is optional after the application rollback. Do not remove production volumes.

Do not reuse previously shared secrets. Rotate exposed JWT, admin, database, Redis and OAuth credentials in a coordinated maintenance procedure.

## 6. Plan Turbo Integral — Architecture, Verification & Rollout

### Key Runtime Components
- **Intelligent Streaming Router** (`server/services/turboTransportRouter.ts`): classifies stream kind (`live-hls`, `vod-hls`, `live-ts`, `vod-mp4`, `vod-fmp4`) and client device profile (`web`, `mobile-ios`, `mobile-android`, `android-tv`, `tizen`, `webos`), scores route health/latency EWMA, and dynamically routes compatible traffic to `turbo-edge` / `turbo-inline` or safely falls back to `node-legacy`.
- **ABR HLS & Segment Integrity** (`server/services/turboStreamRouting.ts`, `server/services/turboSegmentValidator.ts`): supports single-variant and multi-variant ABR master playlists, `#EXT-X-MEDIA` alternate audio/subtitles (never stripped), `#EXT-X-MAP` fMP4 init segments, `#EXT-X-DISCONTINUITY`, `#EXT-X-MEDIA-SEQUENCE`, and leading-byte container verification (MPEG-TS `0x47`, ISO BMFF `ftyp`/`styp`/`moof`/`sidx`, WebVTT) before committing headers so HTML-with-200 errors never masquerade as playback.
- **Turbo Cache & Stampede Coalescing** (`server/services/turboCacheEngine.ts`): bounded L1 LRU cache (default 16 MiB / 256 entries) with adaptive live vs VOD TTL, startup child-playlist & init-segment prewarming, and single-flight coalescing across concurrent viewers for shareable `public-authorized` routes.
- **Redis-Shared Adaptive Recovery** (`server/services/turboRecoveryPolicy.ts`): exponential cooldown (`30/60/120/240/300s`, 15 min decay) shared between `riffan-riffan-8hyrnl` and `riffan-turbo-edge` via Redis (`riffantv:v1:turbo:breaker:<opaqueRouteId>`) with fail-open local degradation.
- **Turbo Performance Monitor** (`server/services/turboPerformanceMonitor.ts`): bounded P50/P95/P99 latency rings and explicit separation between handoffs, manifests, verified media bytes/segments, cache hits, and legacy fallbacks exposed in `/api/health`, `/metrics`, and Edge `/health` + `/metrics`.

### Local Synthetic Benchmark (Zero Production Impact)
Run controlled synthetic Node Legacy vs Turbo comparisons locally (single/ABR HLS, fMP4, TS, MP4 Range 206, 12-viewer stampede coalescing, corrupt HTML rejection, recovery):

```sh
npx vitest run tests/turboPlanIntegral.test.ts tests/turboStreamProxy.integration.test.ts tests/turboStreamRouting.test.ts tests/turboMediaTimeline.test.ts tests/turboRecoveryPolicy.test.ts
npx tsx scripts/turbo-benchmark-local.ts
```

### VPS Verification & Synchronization Sequence (Execute on Contabo VPS via SSH)
1. Push reviewed commits to `main` and deploy `riffan-riffan-8hyrnl` in Dokploy (`TURBOSTREAM_MODE=on`, `TURBOSTREAM_EDGE_ENABLED=1`).
2. Inspect parity without mutating production routing:
   ```sh
   python3 deploy/turbostream/edge.py --status
   python3 deploy/turbostream/preflight.py --indexes 1,2,3
   ```
3. Synchronize `riffan-turbo-edge` with the new image, private map, and Redis breaker env (mode `0600` env-file):
   ```sh
   python3 deploy/turbostream/edge.py --refresh
   python3 deploy/turbostream/edge.py --status
   ```
4. Measure real end-to-end latency (P50/P95/P99, cold vs warm, verified container bytes, excluding fallbacks):
   ```sh
   python3 deploy/turbostream/benchmark.py --indexes 1,2,3 --rounds 3
   docker stats --no-stream --format 'table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.NetIO}}'
   ```
5. Instant rollback if error rate, stalls, or resource ceilings regress:
   ```sh
   python3 deploy/turbostream/edge.py --rollback
   ```
   Then set `TURBOSTREAM_MODE=off` and `TURBOSTREAM_EDGE_ENABLED=0` in Dokploy if full legacy mode is required.

## 7. Plan Turbo Fase Final — Hardening, Recovery & Security Audit

### Production Stability Guarantees Added
- **Strict HTTP Range & Truncation Verification** (`server/services/turboSegmentValidator.ts`, `server/routes/proxies/turboStreamProxy.ts`): validates single closed (`A-B`), open (`A-`), and suffix (`-N`) ranges; verifies exact `Content-Range` and `Content-Length` matches on `206`, propagates `416 Range Not Satisfiable` cleanly without tripping the breaker, detects truncated transfers whenever streamed bytes fall short of `Content-Length`, and distinguishes `X-Riffan-Turbo-Integrity: verified-container` (container header checked from byte 0) from `unverified-partial-range` (mid-file range slice). Preserves commit `e5ec7aea` so truncated fMP4 init segments are never cached.
- **Controlled Mid-Stream Player Recovery** (`src/components/player/turboPlaybackRecovery.ts`, `src/components/player/useHlsPlaybackEngine.ts`, `public/tv/tv-player-core.js`): detects Turbo Edge `502`/`503`/`504`/`404`/`410` or `X-Riffan-Turbo-Recovery: fallback-required` mid-playback and performs a single-shot controlled session restart onto the original Node proxy (`turbo_bypass=1`), preserving VOD playback minute and audio track or reconnecting to the live edge, with loop prevention, timer/request cleanup, and clean hardware decoder release on Samsung Tizen and LG webOS (strict ES5). Never splices incompatible HLS timelines.
- **Atomic Redis Circuit Breaker & Bounded Cache** (`server/db/redisClient.ts`, `server/services/turboRecoveryPolicy.ts`, `server/services/turboCacheEngine.ts`): uses a server-side Lua script (`redisAtomicTurboBreakerTrip`) with strict `120ms` timeouts so Node and Edge avoid race conditions, queries Redis only at initial entry (never per media segment), fails open on Redis outages, aligns cached playlist TTLs to sealed ticket expiry, and aborts orphan upstream loads immediately when all waiting clients disconnect.
- **Safe VPS Automation** (`deploy/turbostream/edge.py`): detects duplicate `riffan-turbo-edge` / `riffan-turbostream` containers, verifies Tuliprox gateway reachability from Edge, reports image/map version drift (`needs_refresh`), and never deletes Docker volumes during refresh or rollback.

### Mandatory Credential Rotation Checklist (Operator Action Required)
All active hardcoded secrets have been removed from source files (`server/config/env.ts`, `server/data/internationalMenaChannels.ts`, `server/data/internationalDocAndUsChannels.ts`). Because historical git commits and prior deployments contained exposed values, rotate the following credentials in Dokploy/provider panels (never commit or paste values into chat):
1. `TMDB_API_KEY` (previously had a hardcoded fallback in `server/config/env.ts`; set exclusively via server env).
2. Optional international Xtream provider credentials (`INTERNATIONAL_XTREAM_BASE_URL`, `INTERNATIONAL_XTREAM_USER`, `INTERNATIONAL_XTREAM_PASS` — previously embedded in international channel definitions).
3. Any previously shared `JWT_SECRET`, `ADMIN_PASSWORD`, `ADMIN_PASSCODE`, `ADMIN_SESSION_SECRET`, PostgreSQL password, Redis password, and Google/Spotify OAuth client secrets.


