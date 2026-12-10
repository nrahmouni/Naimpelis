import crypto from 'crypto';
import dns from 'dns';
import fs from 'fs';
import express from 'express';
import compression from 'compression';
import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import path from 'path';
import { fileURLToPath } from 'url';
import { ENV, ROOT_DIR } from './server/config/env.ts';
import { resolveOfficialChannelLogoUrl } from './src/shared/channelLogos.ts';
import { emitStructuredLog, logger } from './server/utils/logger.ts';
import { observability } from './server/services/observabilityService.ts';
import { readGeneratedAssetSafe } from './server/services/dataAssetsService.ts';
import {
  applyPublicCacheHeaders,
  createSlidingWindowRateLimiter,
  expressErrorHandler,
  securityHeadersMiddleware,
} from './server/middleware/errorHandler.ts';
import { serviceMeshGatewayMiddleware } from './server/gateway/serviceMesh.ts';
import { resolveSafePublicOrigin } from './server/utils/ssrfGuard.ts';
import { initializeTelemetryStore, closeTelemetryStore, pruneOldTelemetryRecords } from './server/services/telemetryStore.ts';
import { serverMetricsCollector } from './server/services/serverMetricsService.ts';
import { registerOperationalRoutes } from './server/routes/health.ts';
import { registerExpandedCatalogRoutes } from './server/routes/expandedCatalog.ts';
import { registerProxyRoutes } from './server/routes/proxies.ts';
import { registerVoiceAssistantRoutes } from './server/routes/voiceAssistant.ts';
import { registerAiMediaRoutes } from './server/routes/aiStudio/aiMediaRoutes.ts';
import { setupGeminiLiveWebSocket } from './server/routes/geminiLive.ts';
import { registerYouTubeCatalogRoutes } from './server/routes/youtubeCatalog.ts';
import {
  registerSportsRoutes,
  getFootballBoardMatches,
  getPermanent247SportsMatches,
  getCachedSportsMatches,
  getLiveVoiceMatches,
  prewarmTodayFootballBoard,
} from './server/routes/sports.ts';
import { registerDeepLinkRoutes } from './server/routes/deepLinkResolver.ts';
import {
  registerIptvAndTdtRoutes,
  getLiveVoiceChannels,
  prewarmTopTdtLiveChannels,
} from './server/routes/iptv.ts';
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
import { registerClipboxRoutes } from './server/routes/clipboxRoutes.ts';
import { registerRbtvRoutes } from './server/routes/rbtvRoutes.ts';
import { registerBelixRoutes } from './server/routes/belixRoutes.ts';
import { registerFutbolVivoRoutes } from './server/routes/futbolVivoRoutes.ts';
import { fetchFutbolVivoCatalog } from './server/services/futbolVivoService.ts';
import { registerProvidersRoutes } from './server/routes/providersRoutes.ts';
import { registerAtresplayerRoutes } from './server/routes/atresplayerRoutes.ts';
import { registerMovistarDaznRoutes } from './server/routes/movistarDaznRoutes.ts';
import { registerMusicRoutes } from './server/routes/musicRoutes.ts';
import { registerVpnGatewayRoutes } from './server/routes/vpnGatewayRoutes.ts';
import { registerEleccionesRoutes } from './server/routes/eleccionesRoutes.ts';
import { registerCastRoutes } from './server/routes/castRoutes.ts';
import { registerPushRoutes } from './server/routes/pushRoutes.ts';
import { registerClipsRoutes } from './server/routes/clipsRoutes.ts';
import { registerCineStudioRoutes } from './server/routes/cineStudioRoutes.ts';
import { registerDriveStreamRoutes } from './server/routes/driveStreamRoutes.ts';
import { getMovistarDaznHome } from './server/services/movistarDaznCatalogService.ts';
import { initBelixFromEnv } from './server/services/belix/belixXtreamClient.ts';
import {
  getAllWarmProviderCatalogs,
  hydrateWarmProviderCachesFromDiskAsync,
  prewarmAllDefaultProviders,
  prewarmAllLiveProviders,
  waitForWarmLiveCatalogs,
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
import { registerAuthRoutes } from './server/routes/authRoutes.ts';
import { ensureInitialAdminUser } from './server/services/localAuthService.ts';
import { registerTizenRoutes } from './server/routes/tizenRoutes.ts';
import { registerWebOsRoutes } from './server/routes/webosRoutes.ts';
import { getTvBuildSignature } from './server/utils/tvBuildSignature.ts';
import { getLatestActiveGyroRoom } from './server/ws/handlers/racingGyroHandlers.ts';
import { shutdownAllMatchEventWatchers } from './server/services/liveGoalStreamService.ts';
import {
  startTeamAutoGoalDvrService,
  stopTeamAutoGoalDvrService,
} from './server/services/teamAutoGoalDvrService.ts';

// Prefer IPv4 to avoid transient container IPv6 socket resets with upstream CDNs
dns.setDefaultResultOrder('ipv4first');

const __filename = fileURLToPath(import.meta.url);
void __filename;
const __dirname = ROOT_DIR;
void __dirname;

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
    ENV.publicDomain || undefined
  );
}

// ============================================================================
// EXPRESS + WEBSOCKET SERVER INITIALIZATION
// ============================================================================
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);
app.set('etag', 'strong');
const httpServer = createServer(app);
httpServer.keepAliveTimeout = 65_000;
httpServer.headersTimeout = 66_000;
// Disable global 30s requestTimeout so video streaming, long MP4 downloads, VOD remuxes, and zip bundles never abort mid-stream
httpServer.requestTimeout = 0;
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
  } else if (pathname === '/ws/gemini-live' && geminiLiveBridge) {
    geminiLiveBridge.handleUpgrade(req, socket, head);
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
        p.startsWith('/api/futbolvivo/live') ||
        p.startsWith('/api/futbolvivo/sub') ||
        p.startsWith('/api/futbolvivo/seg') ||
        p.startsWith('/api/providers/live') ||
        p.startsWith('/api/providers/sub') ||
        p.startsWith('/api/providers/seg') ||
        p.startsWith('/api/providers/vod') ||
        p.startsWith('/api/providers/series-stream') ||
        p.startsWith('/api/music/stream-proxy') ||
        p.startsWith('/api/cast/media') ||
        p.startsWith('/api/drive/media/') ||
        p.startsWith('/api/clips/') ||
        p.startsWith('/api/cinestudio/') ||
        p.startsWith('/api/sports/match-events/stream')
      ) {
        return false;
      }
      return compression.filter(req, res);
    },
  })
);
app.use(securityHeadersMiddleware);
app.use('/api', (req, res, next) => {
  const rawOrigin = String(req.headers.origin || '').trim();
  const isSensitivePath =
    req.path.startsWith('/auth') ||
    req.path.startsWith('/user') ||
    req.path.startsWith('/admin');

  if (isSensitivePath) {
    if (rawOrigin) {
      let allowed = false;
      try {
        const originHost = new URL(rawOrigin).host.toLowerCase();
        const forwardedHost = String(req.headers['x-forwarded-host'] || '')
          .split(',')[0]
          .trim()
          .toLowerCase();
        const requestHost = forwardedHost || String(req.get('host') || '').trim().toLowerCase();
        const configuredHost = ENV.publicBaseUrl ? new URL(ENV.publicBaseUrl).host.toLowerCase() : '';
        allowed = Boolean(
          (requestHost && originHost === requestHost) ||
          (configuredHost && originHost === configuredHost)
        );
      } catch {
        allowed = false;
      }
      if (allowed) {
        res.setHeader('Access-Control-Allow-Origin', rawOrigin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Vary', 'Origin');
      }
    }
  } else if (rawOrigin) {
    res.setHeader('Access-Control-Allow-Origin', rawOrigin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
  } else {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, Range, X-Riffan-User-Id, X-Requested-With, Accept, Cache-Control'
  );
  res.setHeader(
    'Access-Control-Expose-Headers',
    'Content-Range, Content-Length, Accept-Ranges, Content-Disposition, X-Clip-Poster-Base64, X-Clip-Duration-Sec, X-Clip-Audio-Peak-Sec, X-Clip-Shared-Id'
  );
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});
app.use('/api/ai', express.json({ limit: '10mb' }));
app.use('/api/music/match-tracks', express.json({ limit: '10mb' }));
app.use(express.json({ limit: '2mb' }));
app.use((req, res, next) => {
  if (!req.path.startsWith('/api')) return next();
  const existingId = String(req.headers['x-request-id'] || '').trim();
  const reqId = existingId && existingId.length <= 64 ? existingId : crypto.randomBytes(6).toString('hex');
  req.headers['x-request-id'] = reqId;
  res.setHeader('X-Request-Id', reqId);
  const t0 = Date.now();
  res.on('finish', () => {
    const durationMs = Date.now() - t0;
    runtimeMetrics.recordHttpRequest(res.statusCode, durationMs);
    const isMediaStreamRoute =
      req.path.startsWith('/api/hls-proxy') ||
      req.path.startsWith('/api/ts-proxy') ||
      req.path.startsWith('/api/dvb-live') ||
      req.path.startsWith('/api/providers/') ||
      req.path.startsWith('/api/belix/stream') ||
      req.path.startsWith('/api/belix/seg');

    if (res.statusCode >= 500) {
      emitStructuredLog({
        level: 'error',
        component: 'http',
        requestId: reqId,
        durationMs,
        message: `http_${res.statusCode}_${req.method}_${req.path}`,
        context: { statusCode: res.statusCode, method: req.method, path: req.path },
      });
    } else if (!isMediaStreamRoute && durationMs >= 2000) {
      observability.recordLatency('http', durationMs, {
        slowThresholdMs: 2000,
        requestId: reqId,
        message: `http_slow_route_${req.method}_${req.path}`,
        context: { statusCode: res.statusCode, method: req.method, path: req.path },
      });
    } else {
      observability.recordLatency('http', durationMs);
    }
  });
  next();
});
app.use('/api', serviceMeshGatewayMiddleware);

app.get('/api/assets/generated/:filename', async (req, res) => {
  const asset = await readGeneratedAssetSafe(String(req.params.filename || ''));
  if (!asset) {
    res.status(404).json({ ok: false, error: 'Asset not found' });
    return;
  }
  res.setHeader('Content-Type', asset.mimeType);
  res.setHeader('Content-Length', String(asset.sizeBytes));
  applyPublicCacheHeaders(res, 3600, 86400);
  res.sendFile(asset.fullPath);
});

// Serve ES5 UMD Hls.js locally for Samsung Tizen / LG webOS Smart TVs
app.get('/vendor/hls.min.js', (_req, res) => {
  const hlsPath = path.resolve(__dirname, 'node_modules', 'hls.js', 'dist', 'hls.min.js');
  if (fs.existsSync(hlsPath)) {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    applyPublicCacheHeaders(res, 86400, 86400);
    return res.sendFile(hlsPath);
  }
  return res.redirect(302, 'https://cdn.jsdelivr.net/npm/hls.js@1.7.4/dist/hls.min.js');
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
registerAuthRoutes(app);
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
registerFutbolVivoRoutes(app, { getPublicOrigin });
registerProvidersRoutes(app, { getPublicOrigin });
registerAtresplayerRoutes(app);
registerMovistarDaznRoutes(app);
registerMusicRoutes(app);
registerVpnGatewayRoutes(app);
registerEleccionesRoutes(app);
registerPushRoutes(app);
registerClipsRoutes(app);
registerCineStudioRoutes(app);
registerDriveStreamRoutes(app);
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

function hasNonEmptyVersionParam(req: express.Request): boolean {
  const raw = req.query.v;
  if (typeof raw === 'string') {
    return raw.trim().length > 0;
  }
  if (Array.isArray(raw) && typeof raw[0] === 'string') {
    return raw[0].trim().length > 0;
  }
  return false;
}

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
        .replace(
          /((?:href|src)=["'])(\/tv\/[^"'?]+\.(?:css|js))(?:\?[^"']*)?(["'])/gi,
          `$1$2?v=${sig}$3`
        )
        .replace(
          /((?:href|src)=["'])(\/vendor\/[^"'?]+\.js)(?:\?[^"']*)?(["'])/gi,
          `$1$2?v=${sig}$3`
        );
      cachedTvHtmlSig = sig;
    }
    res.status(200).type('html').send(cachedTvHtmlBody);
  } catch {
    res.sendFile(target);
  }
}

app.use('/tv', (req, res, next) => {
  if (/\.(?:js|css)$/i.test(req.path)) {
    if (hasNonEmptyVersionParam(req)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } else {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    }
    next();
    return;
  }
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Surrogate-Control', 'no-store');
  next();
});

app.use('/vendor', (req, res, next) => {
  if (/\.js$/i.test(req.path) && hasNonEmptyVersionParam(req)) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  }
  next();
});

app.use(['/tvlg', '/lgtv'], (_req, res, next) => {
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

registerDetailsAndSubtitlesRoutes(app, {
  resolveTmdbIdByTitle,
  extractLocalizedTmdbTitleHints,
});

registerTizenRoutes(app, __dirname);
registerWebOsRoutes(app, __dirname);
registerCastRoutes(app);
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
  const auditPath = path.resolve(ROOT_DIR, 'auditoria-100-mejoras-f1-f11.md');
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
// PWA SERVICE WORKER: SERVE PRODUCTION DIST SW.JS OR PUSH-CAPABLE SW IN DEV
// ============================================================================
app.get('/sw-push.js', (_req, res) => {
  const publicPushSw = path.resolve(ROOT_DIR, 'public', 'sw-push.js');
  const distPushSw = path.resolve(ROOT_DIR, 'dist', 'sw-push.js');
  const target = fs.existsSync(publicPushSw) ? publicPushSw : distPushSw;
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  if (fs.existsSync(target)) {
    return res.sendFile(target);
  }
  return res.status(404).type('text/plain').send('// sw-push.js not found');
});

app.get(['/sw.js', '/service-worker.js'], (_req, res) => {
  const distSw = path.resolve(ROOT_DIR, 'dist', 'sw.js');
  if (ENV.isProd && fs.existsSync(distSw)) {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    return res.sendFile(distSw);
  }
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.send(
    [
      "importScripts('/sw-push.js');",
      "self.addEventListener('install', () => { self.skipWaiting(); });",
      "self.addEventListener('activate', (e) => { e.waitUntil(self.clients.claim()); });",
      "self.addEventListener('message', (e) => { if (e.data?.type === 'SKIP_WAITING') self.skipWaiting(); });",
    ].join('\n')
  );
});

// ============================================================================
// VITE + PRODUCTION STATIC MOUNTING (INSTANT PORT 3000 BINDING)
// ============================================================================
let topTdtWarmupTimer: ReturnType<typeof setTimeout> | null = null;
let topTdtWarmupInterval: ReturnType<typeof setInterval> | null = null;
let pgPruneInterval: ReturnType<typeof setInterval> | null = null;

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
    rootDir: ROOT_DIR,
    isProd,
    httpServer,
    getPublicOrigin,
    sendSmartTvReceiverHtml,
  });

  let listenAttempts = 0;
  const maxListenAttempts = 10;

  function bindHttpServer() {
    httpServer.listen(PORT, '0.0.0.0', () => {
      logger.info({ port: PORT, env: ENV.nodeEnv }, 'naim_cine_engine_started');
      if (ENV.nodeEnv !== 'test') {
        setTimeout(() => {
          try {
            void ensureInitialAdminUser().catch((err) => logger.warn({ err }, 'initial_admin_seed_failed'));
            void initializeTelemetryStore().then(() => pruneOldTelemetryRecords(14)).catch(() => {});
            serverMetricsCollector.start();
            pgPruneInterval = setInterval(() => {
              void pruneOldTelemetryRecords(14).catch(() => {});
            }, 6 * 60 * 60 * 1000);
            pgPruneInterval.unref?.();
            livePushHub.start();
            workerBridge.start();
            roomPubSubBridge.startSyncLoop();
            void hydrateWarmProviderCachesFromDiskAsync()
              .then((hydratedProviders) => {
                if (hydratedProviders > 0) {
                  logger.info({ hydratedProviders }, 'xtream_disk_cache_hydrated');
                }
              })
              .catch((err) => logger.warn({ err }, 'xtream_disk_cache_hydrate_failed'))
              .finally(() => {
                if (getAllWarmProviderCatalogs().length < 6) {
                  void prewarmAllLiveProviders().catch((err) =>
                    logger.warn({ err }, 'prewarm_xtream_live_failed')
                  );
                }
                setTimeout(() => {
                  void prewarmAllDefaultProviders().catch((err) =>
                    logger.warn({ err }, 'prewarm_xtream_providers_failed')
                  );
                }, 400).unref?.();
              });

            // Stagger cold-start prewarm jobs after HTTP + Vite readiness to avoid blocking boot probes
            setTimeout(() => {
              void resolveActiveGnulaMirrors().catch((err) => logger.warn({ err }, 'prewarm_gnula_failed'));
            }, 400).unref?.();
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
            }, 1000).unref?.();
            setTimeout(() => {
              void refreshFamelackAndWorldCatalog(false).catch((err) => logger.warn({ err }, 'prewarm_world_failed'));
            }, 1400).unref?.();
            setTimeout(() => {
              void waitForWarmLiveCatalogs(2800)
                .catch(() => [])
                .finally(() => {
                  void prewarmTodayFootballBoard().catch((err) =>
                    logger.warn({ err }, 'prewarm_football_failed')
                  );
                });
              startTeamAutoGoalDvrService(() => getFootballBoardMatches({ lang: 'ES' }));
            }, 1200).unref?.();
            setTimeout(() => {
              void getMovistarDaznHome().catch((err) => logger.warn({ err }, 'prewarm_dazn_failed'));
              void initBelixFromEnv().catch((err) => logger.warn({ err }, 'prewarm_belix_failed'));
              void fetchFutbolVivoCatalog().catch((err) => logger.warn({ err }, 'prewarm_futbolvivo_failed'));
            }, 2200).unref?.();
            setTimeout(() => {
              channelHealthMonitor.startScheduler(
                () => [
                  ...applySyncedStreamsToChannels(SPANISH_TDT_CHANNELS),
                  ...CATALA_LIVE_CHANNELS,
                  ...getPermanent247SportsMatches(),
                  ...getCachedSportsMatches(),
                ],
                5 * 60 * 1000,
                18_000
              );
            }, 4_500).unref?.();
            topTdtWarmupTimer = setTimeout(() => {
              void prewarmTopTdtLiveChannels().catch((err) =>
                logger.warn({ err }, 'prewarm_top_tdt_failed')
              );
            }, 6_000);
            topTdtWarmupTimer.unref?.();
            topTdtWarmupInterval = setInterval(() => {
              void prewarmTopTdtLiveChannels().catch((err) =>
                logger.warn({ err }, 'prewarm_top_tdt_interval_failed')
              );
            }, 4 * 60 * 1000);
            topTdtWarmupInterval.unref?.();
            startCatalogRefreshScheduler(15 * 60 * 1000);
          } catch (err) {
            logger.error({ err }, 'background_scheduler_init_error');
          }
        }, 200).unref?.();
      }
    });
  }

  httpServer.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE' && listenAttempts < maxListenAttempts) {
      listenAttempts += 1;
      logger.warn({ port: PORT, attempt: listenAttempts }, 'port_in_use_retrying_listen');
      setTimeout(() => {
        try {
          httpServer.close();
        } catch {}
        bindHttpServer();
      }, 350);
      return;
    }
    logger.error({ err, port: PORT }, 'http_server_listen_error');
    process.exit(1);
  });

  bindHttpServer();
}

startServer().catch((err) => {
  logger.error({ err }, 'fatal_start_server_error');
});

const shutdownHandler = createGracefulShutdownHandler({
  httpServer,
  wss,
  stopTimers: [
    () => {
      if (topTdtWarmupTimer) {
        clearTimeout(topTdtWarmupTimer);
        topTdtWarmupTimer = null;
      }
      if (topTdtWarmupInterval) {
        clearInterval(topTdtWarmupInterval);
        topTdtWarmupInterval = null;
      }
      if (pgPruneInterval) {
        clearInterval(pgPruneInterval);
        pgPruneInterval = null;
      }
      serverMetricsCollector.stop();
    },
    () => channelHealthMonitor.stopScheduler(),
    () => stopCatalogRefreshScheduler(),
    () => livePushHub.stop(),
    () => workerBridge.stop(),
    () => roomPubSubBridge.stopSyncLoop(),
  ],
  cleanupSessions: [
    () => {
      destroyAllLiveDvbSessions();
      shutdownAllMatchEventWatchers();
      stopTeamAutoGoalDvrService();
    },
    () => closeTelemetryStore(),
  ],
});

process.on('uncaughtException', (err) => {
  emitStructuredLog({
    level: 'error',
    component: 'http',
    message: `uncaught_exception: ${err instanceof Error ? err.message : String(err)}`,
    context: { stack: err instanceof Error ? err.stack?.slice(0, 600) : undefined },
  });
});
process.on('unhandledRejection', (reason) => {
  emitStructuredLog({
    level: 'error',
    component: 'http',
    message: `unhandled_rejection: ${reason instanceof Error ? reason.message : String(reason)}`,
    context: { stack: reason instanceof Error ? reason.stack?.slice(0, 600) : undefined },
  });
});
process.on('SIGTERM', () => {
  void shutdownHandler('SIGTERM');
});
process.on('SIGINT', () => {
  void shutdownHandler('SIGINT');
});
