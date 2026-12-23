# CineStudio Pro 3.0 — Technical Architecture & Honest Audit

## 1. Core Architectural Principle (Zero Internal Generative AI)

CineStudio Pro 3.0 is a **deterministic local media preparation, validation, reframing, captioning, loudness-normalization, and rendering engine**.

- **Zero internal LLMs, zero vision/embedding/semantic ML models, and zero automatic external AI API calls**.
- The **only** neural component kept is the pre-existing TTS synthesizer (`edge-tts-universal` via `server/services/neuralEdgeTts.ts`) used exclusively to voice the narrator text supplied in the user-imported JSON.
- All creative scripting, scene understanding, and focus coordinate choices are performed **manually by the user in their external AI** using the downloadable **Visual Reference Package V3** and **Master Prompt V3**.

---

## 2. End-to-End Manual Workflow

1. **Load Movie & Subtitles**: Load video source + `.srt` (uploaded or auto-extracted).
2. **SRT Offset / Drift Alignment**: Verify alignment at 5 checkpoints (`POST /api/cinestudio/srt-offset-preview`) and adjust `srtOffsetMs` / `srtDriftRatio` before generating the reference pack.
3. **Generate Visual Reference Package V3** (`POST /api/cinestudio/projects/:id/reference-pack`):
   - Extracts technical metadata via `ffprobe` (duration, resolution, FPS, timebase, codecs).
   - Detects shot cuts deterministically using FFmpeg `scdet` + uniform fallback coverage so **silent scenes with zero dialogue are never dropped**.
   - Builds **annotated contact sheets** (`contact_sheets/sheet_001.jpg`…) stamping each tile with `frameId`, exact `HH:MM:SS.mmm`, and `sceneId`.
   - Emits `PROMPT_MAESTRO.md`, `subtitles.srt`, `subtitles_aligned.srt`, `movie_metadata.json`, `manifest.json`, `scene_index.json`, `scenes.json`, `JSON_V3_SCHEMA.json`, and `example_v3.json`.
   - When payload exceeds `budgetMb`, splits chronologically into `reference_pack_v3_vol1.zip`, `vol2.zip`, … while preserving the ending.
   - Supports cancellation (`POST /api/cinestudio/projects/:id/reference-pack/cancel`) and safe individual file downloads (`GET /api/cinestudio/projects/:id/reference-pack/file?file=...`).
4. **External AI Authoring**: User attaches the Reference Pack ZIP (or individual contact sheets + aligned SRT + Master Prompt) to their external AI and obtains a **JSON V3** (`schemaVersion: "3.0"`).
5. **Import, Auto-Migration & Pre-Render Quality Gate**:
   - Imports **V1**, **V2**, and **V3** JSON via explicit deterministic migrators (`migrateV1ToV3`, `migrateV2ToV3`, `parseExternalRecapScriptJson`).
   - Validates against V3 rules (`validateCineStudioV3Script` + `buildProjectV3QaReport`) checking schema strictness, timestamp bounds, real `validFrameIds`/`validSceneIds` cross-checks, opening flashforward rule (≤ 3s allowed; mid-story chronology regression rejected), TikTok SEO limits (≤ 280 chars, no unverified "parte 2 ya está publicada" claims), and post-TTS narration overflow (`NARRATION_OVERFLOW_REQUIRES_EXTERNAL_REPAIR`).
   - Blocks render when objective `error` issues exist (with optional explicit override or 1-click **Repair Prompt** export via `GET /api/cinestudio/projects/:id/repair-prompt`).
6. **Framing Preview & Independent Part Rendering**:
   - 9:16 Safe Zone overlay (`Guías`) in preview for TikTok/Reels/Shorts + focus marker.
   - Default export profile: **720×1280 (9:16)**, H.264 (`libx264`, `yuv420p`, `SAR 1:1`, `+faststart`), CRF 24 (`light`, ~12–20 MB/min), AAC 128 kbps, two-pass EBU R128 `-14 LUFS` / `-1.0 dBTP` loudness normalization.
   - User-selected resolution always overrides JSON `export.resolution`.
   - Supports **1 to 6 parts**, single-part re-render (`POST /api/cinestudio/projects/:id/render` with `{ partNumber }`) leaving untouched parts and their QC intact, and silent-video `visuals[]` fallback (`anullsrc`).
7. **Post-Render Technical QC & Export ZIP**:
   - Runs real `ffprobe` + EBU R128 loudness measurement (`runTechnicalPartQc`) per rendered part.
   - Export ZIP bundles all rendered MP4 parts + `qa_report.json` + `optimized_script_v3.json` + `tiktok_seo.json`.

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

## 8. Container Resources, Concurrency & Dockploy / VPS Deploy & Rollback

### Sandbox Container Measurements (verified in session)
- CPU: **4 vCPU**
- RAM: **4.0 GiB** (`1.9 GiB` available, `0 B` swap, cgroup limit `4294967296`)
- Disk free: **755 GB**
- Runtime: **Node v22.24.0**, **FFmpeg 4.4.2 / FFprobe 4.4.2** (note: `Dockerfile` builds on Debian Bookworm FFmpeg, typically 5.1.x; keep filter flags compatible with both 4.4 and 5.1+)
- Default concurrency updated in `server/config/env.ts`: `CINE_MAX_CONCURRENT_RENDERS=1` (override explicitly via env on larger hosts).

### Versioned Deploy (Host / Dockploy)
```bash
# 1. Tag current commit & image before deploying
git tag -a cinestudio-v3-pre-$(date +%Y%m%d%H%M) -m "Pre-deploy backup"
docker tag riffantv:latest riffantv:rollback-$(date +%Y%m%d%H%M) 2>/dev/null || true

# 2. Pull & rebuild with explicit schema verification
git pull --ff-only
docker build -t riffantv:cinestudio-v3 .
docker run --rm riffantv:cinestudio-v3 sh -c "test -s /app/schema/cinestudio-v3.schema.json && ffmpeg -version | head -n 1"

# 3. Redeploy via Dockploy (UI/API) or docker compose with CINE_MAX_CONCURRENT_RENDERS=1
CINE_MAX_CONCURRENT_RENDERS=1 docker compose up -d --force-recreate
```

### Fast Rollback
```bash
# Restore previous image tag and recreate container
docker tag riffantv:rollback-<TIMESTAMP> riffantv:latest
docker compose up -d --force-recreate
# Verify health
curl -fsS http://127.0.0.1:3000/api/cinestudio/schema-v3.json | wc -c
```

