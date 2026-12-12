# Multiplatform UX redesign — first implementation

This branch is an incremental redesign, not a production-ready rewrite. It preserves current catalog, streaming, music, social and game contracts.

## Implemented
- Web/mobile: larger primary navigation, consistent order, unique current drawer item, safe-area spacing, themed shell/nav.
- Cinema: visible mobile play affordance and bookmarks, readable titles, larger filters and visible scrollbars.
- Playback: larger secondary controls and player menu scope; localized party label.
- Arcade: accessible online/offline controls, larger buttons and adaptable loading height.
- Sports/music: larger metadata, touch targets and visible playlist action.
- Native TV: actual EPG row styling, update status/retry, empty state, no fabricated progress, in-place now/next updates without replacing focused rows, receiver accessibility and remote help focus.
- React TV: modal scoping, visibility checks, focus outline, multilingual close fallback, reduced expensive effects, EPG cancellation and timeout.
- Tizen hosted chooser: wait for explicit choice.

## Validation
- JavaScript parser accepted public/tv/tv-hub.js and public/tv/tv-nav-voice.js.
- Native guide scenarios exercised with mock DOM/XHR: duplicate requests, valid zero progress, failure preserving previous snapshot, and missing schedule.
- Added tests/tvEpgReceiverUx.test.ts. Full test suite, TypeScript, Docker build, real device and visual verification are not yet executed.

## Acceptance checklist before merge
- [ ] npm ci, npm run lint, npm test, npm run build
- [ ] Native TV JS ES5 compatibility and real Samsung Tizen/LG webOS model testing
- [ ] Desktop 1280/1920, mobile 320/390/430 and landscape, safe-area and keyboard behavior
- [ ] Every section and modal reachable by remote; Return restores previous focus
- [ ] TV EPG no-data/HTTP error/offline/refresh and current/next transitions
- [ ] Playback controls, subtitles, audio tracks, cast, live/film/series and watch parties
- [ ] All game stages and controller combinations; no clipping or blocked input
- [ ] Contrast and localization across themes and supported languages
- [ ] PWA, OTA, WGT/IPK packaging and first load on older TVs

## Outstanding design scope
Complete independent device layouts, unify every legacy color and component token, tune typography and all responsive rails, split music mega-component, redesign home/detail/search and all game surfaces, redesign remaining social/studio/admin/PWA screens, verify old TV compatibility with dedicated build targets, measure performance, and test actual deployment. Do not mark the original 50-item audit entirely resolved until acceptance checks pass.
