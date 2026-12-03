# Architectural Specification: RiffanTV High-Concurrency Streaming & Watch-Party Platform

## Document Metadata
- **System**: RiffanTV (RTV)
- **Version**: 5.0.0
- **Primary Runtime Targets**: Web (Chromium/Firefox/Safari), PWA, Android Mobile (APK), Android TV, Smart TV (Samsung Tizen WebKit, LG webOS Chromium)
- **Author**: Principal Software Architect
- **Status**: Live Architectural Baseline

---

# 1. System Execution & Dependency Spine

## 1.1 Dual-Root Boot Sequence & Initial Interactive Render

The platform executes across two coordinated runtimes: a Node.js full-stack control & media plane server (`server.ts` / `server/mediaServer.ts`) and a client SPA entry point (`index.html` -> `src/main.tsx`). A secondary 10-foot Smart TV application exists at `public/tv-receiver.html` executing native ES5 scripts.

```
+------------------------------------------------------------------------------------------------------+
|                                         SERVER BOOT SEQUENCE                                         |
+------------------------------------------------------------------------------------------------------+
| [server.ts]                                                                                          |
|    |--> dns.setDefaultResultOrder('ipv4first') [server.ts :: line 128]                               |
|    |--> Express HTTP Server creation (keepAliveTimeout=65s, headersTimeout=66s)                      |
|    |--> WebSocketServer attached with noServer=true [server.ts :: wss]                               |
|    |--> httpServer.on('upgrade') -> routes '/ws' to roomHub and '/ws/gemini-live' to geminiLiveBridge|
|    |--> Middleware registration: compression (with streaming bypass), securityHeaders, CORS, metrics |
|    |--> Proxy, Catalog, Sports, IPTV, Push, and Admin Routes mounted                                  |
|    |--> Background Worker Thread initialized [server/services/workerBridge.ts :: workerBridge]       |
|    |--> Prewarming & Cache Hydration:                                                                |
|    |      |-- hydrateWarmProviderCachesFromDiskAsync() [server/services/providers]                  |
|    |      |-- prewarmAllDefaultProviders()                                                           |
|    |      |-- prewarmTodayFootballBoard() [server/routes/sports.ts]                                  |
|    |      |-- startTeamAutoGoalDvrService() [server/services/teamAutoGoalDvrService.ts]              |
|    |      |-- livePushHub.start() [server/services/livePushHub.ts]                                   |
|    |--> mountSpaFrontend() attaches Vite middleware (Dev) or express.static(dist) (Prod)             |
+------------------------------------------------------------------------------------------------------+

+------------------------------------------------------------------------------------------------------+
|                                         CLIENT BOOT SEQUENCE                                         |
+------------------------------------------------------------------------------------------------------+
| [index.html]                                                                                         |
|    |--> HTML parsing with #rtv-boot-shell DOM fallback and inline window.__rtvHardReset              |
|    |--> Google Cast SDK asynchronously loaded for non-Apple touch clients                            |
|    |--> Imports [src/main.tsx]                                                                       |
|           |--> URL search clean: purges temporary '_rtv' deployment cache-buster                     |
|           |--> window.addEventListener('vite:preloadError') -> clearStaleCachesAndReload()          |
|           |--> installGlobalClientErrorReporter() [src/utils/clientTelemetry.ts]                    |
|           |--> installForceOfflineNetworkGuard() [src/utils/offlineModeManager.ts]                  |
|           |--> useThemeStore.getState().syncDomAttributes() [src/store/useThemeStore.ts]             |
|           |--> Legacy cache bucket cleanup (deletes v1-v5 cache stores in window.caches)             |
|           |--> Service Worker registration (/sw.js) with 15-min periodic check & idle TV auto-update |
|           |--> Mount React Virtual DOM:                                                              |
|                  ReactDOM.createRoot(document.getElementById('root')!).render(                       |
|                    <React.StrictMode>                                                                |
|                      <QueryClientProvider client={queryClient}>                                      |
|                        <AppErrorBoundary>                                                            |
|                          <App />                                                                     |
|                        </AppErrorBoundary>                                                           |
|                      </QueryClientProvider>                                                          |
|                    </React.StrictMode>                                                               |
|                  )                                                                                   |
|           |--> window.__riffanBootMounted = true (neutralizes 12s fallback watchdog in index.html)   |
+------------------------------------------------------------------------------------------------------+
```

### React Interactive Mount Pipeline (`src/App.tsx`)
1. **Controller Binding**: `App()` invokes `[src/hooks/useAppController.ts :: useAppController()]`, executing 14 composite hooks.
2. **Room Resolution**: `[src/utils/shortLink.ts :: parseRoomFromWindow()]` inspects URL pathname/search against reserved system routes (`SYSTEM_RESERVED_SLUGS`).
3. **Store Subscriptions**:
   - `[src/store/useAppStore.ts :: useAppStore]` holds navigation tabs, active world (`activeWorld`), and video player modal layout.
   - `[src/store/useMusicStore.ts :: useMusicStore]` tracks background audio and spatial audio engine context.
4. **Early Route Bridge**: `[src/components/AppEarlyRouteBridge.tsx :: AppEarlyRouteBridge]` intercepts dedicated sub-apps (`/admin`, `/tizen`, `/webos`, `/controller`, `/pair`, `/apk`).
5. **Stage Mount**: If standard flow, mounts `[src/components/PlayerStageContainer.tsx :: PlayerStageContainer]` alongside `[src/components/AppWorldsContent.tsx :: AppWorldsContent]`.
6. **Background Prefetch**: `useEffect` queues `[src/hooks/useXtreamProvidersCatalog.ts :: ensureXtreamCatalogSyncStarted(false)]` via `requestIdleCallback` (fallback `setTimeout(600)`).

---

## 1.2 Module Dependency Graph & Coupling

```mermaid
flowchart TD
    subgraph Server_Execution_Spine ["Server Core & Media Plane"]
        S_ENTRY["server.ts"] --> S_CONFIG["server/config/env.ts"]
        S_ENTRY --> S_MESH["server/gateway/serviceMesh.ts"]
        S_ENTRY --> S_ERR["server/middleware/errorHandler.ts"]
        S_ENTRY --> S_HUB["server/ws/roomHub.ts"]
        S_ENTRY --> S_MEDIA_ROUTER["server/services/mediaPlaneRouter.ts"]
        S_ENTRY --> S_PROXIES["server/routes/proxies.ts"]
        S_ENTRY --> S_SPORTS["server/routes/sports.ts"]
        S_ENTRY --> S_IPTV["server/routes/iptv.ts"]
        S_ENTRY --> S_PUSH["server/services/livePushHub.ts"]
        S_ENTRY --> S_DVR["server/services/teamAutoGoalDvrService.ts"]
        
        S_PROXIES --> S_HLS["server/routes/proxies/hlsProxyHandler.ts"]
        S_PROXIES --> S_DVB["server/routes/proxies/dvbTranscoder.ts"]
        S_DVB --> S_DVB_PROBE["server/routes/proxies/dvbCodecProbe.ts"]
        S_DVB --> S_DVB_REMUX["server/routes/proxies/dvbSegmentRemuxer.ts"]
        
        S_SPORTS --> S_ORCH["server/services/liveSignalOrchestrator.ts"]
        S_SPORTS --> S_VERIF["server/services/visualStreamVerifier.ts"]
        S_SPORTS --> S_XTREAM["server/services/providers/xtreamMultiProviderService.ts"]
        
        S_MEDIA_SERVER["server/mediaServer.ts"] -.->|Shared Proxies| S_PROXIES
    end

    subgraph Client_Execution_Spine ["Browser SPA Client"]
        C_INDEX["index.html"] --> C_MAIN["src/main.tsx"]
        C_MAIN --> C_APP["src/App.tsx"]
        C_APP --> C_CTRL["src/hooks/useAppController.ts"]
        
        C_CTRL --> C_STORE["src/store/useAppStore.ts"]
        C_CTRL --> C_THEME["src/store/useThemeStore.ts"]
        C_CTRL --> C_PLAY_ORCH["src/hooks/usePlaybackOrchestrator.ts"]
        C_CTRL --> C_SOCK_EVT["src/hooks/useRoomSocketEvents.ts"]
        C_CTRL --> C_QUERIES["src/hooks/useCatalogQueries.ts"]
        
        C_APP --> C_STAGE["src/components/PlayerStageContainer.tsx"]
        C_STAGE --> C_PLAYER["src/components/NativeCinemaPlayer.tsx"]
        C_PLAYER --> C_HLS_ENG["src/components/player/useHlsPlaybackEngine.ts"]
        C_HLS_ENG --> C_FSM["src/utils/videoPlaybackStateMachine.ts"]
        C_HLS_ENG --> C_DVR_BUF["src/utils/hlsSegmentDvrBuffer.ts"]
        C_HLS_ENG --> C_WATCHDOG["src/components/player/hlsHealthWatchdog.ts"]
        
        C_APP --> C_WORLDS["src/components/AppWorldsContent.tsx"]
        C_WORLDS --> C_HUB["src/components/MediaCatalogHub.tsx"]
        C_WORLDS --> C_GAMES["src/components/GamesHubSection.tsx"]
    end

    subgraph TV_Receiver_Spine ["Smart TV 10-Foot Receiver"]
        TV_HTML["public/tv-receiver.html"] --> TV_CORE["public/tv/tv-player-core.js"]
        TV_HTML --> TV_MODES["public/tv/tv-player-modes.js"]
        TV_HTML --> TV_STATE["public/tv/tv-state.js"]
        TV_HTML --> TV_FUTBOL["public/tv/tv-futbol.js"]
        TV_HTML --> TV_GAMES["public/tv/tv-games.js"]
    end

    %% Network & Protocol Bridges
    C_SOCK_EVT <==|WebSocket: /ws|==> S_HUB
    C_QUERIES <==|SSE: /api/events/stream|==> S_PUSH
    C_HLS_ENG <==|HTTP Chunked HLS/TS|==> S_PROXIES
    TV_CORE <==|HTTP & WS Bridge|==> S_PROXIES
    TV_STATE <==|Pairing Poll/WS|==> S_HUB

    classDef critical fill:#1e1b4b,stroke:#818cf8,stroke-width:2px;
    class S_ENTRY,C_APP,C_CTRL,S_HUB,S_PROXIES,C_HLS_ENG,C_FSM critical;
```

### Circular Dependencies & Tight Coupling Points
1. **Control Plane Mega-Controller Coupling**: `[src/hooks/useAppController.ts]` orchestrates state, room lifecycle, deep link routing, social graphs, and media playback. Any change in state machine transitions propagates re-renders across the controller hook to child world components.
2. **Zustand Monolithic App Store**: `[src/store/useAppStore.ts]` (1,007 lines) holds state for UI modals, series bookmarks, enhancer profiles, and room queue. Slices (`usePlayerStore.ts`, `useUIStore.ts`, `useCatalogStore.ts`) act as facade selectors re-subscribing directly to `useAppStore`.
3. **Server Transport Interleaving**: `server.ts` combines static SPA mounting, WebSocket game state orchestration, live sports scraping, and FFmpeg process management on a single Node.js event loop. `server/mediaServer.ts` exists to split media proxying to port 3001, but in development or standard container modes, both control and media plane run unified on port 3000.

---

# 2. State Machines & Data Flow

## 2.1 State Storage & Distribution Topography

| State Domain | Schema / Type Contract | Storage Layer | Initialization | Invalidation & Eviction |
| :--- | :--- | :--- | :--- | :--- |
| **Active Playback State** | `VideoState` `[src/types.ts :: line 168]` | In-memory React ref & Zustand (`useAppStore`) | `INITIAL_VIDEO_STATE` in `appSessionHelpers.ts` | Overwritten on track select or remote WebSocket `VIDEO_STATE_UPDATED` |
| **Playback Finite State** | `VideoModuleState` `[src/utils/videoPlaybackStateMachine.ts :: line 15]` | Local hook memory in `useHlsPlaybackEngine.ts` | `{ status: 'idle' }` | FSM transitions via `playbackFsmTransition()` |
| **Room Watch Party** | `RoomRecord` `[server/ws/roomHubHelpers.ts :: line 125]` | Node.js `Map<string, RoomRecord>` & Redis REST | `createInitialRoomRecord()` on room creation | Evicted after 2 hours idle or explicit host teardown |
| **User Profile & Ident** | `StoredProfile` `[src/utils/storage.ts :: line 28]` | `localStorage['naim_cinema_user_profile_v2']` | Lazy getter `getStoredProfile()` (generates random avatar & friendCode) | Manual edit in `UserProfileHubModal.tsx` |
| **Watch History** | `WatchHistoryItem[]` `[src/types.ts :: line 280]` | `localStorage['naimcine_watch_history_v2']` | `getWatchHistory()` | LRU ring-buffer capped at 100 items |
| **Watchlist & Bookmarks** | `CatalogMovie[]` `[src/typesMediaAndSports.ts :: line 62]` | `localStorage['naimcine_watchlist_v2']` | `getWatchlist()` | User toggled via `onToggleCatalogFavorite()` |
| **Image Enhancer HDR** | `ImageEnhancerByCategory` `[src/utils/videoImageEnhancer.ts :: line 22]` | `localStorage['riffan_image_enhancer_v3']` | `loadImageEnhancerByCategory()` | Per-category settings (`cine`, `tv`, `futbol`) |
| **Live Quality of Experience**| `qoeMetrics` table `[src/db/schema.ts :: line 11]` | PostgreSQL (Drizzle ORM) or `/tmp/riffantv-qoe.json` | Server telemetry store boot | Trimmed by `pruneOldTelemetryRecords()` |
| **Provider Circuit Status** | `ProviderCircuitSnapshot` `[server/services/liveSignalOrchestrator.ts :: line 40]` | In-memory `ProviderCircuitRegistry` Map | Instance construction in `server.ts` | 5-minute cooldown timer auto-trips `OPEN` -> `HALF_OPEN` |
| **Live DVB Transcoder Sessions** | `LiveDvbRelaySession` `[server/routes/proxies/dvbTranscoder.ts :: line 67]` | In-memory Map & `/tmp/naim-dvb-live` disk pipes | On-demand incoming HLS request | Capped at 3 concurrent; evicted after 20s idle |

---

## 2.2 Core Runtime Lifecycles

### Video Playback Finite State Machine (`src/utils/videoPlaybackStateMachine.ts`)

```mermaid
stateDiagram-v2
    [*] --> Idle: Init

    Idle --> Loading: Event LOAD(url, label)
    Loading --> Buffering: Event BUFFERING(reason)
    Loading --> Playing: Event PLAYING (videoEl.playing)
    Loading --> Error: Event FAIL(fatal)

    Buffering --> Playing: Video time advances & readyState >= 3
    Buffering --> Recovering: Stall timer tripped / PTS jump / Gap jump
    Buffering --> Error: Event FAIL (unrecoverable network)

    Playing --> Buffering: Buffer underrun / waiting event
    Playing --> Recovering: Audio byte count 0 on Tizen / Decode error
    Playing --> Idle: Event RESET / Stop

    Recovering --> Loading: Retry backoff expired (attempt <= maxAttempts)
    Recovering --> Error: attempt > maxAttempts (Circuit Tripped)
    Recovering --> Idle: Event RECOVER(kind = 'abort')

    Error --> Loading: User manual retry / Auto fallback track switch
    Error --> Idle: Component unmount / RESET
```

**State Transitions, Guards & Side Effects:**
- `LOAD` guard: `normalizeAndValidateVideoSource(url)` enforces scheme (`http:`, `https:`, `blob:`) and blocks SSRF/malformed URIs.
- `RECOVER` guard: `attempt <= maxAttempts` (`attempt = prevAttempt + 1`). If `signed_url_expired`, sets `retryable: false`. Side effect: applies exponential backoff with jitter via `computeRetryBackoffMs()`.
- Tizen Audio Decode Guard: In `[public/tv/tv-player-core.js :: startLiveStallMonitor]`, if `videoEl.webkitAudioDecodedByteCount === 0` after 5.5s of active playback on unmuted audio, it triggers a transcode upgrade (`&aac=1&transcode=1`).

---

### Watch Party Room Synchronization Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Host as Host Client (Room Leader)
    participant WS as WebSocket Hub (/ws)
    participant PubSub as Redis Pub/Sub Bridge
    participant Hub as roomHub.ts / Handlers
    actor Viewer as Viewer Client (Peer)

    Host->>WS: wsEnvelope('JOIN_ROOM', { roomId: 'madrid-derby', user: {...} })
    WS->>Hub: handlePresenceAndJoinMessage()
    Hub-->>Host: wsEnvelope('ROOM_SNAPSHOT', { roomRecord, participants, videoState })

    Viewer->>WS: wsEnvelope('JOIN_ROOM', { roomId: 'madrid-derby', user: {...} })
    WS->>Hub: handlePresenceAndJoinMessage()
    Hub-->>Viewer: wsEnvelope('ROOM_SNAPSHOT', { ... })
    Hub-->>Host: wsEnvelope('USER_JOINED', { user })

    Note over Host,Hub: Host Initiates Media Playback
    Host->>WS: wsEnvelope('VIDEO_PLAY', { currentTime: 142.5, url: '...', isLive: false })
    WS->>Hub: handleSyncAndChatMessage()
    Hub->>Hub: room.videoState = { isPlaying: true, currentTime: 142.5, lastUpdated: now }
    Hub->>PubSub: publishRoomEvent('VIDEO_STATE_UPDATED', roomId, videoState)
    PubSub-->>Hub: On Broadcast
    Hub-->>Viewer: wsEnvelope('VIDEO_STATE_UPDATED', videoState)

    Note over Viewer: Drift Alignment Algorithm
    Viewer->>Viewer: computeDrift(localTime, remoteTime, latency)
    alt Drift > 3.5s (Macro desync)
        Viewer->>Viewer: Hard Seek: videoEl.currentTime = targetTime
    else Drift between 0.35s and 3.5s (Micro drift)
        Viewer->>Viewer: PlaybackRate Adjustment: videoEl.playbackRate = 1.05 or 0.95
    else Drift < 0.35s
        Viewer->>Viewer: In Sync: Maintain playbackRate = 1.0
    end
```

---

# 3. Side-Effect Boundaries & External Contracts

## 3.1 External API Contracts & Protocols

```
+----------------------------------------------------------------------------------------------------+
|                                    EXTERNAL INTEGRATION CONTRACTS                                  |
+----------------------------------------------------------------------------------------------------+
| 1. THE MOVIE DATABASE (TMDB)                                                                       |
|    - Path: server/services/tmdbService.ts :: fetchTmdbUrlJson()                                    |
|    - Endpoint: https://api.themoviedb.org/3/*                                                      |
|    - Env: TMDB_API_KEY (Default fallback: 90b2cae8d7161e8ba0f3836240d7d352)                        |
|    - Protocol: HTTPS GET with Keep-Alive, LRU cache TTL: 24h                                       |
|    - Error Handling: 429 backoff; 5xx falls back to static seed data                               |
+----------------------------------------------------------------------------------------------------+
| 2. FOTMOB SPORTS API                                                                               |
|    - Path: server/services/footballLiveService.ts :: fetchFotmobDayIndex()                         |
|    - Endpoint: https://www.fotmob.com/api/matches?date=YYYYMMDD                                    |
|    - Protocol: HTTPS GET, Spoofed Chrome User-Agent, Brotli/Gzip                                   |
|    - Error Handling: 3.5s timeout -> Falls back to ESPN Global API                                 |
+----------------------------------------------------------------------------------------------------+
| 3. ESPN GLOBAL SCOREBOARD (FALLBACK)                                                               |
|    - Path: server/services/footballHelpers/liveScoreFallback.ts :: fetchEspnGlobalDayIndex()        |
|    - Endpoint: https://site.api.espn.com/apis/site/v2/sports/soccer/*                              |
|    - Protocol: HTTPS GET, JSON parser with regex team matcher                                      |
+----------------------------------------------------------------------------------------------------+
| 4. GOOGLE GEMINI MULTIMODAL API & LIVE WS                                                          |
|    - Path: server/routes/aiStudio/aiMediaRoutes.ts & server/routes/geminiLive.ts                   |
|    - SDK: @google/genai TypeScript SDK                                                             |
|    - Env: GEMINI_API_KEY (server-side only via process.env.GEMINI_API_KEY)                         |
|    - Protocol: WSS to Gemini Live API; HTTP POST for structured JSON generation                    |
|    - Error Handling: Circuit breaker emits 'ai_quota_exhausted' to client UI                       |
+----------------------------------------------------------------------------------------------------+
| 5. WEB PUSH NOTIFICATIONS (RFC 8291 / RFC 8292)                                                    |
|    - Path: server/services/pushNotificationService.ts                                              |
|    - SDK: web-push                                                                                 |
|    - Env: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT                                       |
|    - Payload: Encrypted JSON with urgent goal alerts & team logos                                  |
+----------------------------------------------------------------------------------------------------+
| 6. XTREAM CODES / BELIX MULTI-PROVIDER                                                             |
|    - Path: server/services/providers/xtreamMultiProviderService.ts                                 |
|    - Endpoints: /player_api.php, /live/{u}/{p}/{id}.ts, /live/{u}/{p}/{id}.m3u8                    |
|    - Env: BELIX_XTREAM_SERVER, BELIX_XTREAM_USER, BELIX_XTREAM_PASS                                |
|    - Protocol: HTTP/HTTPS streaming with dynamic upstream token rotation                           |
+----------------------------------------------------------------------------------------------------+
```

---

## 3.2 Browser Media & Hardware Boundaries

### 1. MediaSource Extensions (MSE) & Native HLS
- **Engine Selection**: `[src/utils/videoPlaybackStateMachine.ts :: detectHlsPlatformStrategy]` checks browser profile:
  - iOS Safari / iPadOS: Returns `'native_hls'` (delegates to Safari's AVPlayer pipeline).
  - Chromium / Firefox / Tizen / webOS: Returns `'hls_js'` using MSE `SourceBuffer`.
  - Smart TV constraint: Forces low-memory buffer options (`maxBufferLength: 10s`, `maxMaxBufferLength: 20s`, `backBufferLength: 0s`) via `shouldUseLowMemoryTvBuffer()`.

### 2. WebGL2 Image Enhancer & Tone Mapper (`src/utils/videoImageEnhancer.ts`)
- **Shader Pipeline**: Compiles GLSL ES 3.0 fragment shaders performing Contrast Adaptive Sharpening (CAS) and inverse tone mapping directly on HTML5 video texture uploads (`gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, videoEl)`).
- **Fallback**: Bypasses WebGL2 when `shouldBypassWebGlEnhancer()` detects Smart TV user-agents, falling back to SVG `<feConvolveMatrix>` filter graphs (`riffan-svg-hdr-enhancer`).

### 3. Web Audio 8D Spatial Sound Architecture (`src/audio/spatialEngine.ts`)
- **Audio Context Route**: `MediaElementAudioSourceNode` -> `BiquadFilterNode` (High-Pass 165Hz) -> `ConvolverNode` (Stereo Room Impulse Response) -> `PannerNode` (3D vector coordinates) -> `AudioContext.destination`.
- **Dynamic Orbit**: Trajectory math animates `panner.positionX` and `panner.positionZ` along an elliptical trajectory based on beat velocity.

### 4. Background Web Workers & Worker Threads
- **Client Web Worker**: `[src/workers/catalogWorker.ts]` offloads M3U playlist parsing, fuzzy regex searching, and track sorting off the browser UI thread.
- **Server Worker Thread**: `[server/workers/backgroundWorker.ts]` offloads upstream DNS resolution and network pings from the Express main loop.

---

## 3.3 Environment Variable Map (`server/config/env.ts`)

| Key | Purpose | Required / Default | Security Scope |
| :--- | :--- | :--- | :--- |
| `PORT` | HTTP/WS bind port | `3000` (Prod/Dev) | Server internal |
| `NODE_ENV` | Runtime execution profile | `development` / `production` | Universal |
| `DATABASE_URL` | PostgreSQL connection string | Optional (falls back to memory/file) | Server secret |
| `GEMINI_API_KEY` | Server-side Gemini API key | Optional (AI features disabled if blank) | Server secret |
| `TMDB_API_KEY` | TMDB API authentication | Default bundled | Server internal |
| `BELIX_XTREAM_SERVER` | Xtream panel upstream host | Optional | Server secret |
| `BELIX_XTREAM_USER` | Xtream panel username | Optional | Server secret |
| `BELIX_XTREAM_PASS` | Xtream panel password | Optional | Server secret |
| `RIFFAN_SPAIN_PROXY_URL`| Residential egress proxy | Optional | Server secret |
| `VAPID_PUBLIC_KEY` | Web Push VAPID public key | Generated / Configured | Public client-facing |
| `VAPID_PRIVATE_KEY`| Web Push VAPID private key| Configured | Server secret |
| `ADMIN_EMAILS` | Admin whitelist | `naimrahmouni1998@gmail.com` | Server secret |
| `ADMIN_PASSCODE` | Master panel access key | Optional | Server secret |
| `AUTO_GOAL_STORAGE_DIR`| DVR clip persistent storage | `/tmp/riffantv-auto-goals` | Server local disk |

---

# 4. Core Business Logic & Algorithms

## 4.1 Zero-Cost Visual Stream Verification Algorithm
- **Location**: `[server/services/visualStreamVerifier.ts :: analyzeVisualFramePair]`
- **Objective**: Detect dead feeds, black screens, SMPTE bars, and waiting slates (e.g., Movistar/DAZN *"La transmisión comenzará pronto"*) without full ML inference.

```
Step 1: Frame Ingestion & Downsampling
  - Probe grabs 2 frames at t=0 and t=1.2s via FFmpeg:
    ffmpeg -ss 1 -i <stream> -vframes 2 -filter:v "scale=160:90" -pix_fmt rgb24 -f rawvideo pipe:1
  - Pixel count: W = 160, H = 90 (14,400 pixels per frame; 43,200 bytes per frame).

Step 2: Single-Pass Chromatic & Spatial Accumulation
  For each pixel i in [0..14399]:
    r = frame1[i*3], g = frame1[i*3+1], b = frame1[i*3+2]
    r2, g2, b2 from frame2
    diff = |r - r2| + |g - g2| + |b - b2|

    A. Dark/Luma Accumulator:
       if (r < 42 && g < 42 && b < 42) darkPixels++;

    B. Cool/Cyan Slate Glow Accumulator:
       if (b >= 40 && b > r + 15 && g >= 30 && g > r + 8 && r < 60) coolDarkGlowPixels++;

    C. Vivid Cyan/Blue Text Detector:
       if (b >= 95 && g >= 75 && (b > r + 35 || g > r + 30)) vividBluePixels++;

    D. Pitch Green Turf Accumulator:
       if (y in [18..81] && g >= 48 && g > r * 1.22 && g > b * 1.16) pitchGreenPixels++;

    E. Warm Skin / Crowd Guard:
       if (r > 75 && g > 45 && b < r * 0.85 && r > b + 18) warmChromaticPixels++;

    F. Column Uniformity (SMPTE Color Bars):
       if (pixel matches column baseline within delta < 8) colHits[x]++;

Step 3: Normalized Ratio Derivations
    frameDiffRatio       = diffSum / (14400 * 3)
    darkOrCoolSlateRatio = (darkPixels + coolDarkGlowPixels) / 14400
    pitchGreenRatio      = pitchGreenPixels / turfSamples
    colorBarScore        = uniformCols / 160

Step 4: Classification Decision Rules
    1. if colorBarScore >= 0.45:
         RETURN 'slate_waiting' (Reason: "Cartel de ajuste / barras de color")
    2. if darkOrCoolSlateRatio >= 0.70 AND pitchGreenRatio < 0.04 AND warmChromaticRatio < 0.018 AND vividBlueRatio >= 0.005:
         RETURN 'slate_waiting' (Reason: "Cartel de espera Movistar/DAZN detectado")
    3. if pitchGreenRatio >= 0.22 AND frameDiffRatio >= 0.018:
         RETURN 'live_match' (Reason: "Partido de fútbol en directo con movimiento")
    4. else if frameDiffRatio >= 0.025:
         RETURN 'live_broadcast_other' (Studio talk show / general TV)
    5. else:
         RETURN 'slate_waiting' (Static or frozen feed)
```

---

## 4.2 DVB Codec Probing & Audio Transcode Guard
- **Location**: `[server/routes/proxies/dvbCodecProbe.ts :: parseFfprobeStreamJson]` & `[dvbSegmentRemuxer.ts]`
- **Objective**: Prevent silent audio or broken playback on Smart TVs caused by multi-PID DVB broadcast feeds (E-AC-3, LATM, MP2, or Audio Description tracks).

```
Step 1: Parse FFprobe JSON Streams Array
  - Filter streams where codec_type === 'audio'.
  - Skip uninitialized streams (sample_rate <= 0).

Step 2: Track Scoring & PID Ranking Formula
  For each candidate audio track i with index idx:
    score = 1000
    // A. Audio Description Disqualification
    if disposition.visual_impaired === 1 OR title matches /(AD|audio.?desc|comentario)/i:
      score -= 5000

    // B. Language Priority (Spanish first)
    if lang in ['spa', 'es', 'esp', 'cas', 'cat', 'eus', 'glg']:
      score += 2000
    else if lang in ['und', '']:
      score += 200
    else:
      score -= 800

    // C. MSE Client Compatibility
    if codec_name in ['aac', 'mp3']:
      score += 500
    else if codec_name in ['eac3', 'ac3']:
      score += 150
    else if codec_name === 'mp2':
      score -= 100

Step 3: Audio Compatibility Guard [canCopyAudio()]
  canCopy = (
    codec === 'aac' &&
    audioProfile === 'LC' &&
    sampleRate >= 44100 &&
    channels === 2 &&
    selectedTrackIndex === 0
  )

Step 4: FFmpeg Transcode Command Construction
  if canCopy:
    args = ['-c:a', 'copy']
  else:
    args = [
      '-map', `0:a:${selectedTrackIndex}?`,
      '-c:a', 'aac',
      '-b:a', '128k',
      '-ac', '2',
      '-ar', '48000'
    ]
```

---

## 4.3 Deterministic Spatial Room Impulse Response Synthesis
- **Location**: `[src/audio/spatialEngine.ts :: getCachedRoomImpulseResponse]`
- **Objective**: Synthesize a realistic stereo binaural reverberation impulse response buffer without loading external multi-megabyte WAV assets.

$$\text{hpAlpha} = \exp\left(\frac{-2\pi \cdot 165}{f_s}\right), \quad \text{lpAlpha} = \exp\left(\frac{-2\pi \cdot \text{reverbDampHz}}{f_s}\right)$$

```
Step 1: Linear Congruential PRNG Initialization
  seed = 0x5f3759df ^ (preset.id.length * 997)
  nextRand() = ((seed = (seed * 1664525 + 1013904223) >>> 0) / 0xffffffff) * 2 - 1

Step 2: Dual-Pass Recursive Filtering per Channel
  For ch in [0, 1]:
    For sample i in [0..length-1]:
      progress = i / length
      white = nextRand()
      
      // High-Pass Filter (removes sub-160Hz mud)
      hp = hpAlpha * (prevHp + white - prevRaw)
      prevRaw = white; prevHp = hp;

      // Frequency-Dependent Air Damping Low-Pass
      lp = (1 - lpAlpha) * hp + lpAlpha * prevLp
      prevLp = lp;

      // Envelope Shaping (Instant Attack + Exponential Decay)
      attack = (i < preDelaySamples) ? (i / preDelaySamples) : 1.0
      decay = (1.0 - progress) ^ reverbDecay
      output[i] = lp * attack * decay * 0.58

Step 3: Discrete Early Reflection Taps Injection
  Inject stereo-delayed reflections at predefined offsets:
  taps = [0.014s, 0.029s, 0.048s, 0.074s, 0.108s]
  channel_offset = (ch == 0) ? 0 : 4.8ms
```

---

## 4.4 Multi-Provider Circuit Breaker & Wave Hedging
- **Location**: `[server/services/liveSignalOrchestrator.ts :: ProviderCircuitRegistry]`
- **State Table**:
  - `CLOSED`: Normal operation. Failures increment `consecutiveFailures`.
  - `OPEN`: Triggered when `consecutiveFailures >= 3`. All requests to provider short-circuit with error for 5 minutes (`DEFAULT_COOLDOWN_MS = 300_000`).
  - `HALF_OPEN`: Transitioned automatically when `now >= cooldownUntil`. Allows exactly 1 speculative probe request. If successful, resets to `CLOSED`; if failed, resets to `OPEN` for another 5 minutes.
- **Wave Hedging**:
  - `Wave 1` ($t = 0\text{ ms}$): Fires top 3 HLS candidate signals concurrently.
  - `Wave 2` ($t = 350\text{ ms}$): If no manifest in Wave 1 responds with valid video within 350ms, fires 2 secondary backup providers.
  - Hard cutoff at $4,200\text{ ms}$.

---

# 5. Invariants, Failure Modes & Technical Debt

## 5.1 Implicit Invariants
1. **Strict ES5 on Smart TV Surface**: All files under `public/tv/*.js` execute on legacy Tizen 3.0 / 4.0 (WebKit 537.36). Use of `const`, `let`, arrow functions, template literals, `class`, or `Promise` directly in `public/tv/` causes immediate syntax errors on older Samsung TVs. Enforced by automated syntax validation in `[server/services/liveSignalOrchestrator.test.ts :: line 482]`.
2. **Single Hardware Video Decoder**: Mobile WebKit and Smart TV platforms support only one hardware-accelerated video decoder instance. Initializing a second `<video>` element or failing to release `src` on unmount (`videoEl.removeAttribute('src'); videoEl.load()`) locks the GPU decoder, crashing subsequent playback. Handled via `[src/utils/videoPlaybackStateMachine.ts :: releaseHtmlVideoElement]`.
3. **FFmpeg Process Bounds**: The host environment must provide `ffmpeg` and `ffprobe` in `$PATH` or `/usr/bin/`. All child processes must be spawned with `-nostdin` and detached pipe management to prevent zombie processes.
4. **Vite Dynamic Chunk Purge Invariant**: After a production build/deployment, clients holding old HTML index files request purged chunk hashes. `[src/main.tsx]` catches `vite:preloadError` and triggers `clearStaleCachesAndReload({ force: true, unregisterSw: true })`.

---

## 5.2 Concurrency & Resource Bottlenecks
1. **Live DVB Transcoding Throttling**: Live TS transcode processes are hard-capped at 3 concurrent sessions (`MAX_LIVE_DVB_SESSIONS = 3` in `dvbTranscoder.ts`). A 4th incoming stream evicts the oldest idle session.
2. **Visual Probe Slot Semaphore**: Concurrent visual stream verification probes are limited to 4 workers (`MAX_CONCURRENT_VISUAL_PROBES = 4` in `visualStreamVerifier.ts`). Excessive concurrent probes queue up with a 3.4s timeout to preserve host CPU.
3. **Clip Render Mutex**: Server-side goal clip generation is constrained to a single active render worker (`MAX_CONCURRENT_RENDERS = 1` in `clipFfmpegRenderer.ts`) and sets process nice priority (`os.setPriority(pid, 15)`) to prevent stalling the HTTP event loop.

---

## 5.3 Dead Code & Orphaned Module Catalog

The following modules exist in the repository but are unreferenced by live execution roots:

```
+----------------------------------------------------------------------------------------------------+
|                                    DEAD & ORPHANED MODULE INVENTORY                                |
+----------------------------------------------------------------------------------------------------+
| 1. EXTRACTORS & SERVER ROUTES:                                                                     |
|    - server/extractors/clipboxHostUnpackers.ts (Deprecated direct host unpackers)                   |
|    - server/routes/proxies/dvbUpstreamHealth.ts (Redundant with dvbUpstreamHelpers.ts)              |
|    - server/routes/uiManifestRoutes.ts (Unmounted route scaffold)                                  |
|                                                                                                    |
| 2. ORPHANED FRONTEND WORLD VIEWS:                                                                 |
|    - src/components/clipbox/ClipBoxWorldView.tsx (Scaffold; active catalog uses MediaCatalogHub)    |
|    - src/components/rbtv/RbtvWorldView.tsx (Scaffold; unmounted in AppWorldsContent)                 |
|    - src/components/reels/CineReelsWorldView.tsx (Unreferenced reels UI prototype)                 |
|    - src/components/providers/ProvidersCatalogSection.tsx (Scaffold superseded by ServerPortalApp) |
|    - src/components/sports/LiveMatchStatsDrawer.tsx (Superseded by HalftimeChiringuitoBar)         |
|                                                                                                    |
| 3. UNUSED UI COMPONENTS & HOOKS:                                                                   |
|    - src/components/layout/ObsidianMobileNav.tsx & ObsidianSidebarRail.tsx (Legacy v3 navigation)  |
|    - src/components/player/FloatingMiniPlayer.tsx (Superseded by NativeCinemaPlayer mini-mode)     |
|    - src/components/player/FlyingEmojiCanvas.tsx (Unmounted emoji overlay experiment)              |
|    - src/components/player/LiveMatchTimelineBar.tsx (Unreferenced standalone timeline)              |
|    - src/components/player/useAutoGoalSync.ts (Replaced by direct LivePushHub SSE events)          |
|    - src/components/kids/KidsModeGateModal.tsx (Unmounted modal scaffold)                          |
|    - src/components/music/RiffanMusicInstallModal.tsx (Unmounted modal scaffold)                    |
|    - src/components/tv/VirtualTvRemoteModal.tsx (Superseded by VirtualRemoteDrawer)                |
|    - src/components/ui/VirtualizedRail.tsx (Replaced by native CSS momentum flex rails)            |
|    - src/design-system/a11y/FocusRing.tsx (Unused experimental primitive)                           |
|    - src/hooks/useAudio8D.ts (Superseded by src/audio/spatialEngine.ts)                            |
|    - src/hooks/useHomeLenisScroll.ts (Superseded by standard momentum scrolling)                   |
|    - src/hooks/useWebGLGpuLifecycle.ts (Superseded by videoImageEnhancer.ts)                        |
|    - src/services/opfsStorage.ts (Unused Origin Private File System prototype)                     |
|    - src/utils/calendarExport.ts (Unreferenced calendar helper)                                    |
|                                                                                                    |
| 4. STORE FACADE SLICES:                                                                            |
|    - src/store/useAdminStore.ts, useCatalogStore.ts, usePartyStore.ts,                              |
|      usePlayerStore.ts, useSessionStore.ts, useUIStore.ts                                          |
|      (Shallow 20-line passthrough wrappers re-exporting useAppStore)                               |
+----------------------------------------------------------------------------------------------------+
```

---

# 6. Verification Checklist

## 6.1 Architectural Coverage Summary
- **Live Traced Source Files**: 158 primary modules
- **Dead / Orphaned Modules Excluded**: 24 identified files
- **Automated Test Suites**: 84 test suites across `node:test` (`npx tsx --test`) and Vitest (`npx vitest run`)

## 6.2 Scratch Boot Verification Matrix
To verify and boot the system cleanly from an empty workspace:

1. **Host Prerequisites**:
   ```bash
   node -v    # Must be >= v20.12.0
   ffmpeg -version  # Must have libx264, libmp3lame, aac, and fontconfig enabled
   ffprobe -version # Required for codec sniffing and audio peak detection
   ```

2. **Dependency Tree Verification**:
   ```bash
   npm install --prefer-offline
   ```

3. **Compilation & Type Integrity**:
   ```bash
   npm run build:tv-games # Compiles RiffanRacing3DBundle to public/vendor/
   npm run lint           # Verifies both client (tsconfig.json) and server (tsconfig.server.json)
   npx vite build         # Bundles client SPA assets to dist/
   npm run build:server   # Bundles ESM server to dist-server/server.mjs
   ```

4. **Critical Regression Test Execution**:
   ```bash
   # 1. Verify strict ES5 compliance across all public/tv/*.js files & live signal orchestrator
   npx tsx --test server/services/liveSignalOrchestrator.test.ts

   # 2. Verify visual stream verifier (Movistar/DAZN cyan slates & warm studio guards)
   npx tsx --test server/services/visualStreamVerifier.test.ts

   # 3. Verify DVB audio PID parsing & AAC-LC transcoding guards
   npx tsx --test server/routes/proxies/dvbCodecProbe.test.ts
   ```

5. **Runtime Boot & Health Assertion**:
   ```bash
   node server.ts
   # HTTP Assertions:
   curl -I http://localhost:3000/health/ready # Expect 200 OK
   curl -I http://localhost:3000/api/iptv/channels # Expect 200 OK with TDT Spanish channels
   curl -N http://localhost:3000/api/events/stream # Expect SSE 'connected' event
   ```
