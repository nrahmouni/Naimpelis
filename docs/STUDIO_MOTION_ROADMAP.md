# Estudio Pro — Motion and animation integration
Scope: original or authorized video material. Keep FFmpeg as production exporter; avoid adding a second heavyweight runtime to the main streaming container.

| Repository | Decision |
|---|---|
| https://github.com/remotion-dev/skills | Reference for frame-based compositions; this is agent guidance, not the renderer. Evaluate Remotion renderer separately after license and resource review. |
| https://github.com/motion-canvas/motion-canvas | Pilot an isolated 2D motion composition worker, not a dependency of the TV client. |
| https://github.com/motiondivision/motion | Adopt existing installed Motion for interactive preview; timestamp caption preview now integrated. |
| https://github.com/franciscop/ola | Defer; interpolation overlaps existing Motion/GSAP. |
| https://github.com/juliangarnier/anime | Defer; existing Motion/GSAP cover timeline animation. |
| https://github.com/ManimCommunity/manim | Offline graphics reference; avoid Python rendering stack in streaming image. |
| https://github.com/jeremyckahn/shifty | Defer redundant tween engine. |
| https://github.com/jonobr1/two.js | Evaluate only if existing SVG/Pixi cannot support vector scenes. |
| https://github.com/airbnb/lottie-web | Pilot local reviewed JSON animations for titles and transitions; do not assume playback equals MP4 export. |
| https://github.com/CreateJS/TweenJS | Defer redundant tween engine. |
| https://github.com/lume/lume | Defer; existing Three.js covers 3D. |
| https://github.com/mattdesl/gifenc | Optional lightweight GIF preview export, not MP4 pipeline. |
| https://github.com/konvajs/konva | Pilot mobile-safe drag/resize overlay editor, lazy-loaded in Studio only. |
| https://github.com/blender/blender | Offline 3D asset generation; no Blender install on main VPS container. |

## Phase 1 — implemented in source
- Timestamp normalization, caption grouping, non-overlapping caption cues, karaoke onset timing.
- Interactive animated style preview with play/pause, scrubber and reduced-motion support. The preview has no audio and does not claim pixel-identical rendering.
- Keep rendered preview and final export using FFmpeg/ASS.
- Unit tests added; run type checking, tests, Docker build and real MP4 export before marking deployment verified.

## Phase 2 — next candidates
- Editable vector title, lower-third, subtitle position and safe-area guide with a single scene schema.
- Persist layer geometry and animation keyframes. Verify preview/export parity.
- Add an isolated motion composition proof of concept only after benchmarking CPU/RAM on synthetic assets; license review for renderer and imported assets.
- Preserve Smart TV compatibility by keeping creator-only rendering tools out of TV bundle.
