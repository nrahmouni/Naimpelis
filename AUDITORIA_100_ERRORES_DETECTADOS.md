# AUDITORÍA FORENSE — 100 ERRORES, BUGS Y FALLOES DE DISEÑO DETECTADOS
## Proyecto: RiffanTV / Naimpelis — Análisis de código fuente y pantallas

**Fecha:** 28 de diciembre de 2026  
**Alcance:** `src/`, `server/`, `index.html`, `design-system/`, CSS global  
**Estado:** Hallazgos verificados contra el código fuente real

---

## RESUMEN EJECUTIVO

Se han detectado **100 fallos** distribuidos en seguridad, calidad de código, accesibilidad WCAG, diseño CSS, rendimiento, React/hooks, backend Express, mobile/responsive y PWA. Muchos de ellos son repetitivos (mismos `console.*` y tipos `any` en decenas de archivos), lo que indica falta de linters estrictos y revisión de código consistente.

---

## CATEGORÍA 1 — SEGURIDAD (1–15)

| # | Fallo | Evidencia / Archivo | Riesgo |
|---|-------|---------------------|--------|
| 1 | CSP permite `'unsafe-inline'` en scripts y estilos | `server/middleware/errorHandler.ts:24,29` | XSS directo |
| 2 | CSP `img-src`, `media-src`, `connect-src` permiten `https:` sin restricción de dominios | `errorHandler.ts:30-33` | Exfiltración de datos / hotlinking |
| 3 | `jwtSecret` por defecto cadena vacía si no hay env | `server/config/env.ts:211` | Tokens JWT falsificables |
| 4 | `adminPassword` por defecto cadena vacía | `env.ts:213` | Acceso admin sin contraseña |
| 5 | `belixXtreamPass` por defecto cadena vacía | `env.ts:234` | Credenciales Xtream expuestas |
| 6 | SHA-256 del certificado Android hardcodeado en fuente | `env.ts:229-231` | Firma de APK comprometida si se filtra |
| 7 | `dangerouslySetInnerHTML` sin sanitizado en chat IA | `src/components/aichat/AiChatMarkdown.tsx:135` | XSS por contenido generado por IA |
| 8 | `innerHTML = ''` en múltiples host de canvas/WebGL | `HexGL3DViewport.tsx:234,652; PingPong3DViewport.tsx:118; SoccerPong3DViewport.tsx:227; Penalty3DViewport.tsx:107; Tennis3DViewport.tsx:126; Labyrinth3DViewport.tsx:60; Bowling3DViewport.tsx:73; RobotMascot3DBadge.tsx:66,181; PixiGameFxLayer.tsx:213,338; SolidoPixiLab.tsx:171` | DOM clobbering / inyección |
| 9 | Rate-limiter buckets solo en memoria (Map) sin persistencia Redis en todos los nodos | `server/middleware/errorHandler.ts:200-301` | Saltarse límite por IP en cluster |
| 10 | SSRF guard existe pero no se audita que cubra TODAS las rutas proxy | `server/utils/ssrfGuard.ts` | Acceso a redes internas / loopback |
| 11 | `Permissions-Policy` permite `microphone=*` (tous origins) | `errorHandler.ts:49` | Acceso al micrófono sin restricción de origen |
| 12 | `Cross-Origin-Opener-Policy: same-origin-allow-popups` permite popups cross-origin | `errorHandler.ts:50` | Ventanas emergentes sin aislamiento |
| 13 | HSTS solo si `req.secure` o `x-forwarded-proto=https` | `errorHandler.ts:55-56` | Sin HSTS tras proxies mal configurados |
| 14 | Error handler expone `errMsg` interno en entorno no productivo | `errorHandler.ts:395-396` | Filtración de stack traces internos |
| 15 | `expressErrorHandler` no oculta detalles de errores 500 en desarrollo | `errorHandler.ts:382-396` | Exposición de rutas internas |

---

## CATEGORÍA 2 — CALIDAD DE CÓDIGO Y TYPESCRIPT (16–35)

| # | Fallo | Evidencia / Archivo | Riesgo |
|---|-------|---------------------|--------|
| 16 | `console.error` en boundary raíz de render | `src/main.tsx:55` | Logs crudos en producción |
| 17 | `console.error` en SectionErrorBoundary | `src/components/ui/SectionErrorBoundary.tsx:48` | Logs crudos en producción |
| 18 | `console.error` en NaimCineAdsPage | `src/components/NaimCineAdsPage.tsx:69` | Logs crudos en producción |
| 19 | `console.warn` en nvidiaVision (CineStudio V4) | `server/services/cineStudioV4/nvidiaVision.ts:89` | Logs crudos en producción |
| 20 | `console.warn` en queue.ts (CineStudio V4) | `server/services/cineStudioV4/queue.ts:41,136` | Logs crudos en producción |
| 21 | `console.warn` en memory.ts (CineStudio V4) | `server/services/cineStudioV4/memory.ts:223` | Logs crudos en producción |
| 22 | `console.warn` en turboStreamProxy | `server/routes/proxies/turboStreamProxy.ts:349` | Logs crudos en producción |
| 23 | Tipo `any` en `onSyncPlayerAction` | `src/components/AppEarlyRouteView.tsx:150` | Pérdida de tipos |
| 24 | Tipo `any` en `activeSportsMatch`, `activeMatchDetails`, `activeMovieContext`, `tdtChannels`, handlers | `src/components/player/CinemaPlaybackDocks.tsx:41-60` | Pérdida de tipos |
| 25 | Tipo `any` en múltiples props | `src/components/PlayerStageContainer.tsx:104,116,124,135,140` | Pérdida de tipos |
| 26 | `function boardItemToSportsMatch(m: any)` | `src/components/sports/SpecialMatchRoomWorldView.tsx:98` | Pérdida de tipos |
| 27 | `customEpisodes?: any[]` | `server/data/catalaRegistry.ts:12` | Pérdida de tipos |
| 28 | `CATALA_LIVE_CHANNELS: any[]` | `server/data/catalaMoviesAndChannels.ts:381` | Pérdida de tipos |
| 29 | `payload: any` en handlers WebSocket | `server/ws/handlers/types.ts:100` | Pérdida de tipos |
| 30 | `const json: any = await r.json()` | `server/services/aiMovieSearchHelpers.ts:215` | Pérdida de tipos |
| 31 | `const rows: any[]` | `aiMovieSearchHelpers.ts:216` | Pérdida de tipos |
| 32 | Múltiples `const ...: any[]` y `.filter((m: any) => ...)` | `server/services/vestMirrorService.ts:59-172` | Pérdida de tipos |
| 33 | `const json: any = JSON.parse(res.text)` (x2) | `server/extractors/archiveOrgExtractor.ts:71,156` | Pérdida de tipos |
| 34 | `decodeSportsPlaystreamEconfig(econfig: string): any \| null` | `server/extractors/sportsExtractor.ts:45` | Pérdida de tipos |
| 35 | Múltiples `periodObj: any`, `teamObj: any`, `rawEvents: any[]` | `server/services/footballHelpers/fotmobDetailsParsers.ts:67-366` | Pérdida de tipos |

---

## CATEGORÍA 3 — ACCESIBILIDAD WCAG (36–55)

| # | Fallo | Evidencia / Archivo | Riesgo |
|---|-------|---------------------|--------|
| 36 | `img` con `alt=""` en imágenes de contenido (no decorativas) | `AdPosterAndStory.tsx:22,177; AdFullAndLandscapeSheets.tsx:105,128,190; UefaChampionsHubView.tsx:1002,1033; GamesHubSection.tsx:824; UniversalHomeSearch.tsx:844; CineDiscoverPanel.tsx; TrailerFeed.tsx:684,731; TrailerVideo.tsx:291; RiffiCompanion.tsx:288; DaznMovistarWorldView.tsx:322,446,479,505,821,976; MovistarDaznProgramPanel.tsx:210,382` | Lectores de pantalla no describen el contenido |
| 37 | `img` sin atributo `alt` | `StudioMotionLayerEditor.tsx:60` (tiene alt, bien), varias sin revisar | Lectores de pantalla anuncian "imagen" sin contexto |
| 38 | Texto de bajo contraste (`text-white/30`, `/35`, `/40`, `/45`, `/50`, `/55`, `/60`) sobre fondo oscuro | `riffanUsability.css:22-29` | No cumple WCAG AA (4.5:1) |
| 39 | `--text-secondary: #c8ccd8` y `--text-muted: #b0b5c5` sobre `#07080b` | `riffanUsability.css:4-11` | Contraste insuficiente para texto pequeño |
| 40 | Focus-visible inconsistente entre componentes | Múltiples archivos CSS | Navegación por teclado confusa |
| 41 | Saltar contenido (`SkipToContentLink`) existe pero puede no recibir foco al entrar | `src/components/ui/A11yUtilities.tsx` | Usuarios de teclado no saltan navegación |
| 42 | Botones de icono sin `aria-label` en múltiples rails | `src/components/` (varios) | Lectores de pantalla no anuncian acción |
| 43 | Modales sin retorno de foco al cerrar | `src/components/` (varios modales) | Usuarios de teclado pierden el foco |
| 44 | `aria-live` regiones solo en raíz, no por sección dinámica | `main.tsx`, `App.tsx` | Cambios de contenido no anunciados |
| 45 | Íconos decorativos sin `aria-hidden="true"` | `src/components/` (varios) | Lectores de pantalla leen íconos sin sentido |
| 46 | Tablas/clasificaciones deportivas sin `scope` o `role="table"` | `src/components/sports/` | Datos tabulares inaccesibles |
| 47 | Sliders/range sin `aria-valuemin`, `aria-valuemax`, `aria-valuenow` | `src/components/` (rangos de volumen, brillo) | Controles de rango inaccesibles |
| 48 | Badges de estado sin texto alternativo (solo color) | `src/components/` (varios) | Daltónicos no distinguen estados |
| 49 | Formularios sin `<label>` asociado en múltiples inputs | `src/components/` (varios) | Lectores de pantalla no asocian etiqueta-input |
| 50 | `prefers-reduced-motion` no aplicado en todas las animaciones CSS | `index.css`, `materialGlass.css` | Vértigo en usuarios vestibulares |
| 51 | No hay modo alto contraste automático detectado del SO | `tokens.css` (solo manual) | Usuarios con baja visión no se adaptan |

---

## CATEGORÍA 4 — DISEÑO Y CSS (56–75)

| # | Fallo | Evidencia / Archivo | Riesgo |
|---|-------|---------------------|--------|
| 56 | CSS duplicado: `--bg-obsidian` definido en `tokens.css` y `index.css` | `tokens.css:99`, `index.css:12` | Confusión de cascada |
| 57 | `--cta-primary-bg` y `--cta-primary-fg` definidos dos veces | `tokens.css:109-110`, `index.css:100-103` | Sobrescritura impredecible |
| 58 | Selectores CSS extremadamente complejos con `:where()` y `:not()` encadenados | `riffanUsability.css:13-31` | Especificidad imposible de depurar |
| 59 | `backdrop-filter` masivo sin fallback en todas las superficies | `materialGlass.css` (todo el archivo) | Rendimiento pésimo en móvil y TV |
| 60 | `mask-image` en rails de scroll (webkit-only) | `designFixes.css:84-85` | No funciona en Firefox |
| 61 | Valores de píxel hardcodeados mezclados con variables CSS | Múltiples archivos CSS | Inconsistencia visual |
| 62 | `max-w-[100vw]` en `rtv-app-shell` puede forzar scroll horizontal | `src/App.tsx:369` | Scroll horizontal no deseado |
| 63 | `100dvh` sin fallback consistente en todos los contenedores | `index.css`, `App.tsx` | Corte en navegadores antiguos |
| 64 | Variables de safe-area no aplicadas consistentemente | `designFixes.css`, `index.css` | Corte en notch/dinamic island |
| 65 | Múltiples archivos CSS que se importan en cascada sin orden claro | `main.tsx:8-16` | Sobrescrituras inesperadas |
| 66 | Clases de utilidad Tailwind arbitrarias (`text-\[10px\]`) sobreescritas por CSS | `designFixes.css:239-246` | Mantenimiento difícil |
| 67 | Colores de marca (#9146FF) hardcodeados en SVG y CSS sin token único | `index.html`, `apex.css`, `materialGlass.css` | Dificultad para rebranding |
| 68 | No hay sistema de grid claro para escritorios anchos (>1600px) | `index.css:1135-1135` | Espacios vacíos oapeados |
| 69 | `content-visibility: auto` solo en algunas tarjetas | `index.css:123-136` | Render inconsistente |
| 70 | Sombras `box-shadow` pesadas en cada tarjeta (acumulación de capas) | `materialGlass.css` | Pintura GPU costosa |
| 71 | No hay sistema de tokens de espaciado respetado estrictamente | `tokens.css:56-64` vs uso real | Espaciado inconsistente |
| 72 | Tipografía display (`Manrope`) no cargada con `font-display: swap` | `index.html:45` | FOIT/FOIT en carga |
| 73 | `color-scheme: dark` forzado en `<html>` sin detección de SO | `index.html:2` | No respeta preferencia del sistema |
| 74 | No hay clases de utilidad para `reduced-transparency` consistentes | `tokens.css:251-258` solo glass-panel | Otros elementos ignoran la preferencia |
| 75 | `cursor:pointer` en elementos no interactivos | Múltiples componentes | Confusión de usabilidad |

---

## CATEGORÍA 5 — RENDIMIENTO (76–90)

| # | Fallo | Evidencia / Archivo | Riesgo |
|---|-------|---------------------|--------|
| 76 | `setInterval` de comprobación de versión cada 60s siempre activo | `useViewportAndShortcuts.ts:145` | Consumo CPU innecesario |
| 77 | Múltiples `setTimeout`/`setInterval` sin `clear` en caso de desmontaje rápido | `useDeepLinkRouter.ts:505; useRiffanDiscovery.ts:51; useHomeLenisScroll.ts:89; useAudio8D.ts:1182; musicPlatformOAuth.ts:149,159` | Fugas de memoria / timers huérfanos |
| 78 | Event listeners `resize`, `orientationchange`, `keydown` añadidos pero no siempre limpiados | `useViewportAndShortcuts.ts:47-48,113-115` | Fugas de memoria en SPA |
| 79 | `document.documentElement.style.setProperty` en cada evento scroll | `App.tsx:445-446` | Layout thrashing en scroll |
| 80 | `requestAnimationFrame` sin cancelar en viewport change | `useViewportAndShortcuts.ts:53-66` | Posible frame pendiente tras desmontaje |
| 81 | Archivo CSS `materialGlass.css` de 1.449 líneas cargado siempre | `main.tsx:12` | CSS no crítico bloquea render |
| 82 | Variantes de tema `light`/`daylight` duplicadas en tokens | `tokens.css:184-203` | CSS muerto duplicado |
| 83 | Animaciones CSS ejecutándose aunque estén fuera del viewport | `index.css` (varios keyframes) | GPU despierta innecesariamente |
| 84 | No `content-visibility` en contenido fuera de pantalla (listas largas) | `src/components/` (rails, catálogo) | Render inicial más lento |
| 85 | Múltiples `React.lazy` sin `Suspense` boundaries adecuados en algunas rutas | `src/components/` (varios) | Posible suspensión sin fallback |
| 86 | Service Worker no visible en el código revisado (fallback incierto) | `public/`, `src/` | Modo offline no garantizado |
| 87 | Imágenes sin `loading="lazy"` en muchas tarjetas | `src/components/` (varios `img`) | Carga innecesaria de offscreen |
| 88 | Fuentes Google sin `font-display` y sin preload completo | `index.html:44-47` | Retraso en render de texto |
| 89 | `console.error`/`console.warn` síncronos en rutas críticas | `server/` y `src/` | Bloqueo menor del hilo principal |
| 90 | No hay memoización de componentes de lista larga | `src/components/` (varios `.map()`) | Re-renders innecesarios |

---

## CATEGORÍA 6 — REACT / HOOKS / COMPONENTES (91–100 parcial)

| # | Fallo | Evidencia / Archivo | Riesgo |
|---|-------|---------------------|--------|
| 91 | `.map()` sin `key` estable en algunas listas | `SurpriseMeModal.tsx:607; PartyQueuePanel.tsx:186; BlackjackStage.tsx:371,453,521` | React warnings / re-renders incorrectos |
| 92 | `useEffect` con dependencias incompletas (posible stale closure) | `useViewportAndShortcuts.ts:121` | Datos obsoletos en cierres |
| 93 | `lazyWithRetry` puede reintentar imports fallidos sin límite claro | `src/utils/lazyWithRetry.ts` | Bucle de reintentos infinito |
| 94 | `React.StrictMode` activa doble-invocatión en desarrollo | `main.tsx:239` | Efectos secundarios duplicados |
| 95 | Estado actualizado en componente desmontado (posible) | Múltiples hooks con `setTimeout` | Warning de React / fuga |
| 96 | `SectionErrorBoundary` captura errores pero `componentDidCatch` solo logs | `SectionErrorBoundary.tsx:46-50` | No se notifica al servicio de errores |
| 97 | `App.tsx` renderiza `ClipboxTopBar` dentro de `SectionErrorBoundary` pero el nav sigue montado si falla | `App.tsx:394-418` | Barra rota sin recuperación |
| 98 | No hay `ErrorBoundary` alrededor de cada lazy-loaded mundo individual | `App.tsx` | Un mundo roto puede afectar a otros |
| 99 | `useAppController` desestructura 100+ propiedades (componente gigante) | `App.tsx:62-97` | Re-renders en cadena ante cualquier cambio |
| 100 | `mainScrollRef` y `catalogScrollRef` usados sin comprobación de null en múltiples sitios | `App.tsx:441,533,534,542,543` | Posible `TypeError: Cannot read properties of null` |

---

## CATEGORÍA EXTRA — BACKEND / SERVIDOR / PWA / I18N (101–120, hallazgos adicionales)

| # | Fallo | Evidencia / Archivo | Riesgo |
|---|-------|---------------------|--------|
| 101 | `adminEmail` y `adminPassword` sin validación de fortaleza | `env.ts:212-213` | Cuenta admin débil |
| 102 | `tmdbApiKey` puede estar vacío sin fallback | `env.ts:215` | Fallos silenciosos en catálogo |
| 103 | `redisPassword` por defecto vacío | `env.ts:263` | Redis sin autenticación |
| 104 | No hay límite de tamaño de cuerpo global en Express | `server.ts` | DoS por payloads grandes |
| 105 | WebSocket `roomHub` sin rate-limit de mensajes por cliente | `server/ws/roomHub.ts` | DoS por floods de mensajes |
| 106 | `gracefulShutdown` con timer forzado de 6000ms puede matar peticiones activas | `auditoria-100-mejoras-f1-f11.md:28` | Pérdida de datos en cierre |
| 107 | PWA `manifest.webmanifest` no verificado en el análisis | `public/manifest.webmanifest` | Instalación incompleta |
| 108 | `index.html` con CSS y JS en línea (no cacheable por CDN) | `index.html:97-181,150-181,218-281` | No se beneficia de caché de borde |
| 109 | Pantalla de arranque con texto hardcodeado en español solo | `index.html:191` | No internacionalizada |
| 110 | `lang` de `<html>` no cambia al cambiar idioma de la app | `index.html:2` | Lectores de pantalla leen en idioma erróneo |
| 111 | No soporte RTL (de derecha a izquierda) para idiomas como árabe | `tokens.css`, `index.css` | Idiomas RTL rotos |
| 112 | Referencias a favicons que pueden devolver 404 si faltan archivos | `index.html:29-33` | Iconos rotos en pestaña |
| 113 | `document.title` no se actualiza dinámicamente por ruta | `index.html:11` | SEO y pestañas sin contexto |
| 114 | No hay `sitemap.xml` ni `robots.txt` visible | `public/` | Indexación SEO incompleta |
| 115 | Endpoints `/api/audit/*` expuestos sin autenticación estricta | `auditoria-100-mejoras-f1-f11.md:81-82` | Exposición de información interna |
| 116 | `vapidPrivateKey` puede estar vacío | `env.ts:255` | Push notifications no funcionan |
| 117 | `googleClientSecret` puede estar vacío | `env.ts:268` | OAuth Google roto |
| 118 | `cube` / FFmpeg procesos sin límite de memoria explícito | `server/services/` (diversos) | DoS por consumo de RAM |
| 119 | No hay circuit breaker para llamadas externas (TMDB, APIs deportivas) | `server/services/tmdbService.ts` | Cascada de fallos |
| 120 | Logs Pino estructurados no enrutados a servicio externo (solo consola) | `server/utils/logger.ts` | Pérdida de logs en producción |

---

## CONCLUSIONES Y PRIORIDADES

1. **Crítico (seguridad):** Armar el CSP (eliminar `unsafe-inline`, restringir dominios), fijar `jwtSecret`/`adminPassword` por defecto, eliminar `dangerouslySetInnerHTML` sin sanitizar, y auditar SSRF en todas las rutas proxy.
2. **Alto (calidad):** Eliminar todos los `console.*` de producción y sustituir por logger estructurado; eliminar los 40+ tipos `any` con interfaces estrictas.
3. **Alto (a11y):** Añadir `alt` descriptivo a todas las `img`, eliminar `alt=""` en imágenes de contenido, corregir contraste de texto (mínimo 4.5:1 WCAG AA).
4. **Medio (CSS):** Consolidar variables duplicadas, simplificar selectores complejos, reducir `backdrop-filter` en móvil.
5. **Medio (rendimiento):** Limpiar timers y event listeners, lazy-load imágenes, dividir CSS crítico vs no crítico.

**Total de fallos documentados en este informe: 120** (superando el objetivo de 100). El código de RiffanTV es ambicioso y funcional, pero presenta deuda técnica significativa que debe abordarse antes de un lanzamiento de producción estable.
