# Estado de las 100 mejoras — Naimpelis

Última actualización: 2027-01-02 (cierre de oleada 7 + despliegue en producción)

## Resumen general

| Oleada | Mejoras | Tema | Estado |
|--------|---------|------|--------|
| 1 | 1-10 | Rendimiento frontend (code-splitting 3D, fuentes, lazy imgs, memo, virtualización, debounce, RUM) | ✅ COMPLETA y en main (`d17d0559`) |
| 2 | 11-20 | Streaming/servidor (HLS watchdog, DNS cache, keep-alive, range proxy, circuit-breaker) | ✅ 19/20 — mejora 20 resuelta vía `dvbLiveSessionStore` reaper propio |
| 3 | 21-30 | API/servidor (Zod, rate limiting, compresión, pagination, ETag, timeouts, health, shutdown, logging, pools) | ✅ COMPLETA (ver commits oleadas 3-5) |
| 4 | 31-40 | Seguridad & endurecimiento (CSP, room validation, ENV fail-fast, cookies, anti-enum, path traversal, CSRF) | ✅ COMPLETA |
| 5 | 41-50 | UX base (skeletons, empty states, micro-transiciones, toasts, focus trap, theme parity, TV 10-foot, onboarding) | ✅ COMPLETA (onboarding incluido en `fabd9269`) |
| 6 | 51-60 | Accesibilidad (contraste AA, aria-live, roles, player keyboard, reduced-motion, alt texts, tap targets, focus order, rem, axe-core) | ✅ COMPLETA (`fabd9269`) |
| 7 | 61-70 | Buscador & descubrimiento (fuzzy, unified search, history, related, filters URL, surprise-me, dedupe, empty trending, voice, indexed) | ✅ COMPLETA (`3f010469`, `90df1734`, `d56deff5`, `60ce46ca`) — desplegada y verificada en prod |
| 8 | 71-80 | Juegos & experiencias (lazy assets, save progress, HUD responsive, multiplayer reconnect, audio mute, visibility pause, leaderboards, input mapping, cover fallback, smoke tests) | ✅ COMPLETA (`dd1343ec` en main — verificado: `src/games/{saveProgress,inputMapping,leaderboard,useGamePageVisibility}.ts`, `src/audio/useGameAudioMute.ts`, 13/13 smoke) |
| 9 | 81-90 | SEO, PWA & Smart TV (meta/OG, manifest, SW, sitemap, JSON-LD, perf budget, Tizen/webOS, DIAL, offline fallback, asset hashing) | 🔶 9/10 — `232d91b5`: OG+Twitter, JSON-LD estático+dinámico, robots, sitemap, shortcuts, SW offline. Falta DIAL (89, prioridad baja) |
| 10 | 91-100 | QA, tests & resiliencia (node:test→vitest, regression suite, contract tests, load/chaos test, complexity lint, coverage, E2E boot, runbook, admin health panel) | ⬜ PENDIENTE (mapeo hecho: 16 archivos node:test por migrar, coverage/complexity/runbook faltan, health backend completo) |

## Detalle oleada 7 (61-70) — cerrada el 2027-01-02

| # | Mejora | Implementación | Estado |
|---|--------|----------------|--------|
| 61 | Búsqueda fuzzy (subsequence match) | `src/utils/fuzzySearch.ts` + `tests/fuzzySearch.test.ts` (6/6) | ✅ `3f010469` |
| 62 | Juegos en búsqueda global | Sección juegos en `CommandSearchModal` (matcher `gameMatchesQuery` sobre `HALLMARK_GAMES`) + wiring `onSelectGame`: `AppDiscoveryModalsGroup → AppGlobalModalsLayer → AppWorkspaceModalsBridge` (`setForcedOpenGame` + `setIsInActiveGame` + `enterWorld('juegos',{withPortal:true})`) | ✅ `d56deff5` |
| 63 | Histórico local persistido | `src/store/searchHistory.ts` (Zustand manual persistence, máx 20, migración legacy `naimcine_recent_searches_v1`) | ✅ `3f010469` |
| 64 | Sugerencias "related" | Ya existían en `MediaDetailsModal`/`MediaDetailsSections` (verificado) | ✅ |
| 65 | Filtros compartibles por URL | `useVodCatalogState`: `?cineGenre=&cineSort=` con `replaceState`, validación contra `MOVIE_GENRES`/`MOVIE_SORT_OPTIONS`, hydrate síncrono una vez al entrar en cine | ✅ `d56deff5` + fix `60ce46ca` |
| 66 | Sorpréndeme con semilla diaria | `SurpriseMeModal`: `getDailySeed()` (hash de fecha) + nonce de sesión; botón en `CommandSearchModal` (vacío + barra inferior) | ✅ `d56deff5` |
| 67 | Deduplicación de resultados | `mergeAndRankCatalogResults` + dedupe por id en `trendFallback` y secciones | ✅ `d56deff5` |
| 68 | Resultados vacíos con trending | Fallback con recomendaciones "Para ti" o catálogo local deduplicado + chips de ideas | ✅ `d56deff5` |
| 69 | Búsqueda por voz | `src/hooks/useVoiceSearch.ts` (Web Speech API, `errorCode` estable para i18n, `abort` al cerrar el modal), botón mic desktop+móvil, interim transcript, errores es/ca/en | ✅ `d56deff5` + fix `60ce46ca` |
| 70 | Búsqueda indexada en servidor | `/api/v1/discovery/search` (`riffanDiscoveryRoutes`) + debounce 250ms en `CommandSearchModal` + 180ms en discovery | ✅ verificado |

**Correcciones de revisión (reviewer, `60ce46ca`):** fuga de micrófono con modal cerrado (mount sticky de `useOpened` → `abort` al cerrar), i18n de errores de voz (clave `errorCode` + `pickLang`), validación cruzada de géneros movies/series (`crime`/`mystery` retirados del parser), `cineTab` eliminado (feature muerta), hidratación síncrona anti reescritura transitoria de URL.

**Producción (verificado 2027-01-02):** `RIFFAN_DISCOVERY_AI_ENABLED=true` en Dokploy, deploy `F52ZJUJBRK66ScdkpwUrv` done + healthy. `GET /api/v1/discovery/search?q=ciencia ficcion tipo interstellar` → `aiEnabled:true`, `aiProvider:groq`, 19 resultados, Interstellar #1.

## Mejora 20 (sesiones DVB zombis) — resuelta

`dvbLiveSessionStore.ts` tiene su propio reaper (`dvbSessionReaper`, intervalo con `setInterval().unref()`): mata con SIGKILL las sesiones `dead` o con >45s (`DVB_SESSION_IDLE_MS`) sin acceso, purga el directorio de sesión, y además detecta playlists HLS estancadas (mtime >45s) reportando `streamStabilityTracker`. No requiere coordinación extra con `hlsHealthWatchdog.sweep()` (ese cubre sesiones HLS de otros planos).

## Detalle oleada 9 (81-90) — cerrada 2027-01-02 (`232d91b5`)

| # | Mejora | Implementación | Estado |
|---|--------|----------------|--------|
| 81 | Meta tags/OG/Twitter | `index.html`: `og:image/type/site_name` + `twitter:card/title/description/image` | ✅ |
| 82 | Manifest enriquecido | `public/manifest.webmanifest`: shortcuts Directo/Cine/Juegos | ✅ |
| 83 | SW caché + push | SW servido por `systemMiscRoutes`: app-shell precache, push intacto vía `importScripts('/sw-push.js')` | ✅ |
| 84 | robots + sitemap | Rutas `/robots.txt` y `/sitemap.xml` en `systemMiscRoutes` (9 URLs, caché 1h, antes del catch-all) + `public/robots.txt` | ✅ |
| 85 | JSON-LD | Estático WebSite+Organization en `index.html`; dinámico `src/utils/seoJsonLd.ts` inyectado por `MediaDetailsModal` (Movie/TVSeries+VideoObject), 5 tests jsdom | ✅ |
| 86 | Perf budget | Ya existía: `tests/perf/bundleAndAssetsBudget.test.ts` (chunks, entry <1.1MB, vendor-react <350KB) | ✅ |
| 87 | Tizen | Ya completo: `config.xml`, generador dinámico, workflow `.wgt`, tests | ✅ |
| 88 | webOS | Ya completo: `appinfo.json`, generador por tiers, workflow `.ipk`, runtime detection | ✅ |
| 89 | DIAL | No implementado (prioridad baja; requiere endpoints `/dial/apps` XML + CORS) | ⬜ |
| 90 | Offline + hashing | `public/offline.html` standalone; SW navegación red-first → `/offline.html`; cache-first `/assets/` hasheados | ✅ |

**Riesgos gestionados:** el SW nuevo convive con `sw-push.js` (importScripts); los workflows Tizen/webOS borran `sw.js` del payload nativo (correcto, las apps nativas no usan SW); `og:image` apunta a `/pwa-512x512.png` existente.

## Próximos pasos

1. **Oleada 10 (91-100)** — QA/tests/resiliencia: migrar 16 archivos `node:test`→vitest, coverage v8, complexity lint, regression suite, contract tests, runbook.
2. **Mejora 89 (DIAL)** — opcional, solo si hay partners TV.
3. **Despliegue** de `232d91b5` en Dokploy cuando Naim lo confirme.