# CineStudio Pro 3.0 — Technical Architecture & Honest Audit

## 1. Core Architectural Principle (Zero Internal Generative AI)

CineStudio Pro 3.0 is a **deterministic local media preparation, validation, reframing, captioning, loudness-normalization, and rendering engine**.

- **Zero internal LLMs, zero vision/embedding/semantic ML models, and zero automatic external AI API calls**.
- The **only** neural component kept is the pre-existing TTS synthesizer (`edge-tts-universal` via `server/services/neuralEdgeTts.ts`) used exclusively to voice the narrator text supplied in the user-imported JSON.
- All creative scripting, online visual/plot research, and editorial decisions are performed **manually by the user in their external AI** using the instant downloadable **Lightweight Script Pack (.ZIP)** (`lightweight_research` mode). The legacy full-movie **Visual Reference Package V3** (contact sheets) remains available strictly as a collapsed optional advanced tool.

---

## 2. Default Lightweight End-to-End Workflow (Zero Full-Movie Download)

1. **Select Movie & Probe Metadata (`POST /api/cinestudio/lightweight-probe`)**:
   - Select movie/series, run fast header-only `ffprobe` (duration, FPS, resolution — never downloads the full movie), and load/align `.srt` (`POST /api/cinestudio/srt-offset-preview`).
2. **Download Instant Lightweight Pack (`POST /api/cinestudio/lightweight-pack`)**:
   - Generates a `< 1s` `.zip` (`CineStudio_LightPack_<title>.zip`) containing: `README.md`, `PROMPT_MAESTRO.md`, `movie_metadata.json`, `subtitles.srt` (plus `subtitles_aligned.srt` when offset/drift is configured), `JSON_V3_SCHEMA.json`, and `example_v3.json`.
   - Zero full-video downloads, zero mosaics, zero mass frame extraction.
3. **External AI Authoring (`lightweight_research`)**:
   - External AI researches the movie exhaustively online (scenes, visual info, cinematography), analyzes the SRT timestamps, and returns a technical **JSON V3** (`sourceReference.mode = "lightweight_research"`).
   - Strict anti-fabrication rule: external AI MUST mark shots honestly (`research_inferred`, `srt_inferred`, or `unverified` with `referenceIds: []`) and MUST NEVER claim `frame_verified` without a visual reference pack (`FABRICATED_VERIFICATION_CLAIM` error).
4. **Import & Validate JSON V3**:
   - Imports **V1**, **V2**, and **V3** JSON via deterministic migrators (`migrateV1ToV3`, `migrateV2ToV3`, `parseExternalRecapScriptJson`) and clearly reports verified vs unverified shot counts.
5. **Optional Selective Preview & Verification (`POST /api/cinestudio/projects/:id/selective-preview`, `POST /api/cinestudio/projects/:id/scenes/:sceneId/verify`)**:
   - Extracts JPEG keyframes ONLY for chosen segments via fast FFmpeg input-seek (`-ss`), allowing optional visual check, focal adjustment (`Izq`/`Centro`/`Der`), and honest `selective_verified` marking without scanning the entire movie.
6. **Selective Fragment Render (`720x1280`, 3 Parts × 60–90s)**:
   - Renders ONLY the required fragments via FFmpeg (no mandatory full download), keeping neural narration, dynamic karaoke captions, and two-pass EBU R128 `-14 LUFS` / `-1.0 dBTP` loudness normalization, on the independent multimedia worker (`CINESTUDIO_ROLE=worker`).
7. **Optional Advanced Tool — Full Visual Reference Pack V3**:
   - Retained untouched under a collapsed `<details>` panel (`POST /api/cinestudio/projects/:id/reference-pack`) for users who explicitly want full-movie contact sheets + Quality Gate; never required.

---

## 3. JSON Schema V3 & Compatibility

- Formal JSON Schema (Draft 2020-12): `/schema/cinestudio-v3.schema.json` (served at `GET /api/cinestudio/schema-v3.json`).
- Minimal & full validated examples: `/schema/examples/cinestudio-v3.minimal.json` and `/schema/examples/cinestudio-v3.full.json` (`GET /api/cinestudio/example-v3.json`).

| Input Version | Detection | Deterministic Migration |
|---|---|---|
| **V1** | No `schemaVersion` or `"1.0"` | `migrateV1ToV3` → wraps `start`/`end` into `visuals[]`, assigns `p{part}_s{idx}` IDs, marks `verification.status = "unverified"`, defaults export to `720x1280` `light`. |
| **V2** | `schemaVersion: "2.0"` or V2 `visuals[]` | `migrateV2ToV3` → maps V2 framing/captions/cliffhanger/voice settings into V3 blocks, preserves `emphasisWords` & multi-visuals, marks unverified shots honestly. |
| **V3** | `schemaVersion: "3.0"` | Validated directly by `validateCineStudioV3Script` with strict unknown-property checks and Reference Pack ID cross-checks. |

---

## 4. Reframing, Captions & Audio Specification

- **Black-bar detection**: `detectSafeBlackBarCrop` probes `cropdetect` and applies crop only when safe bounds are verified, reporting `cropDetectAppliedCount` in `qa_report.json`.
- **Focus & Keyframes**: `buildFocusPanExpression` uses deterministic mathematical expressions (`x`, `xRange`, or `keyframes[]`) with clamped horizontal velocity (`≤ 0.35` normalized width/sec) resetting cleanly on shot cuts — **zero pixel-level optical flow or face tracking**.
- **Framing Modes**:
  - `smart_pan`: 9:16 guided horizontal pan; automatically upgrades to `cinematic_hybrid` when `focus.type` is `two_subjects` or `wide` to avoid cutting faces.
  - `full_vertical`: 9:16 full-bleed crop with focus pan.
  - `cinematic_hybrid`: ~64% vertical occupancy over blurred background with crisp center framing.
  - `letterbox_blur` / `letterbox_black`: Full 16:9 width preservation over blurred or pure black canvas.
- **Subtitles**: UTF-8 ASS renderer (`buildAssSubtitleDocument`) preserving Spanish accents/ñ (`áéíóúñ¡¿`), stripping SDH/HTML tags via `cleanDialogueSubtitleText`, enforcing TikTok/Reels/Shorts safe margins, and limiting blocks to `maxWordsPerBlock` / `maxLines`.
- **Narration Fit & Loudness**: Adaptive voice tempo clamped strictly to `[0.95, 1.12]`; larger mismatches are reported as `NARRATION_OVERFLOW_REQUIRES_EXTERNAL_REPAIR` instead of distorting speech. Final part assembly uses two-pass EBU R128 `loudnorm` (`-14 LUFS`, `-1.0 dBTP`).

---

## 5. Security Controls

- All FFmpeg/FFprobe calls use `execFile` with argument arrays (zero shell interpolation).
- Individual Reference Pack file downloads use `resolveSafeRefPackArtifactPath` (`path.resolve` + trailing `path.sep` containment check) rejecting `..`, absolute paths, and traversal encodings.
- Untrusted JSON scripts are validated strictly for types, bounds, unknown properties, and ID references before rendering.

---

## 6. Honest Capability & Limitation Audit

| Capability | Status | Honest Technical Scope / Limitation |
|---|---|---|
| Visual Reference Pack V3 (contact sheets, aligned SRT, manifest, split volumes) | **Implemented** | Uses deterministic FFmpeg `scdet` + uniform sampling; no ML scene/face tagging. |
| Reference ID verification (`frame_verified`) | **Implemented** | Verifies IDs exist in generated `manifest.json`/`scene_index.json`; does not semantically inspect image pixels. |
| `storyBeats` narrative coverage (`premise`, `climax`, `resolution`) | **Declared-only** | Tagged `external_ai_declared_only`. Checks structural presence & segment linkage; cannot semantically verify plot accuracy. |
| `focus` coordinates & `keyframes` | **Implemented** | Uses explicit coordinates supplied by user/external AI. Text-only `focus.target` without coordinates falls back to center (`0.5`) and emits a low-confidence warning. |
| `srt_only_limited` mode | **Implemented** | Explicitly marks shots `unverified` and warns that visual continuity was not checked via frames. |
| Technical Post-Render QC (resolution, codecs, size, EBU R128 LUFS/TP, `blackdetect`, `freezedetect`, `silencedetect`) | **Implemented** | Measured directly on rendered MP4 files via `ffprobe` + FFmpeg filters (`loudnorm`, `blackdetect`, `freezedetect`, `silencedetect`). |
| Single-part re-render & Repair Prompt | **Implemented** | Re-renders requested `partNumber` while preserving untouched MP4s and QC records. |

---

## 7. Measured Verification Metrics (`tests/cineStudioV3.test.ts` + Full CineStudio Suite)

Measured on real FFmpeg 4.4.2 / FFprobe 4.4.2 execution (`npx vitest run tests/cineStudioV3.test.ts tests/cineStudioV2.test.ts tests/studioChatPrompt.test.ts tests/studioLocalEditing.test.ts tests/studioWorkspace.test.tsx` — **40/40 passed**, **10/10** in `cineStudioV3.test.ts`; `compile_applet` + `lint_applet` succeeded):

- **Reference Pack V3 Benchmark (180s synthetic video, `balanced` profile, `refineStepSec=0.5`, sequential batched extraction)**:
  - `frames=67` (exceeds old 48-frame artificial cap), `sheets=5`, `zip=350.3 KB`, `coverage=100%`, `maxGap=3s`, `mode=sequential_batch`, `elapsed=3436ms`.
  - Verified `frame_index.json` (grid `row`/`col`/`x`/`y`/`width`/`height`, `isBlack`, `isDuplicate`, `isCreditCandidate`, `lumaMean`), `coverage_report.json` (SRT SHA-256 hash, gaps > 5s warnings, credit-candidate flagging without deleting dark scenes), canonical `JSON_V3_SCHEMA.json` (> 10 KB, no 96-byte stub), non-self-referential ZIP `manifest.json` (no misleading `totalSizeBytes: 0` inside ZIP; exact compressed size in sidecar `manifest.json`), and post-pack `JSZip.loadAsync` integrity verification.
  - Verified severe video-vs-SRT duration mismatch blocking (e.g., 4.8 s video vs 23:47 SRT).
- **3-Part Independent E2E Render (`720x1280`, `light` profile, CRF 24, two-pass EBU R128 `-14 LUFS`)**:
  - **Part 1 (`part-1.mp4`)**: `720x1280`, `h264/aac`, `6.96s`, `0.24 MB`, `-14.03 LUFS`, `-12.92 dBTP`
  - **Part 2 (`part-2.mp4`)**: `720x1280`, `h264/aac`, `7.06s`, `0.24 MB`, `-14.00 LUFS`, `-12.82 dBTP`
  - **Part 3 (`part-3.mp4`)**: `720x1280`, `h264/aac`, `6.74s`, `0.21 MB`, `-14.02 LUFS`, `-13.05 dBTP`
- **ZIP Export & Single-Part Re-Render**: Verified `buildCineStudioProjectZip` includes all 3 MP4s plus `qa_report.json`, `tiktok_seo.json`, and `optimized_script_v3.json`, and verified re-rendering Part 2 leaves Parts 1 & 3 untouched.
- **4-Step Guided UX**: Streamlined into `1. Preparar película` → `2. Preparar guion` → `3. Importar guion` → `4. Generar y descargar`, with advanced Reference Pack controls (profile `compact`/`balanced`/`detailed`, budget, range, refinement step `0.5–1.0 s`) collapsed inside `<details>`.

---

## 8. Definitive Engine Architecture, Worker Separation & Dockploy / VPS Operations

### Root Cause Resolved (Local Materialization + Single-Pass FFmpeg + Fail-Closed Gate)
1. **Single-Copy Local Media Materialization (`server/services/cineStudioMediaCacheService.ts`)**:
   - Remote HTTP(S)/HLS streams are downloaded **once** directly to disk (`.tmp` -> atomic `rename`) with singleflight deduplication, SSRF checks, free-disk/max-byte guards, idle/total timeouts, and URL credential redaction.
   - Downstream frame extraction and 3-part rendering read exclusively from local disk (never remote HTTP `-ss` seeking).
   - **Separated Caches**: `media/` stores materialized movies; `frames/` stores extracted visual frame sets keyed by asset hash + profile + step + range + algorithm version — completely independent of SRT edits/offsets.
2. **Single-Pass Resumable Local Extraction (`server/services/cineStudioReferencePackService.ts`)**:
   - Processes local media in 15-minute resumable chunks (`refpack_checkpoint.json`), scaling down early (`scale=320:-2:flags=fast_bilinear`), combining regular sampling (`~3s`) + conventional shot-cut detection (`gt(scene,0.38)`), capturing real fractional/VFR timestamps via `showinfo`, and piping `16x9` raw grayscale telemetry in the same pass (`split=2`) — eliminating thousands of per-frame FFmpeg spawns.
3. **Fail-Closed Quality Gate (`server/services/cineStudioQualityGate.ts`)**:
   - Verifies real on-disk coverage (`>= 95%` default), max unexcused gap, all 4 narrative quarters (`start`, `development`, `climax`, `ending`), JPEG SOI/EOI + FFprobe dimensions, ZIP load integrity (`JSZip.loadAsync`), canonical `JSON_V3_SCHEMA.json`, and real-metadata `example_v3.json`.
   - Incomplete/defective packs return `status: "incomplete" | "failed"`, block `GET /reference-pack` with HTTP `409`, and expose an explicitly labeled `DIAGNOSTIC_INCOMPLETE.zip` only on opt-in.

### Dedicated Private Worker Architecture (4 vCPU / 8 GiB RAM VPS)
Use `docker-compose.cinestudio-worker.yml` to isolate heavy FFmpeg jobs from RiffanTV web traffic without any paid external services:

| Service | Role | Port | CPU / RAM Limits | Concurrency & Priority |
|---|---|---|---|---|
| `riffantv-web` | RiffanTV UI + IPTV/VOD + CineStudio API | `3000` | `2.0 vCPU` / `3.5 GiB` | `CINESTUDIO_WORKER_MODE=external` |
| `cinestudio-worker` | Private FFmpeg extraction + queue worker | None (private) | `2.0 vCPU` / `3.0 GiB` | `CINESTUDIO_ROLE=worker`, `CINE_MAX_CONCURRENT_JOBS=1`, `CINE_FFMPEG_THREADS=2`, `nice -n 10` |

Shared persistent volume: `/app/data` (holds `cinestudio-cache/`, `cinestudio-queue/`, and `cinestudio-projects/`).

### Key Environment Variables (`.env.example`)
- `CINESTUDIO_ROLE=web|worker`
- `CINESTUDIO_WORKER_MODE=inline|external`
- `CINE_CACHE_DIR=/app/data/cinestudio-cache`
- `CINE_CACHE_TTL_HOURS=72`, `CINE_CACHE_MAX_GB=12`, `CINE_MIN_FREE_DISK_MB=1024`, `CINE_MEDIA_MAX_GB=8`
- `CINE_MAX_CONCURRENT_JOBS=1`, `CINE_MAX_CONCURRENT_RENDERS=1`, `CINE_FFMPEG_THREADS=2`
- `CINE_WORKER_NICE=10`, `CINE_WORKER_POLL_MS=2000`, `CINE_JOB_LEASE_MS=90000`

### Versioned Deploy on VPS / Dockploy
```bash
# 1. Backup data directory & tag rollback image
tar -czf /tmp/riffantv-data-backup-$(date +%Y%m%d%H%M).tar.gz /path/to/app/data/cinestudio-projects
docker tag riffantv:latest riffantv:rollback-$(date +%Y%m%d%H%M) 2>/dev/null || true

# 2. Build image & verify FFmpeg + canonical JSON V3 schema inside container
docker build -t riffantv:cinestudio-v3 .
docker run --rm riffantv:cinestudio-v3 sh -c "test -s /app/schema/cinestudio-v3.schema.json && ffmpeg -version | head -n 1"

# 3. Deploy web + private worker stack (or point Dockploy Compose to docker-compose.cinestudio-worker.yml)
docker compose -f docker-compose.cinestudio-worker.yml up -d --build --remove-orphans

# 4. Verify web health, canonical schema & worker heartbeat
curl -fsS http://127.0.0.1:3000/api/health
curl -fsS http://127.0.0.1:3000/api/cinestudio/schema-v3.json | wc -c
docker compose -f docker-compose.cinestudio-worker.yml exec -T cinestudio-worker cat /app/data/cinestudio-queue/worker_heartbeat.json
```

### Fast Rollback
```bash
# Restore previous image tag and restart stack
docker tag riffantv:rollback-<TIMESTAMP> riffantv:latest
docker compose -f docker-compose.cinestudio-worker.yml up -d --force-recreate
# Verify health
curl -fsS http://127.0.0.1:3000/api/health
```


