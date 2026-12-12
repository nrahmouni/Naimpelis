# RiffanOS premium UX — phase 2

## Implemented
- Prioritize continue watching and recent channels immediately after the home spotlight; accessible world destinations on mobile and desktop.
- User-controlled spotlight rotation, labelled and larger navigation, remove duplicate actions.
- Consistent world headers, larger navigation and search controls, lower visual noise, responsive library.
- Cleaner poster, music, sports and game surfaces; visible scroll affordances.
- Player action dialog with focus trap, remote-close button and fewer duplicate toolbar actions.
- Web/mobile three-hour EPG programme timeline with true time-scaled blocks, local time, actual current-programme action, future programme detail and channel paging.
- Native TV EPG timeline, ES5-compatible block geometry and hour navigation; channel row remains the remote focus/play target.
- Regression tests for timestamp clipping, deduplication, gaps, no invented programmes and overlapping slots.

## Verification
Native TV JavaScript parsed; actual native geometry exercised with mock schedule data. Full TypeScript, unit tests, production build and visual/device acceptance require GitHub Actions and real browser/TV testing. This is not a claim of a 10/10 measured rating.

## Remaining acceptance
- Verify mobile 320/390/430 portrait and landscape, desktop, 720p/1080p/4K TV and keyboard/remote navigation.
- Verify all real EPG provider timestamp formats, loading, missing data, refresh and focus.
- Verify player dialogs, playback, subtitles, live streams, watch parties, every game and controller.
- Complete contrast checks across all themes and remove remaining legacy per-component styles.
- Complete individual game UI/engine redesigns and visual QA of secondary admin, creator and social routes.
- Verify native Samsung/LG packaging and older browser support, runtime performance, Docker and deployment.

## Continued reconstruction
- Separate desktop rail and native TV home destination grid, including direct EPG access.
- Reusable music library rows and independently navigable artist controls; game details, searchable switcher, adaptive game toolbar.
- Rebuilt shared Originals runtime with stopped rendering during pause, record persistence, retry, responsive HUD, six golf courses, five progressive maze layouts, collision grace period.
- Categorized settings, accessible player controls, nested dialog focus management, explicit room navigation and chat unread/scroll-follow behavior.
- Native TV YouTube API timeout and stale-request protection; delayed callbacks no longer hide unrelated playback overlays.
- CI includes timeline, native lifecycle, chat scroll and playback transition regression tests. Visual and physical device acceptance, all-game end-to-end testing and deployed environment verification remain open.
