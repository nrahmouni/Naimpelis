# 🎯 Plan Maestro — 100 Mejoras Reales de Alto Impacto · RiffanTV

> Fecha de arranque: 2027-01-01 · Rama: `main` · 10 oleadas de 10 mejoras.
> Reglas: máx. 4-5 agentes AMD en paralelo · `npx tsc --noEmit` + `npm run build` antes de cada commit · push limpio a `main` al cerrar cada oleada (Dokploy autoDeploy) · PROHIBIDO recrear CineStudio/ReelsStudio/Sculta/TikTok Factory · PROHIBIDO créditos de pago OpenBot.

## Estado

| Oleada | Mejoras | Bloque | Estado |
|---|---|---|---|
| 1 | 1-10 | Rendimiento frontend & bundle | ⏳ pendiente |
| 2 | 11-20 | Streaming, HLS & IPTV | ⏳ pendiente |
| 3 | 21-30 | Backend API & servicios | ⏳ pendiente |
| 4 | 31-40 | Seguridad & endurecimiento | ⏳ pendiente |
| 5 | 41-50 | UI/UX & design system | ⏳ pendiente |
| 6 | 51-60 | Accesibilidad (a11y) | ⏳ pendiente |
| 7 | 61-70 | Buscador & descubrimiento | ⏳ pendiente |
| 8 | 71-80 | Juegos & experiencias | ⏳ pendiente |
| 9 | 81-90 | SEO, PWA & Smart TV | ⏳ pendiente |
| 10 | 91-100 | QA, tests & resiliencia | ⏳ pendiente |

---

## Oleada 1 · Rendimiento frontend & bundle (1-10)

1. Code-splitting de `AuraArStage.tsx` y etapas de juegos pesados con `React.lazy` + `Suspense` — `src/components/`
2. Preload de fuentes críticas (`font-display: swap`, precarga WOFF2 sola) — `index.html`, `src/index.css`
3. Imagery: `loading="lazy"` + `decoding="async"` en pósters/cards no visibles — `MediaCard` y secciones home
4. Memoización de listas de catálogo (`useMemo`/`React.memo` en rails y grids) — `src/components/home/`, `MediaCatalogHub.tsx`
5. Virtualización de listas largas (catálogo > 200 ítems) con ventana visible — `MediaCatalogHub.tsx`
6. Debounce de busquedas y filtros (250 ms) con `AbortController` — `CommandSearchModal.tsx`
7. Reducir re-renders de Zustand con selectores atómicos (evitar `useStore()` completo) — `src/store/`
8. Precarga de chunks de rutas al hover/focus de la navegación — `DesktopNavigationRail.tsx`
9. Compresión/budget de CSS: purge de clases muertas y crítico inline — `vite.config.ts`, `src/index.css`
10. Métricas RUM ligeras (LCP/CLS/INP locales) expuestas en `/api/health` o consola de admin — `src/`, `server/routes/health.ts`

## Oleada 2 · Streaming, HLS & IPTV (11-20)

11. Watchdog HLS con reconnect exponencial + límite de intentos y jitter — `server/services/` (hlsHealthWatchdog)
12. Cache DNS TTL + happy-eyeballs para proxies de stream — `server/services/`
13. Keep-alive agents y límite de concurrencia en sondeos de canales — `server/services/channelBenchmark*`
14. Soporte Range/206 correcto en embed-proxy (seek sin re-descarga) — `server/routes/`
15. Detección de codecs por MIME y fallback automático de pista — `server/extractors/`
16. Preconnect/DNS-prefetch a hosts de stream autorizados en el HTML — `index.html`
17. Timeout y reintento con circuit-breaker por proveedor Xtream — `server/services/belix*`, `xtream*`
18. Cola de warmup de pistas con prioridad por canal activo — `server/services/boundedWarmupQueue.ts`
19. Métricas de buffer/latencia por canal en admin — `server/services/channelHealthMonitor.ts`
20. Limpieza de sesiones HLS zombis (GC de workers inactivos) — `server/services/`

## Oleada 3 · Backend API & servicios (21-30)

21. Contratos Zod en rutas críticas (`/api/search`, `/api/catalog`) con validación de entrada — `server/routes/`
22. Rate limiting por IP+usuario en rutas de auth y AI — `server/middleware/`
23. Compresión gzip/brotli de respuestas JSON grandes — `server.ts` / bootstrap
24. Paginación cursor-based en catálogos y EPG — `server/services/catalog*`
25. ETag/Cache-Control en respuestas estáticas de catálogo — `server/routes/`
26. Timeouts统一 en todos los fetch upstream (AbortSignal + límite) — `server/services/`
27. Health checks profundos: PG, Redis, disco y memoria en `/api/health` — `server/routes/health.ts`
28. Graceful shutdown: drenar WS y cerrar pools antes de exit — `server.ts`, `server/ws/`
29. Logging estructurado con requestId (correlación entre middleware y servicios) — `server/middleware/`
30. Pool de conexiones PG/Redis dimensionado + reintentos con backoff — `server/db/`

## Oleada 4 · Seguridad & endurecimiento (31-40)

31. CSP estricta (reemplazar `unsafe-inline` donde sea posible) — `server.ts` / headers
32. Validación y sanitización de inputs en room codes y joins — `server/ws/handlers/`
33. Secretos solo por ENV con arranque fail-fast si faltan críticos — `server/config/env.ts`
34. Cookies `HttpOnly`/`SameSite`/`Secure` en sesión JWT — `server/routes/`
35. Anti-enumeración de usuarios en login (respuesta uniforme) — auth routes
36. CSP report-only → enforcement progresivo documentado — `docs/`
37. Bloqueo de path traversal en rutas de archivos (`resolveSafe*`) — `server/routes/`
38. CSRF protection en endpoints de admin — `server/routes/adminRoutes.ts`
39. Cabeceras de seguridad restantes (Permissions-Policy, COEP/COOP óptimos) — `server.ts`
40. Auditor Dependabot/alertas npm y fijación de versiones críticas — `package.json`

## Oleada 5 · UI/UX & design system (41-50)

41. Skeletons coherentes con shimmer en todos los rails — `src/components/home/`
42. Estados vacíos accionables (CTA real) en búsqueda y catálogos — `CommandSearchModal.tsx`
43. Microtransiciones de página (fade/slide 150-200 ms,尊重 prefers-reduced-motion) — `src/`
44. Toasts unificados (éxito/error/info) con acción de deshacer — `AppStatusToasts.tsx`
45. Focus trap y retorno de foco en modales — `src/components/` (Modal/Sheet)
46. Modo oscuro/claro/daylight paridad en tokens — `src/design-system/`
47. Botones con estados hover/active/disabled/loading consistentes — design system
48. Responsive TV: 10-foot UI (tipografías y focus ring grandes) — `src/`
49. Navegación por teclado completa en rails y grids — `src/components/`
50. Onboarding/tooltip de primer uso dismissible con persistencia — `src/components/`

## Oleada 6 · Accesibilidad (51-60)

51. Contraste AA verificado en tokens (texto, bordes, focus) — `src/design-system/`
52. `aria-live` para toasts, errores y cambios de estado del player — `src/`
53. Roles y labels ARIA en navegación, tabs y modales — `src/components/`
54. Navegación por teclado en el player (ospace, seek, subtítulos) — player components
55. `prefers-reduced-motion` respetado en todas las animaciones — `src/`
56. Textos alternativos en pósters/logos y `alt` dinámicos — cards
57. Tamaño mínimo de tap target 44×44 px en móvil — `src/components/`
58. Ordens de foco lógicos en layouts de TV y móvil — `src/components/`
59. Soporte de fuente escalable (rem en vez de px fijos) — `src/index.css`
60. Test de accesibilidad automatizado (axe-core) en CI/test suite — `tests/`

## Oleada 7 · Buscador & descubrimiento (61-70)

61. Búsqueda fuzzy con ranking por coincidencia y popularidad — `src/`, `server/services/`
62. Búsqueda unificada VOD+Live+Juegos con tabs y atajos — `CommandSearchModal.tsx`
63. Histórico de búsquedas local con borrado (y sugerencias) — `src/store/`
64. Sugerencias "related" en detalles de título — `MediaDetailsModal.tsx`
65. Fildear por género/año/plataforma con URLs compartibles — `MediaCatalogHub.tsx`
66. "Sorpréndeme" (SurpriseMe) con semilla estable por día — `src/components/`
67. Dedupe de resultados (mismo título/unaño entre proveedores) — `server/services/`
68. Results vacíos con sugerencias de trending — `CommandSearchModal.tsx`
69. Búsqueda por voz (Web Speech API) con fallback — `src/hooks/`
70. Indexed search + debounce en servidor para searches rápidos — `server/services/`

## Oleada 8 · Juegos & experiencias (71-80)

71. Carga lazy de assets de juegos (solo al entrar al stage) — `src/components/games/`
72. Guardado de progreso/partida en `localStorage` con schema versionado — `src/games/`
73. HUD de juegos responsive (TV/móvil/desktop) — `src/components/games/`
74. Emparejamiento de multijugador con reconexión y estado estable — `server/ws/handlers/`
75. Efectos de sonido/juego con mute global persistente — `src/audio/`
76. Pausa automática al cambiar de pestaña (visibilitychange) — `src/games/`
77. Tabla de récords local por juego con reset — `src/games/`
78. Consistencia de mandos/teclado entre juegos (mapeo único) — `src/games/`
79. Cargar portadas de juegos con fallback SVG si falla CDN — `src/components/games/`
80. Test de humo por juego (mount + un frame renderizado) — `tests/`

## Oleada 9 · SEO, PWA & Smart TV (81-90)

81. Meta tags dinámicos y Open Graph por vista — `index.html`, `server/routes/`
82. Manifest PWA completo (íconmas, shortcuts, display) — `public/`
83. Service Worker con estrategia de cache por tipo de recurso — `src/`, `public/`
84. Sitemap/robots y metadata para el panel público — `public/`
85. Estructura de datos JSON-LD (MovieSeries) en detalles — `server/routes/`
86. Performance budget PWA: bundle inicial < 300 KB gz — `vite.config.ts`
87.兼容 Tizen/webOS: verificación de ES5 runtime y polyfills — `public/tv-receiver.html`
88. DIAL/launch URLs limpias y estables por plataforma — `server/routes/`
89. Offline fallback útil (página "sin conexión" con reintentos) — `src/`
90. Versionado de assets con hash y cache immutable — `vite.config.ts`

## Oleada 10 · QA, tests & resiliencia (91-100)

91. Convertir los ~22 ficheros `node:test` huérfanos a vitest (o marcarlos exclude) — `tests/`
92. Suite de regresión de rutas críticas (search, catalog, health, auth) — `tests/`
93. Tests de contrato para las rutas con Zod (oleada 3) — `tests/`
94. Test de carga ligero (k6/autocannon local) en `/api/search` y `/api/health` — `tests/perf/`
95. Chaos test: caída de PG/Redis y recuperación — `tests/`
96. Lint de complejidad (límite de líneas por módulo) en CI — `tests/`
97. Coverage mínimo en servicios core (`server/services/`) — `vitest.config`
98. Test E2E de boot del cliente (App render + home) — `tests/`
99. Documentación de runbook de incidentes y rollback — `docs/`
100. Panel de salud 100-mejoras: checklist verificable en admin — `src/components/admin/`

---

## Progreso

- [ ] Oleada 1 (1-10) — 0/10
- [ ] Oleada 2 (11-20) — 0/10
- [ ] Oleada 3 (21-30) — 0/10
- [ ] Oleada 4 (31-40) — 0/10
- [ ] Oleada 5 (41-50) — 0/10
- [ ] Oleada 6 (51-60) — 0/10
- [ ] Oleada 7 (61-70) — 0/10
- [ ] Oleada 8 (71-80) — 0/10
- [ ] Oleada 9 (81-90) — 0/10
- [ ] Oleada 10 (91-100) — 0/10