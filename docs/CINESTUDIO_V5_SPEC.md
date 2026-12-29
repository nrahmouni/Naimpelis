# CineStudio V5 — Especificación técnica por módulo

> Fuente de verdad: código real en `server/services/cineStudioV4/`, `server/routes/cineStudioV4Routes.ts`, `server/services/cineStudioV4/queue.ts`, `src/components/cinestudio/` y `shared/cineStudioViralStudio.ts`.
> Motor implementado: **V4 (Ruta A: Node 22 + FFmpeg + Python/OpenCV)**. Quedan fuera de este spec los legacy V3 (`cineStudioEngine.ts`, `cineStudioProjectService.ts`, `useCineStudioStore`): no se apilan parches sobre ellos.
> Estado verificado (29/12/2026): 12 jobs V4 persistidos, **0 MP4 generados**; todos los fallidos mueren en `prepareSource` (2–9 % de progreso).

---

## A. Contrato HTTP — `GET/POST /api/cinestudio/v4` (cineStudioV4Routes.ts)

Base: `/api/cinestudio/v4`. Autenticación: `requireLocalAuth` + email en `OWNER_EXCLUSIVE_EMAILS`; `CINESTUDIO_V4_ENABLED` debe estar activo (config por defecto `enabled: true` cuando la variable no está definida).

| Endpoint | Método | Cuerpo / query | Respuesta OK | Notas |
|---|---|---|---|---|
| `/config` | GET | — | `{ enabled: boolean }` | 403 si no es owner o V4 desactivado. |
| `/projects` | GET | — | `{ projects: Project[] }` | Listado del owner, `present(job)`, máx. 30. |
| `/projects` | POST | `Input` (ver §Payload) + `id` | `present(Job)` 201 nuevo / 200 existente | Idempotente por `id`; 409 si el id pertenece a otro owner; 400 si `create` falla. |
| `/projects/:id/status` o `/results` | GET | — | `present(Job)` | 404 si no existe o no es del owner. |
| `/projects/:id/script` | GET | `?download=1` | `text/markdown` (`script.md`) | 404 si falta artefacto. |
| `/projects/:id/script.json` | GET | `?download=1` | `application/json` (`script.json`) | |
| `/projects/:id/matches` | GET | `?download=1` | `application/json` (`matches.json`, schema v4.1 / 4.0) | |
| `/projects/:id/generate` | POST | `{}` | `present(Job)` | Encola solo si `status` ∉ {running, queued}. |
| `/projects/:id/cancel` | POST | `{}` | `present(Job)` | Pone `status: 'cancelled'`. |
| `/projects/:id/items/:itemId/regenerate` | POST | `Overrides` (`voiceId`, `hook` ≤80, `framing`, `musicMood`) | `present(Job)` | Setea `job.only = itemId` y `job.override`; 404 si el ítem no existe; 400 si `overrides` falla. |
| `/projects/:id/items/:itemId/metrics` | POST | `Metrics` (`views`, `likes`, `shares`, `completionPct 0-100`) | 200 | Requiere `entry.file`; archiva el job. |
| `/projects/:id/items/:itemId/:asset` | GET | `asset ∈ {video, cover, quality}`, `?download=1`, `Range` | video `.mp4`, cover `.png`, `quality` → `{ report, error, score }`; 206 con Range | 404 si no `report.ok` o `file` no es UUID válido. |
| `/projects/:id/zip` | GET | — | `application/zip` (`CineStudio-<id>.zip`) | mp4+png por ítem verificado + script.md/json, matches.json, copy.txt. Compresión STORE. |

**Respuesta `present(Job)`**: `{ id, title, status, progress, message, provider, llmProvider, items[{id, title, copy, error, metrics, score, hook, framing, musicMood, previousVersion, durationMs, videoUrl, coverUrl, quality:{lufs, truePeakDb, avDriftMs, width, height}}], zipUrl, scriptUrl, matchesUrl }`. `verified = file && report.ok`.

---

## B. Especificación por módulo

Cada módulo: responsabilidad, contrato entrada/salida, invariantes, errores esperados, criterios de aceptación medibles.

### B.1. source — `source.ts`, `sourcePriority.ts`, `selectiveFetch.ts`, `sourceAnalyzer.py`

| Campo | Especificación |
|---|---|
| Responsabilidad | Resolver y verificar la fuente de película/serie; descarga selectiva por ventanas SRT (`timeMap`) en vez de descargar el fichero entero. |
| Entrada | `Input` (título, año, tmdbId, imdbId, season/episode, `timedSubtitlesText`, `preferLang`, `owner`). |
| Salida | `SourceManifest { path, fingerprint, durationMs, provider, language, audioIndex?, selective?, originalDurationMs?, timeMap?: [{origStartMs, origEndMs, localStartMs}] }`. |
| Proveedores conocidos | `sourcePriority.providers = ['BingeTrix','Movidy','GnulaHD','SeriesMetro','Belix']`; `providerLabel()` devuelve 'BingeTrix'|'Movidy'|'GnulaHD'|'SeriesMetro'|'Shark Pro'|'24TV'|'Belix'|'Fuente'. `priority()`: BingeTrix 0, Movidy 1, GnulaHD 2, SeriesMetro 3, Belix 4, VOD interno 5, fallback 9. |
| Plan B real | Candidatos internos `/api/providers/vod/...?raw=1` (ej. `shark-pro/543765.mkv`: 10528 s, 39,9 GB, 30,4 Mbps; `-ss 1800` resuelve en ~14 s) y HLS (`/api/hls-proxy/stream.m3u8`). Probe de 2 s con ffmpeg **antes** de comprometer la descarga. Rechazar por `allowance` vs tamaño total antes de descargar 4K de 40 GB. |
| Invariantes | `providers[priority(c)]` nunca resuelve a `undefined` (usar `providerLabel(c)`); motivo real de fallo por candidato (4XX, timeout, sin audio del idioma, excedido tamaño); fallback al siguiente candidato sin quemar la ventana completa. |
| Errores esperados | `Sin fuente verificada (ES/EN)`, `Movidy descarga/conexión fallida`, `Cinema copia incompleta`, upstream HTTP 424/404 en HLS, `No hay una fuente verificable para este título y audio`. |
| Aceptación | Al menos un candidato devuelve `durationMs > 0` y `ffprobe` lee 2 s sin error; `source.fingerprint` estable entre reintentos. |

### B.2. memory — `memory.ts`

| Campo | Especificación |
|---|---|
| Responsabilidad | Análisis de la fuente: diálogos/cues (SRT o Whisper), cortes de escena (Python CV o ffmpeg), frames clave. Produce `MovieMemory { scenes: Scene[], cues: Cue[] }`. |
| Entrada | `SourceManifest`, `Input` (con `timedSubtitlesText` remapeado al timeline local si `selective && timeMap`), `cache` dir, `signal`. |
| Salida | `MovieMemory`; `Scene { id, startMs, endMs, text, framePath? }`; `Cue { startMs, endMs, text, words?: Cue[] }`. |
| Invariantes | Detección de planos a `fps` ≥ 8 (maestro exige; hoy 4) y ≥ 1 frame por escena para visión (hoy 24 frames/película). `cues` ordenados y no solapados. |
| Errores esperados | Fallo de `sourceAnalyzer.py` (no hay `faster_whisper` ni `scenedetect` en el contenedor; solo `cv2`+`numpy`), análisis de 24 frames insuficiente, cues vacíos. |
| Aceptación | `memory.scenes.length ≥ 1`, `memory.cues` cubre el audio, timestamps en ms y coherentes con `source.durationMs`. |

### B.3. director — `director.ts`

| Campo | Especificación |
|---|---|
| Responsabilidad | LLM con grounding: verificación de hechos (`chronicle`), guion por beat (`recap` vía `timeline`), selección de clips virales (`chooseClips`), puntuación (`score`) y auditoría visual (`review` con NVIDIA Vision o `localVisualQa`). |
| Entrada | `director(input, signal, { plotContext, onProvider })` → `Ask`; `chronicle(memory, ask, cached)` → `Fact[]`; `chooseClips(ask, facts, scenes)` → picks `{ id, title, hook, copy }`. |
| Salida | `Fact[]` ordenados por `startMs` de escena; guion con `beats[{ ids, narration }]`, `hook`, `copy`, `summary`; clips con `score`. |
| Invariantes | `highlights()` devuelve 3–5 hechos por ventana (no 1); `chooseClips` sin ejemplo numérico de `scores` en el prompt (los LLM copian plantillas); 3 ejemplos few-shot de gancho por género; auditoría `grounded` exige que la primera frase contenga conflicto/consecuencia; rechazo de aperturas genéricas por lista de regex compartida. |
| Errores esperados | LLM sin respuesta (AMD/Gemini cuota/config), `No quedan clips independientes con diálogo y puntuación suficiente`, revisión visual rechazada (`nvidia.ok === false` o motivo de rechazo). |
| Aceptación | `facts` verificados con IA; `matches.json` auditable antes del render (version `v4.1`/`schemaVersion 4.0`); `job.hasScript` y `job.hasMatches` persistidos. |

### B.4. timeline — `timeline.ts`

| Campo | Especificación |
|---|---|
| Responsabilidad | Montaje audio-first: `regions(facts, partCount)` divide hechos en partes; `dialogue(memory, scene, clipDurationMs, 5000, sourceDurationMs)` genera un `Segment` de diálogo; `recap(...)` produce segmentos + guion por parte. |
| Entrada | `facts`, `memory.scenes`, `partCount`, `clipDurationSec`, `source.durationMs`, `previous` (resumen de la parte anterior, últimos 420 chars). |
| Salida | `Segment[]` con `shots: Shot[] [{startMs, durationMs}]`, `voice?: Voice`, `cues: Cue[]`; para recaps `{ segments, script { title, copy, hook, beats } }`. |
| Invariantes | Audio-first: `guion → TTS → duración real (ffprobe) → matches.json → corte exacto`; nada de palabras por minuto estimadas; beat = 1 hecho, 8–16 palabras, 2–4 s; 1 idea por bloque; nunca cortar a mitad de palabra ni sobre plano negro. |
| Errores esperados | Contradicción de duración: `recap` acepta `min+8000` pero el pipeline rechaza `> min+2000` (pipeline.ts:381-383); clips 40–90 s con tolerancia ±5 s y penalización débil de frase sin cerrar; `beat.visual` guardado e ignorado en el montaje. |
| Aceptación | `|videoMs − audioMs| ≤ 120 ms`; plano ≥ 0.8 s; 0 planos negros/congelados > 3.5 s en el tramo candidato. |

### B.5. voice — `voice.ts`, `neuralEdgeTts.ts`, `cineStudioFreeTts.ts`

| Campo | Especificación |
|---|---|
| Responsabilidad | TTS por beat con emoción/pausa y timings reales; `synthesize(text, voiceId, dir, signal) → Voice { path, durationMs, cues }`. |
| Entrada | Texto (8–16 palabras por frase), `voiceId` (regex `^[A-Za-z0-9_-]{1,90}$`), `dir`, `signal`. |
| Salida | WAV a 48 kHz mono (`ffmpeg -i mp3 -ar 48000 -ac 1 -c:a pcm_s16le`); `durationMs` medido con `inspect`; `cues` con `WordBoundary` del proveedor o fallback proporcional por sílabas con `timingEstimated`. |
| Invariantes | `emotionToProsody(purpose)`: hook/urgency +12–15 %, tension +10 %, payoff +2 %, sadness −6 %; pitch ±3–5 Hz. Hoy `rateStr: '+0%'` (plano, sin emoción) — defecto a corregir en V5. Pausa 180–250 ms al final de cada beat; 600–900 ms antes de micro-diálogo original. Narración −14 LUFS. |
| Errores esperados | Edge TTS falla → fallback `synthesizeFreeFallbackTts`; si falla también → error propagado; `Locución vacía` si `durationMs ≤ 0`; ≤ 42 chars → un único cue (subtítulos desfasados). |
| Aceptación | `durationMs > 0` y coincide con `ffprobe`; cues ordenados sin solapamientos; volumen narración −14 LUFS, BGM −26 a −28 LUFS con ducking ×0.45 durante la voz. |

### B.6. render — `render.ts`, `renderProcess.ts`

| Campo | Especificación |
|---|---|
| Responsabilidad | Ensamblado final: crop, transiciones, mezcla (voz + música + SFX), subtítulos `.ass`, salida MP4 y `QualityReport`. `render(input: RenderInput) → Promise<QualityReport>`. |
| Entrada | `RenderInput { framing?, musicPath?, source: SourceManifest, segments: Segment[], hook, minMs, output, signal }`. |
| Salida | `QualityReport { ok, durationMs, errors[], lufs?, truePeakDb?, avDriftMs?, width?, height? }`; ficheros `output.mp4` y `output.png` (cover). Escribe `titles.ass` en el dir de trabajo. |
| Invariantes | `minMs = (part ? partDurationSec : clipDurationSec) × 1000`; acepta solo `report.durationMs ≥ minMs && ≤ minMs + 2000` (pipeline.ts:381); `!report.ok` → fallo. Música: `assets/music/*.mp3` (28,03 s) con `-stream_loop -1` — bucle audible cada 28 s, defecto. Encuadre: `framing === 'smart'` activa crop inteligente; `safeZoom` solo recorta 0,86 del frame (defecto: no es vertical real). |
| Errores esperados | `El MP4 no respeta la duración seleccionada`; `Control técnico: <errores de qa>`; fuente caída (424/404) propagada desde `prepareSource`. |
| Aceptación | MP4 1080×1920, 30 fps, h264 yuv420p, AAC 48 kHz, `+faststart`; `|videoMs − audioMs| ≤ 120 ms`; `drift ≤ 50 ms` vs `matches.json`; LUFS −16..−12, true_peak ≤ −1 dBTP; sin silencios muertos > 1,5 s. |

### B.7. renderCaptions — `renderCaptions.ts`

| Campo | Especificación |
|---|---|
| Responsabilidad | Genera el `.ass` único (PlayRes 1080×1920) con karaoke, zona segura y hook animado. `captions(hook, cues, cursor) → .ass`. |
| Entrada | `hook` (texto), `cues` (con timings reales o estimados), `cursor` de tiempo. |
| Salida | Fichero `titles.ass` consumido por `render.ts`. |
| Invariantes | Fuente geométrica sans-serif, 44–72 px, ≤ 2 líneas, ≤ 28 chars/bloque, bloques de 2–4 palabras; zona segura `y ∈ [0.58, 0.80]` del alto (base `y=1490`, `MarginV ≈ 250`, `Alignment 2`) — nunca bajo la UI de TikTok (~últimos 380 px); karaoke palabra activa resaltada; hook `\t(\fscx100\fscy100\fscx112\fscy112)` en 0–0,25 s, permanencia 2,5–3 s. Hoy `MarginV:1210` y `floor(1140/len)` → ~27 px con 42 chars: texto diminuto/bajo UI — defecto. |
| Errores esperados | Cues ≤ 42 chars → un único cue ilegible; solapamiento de bloques; texto bajo la UI de TikTok. |
| Aceptación | Todo subtítulo `0 ≤ start < end ≤ audioMs`, sin solaparse, ≤ 2 líneas, ≥ 44 px, caja en `y ∈ [58 %, 80 %]`. |

### B.8. renderFraming — `renderFraming.ts`

| Campo | Especificación |
|---|---|
| Responsabilidad | Detección de sujeto y elección de layout por plano: `TRACK` (cara dominante), `SPLIT` (dos hablantes apilados, subtítulos en la costura), `GENERAL` (fondo difuminado + plano 16:9 centrado al 100 %). |
| Entrada | Frame del plano, info de sujeto/caras. |
| Salida | Layout y parámetros de crop/zoom para `render.ts`. |
| Invariantes | Si `ratio ≥ 1.2` y sujeto con consenso → crop 9:16 centrado en sujeto (`ancho = ih × 9/16`); si no → GENERAL con fondo difuminado. Micro-zoom 1,0 → 1,06 por plano; fundido 60–90 ms entre planos del mismo beat; 0 cuts < 0,8 s. Corte duro entre beats; flash/whip solo en `turn`/`payoff` (opcional). Hoy: 16:9 como franja sobre fondo difuminado, `safeZoom` 0,86 — aspecto "vídeo robado". |
| Errores esperados | Plano demasiado ancho sin sujeto → GENERAL forzado; subject detection falla. |
| Aceptación | Encuadre vertical real 9:16; ningún plano < 0,8 s; transición ≤ 90 ms entre planos de un mismo beat. |

### B.9. qa — `qa.ts`

| Campo | Especificación |
|---|---|
| Responsabilidad | `run_qa_gate` + `validate_deliverable`: `validate(file, minMs, signal) → QualityReport`. |
| Entrada | Fichero MP4, `minMs`, `signal`. |
| Salida | `QualityReport` con errores: `too_short`, `av_drift`, `format`, `fps`, `faststart`, `black`, `freeze`, `loudness`, `peak`; `ok = errores.length === 0`. |
| Invariantes | `inspect(file)`: video 1080×1920, h264, yuv420p; audio aac 48000; `avg_frame_rate` y `r_frame_rate` = `30/1`; `nb_frames ≈ ms × 0,03`; `|ms − audioMs| ≤ 120` y `|v.start − a.start| ≤ 0,05`; `moov` antes de `mdat` en los primeros 128 KB (faststart). `blackdetect=d=0.25:pix_th=0.05` y `freezedetect=n=-55dB:d=3.5` sobre `crop=900:300:90:714` (solo centro — defecto: no cubre negros fuera del centro). `loudnorm=I=-14:TP=-1.8:LRA=11`: `|input_i + 14| ≤ 1,5` y `input_tp ≤ −1`. |
| Errores esperados | Cualquier error de la lista invalida el MP4; `missing_stream` si falta vídeo o audio. |
| Aceptación | 0 errores en `validate`; `ok: true`; métricas `lufs`, `truePeakDb`, `avDriftMs`, `width`, `height`, `durationMs` rellenadas. |

### B.10. pipeline — `pipeline.ts`, `queue.ts`

| Campo | Especificación |
|---|---|
| Responsabilidad | Orquestación de fin a fin por job: `produce(job, input, folder, cache, signal, save, deps)`. Subtítulos → fuente → análisis → director → timeline (partes/clips) → render (máx. 3 intentos) → review visual → persistir artefactos (`script.md`, `script.json`, `matches.json`) → completar/incompleto. |
| Entrada | `Job`, `Input`, carpetas `folder`/`cache`, `AbortSignal`, `save()` persistencia, `deps` inyectables (tests). |
| Salida | `Job` mutado: `status ∈ {idle, queued, running, failed, incomplete, completed, cancelled}`, `progress 0-100`, `message`, `items[]` con `file`, `report`, `error`, `shots`, `story`; `job.provider`, `job.fingerprint`, `job.llmProvider`. |
| Invariantes | Reanudable por job: `script.md`, `script.json`, `matches.json`, `audio/*.wav`, `subtitles.ass`; si `job.fingerprint` cambia y ya hay archivos → `La edición cambió. Crea un proyecto nuevo...`; 3 intentos por ítem; si falla → `item.error` y `status: 'incomplete'`; si todos `file && !error` → `completed`. Métricas de TikTok definidas pero muertas (pipeline las borra) — defecto. |
| Errores esperados | `No quedan clips independientes...`, `tras dos ajustes`, `AMD|Gemini|Configura|cuota|voz no`, `La edición cambió...`; intento 3 se guarda el error y se rompe el bucle. |
| Aceptación | Job `completed` solo si todos los ítems pasan QA (`report.ok`) y render; artefactos de auditoría presentes; `queue.ts` (`createJob`, `enqueue`, `cancel`, `read`, `persist`, `folder`, `list`, `isV4Enabled`, `startWorker`) funcional. |

### B.11. UI — `CineStudioProWorldView.tsx`, `useCineStudioV4.ts`

| Campo | Especificación |
|---|---|
| Responsabilidad | Panel de usuario: selección de película, idioma, voz, encuadre, música, presets, y envío a V4. |
| Contrato API (useCineStudioV4.ts) | Base `/api/cinestudio/v4`; `run(input)` → POST `/projects` con `id = crypto.randomUUID()` + POST `/projects/:id/generate`; `select(id)` → GET `/projects/:id/status`; `update(path, body)` → POST `/projects/:id/<path>`; polling `/projects/:id/status` (1200 ms inicial, 2800 ms visible / 10000 ms oculto / 7500 ms offline). |
| Payload real enviado (CineStudioProWorldView.tsx:1389-1413) | `sourceRef`, `sourceIndex`, `title`, `origTitle`, `year`, `tmdbId`, `catalogId`, `imdbId`, `mediaType`, `season`, `episode`, `preferLang` (`es|lat|en|vose` desde EN/LAT/vose), `voiceId`, `timedSubtitlesText` (SRT), `framing` (`smart` si `smartCrop`, else `cinema`), `musicMood` (`auto` si recap, else `none`), `srtOffsetMs`, `srtDriftRatio`, `spoilerFree`, `partCount`, `partDurationSec`, `clipCount`, `clipDurationSec`. **No llegan** al payload: `resolution`, `subtitlePreset`, `reframeMode`, `sfxEnabled`, `hookSoundId` (maestro §1.4). |
| Flujo V3 vs V4 | `studioV4.enabled` decide; si no, cae al flujo manual/V3 con store propio (`useCineStudioStore`) — dos motores con resultados distintos. |
| Errores esperados | 401/403 de auth; 400 payload inválido; 409 id ocupado; `srtStatus === 'loading'` deshabilita el botón; servidor sin V4 → se mantiene V3 silenciosamente. |
| Aceptación | Botón "Generar contenido con IA" dispara `run()` con payload completo; progreso y estado reflejan `present(Job)`; descarga ZIP y script/matches disponibles al completar. |

---

## C. Campos del payload real (`job.create` / `types.Input`)

| Campo | Tipo | Reglas | Default |
|---|---|---|---|
| `id` | uuid | obligatorio | — |
| `sourceRef?` | uuid | opcional | — |
| `sourceIndex?` | number | 0–63 | — |
| `title` | string | 1–240 chars, trim | — |
| `origTitle?` | string | máx. 240 | — |
| `year?` | number | int 1880–2200 (coerce) | — |
| `tmdbId?` | number | int positivo | — |
| `catalogId?` | string | máx. 240 | — |
| `imdbId?` | string | `/^tt\d{6,10}$/` | — |
| `mediaType` | `'movie' \| 'tv'` | obligatorio | — |
| `season?`, `episode?` | number | int positivo | — |
| `preferLang` | `'es' \| 'lat' \| 'en' \| 'vose'` | obligatorio | — |
| `voiceId` | string | `/^[A-Za-z0-9_-]{1,90}$/` | — |
| `framing` | `'cinema' \| 'smart'` | — | `'cinema'` |
| `musicMood` | `'auto' \| 'dark_thriller' \| 'emotional_drama' \| 'epic_tension' \| 'none'` | — | `'auto'` |
| `timedSubtitlesText?` | string | máx. 1 050 000 chars | — |
| `srtOffsetMs?` | number | −3 600 000 .. 3 600 000 | — |
| `srtDriftRatio?` | number | 0.8 .. 1.2 | — |
| `spoilerFree?` | boolean | — | — |
| `partCount` | number | int 0–5 | — |
| `partDurationSec` | number | int 55–90 | — |
| `clipCount` | number | int 0–5 | — |
| `clipDurationSec` | number | int 40–90 | — |
| Refine | | `clipCount + partCount > 0 && (mediaType === 'movie' || (season && episode))` | |

**Overrides** (`/regenerate`): `voiceId`, `hook` (trim 1–80), `framing`, `musicMood`.

**Job statuses**: `idle \| queued \| running \| failed \| incomplete \| completed \| cancelled`.

**Item**: `{ id, title, copy, hook?, file?, error?, report?: QualityReport, shots?: Shot[], story?, voiceId?, framing?, musicMood?, summary?, metrics?, score? }`.

**LlmProvider**: `'amd' \| 'gemini' \| 'free'` (proveedores disponibles en contenedor: AMD TokenLab, NVIDIA NIM, Groq; no GEMINI_API_KEY definido).

---

## D. Huecos conocidos entre el spec maestro (§3) y el código actual

| # | Maestro §3 exige | Código actual | Impacto |
|---|---|---|---|
| 1 | Clip viral 15–35 s (aceptable 12–45 s) | `clipDurationSec` 40–90 s; presets muestran `≥40s` | Los clips no encajan en el formato viral corto. |
| 2 | Encuadre vertical real 9:16 con sujeto | 16:9 en franja + `safeZoom` 0,86 | Aspecto de "vídeo robado", no de Short. |
| 3 | Voz con emoción/pitch (`emotionToProsody`) | `rateStr: '+0%'` sin pitch | Locución robótica en hook y clímax. |
| 4 | Subtítulos ≥ 44 px, `y ∈ [58 %, 80 %]`, 2–4 palabras | `MarginV:1210`, ~27 px, cues de 42 chars | Texto diminuto, bajo la UI de TikTok, desfasado. |
| 5 | Música ≥ 120 s o crossfade; no bucle seco 28 s | `assets/music/*.mp3` 28,03 s, `-stream_loop -1` | Bucle audible cada 28 s. |
| 6 | QA sobre frame completo | `blackdetect`/`freezedetect` solo `crop=900:300:90:714` | Negros/deformes fuera del centro pasan desapercibidos. |
| 7 | `providers[priority(c)]` sin `undefined` | `priority=9` → `undefined` en mensajes | Proveedor "undefined" en logs/UI. |
| 8 | Métricas de TikTok activas | Pipeline las borra (`job.ts:16-21`, `pipeline.ts:390`) | Sin aprendizaje de qué funciona. |
