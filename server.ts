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
import {
  CURATED_4K_MOVIE_IDS,
  CURATED_4K_MOVIE_SET,
  CURATED_4K_SERIES_IDS,
  CURATED_4K_SERIES_SET,
} from './server/data/vodConstants.ts';
import { MAX_WS_PAYLOAD_BYTES } from './server/ws/roomHubHelpers.ts';
import { runtimeMetrics } from './server/services/runtimeMetricsCollector.ts';
import { fetchTmdbUrlJson } from './server/services/tmdbService.ts';
import {
  getAiMovieRequestJob,
  startAiMovieRequest,
} from './server/services/aiMovieRequestService.ts';
import {
  extractLocalizedTmdbTitleHints,
  resolveTmdbIdByTitle,
} from './server/services/tmdbCatalogHelpers.ts';
import { rankCandidateTracks } from './server/services/trackRankingService.ts';
import {
  registerVodCatalogRoutes,
  handleSeriesCatalogRequest,
  handleTvDetailsRequest,
  seriesCatalogStaleCache,
} from './server/routes/vodCatalogRoutes.ts';
import { registerStreamExtractRoute } from './server/routes/streamExtractRoutes.ts';
import { registerDetailsAndSubtitlesRoutes } from './server/routes/detailsAndSubtitles.ts';
import { registerTizenRoutes } from './server/routes/tizenRoutes.ts';
import { registerWebOsRoutes } from './server/routes/webosRoutes.ts';
import { registerCastRoutes } from './server/routes/castRoutes.ts';
import { getTvBuildSignature } from './server/utils/tvBuildSignature.ts';
import { type WarmupSchedulerHandle } from './server/bootstrap/runtimeWarmup.ts';
import {
  bindHttpServerWithRetry,
  installServerProcessLifecycle,
  isServerShuttingDown,
} from './server/bootstrap/serverLifecycle.ts';
import type { GeminiLiveBridge } from './server/routes/geminiLive.ts';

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

let geminiLiveBridge: GeminiLiveBridge | null = null;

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
        p.startsWith('/api/reelsstudio/') || p.startsWith('/api/aichat/') ||
        p.startsWith('/api/cinetic/') || p.startsWith('/api/moneyprinter/') ||
        p.startsWith('/api/sports/match-events/stream') ||
        p.startsWith('/api/v1/search/universal/stream') ||
        p.startsWith('/api/clean-vod')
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
    req.path.startsWith('/reelsstudio') || req.path.startsWith('/aichat') ||
    req.path.startsWith('/cinetic') || req.path.startsWith('/moneyprinter') ||
    req.path.startsWith('/world2code') ||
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
app.use('/api/aichat', express.json({ limit: '12mb' })); app.use('/api/world2code', express.json({ limit: '384kb' })); app.use('/api/music/match-tracks', express.json({ limit: '10mb' }));
app.use(express.json({ limit: '2mb' }));
app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (req.path.startsWith('/api/world2code')) {
    const bodyError = err as { type?: string; status?: number; statusCode?: number };
    const isTooLarge = bodyError?.type === 'entity.too.large';
    const isSyntaxError = err instanceof SyntaxError;
    if (isTooLarge || isSyntaxError) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(isTooLarge ? 413 : 400).json({
        ok: false,
        error: 'La petición supera el tamaño permitido o no es JSON válido.',
      });
      return;
    }
  }
  next(err);
});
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
      req.path.startsWith('/api/belix/seg') ||
      req.path.startsWith('/api/clean-vod/');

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

const aiRequestRateLimit = createSlidingWindowRateLimiter({
  maxRequests: 24,
  windowMs: 60_000,
  keyPrefix: 'ai-request',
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

function registerTvAndCatalogRoutes(app: express.Express): void {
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
}

let warmupHandle: WarmupSchedulerHandle | null = null;

async function startServer() {
  const PORT = ENV.port;
  const isProd = ENV.isProd;

  const { registerEarlyRoutes } = await import('./server/bootstrap/routes/earlyRoutes.ts');
  if (isServerShuttingDown()) return;
  registerEarlyRoutes(app, { rootDir: ROOT_DIR, getPublicOrigin });

  const { createRoomHub } = await import('./server/ws/roomHub.ts');
  if (isServerShuttingDown()) return;
  const roomHub = createRoomHub(app, wss);

  const { registerControlPlaneRoutes } = await import(
    './server/bootstrap/routes/controlPlaneRoutes.ts'
  );
  if (isServerShuttingDown()) return;
  registerControlPlaneRoutes(app, {
    getPublicOrigin,
    getRoomStats: () => roomHub.getStats(),
  });

  const { registerMediaRoutes } = await import('./server/bootstrap/routes/mediaRoutes.ts');
  if (isServerShuttingDown()) return;
  geminiLiveBridge = registerMediaRoutes(app, { httpServer, getPublicOrigin });

  registerTvAndCatalogRoutes(app);

  // Guarantee unknown /api/* routes always return JSON instead of falling through to SPA index.html
  app.use('/api', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(404).json({
      success: false,
      error: 'Endpoint API no encontrado',
    });
  });

  app.use(expressErrorHandler);

  const { mountSpaFrontend } = await import('./server/routes/spaFrontendMount.ts');
  if (isServerShuttingDown()) return;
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
      void import('./server/services/cineStudioProjectService.ts')
        .then((m) => m.cleanupOrphanCineStudioTempDirs())
        .catch(() => {});
    },
  });
}

if (String(process.env.CINESTUDIO_ROLE || 'web').trim().toLowerCase() === 'worker') {
  import('./server/services/cineStudioWorkerRunner.ts')
    .then(({ runCineStudioWorkerLoop }) => runCineStudioWorkerLoop())
    .catch((err) => {
      logger.error({ err }, 'fatal_cinestudio_worker_error');
      process.exitCode = 1;
    });
} else {
  installServerProcessLifecycle({
    httpServer,
    wss,
    getWarmupHandle: () => warmupHandle,
    clearWarmupHandle: () => {
      warmupHandle = null;
    },
  });

  startServer().catch((err) => {
    logger.error({ err }, 'fatal_start_server_error');
    process.exitCode = 1;
  });
}
