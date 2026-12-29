# CineStudio V5 — Checklist operativa QA (antes y después de desplegar)

> Ejecutar en `/root/Naimpelis`. Comandos reales del repo: `npm run lint` (`tsc --noEmit && tsc -p tsconfig.server.json --noEmit`), `npx tsx --test` para los tests de `server/services/cineStudioV4/` (están escritos con `node:test`), `npm run test` (vitest). ffmpeg/ffprobe 5.1.9 en el contenedor. Ningún MP4 se marca como listo sin pasar el QA del maestro §9.

---

## 0. Antes de tocar nada (lectura de estado)

- [ ] `git status` limpio (sin cambios no commiteados en docs que vayamos a sobrescribir).
- [ ] Variables del contenedor `riffan-riffan-8hyrnl`: `CINESTUDIO_V4_ENABLED=1`, `CINESTUDIO_ROLE=web`, `CINESTUDIO_WORKER_MODE=inline`, `CINESTUDIO_V4_PYTHON=/usr/bin/python3`, `CINESTUDIO_V4_ANALYZER=/app/sourceAnalyzer.py`. `CINESTUDIO_V4_WHISPER_MODEL` no definido (whisper remoto `cinestudio-whisper`, small, sin healthcheck).
- [ ] Python 3.11 con `cv2`+`numpy`; **sin** `faster_whisper` ni `scenedetect`.
- [ ] Proveedores IA: `AMD_TOKENLAB_API_KEY`, `NVIDIA_NIM_API_KEY`, `GROQ_API_KEY` (sin `GEMINI_API_KEY`).

---

## 1. Antes de desplegar — calidad de código y tests

| Paso | Comando | Criterio de aceptación |
|---|---|---|
| 1.1 Tipado estricto | `npm run lint` | `tsc --noEmit` y `tsc -p tsconfig.server.json --noEmit` salen con código 0, sin `any` nuevos ni errores de tipos. |
| 1.2 Tests V4 (node:test vía tsx) | `npx tsx --test server/services/cineStudioV4/routes.test.ts` | Pasa: propiedad, config por defecto, script/matches, ZIP, métricas, overrides, rango de media. |
| | `npx tsx --test server/services/cineStudioV4/pipeline.test.ts` | Pasa. |
| | `npx tsx --test server/services/cineStudioV4/render.test.ts` | Pasa. |
| | `npx tsx --test server/services/cineStudioV4/source.test.ts` | Pasa. |
| | `npx tsx --test server/services/cineStudioV4/sourceAudioPerformance.test.ts` | Pasa. |
| | `npx tsx --test server/services/cineStudioV4/performance.test.ts` | Pasa. |
| 1.3 Tests frontend (vitest) | `npx vitest run src/components/cinestudio/StudioV4Panel.test.tsx` | Pasa. |
| 1.4 Build servidor | `npm run build` (o al menos `tsc -p tsconfig.server.json --noEmit`) | Sin errores de compilación del servidor. |

---

## 2. Smoke de fuente (bloqueante hoy — maestro §1.2/§4.1)

El problema n.º1 de V4 es que no sale ningún MP4 (`prepareSource`). Verificar antes de desplegar:

### 2.1 Fuente interna real (VOD del backend)
```bash
# 1) Probe del fichero entero (esperado: 10528 s, ~39.9 GB, 30.4 Mbps)
ffprobe -v error -show_format -show_streams "http://127.0.0.1:3000/api/providers/vod/shark-pro/543765.mkv?raw=1"

# 2) Acceso aleatorio con -ss (debe resolver en ~14 s, no descargar 40 GB)
time ffprobe -v error -ss 1800 -t 5 -show_format -show_streams "http://127.0.0.1:3000/api/providers/vod/shark-pro/543765.mkv?raw=1"

# 3) Soporta Range (descarga selectiva por ventanas SRT)
curl -sI -H "Range: bytes=0-1023" "http://127.0.0.1:3000/api/providers/vod/shark-pro/543765.mkv?raw=1" | grep -iE "accept-ranges|content-range|content-length"
```
Criterio: `duration ≈ 10528`, `width/height` coherente, `-ss 1800` devuelve rápido, `Accept-Ranges: bytes` presente.

### 2.2 HLS de Movidy (ruta principal rota hoy)
```bash
# El endpoint devuelve success:true pero el streamUrl da HTTP 424 "Upstream HTTP 404"
curl -s "http://127.0.0.1:3000/api/extract/stream?title=The+Godfather&year=1972&preferLang=ES&prefetch=1"
# Luego:
curl -s -o /dev/null -w "%{http_code}" "<streamUrl devuelto>"   # esperado 424 hoy
```
Criterio: documentar que el HLS está caído; el motor V5 debe hacer fallback automático al VOD interno sin quemar la ventana.

### 2.3 Whisper remoto (salud sin healthcheck)
```bash
curl -s -o /dev/null -w "%{http_code}" <cinestudio-whisper endpoint>
```
Criterio: responde; si no, V5 usa fallback proporcional por sílabas con `timingEstimated` y lo marca para QA.

---

## 3. Verificación del MP4 generado (ffprobe + ffmpeg)

Ejecutar sobre cada `output.mp4` del job (ruta: `/api/cinestudio/v4/projects/<id>/items/<itemId>/video` o fichero local `<folder>/<file>.mp4`):

### 3.1 Contenedor y códecs (maestro §9 #5)
```bash
ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,width,height,avg_frame_rate,r_frame_rate,pix_fmt,nb_frames,duration,start_time -of json <file.mp4>
ffprobe -v error -select_streams a:0 -show_entries stream=codec_name,sample_rate,duration,start_time -of json <file.mp4>
ffprobe -v error -show_entries format=duration,size,bit_rate -of json <file.mp4>
```
Criterio de aceptación:
- `width=1080`, `height=1920`
- `codec_name=h264`, `pix_fmt=yuv420p`
- `avg_frame_rate=30/1` y `r_frame_rate=30/1`
- `codec_name=aac`, `sample_rate=48000`
- `format_name` con `+faststart`: `moov` antes de `mdat` en los primeros 128 KB (verificar con `ffprobe` o `xxd`/`od` sobre los primeros bytes; `qa.ts` lee los primeros 131072 bytes y busca `moov` antes de `mdat`)
- `||video duration − audio duration|| ≤ 120 ms` y `|start_video − start_audio| ≤ 0,05 s`

### 3.2 Calidad técnica (qa.validate)
```bash
ffmpeg -v error -i <file.mp4> -af "loudnorm=I=-14:TP=-1.8:LRA=11:print_format=json" -f null - 2>&1 | grep -E "input_i|input_tp"
```
Criterio:
- `−16 ≤ LUFS ≤ −12` (qa acepta `|input_i + 14| ≤ 1,5`, es decir −15,5 .. −12,5)
- `true_peak ≤ −1 dBTP` (`input_tp ≤ −1`)
- Sin silencios muertos > 1,5 s (revisar waveform/manual)

### 3.3 Negro, congelados y cortes (qa.validate usa crop central — ampliar en V5 a frame completo)
```bash
ffmpeg -v error -i <file.mp4> -vf "crop=900:300:90:714,scale=180:60,blackdetect=d=0.25:pix_th=0.05,freezedetect=n=-55dB:d=3.5" -f null - 2>&1 | grep -E "black_start|freeze_start"
```
Criterio:
- 0 segundos de negro al inicio (`t < 1 s`)
- Ningún plano consecutivo < 0,8 s
- Sin congelados > 3,5 s
- (V5: extender blackdetect/freezedetect al frame completo, no solo el centro)

### 3.4 Drift contra matches.json
```bash
# comparar durationMs del report vs matches.json y audio real
ffprobe -v error -show_entries format=duration -of csv=p=0 <file.mp4>
```
Criterio: `|videoMs − audioMs| ≤ 120 ms` y `drift ≤ 50 ms` contra `matches.json` (pipeline §B.4 / maestro §9 #1).

### 3.5 Durabilidad del entregable
- Fichero MP4 se abre desde el final (faststart) sin reindexar.
- `report.ok === true` y `errors` vacío en `/api/cinestudio/v4/projects/<id>/items/<itemId>/quality`.
- `durationMs` dentro de `[minMs, minMs + 2000]` donde `minMs = partDurationSec×1000` o `clipDurationSec×1000`.

---

## 4. Revisión humana (audio, subtítulos, encuadre)

Como espectador de TikTok (9:16, móvil):

| Check | Qué revisar | Criterio |
|---|---|---|
| Hook 0–3 s | Primer frame y primeros 3 segundos | No es negro ni gris plano; arranca en la acción más fuerte; sin presentación/saludo. |
| Audio y voz | Escuchar con auriculares | Narración clara, −14 LUFS; BGM bajo con ducking al hablar; sin cortes a mitad de frase; pausa/respiración entre beats. |
| Subtítulos | Activar en el reproductor | 2–4 palabras por bloque, ≥ 44 px, zona `y ∈ [58 %, 80 %]`, sin solaparse, sincronizados con la voz (0 desfase acumulado), karaoke palabra a palabra si aplica. |
| Encuadre | Reproducir en vertical 9:16 | Sujeto centrado (TRACK/SPLIT/GENERAL), no franja 16:9 sobre fondo borroso; micro-zoom 1,0→1,06 por plano; fundido ≤ 90 ms entre planos de un mismo beat. |
| Ritmo | Ver el corte completo | 60–90 s de recap; 15–35 s de clip; cortes 1,5–2,5 s en zonas rápidas; sin planos negros ni congelados. |
| Bucle y música | Escuchar el fondo | Sin bucle audible cada 28 s (música actual de 28,03 s es defecto); fade-in/fade-out correctos. |
| Idioma | Leer copy, título, subtítulos | 100 % coherente con `preferLang` (es/lat/en/vose). |
| Artefactos de auditoría | Abrir `script.md`, `script.json`, `matches.json` | Presentes, `matches.json` con `beats[{beatId, narration, audioMs, shots[], visualIntent, usedSource, gapsMs}]`, versión `v4.1`/`schemaVersion 4.0`. |

---

## 5. Después de desplegar — smoke end-to-end

| Paso | Comando / acción | Criterio |
|---|---|---|
| 5.1 Config V4 | `curl -s -H "x-api-key: $(cat ...)" http://127.0.0.1:3000/api/cinestudio/v4/config` | `{ "enabled": true }`. |
| 5.2 Crear job | POST `/api/cinestudio/v4/projects` con payload real (ver CINESTUDIO_V5_SPEC §C) | 201, `status: 'idle'`, `progress: 0`. |
| 5.3 Generar | POST `/api/cinestudio/v4/projects/<id>/generate` | `status: 'queued'|'running'`. |
| 5.4 Poll | GET `/api/cinestudio/v4/projects/<id>/status` hasta `completed` o `incomplete` | `progress: 100`; si `incomplete`, revisar `items[].error`. |
| 5.5 Verificar MP4 | Descargar `.../items/<itemId>/video` y aplicar §3 | `report.ok === true`, todos los criterios de §3.1–3.5. |
| 5.6 Artefactos | GET `.../script`, `.../script.json`, `.../matches`; GET `.../zip` | Todos devuelven 200; ZIP contiene mp4, png, script.md/json, matches.json, copy.txt. |
| 5.7 Revisión humana | §4 sobre el MP4 descargado | Aprueba hook, audio, subtítulos, encuadre, ritmo, idioma. |

**Regla de despliegue:** no marcar un job como completado si no pasa el QA automático (§9 maestro) y la revisión humana de §4.
