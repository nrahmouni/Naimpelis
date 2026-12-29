# PROMPT MAESTRO AMPLIADO — CINESTUDIO V5 (CONTENIDO VIRAL DE CALIDAD REAL PARA TIKTOK)

> Este documento es la ampliación íntegra de la petición de Naim:
> *"CineStudio realmente no genera contenido de calidad para TikTok, todo está mal ahí, hay que analizar toda la sección y rehacerla para que sí de verdad hagamos contenido de calidad y que el audio, las escenas y tal enganchen al público. Puedes buscar en internet cómo hacer recaps de pelis y vídeos virales y usar repos para ayudarte. AMPLÍA TODO ESTE PROMPT."*
>
> Es a la vez diagnóstico verificado del estado actual, especificación de producto y hoja de ruta ejecutable.

---

## 0. ORDEN DE LECTURA Y RESULTADO ESPERADO

1. Este documento se aplica al motor V4 (`server/services/cineStudioV4/`) y a su UI (`src/components/cinestudio/`).
2. No se apilan parches sobre `cineStudioEngine.ts` (274 KB) ni `cineStudioProjectService.ts` (325 KB): son V3 legacy.
3. Al terminar, cada MP4 debe superar el QA automático de la sección 9 y ser indistinguible en ritmo y acabado de un canal de recaps viral (estilo "Movie Recaps", "Mystery Recapped", "Recap Central").

---

## 1. DIAGNÓSTICO VERIFICADO (no son hipótesis: son datos de producción)

### 1.1. Estado real de producción (29/12/2026, contenedor `riffan-riffan-8hyrnl`)

- `CINESTUDIO_V4_ENABLED=1`, `CINESTUDIO_ROLE=web`, `CINESTUDIO_WORKER_MODE=inline`, `CINESTUDIO_V4_PYTHON=/usr/bin/python3`, `CINESTUDIO_V4_ANALYZER=/app/sourceAnalyzer.py`, `CINESTUDIO_V4_WHISPER_MODEL` **no definido**.
- Dentro del contenedor: Python 3.11 con `cv2` y `numpy`; **NO** hay `faster_whisper` ni `scenedetect`; ffmpeg/ffprobe 5.1.9.
- Whisper remoto (`cinestudio-whisper`, whisper.cpp `small`, `WHISPER_PROVIDER=http`) arriba, sin healthcheck.
- Proveedores de IA disponibles en el contenedor: `AMD_TOKENLAB_API_KEY`, `NVIDIA_NIM_API_KEY`, `GROQ_API_KEY` (no hay `GEMINI_API_KEY`).
- **12 proyectos V4 persistidos en `/app/data/cinestudio-queue/v4`: 0 vídeos generados.** 9 cancelados, 4 fallidos. Todos los fallidos murieron en `prepareSource` (2–9 % de progreso):
  - `Sin fuente verificada (ES). Movidy descarga fallida · Movidy conexión fallida`
  - `Sin fuente verificada (EN). Cinema copia incompleta`
  - `No hay una fuente verificable para este título y audio (ES).`
- Es decir: **el problema nº1 no es la narrativa, es que hoy no sale ni un MP4.** Cualquier mejora de calidad es invisible mientras esto siga así.

### 1.2. Reproducción en vivo de la causa raíz de la fuente

- `GET /api/extract/stream?title=The Godfather&year=1972&preferLang=ES&prefetch=1` devuelve `success:true` y un `streamUrl` HLS (`/api/hls-proxy/stream.m3u8?url=https%3A%2F%2Fsj2.ibra.lat...`).
- `curl` a ese `streamUrl` → **HTTP 424 "Upstream HTTP 404"**. La fuente HLS de Movidy está caída/expiró.
- Alternativa real sí disponible: `/api/providers/vod/shark-pro/543765.mkv?raw=1` → `ffprobe` da 10528 s, 39.9 GB, 30.4 Mbps; `-ss 1800` resuelve en ~14 s.
- Consecuencia de diseño: el motor dependía de una única ruta (HLS Movidy + descarga selectiva por SRT). Cuando esa ruta falla, no hay plan B.

### 1.3. Defectos de calidad del motor (evidencia en código)

| # | Defecto | Evidencia | Efecto en el MP4 |
|---|---|---|---|
| 1 | Encuadre no vertical: 16:9 como franja sobre fondo difuminado; `safeZoom` solo recorta 0.86 del frame | `render.ts:26,204-206`, `renderFraming.ts:153` | Aspecto de "vídeo robado", no de Short |
| 2 | Voz plana: `rateStr:'+0%'`, sin pitch/emoción aunque `emotionToProsody` existe | `voice.ts:22`, `neuralEdgeTts.ts:280-328` | Locución robótica y monótona en hook y clímax |
| 3 | Contradicción de duración: `recap` acepta `min+8000` y el pipeline rechaza `>min+2000` | `timeline.ts:105` vs `pipeline.ts:381-383` | Renders válidos fallan QA y queman los 3 intentos |
| 4 | Clips de 40–90 s con tolerancia ±5 s y penalización débil de frase sin cerrar | `timeline.ts:21-23`, `pipeline.ts:346`, `job.ts:47-48` | Clips largos, arranque sin gancho, cortes a mitad de frase |
| 5 | Guion a ciegas: 1 hecho por ventana (`highlights(facts,36)`), sin diálogo real; ejemplo de `scores` plantilla en el prompt | `director.ts:286-294,310,327` | Historia genérica, personajes planos |
| 6 | `beat.visual` se guarda y se ignora en el montaje; `fitShots` corta por aritmética | `timeline.ts:34-55,89-91` | Planos irrelevantes o fuera de intención |
| 7 | Fallback TTS sin WordBoundary: cues de 42 chars con tiempo proporcional; si ≤42 chars, un único cue | `voice.ts:57-97` | Subtítulos desfasados o bloques ilegibles |
| 8 | Sin pausas entre bloques ni respiración | `voice.ts`, `render.ts:89` | Ritmo atropellado, 0 "breathing room" |
| 9 | Subtítulos: `MarginV:1210`, fuente calculada `floor(1140/len)` → ~27 px con 42 chars; sin agrupar en clips SRT | `renderCaptions.ts:191,227`, `render.ts:91` | Texto diminuto o bajo la UI de TikTok |
| 10 | Música: `assets/music/*.mp3` duran **28,03 s** y se loopan con `-stream_loop -1`; ducking solo por sidechain genérico | `render.ts:158-163,178`, assets | Bucle audible cada 28 s; BGM que tapa o desaparece |
| 11 | QA insuficiente: `blackdetect`/`freezedetect` solo sobre `crop=900:300:90:714` | `qa.ts:55` | Aprobados vídeos con negros/deformes fuera del centro |
| 12 | Sin transiciones, micro-zoom, SFX de gancho ni normalización de color del plano principal | `render.ts` | Corte duro y plano plano; no retiene |
| 13 | Métricas de TikTok definidas pero muertas (el pipeline las borra) | `job.ts:16-21`, `pipeline.ts:390` | Sin aprendizaje de qué funciona |
| 14 | Análisis de planos a `fps=4` y solo 24 frames por película | `memory.ts:237,370-371` | Cortes perdidos y visión pobre |
| 15 | `providers[priority(c)]` con priority=9 devuelve `undefined` | `source.ts:275,316,335`, `sourcePriority.ts:41-46` | Proveedor "undefined" en mensajes y selección laxa |

### 1.4. Defectos de producto/UI

- El usuario elige en la UI `resolution`, `subtitlePreset`, `reframeMode`, `sfxEnabled`, `hookSoundId`, `musicMood`, `preset`… y **no todos llegan al payload V4** (solo `framing`, `voiceId`, `musicMood`, `partCount`, `partDurationSec`, `clipCount`, `clipDurationSec`, `timedSubtitlesText`, `preferLang`, `spoilerFree`). Ver `CineStudioProWorldView.tsx:1389-1414`.
- El paso a V4 depende de `studioV4.enabled`; si no, cae al flujo manual/V3 con su propio store (`useCineStudioStore`), duplicando dos motores con resultados distintos.
- Presets con `clipDurationSec` ≥ 40 s y textos que prometen "Top 3 escenas virales (≥55 s)": irónicamente, los clips que se viralizan duran 15–35 s.

---

## 2. REFERENCIAS: QUÉ COPIAR DE CADA REPO (verificado en sus README/arquitectura)

- **`zcbacxc/movie-narrator`** — pipeline secuencial de 16 pasos: `generate_voice → align_audio → detect_scenes → match_clips (matches.json) → run_qa_gate → render_video → export_clips`. Ideas obligatorias:
  - Estado reanudable por paso y caché content-addressed de TTS.
  - `matches.json` auditable antes del render.
  - "Horse race" de N candidatos por script y elección automática del mejor.
  - `scene_filter`: descarta intro/logo/créditos, frames oscuros y escenas < 1.2 s.
  - QA final de black-frames y "slideshow risk".
- **`mutonby/openshorts`** (MIT, el estándar para Shorts 9:16):
  - Detección de momentos virales con LLM sobre **ventanas del transcript con timestamps**: 3–15 momentos de **15–60 s** con score de viralidad.
  - Encuadre por escena con 4 layouts: `TRACK` (seguimiento de cara), `GENERAL` (fondo borroso), `SPLIT` (dos hablantes apilados con subtítulos en la costura), `SCREENCAST`.
  - Subtítulos word-level (faster-whisper), estilos y "hook overlay" escrito desde lo que se dice en el clip.
  - Edición por palabra en la UI y re-render rápido.
- **`Huanshere/VideoLingo`** — segmentación de subtítulos con reglas de legibilidad (límite de longitud, sin líneas huérfanas), alineación forzada palabra a palabra y subtítulos de una sola línea ultra-legibles.
- **`linyqh/NarratoAI`** — Gemini multimodal para "ver" frames clave en escenas sin diálogo (acción, persecuciones, terror).
- **`Breakthrough/PySceneDetect`** (`AdaptiveDetector`/`ContentDetector`) y `ffmpeg select='gt(scene,0.35)' + blackdetect` como base de `detect_scenes`/`scene_filter`.
- **`m-bain/whisperX` / `faster-whisper`** — alineación forzada palabra a palabra (0 drift) cuando el TTS no da `WordBoundary`.
- **`rash1993/movie-asd`**, **`MjdMahasneh/active-speaker-detection`** — active speaker detection para decidir a quién encuadrar en planos de 2+ personajes.

---

## 3. PRINCIPIOS DE CONTENIDO VIRAL PARA TIKTOK (lo que de verdad engancha)

### 3.1. Reglas duras que el motor debe cumplir siempre

1. **Los primeros 2–3 segundos deciden.** El vídeo abre en la acción más fuerte, nunca con presentación, saludo ni "hoy te cuento".
2. **Bucle abierto (open loop).** El arranque promete algo ("nadie sabía lo que había dentro…") y el pago llega al final o justo antes de un cliffhanger.
3. **Un hecho = una frase corta.** 8–16 palabras por frase, 2–4 s por frase, 1 idea por bloque.
4. **Ritmo**: 60–90 s de recap; 15–35 s de clip viral. Nunca 40–90 s forzados para rellenar.
5. **Cortes al ritmo de la voz** (1.5–2.5 s por plano en zonas rápidas), nunca cortando a mitad de palabra ni sobre un plano negro.
6. **Audio original en los clips**: la interpretación de Hollywood ya es gancho; encima no se locuta.
7. **Subtítulos palabra a palabra**, 2–4 palabras por bloque, zona segura `y ≈ 65–78 %`.
8. **La voz manda.** Primero audio, luego imagen. Cero desfase acumulado.
9. **Sin relleno.** Un beat sin causa, conflicto o consecuencia nueva se borra.
10. **Cada parte deja pregunta abierta**; solo la última cierra (si `spoilerFree=false`).

### 3.2. Plantilla de guion de recap (por beat)

```
[purpose]  [narration de 8–16 palabras sin tecnicismos]  [ids de escena candidata]  [visualIntent]
hook       "Se despertó en un coche, sin saber el nombre de su propio hijo."        s12  "despertar en el coche"
cause      "La policía le pidió un documento que jamás había visto."                s18  "registro policial"
conflict   "Si recordaba un solo detalle, su familia pagaría las consecuencias."     s25  "familia en el coche"
turn       "Pero el hombre que lo vigilaba no era policía."                          s44  "revelación en la puerta"
payoff     "Era su propio hermano, y la pregunta ya no era quién era él."            s61  "giro en el espejo"
cliffhanger "Lo que vio en la caja lo cambió todo. ¿Seguís?"                          s72  "caja que se abre"
```

### 3.3. Plantilla de clip viral 9:16

```
- Duración objetivo: 15–35 s (aceptable 12–45 s si la escena lo justifica).
- Arranque: corte 0.3–1.0 s antes de la primera frase del golpe (sin intro).
- Estructura interna: golpe → escalada → remate dentro del mismo clip.
- Audio: original de la película normalizado a −14 LUFS, fade-in 80 ms, fade-out 150 ms.
- Encuadre por plano: TRACK si hay una cara dominante; SPLIT si hay dos hablantes;
  GENERAL (fondo borroso + encuadre centrado 16:9 al 100 %) si el plano es demasiado ancho.
- Subtítulos: transcripción real del audio original, karaoke 2–4 palabras.
- Hook overlay en los 3 primeros segundos (texto corto, ≥ 54 px).
```

---

## 4. ARQUITECTURA OBJETIVO (RUTA A DECIDIDA: Node 22 + FFmpeg + Python CV)

Dado que el contenedor no tiene `faster_whisper` ni `scenedetect` y solo hay 4 vCPU / 8 GiB, se mantiene la **Ruta A** (Node + FFmpeg + Python con OpenCV/numpy) y se refuerza con la Ruta B solo si se añade un worker después. La Ruta A se estructura así:

```
server/services/cineStudioV4/
  contract.ts        tipos estables (Input, JobSpec, StepState, Matches, QualityReport)
  source.ts          resolución de fuente con plan B real (ver 4.1)
  sourcePriority.ts  proveedores permitidos (sin priority=9 → undefined)
  selectiveFetch.ts  descarga por ventanas + timeMap (ya existe)
  memory.ts          análisis: cues (SRT o Whisper), cuts (Python CV o FFmpeg), frames clave
  director.ts        LLM: hechos, guion, clips virales, auditoría (grounded)
  timeline.ts        audio-first: TTS → duración real → planos → matches.json
  voice.ts           TTS con emoción/pausa + timings reales
  render.ts          ensamblado, crop, transiciones, mezcla, subtítulos
  renderCaptions.ts  .ass legible, zona segura, karaoke, hook animado
  renderFraming.ts   detección de sujeto + layout por plano (TRACK/SPLIT/GENERAL)
  qa.ts              run_qa_gate + validate_deliverable (frame completo, subtítulos, hook)
  coverSelect.ts, nvidiaVision.ts
```

### 4.1. Fuente con plan B (bloqueante hoy)

1. `resolveMovieStreamCandidatesDetailed` debe devolver todos los candidatos válidos (internos `/api/providers/vod/...` y HLS). No descartar por `isAllowedCineStudioProvider` a los proveedores directos del propio backend.
2. Ordenar por: `rangeSupport` > `hls-proxy` > `directo interno`; y para TIRAR DE ELLOS: probe real de 2 s con ffmpeg **antes** de comprometerse con la descarga selectiva.
3. Si un candidato falla (`4XX` upstream), pasar al siguiente sin quemar la ventana completa; reintentar `resolve()` y `refreshInputArgs`.
4. Eliminar `providers[priority(c)]` → usar `c.providerName || c.providerId || 'Fuente'`.
5. La descarga selectiva por ventanas SRT es la ruta buena; para proveedores 4K sin Range, **no** descargar 40 GB: rechazar por tamaño antes de probar (`allowance` vs tamaño total) y buscar un candidato más ligero.
6. Devolver siempre el motivo REAL de fallo por candidato (4XX, timeout, sin audio del idioma, excedido tamaño).

### 4.2. Audio-first (regla innegociable)

`guion → TTS por beat (emoción + pausa) → duración real ffprobe → matches.json → corte exacto de planos → subtítulos desde timings reales → mezcla con ducking → QA → render → validate`.

- Nada de estimar palabras por minuto cuando hay duración real.
- Sin `WordBoundary`: forzar alineación con Whisper si está configurado; si no, partir en bloques de 2–4 palabras con reparto proporcional por *sílabas* y marcar `timingEstimated:true` para QA.

### 4.3. `matches.json` auditable

Cada beat: `{ beatId, narration, audioMs, shots:[{startMs,durationMs,sceneId,reason}], visualIntent, usedSource, gapsMs }`. El render **solo** consume `matches.json`; el QA lo valida antes de tocar FFmpeg.

---

## 5. REQUISITOS DE GUION Y VOZ

- LLM recibe: sinopsis TMDB (≤900 chars), tagline, reparto, y **hechos con texto de escena real** (≤2 frases de diálogo por hecho según sea posible). `highlights()` no puede dejar 1 hecho por ventana: devolver los 3–5 de mayor importancia por ventana.
- Prompt de `chooseClips` sin ejemplo numérico de `scores` (los LLM copian la plantilla) y con 3 ejemplos few-shot variados de gancho por género.
- Rechazo de aperturas genéricas unificado (lista de regex compartida) + auditoría `grounded` que exija que la primera frase contenga conflicto/consecuencia.
- Voz: `emotionToProsody(purpose)` → hook/urgency `+12–15 %`, tension `+10 %`, payoff `+2 %`, sadness `-6 %`; pitch ±3–5 Hz.
- Pausa de 180–250 ms al final de cada beat (respiración) y 600–900 ms antes de un micro-diálogo original.
- Volumen narración −14 LUFS; BGM −26 a −28 LUFS con ducking real (×0.45) mientras hay voz.

## 6. REQUISITOS VISUALES

- **Encuadre vertical real**: si `ratio >= 1.2` y hay sujeto con consenso → crop 9:16 centrado en el sujeto (ancho `ih*9/16`); si no → layout GENERAL con fondo difuminado + plano centrado.
- **Micro-zoom** 1.0→1.06 por plano (evita imagen "muerta") y **fundido corto** de 60–90 ms entre planos del mismo beat; 0 cuts < 0.8 s.
- Descarte de planos negros o congelados antes del render (`blackdetect`, `freezedetect` sobre el tramo candidato).
- **Color**: `eq=contrast=1.04:saturation=1.06` suave sobre el plano principal; sin tocar el blur del fondo.
- `fps=8` mínimo en la detección de planos y 1 frame por escena para la visión (hoy 24 frames/película).
- Plan de transiciones: corte duro entre beats; flash/whip sólo en el `turn`/`payoff` (opcional, desactivable).

## 7. REQUISITOS DE SUBTÍTULOS (.ass único)

- PlayRes 1080×1920, fuente geométrica sans-serif, tamaño mínimo **44 px**, máximo 72 px, 2 líneas como mucho.
- Bloques de **2–4 palabras**, no más de 28 chars; nunca terminar bloque en artículo/preposición si se puede evitar.
- Zona segura: base en `y=1490` (MarginV ≈ 250 con Alignment 2) — nunca bajo la UI de TikTok (últimos ~380 px).
- Karaoke: palabra activa resaltada; tiempos reales si existen, si no proporcionales por sílabas.
- Hook: animación de entrada `\t(\fscx100\fscy100\fscx112\fscy112)` en 0–0.25 s y permanencia 2.5–3 s.
- Aplicar `groupWords` también a los cues SRT de los clips (hoy no).

## 8. REQUISITOS DE MÚSICA Y SFX

- Pistas nuevas de ≥120 s por mood o loop con `acrossfade` (nunca bucle seco de 28 s).
- Fade-in 400 ms, fade-out 1.2 s al final del vídeo.
- Whoosh/riser de 0.4–0.6 s sobre el hook en el segundo 0 (solo recaps y clips clasificados como gancho).

## 9. CRITERIOS DE ACEPTACIÓN OBLIGATORIOS (QA AUTOMÁTICO)

Ningún MP4 se marca como listo sin pasar:

1. `|videoMs − audioMs| ≤ 120 ms` y `drift ≤ 50 ms` contra `matches.json`.
2. Todo subtítulo `0 ≤ start < end ≤ audioMs`, sin solaparse, no más de 2 líneas, tamaño ≥ 44 px y caja en `y ∈ [0.58, 0.80]` del alto.
3. 0 segundos de negro al inicio (`t < 1 s`), ningún plano consecutivo < 0.8 s, sin congelados > 3.5 s.
4. Audio: `−16 ≤ LUFS ≤ −12`, `true_peak ≤ −1 dBTP`, sin silencios muertos > 1.5 s.
5. `1080×1920`, 30 fps, h264 yuv420p, AAC 48 kHz, `+faststart`.
6. Ningún plano reutilizado dentro de la misma pieza (verificado en `matches.json`).
7. El hook visible en 0–3 s y el primer fotograma no es negro ni gris plano.
8. Duración: parte 55–90 s (configurable), clip viral 12–45 s.
9. Reanudable: `script.md`, `script.json`, `matches.json`, `audio/*.wav`, `subtitles.ass` por job.
10. Idioma 100 % coherente con `preferLang` (guion, TTS, subtítulos, título y copy).

## 10. HOJA DE RUTA POR FASES

- **Fase 0 (desbloqueo)**: fuente con plan B y diagnóstico real por candidato; 1 job real completo de principio a fin en la VPS.
- **Fase 1 (calidad base)**: los 15 defectos de §1.3 corregidos; tests de timeline/voice/captions/qa.
- **Fase 2 (acabado viral)**: TRACK/SPLIT/GENERAL, micro-zoom, transiciones, hook animado, SFX, música nueva.
- **Fase 3 (aprendizaje)**: métricas reales de TikTok → ajuste de presets (`hookScore`, `pacing`, duración).
- **Fase 4 (escala)**: worker Python opcional con `PySceneDetect` + `faster-whisper` + ASD, o limpieza del V3 legacy.

## 11. PROHIBICIONES

- Nada de apilar parches en `cineStudioEngine.ts` / `cineStudioProjectService.ts`.
- Nada de `any` nuevos; sin secretos en logs; sin tocar `opencode.json`; sin push ni reinicios sin confirmación de Naim.
- No marcar un job como completado si no pasa el QA (§9).
