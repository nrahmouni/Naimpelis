# RiffanTV — Content-first redesign and acceptance plan

## Product direction
Reference interaction patterns, not copied branding or artwork: Netflix and Apple TV for discovery and details, TiviMate for guide and remote navigation, DAZN for sports schedules, Spotify for music, PlayStation for game libraries. RiffanTV keeps its own brand and legal content sources. Do not equate TypeScript/build success with quality.

## Scope and information architecture
- Mobile: five primary destinations: Home, Cinema, Live TV, Sports, Library. Library exposes Music, Games, saved titles and settings. Search available globally in a single consistent location; validate access paths before removing previous controls.
- Desktop: one persistent rail, one page title, one search entry. No duplicated tabs or home shortcuts competing with the rail.
- TV: simplified focusable navigation, large readable typography, persistent focus and predictable Back behavior. Keep the existing ES5 receiver compatible until target-device testing confirms a replacement.
- Consumer pages never expose source inventories, internal URLs, Redis, technical health labels or provider configuration. Technical diagnostics remain separate from consumer discovery; do not broaden access to private data.
- Home: one featured editorial area, continue watching, relevant collections and live content. Avoid repeating the navigation as a dashboard.
- Cinema: poster-first, one filters entry, title detail with one primary play or resume action, secondary save action, seasons and episodes. Preserve languages, subtitles, exact episode identity and progress.
- Live: one channels/guide experience, real program times, groups, favorites, clear current show.
- Sports: now/live/upcoming/finished hierarchy, matches and competition filters, one watch action.
- Music: library, discover, track/album/artist detail, mini-player and full-player with one transport each.
- Games: genuine cover artwork (owned/licensed/original), clear game details and playable states; do not claim new games from skin changes.
- Settings/account: one organized entry; destructive operations confirmed; admin tools separated.

## Visual system
Choose an editorial dark-first palette with warm neutral backgrounds, strong text contrast, a single accent and no ornamental neon, glowing poster frames or gradients except legibility scrims. Use one typography family plus a system fallback, a 4/8px spacing scale and one consistent established icon library. Standard navigation icons, no decorative invented logos per section. Commission or create actual brand/cover assets separately, not generated substitutes for third-party cover artwork. Typography and spacing scale by device; preserve the existing light theme until tested. Target WCAG 2.2 AA; controls at least 44 CSS px for touch where practical.

## Implementation gates
1. Stabilize and remove noise: public inventory entry, redundant actions, custom navigation icon inconsistency. Do not change playback algorithms in this visual patch.
2. Build navigable prototype: home, discovery, detail, player, live guide, sports, music, library, settings. Validate navigation and hierarchy at 360/390/768/1440px and TV 1080p.
3. Build shared component contracts and migrate one end-to-end journey at a time, retaining existing API/data contracts. Feature flag or reversible branch before rollout.
4. Implement remaining areas and native TV parity. Preserve all supported input modes and functionality. Review for repeated controls, keyboard traps and inaccessible dialogs.
5. Acceptance: actual browser screenshots at representative widths, Playwright flows (home→title→episode→player→back; live guide→channel→back; search; favorites; music; games), no console errors, no clipped controls, accessibility scans and reduced-motion behavior. Test Tizen/LG physically where available, verify playback of authorized test media, then production smoke checks with Dokploy logs. Target LCP <=2.5s, INP <=200ms and CLS <=0.1 at p75 where measured; do not assert results without measurement.
6. Merge each verified slice; avoid releasing unverified broad rewrites. Preserve PostgreSQL, Redis, user accounts and history; no episode credits or payment mechanics.

## First implementation slice
Removed consumer ClipBox audit entry, removed redundant 4K quick toggle (4K remains in Filters), changed main navigation icons to consistent Lucide glyphs and simplified poster cards to prioritize artwork. This is cleanup, not a finished redesign. No screenshots, device acceptance or production verification completed for this slice.
