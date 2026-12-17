# RiffanTV — Documento Único de Seguimiento del Plan Maestro

> Documento maestro de seguimiento operativo de recuperación, estabilidad y rendimiento de RiffanTV (`nrahmouni/Naimpelis`).
> Referencia operativa complementaria del despliegue TurboStream/Edge: [`docs/TURBOSTREAM_DOKPLOY.md`](./TURBOSTREAM_DOKPLOY.md).
> Última actualización: 2026-12-16.

## Reglas de estado y honestidad operativa
- **`verificado`**: probado en entorno real con evidencia observable (sin extrapolar muestras pequeñas ni usar HTTP 200 como prueba de vídeo).
- **`implementado sin verificar`**: código, pruebas unitarias/integración y build pasados en local, pendiente de validación real en VPS / móvil / Smart TV física.
- **`en curso`** / **`pendiente`** / **`bloqueado`**.
- **Seguridad**: este documento no contiene contraseñas, tokens, claves de tickets ni URLs privadas de proveedores. Si en sesiones previas se compartieron credenciales del VPS o APIs en texto plano, **deben rotarse fuera del chat** (SSH/panel/variables de Dokploy).

---

## Resumen ejecutivo de prioridades

| Fase | Alcance | Estado actual | Bloqueo / pendiente principal |
|---|---|---|---|
| **P0** | Motor de reproducción universal rápido y estable (Turbo Universal + respaldo legacy 100 % intacto + Smart TV ES5) | `implementado sin verificar` *(local/unitarias/integración: OK; VPS + TV física: pendiente)* | Ejecutar `real_playback_audit.py` en VPS tras Auto Deploy + prueba real en móvil, Samsung Tizen, Android TV y LG webOS + prueba de estabilidad 30 min |
| **P1** | Buscador y catálogo universal unificado (`In Time (2011)` + 35+ títulos + SSE progresivo + deduplicación sin duplicados regionales) | `verificado` *(en local: unitarias 9/9, API/SSE en vivo y Chromium headless)* · *pendiente confirmar en producción con PostgreSQL + TMDB_API_KEY reales* | Confirmar en producción `https://riffantv.duckdns.org` con `TMDB_API_KEY` y PostgreSQL activos |
| **P2** | Rendimiento, estabilidad, feature flags, automatización Edge post-deploy y rollback | `implementado sin verificar` *(scripts y flags probados en local; ejecución en VPS pendiente)* | Ejecutar sincronización post-deploy `edge.py --refresh` + `edge.py --status` + `benchmark.py --rounds` en el VPS |
| **P3** | Mejora de interfaz y experiencia de usuario | `pendiente` | Aplazada deliberadamente hasta cerrar validación en producción de P0/P1/P2 |
| **P4** | Juegos (incluye fallo preexistente `Object.assign` en `public/tv/tv-games.js`) | `pendiente` | Fuera del alcance actual; no tocar hasta completar P0–P3 |
| **Fuera de alcance** | Ollama, Gemma, Riffi, CineStudio Pro | `fuera de alcance` | Sin cambios ni nueva inversión de esfuerzo |

---

## Fase P0 — Reproducción universal rápida y estable

### Problema, evidencia y causa raíz confirmada
- **Evidencia previa en VPS**: en canales TDT multi-variante, Tuliprox (`/hls/...`) respondía `HTTP 200` con vídeo placeholder de error bajo `/cvs/` (no fallo HTTP), rompiendo la reproducción real mientras el health check reportaba `200`.
- **Causas raíz confirmadas**:
  1. Falta de detección/rechazo de rutas placeholder `/cvs/` y promoción automática a Turbo Edge Directo para fuentes autorizadas.
  2. Riesgo de bypass o degradación del motor legacy si el router híbrido no mantenía aislamiento estricto (`turbo_bypass=1`).
  3. Necesidad de endurecer validaciones SSRF / redirecciones / cabeceras (`CRLF` en `Referer` corregido en `sanitizeDirectReferer`) y renovación segura de tickets en sesiones largas.
  4. Recuperación ante bloqueos de arranque, errores de decodificación y ausencia de fotogramas reales sin forzar 1080p en conexiones/dispositivos limitados.

### Archivos modificados / añadidos (P0)
- `server/services/turboFeatureFlags.ts` — flags independientes por motor/función.
- `server/services/turboDirectEngine.ts` — motor Turbo Edge Directo para orígenes autorizados, validación SSRF/redirecciones, saneado estricto de `Referer` (rechaza `\r\n\0`), rechazo de `/cvs/` y tickets sellados con renovación.
- `server/services/turboTransportRouter.ts` — enrutador híbrido que combina Turbo Edge Directo, Tuliprox (cuando es compatible) y failover automático al motor legacy intacto.
- `server/routes/proxies/hlsProxyHandler.ts`, `server/routes/proxies/tsProxyHandler.ts`, `server/routes/proxies/turboStreamProxy.ts`, `server/turboEdgeServer.ts` — integración segura con bypass legacy `turbo_bypass=1`, límites de concurrencia/memoria y métricas reales de entrega.
- `src/components/player/turboPlaybackRecovery.ts`, `src/components/player/useHlsPlaybackEngine.ts` — ABR adaptativo (sin forzar 1080p), detección de congelación/stall/error de decodificación y recuperación automática + métricas de primer fotograma real (`requestVideoFrameCallback`/continuidad).
- `public/tv/tv-player-core.js` — compatibilidad estricta ES5 para Samsung Tizen, LG webOS y Android TV WebView.
- `deploy/turbostream/real_playback_audit.py` — auditoría real de reproducción (primer fotograma, continuidad de audio/vídeo, rechazo de placeholders `/cvs/`).
- `.env.example` — documentación de variables/flags sin secretos.
- `tests/turboUniversal.test.ts` — pruebas automatizadas del motor híbrido, tickets, rechazo `/cvs/` y recuperación.

### Pruebas ejecutadas y resultados honestos
- **Unitarias e integración (local, `vitest`)**:
  - `tests/turboUniversal.test.ts`: **6/6 PASS**
  - `tests/turboStreamRouting.test.ts`: **7/7 PASS**
  - `tests/turboStreamProxy.integration.test.ts`: **6/6 PASS**
  - `tests/turboPlanIntegral.test.ts`: **7/7 PASS**
  - `tests/turboPhaseFinal.test.ts`: **11/11 PASS**
  - `tests/turboRecoveryPolicy.test.ts`: **5/5 PASS**
  - `tests/turboMediaTimeline.test.ts`: **10/10 PASS**
  - `tests/turbostream.test.ts`: **3/3 PASS**
  - `tests/vodFailoverAndDetails.test.ts`: **4/4 PASS**
- **Sintaxis y build**:
  - `node --check public/tv/tv-player-core.js`: **PASS** (ES5 limpio).
  - `python3 -m py_compile deploy/turbostream/*.py`: **PASS**.
  - `compile_applet` + `lint_applet` (`tsc --noEmit && tsc -p tsconfig.server.json --noEmit`): **PASS (0 errores)**.
- **Limitaciones reales (NO verificado aún en este contenedor)**:
  - No se ha ejecutado `real_playback_audit.py` contra el VPS de producción ni contra señales TDT/deportes/VOD en vivo del host real.
  - No se han probado físicamente Samsung Tizen, LG webOS, Android TV ni móvil en red real.
  - No se ha ejecutado la prueba de estabilidad continua de 30 minutos ni medido p50/p95 real de arranque en producción.

### Rollback (P0)
- **Inmediato sin redesplegar**: fijar `TURBOSTREAM_MODE=off` en variables de entorno de Dokploy (o añadir `?turbo_bypass=1` en pruebas puntuales).
- **Retirar contenedor Edge**: `python3 deploy/turbostream/edge.py --remove` (conserva intacto el router y motor legacy de la app).

---

## Fase P1 — Buscador y catálogo universal

### Problema, evidencia y causas raíz confirmadas
- **Síntoma reportado**: buscar `In Time (2011)` no devolvía la película pese a existir en catálogos externos y proveedores activos.
- **Causas raíz confirmadas en auditoría + pruebas en vivo**:
  1. **Fragmentación de buscadores**: `UniversalHomeSearch.tsx`, `CommandSearchModal.tsx`, `useVodCatalogState.ts`, `/api/v1/catalog/search`, `/api/catalog/movies` y `/api/catalog/series` usaban flujos y cachés distintos; además existía caché cliente que memorizaba resultados parciales/vacíos.
  2. **Cortocircuito y pérdida de coincidencias exactas en proveedores warm (`xtreamMultiProviderService.ts`)**: `searchWarmProviderCatalog` compartía un presupuesto global de 85 ms entre `live`, `movies` y `series` (escaneando decenas de miles de canales en vivo primero) y rompía el bucle de películas en cuanto acumulaba coincidencias parciales (`sc >= 180`), descartando la coincidencia exacta `In Time` antes de leerla.
  3. **Duplicados regionales y nombres sin limpiar**: títulos con prefijos `|VO|`, `|NO|`, `|IN|`, `|NL|`, `|IT|` generaban claves de deduplicación distintas, mostrando hasta 6 tarjetas repetidas de `In Time` en el modal de búsqueda.
  4. **Confusión entre existencia y reproducibilidad**: los enlaces sintéticos `bingetrix.sc/watch/{id}` se trataban igual que fuentes reproducibles reales.

### Archivos modificados / añadidos (P1)
- `src/typesMediaAndSports.ts` — añade `CatalogAvailabilityStatus` (`playable | resolvable | catalog_only`) y campos opcionales aditivos.
- `src/shared/universalSearch.ts` — motor compartido de parsing (`cleanQuery`, `correctedQuery`, `explicitYear`, `imdbId`, `tmdbId`, `aliases`, conservación de tokens cortos como `in`), distancia Damerau-Levenshtein, `stripSearchTitleDecorations`, clasificación de disponibilidad real, ranking exact-match-first y deduplicación sin pérdida.
- `src/utils/catalogSearchRank.ts` — delega al motor compartido `src/shared/universalSearch.ts`.
- `server/services/universalSearchService.ts` — motor progresivo en dos fases + SSE (`postgres`, `indexed_catalog`, `warm_providers`, `vest`, `tmdb`, `authorized_vod`, `movidy`, `gnula`, `live_fallback`), coalescing de peticiones concurrentes y prohibición estricta de cachear resultados parciales o degradados.
- `server/routes/universalSearchRoutes.ts` y `server.ts` — endpoints `/api/v1/search/universal` y `/api/v1/search/universal/stream` (SSE sin compresión).
- `server/services/providers/xtreamMultiProviderService.ts` — `searchProviderCatalogsByQuery` con presupuesto independiente por tipo (películas y series antes que live), sin corte prematuro por coincidencias parciales, fallback tolerante a errores tipográficos y exclusión de caché cuando hay truncado.
- `server/routes/catalog/moviesAndBingetrixHandler.ts`, `server/routes/catalog/seriesCatalogHandler.ts`, `server/routes/masterCatalogPublicRoutes.ts`, `server/services/tmdbCatalogHelpers.ts`, `server/routes/providersRoutes.ts`, `server/db/masterCatalogRepository.ts` — delegación unificada al motor universal.
- `src/hooks/useUniversalSearch.ts` — hook progresivo único (SSE con fallback automático a JSON dos fases, caché cliente solo para búsquedas completas y limpieza de `AbortController`/`EventSource`).
- `src/components/home/UniversalHomeSearch.tsx`, `src/components/home/UniversalSearchResultsList.tsx`, `src/components/CommandSearchModal.tsx`, `src/components/catalog/useVodCatalogState.ts` — todas las superficies de búsqueda unificadas con distinción visible `Disponible` vs `Solo catálogo`.
- `tests/universalSearch.test.ts` — 9 pruebas cubriendo `In Time (2011)` en múltiples variantes, 35+ títulos de regresión, SSE progresivo, no-caché de parciales, deduplicación regional, disponibilidad real, coalescing y saturación por distractores.

### Pruebas ejecutadas y resultados reales observados (local, 2026-12-16)
- **Unitarias (`vitest`)**:
  - `tests/universalSearch.test.ts`: **9/9 PASS**
  - `tests/masterCatalogAndIntelligence.test.ts`: **11/11 PASS**
  - `tests/catalogScrapersAndResync.test.ts`: **10/10 PASS**
- **API en vivo (`http://127.0.0.1:3000`)**:
  - `GET /api/v1/search/universal?q=In+Time+(2011)&phase=fast` -> **200**, Rank #1 `In Time` (`playable`).
  - `GET /api/v1/search/universal?q=In+Time+(2011)&phase=full` -> **200**, Rank #1 `In Time` (`playable`); cuando `gnula` agotó timeout en sandbox respondió `complete: false` sin cachear.
  - `GET /api/v1/search/universal?q=El+precio+del+ma%C3%B1ana&phase=full` -> **200**, Rank #1 `In Time` (`playable`).
  - `GET /api/v1/search/universal?q=In+Tiem&phase=full` y `?q=In+Timw&phase=full` -> **200**, Rank #1 `In Time` (`playable`).
  - `GET /api/v1/catalog/search?q=In+Time+(2011)` (68 ms) y `GET /api/catalog/movies?...&query=In+Time+(2011)` -> **200**, Rank #1 `In Time`.
  - `GET /api/v1/search/universal/stream?q=In+Time+(2011)` -> **200 `text/event-stream`** (67 ms), emite `event: batch` (`fast` -> `full` -> `complete: true`) y `event: done`, con `In Time` en posición #1 en todos los lotes.
  - Otros títulos en vivo verificados: `El padrino` (#1 `The Godfather`), `Interstellar` (#1, 111 ms), `Breaking Bad` (#1 serie 2008, 105 ms), `La casa de papel` (#1 serie 2017, 185 ms), `Matrix` (#1, 99 ms).
- **Navegador real Chromium (`playwright-cli` en `http://localhost:3000`, 1440×900)**:
  - Ronda 1 detectó 6 tarjetas duplicadas de `In Time` (`|VO|`, `|NO|`, `|IN|`, `|NL|`, `|IT|`) -> corregido en `stripSearchTitleDecorations` y `searchWarmProviders`.
  - Ronda 2 confirmó visualmente en captura: **una única tarjeta limpia `In Time · 2011 · ★ 6.97 · Disponible`** en posición #1, seguida de `We Live in Time · 2024`, sin duplicados regionales, sin errores de JS/React en consola (únicamente 3 `404` de carátulas antiguas de proveedor en disco caché).
- **Limitaciones reales (sandbox)**:
  - `TMDB_API_KEY` no está definida en este contenedor (`sourceStatus.tmdb = skipped` en local); la resolución directa por TMDB ID / IMDb ID contra la API real de TMDB se verificó con mocks unitarios y debe confirmarse en producción donde `TMDB_API_KEY` y PostgreSQL sí están configurados.

### Rollback (P1)
- Revertir el commit de P1 en Git (no toca el motor de reproducción ni altera el esquema de base de datos; todos los campos nuevos en tipos son opcionales).

---

## Fase P2 — Rendimiento, estabilidad y automatización Edge

### Archivos modificados / verificados (P2)
- `deploy/turbostream/edge.py` — sincronización post-Auto-Deploy con prevalidación (`--refresh`, `--status`, `--remove`) y rollback automático si el nuevo Edge no supera validación.
- `deploy/turbostream/preflight.py` — comprobación previa de requisitos sin exponer secretos.
- `deploy/turbostream/benchmark.py` — verificado `--help` (parámetro correcto: `--rounds`, no `--trials`).
- `deploy/turbostream/real_playback_audit.py` — auditoría de reproducción real con verificación de fotogramas y rechazo de `/cvs/`.

### Estado y limitaciones
- **Local**: `python3 -m py_compile deploy/turbostream/*.py` **PASS**; `--help` validado.
- **VPS**: pendiente ejecutar tras el próximo Auto Deploy exitoso en Dokploy.

---

## Fases aplazadas / notas preexistentes
- **P3 (UI/UX)**: `pendiente` — sin rediseños durante P0/P1/P2.
- **P4 (Juegos)**: `pendiente` — existe un fallo preexistente en `tests/smartTvOptimization.test.ts` (`Object.assign found in tv-games.js`); no pertenece a P0/P1/P2 y no se ha modificado `public/tv/tv-games.js`.
- **Fuera de alcance**: Ollama, Gemma, Riffi y CineStudio Pro no se han modificado.

---

## Próxima acción concreta (validación real en producción y dispositivos)

### 1. En el VPS (SSH tras el Auto Deploy de Dokploy)
Ejecutar este comando seguro (no imprime credenciales ni URLs privadas):

```bash
cd /etc/dokploy/applications/riffan-riffan-8hyrnl/code && \
  python3 deploy/turbostream/edge.py --refresh && \
  python3 deploy/turbostream/edge.py --status && \
  python3 deploy/turbostream/real_playback_audit.py --indexes 1,2,3 --duration 8
```

**Resultado esperado**:
- `edge.py --status` devuelve `"edge_running": true`, `"duplicate_containers_detected": false`, `"same_image": true`, `"version_drift": false`, `"edge_health_http": 200`.
- `real_playback_audit.py` reporta primer fotograma real decodificado, continuidad de vídeo/audio durante 8 s y `0` vídeos placeholder `/cvs/` en los índices probados. Si algún índice falla, anotar su índice y código de motivo sin modificar los umbrales.

### 2. Verificación rápida de buscador en producción (`https://riffantv.duckdns.org`)
- Buscar `In Time (2011)`, `El precio del mañana`, `In Tiem` y `tt1637688` desde el buscador superior y desde `/cine`:
  - Debe aparecer **una única tarjeta `In Time` (2011)** en posición #1 con etiqueta `Disponible` (o `Solo catálogo` si no existe fuente reproducible en ese momento).

### 3. Verificación manual en dispositivos físicos (a completar por el operador)
- Probar arranque, zapping y 30 min continuos de un canal TDT, un evento deportivo, una película y una serie en:
  - Ordenador (Chrome/Safari)
  - Móvil (iOS/Android)
  - Samsung Tizen / LG webOS / Android TV
- Registrar en este documento los resultados reales antes de pasar P0 y P2 a estado `verificado`.

### 4. Higiene de seguridad pendiente
- Rotar fuera del chat cualquier contraseña SSH, token de Dokploy o clave que se haya pegado en conversaciones anteriores.

---

## Actualización 2026-12-17 — Separación de rutas (`/television` vs `/tv`), recuperación VOD y latencia Turbo

### 1. Separación de enrutamiento (`/television` vs `/tv`) — `verificado` (local + Playwright)
- **`/tv`** (y alias `/tv/`, `/tvlg`, `/lgtv`, `/receptor-tv`): reservado en exclusiva para la plataforma Smart TV (`public/tv-receiver.html`, Samsung Tizen, LG webOS, Android TV y navegación con mando).
- **`/television`** (y `/television/:packSlug`, `/en/television`, etc.): nueva ruta canónica de la sección Televisión en directo de la aplicación web y móvil normal.
- **Archivos actualizados**: `src/shared/dedicatedRoutes.ts`, `src/utils/semanticNavigation.ts`, `src/hooks/useDeepLinkRouter.ts`, `src/utils/versionSync.ts`, `server/routes/deepLinkResolver.ts`, `tests/theatricalAndCircuitBreaker.test.ts`.
- **Verificación real en navegador (`playwright-cli`, escritorio `1440×900` y móvil `390×844`)**:
  - Navegación SPA desde `/` al botón `TV`, acceso directo a `/television`, `reload()` y retorno (`goBack()`) conservan `/television` con la interfaz normal.
  - Acceso directo a `/tv` y `reload()` cargan `Riffan TV — Smart TV 1080p (Samsung Tizen & Google TV)` sin colisión con la SPA normal.
  - Barra inferior móvil y barra lateral de escritorio enlazan a `/television`.

### 2. Recuperación e inspección honesta de integraciones VOD (Movidy, Gnula, SeriesMetro, BingeTrix)
- **Nota sobre Git**: no existe carpeta `.git` en este entorno local, por lo que no fue posible hacer `git diff`/`git checkout` automático contra commits antiguos de GitHub; se auditó directamente el código actual y la conectividad real.
- **Correcciones aplicadas**:
  - `src/shared/universalSearch.ts` + `AppWorldsContent.tsx`, `MediaCatalogHub.tsx`, `GlobalVodModals.tsx`: exportación de `extractValidTmdbId` para no corromper IDs propios de proveedores (`prov-tv-*`, `movidy-*`, `gnula-*`).
  - `src/components/MediaDetailsModal.tsx` y `server/routes/detailsAndSubtitles.ts`: resolución automática de ficha, año e idiomas (`ES`, `LAT`, `EN`) vía Movidy/Gnula aunque `tmdbId=0` o no haya `TMDB_API_KEY`.
  - `src/components/player/trackLabelUtils.ts`: restauración en `VodSignalSwitcher` de nombres identificables de integración y servidor (`Movidy`, `GnulaHD`, `SeriesMetro`, `BingeTrix` + `StreamWish`, `VidHide`, `Fastream`, `FileLions`, `FileMoon`, `VOE`, `Byse`, `Vidara`, `VidBuzz`, `VidRock`, `OK.ru`, `Dood`, `MixDrop`).
  - `server/extractors/bingetrixHelpers/movidyScraper.ts`: corregido el parser cuando `<h3 class="item-title">` contiene saltos de línea/espacios antes de `<span>` (`31` tarjetas reales en `?s=In+Time`).
  - `server/extractors/gnulaHelpers/gnulaMirrorsAndParser.ts`, `server/routes/catalog/moviesAndBingetrixHandler.ts`, `server/extractors/bingetrixHelpers/englishStreamExtractors.ts`, `server/extractors/bingetrixMovidy.ts`, `server/routes/streamExtractHelpers/catalogMediaExtractor.ts`: reordenado de mirrors vivos de Gnula (`ww3.gnulahd.nu` primero), fallback de catálogo Movidy+Gnula (`71` películas en `/api/catalog/bingetrix` sin doble `/api/img-proxy`), gate anticipado en Wave 2 para no ahogar pistas `ES`/`LAT` disponibles cuando otros hosts expiran, y presupuesto independiente para `VidBuzz`/`VidRock`.
- **Estado real medido desde este contenedor**:
  - **Movidy (`movidy.work`)**: `verificado` en vivo (catálogo, búsqueda `In Time (2011)`, ficha, selección `Castellano`/`Latino` y manifiesto `#EXTM3U` real en ~296 ms).
  - **Gnula (`ww3.gnulahd.nu` / `gnula.life`)**: catálogo (`50` películas) y metadatos vivos; desde la IP del contenedor su endpoint `wp-json/gnrd/v1/player` devuelve `langs: []` por filtrado/protección externa.
  - **SeriesMetro (`www3.seriesmetro.net`)**: parser verificado en unitarias; desde la IP del contenedor responde Cloudflare `403` (`Just a moment...`).
  - **BingeTrix (`bingetrix.sc`)**: ficha HTTP `200`; desde la IP del contenedor los hosts embebidos (`vidsrc.buzz`, `screenfetch4.cyou`, `vidrock.net`) agotan tiempo de espera. Pendiente validar estas tres fuentes directamente desde la IP residencial/VPS de producción.

### 3. Latencia de manifiesto Turbo, auto-degradación, `real_playback_audit.py` y `edge.py`
- `server/routes/proxies/turboStreamProxy.ts`: eliminado el `await` bloqueante al playlist hijo en el arranque de maestros HLS directos (el precalentamiento de variantes e `init` fMP4 queda asíncrono); ampliado el caché de sondeo reciente de `8 s` a `60 s` y acotado el sondeo inicial a `1600 ms`.
- `server/services/turboTransportRouter.ts`: degradación automática a `node-legacy` (`degradedRoute`) cuando la latencia EWMA de una ruta supera `2800 ms` tras `>= 3` muestras.
- `deploy/turbostream/real_playback_audit.py`: reescrito `DECODE_PROBE_NODE` en una sola pasada de `ffmpeg` (`-vf showinfo,blackdetect=d=1.5:pix_th=0.10`) para medir la latencia real al primer fotograma decodificado (`ttff_ms`), resolución y canales de audio sin procesos `ffprobe` separados.
- `deploy/turbostream/edge.py`: `auto_refresh()` pospone el reinicio de Edge si hay emisiones activas (`edge_active > 0`) para no cortar usuarios en directo.

### 4. Comprobaciones locales tras el último cambio
- `npx vitest run tests/theatricalAndCircuitBreaker.test.ts tests/universalSearch.test.ts tests/integrationsAndTurboLatency.test.ts tests/turbo*.test.ts`: **11 archivos / 80 tests PASS**.
- `python3 -m py_compile deploy/turbostream/real_playback_audit.py deploy/turbostream/edge.py`: **PASS**.
- Pendiente únicamente en VPS de Contabo tras desplegar: ejecutar `edge.py --refresh`, `real_playback_audit.py --indexes 1,2,3,36 --duration 8` y confirmar Gnula `gnrd`/SeriesMetro/BingeTrix desde esa IP.


## 17 de diciembre de 2026 · Recuperación sobre c343c22e y PR #18 (555552bd)

Las mediciones de esta sección sustituyen las conclusiones de disponibilidad de las notas previas. En el VPS faltaba TMDB_API_KEY. Las consultas completas de Nocturno e In Time (2011) agotaron el tiempo de PostgreSQL, omitieron TMDB y el feed VOD y devolvieron resultados del índice y otros proveedores. In Time apareció primero sin ID TMDB. Nocturno (2026, 292741) figuraba disponible, pero la ficha devolvía 404. La única fila de episodio en PostgreSQL llevaba seededFromIndex. Se eliminó la generación de esas filas sin borrar datos antiguos.

| Caso | Evidencia y estado |
|---|---|
| Rutas | Verificado en producción antes del cambio con Chromium a 1366 y 390 px, acceso y recarga de /television y /tv, con 0 y 13 scripts bajo /tv/ respectivamente. En local se corrigió la colisión con tvpair=1 y el alias /receptor-tv. |
| Buscador y series | Cuatro regresiones fallaron antes y pasaron después. La ficha recupera referencias del catálogo y episodios explícitos si falla TMDB. Una página de catálogo por sí sola ya no acredita reproducción. |
| Gnula | Verificado en local con metadatos reales de Nocturno, temporada 1 y episodios 1 a 8. Reproducción pendiente. |
| Movidy | La ficha de Nocturno devolvió Array en los campos de vídeo. Bloqueada esa opción. Se evita mezclar episodios si no se identifica el solicitado. |
| SeriesMetro y BingeTrix | Conservación de referencias en búsqueda. Reproducción pendiente de confirmación. |
| TDT y Edge | Antes del cambio, 1 par de pruebas de 6 s del índice 1 sobre 105 rutas live-hls public-authorized. Predeterminada 7851 ms al primer fotograma decodificado, 960×540, 6 s de vídeo. Legacy 26352 ms, timeout tras 2,48 s de vídeo. Sin identificación visual ni atribución de motor. No extrapolar. |
| Deportes y dispositivos físicos | Pendientes. |
| HLS y MP4 | Chromium local con vídeo sintético 320×180 y audio, una observación por tamaño. Desde asignación de fuente hasta callback de presentación, MP4 1857/126 ms y HLS 2107/1322 ms a 1366/390 px. No son tiempos de clic de producción. |
| Automatización y recursos | En curso. Se guardaron imágenes y configuración privada previa en el VPS. Ante regresión, restaurar la imagen etiquetada riffan-recovery:before-c343c22 y la instantánea de Edge. Sin migraciones. |

Validación local de la rama con 102 pruebas en 19 archivos Vitest. La auditoría FFmpeg mide avance, huecos PTS, vídeo estático y errores en una pasada. El muestreo opcional --headers abre una petición adicional. No acredita la ruta del decodificador ni la sincronía percibida.

### Despliegue 653d38e4 · 03:22 UTC

Dokploy construyó aa88fea0. Swarm confirmó completed. Edge sincronizado con la misma imagen, mapa y configuración, con respuesta 200 en la comprobación directa. La comprobación inicial de Edge tuvo un timeout. GitHub confirmó la fusión de #18. Nocturno pasó de 404 a una temporada con episodios 1–8 en la API pública. En Chromium se vio una tarjeta In Time y la lista de eventos deportivos. El primer intento de abrir la serie agotó el tiempo de arranque. La 1 y Antena 3 agotaron la espera de la interfaz. La 2 registró un único fotograma a 21575 ms, 1280×720, una espera y audio silenciado. No se acredita reproducción estable. Se interrumpió la serie de arranques en frío para reducir carga en el VPS.

Se observaron 90 respuestas 401 en dos minutos. Corrección posterior en fetchTmdbJson para omitir consultas sin clave, con 16 pruebas en 3 archivos y compilación del servidor. Se conserva el acceso a las fuentes existentes.

### Despliegue 6a088e17 y recuperación

Swarm completó la actualización, Edge coincidió con la imagen y respondió 200. Después se observaron timeouts del healthcheck de 4 s y un reinicio de la tarea por unhealthy, sin OOM. Chromium mostró pantalla negra en La 1 y la prueba de La 2 quedó interrumpida por el reinicio. Se detuvo la carga y se restauró el código servidor de 653d38e4 por precaución. No se ha aislado causalidad.

Ajuste de cliente para directo, compilación Vite y 42 pruebas en 7 archivos. Se adelanta la descarga del reproductor al abrir TV. Se elimina el GET parcial al enfocar una fila y se cancela la preparación pendiente al pulsar. La preparación de vecinos espera al primer fotograma presentado o al evento playing sin soporte de callback. Validación de velocidad pendiente.

### Recuperación TDT, WebGL y Failover en Directo (verificación local Chromium)
- **Bloqueo principal aislado y corregido**: `src/components/player/WebGlVideoEnhancerCanvas.tsx` ejecutaba `gl.readPixels` síncrono en el bucle de arranque (`GPU stall due to ReadPixels`), carecía de detección de WebGL por software (`SwiftShader`/`llvmpipe`) y su detector `low_fps` ignoraba congelaciones `>= 320 ms`. Se eliminó `gl.readPixels`, se derivó inmediatamente a nativo ante renderizadores por software y se ajustó el fallback por fotogramas lentos. Complementariamente, `src/components/player/useCinemaPlatformApis.ts` difiere `1500 ms` la primera lectura Ambilight y la desactiva si supera `14 ms`.
- **Ranking TDT y feedback `HTTP 424`**:
  - `server/routes/iptv.ts` (`sortTdtTracksForProfile` y `reprioritizeCachedTdtPayload`) prioriza ahora el estado vivo más reciente de `channelHealthMonitor` frente a salud cacheada obsoleta, penaliza señales `degraded`/con fallos recientes (`-8500`/`-4000`), incluye CDN oficiales (`otteravision.com`, `ottera.tv`, `lovetv.es`, `samsung.wurl.tv`, `plex.tv`) en `isNativeTdt` y evita que pistas Xtream sin verificar desplacen señales verificadas `up` en TDT.
  - `server/services/providers/xtreamMultiProviderService.ts` registra `failed: true` en `channelHealthMonitor` ante cualquier fallo de manifiesto de reproducción (`HTTP 424`), evitando reintentos de 5–7 s sobre la misma señal muerta.
- **Selector y failover cliente (`src/hooks/playback/liveBackup.ts`, `hlsHealthWatchdog.ts`, `useLiveAndQueuePlayback.ts`, `useTrackAndQueuePlayback.ts`)**:
  - `preferRecentLive` normaliza URLs y evalúa `status === 'down'`, `'degraded'`, `failCount` y `qoeFailures` **antes** del bonus de prioridad, evitando elegir señales con fallos recientes.
  - `rankLiveBackups` deduplica por URL normalizada y desenvuelta (`sourceUrl` y `resolvedStreamUrl`, incluyendo la pista actual y variantes `/api/hls-proxy` o `?remux=1`) para no reintentar la misma URL bajo otro nombre.
  - `chooseLiveBackup` selecciona de inmediato la alternativa directa disponible en el lote (y acota el sondeo previo si hay una alternativa directa posterior) sin esperar `2000 ms` por un proxy bloqueado.
- **Pruebas unitarias (`vitest`)**: `playbackRecoveryAndPriority.test.ts`, `reliableStartup.test.ts`, `productionHardening.test.ts`, `channelBenchmarkAndPriority.test.ts`, `turboUniversal.test.ts`, `recoveryContracts.test.ts` y `playbackFailureState.test.ts` PASS (68/69 en conjunto; el único fallo es el preexistente `Object.assign` en `public/tv/tv-games.js`, congelado fuera de alcance).
- **Mediciones locales en Chromium (`http://127.0.0.1:3000/television`, `1440×900`, perfil limpio por defecto)**:
  - **La 1 (`tdt-la1`)**: primer fotograma en `1631–1696 ms` (frente a `22.6–72.9 s` previos), `1280×720`, avance continuo, `0` avisos `ReadPixels` y `0` errores de consola.
  - **La 2 (`tdt-la2`)**: `1907 ms`, `1280×720`, avance continuo (`lge-lgla2.otteravision.com`).
  - **Zapping `La 1 -> La 2`**: `943 ms` (`1280×720`).
  - **Telecinco**: tras registrar un primer `424` en `vod-4k/397601`, promovió automáticamente `vod-4k/397602` y arrancó en `1322 ms` (`960×540`, audio activo).
  - **Cuatro**: `3325 ms` (`1920×1080`, avance continuo, audio activo). **laSexta**: `3901 ms` tras democión `424` (`1920×1080`, avance continuo). **FDF**: `4879 ms` (`1920×1080`). **Boing**: `10887 ms` (`1920×1080`, audio activo).
  - **Observación parcial / pendiente**: **Antena 3** fue intermitente (`6709 ms` `1920×1080` en una ejecución, sin decodificar en `11 s` cuando `shark-pro`/`90.163.85.113` devolvió `424`/saturación), y **Neox**, **Nova** y **Divinity** (que dependían de `90.163.85.113:8093`) no entregaron fotograma en `11 s` en pruebas locales secuenciales. Sigue pendiente validar reproducción y Smart TV física / Contabo VPS tras desplegar.

