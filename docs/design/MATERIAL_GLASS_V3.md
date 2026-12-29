# Material Glass v3 — "Crystal Obsidian"

Capa de vidrio y microinteracciones de Naimpelis, construida sobre la auditoría de 15 agentes (cascada, accesibilidad, rendimiento GPU, temas, primitivas, navegación, reproductor, tarjetas, feedback, movimiento y recursos open source).

## 1. Arquitectura

- **Autoridad final:** `src/design-system/materialGlassV3.css`, importada en `src/main.tsx` **después** de `designFixes.css`. No se reescriben los bloques heredados de `materialGlass.css`, `prestige.css` o `cinema2026.css`: la capa v3 resuelve los conflictos de cascada con su posición final y declaraciones explícitas.
- **Motor:** `src/utils/materialGlassPhysics.ts` + helpers puros en `src/utils/microInteractions.ts` (geometría de ripple, estado de bordes de rail, gates de capacidades y clamp de escala de pulsación).
- **Tokens v3:** `--mg3-edge-top/inner/cool/warm`, `--mg3-sheen`, `--mg3-scrim-*`, `--mg3-opaque`, `--mg3-focus`, `--mg3-focus-halo`, `--mg3-ripple`, `--mg3-hold`, `--mg3-rail-fade`, `--mg3-shadow-1/2`, `--mg3-inner-rim`. Todos con variante daylight, high-contrast y OLED.

## 2. Recetas de vidrio

- `.mg-glass`, `.mg-glass-elevated`, `.mg-glass-pill`: sheen radial superior + gradiente diagonal + borde interno (rim cálido arriba, dispersión fría abajo) + bevel con sombra de profundidad.
- Chrome flotante (`.rtv-premium-header`, bottom nav, rail, drawer, player dock, music bar, segmented, sheets, long-press, profile hub, diálogos): `--mg3-inner-rim` + `--mg3-shadow-2` como sello de profundidad.
- Superficies de control sobre vídeo brillante (`rtv-player-osd-title-pill`, `rtv-player-osd-actions`, `rtv-center-transport`, trailer nav): scrim reforzado y sombra de texto para legibilidad en frames claros.

## 3. Microinteracciones añadidas

| Interacción | Implementación |
| --- | --- |
| Ripple contenido en primarios (CTA, pill, segmented, transporte, música, guardar, episodio) | `spawnRipple` + `.mg3-ripple` (`mg3-ripple-bloom`), geometría en `computeRippleGeometry` |
| Anillo de carga de long-press (360 ms) | `.mg3-hold-ring` con `@property --mg3-hold-progress` + `mg3-hold-fill` |
| Hover especular que sigue al puntero | variables `--mg-px/--mg-py` del motor + rim y sombra reforzados en `[data-mg-hover]` |
| Pulsación física única | `scale(0.975)` solo en `[data-mg-pressing]`; se eliminó la expansión `scale(1.02)` del CTA y se restauró la transición de `transform` |
| Fades laterales dinámicos en rails | `computeRailEdgeState` → `data-mg-rail-start/end` → máscara con variables; se oculta en `:focus-within` |
| Shake de campo inválido | `.rtv3-invalid-shake` + `aria-invalid="true"` con borde y halo de error |
| Tooltip de tiempo del reproductor | Corregido doble desplazamiento (`-translate-x-1/2` + `translate3d`) |
| Seek ripple del reproductor | Barra animada (`mg3-seek-ripple`) con `role="status"`, sin `backdrop-blur`, píldora opaca |
| Scrubber suave | `transition: transform 220ms linear` en fill/thumb; `data-scrubbing` lo desactiva durante arrastre; haptic al soltar |
| Hero progress de Home | `animation-duration: var(--hero-duration)` + `data-paused` sin remontar |
| Play de música | `data-playing` + `MotionPlayIcon` + `::after` con `mf-67-play-ring` |
| Toast del reproductor | `role="status"`, `data-toast`, conector con `mf-88-toast-slide` |
| Tooltip primitivo | `aria-describedby`, cierre con Escape y fade `mg3-tooltip-fade` |
| Toast primitivo | `role="alert"`/`aria-live` para error, entrada con resorte y shake para error |
| Buscador | `aria-current`, `scrollIntoView` del resultado activo, `aria-live`, inputs etiquetados |

## 4. Paridad de temas y accesibilidad

- **Light/daylight:** rail, drawer y settings sheet dejan de ser islas oscuras; textos claros con `!important` de música/navegación pasan a `--text-primary`; foco visible `--mg3-focus` (#5b21b6).
- **High-contrast:** tokens de relleno opacos, bordes 2px, rim 0.48/0.72, foco blanco.
- **OLED:** `--mg3-opaque: #000000`.
- **Lite / Smart TV:** un único sólido `--mg3-opaque`, `backdrop-filter: none` y sombra eliminada en ~35 superficies, incluidas las que escapaban del bloque legacy; fondos fijos ocultos.
- **Vídeo (`body.rtv-video-playing`):** se apaga todo blur salvo `.rtv-player-control-dock` (blur 16px) y se ocultan fondos fijos (incluido Cine Puro).
- **`prefers-reduced-transparency: reduce`:** anulado con la última palabra de cascada (antes perdía contra `cinema2026.css`).
- **`prefers-reduced-motion` + `data-reduced-motion="true"`:** el motor lee el atributo in-app y el CSS neutraliza ripple, hold dial, shake, seek/tooltip/toast y transiciones.
- **Forced colors:** bordes `CanvasText` y foco/selección `Highlight`.

## 5. Rendimiento GPU

- Presupuesto móvil: chrome y dock bajan a `blur(10px) saturate(130%)`; sheets/drawer/long-press quedan sin blur y con fondo opaco; controles de carrusel y rails sin blur en `<768px`.
- El bloque legacy de `materialGlass.css:518-533` (14 superficies a 14px `!important`) queda superado por la capa v3: en móvil solo header/dock/nav conservan blur moderado.
- El ripple/hold ring usan solo `transform`, `opacity` y `background` conic-gradient; sin `filter` ni `box-shadow` animado.

## 6. Verificación

- `npm run lint` (tsc cliente + servidor).
- `npx vitest run tests/materialGlassV3.test.ts` (lógica pura + contratos CSS/carga).
- `node --test tests/motionFlowEngine.test.ts` para el contrato de 100 keyframes.
