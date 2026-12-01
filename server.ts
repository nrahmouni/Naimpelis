import dns from 'dns';
import fs from 'fs';
import express from 'express';
import compression from 'compression';
import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import path from 'path';
import { fileURLToPath } from 'url';
import { ENV } from './server/config/env.ts';
import { resolveOfficialChannelLogoUrl } from './src/shared/channelLogos.ts';
import { logger } from './server/utils/logger.ts';
import {
  applyPublicCacheHeaders,
  createSlidingWindowRateLimiter,
  expressErrorHandler,
  securityHeadersMiddleware,
} from './server/middleware/errorHandler.ts';
import { serviceMeshGatewayMiddleware } from './server/gateway/serviceMesh.ts';
import { resolveSafePublicOrigin } from './server/utils/ssrfGuard.ts';
import { initializeTelemetryStore, closeTelemetryStore, pruneOldTelemetryRecords } from './server/services/telemetryStore.ts';
import { registerOperationalRoutes } from './server/routes/health.ts';
import { registerExpandedCatalogRoutes } from './server/routes/expandedCatalog.ts';
import { registerProxyRoutes } from './server/routes/proxies.ts';
import { registerVoiceAssistantRoutes } from './server/routes/voiceAssistant.ts';
import { registerAiMediaRoutes } from './server/routes/aiStudio/aiMediaRoutes.ts';
import { setupGeminiLiveWebSocket } from './server/routes/geminiLive.ts';
import { registerYouTubeCatalogRoutes } from './server/routes/youtubeCatalog.ts';
import {
  registerSportsRoutes,
  getPermanent247SportsMatches,
  getCachedSportsMatches,
  getLiveVoiceMatches,
  prewarmTodayFootballBoard,
} from './server/routes/sports.ts';
import { registerDeepLinkRoutes } from './server/routes/deepLinkResolver.ts';
import { registerIptvAndTdtRoutes, getLiveVoiceChannels } from './server/routes/iptv.ts';
import { registerWorldTvRoutes } from './server/routes/worldTvRoutes.ts';
import { registerEpgRoutes } from './server/services/epgService.ts';
import { registerCastellanoCatalogRoutes } from './server/routes/castellanoCatalog.ts';
import { registerCatalaCatalogRoutes } from './server/routes/catalaCatalog.ts';
import { registerDetailsAndSubtitlesRoutes } from './server/routes/detailsAndSubtitles.ts';
import {
  registerVodCatalogRoutes,
  handleSeriesCatalogRequest,
  handleTvDetailsRequest,
  sendApkPackageResponse,
  seriesCatalogStaleCache,
} from './server/routes/vodCatalogRoutes.ts';
import { registerStreamExtractRoute } from './server/routes/streamExtractRoutes.ts';
import { registerStreamResolveRoutes } from './server/routes/streamResolveRoutes.ts';
import { registerElectionsRoutes } from './server/routes/electionsRoutes.ts';
import { registerClipboxRoutes } from './server/routes/clipboxRoutes.ts';
import { registerRbtvRoutes } from './server/routes/rbtvRoutes.ts';
import { registerBelixRoutes } from './server/routes/belixRoutes.ts';
import { registerProvidersRoutes } from './server/routes/providersRoutes.ts';
import { registerAtresplayerRoutes } from './server/routes/atresplayerRoutes.ts';
import { registerMovistarDaznRoutes } from './server/routes/movistarDaznRoutes.ts';
import { registerMusicRoutes } from './server/routes/musicRoutes.ts';
import { registerVpnGatewayRoutes } from './server/routes/vpnGatewayRoutes.ts';
import { registerEleccionesRoutes } from './server/routes/eleccionesRoutes.ts';
import { getMovistarDaznHome } from './server/services/movistarDaznCatalogService.ts';
import { initBelixFromEnv } from './server/services/belix/belixXtreamClient.ts';
import {
  hydrateWarmProviderCachesFromDiskSync,
  prewarmAllDefaultProviders,
} from './server/services/providers/xtreamMultiProviderService.ts';
import { SPANISH_TDT_CHANNELS } from './server/data/tdtChannels.ts';
import { TDT_DAZN_AND_MOVISTAR_SPORTS_CHANNELS } from './server/data/tdtDaznSportsChannels.ts';
import { CATALA_LIVE_CHANNELS } from './server/data/catalaRegistry.ts';
import {
  CURATED_4K_MOVIE_IDS,
  CURATED_4K_MOVIE_SET,
  CURATED_4K_SERIES_IDS,
  CURATED_4K_SERIES_SET,
} from './server/data/vodConstants.ts';
import {
  applySyncedStreamsToChannels,
  refreshLiveIptvRegistry,
} from './server/services/iptvPlaylistService.ts';
import { refreshFamelackAndWorldCatalog } from './server/services/famelackIptvService.ts';
import { createRoomHub } from './server/ws/roomHub.ts';
import { resolveActiveGnulaMirrors } from './server/extractors/gnulaHdExtractor.ts';
import { fetchTmdbUrlJson } from './server/services/tmdbService.ts';
import { channelHealthMonitor } from './server/services/channelHealthMonitor.ts';
import {
  startCatalogRefreshScheduler,
  stopCatalogRefreshScheduler,
} from './server/services/catalogRefreshService.ts';
import {
  getAiMovieRequestJob,
  startAiMovieRequest,
} from './server/services/aiMovieRequestService.ts';
import {
  extractLocalizedTmdbTitleHints,
  resolveTmdbIdByTitle,
} from './server/services/tmdbCatalogHelpers.ts';
import { rankCandidateTracks } from './server/services/trackRankingService.ts';
import { mountSpaFrontend } from './server/routes/spaFrontendMount.ts';
import { createGracefulShutdownHandler } from './server/utils/gracefulShutdown.ts';
import {
  destroyAllLiveDvbSessions,
  getActiveDvbSessionCount,
} from './server/routes/proxies/dvbTranscoder.ts';
import { getImprovementsSummary } from './server/services/improvementsRegistry.ts';
import { runtimeMetrics } from './server/services/runtimeMetricsCollector.ts';
import { livePushHub, registerLivePushRoutes } from './server/services/livePushHub.ts';
import { workerBridge } from './server/services/workerBridge.ts';
import { roomPubSubBridge } from './server/services/roomPubSubBridge.ts';
import { registerAdminRoutes } from './server/routes/adminRoutes.ts';
import { registerTizenRoutes } from './server/routes/tizenRoutes.ts';
import { registerWebOsRoutes } from './server/routes/webosRoutes.ts';
import { getTvBuildSignature } from './server/utils/tvBuildSignature.ts';
import { getLatestActiveGyroRoom } from './server/ws/handlers/racingGyroHandlers.ts';

// Prefer IPv4 to avoid transient container IPv6 socket resets with upstream CDNs
dns.setDefaultResultOrder('ipv4first');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export { CURATED_4K_MOVIE_IDS, CURATED_4K_MOVIE_SET, CURATED_4K_SERIES_IDS, CURATED_4K_SERIES_SET };

function getPublicOrigin(req: express.Request): string {
  return resolveSafePublicOrigin(
    {
      queryOrigin: String(req.query.origin || ''),
      forwardedProto: String(req.headers['x-forwarded-proto'] || ''),
      forwardedHost: String(req.headers['x-forwarded-host'] || ''),
      hostHeader: String(req.get('host') || ''),
      protocol: req.protocol,
    },
    ENV.publicDomain || 'riffan.ai.studio'
  );
}

// ============================================================================
// EXPRESS + WEBSOCKET SERVER INITIALIZATION
// ============================================================================
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.set('etag', 'strong');
const httpServer = createServer(app);
httpServer.keepAliveTimeout = 65_000;
httpServer.headersTimeout = 66_000;
httpServer.requestTimeout = 30_000;
httpServer.maxRequestsPerSocket = 0;

const wss = new WebSocketServer({
  noServer: true,
  perMessageDeflate: {
    zlibDeflateOptions: { level: 4 },
    threshold: 1024,
  },
});

let geminiLiveBridge: ReturnType<typeof setupGeminiLiveWebSocket> | null = null;

httpServer.on('upgrade', (req, socket, head) => {
  const pathname = (req.url || '').split('?')[0];
  if (pathname === '/ws') {
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
<<<<<<< HEAD
  } else if (pathname === '/ws/gemini-live' && geminiLiveBridge) {
    geminiLiveBridge.handleUpgrade(req, socket, head);
=======
  } catch (err: any) {
    console.error('Error resolving movie URL:', err);
    return res.status(500).json({ success: false, error: 'Failed to resolve movie URL' });
  }
});

// Movie Catalog Search Endpoint for Virtual Browser Movie Finder
app.get('/api/search-movies', async (req, res) => {
  const query = (req.query.query as string) || '';
  const category = (req.query.category as string) || 'trending';
  const tmdbApiKey = '90b2cae8d7161e8ba0f3836240d7d352';

  try {
    let searchUrl = '';
    
    if (query.trim()) {
      searchUrl = `https://api.themoviedb.org/3/search/multi?api_key=${tmdbApiKey}&language=es-ES&query=${encodeURIComponent(query)}&page=1`;
    } else if (category === 'english') {
      searchUrl = `https://api.themoviedb.org/3/discover/movie?api_key=${tmdbApiKey}&language=en-US&sort_by=popularity.desc&with_original_language=en&page=1`;
    } else if (category === 'movidy') {
      searchUrl = `https://api.themoviedb.org/3/discover/movie?api_key=${tmdbApiKey}&language=es-ES&sort_by=popularity.desc&page=1`;
    } else {
      searchUrl = `https://api.themoviedb.org/3/trending/movie/week?api_key=${tmdbApiKey}&language=es-ES`;
    }

    const r = await fetch(searchUrl);
    const data = await r.json();

    const items = (data.results || [])
      .filter((m: any) => m.media_type !== 'person')
      .slice(0, 18)
      .map((m: any) => {
        const isTv = m.media_type === 'tv' || !!m.first_air_date;
        const id = m.id;
        const title = m.title || m.name || m.original_title || m.original_name;
        const year = (m.release_date || m.first_air_date || '').split('-')[0];
        const poster = m.poster_path ? `https://image.tmdb.org/t/p/w500${m.poster_path}` : '';
        const backdrop = m.backdrop_path ? `https://image.tmdb.org/t/p/w780${m.backdrop_path}` : '';
        const rating = m.vote_average ? m.vote_average.toFixed(1) : '';

        // Choose stream provider based on category preference
        let streamUrl = '';
        if (category === 'movidy') {
          // Use a provider that defaults to or supports Spanish more easily
          streamUrl = isTv
            ? `https://vidsrc.me/embed/tv?tmdb=${id}&season=1&episode=1&lang=es`
            : `https://vidsrc.me/embed/movie?tmdb=${id}&lang=es`;
        } else {
          // Default or English preference
          streamUrl = isTv
            ? `https://vidsrc.pm/embed/tv/${id}/1/1`
            : `https://vidsrc.pm/embed/movie/${id}`;
        }

        const bingetrixUrl = `https://bingetrix.sc/watch/${id}`;
        const movidyUrl = isTv
          ? `https://movidy.pw/embed/tv/${id}/1/1`
          : `https://movidy.pw/embed/movie/${id}`;

        return {
          id,
          title,
          year,
          overview: m.overview || 'Sinopsis no disponible en español.',
          poster,
          backdrop,
          rating,
          isTv,
          streamUrl,
          bingetrixUrl,
          movidyUrl,
        };
      });

    res.json({ results: items });
  } catch (err: any) {
    console.error('Search movies error:', err);
    res.status(500).json({ error: 'Error al buscar películas' });
  }
});

// Sports Events Scraper
app.get('/api/sports-events', async (req, res) => {
  let browser;
  try {
    const targetUrl = 'https://www.livesoccertv.com/';
    
    browser = await puppeteer.launch({ 
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox'] 
    });
    const page = await browser.newPage();
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36');
    await page.goto(targetUrl, { waitUntil: 'networkidle2' });
    
    const events = await page.evaluate(() => {
      const items = document.querySelectorAll('a[href*="/match/"]');
      const results: any[] = [];
      items.forEach(item => {
        const text = item.textContent?.trim() || '';
        if (text.includes(' vs ')) {
          results.push({
            id: `sport-${Math.random().toString(36).substring(2, 9)}`,
            title: text.replace(/\s+/g, ' '),
            sport: 'soccer',
            sourceUrl: (item as HTMLAnchorElement).href,
            status: 'live',
            time: 'Live'
          });
        }
      });
      return results.slice(0, 20);
    });
    
    console.log('Scraped events:', events);
    
    await browser.close();
    res.json({ success: true, events });
  } catch (err: any) {
    if (browser) await browser.close();
    console.error('Sports scraper error:', err);
    res.status(500).json({ success: false, error: 'Failed to fetch sports events' });
  }
});

// Sports Match Options Scraper
app.get('/api/sports-match-options', async (req, res) => {
  const matchUrl = req.query.url as string;
  if (!matchUrl) return res.status(400).json({ error: 'Missing URL' });
  
  let browser;
  try {
    browser = await puppeteer.launch({ 
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox'] 
    });
    const page = await browser.newPage();
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36');
    await page.goto(matchUrl, { waitUntil: 'networkidle2' });
    
    const options = await page.evaluate(() => {
      const links = document.querySelectorAll('a[href*="http"]');
      const results: any[] = [];
      links.forEach(link => {
        const url = (link as HTMLAnchorElement).href;
        if (url.includes('stream') || url.includes('player') || url.includes('watch')) {
          results.push({
            label: link.textContent?.trim() || 'Ver Stream',
            url: url
          });
        }
      });
      return results.slice(0, 10);
    });
    
    await browser.close();
    res.json({ success: true, options });
  } catch (err: any) {
    if (browser) await browser.close();
    console.error('Match options scraper error:', err);
    res.status(500).json({ success: false, error: 'Failed to fetch stream options' });
  }
});

  try {
    let finalUrl = targetUrl;
    if (!/^https?:\/\//i.test(finalUrl)) {
      finalUrl = 'https://' + finalUrl;
    }
    const parsed = new URL(finalUrl);
    const response = await fetch(finalUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
      },
    });

    const contentType = response.headers.get('content-type') || 'text/html';
    res.setHeader('Content-Type', contentType);
    res.removeHeader('X-Frame-Options');
    res.removeHeader('Content-Security-Policy');

    if (contentType.includes('text/html')) {
      let html = await response.text();

      // Interceptor script injected into virtual browser:
      // 1. Intercepts link clicks and form submits, converting them to proxy URLs
      // 2. Notifies parent Watch2Gether app of URL changes so other users navigate simultaneously
      // 3. Intercepts HTML5 video play, pause, seek and timeupdate events to synchronize playback across room
      // 4. Blocks popunder and intrusive new window redirects (window.open = noop)
      const syncScript = `
        <base href="${parsed.origin}/">
        <style>
          /* Enhanced Ad-Blocking CSS for common movie portals */
          iframe[src*="doubleclick.net"], 
          iframe[src*="googleads"], 
          iframe[src*="ad-delivery"],
          iframe[src*="adnxs"],
          div[class*="ad-"], 
          div[class*="ads-"],
          div[id*="ad-"], 
          div[id*="ads-"],
          div[class*="banner"],
          .vjs-overlay,
          .player-overlay,
          #over_player,
          .popunder,
          .mgid-box {
            display: none !important;
            visibility: hidden !important;
            pointer-events: none !important;
            opacity: 0 !important;
            height: 0 !important;
            width: 0 !important;
          }
          
          /* Prevent layout shifts from hidden ads */
          body {
            overflow-x: hidden !important;
          }
        </style>
        <script>
          (function() {
            // Strictly block popups and new windows
            const noop = function() { console.log('Action blocked by Watch2Gether Security'); return null; };
            window.open = function(url) {
               console.log('Blocked window.open attempt to:', url);
               return { close: noop, focus: noop, blur: noop, postMessage: noop };
            };
            window.alert = noop;
            window.confirm = function() { return true; };
            window.prompt = noop;
            
            // Prevent "leaving site" dialogs from ads
            window.onbeforeunload = null;
            Object.defineProperty(window, 'onbeforeunload', {
              get: function() { return null; },
              set: function() { },
              configurable: false
            });

            // Listen to ALL clicks to catch target="_blank" and other navigation attempts
            document.addEventListener('click', function(e) {
              const link = e.target.closest('a');
              if (link && link.href) {
                const href = link.getAttribute('href');
                // Ignore hash links and javascript
                if (href && !href.startsWith('#') && !href.startsWith('javascript:')) {
                  e.preventDefault();
                  e.stopPropagation();
                  
                  let resolved = new URL(href, "${finalUrl}").href;
                  
                  // Notify parent to sync navigation for everyone
                  if (window.parent && window.parent !== window) {
                    window.parent.postMessage({ type: 'VIRTUAL_BROWSER_NAVIGATE', url: resolved }, '*');
                  }
                  
                  // Stay within the proxy
                  window.location.href = '/api/proxy-web?url=' + encodeURIComponent(resolved) + '&roomId=${roomId}';
                }
              }
            }, true);

            // Intercept form submissions (common for search and some ad redirects)
            document.addEventListener('submit', function(e) {
              const form = e.target;
              if (form && form.action) {
                e.preventDefault();
                const formData = new FormData(form);
                const params = new URLSearchParams();
                for (const pair of formData.entries()) {
                  params.append(pair[0], pair[1].toString());
                }
                
                const method = form.method.toUpperCase();
                let targetUrl = new URL(form.action, "${finalUrl}").href;
                
                if (method === 'GET') {
                  targetUrl += (targetUrl.includes('?') ? '&' : '?') + params.toString();
                  window.location.href = '/api/proxy-web?url=' + encodeURIComponent(targetUrl) + '&roomId=${roomId}';
                } else {
                  // For POST, we might need more complex handling, but let's at least try to notify
                  console.log('Intercepted POST form submission to:', targetUrl);
                  // Optional: Implement a proxy POST handler if needed
                  form.submit(); // Fallback
                }
              }
            }, true);

            // Auto-detect and attach synchronization listeners to all <video> elements inside proxy
            function attachVideoSyncListeners() {
              const videos = document.querySelectorAll('video');
              videos.forEach(function(vid) {
                if (vid.dataset.w2gListening) return;
                vid.dataset.w2gListening = 'true';

                function sendSyncEvent(action) {
                  if (window.parent && window.parent !== window) {
                    window.parent.postMessage({
                      type: 'VIRTUAL_BROWSER_VIDEO_SYNC',
                      currentTime: vid.currentTime || 0,
                      isPlaying: !vid.paused,
                      duration: vid.duration || 0,
                      action: action || 'sync'
                    }, '*');
                  }
                }

                vid.addEventListener('play', function() { sendSyncEvent('play'); });
                vid.addEventListener('pause', function() { sendSyncEvent('pause'); });
                vid.addEventListener('seeked', function() { sendSyncEvent('seek'); });

                let lastUpdate = 0;
                vid.addEventListener('timeupdate', function() {
                  const now = Date.now();
                  if (now - lastUpdate > 1500 && !vid.paused) {
                    lastUpdate = now;
                    sendSyncEvent('timeupdate');
                  }
                });
              });
            }

            setInterval(attachVideoSyncListeners, 1000);
            window.addEventListener('DOMContentLoaded', attachVideoSyncListeners);
            window.addEventListener('load', attachVideoSyncListeners);

            // Receive remote sync commands from parent Watch2Gether room
            window.addEventListener('message', function(e) {
              if (e.data && e.data.type === 'W2G_REMOTE_VIDEO_COMMAND') {
                const targetTime = e.data.currentTime;
                const shouldPlay = e.data.isPlaying;
                const videos = document.querySelectorAll('video');
                videos.forEach(function(vid) {
                  if (typeof targetTime === 'number' && Math.abs(vid.currentTime - targetTime) > 1.5) {
                    vid.currentTime = targetTime;
                  }
                  if (shouldPlay && vid.paused) {
                    vid.play().catch(function(){});
                  } else if (!shouldPlay && !vid.paused) {
                    vid.pause();
                  }
                });
              }
            });

            // Notify parent when DOM finishes loading
            window.addEventListener('load', function() {
              if (window.parent && window.parent !== window) {
                window.parent.postMessage({ type: 'VIRTUAL_BROWSER_URL_CHANGED', url: "${finalUrl}" }, '*');
              }
            });
          })();
        </script>
      `;

      // Rewrite child iframe src attributes to route through /api/proxy-web so inner video elements are ALSO proxied and intercepted!
      html = html.replace(/<iframe\s+([^>]*?)src=["'](https?:\/\/[^"']+)["']/gi, (match, prefix, iframeSrc) => {
        const proxiedIframeSrc = `/api/proxy-web?url=${encodeURIComponent(iframeSrc)}&roomId=${roomId}`;
        return `<iframe ${prefix}src="${proxiedIframeSrc}"`;
      });

      if (html.includes('<head>')) {
        html = html.replace('<head>', `<head>${syncScript}`);
      } else {
        html = syncScript + html;
      }
      return res.send(html);
    }

    const arrayBuffer = await response.arrayBuffer();
    res.send(Buffer.from(arrayBuffer));
  } catch (err: any) {
    console.error('Virtual browser proxy error:', err);
    res.status(200).send(`
      <div style="background:#090d16;color:#e2e8f0;padding:24px;font-family:sans-serif;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;">
        <h3 style="margin-bottom:8px;color:#f87171;">Cargando Movidy / Portal Externo</h3>
        <p style="color:#94a3b8;font-size:13px;max-width:400px;margin-bottom:16px;">El sitio externo puede requerir apertura directa o estar protegido contra incrustación por proxy.</p>
        <a href="${targetUrl}" target="_blank" style="background:#2563eb;color:white;padding:10px 20px;border-radius:12px;text-decoration:none;font-size:13px;font-weight:bold;box-shadow:0 4px 12px rgba(37,99,235,0.4);">Abrir Portal en Pestaña Nueva</a>
      </div>
    `);
  }
});

// Vite Integration
async function startServer() {
  const PORT = process.env.PORT || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: process.env.DISABLE_HMR !== 'true' },
      appType: 'spa',
    });
    app.use(vite.middlewares);
>>>>>>> 159e7fd (Revert "fix: repair app startup and movie browser")
  } else {
    socket.destroy();
  }
});

app.use(
  compression({
    threshold: 1024,
    level: 4,
    filter: (req, res) => {
      const p = (req.path || '').toLowerCase();
      if (
        p.endsWith('.m3u') ||
        p.endsWith('.m3u8') ||
        p.endsWith('.ts') ||
        p.startsWith('/api/iptv/') ||
        p.startsWith('/api/ts-proxy') ||
        p.startsWith('/api/hls-proxy') ||
        p.startsWith('/api/dvb-live/') ||
        p.startsWith('/api/belix/stream') ||
        p.startsWith('/api/belix/sub') ||
        p.startsWith('/api/belix/seg') ||
        p.startsWith('/api/providers/live') ||
        p.startsWith('/api/providers/sub') ||
        p.startsWith('/api/providers/seg') ||
        p.startsWith('/api/providers/vod') ||
        p.startsWith('/api/providers/series-stream') ||
        p.startsWith('/api/music/stream-proxy')
      ) {
        return false;
      }
      return compression.filter(req, res);
    },
  })
);
app.use(securityHeadersMiddleware);
app.use('/api/ai', express.json({ limit: '10mb' }));
app.use('/api/music/match-tracks', express.json({ limit: '10mb' }));
app.use(express.json({ limit: '2mb' }));
app.use((req, res, next) => {
  if (!req.path.startsWith('/api')) return next();
  const t0 = Date.now();
  res.on('finish', () => {
    runtimeMetrics.recordHttpRequest(res.statusCode, Date.now() - t0);
  });
  next();
});
app.use('/api', serviceMeshGatewayMiddleware);

// Serve ES5 UMD Hls.js locally for Samsung Tizen / LG webOS Smart TVs
app.get('/vendor/hls.min.js', (_req, res) => {
  const hlsPath = path.resolve(__dirname, 'node_modules', 'hls.js', 'dist', 'hls.min.js');
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  applyPublicCacheHeaders(res, 86400, 86400);
  res.sendFile(hlsPath);
});

const roomHub = createRoomHub(app, wss);

const aiRequestRateLimit = createSlidingWindowRateLimiter({
  maxRequests: 24,
  windowMs: 60_000,
  keyPrefix: 'ai-request',
});

const extractStreamRateLimit = createSlidingWindowRateLimiter({
  maxRequests: 60,
  windowMs: 60_000,
  keyPrefix: 'extract-stream',
});

const hlsProxyRateLimit = createSlidingWindowRateLimiter({
  maxRequests: 240,
  windowMs: 60_000,
  keyPrefix: 'hls-proxy',
});

const adminRateLimit = createSlidingWindowRateLimiter({
  maxRequests: 90,
  windowMs: 60_000,
  keyPrefix: 'admin-api',
});

const musicMatchRateLimit = createSlidingWindowRateLimiter({
  maxRequests: 20,
  windowMs: 60_000,
  keyPrefix: 'music-match',
});

app.use('/api/extract/stream', extractStreamRateLimit);
app.use('/api/hls-proxy', hlsProxyRateLimit);
app.use('/api/admin', adminRateLimit);
app.use('/api/music/match-tracks', musicMatchRateLimit);

registerOperationalRoutes(app, {
  getStats: () => ({
    ...roomHub.getStats(),
    uptimeSec: Math.round(process.uptime()),
    activeDvbSessions: getActiveDvbSessionCount(),
  }),
  getPublicOrigin,
  refreshChannelHealth: async (force = true) => {
    const t0 = Date.now();
    const channels = [
      ...SPANISH_TDT_CHANNELS,
      ...CATALA_LIVE_CHANNELS,
      ...getPermanent247SportsMatches(),
      ...getCachedSportsMatches(),
    ];
    await channelHealthMonitor.runSweep(channels, { force });
    workerBridge.recordSweepCycle(Date.now() - t0);
    livePushHub.broadcastPublic('channels:health', { summary: channelHealthMonitor.getSummary(), ts: Date.now() });
  },
});

registerLivePushRoutes(app);
registerAdminRoutes(app, {
  getRoomStats: () => roomHub.getStats(),
  getPublicOrigin,
});

registerExpandedCatalogRoutes(app);
registerProxyRoutes(app, { getPublicOrigin });
registerSportsRoutes(app);
registerDeepLinkRoutes(app, { getPublicOrigin });
registerIptvAndTdtRoutes(app, { getPublicOrigin });
registerWorldTvRoutes(app);
registerEpgRoutes(app);
registerCastellanoCatalogRoutes(app);
registerCatalaCatalogRoutes(app);
registerYouTubeCatalogRoutes(app);
registerClipboxRoutes(app);
registerRbtvRoutes(app);
registerBelixRoutes(app, { getPublicOrigin });
registerProvidersRoutes(app, { getPublicOrigin });
registerAtresplayerRoutes(app);
registerMovistarDaznRoutes(app);
registerMusicRoutes(app);
registerVpnGatewayRoutes(app);
registerEleccionesRoutes(app);
registerVoiceAssistantRoutes(app, {
  getChannels: getLiveVoiceChannels,
  resolveLogoUrl: resolveOfficialChannelLogoUrl,
  getSportsMatches: getLiveVoiceMatches,
});
registerAiMediaRoutes(app);
geminiLiveBridge = setupGeminiLiveWebSocket(httpServer, {
  getChannels: getLiveVoiceChannels,
  getSportsMatches: getLiveVoiceMatches,
});

// ============================================================================
// SIGNED ANDROID APK DOWNLOAD ROUTES
// ============================================================================
app.get(
  ['/RIFFAN-TV-TV.apk', '/riffantv-tv.apk', '/NAIM-CINE-TV.apk', '/tv.apk', '/googletv.apk', '/api/download/apk-tv'],
  (req, res) =>
    sendApkPackageResponse(req, res, {
      rootDir: __dirname,
      variant: 'tv',
      filename: 'RIFFAN-TV-TV.apk',
      candidateFilenames: ['RIFFAN-TV-TV.apk', 'NAIM-CINE-TV.apk'],
      errorMessage: 'Unable to build Google TV APK package',
      logKey: 'tv_apk_build_failed',
      getPublicOrigin,
    })
);

app.get(
  ['/RIFFAN-TV.apk', '/riffantv.apk', '/NAIM-CINE.apk', '/naimcine.apk', '/movil.apk', '/api/download/apk'],
  (req, res) =>
    sendApkPackageResponse(req, res, {
      rootDir: __dirname,
      variant: 'mobile',
      filename: 'RIFFAN-TV.apk',
      candidateFilenames: ['RIFFAN-TV.apk', 'NAIM-CINE.apk'],
      errorMessage: 'Unable to build Mobile APK package',
      logKey: 'mobile_apk_build_failed',
      getPublicOrigin,
    })
);

app.get(
  ['/RIFFAN-MUSIC.apk', '/riffan-music.apk', '/riffanmusic.apk', '/music.apk', '/api/download/apk-music'],
  (req, res) =>
    sendApkPackageResponse(req, res, {
      rootDir: __dirname,
      variant: 'music',
      filename: 'RIFFAN-MUSIC.apk',
      candidateFilenames: ['RIFFAN-MUSIC.apk'],
      errorMessage: 'Unable to build Riffan Music APK package',
      logKey: 'music_apk_build_failed',
      getPublicOrigin,
    })
);

app.get('/music-manifest.webmanifest', (_req, res) => {
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  const publicPath = path.resolve(__dirname, 'public', 'music-manifest.webmanifest');
  const distPath = path.resolve(__dirname, 'dist', 'music-manifest.webmanifest');
  const target = fs.existsSync(publicPath) ? publicPath : distPath;
  if (fs.existsSync(target)) {
    return res.sendFile(target);
  }
  return res.status(404).json({ error: 'Music manifest not found' });
});

let cachedTvHtmlSig = '';
let cachedTvHtmlBody = '';

function sendSmartTvReceiverHtml(res: express.Response) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Surrogate-Control', 'no-store');
  const publicPath = path.resolve(__dirname, 'public', 'tv-receiver.html');
  const distPath = path.resolve(__dirname, 'dist', 'tv-receiver.html');
  const target = fs.existsSync(publicPath) ? publicPath : distPath;
  if (!fs.existsSync(target)) {
    res.status(404).type('text/plain').send('TV receiver not found');
    return;
  }
  try {
    const sig = getTvBuildSignature(__dirname);
    if (!cachedTvHtmlBody || cachedTvHtmlSig !== sig) {
      const raw = fs.readFileSync(target, 'utf8');
      const buildMetaTag = `<script>window.__RIFFAN_TV_BUILD__=${JSON.stringify(sig)};window.__RIFFAN_TV_AUTO_UPDATE__=true;</script>`;
      cachedTvHtmlBody = raw
        .replace('<head>', `<head>\n    ${buildMetaTag}`)
        .replace(/((?:href|src)=["'])(\/tv\/[^"'?]+\.(?:css|js))(["'])/gi, `$1$2?v=${sig}$3`)
        .replace(/((?:href|src)=["'])(\/vendor\/[^"'?]+\.js)(["'])/gi, `$1$2?v=${sig}$3`);
      cachedTvHtmlSig = sig;
    }
    res.status(200).type('html').send(cachedTvHtmlBody);
  } catch {
    res.sendFile(target);
  }
}

app.use(['/tv', '/tvlg', '/lgtv'], (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Surrogate-Control', 'no-store');
  next();
});

app.get(['/tv', '/tv/', '/tvlg', '/tvlg/', '/lgtv', '/lgtv/'], (_req, res) => {
  sendSmartTvReceiverHtml(res);
});

app.get('/', (req, res, next) => {
  if (req.query.web === '1' || req.query.tizen === '1' || req.query.webos === '1' || req.query.room) {
    return next();
  }
  const ua = String(req.headers['user-agent'] || '');
  if (/Web0S|WebOS|LGE|NetCast/i.test(ua)) {
    return res.redirect(302, '/tvlg');
  }
  if (/SMART-TV|SmartTV|Tizen|BRAVIA|Viera|VIDAA|HbbTV|AFTB|AFTT|AFTM|GoogleTV/i.test(ua)) {
    return res.redirect(302, '/tv');
  }
  return next();
});

// ============================================================================
// REST API: VOD CATALOGS, SERIES & AI MOVIE REQUESTS
// ============================================================================
registerVodCatalogRoutes(app);

app.post('/api/ai/request-movie', aiRequestRateLimit, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const query = String(req.body?.query || '').trim();
  const mediaType =
    req.body?.mediaType === 'movie' || req.body?.mediaType === 'tv'
      ? req.body.mediaType
      : 'all';
  const lang = String(req.body?.lang || 'es').slice(0, 5);
  if (query.length < 2) {
    res.status(400).json({
      success: false,
      error: 'Escribe al menos 2 caracteres para buscar la película.',
    });
    return;
  }
  const job = startAiMovieRequest({ query, mediaType, lang });
  res.status(202).json({ success: true, job });
});

app.get('/api/ai/request-movie/:jobId', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const job = getAiMovieRequestJob(String(req.params.jobId || ''));
  if (!job) {
    res.status(404).json({ success: false, error: 'Solicitud no encontrada o expirada.' });
    return;
  }
  res.json({ success: true, job });
});

app.get('/api/catalog/series', (req, res) =>
  handleSeriesCatalogRequest(req, res, {
    fetchTmdbUrlJsonFn: fetchTmdbUrlJson,
    staleCache: seriesCatalogStaleCache,
  })
);

app.get('/api/catalog/tv/:tmdbId', handleTvDetailsRequest);

registerStreamExtractRoute(app, {
  getPublicOrigin,
  rankCandidateTracks,
});

registerStreamResolveRoutes(app, { getPublicOrigin });
registerElectionsRoutes(app);

registerDetailsAndSubtitlesRoutes(app, {
  resolveTmdbIdByTitle,
  extractLocalizedTmdbTitleHints,
});

registerTizenRoutes(app, __dirname);
registerWebOsRoutes(app, __dirname);
// ============================================================================
// DOWNLOADABLE 100-POINT & 100-IMPROVEMENTS AUDIT REPORTS
// ============================================================================
app.get('/api/audit/100-points', (_req, res) => {
  const auditPath = path.resolve(__dirname, 'auditoria-riffantv-100-puntos.md');
  if (!fs.existsSync(auditPath)) {
    return res.status(404).json({ error: 'Audit report not found' });
  }
  res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="auditoria-riffantv-100-puntos.md"');
  res.setHeader('Cache-Control', 'no-cache');
  return res.sendFile(auditPath);
});

app.get('/api/audit/100-improvements', (_req, res) => {
  const auditPath = path.resolve(__dirname, 'auditoria-100-mejoras-f1-f11.md');
  if (!fs.existsSync(auditPath)) {
    return res.status(404).json({ error: '100 improvements report not found' });
  }
  res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="auditoria-100-mejoras-f1-f11.md"');
  res.setHeader('Cache-Control', 'no-cache');
  return res.sendFile(auditPath);
});

app.get('/api/audit/improvements-summary', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  return res.json({ ok: true, ...getImprovementsSummary() });
});

app.get('/api/gyro/active-room', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  return res.json({ ok: true, active: getLatestActiveGyroRoom() });
});

// ============================================================================
// PWA SERVICE WORKER: SERVE PRODUCTION DIST SW.JS OR CLEAN NOOP IN DEV
// ============================================================================
app.get(['/sw.js', '/service-worker.js'], (_req, res) => {
  const distSw = path.resolve(__dirname, 'dist', 'sw.js');
  if (ENV.isProd && fs.existsSync(distSw)) {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    return res.sendFile(distSw);
  }
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.send(`self.addEventListener('message', (e) => { if (e.data?.type === 'SKIP_WAITING') self.skipWaiting(); });`);
});

// ============================================================================
// VITE + PRODUCTION STATIC MOUNTING (INSTANT PORT 3000 BINDING)
// ============================================================================
async function startServer() {
  const PORT = ENV.port;
  const isProd = ENV.isProd;

  // Guarantee unknown /api/* routes always return JSON instead of falling through to SPA index.html
  app.use('/api', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(404).json({
      success: false,
      error: 'Endpoint API no encontrado',
    });
  });

  app.use(expressErrorHandler);

  mountSpaFrontend(app, {
    rootDir: __dirname,
    isProd,
    httpServer,
    getPublicOrigin,
    sendSmartTvReceiverHtml,
  });

  httpServer.on('error', (err) => {
    logger.error({ err, port: PORT }, 'http_server_listen_error');
  });

  if (ENV.nodeEnv !== 'test') {
    const hydratedProviders = hydrateWarmProviderCachesFromDiskSync();
    if (hydratedProviders > 0) {
      logger.info({ hydratedProviders }, 'xtream_disk_cache_hydrated');
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    logger.info({ port: PORT, env: ENV.nodeEnv }, 'naim_cine_engine_started');
    if (ENV.nodeEnv !== 'test') {
      setImmediate(() => {
        try {
          void initializeTelemetryStore().then(() => pruneOldTelemetryRecords(14)).catch(() => {});
          livePushHub.start();
          workerBridge.start();
          roomPubSubBridge.startSyncLoop();
          // Stagger cold-start prewarm jobs to prevent simultaneous network/DNS congestion
          void resolveActiveGnulaMirrors().catch((err) => logger.warn({ err }, 'prewarm_gnula_failed'));
          setTimeout(() => {
            void refreshLiveIptvRegistry(false)
              .then(() =>
                channelHealthMonitor.prewarmFlagshipSignals(
                  [
                    ...TDT_DAZN_AND_MOVISTAR_SPORTS_CHANNELS,
                    ...applySyncedStreamsToChannels(SPANISH_TDT_CHANNELS),
                  ],
                  36
                )
              )
              .catch((err) => logger.warn({ err }, 'prewarm_iptv_failed'));
          }, 250).unref?.();
          setTimeout(() => {
            void refreshFamelackAndWorldCatalog(false).catch((err) => logger.warn({ err }, 'prewarm_world_failed'));
          }, 600).unref?.();
          setTimeout(() => {
            void prewarmTodayFootballBoard().catch((err) => logger.warn({ err }, 'prewarm_football_failed'));
          }, 950).unref?.();
          setTimeout(() => {
            void getMovistarDaznHome().catch((err) => logger.warn({ err }, 'prewarm_dazn_failed'));
            void initBelixFromEnv().catch((err) => logger.warn({ err }, 'prewarm_belix_failed'));
          }, 1350).unref?.();
          setTimeout(() => {
            void prewarmAllDefaultProviders().catch((err) =>
              logger.warn({ err }, 'prewarm_xtream_providers_failed')
            );
          }, 1750).unref?.();
          channelHealthMonitor.startScheduler(
            () => [
              ...applySyncedStreamsToChannels(SPANISH_TDT_CHANNELS),
              ...CATALA_LIVE_CHANNELS,
              ...getPermanent247SportsMatches(),
              ...getCachedSportsMatches(),
            ],
            2 * 60 * 1000,
            1_500
          );
          startCatalogRefreshScheduler(15 * 60 * 1000);
        } catch (err) {
          logger.error({ err }, 'background_scheduler_init_error');
        }
      });
    }
  });
}

startServer().catch((err) => {
  logger.error({ err }, 'fatal_start_server_error');
});

const shutdownHandler = createGracefulShutdownHandler({
  httpServer,
  wss,
  stopTimers: [
    () => channelHealthMonitor.stopScheduler(),
    () => stopCatalogRefreshScheduler(),
    () => livePushHub.stop(),
    () => workerBridge.stop(),
    () => roomPubSubBridge.stopSyncLoop(),
  ],
  cleanupSessions: [
    () => {
      destroyAllLiveDvbSessions();
    },
    () => closeTelemetryStore(),
  ],
});

process.on('uncaughtException', (err) => {
  logger.error({ err }, 'uncaught_exception');
});
process.on('unhandledRejection', (reason) => {
  logger.error({ reason }, 'unhandled_rejection');
});
process.on('SIGTERM', () => {
  void shutdownHandler('SIGTERM');
});
process.on('SIGINT', () => {
  void shutdownHandler('SIGINT');
});
