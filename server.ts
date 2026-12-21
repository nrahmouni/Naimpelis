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
import {
  createApiRequestDeadlineMiddleware,
  createSlidingWindowRateLimiter,
  expressErrorHandler,
  securityHeadersMiddleware,
} from './server/middleware/errorHandler.ts';
import { serviceMeshGatewayMiddleware } from './server/gateway/serviceMesh.ts';
import { resolveSafePublicOrigin } from './server/utils/ssrfGuard.ts';
import { closeTelemetryStore } from './server/services/telemetryStore.ts';
import { serverMetricsCollector } from './server/services/serverMetricsService.ts';
import { registerOperationalRoutes } from './server/routes/health.ts';
import { registerExpandedCatalogRoutes } from './server/routes/expandedCatalog.ts';
import { registerReleaseAlertsRoutes } from './server/routes/releaseAlertsRoutes.ts';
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
} from './server/routes/sports.ts';
import { registerDeepLinkRoutes } from './server/routes/deepLinkResolver.ts';
import {
  registerIptvAndTdtRoutes,
  getLiveVoiceChannels,
} from './server/routes/iptv.ts';
import { registerOttPlaybackRoutes } from './server/routes/ottPlaybackRoutes.ts';
import { registerWorldTvRoutes } from './server/routes/worldTvRoutes.ts';
import { registerEpgRoutes } from './server/services/epgService.ts';
import { registerCastellanoCatalogRoutes } from './server/routes/castellanoCatalog.ts';
import { registerCatalaCatalogRoutes } from './server/routes/catalaCatalog.ts';
import { registerDetailsAndSubtitlesRoutes } from './server/routes/detailsAndSubtitles.ts';
import {
  registerVodCatalogRoutes,
  handleSeriesCatalogRequest,
  handleTvDetailsRequest,
  seriesCatalogStaleCache,
} from './server/routes/vodCatalogRoutes.ts';
import { registerStreamExtractRoute } from './server/routes/streamExtractRoutes.ts';
import { registerClipboxRoutes } from './server/routes/clipboxRoutes.ts';
import { registerRbtvRoutes } from './server/routes/rbtvRoutes.ts';
import { registerBelixRoutes } from './server/routes/belixRoutes.ts';
import { registerFutbolVivoRoutes } from './server/routes/futbolVivoRoutes.ts';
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
import { registerMarketingRoutes } from './server/routes/marketingRoutes.ts';
import { registerDriveStreamRoutes } from './server/routes/driveStreamRoutes.ts';
import { SPANISH_TDT_CHANNELS } from './server/data/tdtChannels.ts';
import { CATALA_LIVE_CHANNELS } from './server/data/catalaRegistry.ts';
import {
  CURATED_4K_MOVIE_IDS,
  CURATED_4K_MOVIE_SET,
  CURATED_4K_SERIES_IDS,
  CURATED_4K_SERIES_SET,
} from './server/data/vodConstants.ts';
import { createRoomHub } from './server/ws/roomHub.ts';
import { MAX_WS_PAYLOAD_BYTES } from './server/ws/roomHubHelpers.ts';
import { fetchTmdbUrlJson } from './server/services/tmdbService.ts';
import { channelHealthMonitor } from './server/services/channelHealthMonitor.ts';
import { stopCatalogRefreshScheduler } from './server/services/catalogRefreshService.ts';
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
import { runtimeMetrics } from './server/services/runtimeMetricsCollector.ts';
import { livePushHub, registerLivePushRoutes } from './server/services/livePushHub.ts';
import { workerBridge } from './server/services/workerBridge.ts';
import { roomPubSubBridge } from './server/services/roomPubSubBridge.ts';
import { registerAdminRoutes } from './server/routes/adminRoutes.ts';
import { registerMasterCatalogPublicRoutes } from './server/routes/masterCatalogPublicRoutes.ts';
import { registerExternalCatalogExportRoutes } from './server/routes/externalCatalogExportRoutes.ts';
import { registerUniversalSearchRoutes } from './server/routes/universalSearchRoutes.ts';
import { registerAuthRoutes } from './server/routes/authRoutes.ts';
import { registerTizenRoutes } from './server/routes/tizenRoutes.ts';
import { registerWebOsRoutes } from './server/routes/webosRoutes.ts';
import { getTvBuildSignature } from './server/utils/tvBuildSignature.ts';
import { shutdownAllMatchEventWatchers } from './server/services/liveGoalStreamService.ts';
import { stopTeamAutoGoalDvrService } from './server/services/teamAutoGoalDvrService.ts';
import { registerSnakeSelfieRoutes } from './server/routes/snakeSelfieRoutes.ts';
import { registerSystemMiscRoutes } from './server/routes/systemMiscRoutes.ts';
import { type WarmupSchedulerHandle } from './server/bootstrap/runtimeWarmup.ts';
import {
  bindHttpServerWithRetry,
  installServerProcessLifecycle,
  isServerShuttingDown,
} from './server/bootstrap/serverLifecycle.ts';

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
app.set('trust proxy', ENV.trustProxySetting);
app.set('etag', 'strong');
const httpServer = createServer(app);
httpServer.keepAliveTimeout = 65_000;
httpServer.headersTimeout = 66_000;
// Disable global 30s requestTimeout so video streaming, long MP4 downloads, VOD remuxes, and zip bundles never abort mid-stream
httpServer.requestTimeout = 0;
httpServer.maxRequestsPerSocket = 0;

const wss = new WebSocketServer({
  noServer: true,
  maxPayload: MAX_WS_PAYLOAD_BYTES,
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
        p.endsWith('.webp') ||
        p.endsWith('.png') ||
        p.endsWith('.jpg') ||
        p.endsWith('.jpeg') ||
        p.endsWith('.avif') ||
        p.endsWith('.mp4') ||
        p.endsWith('.woff2') ||
        p.endsWith('.wasm') ||
        p.startsWith('/api/iptv/live') ||
        p.startsWith('/api/iptv/logo') ||
        p.startsWith('/api/ts-proxy') ||
        p.startsWith('/api/hls-proxy') ||
        p.startsWith('/api/live-replay') ||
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
        p.startsWith('/api/sports/match-events/stream') ||
        p.startsWith('/api/v1/search/universal/stream')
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
    req.path.startsWith('/admin') ||
    req.path.startsWith('/drive') ||
    req.path.startsWith('/push') ||
    req.path.startsWith('/cinestudio') ||
    (Boolean(ENV.externalCatalogApiKey) &&
      (req.path.startsWith('/channel') || req.path.startsWith('/catalog/get_list')));

  let isTrustedOrigin = false;
  if (rawOrigin) {
    try {
      const originHost = new URL(rawOrigin).host.toLowerCase();
      const configuredBaseHost = ENV.publicBaseUrl
        ? new URL(ENV.publicBaseUrl).host.toLowerCase()
        : '';
      const configuredDomainHost = String(ENV.publicDomain || '')
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//i, '')
        .replace(/\/.*$/, '');
      const hasConfiguredPublicHost = Boolean(configuredBaseHost || configuredDomainHost);
      const reqHostHeader = String(req.get('host') || '').trim().toLowerCase();
      const forwardedHost =
        ENV.isProd && hasConfiguredPublicHost
          ? ''
          : String(req.headers['x-forwarded-host'] || '')
              .split(',')[0]
              .trim()
              .toLowerCase();
      const requestHost = forwardedHost || reqHostHeader;
      const isLocalOrigin =
        originHost.startsWith('localhost:') ||
        originHost === 'localhost' ||
        originHost.startsWith('127.0.0.1:') ||
        originHost === '127.0.0.1';
      isTrustedOrigin = Boolean(
        (requestHost && originHost === requestHost) ||
        (configuredBaseHost && originHost === configuredBaseHost) ||
        (configuredDomainHost && originHost === configuredDomainHost) ||
        (!ENV.isProd && isLocalOrigin)
      );
    } catch {
      isTrustedOrigin = false;
    }
  }

  if (isTrustedOrigin && rawOrigin) {
    res.setHeader('Access-Control-Allow-Origin', rawOrigin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
  } else if (!isSensitivePath) {
    // Public read/media endpoints allow cross-origin access without reflecting credentials
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-Api-Key, Range, X-Riffan-User-Id, X-Requested-With, Accept, Cache-Control'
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
  const origWriteHead = res.writeHead.bind(res);
  res.writeHead = ((...args: Parameters<typeof res.writeHead>) => {
    if (!res.headersSent) {
      const durMs = Math.max(0, Date.now() - t0);
      res.setHeader('Server-Timing', `app;dur=${durMs}`);
    }
    return origWriteHead(...args);
  }) as typeof res.writeHead;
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
app.use('/api', createApiRequestDeadlineMiddleware());
app.use('/api', serviceMeshGatewayMiddleware);

registerSystemMiscRoutes(app, { rootDir: ROOT_DIR, getPublicOrigin });
registerSnakeSelfieRoutes(app, getPublicOrigin);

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

const embedAndImgProxyRateLimit = createSlidingWindowRateLimiter({
  maxRequests: 180,
  windowMs: 60_000,
  keyPrefix: 'embed-img-proxy',
});

app.use('/api/extract/stream', extractStreamRateLimit);
app.use('/api/hls-proxy', hlsProxyRateLimit);
app.use('/api/admin', adminRateLimit);
app.use('/api/music/match-tracks', musicMatchRateLimit);
app.use(['/api/img-proxy', '/api/embed-proxy', '/api/embed-script', '/api/embed-fetch'], embedAndImgProxyRateLimit);

registerOperationalRoutes(app, {
  getStats: () => ({
    ...roomHub.getStats(),
    uptimeSec: Math.round(process.uptime()),
    activeDvbSessions: getActiveDvbSessionCount(),
  }),
  getPublicOrigin,
  isShuttingDown: isServerShuttingDown,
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
registerMasterCatalogPublicRoutes(app);
registerExternalCatalogExportRoutes(app, { getPublicOrigin });
registerUniversalSearchRoutes(app);

registerExpandedCatalogRoutes(app);
registerReleaseAlertsRoutes(app);
registerProxyRoutes(app, { getPublicOrigin });
registerSportsRoutes(app);
registerDeepLinkRoutes(app, { getPublicOrigin });
registerIptvAndTdtRoutes(app, { getPublicOrigin });
registerOttPlaybackRoutes(app, { getPublicOrigin });
registerWorldTvRoutes(app);
registerEpgRoutes(app);
registerCastellanoCatalogRoutes(app);
registerCatalaCatalogRoutes(app);
registerYouTubeCatalogRoutes(app);
registerClipboxRoutes(app);
registerRbtvRoutes(app);
 
// Independent, read-only APKSim catalog preview.
app.get('/api/rbtvapk/events', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const upstream = await fetch('http://172.18.0.1:8765/api/rbtv/events', { signal: AbortSignal.timeout(5000), redirect: 'error' });
    if (!upstream.ok) throw new Error('Catalog unavailable');
    const data = await upstream.json();
    if (!Array.isArray(data.events)) throw new Error('Invalid catalog');
    const events = data.events.slice(0, 2000).map((e: Record<string, unknown>) => {
      const out: Record<string, string | number | null> = {};
      for (const key of ['id','league','home','away','description','time','minute','homeScore','awayScore']) {
        const value = e[key];
        out[key] = typeof value === 'string' ? value.slice(0, 500) : typeof value === 'number' ? value : null;
      }
      return out;
    });
    res.json({ events, ageSeconds: data.ageSeconds, stale: data.stale === true, coverage: 'partial' });
  } catch {
    res.status(503).json({ error: 'RBTVAPK catalog unavailable' });
  }
});
app.get('/rbtvapk', (_req, res) => res.type('html').send("<!doctype html><html lang=\"es\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>RBTVAPK | RiffanTV</title><link rel=\"stylesheet\" href=\"/rbtvapk/style.css\"><main><a href=\"/\">RIFFANTV</a><h1>RBTVAPK</h1><p>Catálogo dinámico · APKSim Web Engine</p><p id=\"status\" role=\"status\">Conectando al motor…</p><div class=\"filters\"><input id=\"q\" placeholder=\"Buscar equipos o eventos\" aria-label=\"Buscar\"><select id=\"league\" aria-label=\"Competición\"><option value=\"\">Todas las competiciones</option></select></div><section id=\"list\"></section><footer>Catálogo informativo. Reproducción web pendiente de integración.</footer></main><script src=\"/rbtvapk/app.js\" defer></script></html>"));
app.get('/rbtvapk/app.js', (_req, res) => res.type('application/javascript').send("const q=document.querySelector('#q'), league=document.querySelector('#league'), list=document.querySelector('#list'), status=document.querySelector('#status');let events=[];function render(){const term=q.value.toLowerCase();list.replaceChildren();for(const e of events){const name=e.description||[e.home,e.away].filter(Boolean).join(' — ');if(league.value&&e.league!==league.value)continue;if(![name,e.league].join(' ').toLowerCase().includes(term))continue;const card=document.createElement('article');for(const [tag,value] of [['small',e.league||'Competición sin identificar'],['h2',name],['p',[e.homeScore!=null&&e.awayScore!=null?e.homeScore+' – '+e.awayScore:'',e.minute||e.time||''].filter(Boolean).join(' · ')]]){const n=document.createElement(tag);n.textContent=value;card.append(n)}list.append(card)}}q.oninput=render;league.onchange=render;async function refresh(){try{const r=await fetch('/api/rbtvapk/events',{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);const d=await r.json();events=d.events;const old=league.value;league.replaceChildren(new Option('Todas las competiciones',''));for(const l of [...new Set(events.map(e=>e.league).filter(Boolean))].sort())league.add(new Option(l,l));league.value=old;status.textContent=events.length+' eventos · '+(d.stale?'Datos antiguos':'Sincronizado')+' · '+d.ageSeconds+' s de antigüedad · cobertura parcial';render()}catch(e){status.textContent='Motor no disponible. Se conservan los últimos datos.'}finally{setTimeout(refresh,15000)}}refresh();"));
app.get('/rbtvapk/style.css', (_req, res) => res.type('text/css').send("*{box-sizing:border-box}body{margin:0;background:#08090c;color:#f5f5f7;font:16px system-ui,sans-serif}main{max-width:1200px;margin:auto;padding:32px 20px}a{color:#a7f3d0;text-decoration:none;font-weight:800}h1{font-size:clamp(36px,7vw,72px);margin:24px 0 0}p,small,footer{color:#aeb5c2}.filters{display:flex;gap:12px;flex-wrap:wrap;margin:24px 0}input,select{background:#171a22;color:white;border:1px solid #444;border-radius:12px;padding:14px;max-width:100%;font:inherit}input{flex:1;min-width:220px}#list{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,270px),1fr));gap:12px}article{background:#14171e;border:1px solid #303540;border-radius:16px;padding:20px}h2{font-size:19px;line-height:1.4}article p{color:#a7f3d0;font-weight:700}footer{margin-top:30px} :focus-visible{outline:3px solid #a7f3d0;outline-offset:3px}"));


// The simulator has its own origin and authentication; never expose its token here.
app.get(/^\/seccion\/rbtv\+apk\/?$/, (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const target = new URL(process.env.RBTV_APKSIM_URL || '');
    if (target.protocol !== 'https:' || target.username || target.password || target.search || target.hash) throw new Error('Invalid simulator URL');
    res.redirect(302, target.href);
  } catch {
    res.status(503).type('text/plain').send('RBTV+ APK: simulator HTTPS endpoint not configured.');
  }
});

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
registerMarketingRoutes(app);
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


let cachedTvHtmlSig = '';
let cachedTvHtmlBody = '';
let cachedTvHtmlPath = '';

function resolveSmartTvHtmlPath(): string | null {
  if (ENV.isProd && cachedTvHtmlPath) return cachedTvHtmlPath;
  const publicPath = path.resolve(__dirname, 'public', 'tv-receiver.html');
  const distPath = path.resolve(__dirname, 'dist', 'tv-receiver.html');
  const target = fs.existsSync(publicPath)
    ? publicPath
    : fs.existsSync(distPath)
      ? distPath
      : null;
  if (target && ENV.isProd) {
    cachedTvHtmlPath = target;
  }
  return target;
}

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
  const target = resolveSmartTvHtmlPath();
  if (!target) {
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
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      res.setHeader('Pragma', 'no-cache');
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

app.use(['/tvlg', '/lgtv', '/receptor-tv', '/tv-receiver', '/tv-receiver.html'], (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Surrogate-Control', 'no-store');
  next();
});

app.get(
  ['/tv', '/tv/', '/tv-receiver', '/tv-receiver.html', '/receptor-tv', '/tvlg', '/tvlg/', '/lgtv', '/lgtv/'],
  (_req, res) => {
    sendSmartTvReceiverHtml(res);
  }
);

app.get(['/vidaa-guide', '/vidaa-guide/', '/vidaa/index.html'], (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  const target = [
    path.resolve(__dirname, 'public', 'vidaa', 'index.html'),
    path.resolve(__dirname, 'dist', 'vidaa', 'index.html'),
    path.resolve(process.cwd(), 'public', 'vidaa', 'index.html'),
    path.resolve(process.cwd(), 'dist', 'vidaa', 'index.html'),
  ].find(candidate => fs.existsSync(candidate));
  if (!target) return res.status(404).type('text/plain').send('VIDAA installation guide not found');
  return res.status(200).type('html').sendFile(target);
});

app.get('/vidaa', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  return res.redirect(302, '/tv?platform=vidaa');
});

app.get('/', (req, res, next) => {
  if (req.query.web === '1' || req.query.tizen === '1' || req.query.webos === '1' || req.query.room) {
    return next();
  }
  const ua = String(req.headers['user-agent'] || '');
  if (/Web0S|WebOS|LGE|NetCast/i.test(ua)) {
    return res.redirect(302, '/tvlg');
  }
  if (/VIDAA/i.test(ua)) return res.redirect(302, '/vidaa');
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
let warmupHandle: WarmupSchedulerHandle | null = null;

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

  bindHttpServerWithRetry({
    httpServer,
    port: PORT,
    nodeEnv: ENV.nodeEnv,
    onStarted: (handle) => {
      warmupHandle = handle;
    },
  });
}

startServer().catch((err) => {
  logger.error({ err }, 'fatal_start_server_error');
});

installServerProcessLifecycle({
  httpServer,
  wss,
  getWarmupHandle: () => warmupHandle,
  clearWarmupHandle: () => {
    warmupHandle = null;
  },
});
