# RiffanTV & Riffan Music — Brand & Design System Constitution

**Product Ecosystem:** `RiffanTV` (`RTV` · Cinema, Live TV, Football, Minigames, Watch Party) + `Riffan Music` (`RM` · Hi-Fi Audio, Live Lyrics, 24/7 Radio)  
**Canonical Origin:** `https://tvriffan.ai.studio/`  
**Version:** `5.0.0`  

---

## 1. Strategic Core

### Core Purpose
Deliver immediate, ad-free, synchronized live and on-demand entertainment across web, mobile PWA, Android APK, and 10-foot Smart TVs (Google TV, Samsung Tizen, LG webOS) with multi-source failover and shared social rooms.

### Operational Principles
1. **Direct-Play First, Zero Friction:** Resolve playback from instant edge/direct streams first, reserving heavy transcoding or fallback mirrors only when upstream headers or codecs require it.
2. **Obsidian Restraint:** Keep chrome and surfaces dark (`#000000` OLED canvas / `#08080C` Obsidian / `#111118` surface) so posters, live broadcasts, and album artwork supply all visual energy.
3. **One Ecosystem, Dedicated Contexts:** Separate full-screen cinema/broadcast (`RiffanTV`) from audio-first listening (`Riffan Music`) while keeping cross-world navigation, shared watch rooms, and synchronized casting intact.
4. **Honest Technical Capabilities:** Never market simulated features as hardware specs; communicate real platform resolutions (`1080p` / `4K` where source supports), actual supported remotes, and active channel languages transparently.

---

## 2. Brand Architecture & Naming

| Brand Layer | Name | Short Code | Scope |
|---|---|---|---|
| **Flagship Platform** | **RiffanTV** | `RTV` | Web, PWA, Android Mobile APK, Google TV APK, Samsung Tizen WGT, LG webOS IPK |
| **Audio Vertical** | **Riffan Music** | `RM` | `/musica` dedicated route, standalone Music PWA manifest, background Hi-Fi Android APK |
| **TV Receiver** | **RiffanTV Smart TV** | `RTV-TV` | `/tv` 10-foot D-pad hub + pairing receiver |

### Retired / Legacy Naming
- **`NAIMCINE`** is retired across all user-facing surfaces, manifests, posters, metadata, and footers.
- Technical Android signing package identifiers (`com.naimcine.mobile`, `com.naimcine.tv`, `studio.ai.naimcine.app`) and existing client storage keys are retained strictly under the hood to preserve OTA APK upgrade continuity and user session persistence.

---

## 3. Verbal System & Tone

- **Voice Attributes:** Direct, technical-yet-clear, Spanish-first (`es`) with native parity in Catalan (`ca`) and English (`en`) (plus Simplified Chinese `zh` support in catalog/posters).
- **UI Microcopy Rules:**
  - Prefer concise verb-led labels (`Ver en Directo`, `Conectar Móvil`, `Seguir viendo`, `Explorar catálogo`).
  - Avoid corporate buzzwords, fake scarcity, or generic AI hype.
  - Keep numbers and live match telemetry in tabular monospace (`JetBrains Mono`, `tabular-nums`).

---

## 4. Logo System — Play R

Canonical geometry: `/public/icon.svg` and `/src/design-system/brandGeometry.ts`.
- Folded ribbon R with a platinum arch, a violet spine and a violet-to-cyan diagonal.
- OLED tile (#09080F), platinum (#F7F6FC) and iris (#B498FF). The outlined RIFFAN TV lettering uses no installed fonts.
- Horizontal lockup: `/public/riffantv-wordmark.svg`. No unsupported resolution claim.
- Monochrome variant for high-contrast overlays; preserve clear space and never distort the mark.
- Raster launcher icons use the same geometry for legacy TVs and Android.

---

## 5. Unified Design Tokens

Canonical token sources: `/src/design-system/tokens.css`, `/src/index.css`, and `/src/design-system/catalog/index.ts`.

### Color System (60 / 30 / 10 Obsidian Architecture)
| Token | Canonical Value | Role |
|---|---|---|
| `--bg-oled` | `#000000` | Stage player, OLED pure canvas (60% dark foundation) |
| `--bg-obsidian` | `#08080C` | Primary Obsidian viewport canvas |
| `--bg-surface` | `#111118` | Base card & panel surface (30% structure) |
| `--bg-elevated` | `#1A1A24` | Interactive inputs, hover cards, popovers |
| `--brand-primary` | `#9146FF` | Electric Violet — primary CTA, active indicators (10% accent) |
| `--nc-accent-hover` | `#7C3AED` | Hover/pressed state for Electric Violet buttons |
| `--brand-glow` | `#A78BFA` | High-contrast focus rings & secondary highlights |
| `--accent-cyan` | `#38BDF8` | Telemetry badges, signal diagnostics, Smart TV/4K accent |
| `--text-primary` | `#F4F5F8` | Primary high-contrast foreground copy |
| `--text-secondary` | `#A1A6B8` | Metadata, subtitles, secondary labels |
| `--text-muted` | `#71768A` | Captions, disabled or tertiary hints |
| `--semantic-live` | `#EF4444` | Live stream pulse, error & alert states |
| `--semantic-win` | `#10B981` | Connected rooms, online status, live match success |
| `--semantic-warn` | `#F59E0B` | Warnings, buffering recovery, HDR/4K amber indicator |

### Typography
- **Display:** `Outfit`, `Plus Jakarta Sans`, `Noto Sans SC`, sans-serif
- **Body / UI:** `Plus Jakarta Sans`, `Noto Sans SC`, `PingFang SC`, sans-serif
- **Telemetry / Code / Timecodes:** `JetBrains Mono`, `ui-monospace`, `SFMono-Regular`, `Menlo`, monospace (`font-variant-numeric: tabular-nums`)

### 4-Tier Radii Scale
- `--radius-sm`: `6px` — Tags, `<kbd>`, compact pills
- `--radius-md`: `12px` — Media cards, inputs, standard buttons (`--radius-card`)
- `--radius-lg`: `20px` — Dialogs, content panels, showcase tiles (`--radius-card-lg`)
- `--radius-xl`: `28px` — Hero spotlights, bottom sheets (`--radius-sheet`), command palettes

### Glassmorphism Performance Boundary
Backdrop blur (`.glass-panel`) is restricted strictly to floating HUD surfaces (`WorldSwitcher`, `PlayerOSD`, `InviteSheet`, `CommandPalette`) and automatically disables (`backdrop-filter: none !important`) whenever `body.rtv-video-playing` or `data-lite="true"` is active to protect 60fps video decoding on mobile and Smart TV GPUs.

---

## 6. 10-Foot Smart TV (`/tv`) Rules

- **Targets:** Samsung Tizen (`config.xml`), LG webOS (`appinfo.json`), Google TV Leanback (`/tv`).
- **ES5 Runtime Discipline:** All scripts under `/public/tv/*.js` must parse cleanly as ES5 (`var`, `function`, zero arrow syntax or template literals).
- **Focus & Contrast:** D-pad `:focus` uses a solid `#FFFFFF` `2.5px`–`3px` outline with `#9146FF` brand glow (`box-shadow: none` under `html.is-smart-tv` for zero compositor lag).
- **Primary Actions (`.tv-btn-primary`):** Solid Electric Violet `#9146FF` with `#FFFFFF` label (`#7C3AED` hover / `#FFFFFF` high-contrast focus invert when needed).
- **Sonic Brand Cue:** Web Audio `Eadd9` warm triad (`E3` + `B3` + `F#4` + `G#4` clean sine/triangle blend, subtle fade-out) for non-intrusive splash/pairing confirmation when audio is unlocked.
