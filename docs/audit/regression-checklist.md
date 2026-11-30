# RiffanTV v2 — Checklist de Regresión Bloqueante y Baseline

Este checklist define los flujos críticos e invariantes arquitectónicos que **no pueden romperse** en ninguna fase del rediseño (Fases 0–8).

## Limitación del Entorno de Ejecución (Contenedor)
- El contenedor actual dispone de `node` y `bun`, pero **no** tiene instalados binarios de navegador (`chromium` / `playwright`) ni JDK/Android SDK.
- Por ello, las pruebas automatizadas en este entorno verifican contratos DOM/JSDOM, lógica de rutas, WebSockets/SSE, validación TypeScript estricta (`tsc --noEmit`), bundle Vite y endpoints HTTP en tiempo de ejecución; las capturas de Lighthouse/Playwright sobre Chromium real deben ejecutarse en CI o workstation con navegador instalado (`npx lhci autorun`).

---

## Flujos Bloqueantes (DoD Obligatorio por Fase)

### 1. Modo Solitario, Watch Party y Enlaces Dedicados
- [ ] Entrar en `/`, `/cine`, `/directo`, `/futbol`, `/musica`, `/juegos`, `/kids` abre en `sessionMode = 'solo'` sin crear ni unir sala WS automáticamente hasta acción social explícita.
- [ ] Rutas de sala `/{4chars}`, `/s/{id}` y `/?room={id}` resuelven Watch Party con entrada, PIN opcional, chat en vivo y sync WebSocket (`roomHub` + `roomPubSubBridge`).
- [ ] Acción social explícita ("Ver con amigos", "Jugar con amigos", "Crear sala") realiza upgrade in-place a `sessionMode = 'party'` sin perder reproducción activa ni historial.
- [ ] Subrutas dedicadas (`/cine/movie/{id}`, `/cine/serie/{id}/s/{s}/e/{e}`, `/directo/{channelSlug}`, `/futbol/{matchSlug}`, `/musica/{kind}/{id}`, `/juegos/{gameSlug}`, `/tv/{channelSlug}`, `/kids/{itemId}`) restauran vista y contexto en cold boot y `popstate`.

### 2. Push en Tiempo Real (SSE) y Health Probe
- [ ] `GET /api/events/stream` emite `heartbeat`, `scores:update`, `football-board:update` y `channels:health`.
- [ ] Fallo temporal de SSE degrada limpiamente a invalidación TanStack Query sin bloquear el hilo principal.

### 3. Consola `/admin` (6 Vistas y Feature Flags)
- [ ] `/admin` resuelve antes de salas dinámicas (`SYSTEM_RESERVED_SLUGS`), carga lazy en chunk `feature-admin`.
- [ ] Autenticación Firebase ID Token (`verifyIdToken`) + Passcode `scrypt` mantiene Bearer token únicamente en memoria React (cero `localStorage`).
- [ ] Las 6 vistas (`Arquitectura y Sistema`, `Google TV, Android y PWA`, `IPTV, Canales y Media`, `Fútbol, VOD, Music e IA`, `Salas, Auditoría y Logs`, `Trazabilidad Fases`) cargan datos reales + toggles de Feature Flags (`v2_design_system`, `v2_home`, `v2_worldshell`, `v2_mediacard`, `v2_command_palette`).

### 4. Superficies Especializadas (TV / Kids / Ads / Design System / Auth / Samsung)
- [ ] `/tv`: Navegación 10-foot con D-pad, ring de foco GPU `scale(1.08)`, separación hardware de planos (`body.rtv-video-playing` desactiva `backdrop-filter`).
- [ ] `/kids`: Acceso infantil Tarifit/cine/juegos protegido con control parental e interceptor Back.
- [ ] `/ads`: Página promocional intacta.
- [ ] `/design-system`: Showcase actualizado con tokens Obsidian Cinematic y todos los primitivos interactivos.
- [ ] `/auth-bridge` y `/samsung`: Puente de autenticación Google/Firebase y guía/exportador `.wgt` Tizen operativos.

### 5. Media Plane y Reproducción
- [ ] Proxies `/api/hls-proxy`, `/api/ts-proxy`, `/api/dvb-live`, `/api/vod-manifest` y transcodificador DVB FFmpeg operativo y con limpieza al cerrar.
- [ ] `Riffan Music`: reproducción en segundo plano y pantalla bloqueada sin suspensión de `AudioContext` cuando DSP 8D está inactivo.

### 6. Compilación y Calidad Estricta
- [ ] `npx tsc --noEmit && npx tsc -p tsconfig.server.json --noEmit` -> 0 errores (`strict: true`, `noUnusedLocals: true`).
- [ ] `npx vitest run` -> 100% suites en verde.
- [ ] `npm run build` (`build:tv-games && vite build && build:server`) -> artefactos `dist/` + `dist-server/server.mjs` + `dist-server/mediaServer.mjs` sin errores.
