import dns from 'dns';
import express from 'express';
import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import compression from 'compression';

import { ENV } from './server/config/env.ts';
import { logger } from './server/utils/logger.ts';
import {
  applyPublicCacheHeaders,
  createSlidingWindowRateLimiter,
  expressErrorHandler,
  securityHeadersMiddleware,
} from './server/middleware/errorHandler.ts';
import { serviceMeshGatewayMiddleware } from './server/gateway/serviceMesh.ts';
import {
  isAllowedPublicOriginHostname,
  resolveSafePublicOrigin,
} from './server/utils/ssrfGuard.ts';
import { killAllActiveFfmpegProcesses } from './server/services/clipFfmpegRenderer.ts';
import { getTvBuildSignature } from './server/utils/tvBuildSignature.ts';
import { createGracefulShutdownHandler } from './server/utils/gracefulShutdown.ts';
import { createRoomHub } from './server/ws/roomHub.ts';
import { registerOperationalRoutes } from './server/routes/health.ts';
import { livePushHub, registerLivePushRoutes } from './server/services/livePushHub.ts';
import { runtimeMetrics } from './server/services/runtimeMetricsCollector.ts';
import { channelHealthMonitor } from './server/services/channelHealthMonitor.ts';
import { workerBridge } from './server/services/workerBridge.ts';
import { roomPubSubBridge } from './server/services/roomPubSubBridge.ts';
import {
  closeTelemetryStore,
  initializeTelemetryStore,
  pruneOldTelemetryRecords,
} from './server/services/telemetryStore.ts';
import {
  destroyAllLiveDvbSessions,
  getActiveDvbSessionCount,
} from './server/routes/proxies/dvbTranscoder.ts';
import { SPANISH_TDT_CHANNELS } from './server/data/tdtChannels.ts';
import { CATALA_LIVE_CHANNELS } from './server/data/catalaMoviesAndChannels.ts';
import { TDT_DAZN_AND_MOVISTAR_SPORTS_CHANNELS } from './server/data/tdtDaznSportsChannels.ts';
import { getPermanent247SportsMatches } from './server/routes/sportsHelpers/sportsChannels247.ts';
import {
  getCachedSportsMatches,
  getFootballBoardMatches,
  getLiveVoiceMatches,
  prewarmTodayFootballBoard,
  registerSportsRoutes,
} from './server/routes/sports.ts';
import { registerAdminRoutes } from './server/routes/adminRoutes.ts';
import { registerExpandedCatalogRoutes } from './server/routes/expandedCatalog.ts';
import { registerProxyRoutes } from './server/routes/proxies.ts';
import { ensureRuntimeFfmpegBinaries } from './server/routes/proxies/proxyUtils.ts';
import { registerDeepLinkRoutes } from './server/routes/deepLinkResolver.ts';
import {
  getLiveVoiceChannels,
  prewarmTopTdtLiveChannels,
  registerIptvAndTdtRoutes,
} from './server/routes/iptv.ts';
import { registerWorldTvRoutes } from './server/routes/worldTvRoutes.ts';
import { registerEpgRoutes } from './server/services/epgService.ts';
import { registerCastellanoCatalogRoutes } from './server/routes/castellanoCatalog.ts';
import { registerCatalaCatalogRoutes } from './server/routes/catalaCatalog.ts';
import { registerYouTubeCatalogRoutes } from './server/routes/youtubeCatalog.ts';
import { registerClipboxRoutes } from './server/routes/clipboxRoutes.ts';
import { registerRbtvRoutes } from './server/routes/rbtvRoutes.ts';
import { registerBelixRoutes } from './server/routes/belixRoutes.ts';
import { registerProvidersRoutes } from './server/routes/providersRoutes.ts';
import { registerAtresplayerRoutes } from './server/routes/atresplayerRoutes.ts';
import { registerMovistarDaznRoutes } from './server/routes/movistarDaznRoutes.ts';
import { registerMusicRoutes } from './server/routes/musicRoutes.ts';
import { registerVpnGatewayRoutes } from './server/routes/vpnGatewayRoutes.ts';
import { registerEleccionesRoutes } from './server/routes/eleccionesRoutes.ts';
import { registerPushRoutes } from './server/routes/pushRoutes.ts';
import { registerClipsRoutes } from './server/routes/clipsRoutes.ts';
import { registerDriveStreamRoutes } from './server/routes/driveStreamRoutes.ts';
import { registerCreatorStudioRoutes } from './server/routes/creatorStudioRoutes.ts';
import { registerReactLabRoutes } from './server/routes/reactLabRoutes.ts';
import { registerVoiceAssistantRoutes } from './server/routes/voice/voiceRoutes.ts';
import { registerAiMediaRoutes } from './server/routes/aiStudio/aiMediaRoutes.ts';
import { setupGeminiLiveWebSocket } from './server/routes/geminiLive.ts';
import { sendApkPackageResponse } from './server/routes/catalog/apkDownloadHelper.ts';
import { registerVodCatalogRoutes } from './server/routes/vodCatalogRoutes.ts';
import {
  getAiMovieRequestJob,
  startAiMovieRequest,
} from './server/services/aiMovieRequestService.ts';
import {
  handleSeriesCatalogRequest,
  seriesCatalogStaleCache,
} from './server/routes/catalog/seriesCatalogHandler.ts';
import { handleTvDetailsRequest } from './server/routes/catalog/tvDetailsHandler.ts';
import { fetchTmdbUrlJson } from './server/services/tmdbService.ts';
import { registerStreamExtractRoute } from './server/routes/streamExtractRoutes.ts';
import { rankCandidateTracks } from './server/services/trackRankingService.ts';
import { registerDetailsAndSubtitlesRoutes } from './server/routes/detailsAndSubtitles.ts';
import {
  extractLocalizedTmdbTitleHints,
  resolveTmdbIdByTitle,
} from './server/services/tmdbCatalogHelpers.ts';
import { registerTizenRoutes } from './server/routes/tizenRoutes.ts';
import { registerFlemishTtsRoutes } from './server/routes/flemishTtsRoutes.ts';
import { registerMagicCamRoutes } from './server/routes/magicCamRoutes.ts';
import { registerCouchPlayRoutes } from './server/routes/couchPlayRoutes.ts';
import { registerWebOsRoutes } from './server/routes/webosRoutes.ts';
import { registerCastRoutes } from './server/routes/castRoutes.ts';
import { registerArcadeReposRoutes } from './server/routes/arcadeReposRoutes.ts';
import { getImprovementsSummary } from './server/services/improvementsRegistry.ts';
import { getLatestActiveGyroRoom } from './server/ws/handlers/racingGyroHandlers.ts';
import { mountSpaFrontend } from './server/routes/spaFrontendMount.ts';
import {
  hydrateWarmProviderCachesFromDiskAsync,
  prewarmAllDefaultProviders,
} from './server/services/providers/xtreamMultiProviderService.ts';
import { resolveActiveGnulaMirrors } from './server/extractors/gnulaHelpers/gnulaMirrorsAndParser.ts';
import {
  applySyncedStreamsToChannels,
  refreshLiveIptvRegistry,
} from './server/services/iptvPlaylistService.ts';
import { refreshFamelackAndWorldCatalog } from './server/services/famelackIptvService.ts';
import {
  startTeamAutoGoalDvrService,
  stopTeamAutoGoalDvrService,
} from './server/services/teamAutoGoalDvrService.ts';
import {
  initServerGoogleDriveSync,
  stopServerGoogleDriveSync,
} from './server/services/serverGoogleDriveSync.ts';
import { getMovistarDaznHome } from './server/services/movistarDaznCatalogService.ts';
import { initBelixFromEnv } from './server/services/belix/belixXtreamClient.ts';
import {
  startCatalogRefreshScheduler,
  stopCatalogRefreshScheduler,
} from './server/services/catalogRefreshService.ts';
import { shutdownAllMatchEventWatchers } from './server/services/liveGoalStreamService.ts';
import { shutdownAllStudioRecordings } from './server/services/creatorStudioService.ts';
import { resolveOfficialChannelLogoUrl } from './src/shared/channelLogos.ts';
import { startPreWarmDaemon, stopPreWarmDaemon } from './server/services/preWarmScheduler.ts';
import {
  CURATED_4K_MOVIE_IDS,
  CURATED_4K_MOVIE_SET,
  CURATED_4K_SERIES_IDS,
  CURATED_4K_SERIES_SET,
} from './server/data/vodConstants.ts';

dns.setDefaultResultOrder('ipv4first');

const __filename = fileURLToPath(import.meta.url);
const __moduleDir = path.dirname(__filename);
const __dirname =
  path.basename(__moduleDir) === 'dist-server' ? path.resolve(__moduleDir, '..') : __moduleDir;

function getPublicOrigin(req: express.Request): string {
  return resolveSafePublicOrigin(
    {
      queryOrigin: String(req.query.origin || ''),
      forwardedProto: String(req.headers['x-forwarded-proto'] || ''),
      forwardedHost: String(req.headers['x-forwarded-host'] || ''),
      hostHeader: String(req.get('host') || ''),
      protocol: req.protocol,
    },
    ENV.publicDomain || 'tvriffan.ai.studio'
  );
}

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

function isAllowedBrowserOrigin(rawOrigin: string, hostHeader?: string): boolean {
  if (!rawOrigin) return true;
  try {
    const parsed = new URL(rawOrigin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (isAllowedPublicOriginHostname(host, ENV.publicDomain)) return true;
    if (host === 'aistudio.google.com' || host.endsWith('.googleusercontent.com')) return true;
    const reqHost = String(hostHeader || '')
      .split(',')[0]
      .trim()
      .split(':')[0]
      .toLowerCase();
    if (reqHost && host === reqHost) return true;
    return false;
  } catch {
    return false;
  }
}

httpServer.on('upgrade', (req, socket, head) => {
  const pathname = (req.url || '').split('?')[0];
  const rawOrigin = String(req.headers.origin || '').trim();
  if (rawOrigin && !isAllowedBrowserOrigin(rawOrigin, String(req.headers.host || ''))) {
    logger.warn({ pathname, origin: rawOrigin }, 'ws_upgrade_rejected_disallowed_origin');
    try {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    } catch {
      // ignore socket write error
    }
    socket.destroy();
    return;
  }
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

// Exempt long-lived media proxy, SSE, DVR, and Creator Studio export/upload routes from the 30s requestTimeout
app.use((req, res, next) => {
  const p = (req.path || '').toLowerCase();
  if (
    p.startsWith('/api/hls-proxy') ||
    p.startsWith('/api/ts-proxy') ||
    p.startsWith('/api/dvb-live') ||
    p.startsWith('/api/live/ring') ||
    p.startsWith('/api/providers/') ||
    p.startsWith('/api/belix/') ||
    p.startsWith('/api/iptv/') ||
    p.startsWith('/api/music/stream-proxy') ||
    p.startsWith('/api/cast/media') ||
    p.startsWith('/api/drive/media/') ||
    p.startsWith('/api/clips/') ||
    p.startsWith('/api/studio/') ||
    p.startsWith('/api/sports/match-events/stream') ||
    p.startsWith('/api/live-push/')
  ) {
    req.setTimeout(0);
    res.setTimeout(0);
  }
  next();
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
        p.startsWith('/api/live/ring/') ||
        p.startsWith('/api/belix/stream') ||
        p.startsWith('/api/belix/sub') ||
        p.startsWith('/api/belix/seg') ||
        p.startsWith('/api/providers/live') ||
        p.startsWith('/api/providers/sub') ||
        p.startsWith('/api/providers/seg') ||
        p.startsWith('/api/providers/vod') ||
        p.startsWith('/api/providers/series-stream') ||
        p.startsWith('/api/music/stream-proxy') ||
        p.startsWith('/api/cast/media') ||
        p.startsWith('/api/drive/media/') ||
        p.startsWith('/api/clips/') ||
        p.startsWith('/api/studio/') ||
        p.startsWith('/api/sports/match-events/stream') ||
        p.startsWith('/api/tts/flemish')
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
  const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  res.setHeader('Vary', 'Origin');
  if (rawOrigin && isAllowedBrowserOrigin(rawOrigin, hostHeader)) {
    res.setHeader('Access-Control-Allow-Origin', rawOrigin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, Range, X-Riffan-User-Id, X-Belix-Session, X-Lab-Write-Secret, X-Internal-Token, X-Requested-With, Accept, Cache-Control'
  );
  res.setHeader(
    'Access-Control-Expose-Headers',
    'Content-Range, Content-Length, Accept-Ranges, Content-Disposition, X-Signal-Failover, X-Clip-Poster-Base64, X-Clip-Duration-Sec, X-Clip-Audio-Peak-Sec, X-Clip-Shared-Id'
  );
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

app.use('/api/react-lab', express.json({ limit: '512kb' }));
app.use('/api/ai', express.json({ limit: '10mb' }));
app.use('/api/music/match-tracks', express.json({ limit: '10mb' }));
app.use('/api/cam-party', express.json({ limit: '6mb' }));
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
// [11] Decouple media segment delivery from low IP-based rate limits (prevents HTTP 429 on CGNAT & Multiview).
// Keyed by signed session/token/user with generous headroom for 4-way live HLS segments (~120–240 req/min/viewer).
const mediaProxyRateLimit = createSlidingWindowRateLimiter({
  maxRequests: 2400,
  windowMs: 60_000,
  keyPrefix: 'media-proxy',
  keyGenerator: (req) => {
    const tok = typeof req.query?.tok === 'string' ? req.query.tok.slice(0, 16) : '';
    const uid = String(req.headers['x-riffan-user-id'] || req.headers['x-belix-session'] || '').trim();
    if (uid) return `u:${uid.slice(0, 48)}`;
    if (tok) return `t:${tok}`;
    return '';
  },
  skip: (req) => req.headers['x-internal-probe'] === '1',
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
app.use('/api/hls-proxy', mediaProxyRateLimit);
app.use('/api/ts-proxy', mediaProxyRateLimit);
app.use('/api/live/ring', mediaProxyRateLimit);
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
    livePushHub.broadcastPublic('channels:health', {
      summary: channelHealthMonitor.getSummary(),
      ts: Date.now(),
    });
  },
});

// [17] Plane isolation flag: set CORE_STREAMING_ONLY=1 to dedicate the Node.js Event Loop
// strictly to Movies, Series, Live TV & Football without non-core auxiliary subsystems.
const CORE_STREAMING_ONLY = process.env.CORE_STREAMING_ONLY === '1';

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
registerVpnGatewayRoutes(app);
registerPushRoutes(app);
registerVoiceAssistantRoutes(app, {
  getChannels: getLiveVoiceChannels,
  resolveLogoUrl: resolveOfficialChannelLogoUrl,
  getSportsMatches: getLiveVoiceMatches,
});

if (!CORE_STREAMING_ONLY) {
  registerMusicRoutes(app);
  registerEleccionesRoutes(app);
  registerClipsRoutes(app);
  registerDriveStreamRoutes(app);
  registerCreatorStudioRoutes(app);
  registerReactLabRoutes(app);
  registerAiMediaRoutes(app);

  geminiLiveBridge = setupGeminiLiveWebSocket(httpServer, {
    getChannels: getLiveVoiceChannels,
    getSportsMatches: getLiveVoiceMatches,
  });
}

app.get(
  [
    '/RIFFAN-TV-TV.apk',
    '/riffantv-tv.apk',
    '/NAIM-CINE-TV.apk',
    '/tv.apk',
    '/googletv.apk',
    '/api/download/apk-tv',
  ],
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

registerVodCatalogRoutes(app);

app.post('/api/ai/request-movie', aiRequestRateLimit, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const query = String(req.body?.query || '').trim();
  const mediaType =
    req.body?.mediaType === 'movie' || req.body?.mediaType === 'tv' ? req.body.mediaType : 'all';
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
registerFlemishTtsRoutes(app);
registerMagicCamRoutes(app, __dirname);
registerCouchPlayRoutes(app);
registerWebOsRoutes(app, __dirname);
registerCastRoutes(app);
registerArcadeReposRoutes(app, __dirname);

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

app.get('/sw-push.js', (_req, res) => {
  const publicPushSw = path.resolve(__dirname, 'public', 'sw-push.js');
  const distPushSw = path.resolve(__dirname, 'dist', 'sw-push.js');
  const target = fs.existsSync(publicPushSw) ? publicPushSw : distPushSw;
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  if (fs.existsSync(target)) {
    return res.sendFile(target);
  }
  return res.status(404).type('text/plain').send('// sw-push.js not found');
});

app.get(['/sw.js', '/service-worker.js'], (_req, res) => {
  const distSw = path.resolve(__dirname, 'dist', 'sw.js');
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

let topTdtWarmupTimer: ReturnType<typeof setTimeout> | null = null;
let topTdtWarmupInterval: ReturnType<typeof setInterval> | null = null;

async function startServer() {
  const PORT = ENV.port;
  const isProd = ENV.isProd;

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

  let listenAttempts = 0;
  const maxListenAttempts = 10;

  function bindHttpServer() {
    httpServer.listen(PORT, '0.0.0.0', () => {
      logger.info({ port: PORT, env: ENV.nodeEnv }, 'naim_cine_engine_started');
      if (ENV.nodeEnv !== 'test') {
        const bootTimer = setTimeout(() => {
          try {
            void initializeTelemetryStore()
              .then(() => pruneOldTelemetryRecords(14))
              .catch(() => {});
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
                const t = setTimeout(() => {
                  void prewarmAllDefaultProviders().catch((err) =>
                    logger.warn({ err }, 'prewarm_xtream_providers_failed')
                  );
                }, 800);
                t.unref?.();
              });

            const gnulaTimer = setTimeout(() => {
              void resolveActiveGnulaMirrors().catch((err) =>
                logger.warn({ err }, 'prewarm_gnula_failed')
              );
            }, 400);
            gnulaTimer.unref?.();

            const iptvTimer = setTimeout(() => {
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
            }, 1000);
            iptvTimer.unref?.();

            const worldTimer = setTimeout(() => {
              void refreshFamelackAndWorldCatalog(false).catch((err) =>
                logger.warn({ err }, 'prewarm_world_failed')
              );
            }, 1400);
            worldTimer.unref?.();

            const footballTimer = setTimeout(() => {
              void ensureRuntimeFfmpegBinaries().catch(() => {});
              void prewarmTodayFootballBoard().catch((err) =>
                logger.warn({ err }, 'prewarm_football_failed')
              );
              if (!CORE_STREAMING_ONLY) {
                const auxTimer = setTimeout(() => {
                  startTeamAutoGoalDvrService(() => getFootballBoardMatches({ lang: 'ES' }));
                  void initServerGoogleDriveSync().catch((err) =>
                    logger.warn({ err }, 'init_drive_sync_failed')
                  );
                }, 8000);
                auxTimer.unref?.();
              }
            }, 1800);
            footballTimer.unref?.();

            const daznTimer = setTimeout(() => {
              void getMovistarDaznHome().catch((err) =>
                logger.warn({ err }, 'prewarm_dazn_failed')
              );
              void initBelixFromEnv().catch((err) =>
                logger.warn({ err }, 'prewarm_belix_failed')
              );
            }, 2200);
            daznTimer.unref?.();

            const healthSchedulerTimer = setTimeout(() => {
              channelHealthMonitor.startScheduler(
                () => [
                  ...applySyncedStreamsToChannels(SPANISH_TDT_CHANNELS),
                  ...CATALA_LIVE_CHANNELS,
                  ...getPermanent247SportsMatches(),
                  ...getCachedSportsMatches(),
                ],
                2 * 60 * 1000,
                1500
              );
            }, 3000);
            healthSchedulerTimer.unref?.();

            topTdtWarmupTimer = setTimeout(() => {
              void prewarmTopTdtLiveChannels().catch((err) =>
                logger.warn({ err }, 'prewarm_top_tdt_failed')
              );
            }, 3500);
            topTdtWarmupTimer.unref?.();

            topTdtWarmupInterval = setInterval(() => {
              void prewarmTopTdtLiveChannels().catch((err) =>
                logger.warn({ err }, 'prewarm_top_tdt_interval_failed')
              );
            }, 3 * 60 * 1000);
            topTdtWarmupInterval.unref?.();

            startCatalogRefreshScheduler(15 * 60 * 1000);
            startPreWarmDaemon();
          } catch (err) {
            logger.error({ err }, 'background_scheduler_init_error');
          }
        }, 200);
        bootTimer.unref?.();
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
        } catch {
          // ignore close error
        }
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
    },
    () => channelHealthMonitor.stopScheduler(),
    () => stopPreWarmDaemon(),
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
      stopServerGoogleDriveSync();
      shutdownAllStudioRecordings();
      killAllActiveFfmpegProcesses();
    },
    () => closeTelemetryStore(),
  ],
});

let fatalShutdownTriggered = false;
process.on('uncaughtException', (err) => {
  logger.error({ err }, 'uncaught_exception');
  if (ENV.isProd && !fatalShutdownTriggered) {
    fatalShutdownTriggered = true;
    const forceExitTimer = setTimeout(() => process.exit(1), 5000);
    forceExitTimer.unref?.();
    void shutdownHandler('UNCAUGHT_EXCEPTION');
  }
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

export {
  CURATED_4K_MOVIE_IDS,
  CURATED_4K_MOVIE_SET,
  CURATED_4K_SERIES_IDS,
  CURATED_4K_SERIES_SET,
};
