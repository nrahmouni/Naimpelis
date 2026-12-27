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

## 3. REFERENCIAS OPEN-SOURCE Y PATRONES PROBADOS A ADOPTAR

Adopta la arquitectura de estos proyectos reales de GitHub en lugar de reinventar heurísticas desde cero:

### A. Resúmenes de películas por partes (Movie Recaps)
- **`zcbacxc/movie-narrator`**: Arquitectura modular de referencia para *movie recaps*: metadatos TMDB + alineación con subtítulos SRT + detección real de escenas (`PySceneDetect`) + emparejamiento semántico guion-escena + TTS (`edge-tts` / OpenAI) + mezcla BGM + ensamblado FFmpeg + validación QA.
- **`keithhb33/AI-Movie-Shorts`**: Entrada `.mp4` + `.srt` → guion/plan por bloques → generación de TTS → recorte exacto de clips para igualar la duración real de cada locución → concatenación FFmpeg en 16:9 o 9:16.
- **`md-mohaiminul/VideoRecap`**: Indexado jerárquico de películas largas por bloques/escenas para que el LLM comprenda la trama completa antes de seleccionar momentos.

### B. Clips Virales 9:16 (alternativas open-source a Opus Clip / Submagic)
- **`mutonby/openshorts`** (MIT, Docker): Detección de momentos virales con LLM (Gemini/Ollama), seguimiento del hablante activo en 9:16, subtítulos dinámicos palabra por palabra y diseño multi-hablante / pantalla dividida.
- **`ghost1412/shortsflow`** (MIT, Docker + REST API): Whisper local + seguimiento facial + **Remotion** para renderizar subtítulos y grafismo viral con React/CSS en vez de hacks frágiles en `.ass`.
- **`osbytes/reelsaw`** (Docker): Whisper local + seguimiento facial/hablante + eliminación de silencios/muletillas + karaoke por palabra.
- **`Anil-matcha/AI-Youtube-Shorts-Generator`**: Flujo clásico probado: transcripción → puntuación viral con LLM → crop 9:16 con seguimiento de rostro → subtítulos quemados.

### C. El "Stack Ganador" (bloques base reutilizables)
- **Detección de cortes de plano:** `Breakthrough/PySceneDetect` (`AdaptiveDetector` / `ContentDetector`) o en modo ligero FFmpeg `select='gt(scene,0.35)'` + `blackdetect`.
- **Alineado exacto palabra a palabra (0 drift):** `m-bain/whisperX` / `faster-whisper` (alineado forzado sobre el audio final ya mezclado) o eventos `WordBoundary` nativos del TTS (`edge-tts`).
- **Encuadre 9:16 inteligente:** `rash1993/movie-asd` (`PySceneDetect` + `YOLO-Face` + `TalkNet`) o seguimiento suavizado de rostro por plano; y en modo ligero sin GPU, detección de cajas faciales o formato híbrido (*zoom seguro* / *letterbox con fondo difuminado cinematográfico* para planos muy abiertos).
- **Render de subtítulos:** Elegir **un único motor** (o `remotion-dev/remotion`, o un único generador `.ass` alimentado exclusivamente por timestamps reales palabra a palabra). Nunca mezclar varios motores ni reescribir texto después de generar el audio.

---

## 4. ESPECIFICACIÓN DE LOS DOS PIPELINES INDEPENDIENTES

### PIPELINE 1 — CLIPS VIRALES 9:16 (AUDIO ORIGINAL DE LA PELÍCULA)

**Regla de oro:** Un clip viral de película NO lleva voz TTS encima; usa el **audio original de la escena** porque la emoción, interpretación, música y diseño sonoro ya están hechos por Hollywood.

**Flujo obligatorio paso a paso:**
1. **Ingesta y mapa real de la película:**
   - Leer el `.srt` real de la película (o transcribir si no existe).
   - Detectar cambios de plano reales (`PySceneDetect` o FFmpeg `scenedetect`) y zonas en negro (`blackdetect`).
2. **Selección de candidatos virales con LLM (Gemini):**
   - Enviar al LLM bloques numerados del `.srt` con sus timestamps exactos.
   - Pedirle 3–5 escenas autoconclusivas de **25–55 segundos** con:
     - Gancho potente en los primeros **2–3 segundos** (pregunta, revelación, choque emocional o giro).
     - Arco cerrado (planteamiento + clímax/remate dentro del clip).
     - Título corto de gancho (máx. 5–7 palabras) y puntuación viral justificada.
3. **Ajuste exacto a cambios de plano (Shot Snapping):**
   - Ajustar `startTime` y `endTime` del clip al corte de plano real más cercano (±1,5 s) sin cortar la primera ni la última palabra del diálogo.
   - Garantizar que nunca haya frames negros en el primer ni último segundo.
4. **Encuadre 9:16 inteligente (1080x1920):**
   - **Con worker Python (Ruta B):** calcular el centro del hablante/rostro por cada plano detectado (`YOLO-Face` / `MediaPipe` / `TalkNet`) y aplicar crop estable por plano (sin temblores frame a frame). Si hay 2 hablantes en plano abierto, dividir pantalla o pasar a encuadre panorámico con fondo difuminado.
   - **Sin GPU (Ruta A):** analizar el ratio original y elegir encuadre por plano: crop vertical limpio para primeros planos/planos medios, o formato cinematográfico híbrido (escena 16:9 centrada al 100% + fondo borroso oscuro + título superior de gancho + subtítulos abajo) cuando el plano es demasiado ancho para recortarlo sin decapitar personajes.
5. **Subtítulos exactos del audio recortado:**
   - Extraer el audio real del clip ya recortado.
   - Obtener timestamps reales palabra a palabra (`WhisperX` en Ruta B, o alineación exacta del segmento SRT + calibración de voz en Ruta A).
   - Quemar subtítulos estilo viral (2–4 palabras por golpe, palabra activa resaltada, zona segura vertical `y = 65%–78%` para no chocar con los botones de TikTok/Reels/Shorts).
6. **Audio final:**
   - Mantener audio original de la película normalizado a `-14 LUFS` (`loudnorm`) con *fade-in* de 80 ms y *fade-out* de 150 ms. Opcional: breve *whoosh/riser* sutil solo en el segundo 0 si hay cartel de título.

---

### PIPELINE 2 — RESÚMENES POR PARTES (100% AUDIO-FIRST, 0 MS DRIFT)

**Regla de oro:** El **audio manda siempre**. Primero se genera la voz de cada bloque y se mide su duración real en milisegundos; solo después se cortan los planos de vídeo para cubrir exactamente esa duración milisegundo a milisegundo.

**Flujo obligatorio paso a paso:**
1. **Comprensión estructurada de la película (sin inventar timestamps):**
   - Dividir el `.srt` en capítulos/escenas cronológicas con rangos `[startMs, endMs]` verificados.
   - Calcular la lista real de planos limpios (`shots[]`: `{ startMs, endMs, durationMs }`) descartando frames negros, créditos y planos <1,2 s.
2. **Guion por partes y por *beats* anclados a escenas:**
   - Generar el guion de cada parte (ej. 60–90 s por parte, ~140–210 palabras a ritmo ágil) dividido en **beats cortos de 1–2 frases (3–6 s cada uno)**.
   - Cada `beat` incluye:
     - `narrationText`: texto exacto a locutar (sin acotaciones ni símbolos raros).
     - `sceneWindow`: rango cronológico de la película del que deben salir los planos visuales de ese beat (en orden narrativo real, sin repetir planos ya usados).
     - `pacing`: `fast` (cortes de 1,5–2,5 s) o `normal` (cortes de 2,5–4 s).
     - `allowOriginalDialogue`: booleano opcional para insertar una micro-escena con audio original de la película (2–5 s) entre dos beats narrados (técnica real de los canales de *movie recaps* más virales).
3. **Generación de audio PRIMERO (Audio-First):**
   - Sintetizar cada `beat` por separado con TTS (`edge-tts` / Gemini TTS / ElevenLabs) guardando:
     - Archivo de audio real del beat (`beat_001.wav`).
     - Duración real medida con `ffprobe` (`exactAudioMs`).
     - Pausa controlada entre beats (`pauseMs`, ej. 180–280 ms).
     - Timestamps reales palabra a palabra (`wordTimings[]`) emitidos por el propio TTS (`WordBoundary`) o extraídos con `WhisperX` sobre el audio final unido.
4. **Ensamblado visual exacto al milisegundo (`exactAudioMs + pauseMs`):**
   - Para cada beat, seleccionar 1–3 planos reales de `shots[]` dentro de su `sceneWindow` que NO se hayan usado antes.
   - Recortar esos planos empezando en límites limpios de plano para que la suma de sus duraciones iguale **exactamente `exactAudioMs + pauseMs`** (sin acelerar vídeo de forma absurda ni dejar huecos negros).
   - Aplicar normalización de formato (resolución uniforme, `fps=30`, `yuv420p`, sin bordes negros inesperados).
5. **Pista de subtítulos derivada SOLO del audio final:**
   - Concatenar la pista de narración completa con las pausas exactas y acumular el offset real (`beatOffsetMs`).
   - Generar el archivo de subtítulos exclusivamente desde `beatOffsetMs + wordTiming`, agrupado en bloques de 2–4 palabras legibles en zona segura.
   - **Prohibido** recalcular subtítulos estimando palabras por minuto cuando existen timings reales.
6. **Mezcla de audio cinematográfica (1 sola pasada limpia):**
   - Voz narrada al frente (`-14 LUFS`, compresión suave).
   - Música de fondo coherente con el tono (`-28 a -30 LUFS`) con *sidechain ducking* automático cuando habla el narrador.
   - Si el beat es una micro-escena con audio original (`allowOriginalDialogue: true`), bajar música y respetar el diálogo original limpio.

---

## 5. DOS RUTAS DE IMPLEMENTACIÓN PARA RIFFANTV

Ten en cuenta la infraestructura actual de RiffanTV:
- El contenedor web actual solo incluye `ffmpeg`, `ffprobe` y `python3` básico (sin GPU, sin `PySceneDetect`, `WhisperX` ni `PyTorch`).
- Ya existe `docker-compose.cinestudio-worker.yml` dimensionado para VPS de **4 vCPU / 8 GiB RAM** con dos servicios (`riffantv-web` + `cinestudio-worker` privado compartiendo `/app/data`).

### RUTA A — Motor V4 ligero dentro de Node + FFmpeg + Gemini (sin servidor ni GPU extra)
Ideal para tener resultados limpios de inmediato en el stack actual:
- Crear un módulo aislado `server/services/cineStudioV4/` sin arrastrar la deuda técnica de los 1,1 MB anteriores:
  - `shotDetector.ts` (~120 líneas): detección real de cambios de plano y frames negros con FFmpeg + caché por película en `/app/data`.
  - `viralClipPipeline.ts` (~250 líneas): Pipeline 1 completo (SRT → selección Gemini → shot snapping → encuadre 9:16 seguro/híbrido → audio original normalizado → subtítulos exactos).
  - `audioFirstRecapPipeline.ts` (~300 líneas): Pipeline 2 completo (SRT → beats Gemini → TTS primero con duración real `ffprobe` + word timings → corte exacto de planos a `exactAudioMs` → mezcla con BGM + ducking → subtítulos 0 drift).
  - `subtitleRenderer.ts` (~150 líneas): único generador `.ass` limpio con tipografía moderna, contorno grueso, palabra activa resaltada y zona segura TikTok/Reels.
  - `qaValidator.ts` (~120 líneas): verificación automática antes de dar el MP4 por bueno.
- Mantener la UI de CineStudio conectada mediante un selector o reemplazo limpio del motor de generación para poder comparar resultados lado a lado hasta retirar el código V3 obsoleto.

### RUTA B — Worker Python/Docker dedicado (Calidad Opus Clip / Cine Real)
Ideal para desplegar en el VPS junto a `docker-compose.cinestudio-worker.yml` (o en un nodo con GPU):
- Añadir un servicio `cinestudio-python-worker` (FastAPI + cola en `/app/data/cinestudio-queue`) con:
  - `PySceneDetect` (cortes de plano profesionales).
  - `faster-whisper` / `whisperX` (alineación palabra a palabra con precisión de milisegundos).
  - `edge-tts` (voces neuronales rápidas con eventos nativos `WordBoundary`, gratis y sin límites pesados).
  - `mediapipe` o `ultralytics` (YOLO-Face ligero CPU/GPU) para reencuadre 9:16 con seguimiento real de caras por plano.
  - Opcional: **Remotion** o FFmpeg + `libass` para render final.
- `riffantv-web` solo crea el job JSON, muestra progreso en tiempo real y sirve el MP4 final desde `/app/data`.
- Inspiración directa de código: `zcbacxc/movie-narrator` (resúmenes) + `mutonby/openshorts` / `ghost1412/shortsflow` (virales).

---

## 6. CRITERIOS DE ACEPTACIÓN OBLIGATORIOS (QA AUTOMÁTICO)

Ningún MP4 generado por CineStudio V4 puede marcarse como "completado" sin pasar estas comprobaciones automáticas con `ffprobe` / `ffmpeg`:

1. **Integridad A/V:** `|videoDurationMs - audioDurationMs| <= 120 ms`.
2. **Sincronización real de subtítulos:** Todo subtítulo tiene `startMs >= 0`, `endMs <= audioDurationMs`, sin solapamientos, y derivado directamente del audio final (`drift <= 50 ms`).
3. **Sin pantallas negras ni planos rotos:** 0 segundos de negro al inicio (`t < 1.0s`) y ningún plano consecutivo < 0,8 s.
4. **Audio sano:** Nivel integrado entre `-16 LUFS` y `-12 LUFS`, sin clipping (`true_peak <= -1.0 dBTP`), sin silencios muertos > 1,5 s.
5. **Formato vertical exacto:** `1080x1920`, `30 fps` constante, `h264 + aac`, `yuv420p`, `+faststart` para reproducción inmediata en móvil/web.
6. **Sin repetición visual:** Ningún plano de la película se reutiliza dentro de la misma parte del resumen.
7. **Coherencia idioma:** Si la app/proyecto está en español o inglés, guion, TTS, títulos de gancho y subtítulos respetan al 100% el idioma elegido.

---

## 7. PLAN DE EJECUCIÓN POR FASES (ORDEN RECOMENDADO)

Cuando ejecutes este prompt, sigue estrictamente este orden y **valida con vídeos reales antes de pasar a la siguiente fase**:

- **Fase 1 (Base común):** Implementar `shotDetector` + caché de planos limpios + `subtitleRenderer` único + `qaValidator` con pruebas unitarias (`node:test`).
- **Fase 2 (Éxito rápido — Clips Virales 9:16):** Implementar el Pipeline 1 con audio original de la película, probarlo sobre una película real y auditar el MP4 resultante frame a frame y oído a oído.
- **Fase 3 (Resúmenes por partes Audio-First):** Implementar el Pipeline 2 (TTS primero → `ffprobe` → corte exacto de planos → subtítulos desde timestamps reales → música con ducking) y verificar 0 ms de desfase en una prueba real de 3 partes.
- **Fase 4 (Limpieza / Upgrade opcional a Worker Python):** Conectar el worker Python (`PySceneDetect` + `WhisperX` + `face tracking`) si se elige Ruta B, y retirar las capas redundantes del monolito V3 antiguo.

---

## 8. INSTRUCCIÓN FINAL PARA EL AGENTE / DESARROLLADOR

1. Antes de escribir código, confirma qué ruta se va a implementar (**Ruta A: Node + FFmpeg limpio** o **Ruta B: Worker Python/Docker**) y por qué fase empezar (**Fase 1+2 Clips Virales** o **Fase 1+3 Resúmenes Audio-First**).
2. Prohibido seguir apilando parches encima de `cineStudioEngine.ts` (274 KB) o `cineStudioProjectService.ts` (325 KB): el nuevo motor V4 debe vivir en módulos pequeños, puros, tipados estrictamente (sin `any`) y con pruebas automatizadas de sincronización.
3. Cada entrega debe probarse generando un MP4 real y verificando duración exacta, ausencia de cortes negros, encuadre y sincronización real entre voz y subtítulos.
