# PROMPT DE REARQUITECTURA — CINESTUDIO V4 (RESÚMENES POR PARTES + CLIPS VIRALES DE CALIDAD REAL)

> Copia y usa este documento como prompt maestro para rediseñar CineStudio desde cero con una arquitectura simple, determinista y basada en patrones probados de la industria.

---

## 1. CONTEXTO Y DIAGNÓSTICO REAL DEL PROBLEMA

Actualmente CineStudio en RiffanTV acumula más de **1,1 MB de lógica artesanal** repartida en demasiadas capas superpuestas:
- `server/services/cineStudioProjectService.ts` (~325 KB)
- `server/services/cineStudioEngine.ts` (~274 KB)
- `shared/cineStudioV3.ts` (~172 KB)
- `server/services/cineStudioReferencePackService.ts` (~100 KB)
- `shared/cineStudioViralStudio.ts` (~75 KB)
- `server/services/cineStudioLightweightService.ts` (~66 KB)
- `server/services/cineStudioWhisperService.ts` (~62 KB)
- Más >15 módulos de parches (`reconciler`, `exportGuard`, `qualityGate`, validadores y adaptadores V2/V3).

El resultado falla de forma sistemática por **4 defectos estructurales de arquitectura**, no por pequeños bugs aislados:

1. **Sincronización al revés (vídeo primero en lugar de audio primero):** En los resúmenes narrados se intenta estimar simultáneamente el guion, las duraciones de voz y los timestamps del vídeo. Cualquier desviación de 300–500 ms por frase se acumula y termina desfasando voz, imagen y subtítulos.
2. **Cortes ciegos por timestamp sin detección de cambios de plano:** Cortar películas por segundos aproximados produce flashes de 0,2 s, cortes en negro, transiciones partidas y planos sin continuidad visual.
3. **Recorte estático centrado a 9:16:** Recortar el centro de una película 16:9 / 2.39:1 corta caras, deja fuera al personaje que habla y hace que el vídeo parezca roto.
4. **Mezclar dos productos completamente distintos en un mismo motor:**
   - **Resumen por partes (Movie Recap):** voz en off narrada (TTS) + planos mudos/B-roll de la película + música de fondo + subtítulos sincronizados a la narración.
   - **Clip viral 9:16 (estilo Opus Clip / TikTok):** **audio ORIGINAL de la película** (escena icónica o diálogo completo) + encuadre vertical inteligente + subtítulos palabra por palabra del diálogo original + gancho visual/sonoro en los primeros 3 segundos.

---

## 2. OBJETIVO DEL REDISEÑO

Reemplazar o aislar progresivamente la complejidad actual de CineStudio con un **motor limpio V4** compuesto por **dos pipelines totalmente independientes, pequeños y deterministas** (~250–350 líneas por pipeline), eliminando heurísticas frágiles y garantizando:
- **0 ms de desincronización real** (tolerancia máxima ±50 ms) entre voz, vídeo y subtítulos.
- **0 planos en negro o flashes de <0,8 s** gracias a cortes anclados a cambios reales de plano.
- **Encuadre 9:16 limpio** que nunca corte caras ni genere deformaciones.
- **Subtítulos legibles, consistentes y sincronizados palabra a palabra** generados con un único motor.

---

## 3. REFERENCIA PRINCIPAL: ANÁLISIS PROFUNDO DE `zcbacxc/movie-narrator`

Repositorio: **https://github.com/zcbacxc/movie-narrator** (y su interfaz desacoplada `movie-narrator-web`).

Es el plano arquitectónico abierto más cercano a lo que CineStudio necesita para **resúmenes de películas por partes**. Su gran acierto no es "magia de IA", sino disciplina de ingeniería: un **pipeline secuencial estricto de 16 pasos** donde la voz se genera y alinea **antes** de elegir los clips visuales y renderizar.

### 3.1. Pipeline secuencial de 16 pasos de `movie-narrator`
Ejecuta cada paso en este orden exacto, con soporte para **soft steps** (los pasos opcionales como research, BGM o traducción degradan limpiamente si falta una API key, salvo en modo `--strict`):

1. **`resolve_video`**: Valida y resuelve el vídeo fuente local o remoto.
2. **`prepare_assets`**: Crea carpetas de trabajo, caché de artefactos y rutas temporales por job.
3. **`research_plot`**: Enriquecimiento de trama/personajes (TMDB + búsqueda externa) para evitar alucinaciones de nombres y contexto.
4. **`generate_script`**: El LLM escribe el guion segmentado según estilo/preset y duración objetivo.
5. **`export_script_md`**: Guarda un `script.md` editable/auditable por humanos antes o después del pipeline.
6. **`generate_voice`**: Sintetiza los segmentos del guion con TTS (`edge-tts`, OpenAI, etc.) generando audio real + caché por segmento.
7. **`align_audio`**: Ejecuta alineación temporal exacta palabra a palabra sobre la voz ya generada (`WhisperX` / `faster-whisper` / `FunASR`).
8. **`detect_scenes`**: Detecta cortes de plano reales en la película fuente (`PySceneDetect`) y filtra planos basura (`scene_filter.py`: negros, créditos, planos demasiado cortos).
9. **`match_clips`**: Empareja semánticamente cada segmento narrado con los planos reales de la película, produciendo un manifiesto determinista **`matches.json`**.
10. **`mix_bgm`**: Mezcla música de fondo con la narración generando `mixed.mp3` limpio.
11. **`translate_subtitles`**: Traduce subtítulos si se pide idioma secundario (`--subtitle-lang`).
12. **`generate_subtitle`**: Compila los subtítulos finales (`.srt` / bilingüe / karaoke) estrictamente desde los timestamps alineados en el paso 7.
13. **`run_qa_gate`**: Compuerta de calidad **antes** del render pesado: valida tiempos, huecos, estructura y artefactos para fallar rápido si algo está mal.
14. **`render_video`**: Ensambla vídeo, audio mezclado y subtítulos en `final.mp4` (soporta `16:9` y `9:16` hasta 4K).
15. **`validate_deliverable`**: Verifica integridad técnica del MP4 final (`ffprobe`, streams, duración).
16. **`export_clips`**: Exporta además cada segmento independiente en `clips/` como `.mp4` separado para re-edición o publicación por partes sin rehacer todo el render.

### 3.2. Estructura modular de `src/movie_narrator/` que debemos imitar en CineStudio
- **`contract.py` (`CONTRACT_VERSION`)**: Frontera estable de contrato entre el motor y la interfaz web (exactamente lo que permite desacoplar `riffantv-web` del worker multimedia).
- **`config.py` + `models.py` (Pydantic)**: Esquemas estrictos (`Context`, `PipelineStatus`, `StepState`) — cero objetos improvisados ni mutaciones ocultas.
- **`pipeline/` (`registry.py`, `scene_filter.py`, runner + preflight)**: Cada paso es pequeño, aislado, testeable y reanudable si falla a mitad.
- **`providers/` + `tts/`**: Registro desacoplado de proveedores (LLM, Vision, Research, TTS con caché).
- **`vision/`**: Captioner/analizador de fotogramas clave para que `match_clips` entienda qué pasa visualmente en cada plano (vital cuando no hay diálogo en el SRT).
- **`workflow/` (`job.yaml`)**: Cada trabajo queda descrito en un archivo declarativo reproducible.
- **`presets/`**: Plantillas de ritmo y edición reales (`douyin-fast`, `mainstream-dry`, `bilibili-long`) en lugar de mezclar parámetros sueltos en la UI.
- **`cloud/`**: Cola de trabajos, workers, almacenamiento de artefactos y webhooks para ejecución en servidor.

### 3.3. Qué copiar SÍ o SÍ de `zcbacxc/movie-narrator` para CineStudio
1. **Orden innegociable:** `generate_voice` → `align_audio` → `match_clips` (`matches.json`) → `run_qa_gate` → `render_video`.
2. **Estado reanudable por paso (`StepState`) y caché de artefactos:** Si falla el render o quieres cambiar subtítulos/música, NO se vuelve a analizar la película ni a regenerar el TTS.
3. **Separación contrato/UI (`contract.py` + `job.yaml`):** El frontend de CineStudio solo crea un `job` declarativo y lee el estado; toda la lógica pesada vive en pasos pequeños y aislados.
4. **Exportación de clips por segmento (`export_clips`):** Permite rehacer un solo beat o sacar clips independientes sin renderizar toda la película de nuevo.
5. **Presets de ritmo probados:** Tener 3 presets cerrados y bien calibrados (ej. `tiktok-fast`, `recap-cinematic`, `viral-dialogue`) en vez de 40 controles que rompen el resultado.

---

## 4. CATÁLOGO AMPLIADO DE REPOSITORIOS GITHUB DE REFERENCIA

Adopta soluciones reales y probadas de estos proyectos según la pieza del pipeline que necesites resolver:

### A. Resúmenes de películas, comentario IA y comprensión visual (Movie Recaps)
- **`https://github.com/zcbacxc/movie-narrator`** *(Referencia #1)*: Pipeline completo de 16 pasos en Python (`TMDB` + LLM + `edge-tts` + `WhisperX`/`FunASR` + `PySceneDetect` + `scene_filter` + `vision` + `matches.json` + `BGM` + `QA gate` + FFmpeg + `export_clips`).
- **`https://github.com/linyqh/NarratoAI`** *(Clave para Gemini)*: Plataforma open-source especializada en **comentarios y resúmenes de películas usando Google Gemini multimodal**. Su gran aportación es aprovechar la ventana larga multimodal de Gemini para que "vea" escenas/clips directamente y entienda acciones visuales (persecuciones, terror, gestos sin diálogo) donde un `.srt` por sí solo se queda ciego.
- **`https://github.com/keithhb33/AI-Movie-Shorts`**: Toma `.mp4` + `.srt`, planifica clips + narración con LLM, genera TTS y ajusta la duración exacta de cada clip con FFmpeg en 16:9 o 9:16.
- **`https://github.com/Minhal-Ahmed/CineRecap`**: Implementación ligera y didáctica en Python (`FFmpeg` + `Whisper` + `Google Gemini` + TTS + montaje). Útil como referencia mínima sin sobreingeniería.
- **`https://github.com/AbyJms/Mov-Cap`**: Convierte películas largas en resúmenes de 5–10 min analizando subtítulos, guionizando el arco narrativo y ensamblando escenas con FFmpeg.
- **`https://github.com/5x5x5x5/commentary-track`**: Genera pistas de comentario sincronizadas con el `.srt` diseñadas para encajar en los huecos de diálogo y mezclarse por FFmpeg. Útil para aprender a combinar **narración + pausas para dejar hablar a los personajes originales**.
- **`https://github.com/md-mohaiminul/VideoRecap`**: Arquitectura de investigación para indexado jerárquico de películas largas (capítulos → eventos → planos) para búsqueda semántica de escenas.
- **`https://github.com/numbpill3d/ffmpeg-ai`** y **`https://github.com/Chr1s-T/MoneyPrinterPlus`**: Referencias limpias de pipelines automáticos (`LLM` → `edge-tts` → `faster-whisper` → *auto-ducking* BGM → FFmpeg).

### B. Clips Virales 9:16 (alternativas open-source a Opus Clip / Submagic)
- **`https://github.com/mutonby/openshorts`** *(Referencia #1 para Virales, MIT, Docker)*: Detección de momentos virales con **Gemini** (u Ollama), **Smart 9:16 Reframing** por escena con MediaPipe + YOLO (soporta seguimiento simple, fondo difuminado y pantalla dividida vertical para 2 hablantes), subtítulos palabra a palabra con `faster-whisper` y editor de timeline.
- **`https://github.com/ghost1412/shortsflow`** *(MIT, Docker + API REST + MCP)*: Whisper local + seguimiento facial + **Remotion** (renderiza subtítulos karaoke y titulares virales con React/CSS a calidad de agencia, evitando las limitaciones de `.ass`).
- **`https://github.com/zhouxiaoka/autoclip`** *(MIT)*: Clipper local-first para extraer highlights, seguir hablantes, quemar subtítulos y exportar en vertical, con interfaz automatizable (CLI/MCP).
- **`https://github.com/FujiwaraChoki/supoclip`** *(Docker)*: Clon directo de Opus Clip: puntuación viral, crop 9:16 centrado en rostro, subtítulos sincronizados por palabra y títulos gancho.
- **`https://github.com/osbytes/reelsaw`** *(Docker)*: Whisper local + seguimiento de hablante + recorte de silencios/muletillas + subtítulos tipo karaoke.
- **`https://github.com/Anil-matcha/AI-Youtube-Shorts-Generator`**: Flujo clásico muy probado: transcripción → selección viral LLM → seguimiento de hablante 9:16 → subtítulos.
- **`https://github.com/fralapo/clippyme`** y **`https://github.com/openclaw-easy/ViralMint`**: Pipelines modulares modernos Python/React con Gemini/Ollama + Whisper + reframing automático.

### C. Piezas base probadas ("El Stack Ganador" — no reinventar)
- **Detección de cortes de plano:** `https://github.com/Breakthrough/PySceneDetect` (`AdaptiveDetector` / `ContentDetector`) o en modo ligero FFmpeg `select='gt(scene,0.35)'` + `blackdetect`.
- **Alineación exacta palabra a palabra (0 drift):** `https://github.com/m-bain/whisperX` o `faster-whisper` (forced alignment sobre el audio final), complementado con eventos `WordBoundary` de `edge-tts`.
- **Segmentación y estética de subtítulos nivel Netflix:** `https://github.com/Huanshere/VideoLingo` (~12k+ estrellas). Referencia obligada para dividir líneas sin cortes feos, alinear con WhisperX y generar subtítulos bilingües o de una sola línea ultra-legibles.
- **Auto-reencuadre 9:16 y Active Speaker Detection (ASD):**
  - **`Verthor`** (CLI de auto-reframe con `YOLO11-seg` para 9:16).
  - **`https://github.com/rash1993/movie-asd`** y **`https://github.com/MjdMahasneh/active-speaker-detection`**: combinan `PySceneDetect` + `YOLO-Face` + `TalkNet` para saber exactamente **quién está hablando** en planos con 2+ personajes y mover el encuadre por plano sin temblores.
- **Render de grafismo y subtítulos:** `https://github.com/remotion-dev/remotion` (calidad máxima en React/CSS) o un **único** renderizador FFmpeg `libass` alimentado exclusivamente por timestamps reales palabra a palabra.

---

## 5. ESPECIFICACIÓN DE LOS DOS PIPELINES INDEPENDIENTES

### PIPELINE 1 — CLIPS VIRALES 9:16 (AUDIO ORIGINAL DE LA PELÍCULA)

**Regla de oro:** Un clip viral de película NO lleva voz TTS encima; usa el **audio original de la escena** porque la emoción, interpretación, música y diseño sonoro ya están hechos por Hollywood.

**Flujo obligatorio paso a paso:**
1. **Ingesta y mapa real de la película:**
   - Leer el `.srt` real de la película (o transcribir si no existe).
   - Detectar cambios de plano reales (`PySceneDetect` o FFmpeg `scenedetect`) y zonas en negro (`blackdetect`).
2. **Selección de candidatos virales con LLM (Gemini):**
   - Enviar al LLM bloques numerados del `.srt` con sus timestamps exactos (y opcionalmente keyframes de los picos de acción, patrón `NarratoAI`).
   - Pedirle 3–5 escenas autoconclusivas de **25–55 segundos** con:
     - Gancho potente en los primeros **2–3 segundos** (pregunta, revelación, choque emocional o giro).
     - Arco cerrado (planteamiento + clímax/remate dentro del clip).
     - Título corto de gancho (máx. 5–7 palabras) y puntuación viral justificada.
3. **Ajuste exacto a cambios de plano (Shot Snapping):**
   - Ajustar `startTime` y `endTime` del clip al corte de plano real más cercano (±1,5 s) sin cortar la primera ni la última palabra del diálogo.
   - Garantizar que nunca haya frames negros en el primer ni último segundo.
4. **Encuadre 9:16 inteligente (1080x1920) — patrón `openshorts` / `movie-asd`:**
   - **Con worker Python (Ruta B):** calcular el centro del hablante/rostro por cada plano detectado (`YOLO-Face` / `MediaPipe` / `TalkNet`) y aplicar crop estable por plano (sin temblores frame a frame). Si hay 2 hablantes en plano abierto, usar *split-screen* vertical o formato panorámico con fondo difuminado.
   - **Sin GPU (Ruta A):** analizar el ratio original y elegir encuadre por plano: crop vertical limpio para primeros planos/planos medios, o formato cinematográfico híbrido (escena 16:9 centrada al 100% + fondo borroso oscuro + título superior de gancho + subtítulos abajo) cuando el plano es demasiado ancho para recortarlo sin decapitar personajes.
5. **Subtítulos exactos del audio recortado (patrón `VideoLingo` + `WhisperX`):**
   - Extraer el audio real del clip ya recortado.
   - Obtener timestamps reales palabra a palabra (`WhisperX`/`faster-whisper` en Ruta B, o alineación exacta del segmento SRT + calibración de voz en Ruta A).
   - Dividir en golpes limpios de 2–4 palabras (sin líneas huérfanas ni cortes a mitad de sintagma), palabra activa resaltada y zona segura vertical `y = 65%–78%` para no chocar con los botones de TikTok/Reels/Shorts.
6. **Audio final:**
   - Mantener audio original de la película normalizado a `-14 LUFS` (`loudnorm`) con *fade-in* de 80 ms y *fade-out* de 150 ms. Opcional: breve *whoosh/riser* sutil solo en el segundo 0 si hay cartel de título.

---

### PIPELINE 2 — RESÚMENES POR PARTES (100% AUDIO-FIRST, INSPIRADO EN `movie-narrator` + `NarratoAI`)

**Regla de oro:** El **audio manda siempre**. Primero se genera la voz de cada bloque y se alinea/mide su duración real en milisegundos; solo después se emparejan y cortan los planos de vídeo (`matches.json`) para cubrir exactamente esa duración milisegundo a milisegundo.

**Flujo obligatorio paso a paso:**
1. **Comprensión estructurada de la película (sin inventar timestamps):**
   - Enriquecer contexto con metadatos TMDB (personajes reales y sinopsis, paso `research_plot` de `movie-narrator`).
   - Dividir el `.srt` en capítulos/escenas cronológicas con rangos `[startMs, endMs]` verificados.
   - Calcular la lista real de planos limpios (`shots[]`: `{ id, startMs, endMs, durationMs }`) aplicando `scene_filter` (descartando frames negros, créditos y planos <1,2 s).
   - Para escenas de acción o silenciosas sin diálogo en el SRT, extraer 1 keyframe representativo por grupo de planos y describirlo en lote con Gemini Vision (patrón `NarratoAI` + `vision/` de `movie-narrator`).
2. **Guion por partes y por *beats* anclados a escenas (`generate_script` + `export_script_md`):**
   - Aplicar presets claros (`tiktok-fast` 60–75 s, `recap-cinematic` 90–120 s).
   - Dividir cada parte en **beats cortos de 1–2 frases (3–6 s cada uno)** exportables a `script.md`.
   - Cada `beat` incluye:
     - `narrationText`: texto exacto a locutar (sin acotaciones ni símbolos raros).
     - `sceneWindow`: rango cronológico de la película del que deben salir los planos visuales de ese beat (en orden narrativo real, sin repetir planos ya usados).
     - `visualIntent`: breve descripción de lo que debe verse en pantalla para guiar `match_clips`.
     - `pacing`: `fast` (cortes de 1,5–2,5 s) o `normal` (cortes de 2,5–4 s).
     - `allowOriginalDialogue`: booleano opcional para insertar una micro-escena con audio original de la película (2–5 s) entre dos beats narrados (técnica real de los canales de *movie recaps* virales y `commentary-track`).
3. **Generación y alineado de audio PRIMERO (`generate_voice` → `align_audio`):**
   - Sintetizar cada `beat` por separado con TTS (`edge-tts` / Gemini TTS / ElevenLabs) con caché por hash de texto + voz, guardando:
     - Archivo de audio real del beat (`beat_001.wav`).
     - Duración real medida con `ffprobe` (`exactAudioMs`).
     - Pausa controlada entre beats (`pauseMs`, ej. 180–280 ms).
     - Timestamps reales palabra a palabra (`wordTimings[]`) obtenidos por `WordBoundary` del TTS o por alineación forzada (`WhisperX` / `faster-whisper`) sobre el audio generado.
4. **Emparejamiento y ensamblado visual exacto al milisegundo (`match_clips` → `matches.json`):**
   - Para cada beat, seleccionar 1–3 planos reales de `shots[]` dentro de su `sceneWindow` que NO se hayan usado antes y que encajen con `visualIntent`.
   - Persistir el plan exacto en `matches.json` (auditable y reproducible antes de renderizar).
   - Recortar esos planos empezando en límites limpios de plano para que la suma de sus duraciones iguale **exactamente `exactAudioMs + pauseMs`** (sin acelerar vídeo de forma absurda ni dejar huecos negros).
   - Aplicar normalización de formato (resolución uniforme, `fps=30`, `yuv420p`, sin bordes negros inesperados).
5. **Pista de subtítulos derivada SOLO del audio final (`generate_subtitle`):**
   - Concatenar la pista de narración completa con las pausas exactas y acumular el offset real (`beatOffsetMs`).
   - Generar los subtítulos exclusivamente desde `beatOffsetMs + wordTiming`, segmentados con reglas de legibilidad estilo `VideoLingo` (2–4 palabras limpias en zona segura).
   - **Prohibido** recalcular subtítulos estimando palabras por minuto cuando existen timings reales.
6. **Mezcla de audio cinematográfica (`mix_bgm`):**
   - Voz narrada al frente (`-14 LUFS`, compresión suave).
   - Música de fondo coherente con el tono (`-28 a -30 LUFS`) con *sidechain ducking* automático cuando habla el narrador.
   - Si el beat es una micro-escena con audio original (`allowOriginalDialogue: true`), bajar música y respetar el diálogo original limpio.
7. **QA Gate previo + Render + Exportación por segmentos (`run_qa_gate` → `render_video` → `validate_deliverable` → `export_clips`):**
   - Validar `matches.json`, duraciones y subtítulos **antes** de lanzar el encode final de FFmpeg.
   - Guardar `final.mp4` y los clips individuales en `clips/` para permitir regenerar solo una escena sin reconstruir toda la parte.

---

## 6. DOS RUTAS DE IMPLEMENTACIÓN PARA RIFFANTV

Ten en cuenta la infraestructura actual de RiffanTV:
- El contenedor web actual solo incluye `ffmpeg`, `ffprobe` y `python3` básico (sin GPU, sin `PySceneDetect`, `WhisperX` ni `PyTorch`).
- Ya existe `docker-compose.cinestudio-worker.yml` dimensionado para VPS de **4 vCPU / 8 GiB RAM** con dos servicios (`riffantv-web` + `cinestudio-worker` privado compartiendo `/app/data`).

### RUTA A — Motor V4 ligero dentro de Node + FFmpeg + Gemini (sin servidor ni GPU extra)
Ideal para tener resultados limpios de inmediato en el stack actual replicando la arquitectura modular de `movie-narrator` en TypeScript:
- Crear un módulo aislado `server/services/cineStudioV4/` sin arrastrar la deuda técnica de los 1,1 MB anteriores:
  - `contract.ts` (~80 líneas): tipos estrictos (`CONTRACT_VERSION`, `JobSpec`, `StepState`, `MatchesManifest`, presets).
  - `shotDetector.ts` (~120 líneas): detección real de cambios de plano y frames negros con FFmpeg (`scene_filter`) + caché por película en `/app/data`.
  - `viralClipPipeline.ts` (~250 líneas): Pipeline 1 completo (SRT → selección Gemini → shot snapping → encuadre 9:16 seguro/híbrido → audio original normalizado → subtítulos exactos).
  - `audioFirstRecapPipeline.ts` (~300 líneas): Pipeline 2 completo por pasos reanudables (TMDB + SRT + keyframes Gemini → beats → TTS primero con duración real `ffprobe` + word timings → `matches.json` → corte exacto de planos a `exactAudioMs` → mezcla con BGM + ducking → subtítulos 0 drift).
  - `subtitleRenderer.ts` (~150 líneas): único generador `.ass` limpio con segmentación estilo `VideoLingo`, tipografía moderna, contorno grueso, palabra activa resaltada y zona segura TikTok/Reels.
  - `qaValidator.ts` (~120 líneas): `run_qa_gate` previo al render + `validate_deliverable` sobre el MP4 final.
- Mantener la UI de CineStudio conectada mediante un selector o reemplazo limpio del motor de generación para poder comparar resultados lado a lado hasta retirar el código V3 obsoleto.

### RUTA B — Worker Python/Docker dedicado (Calidad `movie-narrator` + `openshorts` / Opus Clip real)
Ideal para desplegar en el VPS junto a `docker-compose.cinestudio-worker.yml` (o en un nodo con GPU):
- Añadir un servicio `cinestudio-python-worker` (FastAPI + cola en `/app/data/cinestudio-queue`) que integre o adapte directamente:
  - **Base de Resúmenes:** arquitectura de **`zcbacxc/movie-narrator`** (`PySceneDetect` + `scene_filter` + `edge-tts` + `WhisperX`/`faster-whisper` + `matches.json` + `run_qa_gate` + `export_clips`) enriquecida con comprensión visual multimodal de **Gemini** (`NarratoAI`).
  - **Base de Clips Virales:** arquitectura de **`mutonby/openshorts`** / **`ghost1412/shortsflow`** (`faster-whisper` + `MediaPipe`/`YOLO-Face` o `movie-asd` TalkNet + split-screen/blur inteligente + Remotion o `libass`).
- `riffantv-web` solo envía el `job.yaml`/`job.json` siguiendo `CONTRACT_VERSION`, muestra el progreso paso a paso (`StepState`) y sirve el `final.mp4` y `clips/` desde `/app/data`.
- **Ventaja clave:** eliminas ~90% del código frágil del backend Node y reutilizas librerías reales mantenidas por la comunidad.

---

## 7. CRITERIOS DE ACEPTACIÓN OBLIGATORIOS (QA AUTOMÁTICO)

Ningún MP4 generado por CineStudio V4 puede marcarse como "completado" sin pasar estas comprobaciones automáticas (`run_qa_gate` antes del render + `validate_deliverable` con `ffprobe`/`ffmpeg` después del render):

1. **Integridad A/V:** `|videoDurationMs - audioDurationMs| <= 120 ms`.
2. **Sincronización real de subtítulos:** Todo subtítulo tiene `startMs >= 0`, `endMs <= audioDurationMs`, sin solapamientos, y derivado directamente del audio final (`drift <= 50 ms`).
3. **Sin pantallas negras ni planos rotos:** 0 segundos de negro al inicio (`t < 1.0s`) y ningún plano consecutivo < 0,8 s.
4. **Audio sano:** Nivel integrado entre `-16 LUFS` y `-12 LUFS`, sin clipping (`true_peak <= -1.0 dBTP`), sin silencios muertos > 1,5 s.
5. **Formato vertical exacto:** `1080x1920`, `30 fps` constante, `h264 + aac`, `yuv420p`, `+faststart` para reproducción inmediata en móvil/web.
6. **Sin repetición visual:** Ningún plano de la película se reutiliza dentro de la misma parte del resumen (verificado en `matches.json`).
7. **Reanudabilidad:** Todos los artefactos intermedios (`script.md`, `beats/*.wav`, `matches.json`, `captions.ass`) se persisten por job para auditar y re-renderizar sin repetir todo el proceso.
8. **Coherencia de idioma:** Si la app/proyecto está en español o inglés, guion, TTS, títulos de gancho y subtítulos respetan al 100% el idioma elegido.

---

## 8. PLAN DE EJECUCIÓN POR FASES (ORDEN RECOMENDADO)

Cuando ejecutes este prompt, sigue estrictamente este orden y **valida con vídeos reales antes de pasar a la siguiente fase**:

- **Fase 1 (Base común + Contrato):** Implementar `contract.ts` + `shotDetector` (`scene_filter` + caché de planos limpios) + `subtitleRenderer` único (reglas de segmentación limpias) + `qaValidator` (`run_qa_gate` + `validate_deliverable`) con pruebas unitarias (`node:test`).
- **Fase 2 (Éxito rápido — Clips Virales 9:16):** Implementar el Pipeline 1 con audio original de la película, probarlo sobre una película real y auditar el MP4 resultante frame a frame y oído a oído.
- **Fase 3 (Resúmenes por partes Audio-First estilo `movie-narrator`):** Implementar el Pipeline 2 por pasos reanudables (TMDB + SRT + keyframes Gemini → `script.md` → TTS primero + `align_audio` → `matches.json` → corte exacto de planos → subtítulos desde timestamps reales → música con ducking → `export_clips`) y verificar 0 ms de desfase en una prueba real de 3 partes.
- **Fase 4 (Upgrade a Worker Python / Limpieza V3):** Integrar el worker Python (`movie-narrator` + `openshorts` con `PySceneDetect` + `WhisperX` + `YOLO-Face/TalkNet`) en `docker-compose.cinestudio-worker.yml` si se elige Ruta B, y retirar las capas redundantes del monolito V3 antiguo.

---

## 9. INSTRUCCIÓN FINAL PARA EL AGENTE / DESARROLLADOR

1. Antes de escribir código, confirma qué ruta se va a implementar (**Ruta A: Node + FFmpeg limpio** o **Ruta B: Worker Python/Docker basado en `movie-narrator` + `openshorts`**) y por qué fase empezar (**Fase 1+2 Clips Virales** o **Fase 1+3 Resúmenes Audio-First**).
2. Prohibido seguir apilando parches encima de `cineStudioEngine.ts` (274 KB) o `cineStudioProjectService.ts` (325 KB): el nuevo motor V4 debe vivir en módulos pequeños, puros, tipados estrictamente (sin `any`) y con pruebas automatizadas de sincronización.
3. Cada entrega debe probarse generando un MP4 real y verificando duración exacta, ausencia de cortes negros, encuadre y sincronización real entre voz y subtítulos.
